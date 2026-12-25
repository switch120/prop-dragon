# Rotate Copper’s OpenAI key

Run these commands in a private terminal from the source directory or the [installed studio folder](desktop.md). Use Python 3.11+. Finish any active jobs and save drafts before restarting the studio.

## Check the reminder

```sh
./gam key-status
```

This reads only the installation’s `~/Library/Application Support/Prop Dragon/native/providers.env`. It prints whether a key is configured and its UTC reminder date, if set. It never prints the key, contacts OpenAI, or changes the installation. The date is local metadata. It cannot extend, revoke, or verify a provider credential.

## Replace the key

1. Create a replacement in the intended project in the [OpenAI dashboard](https://platform.openai.com/api-keys). Keep the old key active during a routine rotation so recovery can work. The new key needs [list models](https://developers.openai.com/api/reference/resources/models/methods/list) access and the permissions required by your enabled Copper features.
2. Run `./gam rotate-key`. Enter the new key only at the hidden prompt. Avoid shell arguments, shell history, chat and recordings. The command stops if Python cannot disable terminal echo.
3. Press Enter for 30 days from now, or enter a future `YYYY-MM-DD` for midnight UTC at the start of that day. Choose a date before any provider deadline.
4. Restart the native studio after validation. Run `./gam key-status` and verify Copper using a small, approved request within your budget. Model-list access alone cannot verify inference permissions or available funds.
5. Revoke the previous key separately in the dashboard after checking any other installations that shared it. If you abandon a replacement, revoke that unused key too.

The only validation request is a direct HTTPS GET to `https://api.openai.com/v1/models` with an eight-second socket timeout. Redirects and proxy settings are disabled. No project files or prompts accompany the request. A failed validation leaves the service and file untouched.

The launcher writes the key and UTC reminder to a private file with mode 0600 using atomic replacement. It preserves unrelated settings and stops if the file changed during validation. The native service reads these values at startup. Shell key overrides are ignored.

## Separate Desktop keys from the hosted pilot

Use a restricted, project-specific OpenAI key per installation. Prefer a scheduled rotation over an indefinite shared key. Check the local reminder before each release. For a routine change, issue the replacement a week before the reminder, validate it using the steps above and revoke the old key once the replacement works. On suspected exposure revoke immediately, inspect usage and issue a clean replacement. See [OpenAI key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).

Keep the native directory private (0700) and providers.env owner-only (0600). The service requires an owned regular file with a single link. Keep this file out of packages, issue reports, repositories and browser bundles. The Local and connected editions have separate profiles. Updating one profile does not rotate a credential used elsewhere.

Openverse can search anonymously. If authenticated search is needed, configure OPENVERSE_CLIENT_ID and OPENVERSE_CLIENT_SECRET together in the native service profile. Restart after replacing the pair, check an explicit sound search, then retire the old credentials. Never send these values to a renderer or marketing page.

## Prop Dragon AI production key

The [managed service](../infra/starter/README.md) reads the current version of /prop-dragon/starter/openai in AWS Systems Manager Parameter Store, us-east-1. It uses a dedicated encrypted key within a shared OpenAI project. The Desktop reminder above applies only to personal credentials. Check the production key's actual expiration in the OpenAI dashboard. Schedule rotation before that date or quarterly if it has no expiration.

For routine rotation create a replacement with Responses API access in the intended project. In Parameter Store edit the existing SecureString through the protected console and save the new version. Never put its value into a shell argument, GitHub workflow, issue or build artifact. Confirm a small metered request and the updated usage balance. Check for other authorized consumers before revoking the old production key. On suspected exposure revoke immediately. An app restart or new client build is unnecessary. The spending counter persists independently.
