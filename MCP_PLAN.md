# Staybook MCP Plan

## Goal

Let Staybook users connect a compatible AI agent to their own Staybook data and use it to manage apartments, bookings, payments, expenses, and reports.

One-time setup: the user copies a connection config/token on an **MCP setup** page (menu link before **Settings**). After setup there are **no per-action approvals** — the agent is instructed to ask the user before changing data, and write tools run directly.

## 1. Connection, tokens, and ownership

- The connection token identifies exactly one Staybook owner (`staybook_users.id`). Every MCP request resolves its token to `owner_id`; every query and write is scoped to that owner.
- The agent **never** supplies `owner_id`, `userId`, or email in tool arguments. Owner is derived only from the token.
- Token format and storage:
  - Random 256-bit value encoded as base64url (43 characters), with a recognizable prefix like `stay_mcp_` if desired (exclude the prefix from the hash or hash consistently — document one rule and keep it).
  - Hash with SHA-256 hex (`crypto.createHash('sha256').update(token).digest('hex')`) for lookup; 256-bit tokens are unguessable, so a fast unsalted hash is sufficient.
  - The raw token is returned **only once** on creation/regeneration, never stored in plaintext, never logged.
- Transport: `Authorization: Bearer <token>` header only — **never** in a URL query string. Confirm target MCP clients support custom headers in their config.
- Token regeneration is transactional per owner: inside one transaction, set `revoked_at = now()` on all active rows (`revoked_at IS NULL`) for that `owner_id`, then insert the new row. Old tokens stop working immediately.
- Revocation is minimal: `revoked_at IS NULL` is already part of every token lookup query, so marking `revoked_at` revokes a token without needing new schema.

## 2. Database migration

Add one new migration file (e.g. `migrations/20261224190000_mcp.sql`) creating both tables with foreign keys to `staybook_users` and RLS enabled, with **no browser-facing grants** (server-side queries only):

```sql
CREATE TABLE public.staybook_mcp_connections (
  connection_id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
ALTER TABLE public.staybook_mcp_connections ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.staybook_idempotency (
  owner_id text NOT NULL REFERENCES public.staybook_users(id) ON DELETE CASCADE,
  tool text NOT NULL,
  idempotency_key text NOT NULL,
  args_hash text NOT NULL,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, tool, idempotency_key)
);
ALTER TABLE public.staybook_idempotency ENABLE ROW LEVEL SECURITY;
```

- In `staybook_idempotency`, `result` is always populated before `COMMIT` on the insert branch; committed rows never have `result = NULL`.
- Parse the migration with `libpg-query` in tests (existing pattern in `backend/test/usage-store.test.ts`) and run it through `pg-mem` store tests.

## 3. Architecture and module boundaries

### Backend packages and TypeScript resolution
- Add `@modelcontextprotocol/sdk` to `backend/package.json` at a pinned exact version and commit `backend/package-lock.json`.
  - Checked on npm during planning: SDK `1.32.3` declares `peerDependencies` on `zod: ^3.25 || ^4.0` (compatible with backend `zod@^4.3.6`), `express: ^5.2.1` (compatible with backend Express 5), and has both ESM and CJS builds (`require` condition).
- **Compiler blocker to prevent:** `backend/tsconfig.json` uses `"module": "commonjs"` and `"moduleResolution": "node"` (legacy Node10). Legacy `node` resolution **ignores package `exports`**, so imports like `@modelcontextprotocol/sdk/server/mcp.js` fail to type-check.
  - Ruling (verified on `feature/mcp-integration`): no `paths` change needed. `SDK 1.32.3` imports from `@modelcontextprotocol/sdk/server/mcp.js` and `.../streamableHttp.js` compile under the existing `moduleResolution: node` with `tsc` exit 0, and `require` works at runtime. Existing 51 backend tests still pass.
  - Do **not** switch global `moduleResolution` to `node16` for this SDK.

### NestJS module structure
- Create a dedicated `backend/src/mcp/` folder with `McpModule` and focused files (e.g. `mcp.module.ts`, `mcp.controller.ts`, `mcp-token.controller.ts`, `mcp.store.ts`, `mcp.tools.ts`).
- Export `BOOKING_STORE` from `backend/src/booking/booking.module.ts` so `McpModule` can inject it.
- `McpModule` imports `AuthModule` (for `SessionService` on browser token endpoints) and `BookingModule` (for `BOOKING_STORE`), registers in `AppModule`, and contains **two separate controllers**:
  1. `McpController` — `@Controller('mcp')` serving `/api/mcp` (Streamable HTTP endpoint).
     - Auth: Bearer token only. **Explicitly ignore `req.session` / browser cookies** so an ambient browser session cookie never authorizes or interferes with MCP calls.
  2. `McpTokenController` — `@Controller('booking/mcp-token')` serving browser token-management endpoints:
     - `POST /api/booking/mcp-token` — generate or regenerate the owner's token; returns `{ token: string }` once.
     - `GET /api/booking/mcp-token` — returns metadata only `{ connected: boolean, createdAt: string | null }` (never `token_hash` or raw token).
     - Auth: `SessionService.require(req)` + matching `X-Staybook-Session` header + normal `Origin`/`X-Staybook` checks from `configure.ts`.

### Global middleware exemption
- In `backend/src/http/configure.ts`, `checkRequest` runs on all `/api` routes and rejects POSTs without `Origin === APP_ORIGIN` and `X-Staybook: 1`.
- Exempt **only** exact `/api/mcp` (allow trailing slash: `request.path === '/api/mcp' || request.path === '/api/mcp/'`) from the `Origin`/`X-Staybook` check, for all HTTP methods (`POST`, `GET`, `DELETE`). Do **not** use `startsWith('/api/mcp')` so `/api/booking/mcp-token` or lookalike paths can never bypass CSRF checks.
- Keep the global `json({ limit: '48kb', strict: true })` body parser running for `POST /api/mcp`, and pass the parsed `req.body` into the SDK transport (`transport.handleRequest(req, res, req.body)` per the pinned SDK API). Verify with the pinned SDK before finalizing; do not leave the request stream half-read.
- Also ensure the global `checkRequest` `Content-Type: application/json` enforcement only applies to `POST /api/mcp` (it already only runs on POST), and decide Streamable HTTP `GET`/`DELETE` behavior with stateless mode (`sessionIdGenerator: undefined`) per the pinned SDK (support or explicit `405`) and test with a real client.

## 4. Store transactions, reads, and partial edits

### Transaction wrapper and write methods
- Add `PostgresBookingStore.inTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T>`:
  - `const client = await this.pool.connect(); await client.query('BEGIN'); try { const result = await fn(client); await client.query('COMMIT'); return result; } catch (err) { await client.query('ROLLBACK'); throw err; } finally { client.release(); }`
- Refactor write methods `property`, `saveBooking`, `payment`, `expense`, `cancel` to accept an optional trailing `client?: PoolClient`:
  - Every SQL call inside them uses `client ?? this.pool`.
  - When no client is passed (existing callers) they use their current standalone behavior; when called through `inTransaction` the wrapper owns `BEGIN`/`COMMIT` so there are never nested transactions or separate connections.
  - Keep `saveBooking`'s property `SELECT ... FOR UPDATE` lock and overlap check on the passed client.

### Shared validation
- Extract the payment Zod schema into `booking-input.ts` as `paymentInput = z.object({ bookingId: z.string().min(1), date: z.iso.date(), amountCents: z.number().int().positive().max(10000000000) })` — exactly matching the existing body of `BookingController.payment` (`{ bookingId, date, amountCents }`). Both `BookingController.payment` and MCP `payments_record` use `paymentInput`.

### Partial edit semantics (avoid wiping fields)
Existing store update methods overwrite **all** columns, and `propertyInput`/`bookingInput` use `.default('')` on `address`/`contact`/`notes`. Never pass raw partial inputs straight to store updates:

- Define explicit patch schemas (`apartmentPatch`, `bookingPatch`, `expensePatch`) as standalone Zod object schemas of the same fields with `.partial()` and **no `.default()` and no `.refine()`**:
  - Keep `propertyInput`, `bookingInput`, and `expenseInput` unchanged for existing callers.
  - Each patch schema must require at least one field (`refine(v => Object.keys(v).length > 0)` on the patch itself is fine because patch length is independent of cross-field date checks).
- Inside `inTransaction`:
  1. Load the current row scoped to `owner` and `id` with `FOR UPDATE` (if missing or canceled where disallowed → throw `NotFoundException`).
  2. Merge only defined patch keys: `const merged = { ...existing, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) }`.
  3. Validate `merged` with the full `propertyInput` / `bookingInput` / `expenseInput` (this enforces `checkOut > checkIn` and lengths).
  4. Call the existing store update method with `(owner, validated, id, client)`.

### Read methods with SQL pagination
Do **not** use `store.list()` for list/search tools (it fetches all four tables). Add SQL read methods on `PostgresBookingStore` (or `McpStore` taking ownerId — keep all read SQL in `PostgresBookingStore` so dashboard and MCP share one owner-scoped store where possible):
- Explicit selected columns, `LIMIT` (`pageSize`) and `OFFSET` (`(page - 1) * pageSize`).
- Convert `canceled` with `Boolean(row.canceled)` (existing `store.list` converts to number, so MCP read methods should return clean booleans).

## 5. Tool schemas, names, filters, and formats

Tool names contain letters, numbers, and underscores only. Dates are `YYYY-MM-DD` validated with `z.iso.date()`. Money is integer USD cents. `paymentStatus` is `unpaid | partial | paid`.

Shared input limits: `page` int ≥ 1 default `1`; `pageSize` int 1..50 default `20`; `query` string 1..200 chars; IDs string 1..100 chars; `idempotencyKey` string 1..200 chars.

- `apartments_list` → `{ page?, pageSize? }` → `{ apartments: [{ id, name, address, notes }] }` (non-archived apartments, ordered by `name`)
- `apartments_get` → `{ apartmentId }` → `{ id, name, address, notes }` (non-archived, owner-scoped)
- `apartments_add` → `{ name, address?, notes?, idempotencyKey? }` → `{ id }`
- `apartments_edit` → `{ apartmentId, name?, address?, notes? }` (merged-patch rule) → `{ id }`
- `bookings_list` → `{ propertyId?, from?, to?, includeCanceled?, page?, pageSize? }` → `{ bookings: [BookingView] }`
  - `includeCanceled` default `false`.
  - `from`/`to` filter by **overlapping stays** (`check_out > from` and `check_in <= to`); if only one bound is provided apply that bound; reject `from > to` when both are provided.
- `bookings_search` → `{ query, includeCanceled?, page?, pageSize? }` → `{ bookings: [BookingView] }`
  - Match case-insensitively on `guest`, apartment `name` (via `LEFT JOIN staybook_properties ON p.id = r.property_id AND p.owner = r.owner` so archived apartments' past bookings still appear), and `contact`. Escape `\`, `%`, `_` in `query` before `ILIKE` with `ESCAPE '\'`.
- `bookings_get` → `{ bookingId }` → `BookingView`: `{ id, propertyId, guest, contact, checkIn, checkOut, priceCents, paymentStatus, notes, canceled }` (`canceled` boolean)
- `bookings_create` → `{ propertyId, guest, checkIn, checkOut, priceCents, paymentStatus?, contact?, notes?, idempotencyKey? }` → `{ id }` (`paymentStatus` default `'unpaid'`, `contact`/`notes` default `''`; validate with `bookingInput` including `checkOut > checkIn`)
- `bookings_edit` → `{ bookingId, propertyId?, guest?, contact?, checkIn?, checkOut?, priceCents?, paymentStatus?, notes? }` (merged-patch rule) → `{ id }`
- `bookings_cancel` → `{ bookingId }` → `{ id, canceled: true }` (repeat-safe)
- `availability_check` → `{ propertyId?, checkIn, checkOut }` → `{ apartments: [{ id, name, available }] }`
  - Require valid dates with `checkOut > checkIn`.
  - If `propertyId` is given, require an existing non-archived apartment for this owner (else `NotFound`).
  - Otherwise check all non-archived apartments for this owner. Available iff there is no non-canceled booking with `r.check_out > checkIn AND r.check_in < checkOut` for that owner + apartment.
- `payments_list` → `{ bookingId?, from?, to?, page?, pageSize? }` → `{ payments: [{ id, bookingId, date, amountCents }] }` (filters `payment.date` within inclusive `[from, to]`)
- `payments_record` → `{ bookingId, date, amountCents, idempotencyKey? }` → `{ id }` (`amountCents` positive integer — use the same rule as `paymentInput`, which is positive while manual booking value is nonnegative; match `BookingController` exactly)
- `expenses_list` → `{ propertyId?, from?, to?, page?, pageSize? }` → `{ expenses: [{ id, propertyId, description, date, amountCents }] }` (`date` within inclusive `[from, to]`)
- `expenses_add` → `{ description, date, amountCents, propertyId?, idempotencyKey? }` → `{ id }` (validate `expenseInput` merged)
- `expenses_edit` → `{ expenseId, description?, date?, amountCents?, propertyId? }` (merged-patch rule) → `{ id }`
- `reports_summary` → `{ from, to }` (inclusive, reject `from > to`) → `{ bookingValueCents, paymentsCents, expensesCents, cashFlowCents, period: { from, to } }`
  - Exact dashboard formula (`ReportsView.tsx`): `bookingValueCents` = SQL `SUM(price_cents)` for non-canceled bookings with `check_in BETWEEN from AND to`; `paymentsCents` = `SUM(amount_cents)` for payments with `date BETWEEN from AND to`; `expensesCents` = `SUM(amount_cents)` for expenses with `date BETWEEN from AND to`; `cashFlowCents = paymentsCents - expensesCents`.

## 6. Idempotency for create/record operations

Applies to `bookings_create`, `payments_record`, `expenses_add`, `apartments_add`.

- Add optional `idempotencyKey` to their schemas. The tool description tells the agent to reuse the same key when retrying the same intended action and derive it from stable business facts (not randomness or call IDs).
- Transaction flow via `store.inTransaction(async (client) => ...)`:
  1. Validate/normalize args with Zod defaults **first**, then compute `argsHash` = SHA-256 hex of canonical JSON (keys sorted alphabetically, no whitespace) of the normalized args excluding `idempotencyKey`.
  2. `INSERT INTO staybook_idempotency (owner_id, tool, idempotency_key, args_hash) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING idempotency_key` (params `[$ownerId, $tool, $idempotencyKey, $argsHash]`).
     - `ON CONFLICT DO NOTHING` avoids aborting the transaction on unique conflicts and waits on any concurrent uncommitted duplicate.
  3. If a row was inserted (new key):
     - run the store write method passing `client`,
     - `UPDATE staybook_idempotency SET result = $4::jsonb WHERE owner_id=$1 AND tool=$2 AND idempotency_key=$3` with params `[$ownerId, $tool, $idempotencyKey, JSON.stringify(result)]`,
     - return `result` (wrapper commits everything together).
  4. If no row was inserted (key exists — concurrent duplicate has already committed by the time `ON CONFLICT` unblocks):
     - `SELECT args_hash, result FROM staybook_idempotency WHERE owner_id=$1 AND tool=$2 AND idempotency_key=$3` on the same client,
     - if `args_hash` matches and `result` is non-null → return `result` (wrapper commits/releases without writing),
     - if `args_hash` differs (or `result` is unexpectedly null) → throw `ConflictException` (`409`) so wrapper rolls back cleanly.
- Repeat-safe cancel: `PostgresBookingStore.cancel` runs `UPDATE staybook_reservations SET canceled=true WHERE owner=$1 AND id=$2 AND NOT canceled RETURNING id`; if no row returned, `SELECT canceled FROM staybook_reservations WHERE owner=$1 AND id=$2` — return `{ ok: true }` only if a row exists and `canceled` is true; otherwise throw `NotFoundException`. Never blindly catch `NotFound` (that would hide cross-owner IDs).

## 7. Agent confirmation (advisory in v1)

AWS Bedrock Agents enforce confirmation with per-action `requireConfirmation: ENABLED` or Return of Control. MCP has no native `requireConfirmation` flag, so v1 approximates it:
- Write tools set MCP tool annotations `readOnlyHint: false`, `destructiveHint: true` (read tools set `readOnlyHint: true`).
- Write tool descriptions say: "Describe the change and ask the user to confirm before calling this tool."
- The copyable setup prompt repeats the rule: confirm every data-changing action with the user first.

This is best-effort only. A server-enforced approval page remains a future milestone.

## 8. Frontend MCP setup page and menu

- Route: add `mcp: '/mcp'` to `frontend/src/app/paths.ts`. `App.tsx` already loops over `Object.values(paths)` and `vite.config.ts` already copies static `index.html` into every path in `paths`, so `/mcp/index.html` is generated automatically for Amplify.
- Menu placement: in `WorkspaceHeader.tsx` `menuFooter`, render `<NavLink to={paths.mcp} onClick={() => setMenuOpen(false)}>` immediately **above** the `Settings` link, labeled `MCP setup`.
- Page wiring: in `WorkspacePage.tsx`, add `mcp: McpSetupPage` to `views` so it receives `{ workspace }` (same prop contract as `SettingsPage` — avoid special-case loading issues; build UI in `frontend/src/features/mcp/`).
- `McpSetupPage` contents:
  - Explanation that connecting an agent grants access to the user's Staybook data and actions run directly.
  - Button **Generate connection** / **Regenerate connection** calling `POST /api/booking/mcp-token` with session + `X-Staybook-Session` (and `X-Staybook: 1`), showing the returned token/config block **once** in a read-only text box with a **Copy** button and a confirmation warning if regenerating (regenerating disconnects old setups).
  - Shows connection status (`GET /api/booking/mcp-token`) on load without ever showing a previously generated token.
  - Copyable setup prompt that includes the server URL (`https://<host>/api/mcp`) and `Authorization: Bearer` instructions, plus the confirmation rule for write tools.

## 9. Side effects and risks

1. **Token leakage = full access to that owner's data until regenerated.** Store only hashes, return raw token once, never put it in URLs/logs, and regenerate on demand.
2. **Confirmation is advisory.** A misbehaving or compromised agent can write immediately; there is no server-enforced approval in v1.
3. **MCP bypasses dashboard review cards and session rules.** MCP requests ignore browser cookies and CSRF checks by design — their security rests entirely on the Bearer token. Never mix session auth into `/api/mcp`.
4. **Global CSRF exemption must stay narrow.** Exempting a broader prefix would open CSRF on token-generation endpoints; use exact `/api/mcp` matching only.
5. **Streamable HTTP over Amplify is unverified** for streaming and reconnects; must be tested on a deployed environment before release.

## 10. Implementation caution and test plan

Take extra care and write tests for these areas:

1. **Transaction and idempotency integrity.**
   - Test that store write methods never use `this.pool` or run nested `BEGIN/COMMIT` when a client is passed.
   - Concurrent duplicate key → exactly one business write, one result; second call returns identical result with no extra row.
   - Same key + different `args_hash` → `409` conflict and zero rows written.
   - Forced error during write → rollback removes both business row and `staybook_idempotency` row (verify via query after rollback).
   - `bookings_cancel` repeated → `{ ok: true }`; other owner's booking → `NotFound`; nonexistent ID → `NotFound`.
2. **Partial-edit non-regression.**
   - Edit only `guest` or only `checkOut` → existing `notes`, `contact`, `paymentStatus`, `address`, and opposite date are preserved; `checkOut <= checkIn` rejected on merge.
3. **Token secrecy and isolation.**
   - Bad/missing token, revoked token, or old token after regeneration → rejected (401/403) before any tool runs.
   - Valid token A cannot read or modify user B's data (test across two owners, including cross-owner `bookings_get`, `bookings_cancel`, `payments_record`).
   - `POST /api/booking/mcp-token` from an MCP client without session → rejected (`401`/`403`); from browser without `X-Staybook` or `X-Staybook-Session` → rejected.
4. **SQL and schema validation.**
   - Add `mcp/mcp.store.ts` (and any new store files containing SQL) to `backend/test/postgres-syntax.test.ts` and verify all SQL parses with `libpg-query` and runs against `pg-mem` / test store fixtures.

## 11. Delivery and verification

1. **Dependencies and TS resolution:** install pinned `@modelcontextprotocol/sdk`, add `tsconfig.json` `paths` for exact SDK entrypoints, verify `npm --prefix backend run build` and `ts-node` test execution work.
2. **Local read-only prototype:** add `McpModule` with `apartments_list` (behind a local test Bearer token or simple fixture) and run a real MCP client against it locally — verify `initialize`, `tools/list`, and `tools/call`.
3. **Schema and token management:** add the migration, `staybook_mcp_connections` store, token generate/hash/resolve, `/api/booking/mcp-token` routes with session + marker + CSRF checks, and unit/HTTP tests for token rotation and bad tokens.
4. **Backend store refactor:** add `inTransaction` and optional-client support to write methods, shared `paymentInput`, SQL-paginated read methods, and partial-merge patch support; run existing backend tests (ensuring HTTP endpoints still pass).
5. **MCP endpoint and read tools:** wire Streamable HTTP transport, exact `/api/mcp` middleware exemption, Bearer-only auth (ignoring cookies), and all read tools; run a real MCP client locally.
6. **Idempotent write tools and cancel:** implement `staybook_idempotency` wrapper and write tools with annotations/descriptions; run concurrency, rollback, conflict, and isolation tests; update `postgres-syntax.test.ts`.
7. **Frontend setup page:** add `paths.mcp`, `McpSetupPage`, menu link before Settings, and Playwright tests for generation, one-time token display, menu placement, and `/mcp` page load.
8. **Amplify verification:** deploy to preview first (not straight to production), test endpoint routing, streaming/reconnect behavior (or documented non-streaming fallback), and real MCP client flows against preview. Full checks: backend `test`/`build`, frontend `typecheck`/`lint`/`build`, relevant Playwright suites.
