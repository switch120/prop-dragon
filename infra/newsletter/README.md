# Prop Dragon Weekly operations

[Roadmap and issue outline](../../docs/newsletter.md) · [Editable issue](weekly.html) · [Public signup](https://propdragon.app/#updates) · [Access request](https://www.aethercode.com/contact/?request=prop-dragon)

The `prop-dragon-newsletter` CloudFormation stack is in `us-east-1`. DynamoDB owns the current choice and consent history. SES sends single-use confirmation links. Mailtrap Marketing mirrors one list for reviewed campaigns. This stack has no campaign sending endpoint. Never repurpose a transactional token, import the membership directory or turn on an automatic welcome email.

## Consent and data

- `POST /subscribe` expects JSON with `email`, `weekly: true` and an empty `website` honeypot. The API accepts the two Prop Dragon origins (`https://propdragon.aethercode.com` and `https://propdragon.app`) and `https://www.aethercode.com`. The access form makes this separate request only after the access submission succeeds and the visitor checks the optional box. Newsletter failures leave the access request intact.
- The public limit is 8 attempts per source IP per hour, 2 requests per address per hour and 100 confirmation attempts per UTC day. Rate counters use a daily salt and expire after 48 hours. The browser receives a generic result for existing or suppressed addresses. Never log request bodies, tokens, contact endpoints or member data.
- The email link uses a fragment. Opening the page removes it from the address bar. Only pressing **Confirm subscription** posts the token to `/confirm`. The hashed challenge expires after 24 hours. A transaction checks its expiry and the previous choice, consumes the challenge and writes both the current subscriber and a versioned history entry. TTL deletion is asynchronous.
- The current row has a normalized address, source, disclosure version, millisecond timestamp and state. A sparse `Due` index tracks outstanding Mailtrap changes. History uses a hashed address key. Keep these records private. The table is retained on replacement or deletion and has seven days of point-in-time recovery. Check consent history, pending confirmations, provider records and backups when handling a verified data request. Avoid restoring a previous subscription over a more recent withdrawal.
- Every five minutes a worker checks new explicit member preferences, even with Mailtrap paused. A new opt-in requests weekly confirmation once. Existing accounts and past choices alone never join. A newer withdrawal or suspension stops delivery. A provider suppression also clears an existing positive member preference. Public signup never creates a member or checks a broader preference. Role, plan and invitations are independent.
- An `active` row has confirmed. An `off` row requires a new request and confirmation. A `blocked` row is suppressed. A `renewing` row has freshly confirmed but is still ineligible for a campaign. No form submission alone changes these states. If a challenge fails to arrive, a fresh request can be made on the public site. Check SES bounces and sending limits when troubleshooting.

## Returning readers

A voluntary Mailtrap unsubscribe or withdrawal from the Weekly topic allows another request through either public form or a new member opt-in. The browser still receives the generic response. We send a [branded confirmation](../email/messages.cjs) through SES. No response leaves the prior choice intact. A fresh confirmation records the new request source and previous withdrawal in DynamoDB. Replays and stale links fail. The signed event ID is deduplicated for 30 days. A later withdrawal invalidates outstanding links. A complaint, permanent bounce or unclassified provider block disallows self-service return.

The worker reads the contact before restoring delivery. For a signed voluntary domain unsubscribe it can use Mailtrap's contact-wide `unsubscribed: false` once per fresh confirmation. This exception lasts 24 hours and applies only to a contact with no other list, just the subscribed Weekly topic (9617 on domain 1325086), and no later contact update. A conditional claim verifies the same DynamoDB version. Even a timeout consumes that attempt. A separate provider read must show a subscribed contact and topic before adding list 508484. The worker then checks membership before activating the row. Allow two scheduled runs. List-only operations never replace another list or change the subscription flag.

Investigate persistent `renewing` counts before a send. Review the latest consent, provider status, full suppression reason, stream, domain, topic and list memberships privately. The Campaigns role cannot read the full suppression ledger. A different topic, shared membership, later provider change or uncertain response can require a review. Never bulk-clear suppressions or override a complaint or bounce. Once a verified reader has restored permission at the provider the worker can finish the pending membership. Revisit the exception before adding another marketing product or domain.

## Verification and release

Use the Node version and dependencies in the root project and a disposable DynamoDB Local instance as in [CI](../../.github/workflows/verify.yml). Set `PD_DYNAMO_PORT` if its loopback port differs from 48181. The tests use local credentials, a synthetic inbox and a simulated Contacts API. Rendered HTML and plain text share the same fragment link. See the [communication guide](../../docs/communication.md).

```sh
node infra/newsletter/template.cjs > /tmp/prop-dragon-newsletter.json
PD_LOCAL_DYNAMO=1 NODE_PATH="$PWD/.local/beta-deps/node_modules" node --test infra/newsletter/*.test.cjs
PD_LOCAL_DYNAMO=1 uv run --no-project --with 'boto3[crt]==1.45.8' python -B -m unittest discover -s infra/newsletter
```

Use a reviewed CloudFormation change set with `CAPABILITY_IAM`. Confirm the personal AWS account and region before changes. For first creation use the members stack's `TableName` output for `Members`, a verified SES identity for `Sender` and the launch epoch in milliseconds for `Start`. Preserve those values on updates. Both switches start at `no`. Check the API output against the public site and contact client. Reject unintended resource replacements.

With intake closed, an authorized operator can invoke the Signup Lambda directly once per stack with `deliveryCheck` set to the approved internal test address. Verify actual inbox placement, authentication and confirmation. This consumes the test token without a subscription. Never repeat the live proof in routine tests. Set `Open=yes` to accept requests and run the worker. Validate preflight and error responses for both origins and run browser tests with submissions intercepted. Keep `Sync=no` until activation.

## Mailtrap activation

1. In the existing Aethercode account, verify marketing sender information and plan capacity. Use the existing **Prop Dragon Weekly** [list](https://mailtrap.io/marketing/contacts/lists) (508484). Check that adding a contact cannot trigger another campaign or automation. The current worker uses a dedicated Campaigns Admin token. This role can manage campaigns across the account. Mailtrap offered no list-only role at setup. Keep support and sign-in settings untouched.
2. Create a signed [Campaigns webhook](https://docs.mailtrap.io/general/webhooks) for the sending domain at `https://pj2zypl06l.execute-api.us-east-1.amazonaws.com/mailtrap` (stack API output plus `/mailtrap`). Select JSON with an events array. Include unsubscribe, subscription preferences update, spam and permanent bounce. Exclude opens and clicks. The handler verifies the raw payload and honors global withdrawals and the Weekly topic. Other topic changes do not grant Weekly consent.
3. Run the command below in a private terminal, replacing `LIST_ID` with the numeric list ID. Omit `--apply` for validation only. The hidden prompts collect the token and webhook signing secret. The helper checks the list name and writes two Standard SecureStrings under `/prop-dragon/newsletter/`. Use `--rotate` only for intentional replacement. If a write fails, keep sync off and check both versions before retrying. Keep secrets out of source, shell arguments, website config and chat.

```sh
uv run --no-project --with 'boto3[crt]==1.45.8' python -B infra/newsletter/configure.py LIST_ID --apply
```

4. Review current totals and the dedicated list. With campaigns paused, set `Sync=yes` using a reviewed change set. This enables both the webhook and the queued [Contacts updates](https://docs.mailtrap.io/developers/email-marketing/contacts/contacts/update-contact). The webhook returns 503 while sync is off. Verify a signed test payload and rejection of an unsigned payload. Use a separately authorized test contact to check addition, removal and suppression before the first issue.
5. Verify the worker has caught up. It processes up to eight rows per invocation and retries failed updates with backoff up to an hour. Only the guarded return described above can restore a voluntary unsubscribe. Other memberships are preserved. Inspect Lambda errors and Mailtrap webhook retries. Resolve failures and compare actual list membership with the eligible addresses before each campaign.

## Testing a real withdrawal

For an authorized test, use the **Prop Dragon Weekly** subscription topic on aethercode.com. Select only **Prop Dragon Weekly · Internal delivery checks** (508500) for the test campaign. Check the exact recipient and the one-person estimate before sending. Keep this list empty between tests. The scheduled worker manages only the public list (508484). Use the Mailtrap dashboard for the send. The worker credential has no sending-domain permissions.

Check the recipient record and suppression immediately after using the delivered one-click link. The dashboard totals can lag. A domain-wide promotional opt-out covers bulk and marketing delivery and leaves transactional mail separate. Wait for the scheduled worker, then re-read the contact to verify removal from 508484 before removing its separate test membership. Preserve both records. For an explicitly authorized return test, request a fresh signup only after checking the suppression and waiting for list removal. Verify the subscribed contact, Weekly membership, active DynamoDB row and empty queue separately.

Mailtrap distinguishes [one-click unsubscribe from individual topic settings](https://docs.mailtrap.io/general/suppressions-list/subscription-topics-unsubscribe-groups). In the live check, the domain suppression and contact status showed an unsubscribe while the underlying topic still read `subscribed`. Never treat a topic value alone as consent. For this path, verify the promotional suppression, contact status `unsubscribed`, no weekly membership, DynamoDB status `blocked` with source `mailtrap-unsubscribe`, and an empty sync queue.

## Read-only MCP and rotation

The local Prop Dragon Codex configuration uses [Mailtrap's official MCP server](https://github.com/mailtrap/mailtrap-mcp), version 0.14.1. Its launcher reads the separate Campaigns Viewer SecureString `/prop-dragon/newsletter/mcp-viewer` using the personal AWS profile, then starts the pinned server with its token and numeric account ID. Neither the worker nor the events handler can read this parameter. Keep the local launcher and machine-specific Codex configuration outside Git.

Run `codex mcp get mailtrap` from this project. Codex allows only `get-contact-list`, `list-contact-lists`, `list-email-campaigns`, `get-email-campaign-stats` and `get-marketing-stats`. Check the list ID and name after upgrades. The dashboard and MCP show marketing information across the account. Use the DynamoDB report for Prop Dragon subscriber totals. A new Codex session may be needed to discover changed tools.

Both 365-day tokens issued on 26 December 2026 expire on 26 December 2027. Check [API Tokens](https://mailtrap.io/settings/api-tokens) a month beforehand. Rotate one role at a time, preserving the Viewer parameter's JSON keys `token` and `accountId`. Restart the MCP server and verify list lookup before the old token expires. Use a separate worker credential for the `mailtrap` parameter. Keep the existing signing secret during a token-only rotation. Repeat the provider's webhook test and verify an unsigned request still fails. Never copy a campaign credential into Codex config or a website build.

## Preflight and portability

```sh
uv run --no-project --with 'boto3[crt]==1.45.8' python -B infra/newsletter/report.py
```

The default report shows counts only. Hold sends if sync is paused, a withdrawal is unprocessed, totals disagree, failures remain or the worker is unhealthy. Check current account limits and expected volume for five issues. Verify the sender and reply inbox, postal address, branded preview, plain text, working unsubscribe footer and one-click unsubscribe headers. Obtain approval for the actual recipients and final issue.

For a migration, add `--export /absolute/private/path/weekly.jsonl` on encrypted storage outside the checkout. A new file is created with mode 0600. Each line contains email, current status, UTC change time, source, notice and sync flag. This is a current-state export. Keep the audit history in DynamoDB. A paginated scan can span concurrent changes, so reconcile changes again at cutover. Discard partial files. Carry over withdrawals and blocks before active contacts, then remove temporary exports.

Pause campaigns at the provider first during an incident. Keep event intake active when possible. `Sync=no` stops outbound updates **and** webhook handling. Reconcile any missed events before resuming. `Open=no` stops new signups and the scheduled worker while existing links can still confirm. Restore a previous Lambda version through the prior template and retain the table. Revert each public form from its own release snapshot if necessary.
