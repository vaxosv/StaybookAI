# Staybook backend

Staybook has a React frontend and a NestJS API, packaged by the Amplify Node.js adapter. Requests to `/api` run in NestJS; all other routes serve the frontend. The API connects to Amplify's managed PostgreSQL backend through `@aws-amplifygen3/db-js`, which supplies short-lived credentials to the connection pool.

`migrations/` defines the schema. Tables are not granted to browser-facing database roles; the server verifies Firebase Google identity and scopes booking queries to the signed-in owner. Row-level security is enabled. Reservation writes lock the property row while checking dates, preventing overlapping concurrent bookings.

Sessions use PostgreSQL and an HTTP-only secure cookie. Signing out revokes the session and prevents an in-flight response from recreating it. An analysis lease and rate limit are shared between instances; a heartbeat cancels work when the session or provider connection disappears. `SESSION_SECRET` is a server-side Amplify secret. Keep tokens, session data and Firebase settings out of logs.

The migration script reads an SQLite backup and imports the supported account, settings and booking tables in a single transaction. It refuses nonempty target tables. Back up data before applying a production migration; the web deployment rollback does not undo database schema changes.
