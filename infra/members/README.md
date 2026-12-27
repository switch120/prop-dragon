# Prop Dragon membership service

The desktop signs in through Cognito. API Gateway validates the Cognito ID token for the configured issuer and client on every route. The Lambda function requires an ID token with verified email and a matching provider identity. [Linked sign-ins](../identity/rollout.md) keep the original Cognito subject as the member key. Only the AWS operator bootstrap command can grant the first global administrator role. There is no registration-order or client-side shortcut.

## Invite-only beta

The [owner workflow](../../docs/beta-operations.md#owner-invitations) checks, reserves and revokes one address through Web Studio. The operation does not send messages or toggle the gate. A web-revoked row retains the address hash with `invited=false` and no claim. Both tools allow a new reservation for that state.

The rendered membership and Starter handlers share [admission.cjs](../admission.cjs). Deploy both. A missing or false admission flag closes new membership. Existing members still need a matching active identity. A verified login alone never reserves a seat. A new membership requires an enabled gate and an unused reservation for the exact verified address (trimmed, lowercase), unless the [internal testing exception](../../docs/beta-operations.md#internal-testing) permits an unclaimed, unrevoked address on the exact verified domain. One transaction checks the flag, claims the reservation and creates the member. Consent starts off. Control records have no role and are filtered from directory listings.

Use an independently verified account and stack. This operator command neither sends mail nor changes the Google audience.

```sh
beta_control() {
  node infra/members/beta.cjs --profile "$AWS_PROFILE" --region "$AWS_REGION" \
    --account "$EXPECTED_ACCOUNT" --stack prop-dragon-members "$@"
}
beta_control status
```

- Use `pause` to stop new admissions immediately. Use `resume` only after approval to admit reserved addresses. Neither operation changes existing memberships.
- After approval, supply one address on standard input, for example `beta_control allow < "$PRIVATE_ADDRESS_FILE"`. Use `check` or `revoke` with the same input. Revoke only removes an unused reservation. Suspend existing members through the admin controls. Check state before retrying after a timeout.
- Treat the address, its deterministic hash and claimed identity as private data. Include reservations in access and deletion reviews. Keep evidence outside the repository. A fresh installation must reserve the first owner address and briefly allow admissions before owner bootstrap.

## Installation enrollment

Pilot access requires both Cognito and an operator-approved installation. The [shared HTTP gate](../installation.cjs) verifies a signature over the API host, method, path, query, authorization, body, timestamp and random nonce. Each successful proof consumes a conditional write in the separate Proofs table. Requests have 60 seconds of clock tolerance. Nonces become eligible for TTL cleanup after five minutes. No member data or tokens are written there.

1. Verify the provenance of the package on a trusted machine before enrolling it. For the pilot, check the build inputs, application ID, expected signer and release hashes as well as `codesign --verify --deep --strict`. Do not accept arbitrary public keys. For a new independent deployment you can initially build with the example identity settings, prepare the key, deploy your own APIs and package again with the resulting public endpoints under the same signing identity.
2. Close Desktop and run `"$HOME/Applications/Prop Dragon.app/Contents/MacOS/Prop Dragon" --prepare-installation`. This writes a Keychain-protected installation key in the connected profile and prints the public key. Repeating the command reads the same key. Keep the encrypted file private. Never ship it with an app.
3. Use the enrolled public key in the `DesktopKeys` parameter on **Members, Community and Starter**. Supply the same list to all three stacks. The pilot supports up to 16 comma-separated keys. Keep existing approved keys during rotation. Remove revoked keys on **all three** stacks. Verify the new install before retiring the old key. Each new Mac needs enrollment.
4. Run the template renderer before deployment. The raw YAML has an insertion point for the common gate. Deploying the unrendered file breaks the API entry point.

Key possession is a pilot access control. It does not remotely attest exact running code or protect against a compromised enrolled host. See [workspace trust boundaries](../../docs/workspaces.md). A local build requires none of these steps.

## Deploy

Use a dedicated public Desktop client in the existing pool. Enable the code flow with PKCE for the public desktop client. Map Google email and email verification to the corresponding readable Cognito attributes. Keep native password signups and the Cognito user administration scope disabled. The stack and user pool belong in the same account and region. Treat changes of user pool as identity migrations.

Use the verified AWS profile and the two nonsecret Cognito outputs. The sample stack name is `prop-dragon-members`. The Lambda function name includes that stack name, so keep the name under 57 characters.

```sh
export AWS_PROFILE=personal AWS_REGION=us-east-1
aws sts get-caller-identity
node --test infra/members/members.test.cjs
workdir="$(mktemp -d)"
node infra/members/template.cjs > "$workdir/members.yaml"
aws cloudformation deploy \
  --template-file "$workdir/members.yaml" \
  --stack-name prop-dragon-members \
  --parameter-overrides UserPoolId="$POOL_ID" ClientId="$CLIENT_ID" DesktopKeys="$DESKTOP_KEYS" \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset
aws cloudformation describe-stacks --stack-name prop-dragon-members \
  --query 'Stacks[0].Outputs' --output table
```

Use the `ApiUrl` output as the desktop membership API base. The app needs no AWS credentials. A request to `GET /me` without a bearer token must return 401. Test successful login, no default marketing consent, admin denial, opt-in and withdrawal, and suspension with separate authorized test identities before opening signups. The local suite uses synthetic records and mocks DynamoDB, so it cannot establish that the deployed identity provider or authorizer works.

## Promote the owner once

1. Have the intended owner sign into Prop Dragon using their Google account. The first successful profile check creates an ordinary Community member.
2. Confirm the intended email with the owner. Obtain the Cognito UUID from the matching authenticated profile or Cognito console. Verify the AWS account and stack independently.
3. On the operator machine, supply the expected account, exact Cognito subject and verified address.

```sh
node infra/members/bootstrap.cjs \
  --profile "$AWS_PROFILE" --region "$AWS_REGION" \
  --stack prop-dragon-members --account "$EXPECTED_ACCOUNT" \
  --subject "$OWNER_SUB" --email "$OWNER_EMAIL"
```

4. Refresh membership or sign in again. Verify the member list appears only for the owner.

The script checks STS identity, stack outputs, the current member row, and the live Google identity in Cognito. A DynamoDB transaction creates a unique `!owner` control record and promotes that exact active member. An existing control record stops another bootstrap. If a call times out, inspect both records before retrying. Recover a lost owner using a separately authenticated AWS operator and verified identity checks. Keep the control record intact.

## Data and controls

- `GET /me` claims an eligible invitation or refreshes the account after successful authentication. A verified address change requires reconciliation by an operator before further use. Both `GET /me` and `PATCH /me` return the caller's own `member` object with private settings. Admin responses omit these settings.
- An active member can send `PATCH /me` with any nonempty subset of `{"displayName":"Sky","studioName":"Sun","notifyReviews":false}`. The service trims names, rejects control characters and allows up to 60 Unicode code points for the display name and 80 for the studio name. Both names default to empty strings. Send an empty string to clear either. The boolean `notifyReviews` defaults to true and controls desktop notifications when reviews finish. Omitted settings keep their previous values. Editing settings leaves sign-in details, access and marketing consent unchanged.
- Send marketing choices separately using `PATCH /me` with only `{"marketingOptIn":true}` or `{"marketingOptIn":false}`. The default is off. Each explicit decision saves a timestamp and the desktop disclosure version.
- `GET /admin/members` serves up to 50 scanned records at a time. Pass the returned opaque cursor as the `cursor` query parameter until it is null. Each request reads the caller's live role and status.
- `PATCH /admin/members/{id}` accepts a plan of Community, Creator, Workshop or Studio and a status of active or suspended. A transaction checks that the caller remains an active administrator and the target remains a regular member. No desktop route changes administrator roles or another member's consent. The [Usage pilot](../../docs/usage.md) reads this plan to calculate allowances. No payments or email campaigns run here.
- The member table holds identifiers, verified email, role, plan, status, activity dates, private settings, current marketing choice and the latest management action metadata. The API needs no personal API keys, project folders, files, recordings or prompts. Do not forward tokens or response bodies to telemetry. Any future mailing workflow must recheck current consent and active status at send time, including withdrawals and suppression lists.
- The stage targets five requests per second with a burst of ten. HTTP API, Lambda, DynamoDB on demand, logs and Cognito usage can incur charges. Watch actual usage and throttling before expanding the pilot. The table is retained on stack deletion or replacement. Remove retained data separately under an approved retention policy. The log group retains runtime logs for seven days. Configure data export, deletion, disaster recovery and billing alerts before a public launch.

References include the [API Gateway JWT authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html), [Cognito ID token claims](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html) and [DynamoDB transaction permissions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html).
