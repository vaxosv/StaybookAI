# Staybook architecture plan

Staybook has one React app and one NestJS API. Keep this structure for the first hosted release. A single backend process can own the session, its AI connection and the work that must stop when that user signs out.

**Start with [AnalysisService](src/analysis/analysis.service.ts)** to read the business flow. **Open [ModelClient](src/ai/model-client.ts)** to see the outgoing HTTP request. Connecting an account happens earlier in [OAuthService](src/auth/oauth.service.ts).

## What depends on what

```mermaid
flowchart TD
    UI["React · API client"] -->|"/api/auth, /api/session, /api/connect"| Auth
    UI -->|"POST /api/ask"| Analysis
    subgraph API["NestJS"]
        Analysis["AnalysisModule · question workflow"] --> Auth["AuthModule · identity and credentials"]
        Analysis --> AI["AiModule · ModelClient"]
        Analysis --> Finance["finance · calculations and verification"]
        Analysis --> Prompts["prompts · three Markdown files"]
    end
    Auth --> DB[("SQLite · users, subscriptions and registrations")]
    Auth --> Login["Firebase Google sign-in and provider authorization"]
    AI --> Provider["OpenRouter or local ChatGPT connection"]
```

[AppModule](src/app.module.ts) loads the account and analysis features. [AnalysisModule](src/analysis/analysis.module.ts) imports [AuthModule](src/auth/auth.module.ts) for session access and [AiModule](src/ai/ai.module.ts) for model requests. The calculator and financial checks are plain TypeScript functions.

| If you need to change… | Start here | Keep this boundary |
| --- | --- | --- |
| Question form or cancellation | [analysis](../frontend/src/features/analysis/use-analysis.ts) and the [API client](../frontend/src/shared/api.ts) | The browser sends a question, optional figures and the displayed connection ID. |
| Login, provider connection or sign-out | [AuthController](src/auth/auth.controller.ts), [ConnectionsController](src/auth/connections.controller.ts) and [OAuthService](src/auth/oauth.service.ts) | The [Firebase verifier](src/auth/providers/firebase.ts) checks the Firebase ID token and Google provider identity before creating the session. NestJS validates AI provider OAuth state separately. The PKCE verifier, provider keys and refresh tokens stay on the server. |
| Who can run an analysis | [AnalysisAccessService](src/analysis/analysis-access.service.ts) | One session and one account cover the whole request. |
| Which instructions reach the model | [AnalysisService](src/analysis/analysis.service.ts) and [PromptService](src/analysis/prompt.service.ts) | Only the server maps validated routes to files. |
| AI endpoint, message format or parsing | [ModelClient](src/ai/model-client.ts), [OpenRouter](src/ai/providers/openrouter.ts) and [ChatGPT](src/ai/providers/chatgpt.ts) | The provider code has no dependency on sessions, finance rules or prompt files. |
| Input limits, arithmetic or answer checks | [Contracts](src/finance/contracts.ts), [breakdown](src/finance/breakdown.ts) and [verification](src/finance/verification.ts) | Finance functions take input data and return values without network or database access. |

## Follow one question

For “Where did I spend the most?” with rows for rent and groceries, the live path is as follows.

1. [AskController](src/analysis/ask.controller.ts) receives a validated submission. It looks up the cookie's session and attaches a [disconnect listener](src/http/client-request.ts).
2. [AnalysisAccessService.run$](src/analysis/analysis-access.service.ts) checks the connection ID, rate limit and active request. Local mode goes straight to the [calculator](src/finance/local.ts). Live mode reserves the session, renews credentials if needed and hands the workflow a `request$` function bound to that account.
3. [AnalysisService.selectRoute$](src/analysis/analysis.service.ts) sends the question, row labels, units, periods and specialist descriptions. The separate amount cells stay out of this call. Numbers pasted into the question remain in the text.
4. The server validates the decision. `spending-review` adds the [spending instructions](prompts/spending-review.md) to the shared answer rules. The [full route table](../AI_INTEGRATION_PLAN.md#three-markdown-prompts) lists the other cases. An invalid route fails and an unrelated question gets a scope notice. Both stop before generation.
5. `answer$` sends the selected instructions and complete input. [ModelClient.request$](src/ai/model-client.ts) uses the same provider for both calls and returns untrusted JSON. The workflow checks the answer schema and [verifies the draft](src/finance/verification.ts) against the input.
6. React receives one result. If a numerical claim fails verification, the server withholds the draft and returns a partial result. Arithmetic checks cannot establish whether a causal explanation is true.

| Outcome | Model calls per submission |
| --- | --- |
| Rejected input, stale connection or local calculator | 0 |
| Invalid route or off-topic question | 1 |
| Valid finance analysis | 2 |

Authorization and token refresh are separate HTTP operations. Staybook never retries a failed model request or switches accounts automatically. Cancelling stops pending work. A provider can still bill a call it already received.

## RxJS and request lifetime

- Nest subscribes to the controller's Observable. [Access checks](src/analysis/analysis-access.service.ts) run on subscription. `concatMap` starts generation after selection, and `first()` admits one result per provider call.
- The access service checks the session and connection before sending a request and again when the response arrives. Logout and disconnect abort active work. `finalize` releases the lock on completion, failure or unsubscription.
- [HTTP requests](src/common/reactive/http-request.ts) consume the body inside the `fromFetch` selector. Each model call has a 55-second deadline. [ChatGPT stream parsing](src/ai/providers/response-stream.ts) waits for the completion event and rejects truncated output.
- Asynchronous controllers and services return Observables. [Process startup](src/main.ts) owns the explicit application subscription. Synchronous work such as decimal arithmetic stays synchronous.

See [NestJS Observable controllers](https://docs.nestjs.com/controllers#asynchronicity), [RxJS fromFetch](https://rxjs.dev/api/fetch/fromFetch) and [finalize](https://rxjs.dev/api/operators/finalize).

## Where data lives

| Location | Contents | Lifetime |
| --- | --- | --- |
| React | Current draft, result and public account details | Current screen or session |
| NestJS memory | Session, pending OAuth attempt, provider credentials and request lock | Session lasts one hour. Disconnect clears the connection. Restart clears all sessions. |
| [SQLite](src/auth/store.ts) | User ID, display name, last login, current Staybook subscription and non-secret registration identifiers | Persistent on the server |
| [Markdown](prompts) | Product rules and two specialist guides | Loaded when NestJS starts |

Staybook sends live submissions to the user's chosen provider. The application does not save financial questions or answers in SQLite. Disconnect and logout remove local credentials immediately. Their HTTP response waits for bounded, best-effort ChatGPT revocation. Users manage remote OpenRouter keys at the provider.

## Release plan

| Stage | Work | Acceptance check |
| --- | --- | --- |
| Local development · implemented | Run the [build and tests](../README.md#verify). | The calculator works without credentials. Simulated provider tests cover separate accounts, refresh, cancellation, stale results and malformed output. |
| Live provider validation · pending | Sign in with Google and connect a test OpenRouter account. Use sample data and the [reference scenarios](../examples). Test eligible local ChatGPT access separately. | Check actual charges, routing accuracy, evidence, error messages and the reconnect flow. |
| First hosted release · pending | Serve React and `/api` on one HTTPS origin with Google login, OpenRouter, one NestJS process and persistent SQLite. Keep the local calculator and local ChatGPT sign-in disabled. | Test two independent browsers, sign-out during generation and restart. Verify that credentials, callback query strings and financial data stay out of logs. |
| Multiple instances · only if needed | Design shared session ownership, request locking and cancellation before adding a second process. | Logging out through one instance must invalidate work on another. |

For a new provider, put its authorization in [auth/providers](src/auth/providers) and inference in [ai/providers](src/ai/providers). Update the connection types, provider registry and React account options. For a new financial specialty, update the prompt mapping, route schema, React result type and reference cases. The provider client should stay unchanged.
