# Groq-Only AI and Legacy Usage Deletion Design

## Intent and why

Remove OpenRouter from Staybook's runnable application, configuration, operational commands, active documentation, and test fixtures. Groq becomes the only AI provider. The user also selected deletion of historical non-Groq AI accounting rows rather than preserving them in the live database.

This is a behavior-changing application cleanup plus a destructive data migration. Local implementation does not authorize applying that migration to any deployed database.

## Goals

- Use only Groq's `openai/gpt-oss-20b` model through `https://api.groq.com/openai/v1/chat/completions`.
- Require `GROQ_API_KEY` for assistant use and remove provider selection and OpenRouter key configuration.
- Delete OpenRouter-only request options, metadata parsing, usage reconciliation code, operator commands, and tests.
- Delete `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md` and remove references to it from current cleanup documents.
- Remove OpenRouter-specific fields and values from frontend test fixtures.
- Delete historical non-Groq rows from `staybook_ai_generations` and their now-empty parent rows in `staybook_ai_requests` through one new PostgreSQL migration.
- Preserve Groq usage rows, all owner/business data, subscriptions, superusers, the AI safety gate, and the existing assistant confirmation flow.
- Verify builds, backend tests, frontend lint, frontend build, migration behavior, and the absence of retired provider references in runtime code/configuration and active fixtures.

## Non-goals

- No alternative AI provider, fallback router, provider-selection setting, or model-selection input.
- No changes to assistant prompts, booking validation, owner authorization, subscriptions, quotas, or session behavior.
- No new payment integration, admin panel, CloudWatch resources, or AI context-minimization work.
- No deletion or editing of database backups, Git history, untracked research notes, or unrelated user files.
- No deployed secret deletion, provider-account key revocation, preview/production deployment, or live database migration without separate approval.
- No independent verification of a Groq Free plan or live provider charges during local implementation; live acceptance remains separate.

## Anti-goals

- A request can silently fall back to OpenRouter or another provider when Groq fails or is not configured.
- A web rollback is presented as restoring deleted accounting rows.
- A migration deletes Groq records, business records, or requests that still have Groq generations.
- Secrets or real guest data appear in tests, logs, plans, or output.
- An old application instance can continue sending OpenRouter requests after the data-deletion step begins.

## Approaches considered

1. **Complete live removal with historical preservation.** Rejected because the user explicitly selected historical deletion.
2. **Complete live removal plus historical deletion (chosen).** Remove every live OpenRouter path and delete non-Groq accounting rows with a new migration. This meets the requirement but needs backup, maintenance, and a non-code rollback plan.
3. **Groq by default with dormant OpenRouter code.** Rejected because it violates the requirement that Groq is the main and only provider.

## Implementation decisions

### Groq-only model client

Simplify `backend/src/ai/shared-model-client.ts` so its constructor receives only the usage store, Groq key, session salt, and usage limits. Remove the provider constructor argument and provider-selection checks.

The request body uses only Groq-supported fields: `model: 'openai/gpt-oss-20b'`, messages, `max_completion_tokens`, `reasoning_effort: 'low'`, and the existing strict JSON schema. Remove OpenRouter's pseudonymous `user` field, provider routing controls, price ceiling, fallback controls, and `max_tokens`. Keep the HMAC-derived Langfuse user identifier and all existing usage recording, timeout, cancellation, output validation, and sanitized error behavior.

Remove OpenRouter limit-source metadata parsing. Groq `429` responses use the generic `rate_limit` category; Groq `400` responses retain the existing fixed categories. Missing Groq cost remains unknown. If a provider response reports a nonzero cost, retain the existing behavior of recording the failure and disabling new AI reservations.

### Provider wiring and configuration

In `backend/src/booking/booking.module.ts`, construct `SharedModelClient` directly with `process.env.GROQ_API_KEY || ''` and remove `UsageReconciler` registration and imports.

In `backend/.env.example`, remove `OPENROUTER_API_KEY` and `AI_PROVIDER`; retain `GROQ_API_KEY` with guidance to use a confirmed Free plan if zero charges are required. Remove the same two variables from the ignored local `backend/.env` when present, using commands that never print their values. Deployed variables and secrets are handled only through a later approved operational step.

Remove the `reconcile:usage` script from `backend/package.json`.

### Reconciliation and obsolete implementation record

Delete:

- `backend/src/ai/reconcile-generation.ts`
- `backend/src/ai/usage-reconciler.ts`
- `backend/scripts/reconcile-ai-usage.cjs`
- `backend/test/usage-reconciler.test.ts`
- `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md`

Update previous cleanup documents only where they instruct readers to preserve the deleted implementation record. New removal design/plan documents may explain what was retired; active runtime and setup documentation must not describe OpenRouter as available.

### Tests and fixtures

Update `backend/test/shared-model-client.test.ts` so all fixtures construct the Groq-only client without a provider argument. Keep one explicit test that pins the Groq URL, model, strict schema, `max_completion_tokens`, reasoning effort, and absence of provider-routing fields. Update rate-limit expectations to `http_429_rate_limit` and retain tests for unknown usage, nonzero reported cost, malformed output, network failure, and sanitized Groq errors.

Replace non-Groq model strings in `backend/test/usage-store.test.ts` with `groq:openai/gpt-oss-20b`.

Remove `openRouterModel` fixture fields from frontend tests and replace any remaining OpenRouter provider fixture value with Groq. Do not alter unrelated stale fixture fields or frontend behavior in this task.

Add a migration test that creates non-Groq and Groq request/generation fixtures, executes the new migration, and proves that non-Groq generations and their empty parent requests are deleted while Groq generations and their parent requests remain. Also parse the migration with `libpg-query`.

### Documentation

Rewrite the shared-AI sections of `README.md` to describe only Groq, its server-only key, fixed model, token/cost uncertainty, quotas, privacy responsibilities, and safety gate. Remove OpenRouter account limits, reconciliation commands, key-rotation instructions, and retired provider references.

Update `BOOKING_PROJECT_PLAN.md` and `BUSINESS_PLAN.md` only if provider-specific wording is found; their current generic shared-provider wording can remain.

Update the earlier cleanup design, implementation plan, and TODO so they no longer require preserving `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md`.

## Destructive migration

Create `migrations/20261225150000_remove_non_groq_ai_usage.sql` with this logical operation (implemented as two ordered statements because the test database emulator cannot execute data-modifying CTEs):

```sql
DELETE FROM public.staybook_ai_generations
WHERE requested_model NOT LIKE 'groq:%';

DELETE FROM public.staybook_ai_requests
WHERE id NOT IN (
  SELECT request_id FROM public.staybook_ai_generations
);
```

The non-Groq predicate is intentional: OpenRouter was the only other supported provider, and current Groq rows use the `groq:` prefix. It also removes older non-Groq identifiers rather than leaving retired provider history behind.

Deleting generations first satisfies the foreign key. `Staybook` requests are always created with a generation transactionally, so removing parents with no remaining generation deletes only requests emptied by this migration and preserves every request that still has any generation, including a Groq generation in a mixed historical request. No tables, columns, indexes, constraints, or grants change. `staybook_ai_control.enabled` remains unchanged; migration does not automatically re-enable AI.

This migration is irreversible through ordinary application rollback. Restoring deleted rows requires the verified backup or point-in-time recovery. Backups are not edited by this work.

## Deployment and data-safety sequence

Local code and migration-file creation is separate from live execution.

1. Run all local tests and inspect a preview database inventory grouped by `requested_model`, including row counts for non-Groq requests/generations. Do not use real guest content in test output.
2. Obtain explicit approval before creating preview resources or deploying preview. In maintenance mode, drain old instances, verify a restorable backup, then deploy and test the Groq-only application and migration in preview with synthetic records.
3. Confirm that only Groq requests succeed and that missing Groq configuration disables the assistant without blocking manual booking management.
4. Before production, report the exact migration, non-Groq deletion count, backup identifier and recovery verification, selected Region, project plan/spend status, and maintenance/rollback steps. Obtain a fresh explicit production approval.
5. For production, enable maintenance mode, drain old instances, create and verify the production backup, apply the migration/deploy the Groq-only build, verify row counts and application health, then disable maintenance mode.
6. After successful deployment, remove retired provider variables/secrets through approved Amplify operations. Revoke the old provider key at the provider only through a separate deliberate user/operator action; deleting local code does not revoke it.
7. Ask whether to retain or clean up successfully created preview/test resources. A code rollback after deletion still requires backup restoration for the removed rows.

## Acceptance checks

- No OpenRouter request can be constructed or dispatched; missing Groq key never selects another provider.
- Runtime source, scripts, environment examples, active README instructions, and frontend fixtures contain no retired provider configuration.
- No reconciliation imports, background registration, package command, or deleted implementation record remains.
- Migration removes non-Groq accounting while preserving Groq rows and any parent with remaining generations.
- Existing owner isolation, booking confirmation, subscription, quota, and usage tests remain green.
- Backend/frontend builds, backend tests, and frontend lint pass.
- No live migration, deployment, secret deletion, or key revocation occurs without its own explicit approval.
