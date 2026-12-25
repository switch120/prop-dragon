# Cloud metrics and personal spending

In Web Studio, the verified service owner can open **Account menu → Cloud metrics**. The service checks the active member, global administrator role and designated owner record on every request. Other signed-in web members can see their personal credit balances under **Account menu → AI metrics**. The desktop endpoint rejects the service-wide report operation.

On Desktop, Local and self-hosted installations, **Account menu → AI metrics** reads the current UTC month from the local Copper ledger. It lists provider calls, tokens, estimated API spending, unresolved holds and local renders for visible projects. A dash means there is no metered cost to show. Personal subscription fees and activity outside Copper are excluded. Connected Desktop also shows the signed-in member's credits. The local ledger remains on this device.

The report covers the lifetime of the current Copper Cloud pilot across accounts on web and connected Desktop. Committed USD includes holds. The pilot limit is nonrenewing. Attempts count reservations. Unsettled attempts have no corresponding task settlement yet. Task rows include failed attempts, reported input and output tokens, completions and estimated cost. Unknown charges can retain the full reserve. Refresh to update. This view reads the hosted aggregate counters only. It excludes member identities, files, project names, prompts, infrastructure charges, local processing, personal API bills and Meshy.

For your own balance, use **Copper Cloud** in Web Studio or [Usage](usage.md) on connected Desktop. For native performance use **App settings → Performance**. Local does not require an account. Its operator can still limit personal provider spending. The native loopback report used by benchmarks and spending tests stays on the installation. Its project filters assume one trusted operator.

## Control spending

To set an example $100 shared monthly allowance, a $5 monthly Workshop limit and a $1 limit per task, edit these entries in the native profile’s private `providers.env`. Use `./gam list` for other project IDs. Let any active review finish, then restart the native studio.

```dotenv
COPPER_MONTHLY_USD=100
COPPER_PROJECT_LIMITS='{"workshop":5}'
COPPER_TASK_USD=1
```

Before each planning or review call, Copper checks all three limits and reserves the estimated cost of 32,000 input tokens plus 8,192 output tokens for GPT-6.3 Astra or 2,400 for other models. A blocked step makes no paid call. Reported usage replaces the reservation. Unknown charges, including interrupted calls, can remain on hold. The allowance shows current settings even when inspecting an earlier month.

These controls apply only to this installation. See [Usage](usage.md) for pilot credits across installations. The local meter cannot see unrelated usage or price changes. Compare the saved rates with [OpenAI pricing](https://developers.openai.com/api/docs/pricing) and check provider usage before raising limits.

## Interpret predictions

The [Copper](copper.md) composer estimates one planning call plus one review per requested candidate. It uses recent median costs per stage for the project and configured models, sampling up to 120 successful paid calls over 60 days. Missing history uses example token counts. Revisions can cost extra. The maximum allows three passes and any independent council reviews.

The local benchmark report’s month-end forecast extends the average daily tracked spend since the first charge, including idle days and today. The installation projection adds unattributed spend once. Confidence reflects the number of days with spend. Fewer than four gives low confidence, four through thirteen gives medium, and fourteen or more gives high. A month without tracked charges has no projection.

For native Blender and Godot benchmarks, open **App settings → Performance** (⇧⌘D). You can export the benchmark results as JSON. See the [desktop guide](desktop.md#workspace-and-settings).
