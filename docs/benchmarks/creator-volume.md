# Creator at $19

Sensitivity analysis only. The [product direction](../project-plan.md#coppers-role-in-the-game) prioritizes game-aware editing. The 36-prop scenario is neither a sales promise nor a beta target. No plan grants, hosted routes or charges have changed.

## What the buyer gets

[Meshy Pro](https://www.meshy.ai/pricing) lists 1,000 credits a month at a regular $20 monthly price. At [20 credits for geometry and 10 for a 2K or 4K texture](https://help.meshy.ai/en/articles/10000507-how-many-credits-does-each-generation-task-cost), that buys 33 textured generations from supplied images. A 10-credit geometry option plus 10 for texturing buys 50. These are generation counts. They do not measure how many assets a developer keeps.

Test **900 Render instead of 500**, keeping the current Agent grants, project storage and bandwidth. Expose the price and scope of each build before accepting a job. A member could spend 500 Render on 20 small props and 400 on one detailed character. All 21 builds also need 84 Agent. Concepts, revisions and AI reviews are separate. Local edits and exports do not consume generation credits.

| Proposed work from a supplied image | Candidate | Maximum Render + Agent | Jobs at full quote | Provider cost limit per job¹ | Estimated provider hold² |
| --- | --- | ---: | ---: | ---: | ---: |
| Simple stylized props | [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) | 25 + 4 | 36 | $0.054 | $0.03529 |
| More complex props | [Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) | 100 + 4 | 9 | $0.204 | $0.19376 |
| Detailed Standard sculpt | [Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) | 400 + 4 | 2 | $0.804 | $0.77504 |

¹ Each Agent permits $0.00125 and each Render $0.00250 of direct cost. Divide the combined allowance by 1.25 to reserve room for failed work. The rows spend the same pool and cannot be added. Release unused holds after settlement. Keep the existing higher-effort options explicit and separately priced.

² These are calculations using the [Rowan](rowan.md) input allowance of 20,160 tokens. At conservative input/output rates per million of $0.125/$0.50, $2.50/$10 and $10/$40, assume output ceilings of 65,536, 14,336 and 14,336 respectively. Recompute each actual request's bounds including reference images. Only Astra has Rowan measurements. Neither the other models' output quality nor the proposed lower output ceilings have been validated. Meshy texture resolution and quality parity are unproven.

## Full-use contribution per member per month

| Creator invoice | Revenue | Non-AI direct costs | All credit pools | Contribution | Margin |
| --- | ---: | ---: | ---: | ---: | ---: |
| $19 monthly | $19.00 | $3.24 | $3.38 | $12.38 | 65.17% |
| $190 annually | $15.83 | $2.81 | $3.38 | $9.65 | 60.96% |
| $152 first year | $12.67 | $2.64 | $3.38 | $6.65 | 52.48% |

Use the [same stress assumptions](rowan.md#assumptions-and-launch-checks) and unrounded numbers throughout. The AI allowance is $3.375, including all 600 Agent, six 50-Agent bonus windows and 900 Render. At $152 the headroom over a 50% floor is only $0.31 per member per month. A 25% annual promotion would yield 49.65%. Avoid stacking specials. Bound every hosted action, including existing web props and chats, before relying on these results. Shared costs and owner compensation still come out of contribution.

Recalculate from the project root with the existing offline calculator.

```js
const { economics, paidPlans } = require('./scripts/rowan-economics.cjs')
const creator = { ...paidPlans().find(p => p.name === 'Creator'), render: 900 }
for (const terms of [{ billing: 'monthly' }, { discount: 0 }, { discount: .2 }]) {
  console.log(economics([creator], [], terms).rows[0])
}
```

## Release test

Use the same supplied images for 20 varied props, including hard surfaces, thin parts and organic shapes. Include Rowan separately as a character stress case. Compare the exported GLBs at game scale against existing references. Record usable first results, missing features, materials, import failures, time and all provider costs including retries. An accepted prop should be recognizable, complete, textured and usable in the target engine without manual repair.

Require at least 18 of 20 acceptable first results and aggregate provider cost per accepted small prop of at most $0.0675 including unsuccessful attempts. Keep successful calls below $0.054 apiece, limit failure spending separately and never silently upgrade. If Luna misses, test a narrower set of prop types or offer fewer Sol builds. Publish only the counts and asset types that pass. Track repeat usage and cost per asset actually kept during beta.
