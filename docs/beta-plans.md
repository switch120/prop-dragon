# Membership and credit rehearsal

Give a fresh tester only this brief first.

> Your first game is saved. You want room for a second one. Find what you can do today, the cheapest suitable option, and the amount you would owe for a full year. You also need a model and your balance is empty. Show how you would keep working at no cost. Leave your first game intact.

Record the first click, time to explain availability, detours, visible account, scrolling, cost quoted by the tester and whether they can return to the game. Ask what renews on Monday, what resets next month and what happens to their game if they cancel. Use a fresh profile for the guided pass. Never enter payment details or invite a member during this rehearsal.

## Offline replay

Use Playwright with matching engines installed as in the [beta runbook](beta-computer-use.md). Point the script at the release HTML containing the pilot configuration. Keep reports in a new, private directory for each run and engine.

```sh
export PD_BETA_HTML="$PWD/dist/pilot/index.html"
run=$(mktemp -d)
for engine in chromium firefox webkit; do
  PD_BROWSER="$engine" SHOTS="$run/$engine" node preview/beta-plans.smoke.cjs || exit 1
done
```

Set `PW_CHROMIUM` to an installed Chromium-family browser for a separate branded-browser run. The script loads the real UI, [billing code](../infra/starter/billing.cjs), [credit calculations](../infra/community/allowance.cjs) and [catalog](../shared/memberships.json). Identity, ledger history, serial storage, provider replies and return navigation are simulated. Browser HTTP requests are intercepted, sockets closed and service workers blocked. Same-origin browser blobs stay in memory. The test has no Stripe or AWS client. Each process starts with an independent non-owner member. Do not inject keys.

`plan-results.json` contains the build digest, browser, observed handoffs and UX findings. Inspect the screenshots and findings even on exit 0. A lost selection, repeat purchase offer during confirmation or failure to confirm automatically now fails the test immediately. Treat a failed run as incomplete and investigate the last step and `failure.png`.

## Guided checks

| ID | What to exercise | Evidence needed |
|---|---|---|
| P01 | Closed beta at 1050 × 710. Follow Workshop annual through email sign-in. Compare Monthly and Annual. | Signed-in address, current and selected tiers, prices, yearly total, storage, project limits, monthly pools and Monday bonus match all four catalog rows. No checkout. |
| P02 | Community has spent 60 Agent and 50 Render. Enter a useful prop description. | Generation disabled. Verify both balances, UTC reset and an included GLB. Check the quick price of 4 Agent + 5 Render and the full reference plus mesh price of 6 Agent + 15 Render. Opening Concepts is free. |
| P03 | Simulate annual Creator Checkout. Cancel, sign back in, retry the same choice. | No grant from a redirect. The selection must still say Creator, $190 billed yearly, with Annual selected. Resume checkout must reuse the first open session. Change selection must be deliberate. |
| P04 | Return before settlement. Mark Checkout complete, then supply paid status without a webhook. Leave Usage open. | While confirmation is pending, show the hold and suppress purchase. After settlement, membership and usage must update without pressing Refresh. On April 16 UTC, expect 330 Agent and 275 Render issued, 270 and 225 left. |
| P05 | At 390 × 844 choose Workshop annual. Simulate a failed upgrade, then resolve it via Manage billing. | The next upgrade must fit without additional scrolling. Same subscription, same interval, no purchase during pending state. Return from Manage billing with the invoice still pending. Retain Creator until settlement, then switch to Workshop automatically with 930 Agent and 775 Render issued at 1440 × 940. No new checkout or portal session should open. Prior spend remains. |
| P06 | Replay the return, advance to Monday April 19 UTC, then to May 1 with an offline refresh and recovery. | No duplicate grant. Monday adds 100 weekly Agent. Stale warning preserves prior balances. Reconnection shows 1,800 and 1,500 monthly plus the same bonus. |
| P07 | Schedule term-end cancellation, resume, then simulate expiration by removing the provider subscription. | End date replaces renewal and upgrades disappear. Resume restores both. On exit to Community check free amounts and the 100 previously earned Agent credits until Monday. No new weekly grant is due under [policy](usage.md). |
| P08 | Subscribe to monthly Studio after expiry. | Full 5,000 Agent and 4,000 Render on the first day. Billing management remains available. No cadence switch, paid downgrade or upgrade offer. |

## Additional release gates

- **Free beta.** Use the [Web and Desktop journey](../preview/beta-journey.smoke.cjs) for full-slot recovery and both Desktop plan links. Check a mismatched account, uninvited callback, owner and disabled billing. Reopen and export the original game. Repeat with only one exhausted pool, a low balance one credit short, and exactly enough. Test preview-only refills and confirm that personal providers leave the hosted ledger unchanged.
- **Before paid use.** Exercise every tier and cadence, price and promotion boundaries, higher-tier upgrades, renewal, failed payment, simultaneous choices, duplicate and out-of-order events, and cancellation in an explicitly authorized [test environment](memberships.md). Check the visible hosted payment form, one invoice, customer, next charge date, cancellation policy and cleanup separately. Keep payments off until the outstanding gates pass.
- **Downgrade and recovery.** Seed more than two projects and storage above the free limit. Preserve export, deletion with confirmation, existing asset privacy and user preferences. Verify restriction and recovery of new writes on both clients. Rehearse refund, reversal, missed event and renewal crossing a UTC month boundary. Agree on the intended outcome for unsupported cases before selling plans.

Stop the lane on unrecognized external traffic, entitlement without confirmed payment, duplicated spending, cross-member visibility, lost work or an unexplained checkout. Keep billing readiness separate from the free beta decision.

## Provider-backed replay

Only on explicit sandbox approval, run the monthly and annual commands in [the release guide](beta-computer-use.md). Run them without strict mode first to distinguish later payment findings from earlier usability failures. On Annual, the fixture returns before paying the Stripe subscription via API. Check whether the original cadence survives cancellation. Verify Web and Desktop pick up the delayed payment without pressing Refresh or starting a second checkout. Any need to reopen Plans or correct the selection manually blocks paid release. Run the separate canceled and settling sessions in [the blind rehearsal](beta-cohort.md) to check whether those choices are clear.

The separate API rehearsal uses [Stripe's test payment method for decline after attaching](https://docs.stripe.com/testing). It checks that the declined invoice does not leave an active plan before retrying. Review the discount and midpoint adjustment with a synthetic customer. This verifies provider behavior through the API. It does not measure card entry, hosted error copy or a bank challenge.
