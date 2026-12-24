# Copper providers

Copper owns the brief, artifact checks and approval. The registry in `api/providers.ts` declares billing, supported tasks, image support and availability for each adapter. Only built-in adapters run. No arbitrary packages are loaded from a game.

## Routing

Set options in the installation’s private `.local/compose.env` and run `./gam refresh`. Check **Metrics → Providers** for the active routes and month totals. A configured API key is not a connectivity or quota test.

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

The default installation uses the API only. To opt into a separately authenticated ChatGPT plan for text discussions, run these commands from the Docker host.

```sh
./gam codex-login
./gam codex-connect
```

Run these commands on a running self-hosted installation with no active review. Complete device sign-in on your own trusted browser and keep the one-time code private. The connection command verifies a short text request before switching discussion and performance routing. It defaults to GPT-6.2 Sol. Use `./gam codex-connect --model MODEL` for another supported model. Only the selected model name is stored in the local preference file. The ChatGPT login remains in the worker volume.

`./gam up` starts the connected worker. To pause and resume the worker use `./gam codex-stop` and `./gam codex-start`. A stopped worker, exhausted allowance or unsupported response never falls back to API billing. `./gam codex-disconnect` restores the previous routing settings and stops the worker. It retains the isolated login. Visual reviews always use the OpenAI API. During project optimization the Codex worker receives a text summary of timings, visual critiques and outline changes after the benchmark.

The worker runs a fixed [Codex CLI](https://developers.openai.com/codex/noninteractive/) job with read-only sandboxing, ephemeral threads, disabled shell, no subagents, no web search and a constrained reply schema. It has a dedicated login volume and temporary message queue. It receives no game mount, application key, Docker socket or database access. It still sends the supplied text to cloud inference. The prompt includes selected asset facts, recent turns and relevant benchmark summaries. Authentication stays inside the worker volume. Stopping the worker does not erase its credentials. Requests can wait up to 105 seconds for the single worker. Once claimed, each request has a separate 100-second response window, including up to 90 seconds for the CLI call. The queue and execution limits fit within the studio’s four-minute request timeout. A cancelled or timed-out request may have already consumed plan usage.

Provider metrics show observed tokens when reported, latency, failures and API dollars. Subscription tokens have no API ledger charge and do not indicate remaining account allowance. Direct app OAuth, Claude and a general plugin marketplace are outside this version. Recheck provider terms before offering hosted integrations.

## Hosted credits

Hosted mode is a billing foundation for an isolated installation per account. It does not provide customer authentication, shared-database tenant isolation, payment collection, top-ups or a public deployment. Keep it behind trusted access controls. Never reuse a self-hosted environment or a different customer's volume. Leave self-hosted operator settings at their defaults for personal use.

A trusted deployment controller must set all of these variables before first startup. No browser request can select an account, adjust a price or mint credits.

- `COPPER_DEPLOYMENT=hosted` and a stable `COPPER_CREDIT_ACCOUNT` containing only letters, numbers, underscores and hyphens. The binding cannot change after initialization.
- `COPPER_MONTHLY_CREDITS` for the positive integer grant per UTC month. The first reservation fixes the grant. No balance rolls over.
- `COPPER_CREDITS_PER_USD` for the positive integer credit rate applied to metered API usage. API charges still obey installation, project and task limits.
- `COPPER_RENDER_CREDITS` per successful Blender pass, including the original, and `COPPER_BENCHMARK_CREDITS` per successful Godot benchmark. Both are positive integers. The operator sets all prices.
- `COPPER_DISCUSS_PROVIDER=openai`. Personal subscription inference is excluded from hosted accounts.

The database tracks microcredits. A transaction holds the maximum for each individual step before dispatch. Insufficient funds block that step. Completed calls replace holds with metered usage capped at the reservation. Any overage remains an operator cost. Failed local steps release reservations. Unknown provider usage or an interrupted worker retains its hold for manual reconciliation. Refunds, entitlement changes and payment events require a future audited billing service. Metrics show the installation balance and each task's credit usage alongside the independent API dollar ledger.
