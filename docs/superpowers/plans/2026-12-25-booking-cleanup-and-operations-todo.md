# Staybook Cleanup and Operations TODO

**Status:** Immediate cleanup complete — deferred items remain pending
**Design:** [Booking Cleanup and Future Operations Design](../specs/2026-12-25-booking-cleanup-and-operations-design.md)
**Updated:** 2026-12-25

Use `- [x]` only after the item's verification is complete. Keep future AWS resources, production deployments, and destructive remote actions blocked until separately approved.

## 1. Decisions and scope

- [x] Choose the apartment booking manager as the product direction.
- [x] Answer whether the model can still answer questions with minimized data: yes, using task-relevant records and server-calculated figures.
- [x] Decide not to build an admin panel now.
- [x] Keep the current no-payment subscription behavior unchanged for now.
- [x] Leave existing superusers and applied migrations unchanged.
- [x] Document the cleanup and future operations design.
- [x] Approve the documented cleanup scope.
- [x] User confirmed remote GitHub Pages unpublication; file cleanup alone did not unpublish it.

## 2. Immediate documentation cleanup

- [x] Delete `AI_INTEGRATION_PLAN.md`.
- [x] Delete `BILLING_IMPLEMENTATION_PLAN.md`.
- [x] Replace `BUSINESS_PLAN.md` with a booking-focused plan covering:
  - [x] Independent-property-owner customer hypothesis.
  - [x] Current booking, payment, expense, reporting, and AI capabilities.
  - [x] Customer-discovery and pilot steps.
  - [x] Measurable pilot success criteria.
  - [x] Free-AI and operating constraints.
  - [x] Explicit non-goals: no channel manager, guest booking site, online payments, admin panel, or accounting-grade reports for now.
- [x] Preserve `BOOKING_PROJECT_PLAN.md` as the product requirements document.
- [x] Check that active documentation contains no links to the deleted finance plans.
- [x] Update the booking plan's current implementation section and remove obsolete SQLite, owner-funded AI, and undecided-hosting guidance.
- [x] Mark the three finance-assistant examples as legacy and remove their dead prompt links.
- [x] Check relative links across all tracked Markdown documents.

## 3. Remove GitHub Pages deployment

- [x] Delete `.github/workflows/static.yml`.
- [x] Remove the GitHub Pages section from `frontend/README.md`.
- [x] Check that active documentation and workflows contain no GitHub Pages deployment references.
- [x] Keep Amplify Gen 3 as the documented application hosting path.
- [x] User confirmed the existing remote Pages site was unpublished; no independent URL check was performed by the agent.

## 4. Verify the immediate cleanup

- [x] Run `git diff --check`.
- [x] Run `npm --prefix backend run build`.
- [x] Run `npm --prefix frontend run build`.
- [x] Run `npm --prefix backend test`.
- [x] Run `npm --prefix frontend run lint`.
- [x] Review the final diff and confirm unrelated tracked and untracked files were not changed.

## 5. Future: minimize assistant context

**Status:** Not scheduled; no assistant changes are included in the immediate cleanup.

- [ ] Create representative tests for availability, financial questions, guest-message drafts, general help, and insufficient data.
- [ ] Select only date-matched properties/reservations for availability requests.
- [ ] Use server-calculated totals and necessary source rows for financial questions.
- [ ] Send only the selected booking and relevant apartment notes for guest-message drafts.
- [ ] Send no business records for general application help.
- [ ] Make insufficient-context responses explicit; never invent missing facts.
- [ ] Add prompt-injection cases using malicious text in booking and apartment notes.
- [ ] Measure answer quality, context size, latency, and provider cost before and after the change.

## 6. Future: security headers

**Status:** Planned in the design; implementation not approved yet.

- [ ] Turn the security section of the design into a standalone implementation plan.
- [ ] Add failing tests for CSP, `frame-ancestors`, `X-Frame-Options`, HSTS, and existing security headers.
- [ ] Add report-only CSP through `backend/src/http/configure.ts`.
- [ ] Allow only application assets and required Firebase/Google endpoints identified by tests.
- [ ] Block framing with CSP `frame-ancestors 'none'` and `X-Frame-Options: DENY`.
- [ ] Enable HSTS only for hosted HTTPS responses, initially without `preload`.
- [ ] Verify sign-in, bookings, assistant, assets, fonts, and mobile flows in preview.
- [ ] Review report-only results, then approve and enforce CSP.
- [ ] Document rollback and browser troubleshooting steps.

## 7. Future: account data, retention, backup, and restore

**Status:** Planned in the design; retention values and implementation require review.

- [ ] Turn this section into a standalone implementation plan.
- [ ] Publish the data inventory and plain-language retention policy.
- [ ] Review proposed retention periods: session/revocation rows 24 hours after expiry, AI accounting 90 days, owner records until deletion, backups 30 days.
- [ ] Add a versioned, authenticated JSON export for the owner's records.
- [ ] Verify exports exclude secrets, session markers, provider credentials, and other owners' data.
- [ ] Add explicit, irreversible account-deletion confirmation.
- [ ] Delete owner business records and AI accounting transactionally.
- [ ] Revoke all sessions belonging to the deleted owner and block late-response session recreation.
- [ ] Explain that deletion does not delete the Google/Firebase identity and that signing in again creates an empty Staybook account.
- [ ] Verify supported Amplify PostgreSQL backup/recovery capabilities in the selected Region.
- [ ] Document the actual recovery point, recovery procedure, and rollback limitations.
- [ ] Rehearse restoration into isolated preview using synthetic data.
- [ ] Verify restored row counts, ownership isolation, sign-in, bookings, payments, expenses, and reports.
- [ ] Schedule quarterly restore drills and drills after deletion/ownership-related migrations.
- [ ] Add legal/payment/incident holds before real billing if applicable.

## 8. Future: AI monitoring and emergency response

**Status:** Planned in the design; no metrics, alarms, notifications, or AWS resources have been approved.

- [ ] Turn this section into a standalone implementation plan.
- [ ] Define low-cardinality metrics for request outcomes, providers, sanitized error categories, latency, unknown generations, quota scope, and AI gate state.
- [ ] Verify logs and metrics never contain owner IDs, request/session IDs, guest data, prompts, responses, secrets, or raw provider errors.
- [ ] Add an operator report for unresolved usage, provider failures, global quota exhaustion, nonzero costs, and gate state.
- [ ] Collect preview baseline data before setting final production thresholds.
- [ ] Review proposed alarms for nonzero-cost shutdown, unknown usage older than 15 minutes, repeated global quota rejection, and elevated provider failure rate.
- [ ] Select alarm evaluation periods, request-volume minimums, missing-data behavior, and notification destination.
- [ ] Confirm selected Region, project plan, spend status, and resource cost before creating alarms or notifications.
- [ ] Check existing alarm names before any alarm upsert.
- [ ] Document emergency shutdown, investigation, reconciliation, user communication, and deliberate re-enable steps.
- [ ] Test provider failure, quota exhaustion, unknown usage, nonzero cost, shutdown, and recovery in preview.
- [ ] Verify recovery never replays inference automatically.

## 9. Future operational practice: superuser grants

**Status:** Explanation documented; no implementation requested.

- [ ] If another superuser is ever needed, create a controlled grant/revoke runbook or script.
- [ ] Verify the exact authenticated user ID before granting access.
- [ ] Record operator, timestamp, reason, and verification result without exposing private user data publicly.
- [ ] Do not add more person-specific grants to schema migrations or edit an applied migration.

## 10. Later product discovery

**Status:** Unscheduled ideas, not commitments.

- [ ] Interview independent property owners about their current booking workflow.
- [ ] Run a small pilot and measure booking entry time, corrections, AI proposal acceptance, repeat usage, and numerical/data-isolation errors.
- [ ] Validate demand for one-way iCal import before building external-calendar synchronization.
- [ ] Reconsider real billing only after customer value, provider reliability, and operating costs are measured.

## 11. Groq-only AI migration

**Status:** Local implementation complete — live migration and operations require separate approval.

- [x] Make Groq `openai/gpt-oss-20b` the only AI provider and require server-only `GROQ_API_KEY`.
- [x] Remove provider-selection configuration and retired reconciliation code, commands, tests, and documentation.
- [x] Add `migrations/20261225150000_remove_non_groq_ai_usage.sql` with regression coverage for Groq-only and mixed historical requests.
- [x] Update active documentation and test fixtures for Groq-only behavior.
- [x] Verify backend tests, clean backend build, frontend build, frontend lint, and diff checks locally.
- [ ] Inventory preview database rows by requested model and verify a restorable backup before applying the migration.
- [ ] Obtain explicit approval to deploy preview and run the migration in maintenance mode with drained old instances.
- [ ] Verify Groq-only preview behavior with synthetic data and confirm missing Groq configuration leaves manual booking management available.
- [ ] Obtain fresh production approval and repeat backup verification, maintenance, migration, and health checks.
- [ ] Remove retired provider environment variables and secrets through approved Amplify operations.
- [ ] Revoke the retired provider key at the provider through a deliberate operator action.
- [ ] Complete live Groq acceptance and decide whether to keep or clean up preview resources.

## Explicitly not planned now

- Admin panel implementation.
- Changes to the existing superuser or applied migrations.
- Changes to subscription behavior.
- CloudWatch Omni.
- Full two-way channel management.
- Production deployment or AWS resource creation as part of this checklist's immediate cleanup.
