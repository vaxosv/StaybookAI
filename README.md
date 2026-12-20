# Staybook

A work-in-progress private apartment booking manager built with React and NestJS. Owners sign in with Google, manage properties, reservations and expenses, and can connect their own AI provider. See [the product plan](BOOKING_PROJECT_PLAN.md).

## Hosting and authentication

Staybook is configured for AWS Amplify Gen 3. The React site and NestJS API share an HTTPS origin; the API uses the environment's managed PostgreSQL backend. Firebase Authentication provides Google sign-in. Add the deployed domain to Firebase Authentication's authorized domains before signing in.

The calendar includes a daily overview of arrivals and departures, and highlights upcoming stays with missing contact details or payment statuses other than paid. Select a stay to edit it. Upcoming covers today and the following seven days using the device’s local date.

Ask the assistant about reservations, availability and finances, or ask it to draft a guest message using apartment notes. Copy and review the draft yourself; the app does not send guest messages. Booking changes are shown for review before confirmation. AI answers and calculations are not independently verified, so check important figures against the records and reports.

Sessions and connected AI credentials are stored server-side in PostgreSQL and expire after one hour. Signing out clears the app session and the browser’s Google sign-in.

Connect OpenRouter or an eligible ChatGPT account in the app to use the assistant. The account owner pays the provider. Each request sends the message and the owner's property, booking and expense records to that provider. Review proposed actions before confirming. Model responses can be incorrect; the server validates actions and checks booking conflicts.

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
