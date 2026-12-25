# Subscription Button Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in user click a Subscribe button and instantly get an active one-month subscription that raises their AI assistant daily allowance to 1000 requests, with a "Subscription active" popup shown after the server confirms.

**Architecture:** The existing `staybook_subscriptions` row is flipped to `plan='subscriber', status='active', period_end=now+30d` by a new session-protected `POST /api/subscription/subscribe` endpoint. `UsageStore` reads the row live on every reserve to pick 10 vs 1000 for the owner and the shared daily cap default rises to 10,000. A Settings page card calls the endpoint and opens a native `<dialog>` popup on success.

**Tech Stack:** NestJS, PostgreSQL (`pg`), Zod, Node test runner (`node --test -r ts-node/register`), React 19, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-25-subscription-button-design.md`

## Global Constraints

- No payment provider, no fake checkout, no new migration — reuse `staybook_subscriptions` (`plan` default `'free'`, `status` in `active|past_due|canceled|expired`, `period_end` bigint nullable, `updated_at` bigint).
- Subscription is active only when `status='active'`, `plan <> 'free'`, and `period_end > now`.
- Activation sets `plan='subscriber'`, `status='active'`, `period_end = now + 30 days`; clicking again while active returns the existing subscription unchanged (no extension).
- Limits: free owner 10/day (`AI_OWNER_DAILY_LIMIT`, default 10); subscriber 1000/day (`AI_SUBSCRIBER_DAILY_LIMIT`, default 1000); shared project daily cap default changes 40 → 10000 (`AI_GLOBAL_DAILY_LIMIT`); minute cap unchanged 10 (`AI_GLOBAL_MINUTE_LIMIT`); superusers remain unlimited and excluded from shared counts.
- The popup opens only after a successful server response; on failure show an inline error and no popup.
- Never accept plan/status/limit from the request body; user ID comes only from the session; unauthenticated subscribe returns 401.

## Review Focus

- Subscriptions that are canceled, past_due, `plan='free'`, or expired (`period_end <= now`, including exactly zero/missing) must all fall back to 10/day — tests must cover each status value and a null period end.
- Repeated Subscribe clicks and concurrent activation must not extend or corrupt the 30-day period.
- A subscribed user must still be blocked by the 10,000 shared daily cap and the 10/minute cap, and superusers must still bypass everything.
- Subscribe must work for users with no existing `staybook_subscriptions` row (local preview) as well as Google users.
- Popup must not appear for 401/500 responses; after success the card must stop showing the Subscribe button and display the active state/date.

---

### Task 1: Backend subscription state and activation endpoint

**Files:**
- Create: `backend/src/auth/subscription.ts`
- Modify: `backend/src/auth/postgres-store.ts`
- Modify: `backend/src/auth/session.service.ts`
- Modify: `backend/src/auth/auth.controller.ts`
- Test: `backend/test/store.test.ts`
- Test: `backend/test/auth-http.test.ts`

**Interfaces:**
- Produces:
  - `isSubscriptionActive(subscription: { plan: string; status: 'active'|'past_due'|'canceled'|'expired'; periodEnd: number | null } | null | undefined, now?: number): boolean`
  - `PostgresStore.activateSubscription(userId: string, now?: number): Promise<{ plan: string; status: 'active'|'past_due'|'canceled'|'expired'; periodEnd: number | null }>`
  - `SessionService.subscribe(request: Request)` returning the subscription object
  - `POST /api/subscription/subscribe` → `{ plan, status, periodEnd }` (401 without session)

- [ ] **Step 1: Write failing tests** in `backend/test/store.test.ts` for active/expired/canceled/free helper cases, first activation (30 days), idempotent second click, expired reactivation, missing-row insert; and in `backend/test/auth-http.test.ts` for 401 signed out and 201 signed in.
- [ ] **Step 2: Run tests** `node --test -r ts-node/register test/store.test.ts test/auth-http.test.ts` → fail.
- [ ] **Step 3: Implement** the helper, store transaction (SELECT then INSERT/UPDATE, preserve active row), session method, controller route.
- [ ] **Step 4: Run tests** → pass.
- [ ] **Step 5: Commit**

### Task 2: Subscription-aware AI limits

**Files:**
- Modify: `backend/src/ai/usage-store.ts`
- Modify: `backend/src/booking/booking.module.ts`
- Modify: `backend/src/booking/assistant.controller.ts`
- Test: `backend/test/usage-store.test.ts`

**Interfaces:**
- Consumes: `staybook_subscriptions` rows from Task 1.
- Produces:
  - `UsageLimits = { ownerDaily: number; subscriberDaily: number; globalDaily: number; globalMinute: number }`
  - `UsageStore.isSubscribed(ownerId: string): Promise<boolean>`
  - `GET /api/booking/assistant/usage` returns `limit: 1000` for active subscribers, `10` for free, `null` for superusers.

- [ ] **Step 1: Write failing tests** in `usage-store.test.ts`: active subscriber can exceed 10 up to 1000; non-subscriber blocked at 10; subscriber still blocked at globalDaily; subscriber still blocked at globalMinute; `isSubscribed` SQL checks `staybook_subscriptions`, `plan <> 'free'`, `status='active'`, `period_end > now`.
- [ ] **Step 2: Run** `node --test -r ts-node/register test/usage-store.test.ts` → fail.
- [ ] **Step 3: Implement** exported limit constants with new defaults (10000 shared daily, 1000 subscriber), subscription lookup inside `reserve` transaction, `isSubscribed`, updated module factory and `assistant/usage`.
- [ ] **Step 4: Run tests** → pass.
- [ ] **Step 5: Commit**

### Task 3: Frontend Subscribe button, popup, and active state

**Files:**
- Modify: `frontend/src/shared/types/models.ts`
- Modify: `frontend/src/shared/services/client.ts`
- Create: `frontend/src/features/workspace/components/WorkspacePage/SubscriptionCard.tsx`
- Modify: `frontend/src/features/workspace/components/WorkspacePage/SettingsPage.tsx`
- Modify: `frontend/src/features/workspace/components/WorkspacePage/WorkspacePage.module.css`
- Test: `frontend/tests/subscription.spec.ts`

**Interfaces:**
- Consumes: `POST /api/subscription/subscribe` from Task 1 and `/api/session` subscription.
- Produces: `Subscription` type `{ plan: string; status: 'active'|'past_due'|'canceled'|'expired'; periodEnd: number | null }`; `api.subscribe(): Promise<Subscription>`; `SubscriptionCard({ account })`.

- [ ] **Step 1: Write failing Playwright test** `subscription.spec.ts`: free user sees Subscribe; click calls endpoint and shows dialog "Subscription active"; card then shows active status/date without Subscribe button; failed endpoint shows error and no dialog.
- [ ] **Step 2: Run** `npm --prefix frontend run test -- subscription.spec.ts` (needs no server; uses route mocks per existing specs) → fail.
- [ ] **Step 3: Implement** types/client, card + dialog + styles, render card in Settings page. Dialog opens only after `api.subscribe()` and `account.refresh()` succeed.
- [ ] **Step 4: Run** Playwright spec, `npm --prefix frontend run build`, `npm --prefix frontend run lint` → pass.
- [ ] **Step 5: Commit**

### Task 4: Docs and full verification

**Files:**
- Modify: `README.md` (AI limits paragraph: shared default 10000, subscriber 1000/day)
- Modify: `frontend/src/features/workspace/components/WorkspacePage/HelpPage.tsx` (mention free 10/day and subscribers 1,000/day)
- [ ] **Step 1: Update copy** in README and Help page.
- [ ] **Step 2: Run full verification:** `npm --prefix backend test`, `npm --prefix backend run build`, `npm --prefix frontend run build`, `npm --prefix frontend run lint`, `npm --prefix frontend run test`.
- [ ] **Step 3: Commit**

---

### Task 5: Unsubscribe button and endpoint

**Files:**
- Modify: `backend/src/auth/postgres-store.ts`
- Modify: `backend/src/auth/session.service.ts`
- Modify: `backend/src/auth/auth.controller.ts`
- Modify: `frontend/src/shared/services/client.ts`
- Modify: `frontend/src/features/workspace/components/WorkspacePage/SubscriptionCard.tsx`
- Test: `backend/test/store.test.ts`, `backend/test/auth-http.test.ts`, `frontend/tests/subscription.spec.ts`

**Interfaces:**
- Consumes: active subscription from Tasks 1–3.
- Produces:
  - `PostgresStore.deactivateSubscription(userId: string, now?: number): Promise<{ plan: 'free'; status: 'active'; periodEnd: null }>`
  - `SessionService.unsubscribe(request: Request)`
  - `POST /api/subscription/unsubscribe` → `{ plan: 'free', status: 'active', periodEnd: null }` (401 without session)
  - `api.unsubscribe(): Promise<Subscription>`
  - Active subscriber card shows an **Unsubscribe** button; success returns to free state with the "Subscription canceled" popup.

- [ ] **Step 1: Write failing tests** — store: deactivate resets active subscriber to free/null and is idempotent when already free or missing row; HTTP: 401 signed out, 201 signed in and session subscription becomes free; Playwright: active subscriber sees Unsubscribe, click returns to free card + "Subscription canceled" popup, failed unsubscribe shows inline error/no popup.
- [ ] **Step 2: Run tests** → fail.
- [ ] **Step 3: Implement** store method, session/controller route, client method, button + popup state in `SubscriptionCard`.
- [ ] **Step 4: Run backend tests, frontend Playwright + build + lint** → pass.
- [ ] **Step 5: Commit**

---

### Task 6: Dedicated Subscription page and menu item

**Files:**
- Modify: `frontend/src/app/paths.ts`
- Modify: `frontend/src/features/workspace/components/WorkspaceHeader/WorkspaceHeader.tsx`
- Modify: `frontend/src/features/workspace/hooks/use-workspace-data.ts`
- Modify: `frontend/src/features/workspace/hooks/use-workspace.ts`
- Modify: `frontend/src/features/workspace/components/WorkspacePage/WorkspacePage.tsx`
- Modify: `frontend/src/features/workspace/components/WorkspacePage/SettingsPage.tsx`
- Create: `frontend/src/features/workspace/components/SubscriptionPage/SubscriptionPage.tsx`
- Create: `frontend/src/features/workspace/components/SubscriptionPage/SubscriptionPage.module.css`
- Delete: `frontend/src/features/workspace/components/WorkspacePage/SubscriptionCard.tsx`
- Test: `frontend/tests/subscription.spec.ts`

**Interfaces:**
- Produces: `paths.subscription = '/subscription'`; workspace menu link **Subscription** directly before **Settings**; `SubscriptionPage` with hero, plan card, daily usage meter, benefits list, Free vs Subscriber table, Subscribe/Unsubscribe buttons, and popup dialog; `workspace.refreshUsage()` refreshes `/api/booking/assistant/usage` after a plan change.

- [ ] **Step 1: Write failing Playwright test** covering menu order (Subscription immediately before Settings), navigation to `/subscription`, benefits/comparison content, and plan change flows on the new page.
- [ ] **Step 2: Implement** path, menu link, route view, workspace usage refresh, page component and styles; remove card from Settings.
- [ ] **Step 3: Run** `npm --prefix frontend run build`, `npm --prefix frontend run lint`, and Playwright `subscription.spec.ts` → pass.
- [ ] **Step 4: Commit**

---

### Task 7: Confirmation dialogs for Subscribe and Unsubscribe

**Files:**
- Modify: `frontend/src/features/workspace/components/SubscriptionPage/SubscriptionPage.tsx`
- Modify: `frontend/src/features/workspace/components/SubscriptionPage/SubscriptionPage.module.css`
- Test: `frontend/tests/subscription.spec.ts`

- [ ] **Step 1: Write failing Playwright tests** for confirmation dialogs: clicking Subscribe/Unsubscribe opens a confirmation dialog and makes no API call; Cancel/Keep subscription closes it with no change; confirming makes the API call and then shows the success popup; failure shows inline error and no popup.
- [ ] **Step 2: Implement** `confirm` state + confirmation `<dialog>` with pending-safe dismiss; keep existing success notice dialog after backend success.
- [ ] **Step 3: Run** build, lint, and `subscription.spec.ts` → pass.
- [ ] **Step 4: Commit**
