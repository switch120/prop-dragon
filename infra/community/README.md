# Prop Dragon Community service

The `prop-dragon-community` CloudFormation stack in `us-east-1` shares the [membership service](../members/README.md) identity and reads its directory. It exposes generation privacy and account usage. The separate [Copper starter](../starter/README.md) stores private results. This stack has no public bucket or automatic grant writer. The separate [Starter member pilot](../starter/social.cjs) handles explicit profiles, listings and credited reuse in a dedicated catalog partition. See the [design decision](../../docs/community.md) and [proposed contributor agreement flow](../../docs/generated-assets.md).

## Check an installation

Use Node 22, AWS CLI v2, the intended AWS profile and the independently verified 12-digit account ID. Start in the repository root with the four public [desktop identity settings](../../docs/desktop.md) already configured. These commands do not read member records or change AWS resources.

```sh
node --test infra/members/*.test.cjs infra/community/*.test.cjs
node infra/community/verify.cjs "$AWS_PROFILE" "$EXPECTED_ACCOUNT"
```

The verifier compares the deployed Community template to local source, checks both stacks and the desktop identity, then checks live table limits, recovery, bucket protections, origin signing, API routes, authorizer and disabled registration. It does not detect every possible change made outside CloudFormation. Add `--connect` to write the verified public `communityUrl` into the local ignored `desktop/identity.json`. It refuses to replace a different configured endpoint. Rebuild the desktop package after connecting. No AWS credentials belong in the app.

## Deploy or update

Do not redeploy for a desktop-only change. For a service change, verify the account and inspect the existing membership outputs. Use the values of `UserPoolId`, `ClientId` and `TableName` as `POOL_ID`, `CLIENT_ID` and `MEMBERS_TABLE`. A different identity or table requires a migration. Use the membership stack’s `ProofTable` output for `PROOF_TABLE` and the same [approved installation keys](../members/README.md) for `DESKTOP_KEYS`. The renderer includes the tested functions directly, with no separate packaging bucket.

```sh
export AWS_REGION=us-east-1
aws sts get-caller-identity
aws cloudformation describe-stacks --stack-name prop-dragon-members \
  --query 'Stacks[0].Outputs' --output table
workdir="$(mktemp -d)"
node infra/community/template.cjs > "$workdir/community.json"
aws cloudformation validate-template --template-body "file://$workdir/community.json"
aws cloudformation deploy --stack-name prop-dragon-community \
  --template-file "$workdir/community.json" --capabilities CAPABILITY_IAM \
  --parameter-overrides UserPoolId="$POOL_ID" ClientId="$CLIENT_ID" MembersTable="$MEMBERS_TABLE" ProofTable="$PROOF_TABLE" DesktopKeys="$DESKTOP_KEYS" \
  --no-execute-changeset
```

Inspect the returned change set by ARN before execution. Check for replacements, table keys, IAM scope, routes and unexpected activation. Keep data stores on rollback. After executing the reviewed change set, wait for stack completion and run the verifier. CloudFormation retains both stores on deletion or replacement. Retained resources can continue to incur charges.

## Privacy endpoint

The JWT authorizer uses the existing Cognito issuer and desktop client. The handler checks a Google-backed ID token and matches the exact active directory row. Only this setting uses the new endpoint. Sign-in and profile editing do not depend on its availability.

- `GET /me/generation` reads the member and preference together. No saved preference yields `{"privateOnly":false,"revision":"0","reuseEnabled":false}`. False means a member may be offered terms in the future. It never authorizes reuse.
- `PATCH /me/generation` accepts exactly `privateOnly` and the previously read `revision`. A transaction checks membership, replaces the preference under a revision condition and appends a dated audit record. A stale write returns 409. Reload and show the current choice. Never retry the old choice silently.
- The API stage targets two requests per second with a burst of five. Keep error logs free of request bodies, bearer tokens, user identifiers and project data. Function logs expire after seven days. Preference audit records persist separately. Define account deletion and evidence retention before public rollout.

Both anonymous requests should return 401 and `GET /assets` should return 404. Using a designated test account, verify read, change, reopen, stale revision and suspension before general availability. Simulated desktop and Lambda tests cannot prove a live federated login.

## Pilot usage endpoint

The separate Usage role can read the active membership and owner marker and write only `USAGE#` and `TRIAL#` partitions. It can read `PAID#` balances and trusted `HOSTED#` settlements. Both public HTTP handlers can record one-use nonces in the separate replay table. They require installation proof alongside Cognito. `GET /me/usage` returns the [allowances](../../docs/usage.md) and the current totals. `PATCH /me/usage` accepts an installation UUID and up to 38 rows of UTC date and seven cumulative credit amounts. The fixed order is discussion, labels, planning, review, baseline, edited renders and other renders. Every retry merges the maximum for each installation, date and stage. A condition on the prior revision guards concurrent changes. A conflict rechecks current membership. No client-provided grant, plan, member ID or balance is accepted.

`POST /me/usage` confirms one test pack for the active owner. The body contains only `pool`, quoted `cents` and wallet `revision`. A transaction checks membership and the owner marker, creates a receipt for that revision and advances the wallet. Stale quotes and replayed confirmations return a conflict. No desktop report can debit any balance. Previously reported activity remains available as the monthly cloud equivalent. There is no public purchase or paid settlement API.

Reports retain a rolling 38-day calculation window and trim older activity on the next write. The whole usage item becomes eligible for [DynamoDB TTL cleanup](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html) 38 days after the last reported activity date. Physical cleanup may lag by several days. Backups are separate. No other item receives the `pilotExpiresAt` field. A ninth active installation can still read the balance, with its unsynced usage disclosed in the UI.

## Storage and the registration boundary

| Partition key | Sort key | Purpose |
| --- | --- | --- |
| `HOSTED#sub` | `SETTLED1` | Reserved for trusted operator-funded daily totals only. No public writer. |
| `TRIAL#sub` | `PACKS1`, `RECEIPT#priorRevision` | Permanent test balances and one immutable receipt per confirmation. |
| `PAID#sub` | `PACKS1` | Purchased Agent and Render balances. Read only for Usage. |
| `USAGE#sub` | `PILOT1` | Rolling daily credit totals by installation and a revision for concurrent updates. |
| `MEMBER#sub` | `PREFERENCE` or `PRIVACY#time#revision` | Current privacy veto and prior changes. Each revision invalidates earlier eligibility. |
| `SOURCE#job` | `RECEIPT`, `GRANT#digest`, `REVIEW#digest` | Future server evidence for the exact job, agreement, sanitized content and decision. No deployed function may write this partition. |
| `ASSET#job` | `VERSION#digest` | Version pointer bound to the approved evidence revisions. |
| `OWNER#sub`, `BROWSE#kind` | `time#job#digest` | Owner history and optional listing pointers. Only explicitly listed versions enter browse. |

The [internal registrar](registrar.cjs) accepts only a job UUID through IAM. Empty provider and terms settings keep it disabled. For a cleared deployment it will [classify](reuse.cjs) a trusted receipt and transactionally check the member, immutable receipt, latest preference, active grant and review before indexing. Index pointers confer no delivery permission. A future reader must recheck current rights, membership, revocations and exact build proof on every request. Before activation add lookup by approved reuse attributes, dependency links, recipient receipts, withdrawal and deletion. Keep terms acceptance, order creation, moderation and file promotion outside desktop control. Never populate evidence from local drafts.

The S3 bucket enforces TLS, encryption, object ownership, versioning and public access blocks. No Lambda has object access. Lifecycle rules abort unfinished multipart transfers after one day and expire quarantine objects after two days, with one more day for noncurrent quarantine versions. Noncurrent cleared versions expire after 30 days. Current cleared objects require explicit removal. The CloudFront origin access control has no distribution or bucket read grant.

On-demand DynamoDB targets 50 read and 50 write units per second. [Throughput limits](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/on-demand-capacity-mode-max-throughput.html) can throttle requests and do not cap the AWS bill. Monitor throttles, 5xx responses, storage and costs. Configure alerts and quotas before traffic grows. Recovery is enabled for 35 days. For [point-in-time recovery](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Point-in-time-recovery.html), restore to an isolated table, keep delivery disabled and reconcile withdrawals and account changes before cutover. Never use a restored historical permission as evidence of current consent.

## Payment adapter (offline)

[checkout.cjs](checkout.cjs) is a separate server module, excluded from the desktop and the deployed stack. It expects trusted Stripe and DynamoDB SDK clients, server configuration and a verified member from the identity handler. The authenticated caller can choose a pool, confirm quoted cents and supply a stable request UUID. The service looks up the current membership itself. Preserve the original quote when settling after a plan change.

The [Checkout Session](https://docs.stripe.com/api/checkout/sessions/create) ID identifies the stored order. Only pass a session ID from verified provider events to the [fulfillment](https://docs.stripe.com/checkout/fulfillment) handler. It retrieves the payment, checks the order reference, amount, currency, status and charge, then atomically records settlement, inserts one receipt per payment and increments the wallet. Retries return false after settlement. Sandbox orders, payment receipts and balances use the separate `SANDBOX#` prefix. The purchase service alone would write `PAID#` rows in live mode.

No merchant account, SDK clients, webhooks, payment role or checkout routes are configured here. Before enabling sales, test with provider sandbox credentials and a separate table, wire signature verification and reconciliation for delayed events, refunds and disputes, confirm prices and tax handling, and implement trusted hosted-job settlement. Never connect desktop counters to paid debits.
