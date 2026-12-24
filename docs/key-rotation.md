# Rotate Copper’s OpenAI key

Run these commands from a trusted local installation in a private terminal. The launcher uses Python 3 on macOS or Linux and Docker Compose. Have the current app image and its dependencies running before starting. Finish any active jobs and save drafts first. The app will briefly go offline.

## Check the reminder

```sh
./gam key-status
```

This reads only the installation’s `.local/compose.env`. It prints whether a key is configured and its UTC reminder date, if set. It never prints the key, contacts OpenAI, or changes the installation. The date is local metadata. It cannot extend, revoke, or verify a provider credential.

## Replace the key

1. Create a replacement in the intended project in the [OpenAI dashboard](https://platform.openai.com/api-keys). Keep the old key active during a routine rotation so recovery can work. The new key needs [list models](https://developers.openai.com/api/reference/resources/models/methods/list) access and the permissions required by your enabled Copper features.
2. Run `./gam rotate-key`. Enter the new key only at the hidden prompt. Avoid shell arguments, shell history, chat and recordings. The command stops if Python cannot disable terminal echo.
3. Press Enter for 30 days from now, or enter a future `YYYY-MM-DD` for midnight UTC at the start of that day. Choose a date before any provider deadline.
4. Wait for the health check. Run `./gam key-status` and verify Copper using a small, approved request within your budget. Model-list access alone cannot verify inference permissions or available funds.
5. Revoke the previous key separately in the dashboard after checking any other installations that shared it. If you abandon a replacement, revoke that unused key too.

The only validation request is a direct HTTPS GET to `https://api.openai.com/v1/models` with an eight-second socket timeout. Redirects and proxy settings are disabled. No project files or prompts accompany the request. A failed validation leaves the service and file untouched.

The launcher writes `OPENAI_API_KEY` and `COPPER_KEY_EXPIRES` (UTC, `YYYY-MM-DDTHH:MM:SSZ`) with an atomic file replacement and owner-only permissions (`0600`). It preserves other single-line settings. The previous contents stay in memory for rollback. The key exists in plaintext in the local file and in Docker’s app configuration. Restrict access to that directory and Docker, and avoid sharing rendered Compose configuration or container inspection output.

The launcher ignores shell overrides for the OpenAI key and date, including during future starts and refreshes. This keeps an unrelated developer key out of Copper. During rotation [Compose](https://docs.docker.com/reference/cli/docker/compose/up/) recreates only `app` using the existing image and mounts. It waits up to 90 seconds for health, without pulling, building or restarting the database or workers. Avoid running another launcher command or editing local configuration during rotation.

## Recovery and suspected exposure

If startup fails, the launcher restores the previous file and retries the app once. It suppresses raw Docker output and leaves no permanent backup. If another process changes the file, the launcher refuses to overwrite that edit. An abrupt power loss or forced process kill can interrupt recovery.

If recovery fails, check `./gam key-status` and `./gam status`. Repair Docker or database availability first. Use `./gam up` if the installation needs to be brought back online, then rotate again from a known state. Verify Copper before relying on it. Restoring a file cannot reactivate a revoked credential.

If a key may have leaked, [revoke it immediately](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety), review project usage and expect a Copper outage. Resolve the exposure before entering a fresh key. Stop the installation with `./gam stop` if the local environment is untrusted. Resume only on a trusted host.
