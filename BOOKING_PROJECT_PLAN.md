# AI-powered apartment booking manager

## Product goal

Turn Staybook into a private, mobile-first web app where property owners manage multiple apartments and their reservations. Owners sign in with Google and use AI chat to enter and explore their data. Each owner can access only their own properties, bookings, and expenses.

The first version uses English and US dollars. Owners enter bookings themselves; there is no guest booking page or integration with external booking platforms.

## Core experience

1. Sign in with Google and add one or more apartments manually or through AI chat.
2. Open a calendar to see bookings and availability across properties; use a searchable list for booking details.
3. Type a request in the AI chat, such as “Book Apartment A for Jane Smith, June 10–14, for $800.”
4. Review the extracted details and confirm before the booking is saved. The app asks for missing required information and checks for overlapping reservations.
5. Ask questions about availability, reservations, income, and expenses. Record expenses and review an estimated profit summary.

Design for phones first, with touch-friendly controls and layouts that also work well on desktop.

## First-version features

- **Accounts and privacy:** Google sign-in; owner-specific access to all data.
- **Properties:** Add, view, edit, and archive apartments. Each property has a name and optional address and notes.
- **Bookings:** Record the property, guest name, optional contact details, check-in and check-out dates, total price, payment status (unpaid, partially paid, or paid), optional payment amounts and dates, and notes. Owners can also manually edit and cancel reservations. Prevent active bookings from overlapping for the same property; a new guest may check in on the previous guest’s checkout date.
- **Calendar and list:** See reservations and availability by property and date; search and filter a list of bookings.
- **Expenses and reports:** Record an amount, date, category, optional property, and notes. Show both booking value and payments received, along with expenses and estimated profit over a selected period. Clearly label the basis used for each figure.
- **AI assistant:** Interpret messages, ask for missing details, answer questions using the owner's data, and prepare bookings to create, edit, or cancel, as well as apartments and expenses to add or edit. These chat actions are central to the product. Owners can also add apartments manually. Show the proposed change and require explicit confirmation before applying it.

## Code and architecture principles

- Write clear, understandable code with consistent naming and small, focused modules. Favor straightforward solutions over unnecessary abstractions.
- Keep property, booking, expense, authentication, and AI responsibilities separate. Keep business rules and authorization on the server, independent of the interface and AI provider.
- Validate AI-proposed actions through the same application rules as manual actions. Keep provider-specific code behind a clear boundary.
- Reuse existing code where it fits; remove obsolete code and files after checking dependencies. Avoid carrying forward unused complexity.
- Test important behavior, especially data isolation, availability conflicts, confirmation, and calculations. Keep architecture and setup documentation current.

## Delivery phases

The original delivery sequence is retained for context. Phases 1–5 describe the implemented booking workflow; phase 6 remains the launch-readiness guide. Current implementation details are in [README.md](README.md) and [the backend architecture](backend/ARCHITECTURE.md), and remaining work is tracked in the [cleanup and operations TODO](docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md).

1. **Agree the details:** Decide the booking and payment rules, reporting basis, AI provider and hosting approach. Sketch the phone and desktop flows.
2. **Data and accounts:** Adapt the existing NestJS backend and Google sign-in. Add persistent owner-scoped properties, bookings, and expenses, with validation and overlap protection.
3. **Property and booking management:** Build mobile-first property screens, a calendar, and a searchable booking list. Provide a reliable way to review and correct records.
4. **AI chat:** Connect chat to owner-scoped data and controlled booking actions. Validate AI-extracted fields on the server, check availability, and create, edit, or cancel bookings and add or edit apartments and expenses only after explicit confirmation. Handle missing details and provider errors clearly.
5. **Expenses and summaries:** Add expense entry and period-based income and profit views; have AI explain figures calculated by the application.
6. **Testing and launch:** Test ownership isolation, booking conflicts, confirmation, calculations, and mobile layouts. Set up deployment, persistent storage, backups, and a production AI provider; test the complete flow before release.

## Current implementation

Staybook uses React, NestJS, Firebase Google sign-in, PostgreSQL for business data and sessions, and a shared server-managed AI provider connection. Owners do not connect or pay their own AI provider in the hosted app. Current behavior and operating details are in [README.md](README.md) and [the backend architecture](backend/ARCHITECTURE.md).

## Decisions to settle

The following product and operational decisions remain open. Amplify Gen 3 hosting, the shared-AI approach, and current usage limits are already documented in [README.md](README.md).

- **Dates and availability:** Decide how to handle time zones and holds.
- **Payments:** Decide how multiple payments and refunds should affect reporting. Online payment processing is not currently in scope.
- **Reports:** Decide whether future reports should allocate multi-night stays differently or add another reporting basis. The current check-in-date and cash-flow bases are documented in [README.md](README.md).
- **Backup and recovery:** Verify and document the managed PostgreSQL recovery procedures tracked in the [cleanup and operations TODO](docs/superpowers/plans/2026-12-25-booking-cleanup-and-operations-todo.md).
- **Data retention:** Decide what happens to an owner's data when an account or property is removed.
