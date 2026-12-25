# Subscription Button Design (v1, no payment)

Date: 2026-12-25 · Status: draft for approval

## Intent

Let a signed-in user activate a monthly subscription by clicking a button — no payment, no mock checkout. While the subscription is active, the user's AI assistant allowance is 1000 requests per day instead of 10, and the shared project-wide daily cap is raised from 40 to 10,000 by default. Pressing the button confirms with a popup that the subscription is active.

## Goals

- A **Subscribe** button for signed-in users.
- Clicking it immediately activates a one-month subscription for that user on the server.
- A **popup** confirms "Subscription active" after the click.
- An **Unsubscribe** button shown while a subscription is active; clicking it immediately returns the user to the free plan (10/day) and shows a "Subscription canceled" popup after the server confirms.
- Active subscriber: 1000 AI requests/day; free user: 10/day; project-wide daily cap default 10,000/day; project per-minute cap stays 10; superusers stay unlimited.
- Limits read the subscription live, so activation and expiry apply to the next AI request with no restart.
- Keep the door open for real Bank of Georgia payments later without changing subscription rules, UI shape, or limit logic.

## Non-goals (v1)

- No payment provider, no Bank of Georgia integration, no simulated checkout — just an activate button.
- No prices, invoices, or receipts.
- No renewal charges or failed-payment states.
- Activation lasts 30 days; after it passes the user is back to 10/day and can press Subscribe again. Unsubscribe ends it early.
- No admin panel or admin UI changes.
- No new database migration — the existing `staybook_subscriptions` table is enough.

## Anti-goals

- A client must not be able to grant itself 1000/day by sending a plan, limit, or status in a request body; the server alone sets plan, status, and period end.
- The subscribe endpoint must not accept anonymous requests or another user's ID.
- Expired subscriptions must not keep the 1000/day allowance.

## Constraints from the current app

- `staybook_subscriptions(user_id, plan default 'free', status active|past_due|canceled|expired, period_end bigint, updated_at)` already exists; `PostgresStore.login` creates a row for Google users; `/api/session` already returns `subscription` (`plan`, `status`, `periodEnd`), and `AccountDialog` displays it.
- `UsageStore.reserve` reads fixed limits passed from `SharedModelClient` (`ownerDaily` from `AI_OWNER_DAILY_LIMIT` default 10, `globalDaily` default 40, `globalMinute` default 10); superusers bypass all limits.
- `GET /api/booking/assistant/usage` returns `used` and `limit` (null for superusers).
- POST routes go through same-origin + `X-Staybook: 1` checks; session cookie + `X-Staybook-Session` marker authenticate the user.
- Settings web (`SettingsPage.tsx`) is a list of cards/options; a settings dialog pattern already exists (`AccountDialog`).
- No live payment step exists yet; BOG Payment Manager (`docs/research/bog-payments-api.md`) is the intended future provider.

## Approaches considered

1. **Self-serve button on the existing subscription record (chosen).** Endpoint activates the user's row in `staybook_subscriptions`; `UsageStore` checks it for the daily limit; Settings page button + popup. Smallest change, uses existing schema/session/UI, future BOG checkout can later replace the activate step.
2. **Subscription module with `PaymentGateway` interface + simulated gateway.** Cleaner long-term boundary, but adds an abstraction and fake checkout that v1 does not need; rejected for now, can be introduced when BOG work starts.
3. **Admin/DB-only activation.** No user button; contradicts the request for a user-facing button.

## Decided behavior

### Activation

- New endpoint `POST /api/subscription/subscribe` (routes `subscription`).
- Requires a valid signed-in session (`401` otherwise); the user ID comes from the session only.
- On success, sets `plan = 'subscriber'`, `status = 'active'`, `period_end = now + 30 days`, `updated_at = now`; inserts a row if the user has none (e.g. local preview).
- If the user already has an active unexpired subscription, return it unchanged (no stacking/extending).
- Response: `{ plan, status, periodEnd }`.
- Subscription is considered active when `status = 'active'` and `plan <> 'free'` and `periodEnd > now`; otherwise the user is treated as free. Expiry needs no cron — it is evaluated on every read (and `GET /api/session` can report the stored row as-is).

### Deactivation

- New endpoint `POST /api/subscription/unsubscribe`.
- Requires a valid signed-in session (`401` otherwise); the user ID comes from the session only.
- On success, sets `plan = 'free'`, `status = 'active'`, `period_end = null`, `updated_at = now`; if the user has no row, returns the free state `{ plan: 'free', status: 'active', periodEnd: null }` without error.
- Response: `{ plan: 'free', status: 'active', periodEnd: null }`; idempotent if already free.
- The user's effective AI limit returns to 10/day on the next request.

### Limits

- Effective owner daily limit: active subscriber → 1000 (`AI_SUBSCRIBER_DAILY_LIMIT` default 1000), otherwise 10 (`AI_OWNER_DAILY_LIMIT` default 10).
- Project-wide daily cap default changes from 40 to **10,000** (`AI_GLOBAL_DAILY_LIMIT`); project minute cap stays 10 (`AI_GLOBAL_MINUTE_LIMIT`).
- `UsageStore.reserve` checks the owner's subscription inside the existing locked transaction and applies the matching owner limit; the shared counters still include all requests and share the 10,000 cap. Superusers remain unlimited and excluded from shared counts as today.
- `GET /api/booking/assistant/usage` returns the effective limit (1000 for an active subscriber, 10 for free, null for superusers) so the assistant header shows the right "x of y used".
- Stored subscription is read live on every reserve/usage call; no caching that would delay activation or expiry.

### Frontend

- Dedicated **Subscription** page at `/subscription`, reachable from a **Subscription** menu item (Crown icon) placed directly before **Settings** in the workspace menu. The page is intentionally minimal: a heading, one card showing the current plan, daily allowance, primary action, a one-line note, and a short "What's included" list. No usage meter, comparison table, or hero banner.
- Plan card:
  - Free/expired user: shows the Free plan, 10/day allowance, and a **Subscribe** button. While the request is pending, disable the button.
  - Active subscriber: shows Active badge, 1,000/day allowance, end date copy "Active until …", and an **Unsubscribe** button. While pending, disable the button.
- On Subscribe click: open a confirmation dialog ("Start your subscription?") with **Subscribe** and **Cancel** buttons. Only after the user confirms, call `POST /api/subscription/subscribe`. On success, refresh the session and usage and update the card to the subscriber state directly — no success popup. If the request fails, the confirmation closes and an inline error appears on the card instead. The confirmation dialog closes via Cancel, Escape, or backdrop click; it cannot be dismissed while the request is pending.
- On Unsubscribe click: open a confirmation dialog ("Unsubscribe?") with **Unsubscribe** and **Keep subscription** buttons. Only after confirmation, call `POST /api/subscription/unsubscribe`. On backend success, refresh the session and usage and return the card to the free state (Subscribe button visible) directly — no success popup. On failure, the confirmation closes and an inline error appears.
- After either change, refresh `/api/booking/assistant/usage` so the page usage meter and assistant panel show the new limit.
- Settings page keeps Account and Privacy options only.
- Surface network/server errors inline on the card.
- The assistant usage indicator automatically reflects the new limit after refresh.

### What the builder may decide

- Exact card copy, icon, and popup wording beyond the required "Subscription active" message.
- Whether the popup is a native `<dialog>` local to Settings or reuses the account dialog styling.
- Test layout and fixtures.

## Verification expectations

- Backend: subscribe endpoint returns 401 signed out, sets active subscription and 30-day period, does not extend when clicked again; unsubscribe returns 401 signed out, returns the user to free with 10/day, and is idempotent; expired subscription falls back to 10; `UsageStore` allows >10 and up to 1000 for an active subscriber, still blocks free user at 10 after unsubscribe and after expiry, enforces the 10,000 shared daily cap and 10/minute cap, and keeps superusers unlimited; `assistant/usage` returns 1000/10/null correctly.
- Frontend: Subscription menu item appears directly before Settings and opens `/subscription` with the benefits and comparison content; plan card shows Subscribe when free; clicking Subscribe/Unsubscribe opens a confirmation dialog and no API call happens until confirmed; canceling the confirmation leaves the plan unchanged; after successful confirmation the active/free card state updates directly with no success popup; failures show inline errors and close the confirmation; existing workspace/account tests still pass.
- `npm --prefix backend test`, `npm --prefix backend run build`, `npm --prefix frontend run build`.

## Open item for approval

- 30 days from activation — confirm or adjust.
