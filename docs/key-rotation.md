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
