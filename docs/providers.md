# Copper providers

Copper owns the brief, artifact checks and approval. The registry in `api/providers.ts` declares billing, supported tasks, image support and availability for each adapter. Only built-in adapters run. No arbitrary packages are loaded from a game.

## Prop Dragon AI

Connected Desktop 0.12.0 and Web Studio default to Prop Dragon AI on every plan, including Community. Sol handles everyday chat. Choose Astra for an in-depth web question. Astra also handles web prop design, Desktop plans, performance analysis and visual reviews. Luna handles explicit label batches. Automatic labels remain disabled. The server selects the models and settles [Agent credits](usage.md). A failure does not switch to a personal provider.

Connected Desktop uses the native process to sign each request. The renderer receives neither a bearer token nor a provider key. OpenAI receives bounded context and rendered views for visual tasks. Hosting does not upload the game folder. The browser sends the prompt and any visible summary. Web Studio's prop builder uses constrained shapes and returns a GLB.

## Personal compute on every plan

Select **App settings → General → Copper provider** and restart. A personal OpenAI API key supports all existing Desktop stages. The Codex option uses the signed-in CLI for conversation and performance analysis, with a personal API key required for visual review. An explicit personal choice is preserved. Local editions continue to follow local settings. BYO and local work use zero Prop Dragon credits. Personal billing and provider limits still apply.

## Personal routing

Set options in the installation’s private `providers.env` in the [native profile](desktop.md) and restart the studio. Check **App settings → General → Copper provider** and your provider account for monthly charges. A configured API key is not a connectivity or quota test.

| COPPER_MODE | Discussion | Labels | Planning and review |
| --- | --- | --- | --- |
| balanced (default) | API medium | API low | API high |
| economy | Codex medium | API low | API medium |
| quality | API high | API low | API high |
| council | API high | API low | API high, three separate review calls |

Planning and visual review use GPT-6.3 Astra with up to 8,192 output tokens by default. Economy uses GPT-6.2 Sol instead. API chat defaults to GPT-6.2 Sol, labels to GPT-6 Luna. Explicit model settings take precedence. Budget checks use [standard short-context rates](https://developers.openai.com/api/docs/pricing).

Optimize discussions use the planning model and effort defaults. Override these with `COPPER_PERFORMANCE_MODEL` and `COPPER_PERFORMANCE_EFFORT`. The Codex discussion route also covers Optimize, using its own model and the task effort.

Override discussion with `COPPER_DISCUSS_PROVIDER=openai` or `codex`. Set `COPPER_LABELS_EFFORT`, `COPPER_DISCUSS_EFFORT`, `COPPER_PLAN_EFFORT` and `COPPER_REVIEW_EFFORT` individually to low, medium or high. The four existing [API model settings](copper.md) still apply. Select a model supported by the account and the local rate table.

Council reviewers independently see the same evidence. The art director, technical artist and performance engineer each use the configured review model. Copper keeps all critiques and selects stop ahead of revise ahead of ready. Objective failures and export approval still apply. Three candidates can require nine API reviews. Each step reserves budget independently.

## Optional Codex worker

Sign into the [Codex CLI](https://developers.openai.com/codex/noninteractive/) with ChatGPT on this Mac. Set the `codex` field in the native profile’s `settings.json` to a supported model such as `gpt-6.2-sol`. Restart the studio and check the provider in General. Remove that field to return to the configured provider defaults.

The local worker checks the CLI login, receives a text summary through a private temporary directory and runs a fixed ephemeral read-only task with shell, plugins, web search and subagents disabled. It uses the Mac account's CLI login. Its environment excludes the OpenAI API key. The prompt can include asset facts, recent turns, visual critiques and benchmark summaries. The CLI sends this text to the provider. A stopped worker or exhausted allowance does not fall back to API billing. Cancelled requests can consume plan usage. Visual reviews always use the OpenAI API.

Provider metrics show observed tokens when reported, latency, failures and API dollars. Subscription tokens have no API ledger charge and do not indicate remaining account allowance. Direct app OAuth, Claude and a general plugin marketplace are outside this version. Recheck provider terms before offering hosted integrations.

## Hosted credits (separate development tests only)

Desktop does not load hosted billing settings. Hosted mode is a billing foundation for an isolated installation per account. It does not provide customer authentication, shared-database tenant isolation, payment collection, top-ups or a public deployment. Keep it behind trusted access controls. Never reuse a self-hosted environment or a different customer's volume. Leave self-hosted operator settings at their defaults for personal use.

A trusted deployment controller must set all of these variables before first startup. No browser request can select an account, adjust a price or mint credits.

- `COPPER_DEPLOYMENT=hosted` and a stable `COPPER_CREDIT_ACCOUNT` containing only letters, numbers, underscores and hyphens. The binding cannot change after initialization.
- `COPPER_MONTHLY_CREDITS` for the positive integer grant per UTC month. The first reservation fixes the grant. No balance rolls over.
- `COPPER_CREDITS_PER_USD` for the positive integer credit rate applied to metered API usage. API charges still obey installation, project and task limits.
- `COPPER_RENDER_CREDITS` per successful Blender pass, including the original, and `COPPER_BENCHMARK_CREDITS` per successful Godot benchmark. Both are positive integers. The operator sets all prices.
- `COPPER_DISCUSS_PROVIDER=openai`. Personal subscription inference is excluded from hosted accounts.

The database tracks microcredits. A transaction holds the maximum for each individual step before dispatch. Insufficient funds block that step. Completed calls replace holds with metered usage capped at the reservation. Any overage remains an operator cost. Failed local steps release reservations. Unknown provider usage or an interrupted worker retains its hold for manual reconciliation. Refunds, entitlement changes and payment events require a future audited billing service. The local benchmark report records the installation balance and each task's credit usage alongside the independent API dollar ledger.
