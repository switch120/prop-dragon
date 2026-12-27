# What creators need to know before spending credits

For the first 5–10 testers, prioritize understanding costs and keeping a game safe. A creator should be able to predict the cost of one prop, explain a balance change and recover their work if the service goes offline. Keep billing in Sandbox.

This comparison uses the services’ published guidance. It does not establish how their desktop apps respond to a window switch or how often their customers upgrade.

## Release priorities

| Priority | Minimum before the free invite beta | Further work |
| --- | --- | --- |
| 1 · Clear prices | Show who pays and the maximum cost before a creator sends a request. Explain an insufficient balance, a failed step and an uncertain result. | Before charging, quote the grant available immediately and the amount at the next reset, including mid-month upgrades. |
| 2 · Explain spending | In Usage, reconcile daily hosted spending with monthly Agent, weekly bonus and Render totals on both clients. Keep personal estimates separate. | Before charging, record each step once with a timestamp, outcome, pool deltas, balance after settlement and support reference. Record a reversal separately from a failed step that never charged. Add search and export once there is enough history to warrant them. |
| 3 · Budget a workflow | Include a small prop estimate that accounts for assets already made and optional rounds. | Defer multi-asset forecasting and recommendations until creators regularly budget across a whole game. |

The local candidate covers a first pass at all three. The stored daily counters cannot establish past per-job balances, times or refunds. Preserve those counters as daily totals when introducing receipts. Ship the updated Web and Desktop usage services together with their respective clients. Clients show an unavailable message if the service lacks daily activity.

For the first test, ask someone to estimate the credits for making a prop from approved artwork with two rounds, then find which credits were used yesterday. Record whether they can distinguish bonus, monthly and personal usage without coaching. Do not require actual generation.

## For the invite beta

| Creator question | What the other services do | What to test in Prop Dragon |
| --- | --- | --- |
| Can I afford another try? | [Higgsfield](https://higgsfield.ai/creator-hub/help-center/credits/how-credits-work) shows the price before generation. [Kling](https://kling.ai/blog/kling-video-3-0-credit-cost-guide) helps users budget for settings and repeat attempts. | Extend current per-action prices to a whole task. Before approval, show the estimated Agent and Render cost, what will remain and who pays. Label personal-provider work separately. |
| Where did my credits go? | [Meshy](https://help.meshy.ai/en/articles/15643245-when-were-my-meshy-credits-used-or-refunded) shows each debit, refund and resulting balance. [Higgsfield](https://higgsfield.ai/creator-hub/help-center/troubleshooting/generation-is-stuck-or-failed) distinguishes queued, running and refunded work. | Give Web and Desktop the same recent activity list alongside the totals. Show time, type of work, status, each credit pool and a support reference. Leave out private prompts and filenames. |
| Did my plan change? | [Meshy](https://help.meshy.ai/en/articles/14503659-i-paid-but-my-account-still-shows-free-what-do-i-do) helps members check delayed payments and account mismatches. | [Return checks](beta-computer-use.md#return-from-checkout) cover Desktop focus and automatic Web confirmation with the page left open. Show the signed-in address and a support action if confirmation takes too long. Avoid inviting a second purchase. |

**Try one concrete estimate.** At the [pilot rates](usage.md#prop-dragon-ai-rates), building a model from an approved concept uses 4 Agent and 10 Render. Comparing two separate views in two calls adds 4 Agent. Starting at 60 Agent and 50 Render, the three successful steps leave 52 and 40. If the last comparison fails before completion, expect 54 and 40. Reopen on the other client and verify the same figures. Retrying only the failed comparison should leave 52 and 40.

## Before accepting money

1. **Show what changes today.** [Higgsfield](https://higgsfield.ai/creator-hub/help-center/plans/how-do-i-upgrade-or-downgrade-my-plan) explains prorated charges and [Meshy](https://help.meshy.ai/en/articles/16245865-how-downgrading-your-plan-works) schedules downgrades. Keep the exact Stripe total at confirmation. Add today’s incremental credit grant, next full allowance, bonus date, renewal amount and effective date alongside plan selection. Test month-end and annual purchases. Resolve the mismatch between calendar resets and billing dates, and replace the [nonrenewing pilot budget](memberships.md#margin-check-before-launch) before offering recurring capacity.
2. **Protect finished work.** [Meshy](https://help.meshy.ai/en/articles/9991951-how-to-cancel-your-meshy-subscription) preserves downloads of models made while subscribed. [Higgsfield](https://higgsfield.ai/creator-hub/help-center/getting-started/whats-in-my-higgsfield-account) gives users 30 days to restore deleted assets. Publish the recovery policy next to cancellation and deletion. In disposable fixtures, expire a membership with three games over the free limit. Verify all three can be found and exported on both clients, compare file hashes, then check that a new cloud save explains the limit. Test deletion and restore separately.

Keep automatic refills and promotional offers behind these checks. The strongest reason to use Prop Dragon is that a creator can keep working locally and take their game with them.

## MCP after the first beta

Prop Dragon already acts as a [client for Meshy](../infra/starter/meshy.cjs). Providing tools for another assistant would put Prop Dragon in the [MCP server role](https://modelcontextprotocol.io/docs/learn/architecture). Keep the existing Meshy integration scoped to that provider.

If a tester regularly switches between an assistant and Studio to price a build, prototype one tool, `estimate_prop`. Give it a starting point and round count. Return the maximum Agent and Render cost, assumptions and quote version. Use the same [cost calculation](../ui/credit-estimate.ts) and tariff tests as Studio. This needs no sign-in, game files or generation. Compare the time and estimate accuracy with the Usage panel before building a connector.

Reading private balances would require separate account authorization for a [protected remote server](https://modelcontextprotocol.io/specification/latest/basic/authorization). Keep generation, downloads, edits and plan changes outside the prototype. Before enabling a paid action, require a fresh quote, [human confirmation](https://modelcontextprotocol.io/specification/latest/server/tools), a request ID safe to retry, a receipt and a way to check an uncertain outcome. Never pass the Meshy token or Desktop session to an assistant.
