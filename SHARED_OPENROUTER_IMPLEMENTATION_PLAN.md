# Shared OpenRouter and per-user usage plan

> **Historical implementation plan.** The shared OpenRouter rollout described here has since been implemented and adapted. This document is retained for design history, not current setup instructions. See [README.md](README.md) and [the backend architecture](backend/ARCHITECTURE.md) for current providers, models, quotas, accounting, and operating behavior.

## Goal and decisions

Staybook will use one business-owned OpenRouter connection for all signed-in owners. Users will no longer connect their own OpenRouter accounts. Version one will use free models only. The business intends to charge monthly for access, but payment collection and provider integration will be designed and implemented later. Per-user usage limits will be configurable, with amounts chosen later.

This is an implementation plan, not an implemented change. The existing Firebase Google sign-in, business data, owner-scoped authorization and booking confirmation remain in place.

## Research findings

- OpenRouter's `openrouter/free` router selects available free models and filters for supported features. Individual free variants end in `:free`. The router may select different models on different requests. Free model availability and quality can vary. [Free router](https://openrouter.ai/docs/cookbook/get-started/free-models-router-playground)
- OpenRouter currently documents 20 requests per minute and 50 per day for `:free` variants, shared by the OpenRouter account. A qualifying credit purchase raises the daily limit to 1,000. Failed attempts also count. Other $0 models can have different limits or account requirements. Verify the actual limits for the chosen router and account before launch. These limits are external and can change. [Free models](https://openrouter.ai/collections/free-models)
- Successful Chat Completions responses include model usage, including token counts and `usage.cost`. Preserve the provider generation ID for later investigation when available. Missing usage, a timeout or a disconnect does not prove that the provider did no work. [Usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting)
- Staybook requires `response_format: json_schema` and `provider.require_parameters: true`. Structured-output support varies by model and endpoint. Verify actual behavior and the current `allow_fallbacks: false` setting against `openrouter/free` in preview. Do not silently fall back to paid models. [Structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs)
- Requests include booking records, guest details and financial data. Providers have different retention and training policies. Review allowed providers, privacy settings, model license and commercial use terms, and data-processing obligations before sending real customer data. A free router can select different providers. If suitable providers are unavailable, fail safely. [OpenRouter privacy](https://openrouter.ai/privacy)
- OpenRouter supports a stable pseudonymous `user` field for Chat Completions. Derive it on the server without names or email addresses. Keep the local ledger as the authoritative source of Staybook owner attribution. [User tracking](https://openrouter.ai/docs/cookbook/administration/user-tracking)

## Current code and scope

- `backend/src/auth/providers/openrouter.ts`, `oauth.service.ts` and `connections.controller.ts` create user-authorized keys. The key and model live in the server session. Remove that flow and its endpoints after the replacement is ready.
- `backend/src/ai/analysis-access.service.ts` and `session-operations.ts` require a session-specific connection ID. Replace this with a shared-provider configuration and retain cancellation, owner isolation and concurrency protection.
- `backend/src/ai/providers/openrouter.ts` parses message text and discards usage. Change it to return typed message, generation ID, model and usage together. `assistant.controller.ts` currently makes one provider call per assistant request; account for each provider call if the workflow grows.
- `frontend/src/features/account` and `use-workspace.ts` show the AI connection modal and block chat when no user key is connected. Remove connection and disconnect UI, stale references and tests. Keep local manual management available when AI is unavailable.
- `migrations/20261220134612_create_staybook_tables.sql` defines existing tables. Add a new ordered migration in root `migrations/`; never edit the applied migration. Keep existing business records and subscriptions.

## Target architecture

1. A user signs in through the existing Firebase flow. The server obtains the authoritative `session.user.id`.
2. The client sends a chat message with a server-recognized idempotency key. It never chooses an owner ID, OpenRouter API key, arbitrary model or quota.
3. The server checks account eligibility and atomically reserves a usage allowance for that owner and a share of global capacity. The initial payment integration is deferred; existing active/free account access remains configurable and must not falsely imply a paid subscription.
4. The server sends a free-only request using the shared secret. Include an opaque stable per-user identifier. Never send raw owner email, key or financial details as metadata.
5. Before returning the validated answer, persist the provider outcome, generation ID, returned model, token usage and cost when available. Keep request and completion content out of the accounting ledger.
6. Return owner-specific usage and availability via authenticated APIs. Confirming a booking proposal continues through the existing validated owner-scoped endpoints.

## Configuration and security

- Keep `OPENROUTER_API_KEY` as a server-only Amplify secret, separate for preview and production. Never place it in `amplify.jsonc`, source, client bundles, logs, database rows, test fixtures or chat. Store only a non-secret key version identifier if needed for auditing. Environment secrets become active on the next deployment.
- Make the configured model default to `openrouter/free`. Validate the model on server startup against an explicit free-only allowlist. Reject paid identifiers and user-supplied model overrides. Disallow paid fallbacks, auto modes, billable tools, plugins and unapproved providers. A key-level limit and account spending controls provide additional protection, not a substitute for allowlisting. Confirm the OpenRouter account and plan support the desired controls.
- Gate AI usage behind an explicit configured state. An absent key or unavailable compatible free model returns a helpful service-unavailable message while bookings remain usable. Rotate or revoke the key through OpenRouter and update the Amplify secret; verify the old key is no longer used after rollout.
- Preserve Firebase session validation, origin checks, secure cookies, request-size limits and existing action validation. Do not grant browser roles direct access to usage tables. Ensure server logs and observability redact tokens, prompts, guest data and provider credentials.
- Before actual AWS changes, check the project plan and spend status, and confirm the selected Region in AWS Settings → View all projects → Overview → Additional Info → Region. Use the existing selected Region. Check AWS Settings → Billing for project spending and any spend limit. Ask whether to retain or clean up any new preview resources after testing.

## Database design

Create a new timestamped PostgreSQL migration with row-level security and no browser-facing grants. Use existing `staybook_users.id` as the owner reference. Specify retention, deletion and audit behavior before production.

### `staybook_ai_requests`

One row per user-visible message attempt, including `id`, owner ID, client idempotency key, created/updated timestamps, status, and a quota reservation reference. Enforce a unique `(owner_id, idempotency_key)`. A request can include multiple provider calls in the future. Avoid storing the user's message or provider response.

### `staybook_ai_generations`

One row per attempted OpenRouter call, including internal call ID, parent request ID, owner ID, requested model, actual model when returned, provider generation ID when available, timestamps, status, input/output/total tokens, provider-reported cost as exact numeric decimal, and usage source. Enforce unique internal call ID and unique non-null provider generation ID. Record unknown token or cost values as `NULL`, never assume zero. Store sanitized error categories only.

Suggested states distinguish `reserved`, `sent`, `succeeded`, `provider_rejected`, `failed`, `canceled` and `unknown`. A failed model response may still have usage; retain it. Mark a paid cost returned from a supposedly free model as an incident and disable further AI calls until investigated.

### Quotas and entitlement

Add per-owner, per-period counters and configurable per-plan limits with explicit reset windows and time zone. Amounts remain undecided. Distinguish user-visible messages from actual provider attempts. Set a separately configurable global daily and per-minute allocation below provider capacity, allowing operational headroom. Define a fair policy when global capacity is exhausted. Database transactions and row locks must reserve and settle counters atomically across instances and parallel sessions.

Retain existing subscription records and statuses. Introduce an entitlement interface that can later be backed by a verified monthly billing system. Version one will not create a payment flow, accept payment, mark accounts paid based on client input, or make provider cost the customer's subscription price. Decide the initial entitlement policy and limit numbers before enabling paid users.

### Accounting lifecycle

- Authenticate and check entitlement before reserving. Insert a request and reserve quota in one transaction. Reject repeated idempotency keys that conflict with the original request.
- Record the generation attempt as `sent` before the network call. Persist returned ID, status and usage independently of whether the model output passes validation or the client remains connected.
- Atomically finalize request state, quota and usage. The policy for rejected and failed requests must be disclosed before payments go live. Keep global provider-attempt counting distinct from customer message allowance.
- If the process stops or the connection drops after sending, mark the call `unknown` after a bounded lease. Do not pretend it was free or retry it automatically. Use a returned generation ID for reconciliation with OpenRouter when available. If no ID was returned, label the result unreconciled and compare aggregate usage with OpenRouter activity; per-user recovery may be impossible.
- Use an idempotent recovery job with bounded backoff for calls with known generation IDs. Reconciliation must not double-count or replace known facts with zero. Alerts should surface unresolved records, failed writes and differences against provider totals. Stop new requests when durable reservation/accounting is unavailable.

## User experience and operations

- Remove provider sign-in, account-switching, user-key management links, connection ID headers and connection modal. Replace them with an assistant availability state and usage summary appropriate to the selected quota policy.
- Show users their own period's messages used and remaining once limits are configured. Do not expose other users, OpenRouter credentials or account-wide financial details. Do not claim availability when the shared key or free capacity is exhausted.
- Provide the owner/operator an access-controlled view of aggregate and per-user usage, token counts, unknown outcomes and global capacity. Until a real administrator authorization model exists, use a restricted operational report, not a public admin route.
- Document one OpenRouter account's shared free limits, possible provider outages, privacy choices, key rotation, reconciliation, and how to check AWS and OpenRouter usage. Never promise uninterrupted service or paid-tier reliability from the free tier.

## Implementation sequence

1. **Baseline and decisions.** Confirm account ownership, OpenRouter policies, model terms, usage allowance, existing deployment and rollback point. Set measurable limits and launch eligibility before charging customers. Confirm Google/Firebase sign-in remains in place.
2. **Usage foundation.** Implement migration, durable request/generation ledger, idempotent reservation and quota transactions. Add repository tests for race conditions and isolation. Add a disabled feature flag so no shared calls run yet.
3. **Provider adapter.** Read shared secret server-side; replace session key access. Parse structured output and usage independently. Persist usage even when model JSON is invalid. Handle `429`, unavailable models, incomplete responses, cancellation and timeout without automatic paid fallback or duplicate request.
4. **Application flow.** Remove individual OpenRouter OAuth and connection UI. Keep per-session cancellation and rate checks, adapting database leases so logout and concurrent sessions work without a connection ID. Show service status and per-user usage without exposing secrets.
5. **Preview.** Configure an isolated preview secret and free model, check model compatibility with synthetic records, and run the tests below. Reconcile recorded events with OpenRouter activity. Do not use actual guest information in the first integration tests.
6. **Rollout.** Back up and verify recovery, deploy to preview and compare usage. Before production, record the exact deployment and obtain the user's go-ahead. A web rollback does not reverse database migrations; use an additive migration and rehearse the rollback. Keep paid access disabled until policy and payment implementation are ready.
7. **Cleanup.** Remove obsolete OAuth code, connection-specific session fields, tests, documentation, unused dependencies and environment settings after the new path is proven. Existing session-held user keys must no longer be read or displayed; clear them safely without touching unrelated user records. Removing local keys does not revoke users' OpenRouter keys. Provide a link or instructions for users who want to revoke those keys themselves; do not revoke them on their behalf.

## Acceptance tests

- Two owners using the same business key see only their own usage and records; server rejects client-supplied owner IDs and cross-owner usage reads.
- New and repeated sign-ins need no OpenRouter connection; logout, account switch and stale tabs cannot submit under the wrong owner.
- Parallel tabs and API instances cannot exceed configured per-user reservations or duplicate an idempotent request. Global capacity is shared fairly and exhaustion is visible.
- `openrouter/free` or an approved `:free` model successfully returns Staybook's strict booking schema. Unsupported schema, free capacity exhaustion and privacy restrictions return safe errors. No paid model or fallback is sent.
- Each provider attempt has an attributable row. Zero tokens/cost remains distinct from missing data. Invalid JSON, error responses, disconnects, process interruption and database failure preserve accurate status. A known generation ID reconciles once; unknown IDs remain visibly unresolved.
- Secrets are absent from client bundles, logs and stored sessions. Two users cannot recover the shared key or other users' usage.
- Migrations apply to an existing populated PostgreSQL database, preserve bookings and subscriptions, and remain compatible with rollback. Builds, meaningful backend tests and browser tests pass. A live preview test with a real shared account validates provider behavior.

## Open decisions before launch

- Monthly subscription prices, payment provider, billing lifecycle and customer-facing terms. Payment implementation is deferred.
- Exact per-user and global limits, reset time zone, fairness rules and treatment of failed requests.
- The initial entitlement policy while payments are not implemented.
- Data retention, allowed providers and regional/privacy requirements for booking data.
- Whether free capacity and output quality are sufficient for a paid service. If not, return to the product decision rather than silently enabling paid inference.
