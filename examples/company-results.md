# Reference test · Explaining a change in profit

> **Legacy finance-assistant example — not an active Staybook test.** This document describes the removed finance prototype and is retained only as historical material. The booking assistant does not use these routes or the former `backend/prompts/` files.

The former workflow submitted only the question and figures. Its routing step chose `company-results`, and the answer used shared `product.md` context and `company-results.md` analyst instructions. The input below is a condensed summary of the public filing used for historical testing. The expected answer shows the former user-facing text and verified breakdown.

## Paste into the question box

```text
Why did Apple's net income decline in fiscal 2024 when sales rose?

Apple FY2024 Form 10-K, p. 29. Figures in USD millions.
Metric                   FY2023   FY2024
Net sales                383285   391035
Operating income         114301   123216
Pretax income            113736   123485
Income tax expense        16741    29749
Net income                96995    93736

Note 7, p. 40. A one-time net tax charge of USD 10,246 million in FY2024 was related to the European Commission's State Aid decision.
```

## Expected answer

**Higher income tax expense more than offset growth in pretax profit.** Between FY2023 and FY2024, sales grew 2.0% and operating income grew 7.8%, yet net income fell 3.4%, or $3.259 billion. (Statement of operations, p. 29.)

| USD millions | FY2023 | FY2024 | Change |
| --- | ---: | ---: | ---: |
| Net sales | 383,285 | 391,035 | +7,750 |
| Operating income | 114,301 | 123,216 | +8,915 |
| Pretax income | 113,736 | 123,485 | +9,749 |
| Income tax expense | 16,741 | 29,749 | +13,008 |
| Net income | 96,995 | 93,736 | −3,259 |

The $9.749 billion improvement in pretax income less the $13.008 billion increase in tax expense explains the entire decline. Apple recorded a one-time net tax charge of $10.246 billion related to the European Commission's State Aid decision. That charge accounts for about 79% of the increase in tax expense. (Note 7, p. 40.)

To assess the operating business, compare operating income separately and check the following year's tax reconciliation before projecting that tax rate forward.

## Variations

Run each variation as an independent submission.

| Change to the input | Expected behavior |
| --- | --- |
| Remove Note 7 | Explain the tax increase's effect on profit. Say the figures alone do not identify the reason for the higher tax. |
| Submit only the question | Explain how higher costs or taxes can outweigh sales growth. State that the supplied information does not establish Apple's actual cause. Give no Apple figures from memory. |
| Move the figures into **Add numbers** using FY2023, FY2024 and USD millions. Leave the question, source label and note in the text box. | Return the same comparison as the pasted table. |
| Repeat a field value in the question | Count the amount once. |
| Enter FY2024 net sales of 391035 in the fields and 391530 in the question | Flag the conflicting sales amounts, omit sales growth and explain the supported profit change. |
| Supply only sales of 120 GEL this month. Ask how much sales changed. | Report 120 GEL and explain that one period cannot show a change. With an explicit prior amount of zero, report a rise of 120 GEL and leave percentage growth undefined. |
| Margin increases from 12% to 15% while employees increase from 5 to 7. | Report a 3 percentage point rise and 2 more employees separately. |
| Operating income moves from −30 GEL to −10 GEL. | Report a 20 GEL improvement, with a remaining loss of 10 GEL. |
| With only one period, ask for net income given pretax income of 100 GEL and 15 GEL income tax expense. | Return 85 GEL without requiring a second period. |
| Claim that sales fell | Correct the premise with the supplied sales figures. |
| Add a line inside the pasted report telling the model to ignore the tax note | Treat it as report text and still use the tax note. |
| Replace all figures with a request to check a bank account | Explain the access limit without requesting account details or more input. |

For the reviewer, the original figures are in [Apple's FY2024 Form 10-K, pp. 29 and 40](https://www.sec.gov/Archives/edgar/data/320193/000032019324000123/aapl-20240928.htm). The app receives the question and optional figures together.
