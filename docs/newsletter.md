# Prop Dragon Weekly

A reader should leave each issue with one useful thing they can try in Godot, even if they are still waiting for an invitation.

## Launch sequence

**26 December 2026.** The live signup and unsubscribe check passed. The scheduled worker added the confirmed internal address to [Prop Dragon Weekly](https://mailtrap.io/marketing/contacts/lists) in 45 seconds. [One isolated test campaign](https://mailtrap.io/marketing/campaigns/53663) recorded one recipient, one delivery and one unsubscribe. The signed webhook blocked delivery in DynamoDB within two seconds. The next scheduled run removed the weekly membership. The original sign-up link could not be replayed.

**Return check, 26 December 2026.** A fresh sign-up from the same inbox delivered the branded rejoin message with both HTML and plain text. The opt-out remained in both systems until the reader confirmed. Confirmation worked once and replay returned 410. After an isolated, operator-run contact reactivation, the scheduled worker restored Weekly membership. A separate list query and the DynamoDB record agreed. The worker now performs the guarded restoration step automatically. The automated branch was exercised with synthetic contacts, including an ambiguous timeout, a complaint during restoration and an intervening withdrawal. Keep the internal test inbox subscribed. Review all pending returns before a send.

The first public issue still needs a review of the sender, content, audience and quota, followed by explicit approval.

| Stage | Goal | Ready when |
| --- | --- | --- |
| 1. Collect signups | [Public newsletter](https://propdragon.app/#updates) and [optional beta checkbox](https://www.aethercode.com/contact/?request=prop-dragon) | A verified inbox receives a single-use confirmation. The two forms work independently, an unchecked request sends no newsletter data and a signup never grants access. |
| 2. Connect delivery | Mailtrap Email Marketing Free | The worker targets the dedicated list, the webhook accepts signed Campaigns events and a controlled opt-in, opt-out and suppression round trip passes without affecting support or login mail. |
| 3. First edition | Send a reviewed issue to confirmed, eligible subscribers only | Check unsubscribe controls, the real sender and physical mailing address, tracking settings, mobile and plain text, delivery failures and remaining monthly quota. Require explicit approval before the first campaign. |
| 4. Weekly cadence | Keep the letter useful | Preview and approve each issue. Track confirmed subscribers, bounces, complaints, withdrawals, backlog and replies. Skip a week without useful material. |
| 5. Reassess | 250 active subscribers, 1,250 projected sends, or a need for scheduling | Recheck pricing and the account’s actual scheduling features. Decide on the next plan before exceeding any limit. |

The newsletter is independent of the private beta. No automatic invitations. Keep login codes and recovery on SES. A future owner-approved invitation action can use separate transactional delivery with an idempotency check, while preserving manual review and reservation controls.

The Web Studio and Desktop copy distinguishes the product email preference from weekly confirmation. Ship it with the next respective release. Add an authenticated view of actual Weekly status, including pending and suppressed states. Never infer weekly consent from an old member preference. Add a backlog alarm and a reconciliation check before scaling beyond the pilot.

Review both Mailtrap token expirations by 26 November 2027. Renew the worker and the read-only Codex connection separately before 26 December 2027. Check expiry dates again after each rotation.

## Reusable issue outline

**Prop Dragon Weekly · [the thing someone will make]**

- **Make this** — Show a small finished result with an accessible image, one sentence on why it matters and a link to a public guide or sample.
- **Try it in Godot** — Give a short reproducible tip, including the tested version. Explain the expected result.
- **What shipped** — Link to one or two verified changes. Distinguish beta-only tools and optional paid providers.
- **From the community** — Feature a creation only with permission, credit and a checked license. Leave this section out if there is no approved feature.
- **Next week** — Offer a short preview without promising a date. Invite a reply and include the provider’s unsubscribe footer.

Follow the [Prop Dragon communication guide](communication.md). Start with the [editable HTML issue](../infra/newsletter/weekly.html). Replace every square-bracketed field and the guide link, remove unused sections and add the provider’s live footer. Keep the draft and artwork outside the provider. Verify any user submission and screenshot for private content. Use the [operations checklist](../infra/newsletter/README.md) before scheduling or sending.

## Copper release issues

Use the [Copper suite version](copper-releases.md) and the same release page throughout the cycle. Fold the following into regular, approved issues for confirmed subscribers. A release never triggers an automatic send.

- **At preview** — Lead with a before-and-after example. State that [Workshop and Studio](memberships.md#copper-early-access) have 14 days of opt-in early access, with the actual start and end dates. Give readers on the current version a Godot tip they can try today.
- **At general release** — Confirm availability first. Under **What changed inside Copper**, name each specialist or tool that materially changed, the problem it solved and what still needs a human check. Link to the editable sample and full notes. If release is delayed, explain what remains available.
- **In a follow-up** — With permission, show how a [Founding Creator](founding-creators.md#copper-release-challenges) used the same feature on a different project. Credit their work and disclose any complimentary access. A hard-won fix makes a good lesson, too.

An illustrative subject is **Prop Dragon Weekly · Copper 1.1 · Give that chest a working lid**. Use a single issue for the suite and keep experimental work clearly separate from **What shipped**.

## Capacity and migration

On 26 December 2026 [Mailtrap Free](https://docs.mailtrap.io/account-and-organization/billing/plans) lists 500 stored contacts and 1,500 marketing sends per month. Five issues at 250 readers consume 1,250 sends. At 300 readers those issues alone exhaust the allowance. Include other account lists, tests and automations in that budget. Signups use SES for confirmation.

Compare [Mailtrap Essential](https://mailtrap.io/pricing/), [Sender Free](https://www.sender.net/help/account-settings-and-billing/free-plan-limits-explained/) with provider branding, and [SES](https://aws.amazon.com/ses/pricing/) with our own editorial tooling. Price the time for campaign operations and reputation monitoring as well as the email volume. Keep campaigns independent of authentication.

For a move, pause campaigns, keep recording choices and suppressions, and reconcile outstanding events. Export a protected DynamoDB snapshot, segregate suppressions from eligible addresses, and reconcile counts and a sample of timestamps. Seed suppressions first. Use the new provider in test mode with an approved test inbox. Cut over only one sender, replay changes since the snapshot and repeat the preflight. Retain the old suppression webhook during the transition. Roll back by pausing the new sender and replaying the latest withdrawals before resuming the previous sender.
