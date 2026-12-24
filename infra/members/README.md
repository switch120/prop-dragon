# Prop Dragon membership service

The desktop signs in through Cognito. API Gateway validates the Cognito ID token for the configured issuer and client on every route. The Lambda function requires an ID token with verified email and a Google federated identity. It uses the immutable Cognito subject as the member key. Only the AWS operator bootstrap command can grant the first global administrator role. There is no registration-order or client-side shortcut.

## Deploy

Use a dedicated Google-only social app client. Enable the code flow with PKCE for the public desktop client. Map Google email and email verification to the corresponding readable Cognito attributes. Keep native password signups and the Cognito user administration scope disabled. The stack and user pool belong in the same account and region. Treat changes of user pool as identity migrations.

Use the verified AWS profile and the two nonsecret Cognito outputs. The sample stack name is `prop-dragon-members`. The Lambda function name includes that stack name, so keep the name under 57 characters.

```sh
export AWS_PROFILE=personal AWS_REGION=us-east-1
aws sts get-caller-identity
node --test infra/members/members.test.cjs
aws cloudformation deploy \
  --template-file infra/members/template.yaml \
  --stack-name prop-dragon-members \
  --parameter-overrides UserPoolId="$POOL_ID" ClientId="$CLIENT_ID" \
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

- `GET /me` creates or refreshes the account after successful authentication. A verified address change requires reconciliation by an operator before further use. Both `GET /me` and `PATCH /me` return the caller's own `member` object with private settings. Admin responses omit these settings.
- An active member can send `PATCH /me` with any nonempty subset of `{"displayName":"Sky","studioName":"Sun","notifyReviews":false}`. The service trims names, rejects control characters and allows up to 60 Unicode code points for the display name and 80 for the studio name. Both names default to empty strings. Send an empty string to clear either. The boolean `notifyReviews` defaults to true and controls desktop notifications when reviews finish. Omitted settings keep their previous values. Editing settings leaves sign-in details, access and marketing consent unchanged.
- Send marketing choices separately using `PATCH /me` with only `{"marketingOptIn":true}` or `{"marketingOptIn":false}`. The default is off. Each explicit decision saves a timestamp and the desktop disclosure version.
- `GET /admin/members` serves up to 50 scanned records at a time. Pass the returned opaque cursor as the `cursor` query parameter until it is null. Each request reads the caller's live role and status.
- `PATCH /admin/members/{id}` accepts a plan of Community, Creator, Workshop or Studio and a status of active or suspended. A transaction checks that the caller remains an active administrator and the target remains a regular member. No desktop route changes administrator roles or another member's consent. Plan changes are labels only. No payments, credits or email campaigns run here.
- The member table holds identifiers, verified email, role, plan, status, activity dates, private settings, current marketing choice and the latest management action metadata. The API needs no personal API keys, project folders, files, recordings or prompts. Do not forward tokens or response bodies to telemetry. Any future mailing workflow must recheck current consent and active status at send time, including withdrawals and suppression lists.
- The stage targets five requests per second with a burst of ten. HTTP API, Lambda, DynamoDB on demand, logs and Cognito usage can incur charges. Watch actual usage and throttling before expanding the pilot. The table is retained on stack deletion or replacement. Remove retained data separately under an approved retention policy. The log group retains runtime logs for seven days. Configure data export, deletion, disaster recovery and billing alerts before a public launch.

References include the [API Gateway JWT authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html), [Cognito ID token claims](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-id-token.html) and [DynamoDB transaction permissions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html).
