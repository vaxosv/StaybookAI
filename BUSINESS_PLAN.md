# Staybook business plan | December 2026

## First sale

Offer independent bookkeepers who prepare monthly reports for 5–20 small businesses a paid pilot. Start with firms already exporting profit and loss statements to spreadsheets. Look for people who spend time explaining changes to owners every month. Defer household spending and generic AI infrastructure sales.

For $49, prepare up to five one-page client drafts for one monthly close. Compare two periods, show the three largest contributors to profit movement, cite the source rows, and flag questions for the owner. The bookkeeper approves or edits every draft. Ask for a second paid month at the same price. All prices are USD experiments.

Staybook today accepts pasted figures and checks some calculations and references. It does not yet import arbitrary spreadsheets or produce this finished report. For pilots, manually map anonymized rows and format the output. Never infer a business cause from a numerical change alone. For example, a GEL 2,000 sales increase and GEL 3,000 expense increase explain a GEL 1,000 profit decline, but the figures alone cannot explain why expenses rose.

## Why someone might pay

[Fathom](https://www.fathomhq.com/pricing) prices by connected company and displays a $450 monthly tier for 25 companies. It includes substantially more functionality. [Syft's Daxcel interview](https://blog.syftanalytics.com/en/articles/9439208-interview-with-daxcel-financial) describes a firm using automated reporting to free time for interpretation. This is vendor evidence about a workflow. Staybook demand remains unproven.

If five drafts save 20 minutes each at a time value of $40/hour, the firm recovers about $67 in capacity. At ten minutes each it recovers only $33. Measure time including file preparation and corrections against the firm's existing process and a generic chatbot.

## Pricing after the pilot

- Free sample using fictional data.
- $49 per month for five client companies and 50 completed analyses. One analysis is one checked answer, even if it takes two calls.
- $8 per additional company including ten analyses. Test optional $5 packs of 25 extra analyses only if customers hit limits. Require explicit purchase. Never charge users for rejected drafts.
- Offer paid setup for unusual spreadsheet formats only after timing the work. Keep the existing customer-funded connection for local users.

## Cost model

[GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini) lists $0.75 per million input tokens and $4.50 per million output tokens. Assume 6,000 input and 1,000 billed output across both calls combined. Direct API cost is $0.009. [OpenRouter Standard](https://openrouter.ai/pricing/) adds 5.5% when buying credits, giving about $0.0095 before any minimum fees. At 30% markup that earns $2.85 per thousand analyses before other costs. About 351,000 monthly analyses would yield $1,000 in markup.

Illustrative monthly economics using the direct API at full allowance

| Per firm | Base | 10x token usage |
|---|---:|---:|
| Revenue | $49 | $49 |
| Model cost | $0.45 | $4.50 |
| Payment processing assumption | $2 | $2 |
| Support and production at 20 minutes total at $30/hour | $10 | $10 |
| Contribution | $36.55 | $32.50 |

With $200 fixed monthly expenses, six base-case firms cover those expenses. At 50 firms, $2,450 revenue leaves $1,627.50 after modeled costs, before acquisition, development, taxes and other overhead. If manual work takes 90 minutes per firm, base contribution falls to $1.55. Track labor from day one. Limit initial acquisition spending to two months of observed contribution per retained firm, including sales time.

## Delivery and controls

Use the existing NestJS backend as the billing boundary. For hosted use, pay with a server-held business API key. [OpenAI's services agreement](https://openai.com/policies/services-agreement/) permits integrating the API into customer applications. Keep personal ChatGPT login local. Confirm applicable provider terms and data handling with each pilot before processing real figures. Use synthetic or redacted inputs until then.

Before opening paid self-service, enforce account quotas, input and output caps, and a global spend ceiling. Reserve budget before calling the model. Record token costs for both calls including failures, reconcile against invoices, and count each successful analysis once. Keep financial text out of billing logs. Preserve the current default of no saved submissions. Generate differences deterministically and block exports when totals fail to reconcile.

## Sales experiment

1. Week 1 — Build one sample report. Contact 30 independent bookkeepers through warm introductions and targeted outreach. Ask ten to walk through their last monthly close and time the commentary step.
2. Week 2 — Demonstrate on a redacted example. Offer the $49 pilot to five qualified firms. Aim for three payments before building integrations.
3. Weeks 3–4 — Deliver manually, track preparation time, corrections, cost per accepted draft and minutes saved. Automate the most common export format first.
4. Next close — Seek at least two renewals from three pilots, 20 minutes saved per client and zero unresolved numerical errors. If time savings are weak, investigate where review slows down. If firms decline to pay, revisit the buyer or offer before expanding.

Suggested outreach

> How do you explain monthly profit changes to clients? I’m testing Staybook with bookkeepers. It turns two months of figures into a one-page draft with each change linked to its source row. Could I show you a sample in 15 minutes? The first paid month covers five clients for $49.
