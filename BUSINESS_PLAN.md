# Staybook booking business plan | December 2026

## Product focus

Staybook is a private, mobile-first apartment booking manager for owners who want one place to track availability, guests, payments, and expenses. React and NestJS provide manual management screens and an AI assistant; every AI-proposed change requires owner review and server-side validation.

The product requirements live in the [booking project plan](BOOKING_PROJECT_PLAN.md). Current behavior and operating notes are in the [README](README.md), and the backend design is summarized in the [architecture document](backend/ARCHITECTURE.md).

The immediate goal is not to build more surface area. It is to learn whether a small group of owners repeatedly trusts Staybook with their daily booking work and saves measurable time.

## Customer hypothesis

The first customer hypothesis is an independent owner or small host managing roughly 1–10 apartments with spreadsheets, paper, chat messages, or disconnected calendars. This is a segment to test, not proven demand.

The hypothesized painful jobs are:

- Finding which apartment is free for exact dates without double-booking it.
- Recording and correcting reservations, guest details, payments, and expenses.
- Seeing upcoming arrivals, departures, missing contact details, and unpaid stays.
- Understanding booking value, cash received, expenses, and cash flow for a selected period.
- Drafting guest messages from information already recorded.

Do not assume that AI is the reason customers will pay. Compare the complete manual-plus-assistant workflow with the owner's current process.

## Current workflow

The existing product already supports:

- Google sign-in and owner-scoped properties, reservations, payments, and expenses.
- Multiple apartments, calendar and booking-list views, reservation editing and cancellation.
- Transactional overlap prevention, including same-day checkout/check-in turnover.
- Separate payment records and payment statuses.
- Period reports that distinguish booking value from payments and expenses.
- An assistant that answers from owner data and prepares reviewable property, reservation, expense, cancellation, and payment actions.
- Editable guest-message drafts that the owner sends independently.
- Server-managed shared AI access, per-owner and global usage limits, usage accounting, and an emergency cost shutdown.

Manual management must remain available when AI is unavailable. AI answers are assistance, not independently verified accounting or a substitute for reviewing important figures.

## Customer-discovery pilot

1. **Week 1 — Observe current work.** Interview five to eight independent owners. Ask them to demonstrate their last reservation, schedule check, payment update, and monthly expense review. Record time, corrections, duplicate entry, and existing tools rather than pitching features first.
2. **Week 2 — Demonstrate safely.** Use fictional or redacted apartments and guest records. Compare manual entry and assistant-assisted entry against the owner's current workflow. Do not process real guest data until provider terms, privacy disclosures, and data-handling expectations are accepted.
3. **Weeks 3–4 — Run a small pilot.** Invite up to three qualified owners to use Staybook for ordinary booking work. Provide direct support and log preparation time, corrections, provider failures, and confusing states without recording guest content in support notes.
4. **Next month — Test retention and willingness to pay.** Ask each pilot owner to continue and discuss a paid offer. Treat continued weekly use and a clear commitment to pay as stronger evidence than positive feedback alone.

Automate external formats or integrations only after several owners demonstrate the same recurring problem.

## Measurements

Capture these baseline and pilot measurements:

- Median time to create, edit, and find a reservation, including corrections.
- Number of booking conflicts or duplicate entries before and during the pilot.
- Percentage of AI proposals accepted, edited, rejected, or abandoned.
- Assistant failure rate, quota exhaustion, latency, and measured provider cost per successful answer.
- Weekly active use across four weeks and whether owners return without reminders.
- Time spent on onboarding and support per owner.
- Numerical discrepancies, privacy incidents, and cross-owner data exposure; unresolved occurrences must remain zero.

A successful first pilot means owners repeatedly complete real booking work faster with acceptable correction effort. A polished demo alone does not establish success.

## Operating constraints

- The first version uses English and US dollars, with owners entering records themselves.
- Firebase provides Google identity; the API authorizes every business operation against the signed-in owner.
- Amplify Gen 3 hosts the same-origin React/NestJS application and its managed PostgreSQL backend in the project's selected Region.
- Shared AI capacity is best-effort while free models are used. Availability, output quality, and account-level limits can vary.
- Usage limits include failed attempts. Track unknown usage honestly and keep the existing nonzero-cost shutdown effective.
- AI requests currently send owner workspace records to the configured provider. Reduce and redact that context by task before broader real-data use, and keep provider/privacy disclosures accurate.
- No admin panel is planned now. Existing superuser behavior and applied migrations stay unchanged.
- The current 30-day subscription activation has no payment step and must not be described as collected revenue.
- Security headers, lifecycle/retention tooling, recovery drills, and expanded monitoring remain separately tracked launch work.

## Monetization gate

Do not implement a full payment lifecycle yet. First establish that at least two pilot owners want to continue after the initial period and would pay for the workflow at a price informed by interviews.

Before charging:

- Choose a price from observed customer value, support effort, and total provider cost rather than an arbitrary allowance.
- Decide whether the paid offer promises free-tier, best-effort AI or a separately funded reliability level.
- Show effective quotas from backend configuration and disclose how failed requests count.
- Measure provider spend per successful answer, including failures and unresolved usage.
- Define refunds, cancellation, retention, support, tax, and payment-provider requirements for the actual seller jurisdiction.
- Complete the required privacy, security, backup, restore, and incident-response checks.

Keep any current no-payment activation clearly labeled in product analysis as an access experiment, not a validated subscription business.

## Later product experiment

One-way iCal import is a later hypothesis, not a committed feature. If pilot owners repeatedly report duplicate calendar entry, test a reviewed import that reads an external calendar, identifies conflicts, and lets the owner approve what enters Staybook.

Start without automatic two-way synchronization. Expand only after measuring import accuracy, conflict resolution effort, demand, and the support burden of external formats.

## Explicit non-goals

For the current product and first pilot, do not build:

- A full channel manager or automatic two-way booking-platform synchronization.
- A public guest booking website or guest-facing payment collection.
- Online subscription payments before the monetization gate is met.
- An admin panel or superuser-management interface.
- Multi-owner teams, company workspaces, or role-based collaboration.
- Accounting-grade profit, tax, or statutory financial reports.
- Automatic guest messaging or autonomous AI changes without owner confirmation.
- Cross-Region infrastructure or an alternate static-only hosting path.
