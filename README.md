# Staybook

A work-in-progress private apartment booking manager built with React and NestJS. Owners sign in with Google, manage properties, reservations and expenses, and can connect their own AI provider. See [the product plan](BOOKING_PROJECT_PLAN.md).

## Run locally

Use Node.js 22.13+ or 24 LTS. Install dependencies and start the API and frontend in separate terminals:

```sh
npm --prefix backend ci
npm --prefix frontend ci
npm --prefix backend run start:dev
npm --prefix frontend start
```

Open http://localhost:4200. For a local manual-management demo, set `LOCAL_PREVIEW=true` in `backend/.env` with Firebase settings empty and restart the API. The local connection does not provide AI. For Google sign-in, configure `FIREBASE_PROJECT_ID` and `FIREBASE_API_KEY` in `backend/.env`, enable Google sign-in in Firebase Authentication and authorize the app's domain. The optional `FIREBASE_APP_ID` and `FIREBASE_AUTH_DOMAIN` are Firebase web configuration values. Restart after changing configuration.

The calendar includes a daily overview of arrivals and departures, and highlights upcoming stays with missing contact details or payment statuses other than paid. Select a stay to edit it. Upcoming covers today and the following seven days using the device’s local date.

Ask the assistant about reservations, availability and finances, or ask it to draft a guest message using apartment notes. Copy and review the draft yourself; the app does not send guest messages. Booking changes are shown for review before confirmation. AI answers and calculations are not independently verified, so check important figures against the records and reports.

After a Google sign-in, the browser can restore your app session automatically after the server restarts. Signing out clears the browser’s Google sign-in. AI connections are still session-only and must be reconnected after a restart.

Connect OpenRouter or an eligible ChatGPT account in the app to use the assistant. The account owner pays the provider. Each request sends the message and the owner's property, booking and expense records to that provider. Review proposed actions before confirming. Model responses can be incorrect; the server validates actions and checks booking conflicts.

Data is stored in SQLite at `backend/data/app.sqlite` unless `DB_PATH` is set. Back up the database. Sessions and AI credentials are held in memory and disappear on restart. This implementation is not yet ready for production.

## Verification

```sh
npm --prefix backend run build
npm --prefix frontend run build
npm --prefix backend test
```

## Reporting

Reports count full booking value on the check-in date, payments on their recorded dates, and expenses on their recorded dates. Cash received less expenses is a cash-flow measure, not accounting profit. Payment statuses are set separately from payment records.

## Current limitations

Live AI-provider access needs to be verified with a configured account. Production hosting needs HTTPS, persistent SQLite backups, and a continuously running backend. Sessions and AI credentials are currently held in memory, so this is designed for a single server instance.
