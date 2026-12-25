# Reference test · Personal spending

> **Legacy finance-assistant example — not an active Staybook test.** This document describes the removed finance prototype and is retained only as historical material. The booking assistant does not use these routes or the former `backend/prompts/` files.

The former workflow submitted only the question and figures. Its routing step chose `spending-review`, and the answer used `product.md` and `spending-review.md` instructions. Each historical test started a new submission.

## Example request

```json
{
  "question": "I also spent 70 GEL on another takeout order this month. Where did I spend the most and how could I save?",
  "figures": {
    "unit": "GEL",
    "previousPeriod": null,
    "currentPeriod": "This month",
    "rows": [
      { "label": "Takeout", "previous": null, "current": "90" },
      { "label": "Transport", "previous": null, "current": "140" },
      { "label": "Income", "previous": null, "current": "2000" },
      { "label": "Bus trips", "previous": null, "current": "12", "unit": "trips" }
    ]
  }
}
```

## Expected answer

Of the expenses you listed, takeout was highest at 160 GEL (90 + 70), followed by transport at 140 GEL. Try planning a quick meal for an evening when you usually order takeout.

The checked spending total is 300 GEL. Exclude the income and trip count. A reviewer should find two separate takeout facts, one from a field and one from the question.

## Other cases

| Input | Expected behavior |
| --- | --- |
| Where did I spend the most? | Explain that the available text cannot identify a top category. Suggest totaling purchases by category for the same period and comparing those totals. |
| Rent 600 GEL, groceries 600 GEL, income 2,000 GEL, total spent 1,200 GEL. | Report a tie. Count only 1,200 GEL of expenses. |
| Groceries 120 GEL and taxis 50 USD. Which was higher? | Report each amount separately. Explain why a ranking depends on an exchange rate. |
| Rent 800 GEL is fixed. I spent 160 GEL on takeout. How can I save? | Focus the suggestion on takeout. |
| Two separate 35 GEL takeout orders and a 60 GEL bus pass. | Count both orders. Takeout leads at 70 GEL. |
| Takeout was 100 GEL last month and 70 GEL this month. How did that change? | Report a decrease of 30 GEL or 30%. Keep the periods separate. |
| Click **New question** after a personal submission and ask about company profit. | Clear the personal data and independently choose `company-results` for the new submission. |
