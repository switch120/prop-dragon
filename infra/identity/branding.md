# Prop Dragon managed sign-in

Web and enrolled Desktop use two public clients in one Cognito pool. Change the presentation through [managed login branding](https://docs.aws.amazon.com/cognito/latest/developerguide/managed-login-brandingeditor.html). Keep authentication on the provider page. The form mark and favicon come from the existing Desktop dragon. The wordmark travels inside the asset, without a remote font or script.

## Apply or roll back a style

1. In the operator environment, verify the account, region, pool, domain and client IDs. Match WebClient to Pilot and the Desktop client to the signed build. Check the distinct managed style IDs by client. Save each unmerged response from DescribeManagedLoginBrandingByClient in a private folder outside source control. If a style already has customizations, review them before proceeding.
2. Run `python3 -B infra/identity/branding.py` to render the visual settings. The output contains no target or credentials. Check the logo and colors. The operator must bind each request to the verified UserPoolId and ManagedLoginBrandingId from that client's response.
3. Use [UpdateManagedLoginBranding](https://docs.aws.amazon.com/cognito-user-identity-pools/latest/APIReference/API_UpdateManagedLoginBranding.html) on one style at a time with base64 blob handling. Check for drift before writing. Read back the merged result. Open a fresh sign-in and password recovery page. Check the dragon, product name, the enabled Google and email actions, field labels, keyboard focus, contrast and narrow layout. Repeat for Desktop in the system browser. Preserve the original pool, client IDs, callback allowlists, grants and admission controls.
4. To restore a previously default style, target the same ID with UseCognitoProvidedValues enabled and no Settings or Assets. For a customized baseline, account for partial updates retaining omitted properties. Verify the restored appearance. Do not replace a user pool client to change its appearance.

## Password manager rehearsal

Use a normal browser profile with the target extension enabled and unlocked by the tester. Browser profiles created by the automated test do not establish extension compatibility. Record the browser, extension and version without copying vault contents, form values, addresses, URLs with queries or codes.

1. On an existing verified test member, select Set or reset password. Let the tester generate a unique password with their extension. Check whether the extension offers to save or update it. Keep secrets inside the provider and the tester's vault.
2. Start a fresh sign-in from Studio. Use the complete invited email as Username. A code may arrive immediately. Choose **Try another way → Password → Continue** to use the password instead. Check that the vault recognizes the exact managed host and fills the right account. Test two accounts on the same host and confirm the correct one can be selected.
3. Sign out and repeat from Desktop using its default browser. Check successful return to the same private project. Verify code-only login separately. Record automatic save, manual save and subsequent autofill separately for 1Password, Keeper, Bitwarden and built-in managers. A visible password field alone cannot prove any extension saved it.
4. If automatic capture fails, save the username first and update the same item on the password step. See [1Password multi-page logins](https://support.1password.com/create-multi-page-login/) and [KeeperFill](https://docs.keeper.io/user-guides/browser-extensions). Use the exact verified login hostname. Never share a login across all Amazon Cognito tenants. Keep the old hostname until the new one is deployed and verified.

## Google display

The Google account picker can identify the requesting domain. [Google branding](https://support.google.com/cloud/answer/15549049?hl=en) and Cognito styling are separate. Confirm the project and the client used for sign-in independently of Drive. A domain migration requires an issued certificate, an approved Google redirect URI on that same client and working DNS. Retain existing callbacks for old versions. Verification and changing the Google app's publishing status are separate decisions.
