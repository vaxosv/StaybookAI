# Staybook

A work-in-progress private apartment booking manager built with React and NestJS. Owners sign in with Google, manage properties, reservations and expenses, and can use the built-in AI assistant. See [the product plan](BOOKING_PROJECT_PLAN.md).

## Hosting and authentication

Staybook is configured for AWS Amplify Gen 3. The React site and NestJS API share an HTTPS origin; the API uses the environment's managed PostgreSQL backend. Firebase Authentication provides Google sign-in. Add the deployed domain to Firebase Authentication's authorized domains before signing in.

The calendar includes a daily overview of arrivals and departures, and highlights upcoming stays with missing contact details or payment statuses other than paid. Select a stay to edit it. Upcoming covers today and the following seven days using the device’s local date.

Ask the assistant about reservations, availability and finances, or ask it to draft a guest message using apartment notes. Copy and review the draft yourself; the app does not send guest messages. Booking changes are shown for review before confirmation. AI answers and calculations are not independently verified, so check important figures against the records and reports.

Sessions are stored server-side in PostgreSQL and expire after one hour. Signing out clears the app session and the browser’s Google sign-in.

The assistant uses Groq through a shared, server-managed connection with the fixed `openai/gpt-oss-20b` model. Usage is tracked per owner and daily limits apply. Each request sends the message and the owner's property, booking and expense records to Groq. Review proposed actions before confirming. Model responses can be incorrect; the server validates actions and checks booking conflicts.

PostgreSQL stores accounts, bookings, payments, expenses, and sessions. The one-time `backend/scripts/import-sqlite.cjs` script can import a SQLite backup into an empty migrated database; it must only be run once after a backup and authorization. Database migrations are in `migrations/`.

## Verification

```sh
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend test
```

## Reporting

Reports count full booking value on the check-in date, payments on their recorded dates, and expenses on their recorded dates. Cash received less expenses is a cash-flow measure, not accounting profit. Payment statuses are set separately from payment records.

## Current limitations

Live Google sign-in and AI-provider access require verification with configured accounts. The free Amplify backend can pause when unused or when its plan limits are reached; monitor its availability and backups.

## Shared AI configuration

The backend uses the single server-only `GROQ_API_KEY` with the fixed Groq model `openai/gpt-oss-20b` and endpoint `https://api.groq.com/openai/v1/chat/completions`. There is no provider selection or automatic fallback. Store the key as an Amplify secret in each environment. Do not put the key into Git, browser variables or client-side code. `SESSION_SECRET` is also used to pseudonymize owner IDs in optional Langfuse traces.

The model can have token charges on Groq's paid plans, so use a confirmed Free plan if you require zero charges. Staybook does not verify plan billing or provider-side cost. Groq usage is tracked per user; cost remains unknown when Groq does not report it. Review Groq's data controls and applicable privacy and data-transfer requirements before sending real guest data.

Daily quotas reset at midnight UTC. `AI_OWNER_DAILY_LIMIT` defaults to 10, active subscribers get 1,000 requests per day (`AI_SUBSCRIBER_DAILY_LIMIT`), `AI_GLOBAL_DAILY_LIMIT` to 10000, and `AI_GLOBAL_MINUTE_LIMIT` to 10. These are conservative initial values and may be changed through server environment variables. They count reserved attempts, including failures. These local quotas are separate from any Groq account limits. A missing key, invalid quota configuration, disabled AI safety gate or provider failure makes the assistant unavailable without blocking manual booking management.

Signed-in users can press Subscribe on the Subscription page (in the menu before Settings) to activate a 30-day subscription with no payment step, and Unsubscribe to return to the free plan immediately. While active they get the subscriber daily limit; after the period ends they return to the default daily limit.

Optional Langfuse tracing is enabled when the backend has `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, and `LANGFUSE_BASE_URL` configured. Set the URL to your Langfuse deployment or the cloud region for your project; keep the secret key in your server's secret store. Traces include the task type, a pseudonymous owner identifier, model, token usage, reported cost, and outcome. They do not include prompts, booking data, or model output. Rotating `SESSION_SECRET` changes the pseudonymous identifiers. Without all three settings, tracing is disabled and AI requests continue normally. Buffered traces are flushed during graceful shutdown.

Usage is stored in `staybook_ai_requests` and `staybook_ai_generations`. Null token or cost fields mean usage is unknown. Requests interrupted before the provider response may remain unresolved because a provider generation ID is not always available. There is no automated reconciliation process for Groq usage or costs; review unknown usage and the Groq account manually. The server disables new requests if the provider reports a nonzero cost by setting `staybook_ai_control.enabled` to false. Investigate the event and Groq account before an administrator resets that gate.

To inspect usage in DataGrip while connected as an authorized database administrator, run the following read-only query. Unknown counts should be reviewed before interpreting the totals.

```sql
SELECT owner_id, count(*) AS attempts,
       sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens,
       sum(cost) AS reported_cost, count(*) FILTER (WHERE cost IS NULL) AS unknown_costs
FROM public.staybook_ai_generations
GROUP BY owner_id
ORDER BY attempts DESC;
```
