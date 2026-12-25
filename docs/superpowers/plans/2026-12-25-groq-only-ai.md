# Groq-Only AI and Legacy Usage Deletion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Groq the only AI provider and add a locally verified migration that deletes historical non-Groq AI accounting without affecting Groq or business data.

**Architecture:** Simplify the existing shared model client to one fixed Groq endpoint/model, then remove provider selection and OpenRouter-only reconciliation. Test the destructive SQL against isolated `pg-mem` fixtures, including a mixed request that retains Groq generations. Finish with documentation/fixture cleanup and repository-wide retired-reference checks; live deployment and migration remain separate approvals.

**Tech Stack:** TypeScript, NestJS, Node.js test runner, Zod, PostgreSQL, pg-mem, libpg-query, React Playwright fixtures, Markdown

**Spec:** `docs/superpowers/specs/2026-12-25-groq-only-ai-design.md`

## Global Constraints

- Groq is the only provider: fixed model `openai/gpt-oss-20b`, fixed URL `https://api.groq.com/openai/v1/chat/completions`, and server-only `GROQ_API_KEY`.
- No fallback, provider-selection setting, OpenRouter request option, deployed action, live migration, or provider-key revocation during implementation.
- Delete only the approved source, script, test, and historical-document files. Preserve all business data, subscriptions, superusers, the AI gate, unrelated user work, and Git history.
- The migration removes non-Groq accounting only; parent requests with any remaining generation must survive.
- Never print local/deployed secret values or use real guest data in fixtures.
- Stage exact task files only. The ignored `backend/.env` may be edited without printing or staging it.
- Do not push commits or apply any SQL to a deployed database.

## Review Focus

- Missing Groq configuration must fail before reservation/network I/O and must never invoke another provider; Task 1 adds a no-dispatch test.
- Provider-specific error handling must preserve sanitized Groq categories after routing metadata is removed; Task 1 reruns all client failure cases.
- A mixed historical request can contain non-Groq and Groq generations; Task 3 proves the non-Groq generation is removed without deleting its parent or Groq generation.
- Retired generated/build artifacts and ignored environment values can survive source deletion; Task 2 removes local variables safely and Task 4 rebuilds from a clean backend `dist`.
- Documentation and fixtures can advertise a removed provider even when runtime code is correct; Task 4 checks active runtime/docs/fixtures and earlier cleanup references.

---

### Task 1: Make the shared model client Groq-only

**Files:**
- Modify: `backend/src/ai/shared-model-client.ts`
- Modify: `backend/src/booking/booking.module.ts`
- Modify: `backend/test/shared-model-client.test.ts`

**Interfaces:**
- Consumes: existing `UsageStore`, `ModelTask`, abort, usage-accounting, and Langfuse behavior.
- Produces: `new SharedModelClient(usage, key, userSalt, limits)` with no provider argument; fixed Groq model `groq:openai/gpt-oss-20b` passed to `UsageStore.reserve`.

- [x] **Step 1: Rewrite client tests for the Groq-only contract**

Remove the fixture's provider parameter and construct all clients with four constructor arguments. Replace the OpenRouter success test with assertions that every request uses the Groq URL/model, `max_completion_tokens`, `reasoning_effort: 'low'`, strict JSON schema, and no `provider`, OpenRouter `user`, or `max_tokens` fields. Expect `http_429_rate_limit`. Add `missing Groq key rejects before reservation or fetch`, using empty key and spies that must have zero calls. Keep the existing unknown-usage, nonzero-cost, malformed-output, network-failure, and sanitized-Groq-error cases.

- [x] **Step 2: Run the client tests and watch them fail**

Run: `cd backend && node --test -r ts-node/register test/shared-model-client.test.ts`

Expected: FAIL because the production constructor still expects a provider argument and still defaults to OpenRouter.

- [x] **Step 3: Implement the Groq-only client**

Remove the provider constructor argument and all OpenRouter branches/options/metadata. Use the fixed Groq model, URL, and request fields from the design. Update `booking.module.ts` in the same task so its factory uses the new four-argument constructor with `GROQ_API_KEY`; otherwise the intermediate commit would not compile. Keep HMAC-based Langfuse attribution, existing key/salt checks, reservation order, abort/timeout behavior, usage persistence, and sanitized Groq categories. Remove only the retired metadata source handling; generic `429` classification becomes `rate_limit`.

- [x] **Step 4: Run the client tests and confirm they pass**

Run: `cd backend && node --test -r ts-node/register test/shared-model-client.test.ts`

Expected: all client tests PASS, including zero reservation/fetch calls for an empty key.

- [x] **Step 5: Commit the client change**

```bash
git add backend/src/ai/shared-model-client.ts backend/src/booking/booking.module.ts backend/test/shared-model-client.test.ts docs/superpowers/specs/2026-12-25-groq-only-ai-design.md docs/superpowers/plans/2026-12-25-groq-only-ai.md
git commit -m "refactor: make Groq the only AI provider"
```

### Task 2: Remove provider selection and OpenRouter reconciliation

**Files:**
- Modify: `backend/src/booking/booking.module.ts`
- Modify: `backend/package.json`
- Modify: `backend/.env.example`
- Modify ignored local file: `backend/.env`
- Delete: `backend/src/ai/reconcile-generation.ts`
- Delete: `backend/src/ai/usage-reconciler.ts`
- Delete: `backend/scripts/reconcile-ai-usage.cjs`
- Delete: `backend/test/usage-reconciler.test.ts`

**Interfaces:**
- Consumes: the four-argument `SharedModelClient` constructor from Task 1.
- Produces: wiring that supplies only `GROQ_API_KEY`, with no `AI_PROVIDER`, `OPENROUTER_API_KEY`, `UsageReconciler`, or `reconcile:usage` path.

- [x] **Step 1: Confirm the retired wiring checks fail**

Run:

```bash
! grep -RIn 'OPENROUTER_API_KEY\|AI_PROVIDER\|UsageReconciler\|reconcile:usage' backend/src/booking/booking.module.ts backend/package.json backend/.env.example
```

Expected: FAIL because provider selection and reconciliation are still configured.

- [x] **Step 2: Remove the wiring, scripts, and local secret variables**

Remove reconciliation imports/registration while retaining the Groq-only constructor wiring from Task 1. Delete the listed implementation, script, and test files and the package command. Remove retired variables from `.env.example`. If `backend/.env` exists, rewrite it with Node.js to filter lines beginning `OPENROUTER_API_KEY=` or `AI_PROVIDER=` without logging file contents.

- [x] **Step 3: Verify retired wiring is absent and the backend compiles**

Run:

```bash
! grep -RIn 'OPENROUTER_API_KEY\|AI_PROVIDER\|UsageReconciler\|reconcile:usage' backend/src backend/scripts backend/package.json backend/.env.example
! grep -E '^(OPENROUTER_API_KEY|AI_PROVIDER)=' backend/.env 2>/dev/null
npm --prefix backend run build
```

Expected: both grep checks return no matches and the build PASSes. The grep must not print secret values; the first command scans only key/source text.

- [x] **Step 4: Commit provider and reconciliation removal**

```bash
git add backend/src/booking/booking.module.ts backend/package.json backend/.env.example backend/src/ai/reconcile-generation.ts backend/src/ai/usage-reconciler.ts backend/scripts/reconcile-ai-usage.cjs backend/test/usage-reconciler.test.ts
git commit -m "refactor: remove OpenRouter provider integration"
```

### Task 3: Add and test the non-Groq accounting deletion migration

**Files:**
- Create: `migrations/20261225150000_remove_non_groq_ai_usage.sql`
- Create: `backend/test/non-groq-usage-migration.test.ts`

**Interfaces:**
- Consumes: existing usage schema and `testPool()` from `backend/test/postgres-fixture.ts`.
- Produces: a migration that deletes non-Groq generations and only those deleted parents with no remaining generations.

- [x] **Step 1: Write the failing migration behavior test**

Create a test that loads `20261221195752_create_ai_usage.sql` into `testPool()`, inserts one owner and four requests with:
- one generation requested as `z-ai/glm-5.3:free`;
- one generation requested as `legacy/free`;
- one generation requested as `groq:openai/gpt-oss-20b`;
- one mixed request with two generations, `legacy/mixed` and `groq:openai/gpt-oss-20b`.

Use distinct valid UUIDs for every request, idempotency key, and generation. Execute `20261225150000_remove_non_groq_ai_usage.sql`. Assert that exactly two requests remain (the Groq-only and mixed parents), exactly two generations remain (both Groq), and no remaining model has a non-Groq prefix. Add `await parse(migrationSql)` from `libpg-query`.

- [x] **Step 2: Run the migration test and watch it fail**

Run: `cd backend && node --test -r ts-node/register test/non-groq-usage-migration.test.ts`

Expected: FAIL because the migration file does not exist.

- [x] **Step 3: Implement the migration behavior from the design**

Use two ordered deletes: delete generations with `requested_model NOT LIKE 'groq:%'`, then delete parent requests with no remaining generation (`id NOT IN (SELECT request_id FROM ...)`). This preserves the reviewed behavior while remaining executable in the `pg-mem` test fixture. Add no schema or gate changes.

- [x] **Step 4: Run the migration test and confirm it passes**

Run: `cd backend && node --test -r ts-node/register test/non-groq-usage-migration.test.ts`

Expected: PASS, including the mixed-parent case and SQL parser check.

- [x] **Step 5: Commit the migration and its regression test**

```bash
git add migrations/20261225150000_remove_non_groq_ai_usage.sql backend/test/non-groq-usage-migration.test.ts docs/superpowers/specs/2026-12-25-groq-only-ai-design.md docs/superpowers/plans/2026-12-25-groq-only-ai.md
git commit -m "feat: remove non-Groq AI accounting"
```

### Task 4: Remove remaining documentation/fixture references and verify everything

**Files:**
- Modify: `README.md`
- Delete: `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md`
- Modify: `docs/superpowers/specs/2026-12-25-booking-cleanup-and-operations-design.md`
- Modify: `docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md`
- Modify: `docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md`
- Modify: `frontend/tests/google-signin.spec.ts`
- Modify: `frontend/tests/booking.spec.ts`
- Modify: `frontend/tests/workspace-state.spec.ts`
- Modify: `backend/test/usage-store.test.ts`
- Modify: `docs/superpowers/plans/2026-12-25-groq-only-ai.md`

**Interfaces:**
- Consumes: completed Groq-only code and migration from Tasks 1–3.
- Produces: current docs and fixtures that expose only Groq, with live deletion/deployment steps still explicitly pending approval.

- [x] **Step 1: Confirm active retired-reference checks fail**

Run:

```bash
! grep -RIni 'openrouter' backend/src backend/scripts backend/test backend/.env.example frontend/src frontend/tests README.md SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md
```

Expected: FAIL because documentation, fixtures, and/or the historical implementation record still contain retired references.

- [x] **Step 2: Clean documentation and fixtures**

Rewrite shared-AI README guidance for fixed Groq-only behavior, server-only key, model charges/free-plan caveat, quotas, unknown usage/cost, nonzero-cost safety gate, and lack of automated reconciliation. Delete the historical provider plan and remove preservation references from the three earlier cleanup documents. Remove `openRouterModel` fixture fields and replace remaining OpenRouter fixture provider values with Groq. Replace every non-Groq model fixture in `backend/test/usage-store.test.ts` with `groq:openai/gpt-oss-20b`. Add a Groq-only section to the operations TODO: check local implementation items only; leave preview/production backup, migration, deployed-secret removal, key revocation, and live acceptance unchecked.

- [x] **Step 3: Run retired-reference and regression checks**

Run:

```bash
test ! -e SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md
! grep -RIni 'openrouter' backend/src backend/scripts backend/test backend/.env.example frontend/src frontend/tests README.md
! grep -RIni 'openrouter' docs/superpowers --exclude='2026-12-25-groq-only-ai-design.md' --exclude='2026-12-25-groq-only-ai.md'
npm --prefix backend test
rm -rf backend/dist && npm --prefix backend run build
npm --prefix frontend run build
npm --prefix frontend run lint
git diff --check HEAD~3
```

Expected: no retired references in scoped active files or earlier cleanup docs; all builds/lint/tests and the diff check PASS.

- [x] **Step 4: Mark completed plan steps and commit**

Mark every step in this plan complete, stage only the files listed for this task, and commit:

```bash
git add README.md SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md docs/superpowers/specs/2026-12-25-booking-cleanup-and-operations-design.md docs/superpowers/plans/2026-12-25-booking-documentation-cleanup.md docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md frontend/tests/google-signin.spec.ts frontend/tests/booking.spec.ts frontend/tests/workspace-state.spec.ts backend/test/usage-store.test.ts docs/superpowers/plans/2026-12-25-groq-only-ai.md
git commit -m "docs: complete Groq-only migration guidance"
```

Expected: four local task commits exist, all destructive live actions remain pending, no commit is pushed, and unrelated untracked files are unchanged.
