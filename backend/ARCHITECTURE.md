# Staybook backend

Staybook has a React frontend and a NestJS API, packaged by the Amplify Node.js adapter. Requests to `/api` run in NestJS; all other routes serve the frontend. The API connects to Amplify's managed PostgreSQL backend through `@aws-amplifygen3/db-js`, which supplies short-lived credentials to the connection pool.

## Module map

The backend is a feature-first NestJS modular monolith:

- `config/` — `ConfigModule` (global) with typed lazy env access in `AppConfigService` and `assertStartup()`.
- `database/` — `DatabaseModule` (global) owns the single `pg` Pool (`DATABASE_POOL`) and `/api/health`.
- `common/http/` — shared `SchemaPipe`, client-disconnect helper and app HTTP/security setup (`configure-app.ts`).
- `email/` — `EmailModule` with `EmailService` (Resend client + verification message builder).
- `auth/` — `SessionModule` (server sessions + `PostgresSessionStore`), `AuthModule` (`/session`, `/auth/google`, `/auth/local`, `/auth/logout`, `AuthService`, `FirebaseAuthService`). `AuthService` composes the session view from account + billing state.
- `account/` — `AccountModule` owns users and email verification (`AccountController`, `AccountService`, `PostgresAccountStore`).
- `billing/` — `BillingModule` owns subscriptions and PayPal (`BillingController`, `BillingService`, `PostgresBillingStore`, `paypal.ts`).
- `booking/` — `BookingModule` owns owner-scoped property/reservation/payment/expense CRUD (`BookingController`, `booking.schemas.ts`, `PostgresBookingStore`; exports the store for assistant record reads).
- `assistant/` — `AssistantModule` owns the AI assistant (`/api/booking/assistant`, `/usage`): `AssistantController` / `AssistantService`, `analysis/` lease + cancellation, `usage/` quota accounting, `model/` Groq client + tracing, and `proposals/` pure validation/draft rules.

Only `ConfigModule` and `DatabaseModule` are global; feature modules import `SessionModule` when they need authenticated sessions. AI environment settings are read through `AiConfigService`; email and PayPal settings are read at call time by their modules.

`migrations/` defines the schema. Tables are not granted to browser-facing database roles; the server verifies Firebase Google identity and scopes booking queries to the signed-in owner. Row-level security is enabled. Reservation writes lock the property row while checking dates, preventing overlapping concurrent bookings.

Sessions use PostgreSQL and an HTTP-only secure cookie. Signing out revokes the session and prevents an in-flight response from recreating it. An analysis lease and rate limit are shared between instances; a heartbeat cancels work when the session or provider connection disappears. `SESSION_SECRET` is a server-side Amplify secret. Keep tokens, session data and Firebase settings out of logs.

Owner email state lives on `staybook_users` (`email`, `email_verified_at`). A Firebase Google sign-in fills the email and marks it verified only when the account has no address yet, so manually entered addresses are preserved. Owners can add or change an email from Settings; that starts unverified and sends a one-time link through Resend's HTTP API (`RESEND_API_KEY`, `EMAIL_FROM`). Only SHA-256 hashes of verification tokens are stored in `staybook_email_verifications`; links expire after 24 hours, are single-use, and are rate-limited per owner. A provider send failure rolls back the email and token changes. When Resend is not configured, manual verification is unavailable while Google email capture still works. The Resend sending domain must be verified before hosted delivery, and email addresses, tokens and provider error details must stay out of logs.

The migration script reads an SQLite backup and imports the supported account, settings and booking tables in a single transaction. It refuses nonempty target tables. Back up data before applying a production migration; the web deployment rollback does not undo database schema changes.
