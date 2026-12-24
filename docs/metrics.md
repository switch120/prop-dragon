# Copper usage and costs

Open **Metrics** and choose **All projects** or a registered project in the top bar. Changing this filter leaves your asset selection intact. Reports use UTC months. The current month refreshes every 30 seconds. Use the month picker to inspect earlier work.

## Read the report

Select a daily bar to inspect cost, tokens or processing time. Expand a row in **Tasks** to trace the original render, planning call, edits and visual reviews, including failed steps and retries. Catalog tagging and asset discussions each count as separate tasks. Use **Stages** to distinguish those costs from Blender reviews. Use **Projects**, **Assets**, **Models** and **Stages** to compare totals. Use **Providers** to inspect task routes, reasoning, availability and provider-specific totals.

- Estimated cost uses reported tokens and the rates saved with each call. Cached tokens are part of input. Reasoning tokens are part of output. Cost per completion includes unsuccessful work in the numerator and counts only completed tasks with metered steps in the denominator.
- Local time covers Blender work including queue time. Cloud time covers OpenAI requests. The times can overlap. File sizes measure recorded artifacts. Electricity, total disk use and hosting charges are excluded.
- Earlier reviews without recorded steps remain in task history. Spend without a current project attribution, including charges for removed projects, still counts against the shared allowance. It appears once in the installation total and stays out of individual project costs and daily bars.
- **Export page** saves JSON with the selected scope’s monthly totals and current page of up to 25 tasks. The report includes asset and project names. Keep it private. Prompts, render paths and raw jobs are excluded.

This installation assumes one trusted operator. Project filters do not isolate customers. Keep separate customers on separate installations with their own storage, database, workers and credentials.

## Control spending

To set an example $100 shared monthly allowance, a $5 monthly Workshop limit and a $1 limit per task, edit these entries in the native profile’s private `providers.env`. Use `./gam list` for other project IDs. Let any active review finish, then restart the native studio.

```dotenv
COPPER_MONTHLY_USD=100
COPPER_PROJECT_LIMITS='{"workshop":5}'
COPPER_TASK_USD=1
```

Before each planning or review call, Copper checks all three limits and reserves the estimated cost of 32,000 input tokens plus 8,192 output tokens for GPT-6.3 Astra or 2,400 for other models. A blocked step makes no paid call. Reported usage replaces the reservation. Unknown charges, including interrupted calls, can remain on hold. The allowance shows current settings even when inspecting an earlier month.

These controls apply only to this installation. The meter cannot see account credits, unrelated usage or price changes. Compare the saved rates with [OpenAI pricing](https://developers.openai.com/api/docs/pricing) and check provider usage before raising limits.

## Interpret predictions

The [Copper](copper.md) composer estimates one planning call plus one review per requested candidate. It uses recent median costs per stage for the project and configured models, sampling up to 120 successful paid calls over 60 days. Missing history uses example token counts. Revisions can cost extra. The maximum allows three passes and any independent council reviews.

The month-end forecast extends the average daily tracked spend since the first charge, including idle days and today. The installation projection adds unattributed spend once. Confidence reflects the number of days with spend. Fewer than four gives low confidence, four through thirteen gives medium, and fourteen or more gives high. A month without tracked charges has no projection.

**Plan simulator** compares enforcing an included processing allowance with covering all demand for one hypothetical account. Choose measured usage, the forecast or custom inputs. Adjust price, fees, hosting, demand and optional worker costs. Forecast worker hours scale with predicted API cost. The simulation assumes equal local and hosted worker speed and lets you add startup and idle overhead. It excludes holds and unattributed spend. Changing assumptions leaves billing, job placement and allowances unchanged.
