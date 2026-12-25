# Booking Cleanup and Future Operations Design

## Intent

Make the repository describe one product—the Staybook apartment booking manager—and remove the unusable GitHub Pages deployment path. Record security, data-lifecycle, recovery, and AI-operations work as separate future plans without implementing that work now.

## Decisions

- The product is a private, mobile-first booking manager for independent property owners, not a financial-analysis tool for bookkeepers.
- Replace the three finance-focused documents with one booking-focused business plan.
- Keep `BOOKING_PROJECT_PLAN.md` as the product requirements document and `SHARED_OPENROUTER_IMPLEMENTATION_PLAN.md` as the historical shared-AI implementation record.
- Use AWS Amplify Gen 3 as the only documented application hosting path. Remove the GitHub Pages workflow and its setup instructions.
- Do not build an admin panel now. Do not change the existing superuser quota exemption or any applied migration.
- Keep the current no-payment subscription behavior unchanged for now.
- Security headers, account/data lifecycle, backup/restore, and AI monitoring are deferred. Their implementation requires separate review and, where applicable, explicit approval for AWS resources and deployment.

## Goals

- Remove contradictory product and billing guidance.
- Replace `BUSINESS_PLAN.md` with a booking-focused customer hypothesis, pilot, operating constraints, validation metrics, and explicit non-goals.
- Stop future GitHub Pages deployments from this repository and remove references to that path.
- Explain how the assistant can answer questions with relevant, minimized data rather than the complete workspace.
- Define future plans for security headers, data lifecycle and recovery, and AI monitoring.
- Preserve all unrelated tracked and untracked user work, including existing admin design notes.

## Non-goals

- No changes to assistant prompts, record selection, models, providers, quotas, subscriptions, booking behavior, or frontend routes.
- No admin panel, superuser-management UI, new migrations, or edits to applied migrations.
- No CSP/HSTS enforcement, account deletion/export endpoints, backup jobs, metrics, alarms, dashboards, notification topics, or other AWS resources now.
- No production deployment or remote GitHub Pages configuration change as part of the file cleanup.
- No full channel manager, guest booking site, online payment integration, or accounting-grade reporting in the new business plan.

## Approaches

### Documentation and hosting cleanup

1. **Replace and remove (chosen).** Delete `AI_INTEGRATION_PLAN.md` and `BILLING_IMPLEMENTATION_PLAN.md`; replace the contents of `BUSINESS_PLAN.md`; delete `.github/workflows/static.yml`; remove the GitHub Pages section from `frontend/README.md`. This leaves one clear product and one viable hosting path.
2. **Archive historical documents.** Keeping the finance documents in an archive would preserve history already available in Git while continuing to add repository clutter. Rejected.
3. **Keep GitHub Pages as a frontend demo.** It cannot provide the same-origin NestJS API required by sign-in and bookings, so it would publish a nonfunctional product. Rejected.

Removing the workflow stops future deployments after the change reaches the default branch. It does not unpublish an already-deployed GitHub Pages site; that remote action is separate and requires confirmation.

### Relevant-data assistant answers (future implementation, not this cleanup)

Send different minimum context by task: date-matched properties and reservations for availability; server-calculated totals and necessary source rows for financial questions; the selected booking and apartment notes for a guest-message draft; no business records for general application help. If the available records cannot support an answer, the model must say so rather than invent facts. Every proposed mutation still requires owner confirmation and server validation.

### Superuser provisioning explanation (future practice only)

Audited provisioning means granting extraordinary access through a deliberate, repeatable operational action rather than embedding a person's user ID in a schema migration. A future runbook or script should verify the exact authenticated user ID, require explicit operator confirmation, record who granted or revoked access, when, and why, and verify the resulting database row. It does not require an admin panel. The current migration and existing superuser remain untouched in this cleanup.

### Security headers plan (deferred)

Use the existing Express/NestJS setup in `backend/src/http/configure.ts`; do not add an Amplify-only configuration that local and API tests cannot verify.

1. Add focused tests for CSP, `frame-ancestors`, `X-Frame-Options`, HSTS, and preservation of the existing no-store/referrer/nosniff behavior.
2. Introduce a report-only CSP in preview. Allow the React application's own assets and only the Firebase/Google endpoints observed in sign-in tests. Block plugins, base-URI changes, and framing.
3. Apply HSTS only on hosted HTTPS responses. Start without `preload`; add `includeSubDomains` only after confirming every relevant subdomain supports HTTPS.
4. Use CSP `frame-ancestors 'none'` as the primary clickjacking control and `X-Frame-Options: DENY` for older clients.
5. Run sign-in, booking, assistant, font, asset, and mobile browser checks. Enforce CSP only after report-only preview evidence shows no required flow is blocked.

### Account, data lifecycle, backup, and restore plan (deferred)

1. Publish a plain-language data inventory covering owner profiles, properties, reservations, guest contact/details, payments, expenses, sessions, AI accounting, optional tracing, logs, and backups. Do not claim that prompts or model output are stored; the current ledger intentionally excludes them.
2. Provide an authenticated JSON export containing the owner's business records and subscription state, with a documented schema version. Exclude server secrets, other owners' data, session markers, and provider credentials.
3. Provide irreversible account deletion after an explicit confirmation step. Delete owner business data and AI accounting in one database transaction, revoke every session belonging to that owner, and prevent late requests from recreating a session. Do not delete the person's Google account or claim to delete Firebase identity data. Explain that signing in again starts an empty Staybook account.
4. Proposed starting retention values for review: expired session/revocation rows removed after 24 hours; AI request/generation operational rows retained for 90 days unless needed for an incident; owner business records retained until owner deletion; backups retained for 30 days. Legal, tax, payment, or incident holds must be added before real billing if applicable.
5. Prefer the Amplify managed PostgreSQL recovery facilities supported in the selected Region. Document their actual recovery point and recovery procedure before adding any separate export job. Never edit an applied migration or use a web rollback as a database rollback.
6. Define an initial recovery objective of restoring a backup no more than 24 hours old within one business day, subject to platform capabilities. Rehearse restoration into an isolated preview using synthetic data, verify row counts and application sign-in/booking flows, and never overwrite production during a drill.
7. Run the restore drill quarterly and after any migration that changes deletion or ownership behavior. Record the backup time, restore time, verification result, and operator without including guest data in the record.

### AI monitoring and emergency-response plan (deferred)

Use classic CloudWatch with the existing Amplify Gen 3 logs and metrics. Do not introduce CloudWatch Omni or an admin UI for this work. Keep Langfuse as optional tracing, not the sole operational alert path.

1. Emit low-cardinality operational events/metrics for request outcome, provider, sanitized error category, latency, unknown generations, owner versus global quota rejection, and AI gate state. Never emit owner IDs, session IDs, request IDs, guest data, prompts, responses, API keys, or exact provider error bodies as metric dimensions or logs.
2. Add an operator report/query for unresolved requests and generations, provider failure rate, global quota exhaustion, reported nonzero costs, and the current `staybook_ai_control.enabled` state.
3. Establish a preview baseline before fixing production alarm thresholds. Proposed initial alarms for review: any nonzero-cost emergency shutdown; unknown generations unresolved for more than 15 minutes; repeated global quota rejection; and elevated provider failure rate over a minimum request volume. Use M-of-N evaluation and explicit missing-data treatment to reduce false alarms.
4. Create CloudWatch alarms and notification delivery only after the user approves the exact thresholds, notification destination, selected Region, spend impact, and resource creation. Check for existing alarm names before any upsert.
5. Document the emergency runbook: stop new AI reservations through the existing control row; leave manual booking management available; investigate provider activity and unresolved ledger rows; reconcile known generation IDs; communicate affected-user impact; and re-enable only through a deliberate operator action after the cause is resolved.
6. Test simulated provider failure, quota exhaustion, unknown usage, nonzero cost, and recovery in preview. Verify that alerting and shutdown never expose customer content and that re-enabling does not replay inference automatically.

## Global Constraints

- Use the project's assigned AWS Region for all future Regional resources; no cross-Region replication or deployment.
- Confirm the selected Region, project plan, and spend status before any future AWS resource work.
- Obtain explicit approval before production deployment, alarm/notification creation, destructive operations, or billable resources.
- Ask whether to retain or clean up successfully created test resources after future AWS work.
- Keep new migrations additive and never modify an applied migration.
- Keep secrets server-side and customer content out of logs, metrics, plans, test fixtures, and export examples.

## Verification

For the immediate cleanup, verify that no active document links to the deleted finance plans or GitHub Pages workflow, that the new business plan links correctly to the booking plan and architecture, and that `git diff --check` passes. Run the existing backend/frontend builds and backend tests as a regression check even though application code is unchanged.

Each deferred implementation plan must include its own focused tests, preview verification, rollback path, and explicit AWS approval checkpoints.
