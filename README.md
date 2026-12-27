# Staybook

Staybook is a private, mobile-first apartment booking manager for independent property owners and small hosts. It brings apartments, reservations, guest details, payments, expenses and reports into one simple workspace, with an AI assistant that can answer questions and prepare changes for the owner to review and confirm.

It is designed for owners who currently manage bookings with spreadsheets, messages or disconnected calendars and want a focused tool that stays out of the way. Staybook is a work in progress, built as a full-stack web application on AWS Amplify Gen 3.

## What You Can Do

- **See the day at a glance:** Check arrivals, departures, unpaid stays and bookings missing contact details. The calendar shows which apartment is occupied and when.
- **Manage apartments:** Add apartments with optional addresses and notes, such as parking or check-in instructions.
- **Manage bookings and payments:** Create, edit and cancel reservations. Staybook prevents overlapping bookings for the same apartment, while still allowing one guest to check out on the day another checks in. Payment status is tracked separately from individual payments received.
- **Track expenses:** Record costs by date and assign them to an apartment or leave them as general expenses.
- **Review reports:** See booking value, payments received, expenses and cash received for any date range, plus all-time totals. Reports clearly separate booking value from cash flow.
- **Ask the AI assistant:** Ask about availability, upcoming stays or finances, or ask it to draft a guest message. It can also prepare changes to bookings, apartments, payments and expenses. Every change is shown for review and only saved after the owner confirms it.
- **Manage a subscription:** Active subscribers get a higher daily AI assistant limit and can return to the free plan at any time.

## Technologies

- **Frontend:** React, React Router, TypeScript and Vite
- **Backend:** NestJS and Express with TypeScript
- **Database:** PostgreSQL with SQL migrations on AWS Amplify Gen 3
- **Authentication:** Google sign-in through Firebase Authentication, with secure server-side sessions
- **AI:** Groq, with optional Langfuse tracing for monitoring
- **Payments:** PayPal Checkout in sandbox and live modes
- **Email:** Resend for owner email verification
- **Hosting:** AWS Amplify Gen 3
- **Testing:** Node test runner and Playwright

## How It Works

Owners sign in with Google and get a private workspace containing only their own apartments, bookings, payments and expenses. Their Google email is saved automatically, and Settings lets them add or verify a different address with a one-time link. The React frontend and NestJS backend are deployed together on AWS Amplify Gen 3, sharing one secure origin. Business data and sessions are stored in PostgreSQL.

The AI assistant is managed by the server, so owners do not need their own AI account or API key. It answers using the owner's records, but only proposes changes: the server validates each proposal and the owner decides whether to confirm it. Guest messages are drafts that the owner sends separately.

PayPal checkout is disabled by default. Bringing it back requires `PAYPAL_CHECKOUT_ENABLED=true` on the backend alongside the credentials and settings for the intended mode.

## Getting Started

Staybook requires Node.js 22.13 or newer, npm and a PostgreSQL database configured for the Amplify Gen 3 environment.

Install the backend and frontend dependencies, configure the backend environment file, and apply the database migrations. Then start the backend and frontend development servers. The frontend runs on localhost port 4200 and connects to the API on port 3000.

For local testing without Google sign-in, local preview mode can create a guest session. A Groq API key enables the AI assistant. To test PayPal in the sandbox, set `PAYPAL_CHECKOUT_ENABLED=true` and provide sandbox credentials. Owner emails are captured from Google sign-in; to let owners add or verify an address from Settings, set `RESEND_API_KEY` and `EMAIL_FROM` with a sender on a domain verified in Resend. Production secrets should always be stored securely in Amplify rather than in the repository.

## Project Layout

- `frontend/` — the React application and browser tests
- `backend/` — the NestJS API, database logic, AI integration and tests
- `migrations/` — database schema changes
- `amplify.jsonc` — AWS Amplify Gen 3 build and deployment configuration

More detail is available in the [backend architecture](backend/ARCHITECTURE.md) and [frontend notes](frontend/README.md).

## Current Scope

Staybook currently uses English and US dollars and focuses on owners entering records themselves. It does not include a public guest booking site, channel manager, external calendar sync, team workspaces or admin panel. Guest messages are drafts only.

AI answers and calculations should be reviewed before important decisions, and assistant requests send workspace records to Groq. Live Google sign-in, Groq access and PayPal payments require configured accounts and separate verification. Reporting is practical for day-to-day hosting but is not accounting-grade financial reporting.
