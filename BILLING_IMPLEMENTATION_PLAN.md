# Staybook subscription and usage plan

Research and proposed implementation · 16 December 2026 · No live billing

**First milestone:** Give a test user two analyses. Let them use both from different browsers. Block the third before any AI call. Simulate a paid pack, replay the payment twice, and show exactly one increase in the balance. This proves the core business logic before anyone enters a card.

## 1. What customers buy

Offer one monthly subscription and one optional, one-time pack. Staybook supplies the AI connection. The customer sees a count of analyses and the next renewal date. Keep actual provider costs private and measurable. One credit buys one completed standard analysis, even when Staybook makes two model calls.

| Proposed pilot offer | Customer receives | When it ends |
| --- | --- | --- |
| Demo | Existing sample calculator, no paid AI | No recurring charge |
| Business · $49/month | 150 standard analyses for one signed-in user | Unused monthly allowance expires at the paid period end |
| Extra analyses · $9 once | 20 additional standard analyses | 90 days after payment, independently of renewal |

These are test prices in USD. This pilot replaces the earlier volume estimates in [the business plan](BUSINESS_PLAN.md) for implementation sizing only. It offers no company workspaces, file imports or team seats. Test willingness to pay before adding $19 and $99 tiers. Keep the current local demo separate from hosted login. For a hosted sample, use fixed examples without access to the managed key.

- Show “Analyze · 1 credit” before submission. Debit only a live result with `status === 'ready'` after Staybook's existing checks. These checks do not guarantee correctness. Off-topic, partial, withheld, invalid, interrupted before commitment and failed requests cost the customer zero. Track any provider expense separately.
- Use monthly credits first, then the pack expiring soonest. Only current subscribers can buy packs. Let canceled users spend paid packs until expiry. Display both dates before purchase. No transfer, cash conversion, automatic refill or surprise overage charges.
- At zero, keep the draft and disable managed analysis. Offer a pack, the next renewal date, or resubscription as appropriate. Enforce the same rule in NestJS. A confirmed renewal creates a fresh allowance. A failed payment creates none. Canceling stops future renewal and preserves access through the paid period.
- Example — A customer has two monthly analyses and buys 20 more. Three successful questions leave 19 pack analyses. A failed answer uses none. A paid renewal brings the balance to 169 while the pack is valid.

This adapts [Higgsfield's pack rules](https://higgsfield.ai/creator-hub/help-center/credits/how-credit-packs-work) and [monthly expiry](https://higgsfield.ai/creator-hub/help-center/plans/when-does-my-subscription-renew). For Staybook, align grants with confirmed monthly payments. Defer annual plans, prorated changes and unlimited service.

## 2. How much AI can Staybook afford?

The [current workflow](backend/src/analysis/analysis.service.ts) allows 512 output tokens for routing and 4,800 for generation. An off-topic question can still incur a routing charge. [OpenRouter's GPT-5.4 mini listing](https://openrouter.ai/openai/gpt-5.4-mini) shows $0.75 per million input and $4.50 per million output tokens. [Standard funding](https://openrouter.ai/pricing/) adds 5.5% on credit purchases. Use actual funding fees in reconciliation.

| Example per submission, both calls combined | Cost including 5.5% |
| --- | ---: |
| 6,000 input + 1,000 output | $0.00950 |
| 24,000 input + 5,312 output | $0.04421 |

These are scenarios, not measured averages. The second requires a **new** combined input limit including prompts, schemas, JSON, message overhead and worst-case route. The [current limits](backend/src/finance/contracts.ts) of 8,000 question characters and 32 rows do not enforce it. Count conservatively before routing and check the final payload again. Test multilingual text including Georgian. Reject oversized input with a specific message before spending. Keep model and endpoint fixed, disable tools and fallbacks, and enforce [provider price ceilings and data controls](https://openrouter.ai/docs/guides/routing/provider-selection). Verify availability and model terms before processing financial data.

For the pilot, reserve $0.05 of internal AI budget per attempt using these assumptions. Recompute before launch and whenever rates or caps change. Track this separately from the one customer credit. At 150 completed analyses that allows $7.50, leaving $2.50 in a $10 target AI budget for failed attempts and variance. Each pack adds $1.25 of budget. At [Paddle's published 5% + $0.50](https://www.paddle.com/pricing), if approved, $49 less $2.95 processing and $10 AI leaves **$36.05** before hosting, support, tax effects and acquisition. A $9 pack leaves $6.80 under the same assumptions. Substitute the actual processor quote before launch.

**Protect the promise.** A user with valid analyses should never be told their balance is empty because the internal cost forecast was wrong. Alert at 80% of the target. Throttle repeated failed attempts per account across sessions, retain the existing session rate limit, and apply a hard shared daily spend cap including outstanding reservations. If prices, usage or available funding cannot be verified, pause new managed work with a temporary service message, preserve credits and investigate. Never silently bill extra. Price the next offer using total supplier spend divided by successful results, including failures.

## 3. Decide who processes payments

The seller's registered country and provider approval are unknown. Choose **one** adapter before accepting money. A Google login, a GEL example and a local timezone do not establish seller eligibility.

| Candidate | Research and decision |
| --- | --- |
| Paddle for hosted subscriptions | [Country policy](https://www.paddle.com/help/start/intro-to-paddle/which-countries-are-supported-by-paddle) does not list Georgia as excluded. Its [acceptable use policy](https://www.paddle.com/help/start/intro-to-paddle/what-am-i-not-allowed-to-sell-on-paddle) restricts stored value and financial advice. Submit actual sample outputs, spending suggestions, subscription and pack terms for review before committing. Calling credits “analyses” alone cannot resolve eligibility. If only the subscription is approved, disable pack sales. |
| TBC E-Commerce for a Georgian merchant | [TBC's FAQ](https://developers.tbcbank.ge/docs/e-commerce-faq) documents recurring payments by activation request. Confirm onboarding, currency, recurring consent, fees and refund support. Staybook would own renewal scheduling, failed payments and cancellation. Budget separately for invoicing and tax administration. |
| Stripe directly | [Stripe's availability list](https://stripe.com/global) does not currently include Georgia for direct payments. Recheck for the actual business jurisdiction before selecting it. |

Start development with a fake gateway in tests and sandbox only. No public grant endpoint. A real integration must verify seller eligibility, published terms, cancellation and refund process, data practices and settlement before launch. Review [OpenRouter terms](https://openrouter.ai/terms) and selected upstream model terms for the hosted use case. Sell Staybook's reporting workflow and never expose supplier account access.

## 4. Fit the design into this repository

Keep the existing React app, one NestJS process and persistent SQLite. Reuse [the application architecture](backend/ARCHITECTURE.md). No separate gateway service or message broker is required for the pilot.

| Area | Planned change |
| --- | --- |
| [Storage](backend/src/auth/store.ts) and [app module](backend/src/app.module.ts) | Extract a shared database provider with numbered migrations, foreign keys and short synchronous transactions. Register a new `BillingModule`. Keep OAuth settings separate. Back up and restore-test the current database before migration. |
| [Sessions](backend/src/auth/session.service.ts) and [types](backend/src/auth/session.types.ts) | Key billing to the verified Google `session.user.id` persisted in `users`. Never use display names, cookie IDs or the local guest. Add a public `managed` connection with a fresh opaque ID at hosted login when enabled. No provider key in this object. Update connection descriptions and management links. |
| [Access](backend/src/analysis/analysis-access.service.ts) and [controller](backend/src/analysis/ask.controller.ts) | Keep stale-connection, session expiry, abort and rate checks. Add a managed branch before OAuth renewal. Reserve by user, run the existing workflow, then settle using the typed result. Only this branch accesses the server key. Keep calculator and user-funded connections outside the paid ledger. Never silently switch funding sources. |
| [Model client](backend/src/ai/model-client.ts) and [OpenRouter reader](backend/src/ai/providers/openrouter.ts) | Today the reader drops usage and returns content alone. Capture generation ID, actual model, usage and cost before validating finish reason or parsing generated JSON. Associate each call with its request and stage. Keep billing out of prompts and finance functions. |
| [HTTP setup](backend/src/http/configure.ts) and [bootstrap](backend/src/main.ts) | Current POST checks require browser origin and X-Staybook. Body parsing is manual. Mount the exact payment callback POST route with its own verification and bounded body parser before the browser middleware. Keep all other routes protected. |
| [React account](frontend/src/features/account/use-account.ts), [API](frontend/src/shared/api.ts), [types](frontend/src/shared/models.ts) and [submission](frontend/src/features/analysis/use-analysis.ts) | Add managed account display, billing panel, balances, expiry, purchase and cancel controls. Keep duplicate-click suppression and reset cancellation. Refresh balance after success, errors, cancellation, checkout return and tab focus. Clear account-specific state on logout. |

Use a disabled-by-default managed mode and separate payment environment. Validate server-only secrets on startup. Never reuse personal ChatGPT access for hosted work. Leave local behavior intact. Keep the first managed pilot exclusive of user-funded connections in that deployment to avoid accidental charges.

## 5. Persistent records and atomic spending

Store UTC timestamps, integer analysis counts, currency and integer minor units for payments, and integer millionths of USD for model costs. Use decimal arithmetic for conversions. Keep each catalog version immutable for existing purchases.

| Proposed tables | Required constraints and purpose |
| --- | --- |
| billing_accounts, subscriptions | One account per user, unique provider customer and subscription references, one current plan, paid-through date, cancellation flag and last event time. |
| orders, payment_events | Internal order tied to user, catalog version and expected amount. Unique provider transaction and event IDs scoped to provider and environment. Persist verified minimal fields, processing state and retries. |
| grants, credit_entries | One grant per paid subscription period or pack transaction. Record quantity, validity and source. Append grant, hold, release, consume, expiry and reversal entries with unique operation keys. |
| analysis_requests | Unique user + request ID, selected grant, state, deadline and timestamps. A partial unique index permits only one active managed analysis per account across browsers. |
| model_calls, spend_reservations | Unique request + stage, optional unique generation ID, planned and actual spend, token counts and reconciliation status. Track uncertain charges separately. |

Available units per valid grant equal issued minus consumed, active holds and revoked units. Expired grants are excluded even if the cleanup job has not run. A successful settlement replaces a hold with a consumption in one transaction. Never subtract both. Use compensating entries for corrections and reconcile any cached counters against the ledger.

### One managed question

1. React creates a UUID per deliberate submission. Nest validates the existing cookie, connection ID, request ID and input. Reject reused IDs without making a new model call. Return the prior status and balance only. Keep questions and answers out of persistent storage.
2. In one SQLite `BEGIN IMMEDIATE` transaction check the account, eligible grant, active request and global spend capacity. Hold one analysis and the internal cost ceiling. If unavailable, roll back and return the appropriate error. Commit **before** network I/O.
3. Persist a call marker before each supplier request. Capture [OpenRouter usage.cost](https://openrouter.ai/docs/cookbook/administration/usage-accounting) for routing and generation independently. Missing usage is unknown, never assumed free. Use [generation lookup](https://openrouter.ai/docs/api/api-reference/generations/get-generation) when an ID exists. Otherwise compare against supplier totals and flag for review. Do not resend inference to recover usage.
4. After verification, commit consumption for `ready` before emitting the result. Release for every other outcome. Record the actual or unresolved supplier expense either way. Use conditional state changes so an error, unsubscribe and normal completion cannot settle twice. Use RxJS `finalize` only for synchronous fallback cleanup and lock release.
5. If the connection drops after commitment, the result may be lost. Never charge again for the same ID. Show the reference and allow a logged support credit for a lost answer. Do not store financial content for replay. If a hold crosses expiry, it can settle against its original grant. Released expired units stay expired.
6. Recover stale holds on startup and periodically after a deadline longer than both 55-second calls plus overhead. Fence late results, release the customer hold and retain unresolved supplier liability until reconciled. Never keep a database write transaction open across AI calls.

## 6. Checkout, renewals and reversals

Use a small gateway interface for checkout creation, payment verification, cancellation and reconciliation. Both adapters produce the same internal events for a settled purchase, changed subscription or reversed payment. Implement only the chosen adapter.

**Common rules.** Create an order server-side using an allowlisted product code. Bind it to the authenticated account. Reuse a pending checkout for repeated clicks. Match the verified transaction to the order or existing subscription, environment, currency, line items, quantity and expected price accounting for tax. Quarantine discrepancies. A return URL never grants access. In one transaction apply a verified payment once and mark the event processed. Deduplicate both delivery and economic effect. For renewals enforce uniqueness on subscription and period start, even if a second payment ID appears. Investigate and resolve duplicate payments.

**If Paddle approves the offer**

1. [Create a transaction](https://developer.paddle.com/api-reference/transactions/create-transaction/) with the configured price ID and opaque order reference. Return its checkout link. Map renewals to the stored subscription ID independently of the initial order.
2. Verify the [Paddle signature](https://developer.paddle.com/webhooks/about/signature-verification/) against the exact raw body. Durably insert a minimal event before returning HTTP 200 within [five seconds](https://developer.paddle.com/webhooks/about/how-webhooks-work). Deduplicate by event ID. Retry processing locally. Return a failure if durable receipt fails.
3. Grant from a matching [completed transaction](https://developer.paddle.com/webhooks/transactions/transaction-completed/) only. Use the paid billing period for recurring grants. Exclude unrelated adjustments and prorations. Use [subscription events](https://developer.paddle.com/build/subscriptions/provision-access-webhooks/) to update lifecycle state without a second grant. Order state changes by occurrence time. Reconcile unresolved dependencies with the provider if events arrive out of order.
4. Handle both [adjustment creation and updates](https://developer.paddle.com/webhooks/adjustments/adjustment-updated/). A pending refund alone does not revoke usage. On confirmed full refund revoke remaining affected units. Freeze disputed grants for review, restore eligible unused units once on reversal, and manually reconcile partial refunds and already-spent units. Remember reversals arriving before a purchase so it cannot later issue invalid credits.

**If using TBC**

Use [hosted payment creation](https://developers.tbcbank.ge/docs/checkout-create-checkout-payment) and explicit recurring consent for subscriptions only. Protect the recurring identifier as a secret. Never store card details. Treat callback IDs as hints. Match a known order and retrieve [payment details](https://developers.tbcbank.ge/docs/checkout-get-checkout-payment-details) using server credentials. Grant only on verified `Succeeded` with matching amount, currency and merchant reference. A scheduled job must claim each due period once, check cancellation, and [initiate renewal](https://developers.tbcbank.ge/docs/checkout-execute-recurring-payment). If the bank call times out after submission, reconcile before any retry to avoid charging twice. Test month-end renewals, cancellation races and failed payment recovery.

## 7. API and customer experience

| Endpoint | Contract |
| --- | --- |
| GET /api/billing | Return account plan, paid-through and renewal dates, cancellation state, monthly and pack balances, holds, next expiry and eligible offers. |
| POST /api/billing/checkout | Accept product code and idempotency key only. Return the provider checkout URL or existing pending order. |
| POST /api/billing/manage | Open the account's provider portal or use the approved cancellation flow. Confirm the effective date. |
| POST /api/billing/webhooks/{selected-provider} | Server callback only. Install one exact route with the chosen adapter's verification. |
| POST /api/ask | Preserve the submission schema and X-Staybook-Connection. Require Idempotency-Key in managed mode. Return the existing result and refresh balance separately. |

Use stable errors. HTTP 402 for `NO_ANALYSES_LEFT`, 409 for duplicate or in-progress requests, 429 for rate limits, 503 for temporarily unavailable managed AI. Differentiate an exhausted Staybook supplier account from an exhausted customer allowance. After checkout, show “Confirming payment” and poll briefly with backoff. If still unresolved, display the order reference and a refresh option. Never prompt an immediate second payment.

## 8. Delivery sequence and release tests

| Order | Deliverable | Proof before proceeding |
| --- | --- | --- |
| 1 | Shared database, migrations, catalog, clock, ledger and simulated payment events | Two-credit milestone at the top of this plan passes. Existing users and settings survive migration and restart. Expiration, pack priority and reversals pass with a fake clock. |
| 2 | Managed access, provider metering and cost reservations behind a flag | Simulate zero, one and two calls, malformed output, missing cost, provider timeout, logout, cancellation and restart. Every attempt balances and local paths spend zero managed credits. |
| 3 | React balance, checkout states and cancellation with a fake gateway | Playwright shows the correct price, one charge per success, preserved drafts at zero and consistent balances across browsers. No cross-account balance leakage. |
| 4 | One approved payment adapter in sandbox | Test first payment, repeated and reordered callbacks, forged callback, wrong amount, delayed confirmation, successful and failed renewals, cancellation, pack expiry, refund and dispute. Verify ordinary POST origin checks remain active. |
| 5 | Invite-only pilot with a fixed supplier funding limit | Use redacted [reference cases](examples) first. Compare internal costs with actual provider activity and payments with grants daily. Verify backups, restore, spend alerts and the emergency stop before expanding. |

Run `npm --prefix backend run build`, `npm --prefix backend test` and `npm --prefix frontend run build`. Run the [browser suite](README.md#verify) with both servers and a dedicated test database. Keep automated tests offline with simulated providers. Validate live payments and supplier billing separately before general release.

**Operations.** Alert on stale holds, unmatched paid orders, duplicate charges, missing supplier usage, low funding and abnormal failure rates. Track successful answers, actual AI expense per success, exhausted accounts, pack purchases, refunds and renewal rate. Log only operational identifiers, amounts, status and timing. Exclude financial inputs, answers, secrets, checkout URLs and raw callback bodies. Define retention and access rules for payment records before launch.

**Rollback.** Disable new checkout and managed inference independently. Keep payment callbacks, reconciliation, cancellation and support available. Preserve balances and payment history. Do not fall back to a customer's personal account. Resolve service interruptions with affected subscribers before resuming renewals.
