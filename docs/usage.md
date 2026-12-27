# Account credits pilot

See [membership pricing and Stripe sandbox](memberships.md) for the proposed tiers, current tests, promotion rules and launch risks.

In Web Studio or connected Desktop, hover over **Usage** just above Account for a quick balance. Select it to open **App settings → Usage**. The totals cover all linked installations and all projects. **Refresh** requests the latest figures. A status message identifies pending data or the last synced balance during an outage. Web Studio also shows balances in **Copper Cloud**. On Desktop, **Usage → AI metrics** opens the local provider ledger. [Cloud metrics](metrics.md) is reserved for the service owner.

Personal providers and local tools use zero Prop Dragon credits on all plans. The pilot measures their cloud equivalent for pricing research. It never charges a card, purchases credits, reduces a provider balance by itself or prevents local work at zero. Existing provider limits and charges remain in effect. We count successful steps completed with this version. No charges are inferred from historical tasks.

## Trial allowances

| Membership | Monthly Agent | Monthly Render | Monday Agent bonus | Private hosted generation at launch | New hosted Community model versions per month (pilot) |
| --- | ---: | ---: | ---: | --- | --- |
| Community | 60 | 50 | 0 | No | 5 |
| Creator | 600 | 500 | 50 | Yes | Unlimited |
| Workshop | 1,800 | 1,500 | 100 | Yes | Unlimited |
| Studio | 5,000 | 4,000 | 200 | Yes | Unlimited |
| Verified owner pilot | 100,000 | 100,000 | 200 | Yes | Unlimited |

The owner pilot requires the existing owner marker and an active global administrator role. It preserves the underlying plan. These are initial test values. The [server policy](../infra/community/allowance.cjs) applies the current plan to the current reporting period. The Stripe sandbox prorates new monthly allowances and keeps earlier weekly bonuses. Check billing-cycle alignment before accepting payments.

Monthly balances reset on the first at 00:00 UTC. Each weekly Agent bonus resets on Monday at 00:00 UTC, including when a week crosses a month boundary. Bonus credits are used first and do not roll over. Render and Agent credits never convert into each other. Only settled Prop Dragon-funded work can consume these allowances. Both clients use a shared account ledger.

## Prop Dragon AI rates

**Usage → Estimate a prop** uses the balance at the last sync. A new concept and a first mesh cost 6 Agent and 15 Render. Starting with approved art skips the 2 Agent and 5 Render concept. Each optional round adds a revision and a comparison, up to 6 Agent and 10 Render. Two rounds from approved art have a ceiling of 16 Agent and 30 Render. An early stop may cost less. The estimate reserves nothing. Other work, resets and the shared pilot limit can still affect what runs.

**Usage → Credit activity** shows each day with completed hosted work in the current UTC month. Agent is monthly spend. Bonus is the weekly Agent applied that day. The sum of the two is hosted Agent use across all weeks in the month. Render is tracked separately. Local equivalents and test packs do not contribute to available credits. On a timeout, check for saved results and refresh Usage before submitting again. A confirmed failed step has no debit to reverse. Earlier successful steps still count.

| Completed action | Agent | Render |
| --- | ---: | ---: |
| Sol chat | 2 | 0 |
| Astra in-depth web reply | 4 | 0 |
| Astra web prop | 4 | 5 |
| New concept, revision or blend | 2 | 5 |
| 3D model from an approved concept | 4 | 10 |
| Visual correction of an existing mesh | 4 | 10 |
| Compare one view or a before-and-after pair with the approved concept | 2 | 0 |
| Desktop plan or optimization analysis | 4 | 0 |
| Desktop visual review, per pass | 3 | 0 |
| Label batch | 1 | 0 |
| Local Blender or Godot work | 0 | 0 |

These are per-step charges. Completed steps still count if a later step fails. Listing, opening, saving and restoring model versions (including linked files and saved model chat) in My Creations, saving your profile or project details and scanning folders locally are free. Optional Copper organization costs one Agent credit per batch of up to 24 items, including a project-only request when details change. The service limits each member to 40 attempts per UTC day. When the shared pilot budget runs out, use personal providers or local tools.

## Personal cloud equivalent

Personal and local Desktop history counts as a non-billable estimate. Reclassifying it restores the previous test draws without deleting or duplicating receipts. Older reports use the same interpretation. The numbers below are proposed cloud rates, independent of the cost of a personal subscription or API call.

| Completed stage | Pool | Credits |
| --- | --- | ---: |
| Copper conversation, per response | Agent | 2 |
| AI label batch | Agent | 1 |
| Planning call | Agent | 4 |
| Visual review, per reviewer | Agent | 3 |
| Initial Blender baseline | Render | 1 |
| Rendered edit, other Blender render or manual Render GLB export | Render | 5 |

For example, a baseline, one plan, one rendered edit and two reviews use 10 Agent and 6 Render credits. Personal execution records that equivalent while leaving the weekly bonus, both monthly pools and packs untouched. Each successful retry counts toward estimates. Failed, blocked, cancelled and interrupted steps, catalog monitoring, ordinary previews and benchmarks use no pilot credits. A failed provider call can still incur a provider charge.

## Refill preview

Open **Usage → Credit refills**. Prices below are proposals in USD for packs of 500. They reflect the plan at checkout. The verified owner previews Studio rates while retaining the underlying membership. Meshy’s [pricing](https://www.meshy.ai/pricing) and [pack rules](https://help.meshy.ai/en/articles/9992062-how-do-i-purchase-credits) informed the structure. These are Prop Dragon prices.

| Plan | Discount | Agent pack | Render pack |
| --- | ---: | ---: | ---: |
| Community | 0% | $5.00 | $10.00 |
| Creator | 10% | $4.50 | $9.00 |
| Workshop | 20% | $4.00 | $8.00 |
| Studio | 30% | $3.50 | $7.00 |

Only the verified owner can confirm a free test pack. A repeat submission using the same wallet revision cannot add another pack. Refresh if confirmation is interrupted. Personal work never spends a test or purchased pack. The intended hosted spending order is weekly bonus, monthly quota, then the corresponding purchased balance. Only the trusted future job service may settle pack debits. Estimates use the UTC activity date.

Both test and purchased balances live outside the rolling usage history. They survive an idle period, renewal and plan changes. Test credits have no cash value. Purchased credits are shown separately and can only be applied by a future trusted service. Local reports have no write access to purchased balances. Live checkout is disabled.

## Privacy and paid features

Every tier keeps imported material, derivatives, local recordings and project files private. Local Workshop and Studio examples remain available to everyone. The account privacy switch is a veto on reuse. It is available on every plan. The paid feature will be the ability to request a **private hosted** job. If a member declines reuse on Community, offer local work or an upgrade before submitting anything. Never override a privacy choice on downgrade. My Creations saves each completed Copper Cloud model privately. Only the signed-in creator can retrieve or revise those models and their saved versions. Automatic saves and manual checkpoints include linked Studio files and their media, any attached Blender edit and model-specific Copper exchanges. Neither action spends credits. The private file allowance is 60 MiB per revision and 256 MiB of unique file data per member across history. Automatic reuse remains closed. The [Community pilot](community.md) distributes approved wildlife and individually shared listings. Downloads cost no credits. Repeat copies of a granted version do not count again. The shared allowance resets at 00:00 UTC on the first of the month.

In both desktop editions the local ledger stores one random receipt, UTC day, stage and credit value per completed step. Connected Desktop checks membership every minute. During a session, it sends changed totals on the first check and at most once per 15 minutes in the background thereafter. Usage also syncs on demand. The standalone browser sends no usage reports. Only daily stage totals and a random profile ID go in the report. Files, project names, prompts, recordings, individual event IDs and provider keys stay out. A report covers up to 38 UTC dates to handle the current month and overlapping weeks. Up to eight active profiles can report. Resetting an installation creates a new profile. Do not clone one profile onto two active machines.

## Go-to-market checks

Compare weekly consumption per active member and the cost of a completed asset with retries. Check how many creators would hit zero in each pool, when it happens and how much GPU time a Render credit represents. Compare the hosted cost report against real provider invoices before pricing packs. The [Meshy credit guide](https://help.meshy.ai/en/articles/9991981-how-do-meshy-credits-work) distinguishes general and Agent credits and describes monthly renewal. The weekly Agent benefit and dedicated Render pool here are Prop Dragon choices. Meshy also [requires a paid plan to download someone else's published model through a shared link](https://help.meshy.ai/en/articles/11854507-how-to-share-model-url).

Desktop reports are estimates controlled by the local installation. They cannot authorize paid work or settle a financial balance. The pilot service enforces shared limits and settlement. Before accepting payments, audit reservations and settlement again. Record a tariff version and immutable job identifier, reserve before dispatch, reconcile retries and cancellations once, keep purchased packs separate from expiring grants and test downgrade and refund behavior. Keep the older isolated hosted-wallet experiment separate during the pilot.
