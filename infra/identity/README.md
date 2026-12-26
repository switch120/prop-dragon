# Prop Dragon identity

For the beta login address, client settings, logo and vault checks see [managed sign-in](branding.md).

For the existing beta use the [in-place sign-in rollout](rollout.md). The original bootstrap commands below create and validate the Google-only baseline. They intentionally reject the upgraded pool.

Use Python 3.9+ and AWS CLI v2 on macOS. Use the expected AWS account, IAM operator and CLI profile in `us-east-1`. Run the commands from the repository root. Keep the AWS CLI history setting off. The provisioner checks the identity, ownership tags and pool configuration before proceeding.

## Account email

The [message templates](../email/messages.cjs) share the Prop Dragon wordmark and colors with Weekly. The [CustomMessage trigger](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-lambda-custom-message.html) returns HTML to Cognito. It has no AWS data access or logging policy. Cognito owns code replacement and delivery through the existing SES sender. Administrative invitation delivery remains suppressed. See [communication examples](../../docs/communication.md) for owner-sent replies.

1. Run the identity tests and `node --test infra/newsletter/messages.test.cjs`. Use `node infra/identity/messages.cjs` to render the dedicated `prop-dragon-identity-mail` CloudFormation stack. Bind `Pool` to the existing Members and Starter pool after checking both outputs. Review the change set. Keep the invocation permission limited to this account and pool.
2. Use the stack’s `Trigger` output. Verify its resource policy and invoke with synthetic `CustomMessage_Authentication`, `CustomMessage_ForgotPassword` and `CustomMessage_VerifyUserAttribute` events with `request.codeParameter` set to `{####}` and an empty response. Require exactly one placeholder, the intended subject, and no links or user input in the body.
3. For initial attachment or a changed verification fallback, save a private DescribeUserPool snapshot and rollback payload. Review [message_update](email_brand.py) with the live description and verified trigger ARN. Send the **complete** validated result through [UpdateUserPool](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_UpdateUserPool.html) after rechecking drift. Never run the sign-in upgrade for a message change. Compare every setting afterward, especially admission, recovery, SES and the pre-token hook. Leave clients and domains untouched.
4. On an authorized test inbox, request one sign-in code and inspect the delivered subject, code layout and authentication. Keep the code out of screenshots and logs. For rollback, restore the previous template and trigger settings on a current full pool description. Verify detachment before removing the formatter. A formatter outage can interrupt code delivery.

## Create or verify the user pool

```sh
export AWS_PROFILE=personal
export PD_IDENTITY_ACCOUNT='<expected 12-digit account number>'
export PD_IDENTITY_OPERATOR_ARN='<expected IAM user ARN>'
aws sts get-caller-identity --profile "$AWS_PROFILE" --region us-east-1
python3 infra/identity/provision.py pool
```

Record the returned `UserPoolId`. The pool uses Cognito Lite with classic hosted login, deletion protection and administrator-only creation of native accounts. Desktop sign-in uses Google federation. The app client excludes native password sign-in, implicit grants and the Cognito self-service administration scope.

## Connect Google

Follow [AWS's Google setup guide](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-social-idp-google.html). Create a Google **Web application** OAuth client for the Cognito intermediary.

| Field | Value |
| --- | --- |
| Authorized domain | `amazoncognito.com` |
| JavaScript origin | `https://prop-dragon-<account-number>.auth.us-east-1.amazoncognito.com` |
| Redirect URI | `https://prop-dragon-<account-number>.auth.us-east-1.amazoncognito.com/oauth2/idpresponse` |
| Google permissions | OpenID, email and profile only |

Download the Web client JSON directly to a private location outside this repository. Protect the original download and retain any recovery copy in an approved credential store. Never paste its contents into chat, a command or an app setting. The provisioner passes provider details to the AWS CLI through a temporary owner-only file. CLI responses and diagnostic text are suppressed. The client secret stays with the operator and Cognito.

```sh
python3 infra/identity/provision.py google \
  --pool-id '<UserPoolId>' \
  --credentials '/absolute/path/to/google-web-client.json'
```

Use the returned **Cognito** `ClientId` and `UserPoolId` for the member API. For your own deployment copy `desktop/identity.example.json` to the ignored `desktop/identity.json`. Use the exact issuer, domain and client ID returned above and the ApiUrl from the [membership stack](../members/README.md). Keep the Google web client secret out of the desktop configuration. The Electron app gets public configuration only. Running either phase again checks the existing resources. A rerun does not rotate a Google secret, adopt a differently tagged pool or change an existing app client. If a secret must be replaced, update the Google provider in the Cognito console and test the complete sign-in flow before retiring the previous secret.

## Sign-in contract

Desktop launches the system browser for the [Cognito authorization code flow](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html) with managed provider selection, S256 PKCE, one-time state and nonce. The registered desktop callback is `http://localhost:42173/callback`. The signed-out return is `http://localhost:42173/signed-out`. Bind only to loopback and validate the path, state and payload. These are local pilot callbacks. Before wider distribution, review a verified application link or registered app scheme against AWS's [app client callback guidance](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_CreateUserPoolClient.html).

The browser response waits for token verification, membership and local profile checks before showing success. The app requests no Google refresh token. Electron's [asynchronous safe storage](https://www.electronjs.org/docs/latest/api/safe-storage) protects a Cognito refresh credential when requested. The signed-in Mac user still controls the app and local data. The configured [refresh grant](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-the-refresh-token.html) does not extend the original grant lifetime. Explicit sign-out requests token revocation. Access and ID tokens last 15 minutes. Refresh tokens last 30 days. The member service must check token purpose, issuer, client audience, expiry and verified provider identity before trusting the original member ID. Linked methods use the signed member mapping described in the rollout. Google supplies the [email verification flag](https://docs.aws.amazon.com/cognito/latest/developerguide/cognito-user-pools-specifying-attribute-mapping.html). Only the mapped email address appears in the [app client's write attributes](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-client-apps.html). Authentication never grants marketing consent or administrator rights.

## Verification

```sh
python3 -B -m unittest discover -s infra/identity -v
```

The tests use fake AWS responses and a synthetic Google download. Verify a real Google login separately, including the Google consent page, return to the desktop, a verified member record, normal member denial on admin endpoints, sign-out and denial while signed out. Google console changes can take time to propagate.
