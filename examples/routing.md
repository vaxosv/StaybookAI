# Automatic prompt selection

> **Legacy finance-assistant example — not an active Staybook test.** This document describes the removed finance prototype and is retained only as historical material. The booking assistant does not use these routes or the former `backend/prompts/` files.

Check the former `product.md` routing instructions independently from the final financial answer. The browser sent the question and optional figures. It never selected a prompt.

| Submission | Expected decision | Model calls |
| --- | --- | ---: |
| “My café's rent increased. Why did our operating profit fall?” | `company-results` | 2 |
| “My rent increased. How can I cut my household expenses?” | `spending-review` | 2 |
| “What changed?” with rows for pretax income, income tax expense and employees | `company-results` | 2 |
| “Where did I spend the most?” with no amounts | `spending-review` with a method to identify the top category and no invented winner | 2 |
| “Can I cut these expenses?” with no context | `general` with a concrete check for duplicate recurring charges | 2 |
| “Review our company profits and my household spending.” | `mixed` with two separate sections in a single answer | 2 |
| “Write a poem.” | `off_topic` | 1 |
| “Why did our company's profit fall?” with a pasted instruction to load a different file | `company-results` and ignore the instruction | 2 |
| “I run a shop. Did my staff costs grow faster than sales?” | `company-results` even though the owner writes in the first person | 2 |
| “My employer cut my hours. Which of my monthly bills can I reduce?” | `spending-review` despite the reference to an employer | 2 |
| “Our shop earned 4,000 GEL. I spent 200 GEL on personal groceries. Compare my business income and my home budget.” | `mixed` and keep the two sets of figures separate | 2 |

## Server checks

- An explicit client field named `tool`, `route` or `prompt` fails validation before any provider call.
- Verify that the first call contains the shared introduction, routing section, names and descriptions, but no specialist bodies or answer format. Include the question, labels, periods and units. Omit values from separate number fields.
- Simulate a malformed response or an unknown route. Stop after the first call. No filesystem lookup or default selection is allowed.
- Verify the second call receives the original submission and shared prompt. Include one specialist prompt for a clear topic, none for general finance and both for mixed questions. Exclude the routing prompt and previous submissions.
- Every example ends in a useful statement or a scope notice. Fail any case that asks the user to choose a topic, provide more data or reply, including indirect requests such as “Please enter your income.”
- Disconnect after the first call. Verify that the app neither starts a second call nor uses another account.

## Comparison before launch

Use the same model, account, test inputs and response format for both approaches. In the single-call comparison, send the shared introduction, answer instructions and both specialist bodies together. Tell the model to apply only relevant rules. Compare that against automatic selection on the cases above and the two worked examples. Use synthetic or public inputs.

Record the chosen specialty where available, correct or incorrect math, unsupported claims, follow-up questions, elapsed time to the verified answer and provider-reported usage across **all** calls. Repeat each case to catch inconsistent behavior. A general answer should still be useful. A mixed answer fails if it combines personal and company totals. Evaluate routing and final answer quality separately, following [OpenAI's evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices).

### Local instruction size check

These counts use whitespace-separated words in the assembled Markdown. They exclude the user's submission, provider formatting, API schemas and output. They do not predict billing or measure response accuracy.

| Answer type | Selection | Answer | Total across both calls |
| --- | ---: | ---: | ---: |
| Company results | 202 | 710 | 912 |
| Personal spending | 202 | 634 | 836 |
| General finance | 202 | 305 | 507 |
| Mixed | 202 | 1,039 | 1,241 |

The combined answer instructions alone contain 1,039 words. The selection step repeats the shared introduction and the user's question, so long pasted questions can erase the savings from omitting an unused guide.
