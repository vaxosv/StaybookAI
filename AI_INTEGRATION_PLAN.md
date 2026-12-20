# Staybook product plan

The local app implements the workflow below. The [architecture plan](backend/ARCHITECTURE.md) shows where each step lives and tracks the remaining live and hosted checks. [Run the app](README.md#run-on-your-mac) to try the calculator without credentials.

**First release** — One question box for company results and personal spending. The AI chooses the right instructions for each submission. Start on the Mac, then host the same app on one HTTPS server. Users sign in with Google and pay for their own AI usage. Each question stands alone.

## What the user sees

1. Sign in with Google. Connect one AI account for this session. Show the active model, who pays and where the question and numbers will be sent. Offer **Disconnect** and **Sign out** separately.
2. Type a question and optionally select **Add numbers**. Pasting figures directly into the question also works.
3. Select **Ask AI** for a connected provider or **Analyze** for the local calculator. Show one final answer with any verified calculations. If context is limited, explain what the available information supports and give a useful next step without requesting a reply.

```text
                                      OpenRouter · Your credits

[ Why did net income fall?                                    ]

Default unit [million GEL]                    [Hide 3 rows]
Metric                  [2024]       [2025]      Unit
[Pretax income      ]   [100 ]       [120 ]      [Default ▾]  ×
[Income tax expense ]   [ 15 ]       [ 40 ]      [Default ▾]  ×
[Employees          ]   [  5 ]       [  7 ]      [people  ▾]  ×
[+ Add row]                                         [Ask AI]
```

**Expected answer** — Net income fell from 85 to 80 million GEL. The 25 million GEL rise in tax expense outweighed the 20 million GEL gain in pretax income. The tax note would help explain why tax expense rose. The headcount figures alone establish no cause.

Number fields start collapsed. Support one or two periods, editable labels, a default unit and optional row overrides such as GEL, people or %. For a single period, leave the previous column empty. Hiding rows keeps their values and shows the row count. Removing a row excludes it. **New question** and logout clear all text, figures and answers. Never reuse a previous decision.

## Project structure

| Project | Responsibility |
| --- | --- |
| `frontend/` · `npm start` | React on localhost:4200. Proxy `/api` to NestJS. Render answers as text. |
| `backend/` · `npm run start:dev` | NestJS on localhost:3000. Verify identity, manage connections, validate submissions, calculate results and call the selected provider. |
| `backend/data/app.sqlite` | SQLite on local persistent storage for user identities and non-secret account settings. Keep it outside Git and the public web directory. |

No file uploads, admin panel, document search, saved chat history or prompt database. The app does not persist or log financial submissions, answers, authorization codes or provider credentials. [Provider data policies](https://openrouter.ai/docs/guides/privacy/data-collection) apply to text sent for analysis.

## Three Markdown prompts

Keep all three in `backend/prompts/`. Edit them manually and restart or redeploy NestJS. Check the required sections and specialist names at startup. Keep these files outside the public directory.

| File | What to edit |
| --- | --- |
| [product.md](backend/prompts/product.md) | Shared context at the top, then separate `## Routing` and `## Answer` sections. The answer section owns the common response format and the rule against follow-up questions. |
| [company-results.md](backend/prompts/company-results.md) | A short name and description, followed by rules for interpreting company results and explaining changes. |
| [spending-review.md](backend/prompts/spending-review.md) | A short name and description, followed by rules for grouping spending and suggesting realistic savings. |

**Step 1 — Choose.** NestJS sends the shared introduction, the routing section and both specialists' names and descriptions. The user message contains the question, row labels, units and periods. Omit separate numeric values from this step. Numbers typed into the question travel with its text. The model returns a single ID such as `{"route":"company-results"}`. This decision stays internal.

**Step 2 — Answer.** Send the shared introduction and answer section with the selected specialist bodies. Send the original question and complete figures as user data. Keep routing instructions and specialty descriptions out of this call.

| Validated decision | Specialist instructions added |
| --- | --- |
| `company-results` | Company results only |
| `spending-review` | Personal spending only |
| `general` | None. Give practical guidance applicable across contexts. |
| `mixed` | Both. Answer each part separately and keep totals distinct. |
| `off_topic` | Skip the second call and show a short scope notice. |

A clear topic with missing figures still goes to its specialist. The answer explains what the supplied facts support and stops there. For “Can I cut these expenses?” with no context, suggest checking for duplicate recurring charges without guessing at the savings.

### Why this design

The requirement is for the AI to choose which full instructions enter the answer. This uses the [Agent Skills pattern of showing descriptions first](https://agentskills.io/client-implementation/adding-skills-support) with a small server-controlled list. Staybook implements this with ordinary Markdown files. [Anthropic's routing guidance](https://www.anthropic.com/research/building-effective-agents) describes when separate prompts help. Here the same word, such as rent, can call for business analysis or household budgeting.

One click uses **up to two model calls** through the same account. Both can consume credits. [OpenAI's latency guide](https://developers.openai.com/api/docs/guides/latency-optimization) recommends combining calls where possible. Sending both full guides in a single call is the speed comparison. It lets the model choose which rules to apply, while including every guide on every request. Compare both approaches using the [routing checks](examples/routing.md) before claiming a quality, speed or cost advantage.

## How a request works

`POST /api/ask` accepts only `application/json` with a nonempty `question` and optional `figures`. React sends the session cookie, `X-Staybook: 1` and the current `X-Staybook-Connection` ID. The API rejects stale IDs before contacting the provider. Send numeric fields as decimal strings to preserve precision.

```json
{
  "question": "Why did net income fall?",
  "figures": {
    "unit": "million GEL",
    "previousPeriod": "2024",
    "currentPeriod": "2025",
    "rows": [
      { "label": "Pretax income", "previous": "100", "current": "120" },
      { "label": "Income tax expense", "previous": "15", "current": "40" },
      { "label": "Employees", "previous": "5", "current": "7", "unit": "people" }
    ]
  }
}
```

1. **Validate before billing.** Require a live session and a connected provider. Reject attachments, multipart bodies, unknown fields at any level, including `tool` and `route`, and malformed amounts. React omits empty rows before submission. A populated row needs a label and at least one number. Blank cells are `null`, zero is `"0"`. Accept signed decimals. Use the row's unit when supplied. Never silently assume a currency.
2. **Validate the AI's decision.** Require one `route` field with a value from the five-ID list. Use a [strict enum schema](https://developers.openai.com/api/docs/guides/structured-outputs) on compatible endpoints and validate the parsed object on the server every time. Reject malformed results and unknown IDs without another call. Use the fixed server mapping. Never turn model output into a file path. Keep prompt files outside the public directory.
3. **Generate the answer.** Recheck that the same session and provider are active. In both calls, send instructions separately from user text and fields. Validate the final `status`, `answer` and `facts` from the product prompt. Limit input size and request rate, block double submissions and require an explicit retry after failure.
4. **Check the answer.** Match each input fact to its original row or text. Use decimal arithmetic in NestJS for totals, differences, shares and percentage changes. A change from 12% to 15% is 3 percentage points. If the baseline is blank, report the current value alone. For zero, show the absolute change. For a loss, describe the change in the original units. Never run model-generated code. If a number cannot be reproduced, withhold the draft and show only verified figures with a brief explanation.
5. **Finish in one turn.** Display both `ready` and `partial` as final results. Never open a follow-up form or require another submission. Count repeated facts once, omit calculations that rely on conflicting values and never infer a cause solely from simultaneous changes.

## Sign-in and who pays

- **Site session.** Register local and hosted [Google origins](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). NestJS [verifies the ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) and identifies the user by Google's `sub`. Issue an opaque HttpOnly session cookie, Secure in production. Protect state-changing requests against CSRF.
- **OpenRouter on localhost and the hosted site.** Use [OAuth with PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth) and single-use state bound to the signed-in session. Exchange the code in NestJS. Use a tested model with the required [output support](https://openrouter.ai/docs/guides/features/structured-outputs). Offer a short expiry and spending limit during authorization. The user can adjust both.
- **Session only.** Keep the OpenRouter key in NestJS memory, isolated by session. Disconnect removes the key while leaving the site session active. Expiry, logout or server restart also clears access. Reconnect before the next request. Clearing the app's copy does not [revoke the key at OpenRouter](https://openrouter.ai/docs/api/api-reference/api-keys/delete-keys). Provide a link to manage it. Never switch accounts or billing methods on failure.
- **ChatGPT on the Mac.** Keep this optional for an eligible, user-controlled local installation. Verify [separate plan permission](https://developers.openai.com/siwc/token-sharing-open-source/sign-in) before allowing use. Follow the [local request requirements](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) and keep credentials under the user's control. Hide this option on the shared host unless [access is approved](https://openai.com/form/sign-in-with-chatgpt-interest/) and the integration meets [OpenAI's terms](https://openai.com/policies/sign-in-with-chatgpt-terms/).

## Verification

- Run the [automated tests](README.md#verify) after changing the workflow. They use local data and simulated providers.
- After a prompt or model change, check [routing](examples/routing.md), [company results](examples/company-results.md) and [personal spending](examples/spending-review.md) with representative inputs.
- Follow the [release plan](backend/ARCHITECTURE.md#release-plan) before using customer data. Live account authorization, charges and answer quality need independent checks.
