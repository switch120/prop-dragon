# Memberships and Stripe testing

December 26, 2026 · USD pricing hypothesis · No live checkout

Keep Community free for invited users and Local free without an account. Sell additional hosted capacity to individual developers. Every plan keeps the same local editing, Godot playtesting and private project protections. Studio is a single membership. Shared seats, private generation promises, priority queues, model ownership upgrades and unlimited hosted compute are outside this offer.

## What the comparison shows

See the [creator service review](creator-service-review.md) for the credit, project recovery and billing tests to prioritize after checkout.

| Evidence | Observed pattern | Decision for Prop Dragon |
| --- | --- | --- |
| [Meshy pricing](https://www.meshy.ai/pricing) and [upgrade policy](https://help.meshy.ai/en/articles/9991954-how-to-upgrade-my-subscription-plan) | The seasonal display showed annual offers of $144, $240 and $960 for 1,000, 3,000 and 8,000 monthly credits. Mid-cycle upgrades grant a fraction of the additional credits. | Put the yearly invoice next to the monthly equivalent. Preserve usage on upgrade and prorate the incremental grant. |
| [Kling membership](https://kling.ai/app/membership/membership-plan), [App Store](https://apps.apple.com/us/app/kling-ai-ai-image-video-maker/id6738049229) and [December 10 web capture](https://voyager.so/blog/kling-ai-pricing) | Kling’s web cards were inaccessible to the research tool. The third-party capture showed Standard at $6.99 initially, then $8.80 per month for 660 credits, or $79.20 yearly. Apple describes recurring memberships separately. | Show the next regular payment alongside the first discounted invoice. Keep annual savings separate from an introductory promotion. |
| [Higgsfield pricing guide](https://higgsfield.ai/blog/higgsfield-pricing-explained) and [plan selector](https://higgsfield.ai/pricing?rp=%2Fpricing) | The guide lists $19, $59 and $129+ monthly, with 270, 1,200 and 3,000+ credits. Higher tiers also differ in model access and concurrency. | Make the differences concrete with examples of work, project counts and storage. Provide a path to upgrade from the balance screen. |

These are snapshots of different products and campaigns. They show a common sales pattern. They do not establish conversion rates or comparable value per credit. Prop Dragon's local workflows and personal providers keep projects usable when the shared AI budget is exhausted.

## Proposed plans

| Membership | Monthly | Annual upfront | Annual equivalent per month | Agent / Render per month | Monday Agent | Projects | Project storage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Community | $0 | $0 | $0 | 60 / 50 | 0 | 2 | 256 MiB |
| Creator | $19 | $190 | $15.83 | 600 / 500 | 50 | 10 | 5 GiB |
| Workshop | $49 | $490 | $40.83 | 1,800 / 1,500 | 100 | 30 | 20 GiB |
| Studio | $119 | $1,190 | $99.17 | 5,000 / 4,000 | 200 | Unlimited | 50 GiB |

Creator is the suggested starting point for a solo developer. Workshop adds 3× Creator's monthly credits and projects at about 2.6× the price. Studio supports many parallel projects without a seat minimum. Annual billing costs ten monthly payments. Project storage covers synced project assets. The separate My Creations revision limits still apply.

Plans differ by workspace capacity and hosted usage. The commercial roadmap also includes [Copper early access](#copper-early-access). Every member can use Copper to develop a concept, inspect the first mesh and refine the result in context. Show the cost of each action, including a feedback-only comparison, instead of advertising a monthly number of models. Local previews and GLB exports use no credits. [Meshy](meshy-roadmap.md) is optional and billed through the creator’s own Meshy account. No referral income or bundled Meshy access is assumed. The [pilot rates](usage.md#prop-dragon-ai-rates) are separate from paid launch economics.

### Community project allowance · 29 December 2026

**Beta decision.** Include two saved cloud projects for each Community member. Keep local projects free, including on connected Desktop. Apply the same limit to a new member and a returning Community member. Existing projects remain editable above a lower plan limit. A full account can still try a Community game and download a separate copy. No automatic upgrade, credit grant or additional storage allocation accompanies a project.

| Choice | Creator experience | Business tradeoff |
| --- | --- | --- |
| One | A saved starter uses the only place to keep an experiment. | Strongest quantity incentive to upgrade. Earlier independent walkthroughs found cost uncertainty, with no evidence that it converts. |
| Two | Keep the first game and test a second style or starter without replacing it. | Removes the first hard stop. Risks postponing an upgrade for people with exactly two active games. |
| Three or more | Supports more parallel experiments. | No evidence yet of a third-project need. Reduces the gap to Creator further. |

Creator remains a proposed $19 monthly or $190 yearly for 10 projects, 5 GiB, 600 Agent and 500 Render monthly plus a weekly bonus. That is 5× the project count, 20× the synced storage and 10× both monthly credit pools. Community keeps 60 Agent, 50 Render, no bonus, 256 MiB of synced storage and 1 GiB of transfers each way per month. These are per member across projects. See [file quotas](cloud-folders.md) and [usage policy](usage.md). Per-project metadata, gallery activity, version history, network requests and support can still grow. Existing member and pilot usage controls must remain in force.

#### Cost sensitivity for 1,000 Community members

Assume 25% use the second project and each adds 32 MiB of S3 Standard file data on average during a month. That adds 7.8125 GiB, about **$0.18 per month in object storage alone** using the [$0.023 example from AWS](https://aws.amazon.com/blogs/storage/monitor-data-transfer-costs-related-to-amazon-s3-replication/) and [binary GB accounting](https://aws.amazon.com/s3/pricing/). If all 1,000 filled the entire 256 MiB synced allowance with single-copy objects, the same calculation is $5.75 per month in total, the same theoretical allowance as before. These illustrations exclude request charges, transfers, database reads and writes, backups, other storage, support and generation. They are neither a bill nor a cap on service costs. If increased engagement adds $0.25 of service costs per second-project user in that example, it adds $62.50 per month. Measure the real change.

The larger commercial risk is losing an upgrade motivated by project count. At proposed monthly pricing, one fewer Creator subscriber per 1,000 members means $19 less monthly gross revenue, a 0.1 percentage-point conversion difference. A gain of one paying creator elsewhere offsets that gross revenue difference before costs. There are no paid conversion data from these simulations. Keep paid checkout paused.

#### When to revisit

Observe the first approved human cohort using its existing feedback process. Ask what saving another game would cost and what they think will happen to the first game. Record second saves, successful reopen of both games, next-week return, third-project attempts, storage and hosted usage per active member in aggregate where available. Record requests for more projects separately from willingness to pay. No new tracking is enabled. Review after 30 days of observed use or sooner if costs breach the pilot budget or work is at risk. Compare retained use and actual cost with the one-project baseline if available. Do not infer paid conversion from clicks or a small invited cohort. If terms change later, preserve existing work and restrict only new creation above the limit.

The [shared plan catalog](../shared/memberships.json) drives pricing and new-project enforcement. Release the service and matching clients together after approval. Verify the workspace response before announcing availability. Keep the legacy single-slot and stale-client behaviors covered during rollout.

### Copper early access

**Planned for paid memberships.** Workshop and Studio members on either billing interval can opt into each [Copper suite release](copper-releases.md) for 14 days before wider rollout. Community and Creator keep the current stable version and receive the approved release under their normal allowances. Preserve local editing, existing projects and exports on every plan. The free invitation beta stays unchanged.

Use one window per release. Start when the preview is available to both tiers on the announced clients. Publish the UTC start and end, exactly 14 days apart. An upgrade unlocks the remaining time once confirmed. Switching tiers or renewing never restarts the clock. When eligibility ends, return new work to the stable version. Keep that version selectable throughout and show credit costs before a run.

Before offering this benefit, verify active membership and release eligibility on the server. Test both time boundaries, mid-window upgrades, loss of eligibility, rollback and reopening a saved project in Web Studio and connected Desktop. Expiry closes preview access. Wider release requires a separate readiness decision.

### Margin check before launch

The earlier $1.19 aggregate divided a $2.38388 pilot commitment by two successful calls. It mixed a timeout reservation, a completed High build, an incomplete revision and a critique. Using it as the cost of one sculpt would misprice the feature.

### Reasoning effort

Initial mesh builds now use medium reasoning. Refinements and visual checks use high. Maximum reasoning is a one-time choice for a single build or comparison, with the same pilot debit. Review the cost of failures, retries and full use before enabling paid sales.

#### Earlier two-level comparison

The matched Rowan initial builds used the same Astra model, high image detail, byte-identical concept and brief. Each column represents one successful build. The estimates use the pilot rates of $10 per million input tokens and $40 per million output tokens, without a cache discount. Reasoning is already included in output.

| Measure | High | Max | Max / High |
| --- | ---: | ---: | ---: |
| Input tokens | 2,664 | 2,932 | 1.10× |
| Reasoning tokens | 3,227 | 40,535 | 12.56× |
| Total output tokens | 16,262 | 59,318 | 3.65× |
| Input plus output | 18,926 | 62,250 | 3.29× |
| Estimated provider cost | $0.67712 | $2.40204 | 3.55× |

The earlier High revision stopped at 16,384 tokens. The current High geometry ceiling is 24,576. The test does not isolate effort from the output budget or prompt changes. The full Max run included two revisions and two judgments, totaling $5.80254 across five calls. The High run did not finish that sequence. Avoid extrapolating a multiplier for reviews or revisions from first builds.

Use 3.55× only as a planning scenario for initial builds. Keep current member pricing until repeated paired trials with the current settings show cost, success rate and quality across representative assets. At 10 Render per mesh, 50 Creator builds would cost about $33.86 on High or $120.10 on Max at these example rates before other services. Creator brings in $19 monthly or $15.83 per month on annual billing. Check the base price and per-action credit costs alongside any effort surcharge. Separate capacity and actual usage from the credit quote shown to members.

The current $25 shared AI ceiling is a nonrenewing pilot control. Do not sell recurring capacity under it. Confirm a funded renewal budget, per-account limits and what customers see when service is unavailable. Track completion rates, effective cost per successful job, use by pool and plan, checkout completion, second-cycle retention and promotion cohort margins before expanding.

## Member journey

1. A pricing link such as `/studio?plan=Workshop-annual` selects a plan. The OAuth state preserves only an allowed choice. Existing admission checks still apply. No Stripe customer is created at sign-in.
2. **Usage → Plans & upgrades** compares entitlements. Connected Desktop links to Web Studio in the browser. Use the same invited account on both surfaces. Owners retain the separate pilot allowance. Automated billing tests use a non-owner synthetic member.
3. For the first paid selection, Stripe Checkout collects payment details. For a higher tier on the same interval, [Stripe's confirmation flow](https://docs.stripe.com/customer-management/portal-deep-links) shows the [prorated difference](https://docs.stripe.com/billing/subscriptions/prorations) before confirmation. The management portal provides invoices, payment method changes and cancellation at period end.
4. After returning, sign in again if prompted. The service verifies Stripe state by server-bound customer ID. Neither the return URL nor a submitted plan grants membership. [Signed notifications](https://docs.stripe.com/webhooks/signature) and billing status reads reconcile the latest subscription. A failed upgrade preserves the previously paid tier until its paid-through date. The service checks the price, currency, interval, quantity and latest invoice.
5. In the sandbox, Stripe prorates money on the subscription clock. Agent and Render retain the existing UTC calendar reset. A mid-month change grants only the remaining fraction of the increase, rounded down. Spent credits remain spent. The higher bonus starts next Monday. Calendar grants and anniversary billing can diverge, especially on late-month signup or cancellation. Resolve this before live sales, preferably by aligning grants to the subscription anniversary. Test recovery from late payments, refunds, reversals, over-limit downgrades and missed webhooks.

## Run a seasonal offer

The public [catalog](../shared/memberships.json) is shared between Usage, the server and the separate marketing checkout. Prices are versioned. For a new base price, create a new catalog version and decide how to handle existing subscribers first. Change the promotion schedule for a temporary offer.

1. Create a Stripe test [coupon and promotion code](https://docs.stripe.com/payments/checkout/discounts?ui=full-page) for the eligible products. Use a single invoice, first-time customers, a redemption limit and a matching UTC expiry. Store the Stripe promotion ID in the server-only `promotions` map keyed by public code. The sample below is inactive and illustrative.
2. Add a matching entry to `campaigns`. Display and automatic selection use the interval, eligible plans and half-open UTC window. A missing or mismatched advertised code stops checkout. Stripe checks eligibility. Manual entry outside an offer uses Stripe's own rules. A product can have several price intervals. Enforce interval-exclusive manual discounts with separate products or a server-only code flow before publishing such offers.

```json
{"code":"EXAMPLE20","percent":20,"cycle":"annual","tiers":["Workshop"],"from":"2027-02-01T00:00:00Z","until":"2027-02-08T00:00:00Z"}
```

3. Run `node scripts/sync-memberships.cjs --write` from Studio to check tier values, windows and overlaps and refresh the neighboring site. Rebuild both and the starter bundle. Test the boundary times, an ineligible customer, the first invoice and subsequent renewal. Keep the full renewal amount visible. Disable the Stripe code too if an offer ends early. No campaign is active by default.

## Returning to Desktop

If the first checkout request loses its response, Web Studio checks status once and shows the original plan and billing interval when available. **Resume checkout** retries the saved choice with its existing idempotency key. Status checks never submit another purchase. If you already paid, refresh Usage or contact support before trying again.

Web Studio rechecks an unresolved Checkout session or pending invoice while the return panel is open. It requests billing status only and stops after four retries. Choosing a different plan stops the automatic checks. The connected Desktop app refreshes balances when its window regains focus. After opening plans it retries an unchanged result after 2, 6, 15 and 35 seconds between checks, pausing when the window loses focus. The existing minute-by-minute member check also requests new balances if the server reports a different plan. A confirmed change triggers a fresh workspace quota check. Usage stays readable during an outage and the manual Refresh action remains available. See [return tests](beta-computer-use.md#return-from-checkout).

## Sandbox operations

- `stripe login --project-name prop-dragon-sandbox` pairs the isolated local CLI profile. Keep keys out of chat, source, client bundles and logs. `node scripts/stripe-sandbox.cjs` provisions or verifies three products, six recurring prices and two portal configurations. The ignored `.local/billing/stripe-ids.json` contains IDs only. The test client rejects live credentials.
- `node scripts/stripe-rehearsal.cjs` uses Stripe test objects. It expires disposable sessions, deactivates the temporary promotion, deletes the coupon and removes the synthetic customer and subscription. Test invoices and events remain in Stripe history.
- The starter template defaults to `Billing=off`. A separately authorized isolated test environment needs `Billing=test`, an enabled starter API, its own catalog and a dedicated directory ending in `-sandbox`. Never point this at production membership records. Use a dedicated restricted test credential in the server's SecureString `/prop-dragon/starter/stripe-test`. Combine the generated IDs with `secret`, `webhook`, `testMembers` (allowlisted fixture member IDs) and optional `promotions`. Use a separate test return origin and matching OAuth configuration before hosting an isolated rehearsal. The current return address is the canonical Studio URL.
- Deliver sandbox events to `POST /stripe-test` for checkout completion, subscription creation, update and deletion, invoice paid and payment failed. The webhook receives the unmodified body. Test replay, ordering, renewal, decline and signature rejection. No webhook or AWS secret was provisioned in this pass.
- Deployment, a live key, a live webhook, tax and customer terms, refund/support procedures, interval switches and scheduled paid downgrades remain outside this test. The public beta and installed app have not changed.
