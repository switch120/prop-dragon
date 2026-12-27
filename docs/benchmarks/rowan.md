# Rowan initial build economics

26 December 2026 UTC · Local pricing study · No changes to billing or credits

Keep the $19 / $49 / $119 monthly prices for the beta, with annual list prices of $190 / $490 / $1,190. Aim for **at least 50% contribution at full usage** during a 20% introductory discount on the annual invoice. Track 70% as a goal across normal usage once there is real traffic. Neither percentage guarantees net profit.

## Matched test

One new first build per setting using the same approved red panda concept, brief, Copper mesh instructions and high image detail. All used GPT-6.3 Astra on standard service with 65,536 output tokens available. Fast is the low-effort choice here. There was no priority processing. No additional calls for concept art, reviews or corrections. Timings include queueing and polling, with roughly eight seconds of polling granularity. The four requests ran concurrently. The aggregate estimate was **$3.67764**, within the $12 ceiling. The provider confirmed cleanup of all four background responses.

| Level | Effort | Input | Reasoning | All output | Elapsed | Estimated cost | Relative to Standard | Triangles |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Fast | low | 2,932 | 0 | 7,696 | 1m 32s | $0.33716 | 0.72× | 25,402 |
| Standard | medium | 2,932 | 98 | 10,901 | 2m 5s | $0.46536 | 1.00× | 30,564 |
| Advanced | high | 2,932 | 3,576 | 19,670 | 3m 43s | $0.81612 | 1.75× | 34,172 |
| Expert | max | 2,932 | 32,892 | 50,742 | 13m 35s | $2.05900 | 4.42× | 37,790 |

[OpenAI’s Astra rates](https://developers.openai.com/api/docs/models/gpt-6.3-astra) and [the service quote](../../infra/starter/openai.cjs) inform the estimate. Budget $10 per million input tokens including cached tokens, and $40 per million output tokens including reasoning. This values every input at the short-context cache-write rate. Ordinary input at $8 and cached reads at $0.40 can make the bill lower. The observed cost multiplier is a ratio of dollars for a single asset, never an extra fee on reasoning tokens.

Fast captured the pose and tail with simple paws. Standard added cheek tufts and a fuller muzzle, though a small sliver is visible below the chin in the close-up. Advanced gave the face a rounder silhouette. Expert added distinct toes, ear tufts and sharper brows. Its GLB rendered, but Studio’s strict completeness check found 44 of 45 meshes. The first line on the far hind paw was omitted. Keep Expert opt-in and hold that result for review. Its cost remains in the study. The 1,028 Render figure is hypothetical if accepted. No member was charged.

The previous successful High and Max initial builds cost an estimated $0.67712 and $2.40204 with different limits. The prior $5.80254 included two revisions and two critiques. None of those results are part of this sample. One example per effort cannot establish a typical cost, quality ranking, timeout rate or success rate. The GLB checks cover embedded resources, finite positions and index ranges. They do not certify rigging, animation or frame rate.

## Customer-facing quote proposal

Set Standard as the starting choice. Require an explicit choice to increase effort. Before the call show the **maximum** and the available balance. After successful delivery settle the measured charge once and return the difference. Include the per-job reserve when calculating the debit. These caps apply only to initial builds with this input bound. Limit every other stage independently.

| Level | Render cap multiplier | Proposed output limit | Provider hold | Reserve Render | Rowan Render | Creator / Workshop / Studio builds at full quote |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Fast | 0.75× | 9,600 | $0.58560 | 300 | 167 | 1 / 5 / 13 |
| Standard | 1× | 14,336 | $0.77504 | 400 | 231 | 1 / 3 / 10 |
| Advanced | 1.5× | 24,576 | $1.18464 | 600 | 407 | 0 / 2 / 6 |
| Expert | 3.75× | 65,536 | $2.82304 | 1,500 | 1,028 | 0 / 1 / 2 |

Every figure in the Render columns also requires 4 Agent. The caps are policy choices with enough room for the maximum output and a conservative 20,160-token input reservation. The four matched trials used the higher common ceiling. Run reliability tests under the proposed lower limits before selling them. An incomplete response must never be sold as a deliverable.

- Budget $0.00125 of provider and failure cost per Agent and $0.00250 per Render. The 2 to 1 ratio follows the [refill proposal](../usage.md). These are internal cost allowances. Members cannot exchange the two balances.
- For a successful mesh, charge 4 Agent and round up the remaining Render requirement using `ceil((1.25 × measured USD − 0.005) / 0.00250)`, floored at zero. Reserve against the same formula using the maximum provider cost. The Standard quote rounds up in steps of 25 to fund all four ceilings at the proposed ratios. Never multiply a metered bill again by the effort factor.
- The 25% reserve can absorb $0.25 of failed work per $1 of successful work. Set a hard dollar limit for failures, expired holds and unconfirmed calls. Stop dispatch at the limit. An unlimited retry promise would defeat the margin model. Use atomic reservations across clients and retain ambiguous holds until reconciled. No automatic effort escalation.
- Apply the same economics to every provider-funded task, including chats, image work and revisions. For Agent-only work, round up 1.25 times the estimated cost divided by $0.00125. A 2-Agent answer must stay at or below $0.002 in provider cost. Keep work on personal providers and local exports separate. Price top-ups separately and cap free usage as a marketing expense.
- At the old 4 Agent plus 10 Render, Creator could request 50 builds. Even the Fast sample would consume $16.86 against $12.67 of first-year monthly proceeds before Stripe or sync.

## Full usage and break-even

| Paid plan | Promo revenue / mo | Stripe | Download | Storage | Other ops | Both AI pools | Contribution / mo | Margin | Members per $100 shared costs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Creator | $12.67 | $0.48 | $1.29 | $0.19 | $0.69 | $2.38 | $7.65 | 60.37% | 14 |
| Workshop | $32.67 | $1.20 | $5.15 | $0.74 | $0.99 | $6.75 | $17.83 | 54.58% | 6 |
| Studio | $79.33 | $2.88 | $12.88 | $1.85 | $1.69 | $17.75 | $42.28 | 53.29% | 3 |

Use unrounded amounts for calculations. Sum contributions across the customer mix, then subtract shared infrastructure, free accounts, customer support, acquisition and desired compensation. As an illustration, 10 Creators, two Workshops and one Studio contribute about $154.41 a month before those shared costs. The $100 example is adjustable in the local report. It is not an estimate of current expenses.

| Scenario with both pools used | Creator | Workshop | Studio |
| --- | ---: | ---: | ---: |
| Monthly list | 70.43% | 67.46% | 66.93% |
| Annual list | 67.28% | 62.65% | 61.61% |
| 20% off annual | 60.37% | 54.58% | 53.29% |

For sensitivity, each target below uses the same promotional revenue, full traffic and 2 to 1 cost ratio. The budget per credit is the lowest across all three plans, rounded down to whole microdollars.

| Target contribution | Max cost per Agent | Max cost per Render | Minimum monthly lists with the proposed $0.00125 / $0.00250 budgets |
| --- | ---: | ---: | ---: |
| 40% | $0.001992 | $0.003984 | $12 / $36 / $91 |
| 50% | $0.001433 | $0.002866 | $15 / $44 / $111 |
| 60% | $0.000875 | $0.001750 | $19 / $57 / $142 |
| 70% | $0.000316 | $0.000632 | $27 / $80 / $199 |

At 70%, the current price and capacity combination only leaves $0.000316 per Agent. At an alternative $0.001 / $0.002 budget, the 70% minimum prices are $24 / $72 / $178. The report includes an illustrative $25 / $79 / $189 option and a lower-download option at the existing prices. A 20% download allowance would prevent a complete download of a full project library in one month. Preserve the existing caps for beta.

### Assumptions and launch checks

1. Use [catalog grants](../../shared/memberships.json) and [sync limits](../../infra/community/folders.cjs). Model six possible weekly bonus windows in a peak month, including an opening partial week. Counting all six every month overstates annual exposure. Monthly grants must be aligned or prorated against paid periods. Guard against a partial calendar month granting a second full allowance. Exclude owner and free accounts from paid revenue.
2. Spread the first discounted annual invoice over 12 months. Apply [domestic card fees](https://stripe.com/pricing) of 2.9% plus $0.30 per invoice and [Stripe Billing](https://stripe.com/billing/pricing) at 0.7%. Do not stack discounts. Recompute for international cards, currency conversion, taxes, refunds, disputes or higher fees.
3. Assume full 5 / 20 / 50 GiB project storage and 10 / 40 / 100 GiB monthly transfer in each direction. Budget seven days of noncurrent storage at a uniform upload rate over 28 days. Use [$0.023 per GB-month](https://aws.amazon.com/blogs/storage/monitor-data-transfer-costs-related-to-amazon-s3-replication/) and [$0.09 per GB out](https://aws.amazon.com/api-gateway/pricing/) without free tiers. Convert GiB to decimal GB and expand downloads by 4/3 for [base64](../../infra/starter/project-sync.cjs). Bursts, deletion lag and metadata can change the actual totals.
4. Reserve $0.50 per member plus 1.5% of revenue for other operations including requests, compute, logging, [DynamoDB](https://aws.amazon.com/dynamodb/pricing/), the separate 256 MiB version store and recovery. This is a planning assumption. Meter small-file operations, repeated version downloads and other uncapped routes. Verify with invoices and throttle excess before relying on the floor. Shared beta spending limits still apply.
5. Reconcile cost per completed action and per member against provider bills before a paid launch. Track the share of users hitting caps and returning after their first usable build. A healthy modeled margin is of little use if the included builds are insufficient.

Recalculate offline with `node scripts/rowan-economics.cjs` and verify with `node --test scripts/rowan-economics.test.cjs`. The [sanitized receipts](rowan.json) contain usage and hashes only, without provider IDs, keys, source art or project content. The calculator reads the current catalog, so plan changes can move these projections.
