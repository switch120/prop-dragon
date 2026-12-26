# Copper Cloud pilot

[Web Studio](https://propdragon.aethercode.com/studio) serves a public login page. Google sign-in with PKCE claims an invitation or reopens an active Community member through POST /starter. The verified issuer, audience, Google identity, email and registered username must agree. Active members can use Cloud projects and request read-only Google Drive access. [Older pilot storage](../pilot/README.md) stays owner-only. Desktop enrollment is unchanged.

## Independent beta controls

- Manage reservations and pause admissions through the [member operator command](../members/README.md#invite-only-beta). The mailing preference link uses the same gate.
- Keep `Enabled=yes` for normal access. Set the stack parameter `GenerationEnabled=no` to pause new hosted Copper requests while retaining workspace, export, account and preference access. Already reserved background work can settle. This switch does not stop an independent provider account. The broad `Enabled=no` switch interrupts the service.
- Keep `CommunityMode=starters` during beta. The server denies all hosted Community operations. Web Studio shows the built-in collection unless the service explicitly returns `full`. Desktop defaults to starters. Switching to full would reopen all hosted collections and member sharing. Add per-version controls before any partial rollout.
- When updating a switch, preserve other stack parameters and tags. Review the change set before execution. Verify active Lambda settings after deployment and check both a returning user and an unlisted login.
- Run `node preview/recordings.smoke.cjs` against the hosted build with Playwright and fake media. Run `node preview/starter.smoke.cjs` in default mode and with `PD_FULL_CATALOG=1` to exercise both simulated responses.

See the [beta operations guide](../../docs/beta-operations.md) for optional recovery settings, alarms and the isolated export and deletion rehearsal.

## Private project sync

Deploy the project service and review the CloudFormation change set before enabling the updated clients. The workspace response advertises `projectSync: 1`. The stack retains a separate encrypted, private ProjectFiles bucket. Update the pilot handler separately for member Drive authorization. A rollback must retain both project data and previous storage. Do not repurpose the Community bucket.

The signed Desktop and authenticated Web endpoints derive member identity from the caller. The service verifies project membership and processes a bounded catalog, immutable history and SHA-256 verified blocks of up to 2 MiB. Key prefixes separate accounts and projects. A conditional storage ledger covers project blocks, incomplete uploads, version payloads and monthly transfer. This ledger is independent of AI credits, older owner folders and My Creations attachments. Project deletion fences writes before cleanup. A subsequent workspace read retries unfinished cleanup. Large projects should be tested against handler timeouts before general release.

The Starter stack creates an AppSync Events API. Use its **EventHost** output as the optional `eventHost` field in the hosted Studio build configuration. The web client pins this exact WebSocket destination in its content security policy. The native main process obtains the host from the authenticated workspace and keeps credentials outside the renderer. Only the function role publishes. A Cognito user can subscribe only to the channel for their own subject. Events contain a category and, when needed, a project key. HTTP reads remain authoritative for authorization, revisions, conflicts and files.

While connected, visible Cloud projects check for missed revisions about every ten minutes. Connection failures restore the 45-second check. Opening a project, returning to the tab and reconnecting trigger immediate checks. Verify both directions with a disposable Cloud project. The service records monthly count, duration and notification counters keyed by member for operational monitoring. Counters omit content and have a 90-day expiry. A metering or notification failure cannot undo a successful save.

Use [the project guide](../../docs/cloud-folders.md) for limits and privacy. Run `preview/projects.smoke.cjs` against built Web and Desktop clients with Playwright. The fixture intercepts network calls. The Starter integration suite uses DynamoDB Local with a simulated object store and installation proof. Verify storage IAM and OAuth separately in an authorized deployment.

## Community wildlife

The authenticated Starter handler delivers allowlisted GLBs from the private Community bucket. The service has only `s3:GetObject` under `pilot/wildlife/v1/` for these assets. Follow the [verification, provisioning and launch checklist](../../docs/community.md#wildlife-pilot-and-free-downloads) before enabling new versions. Keep object storage private.

## Meshy 3D plugin

The signed Desktop and Web Studio workspace handlers share a member-scoped OAuth connection. Enable the pilot with the existing starter configuration. Before first use, provision a Standard SSM SecureString at `/prop-dragon/starter/meshy-encryption` in us-east-1 with 32 cryptographically random bytes encoded as base64. Use the default SSM key. Never print or commit the value. Retain it across deployments. Replacing it requires a migration or reconnection of existing accounts and invalidation of cached Lambda keys.

Publish the HTTPS client metadata and return page as described in [pilot deployment](../pilot/README.md). The callback posts the authorization response to `/meshy-return`. The signed-in caller completes PKCE within ten minutes. Stored credentials and download links are encrypted for the member. Keep codes, tokens, signed URLs and callback bodies out of logs.

The `meshy` operation uses the fixed remote MCP endpoint. It quotes the combined T3 Preview and N1 price and requires confirmation before uploading an approved gallery JPEG. It saves a request ID before calling image_to_3d. Reuse this ID and upload after an uncertain response. The pending job retains the encrypted account email reported by Meshy until task confirmation. A new grant must match that email before recovery. For legacy pending records without this binding, use the original connection or verify the task with Meshy. Never substitute a new request ID to recover a job. Check the existing task in Meshy before any manual retry. One successful generation per concept is retained. Downloads are limited to 64 MiB. Project cleanup removes local task records only.

Run the starter tests with local DynamoDB. For the browser flow, build the pilot and run `MESHY_FIXTURE=/path/to/example.glb node preview/starter.smoke.cjs` with Playwright installed. This substitutes account, billing and network responses and imports the supplied GLB. A live account grant and paid generation are separate tests.

## Foundation requests

The private project record can include a versioned foundation recipe. Web and Desktop use the same conditional project save. An explicit `tune` request sends the settings and up to 400 characters of direction for a 2 Agent suggestion. The server validates the response before settlement. The proposal changes no saved project until the user saves it. The last successful settings response may be retained for replay. Each saved recipe change adds a member-only KIT record in the same transaction. The `kits` query returns up to 30 snapshots per page, newest first. Web and Desktop regenerate files from these records. No private prompts or member files go into the shared starter catalog.

The project gallery uses `gallery` and `artwork` to load metadata and individual results. `approveArt` is required before a mesh can use an image. `generateArt` queues one job per project and invokes the worker asynchronously. The worker reads only that member’s project references. Image requests use the Images API. Mesh and review requests use the Responses API. The worker claims each job once and commits saved results with settlement. The stale project lock expires after 270 seconds for art and 560 seconds for standard model work. Standard model calls may take up to 480 seconds before the worker starts timeout settlement. Check the budget report before investigating a missing response.

### Private inventory

At successful settlement, [render-receipt.cjs](render-receipt.cjs) adds a versioned digest, payload size, format, provider model and private visibility to each new gallery image or mesh summary and to new original ART rows. The original design is immutable. Edits, attachments and rollback versions retain their separate history. No grant, browse pointer, new object or background backfill is created. Project study cleanup also removes the attached receipts. A gallery read never invokes a provider. See [Community](../../docs/community.md) for pre-generation suggestions and first-party catalog builds.

### Maximum reasoning

Ordinary first builds use Astra medium. Refinements and comparisons use high. Studio offers maximum only for a standalone build or comparison and defaults to one review round. Existing clients can still submit explicit per-step requests.

An explicit `maximum: true` on a mesh, refinement or review opts into background processing. Geometry has a 65,536-token output limit. Review has a 16,384-token limit. Both use Astra at maximum effort. Other calls retain their existing limits and storage settings. The same pilot and member checks apply.

Each maximum request writes a queue ticket in the same transaction as the study and project lock. A one-minute EventBridge rule sweeps tickets and recovers missed invokes. Each worker takes a conditional lease. The receipt reserves a single paid submission and stores its rates. Subsequent workers use the saved Responses ID to poll. A missing ID after reservation is treated as uncertain and cannot trigger a second submission. The response ID stays off the gallery API. Successful settlement stores the result with the charge. A separate cleanup ticket retries deletion of the stored response. The deadline is one hour with a three-minute settlement margin. Confirm the sweep rule and invoke permission when deploying. Investigate expired tickets or unmatched reservations before retrying.

Visual review uses the existing per-project queue. A `refine` request sends a local render, a finish flag and a saved mesh ID. The worker resolves the original geometry and approved art from this project. Corrections are bounded data. A separate mesh record keeps the parent, finish, diagnosis and original image link. A mesh may include smooth or fur finishes and up to 12 painted bands or patches per surface. The browser creates color and normal maps from validated parameters. Old records without finishes keep their original geometry and materials. The `judge` step compares the approved art to two columns of renders. Each model has four neutral clay views (front, three-quarter, side and rear) above two shaded views, including a face crop when eyes are present. The JPEG size limit still applies. The gallery uses high reasoning and high image detail on Astra for construction, revision and comparison. The hold covers the larger input allowance and output budget, including reasoning. Account and pilot ceilings still apply.

Organic surfaces can orient cross sections along their tangent with `follow` and use up to 12 local contour changes in UV space. Each change scales the radius inside an ellipse and wraps across the seam. Old versions default to parallel rings. Surfaces support up to 16 smooth displacement brushes, two projected eyes and six tapered strokes per part. Coordinates are in the same world space as the loft. In a revision patch, null retains a field and an empty feature list clears it. Null sections apply the scale and sweep, while a replacement list sets new contours. Brush and feature coordinates are absolute. Review and export share the renderer. Features outside their host are omitted to avoid detached geometry. It saves a verdict linked to the new version. Follow-up feedback must belong to the exact parent. Clients can run one or two rounds and stop after a tie or regression. Each step has its own request ID, budget hold and settlement. Never resume billable work on gallery load.

Project deletion checks the saved revision and active job lock. A deletion marker containing the project key and revision prevents stale clients from recreating the project. Workspace reads resume interrupted cleanup. Never match older kits by display name. Preserve usage receipts and the independent library.

The legacy `concept` operation uses the model price and returns a bounded design for two projected views. The client shows the price before submission. The saved design stays in the member’s ART partition. `reference` reloads the original design, and `creation` generates the GLB for the latest version. Both reads use the authenticated account and require no additional credits.

## Operating limits

- Community includes 60 Agent and 50 Render monthly. The [credit table](../../docs/usage.md) applies across web and connected Desktop. Desktop calls POST /desktop with its own audience and a signed installation proof. It sends limited context and up to four low-detail previews. The service discards Desktop agent prompts, images and chat results after the call. Workspace operations have the retention described below.
- The per-member lock, replay guard, 40 attempts per UTC day and **one global nonrenewing $25 dispatch cap** apply across clients, members and models. This includes previous commitments and internal experiments. It is a conservative estimate separate from the provider invoice. Leave the STARTER#GLOBAL / AI-PILOT counter intact across releases. Do not reset the counter when keys rotate.
- Before each provider call, reserve the maximum output and conservative input cost in a DynamoDB transaction. Use standard pricing, no tools, no history retrieval and no automatic retries. Price all input at the higher cache-write rate, with overhead for wrappers and bounded images. Settle using reported token counts. Unconfirmed calls keep their holds. Failed requests do not debit member credits. The pilot is a conservative estimate at current rates. It does not cap infrastructure, unrelated project usage, BYO charges or external use of the key.
- Run `node infra/starter/cost-report.cjs` with AWS_PROFILE and EXPECTED_ACCOUNT set. It returns aggregate task counts and costs including failed attempts, without reading prompts or individual members. Compare with [OpenAI usage](https://platform.openai.com/usage). Review unexpected holds before making any adjustment. Verify [model pricing](https://developers.openai.com/api/docs/pricing) before routing changes.
- My Creations stores bounded geometry under the verified member partition in ART# records. New models are archived atomically with settlement. The single pre-library model appears immediately and is archived with the next successful generation. Library queries page through 30 records at a time. Opening an original reconstructs the GLB with no provider call. The ledger stores recent daily totals, the latest design and a replay result where applicable. Account deletion must cover the creator profile on the member record, all HOSTED# records including PROJECTS1, ART#, VERSION#, PIECE#, FILE_USAGE and ledger entries, request receipts and the Cognito record. Expiry on transient receipts is asynchronous. Audit access and retained backups when handling deletions.
- Project details are private and versioned to prevent overwriting a concurrent edit. Creation checks the active project count in the same conditional write. Community allows 1, Creator 10 and Workshop 30. Studio and the verified owner have no plan limit. The shared workshop record is excluded. The opt-in organization task uses the labels rate and global cap. It passes limited project metadata and up to 24 filenames to Luna. Reviewed labels can be copied into the project catalog. The local watch and connected profile behavior are described in the [workspace guide](../../README.md#connect-a-godot-game).
- The [email preferences link](https://propdragon.aethercode.com/studio?updates=1) selects the updates view after sign-in. Enrollment defaults to false and later sign-ins preserve the last explicit choice. The server records consent, UTC date and source on the existing member record. No campaigns are sent. Before mailing, select active opted-in members only, recheck consent at send time, provide one-click unsubscribe and synchronize suppressions. Keep addresses and delivery credentials out of the website.

## Model revision storage

The original model in ART# (or the previous ledger for a legacy creation) is v1. Subsequent snapshots use a separate VERSION# sort-key prefix per creation in the same member partition. Each records the bounded parts, version number, time, surface, optional note and any restoration source. A consistent descending query returns the newest version. History pages contain up to 20 stored revisions plus the original on the final page. Session identity selects the member partition and Desktop also requires installation proof.

Save and restore require the version currently open as a base. The transaction checks membership and conditionally inserts the next number. The history request accepts an optional after number to return only a newer head. The client can replay non-overlapping model fields once against this version. Overlapping edits and repeated races require a choice. A manual checkpoint can append an identical snapshot. Ordinary identical writes are rejected. Retries cannot replace an existing version. A restore copies a stored design into the next immutable revision. These operations bypass inference and metering. If delivery is interrupted, check history before retrying. Application rollback must preserve all version records.

Each optional work manifest references up to 240 immutable 256 KiB blocks under the same member partition. The server computes SHA-256 and accepts batches of eight. Upload transactions count new bytes against a 256 MiB member cap. Interrupted uploads count toward this limit and can be reused. Never expire referenced blocks. Every reference and length is checked before committing a revision. Clients verify each digest, decode and validate files before replacing linked local rows in one transaction. Older clients that omit work inherit the current manifest on edits. Restore selects the target manifest, including its absence on early versions. Do not record bodies or filenames in logs.

The template uses the project's pinned esbuild to keep the inline handler within the direct CloudFormation template size limit. Run `npm ci` at the repository root before building it.

## Provider access and deployment

The runtime role can read one SSM Standard SecureString at /prop-dragon/starter/openai. Retrieve the current version at invocation time. Use the project key only for inference. Keep it out of local env files, GitHub, deployment outputs, client configuration and logs. The shared OpenAI project retains its existing limits. See [key rotation](../../docs/key-rotation.md).

CI checks generated templates and model schemas offline. The deployment command for updates is `bash infra/starter/deploy.sh --no-execute-changeset` with EXPECTED_ACCOUNT and AWS_PROFILE set. Review the resulting CloudFormation change set before execution. It imports the enrolled installation public keys, proof table and Desktop client ID from the pilot stack. Never copy a private signing key. Keep the public starterUrl in the ignored connected Desktop identity and the same base URL in the public browser starter setting. Update the stack when installation enrollment changes.

## Verify and release

Run the tests from the Studio repository. The integration test requires an isolated DynamoDB Local container on loopback port 48181 and @aws-sdk/client-dynamodb on the Node module path. The test fixes the endpoint to localhost and uses dummy credentials. It never calls a model provider.

```sh
docker run --rm -d --name pd-starter-test -p 127.0.0.1:48181:8000 amazon/dynamodb-local -jar DynamoDBLocal.jar -inMemory -sharedDb
PD_LOCAL_DYNAMO=1 node --test infra/starter/*.test.cjs
docker stop pd-starter-test
node --test infra/{members,community,pilot}/*.test.cjs
node infra/starter/template.cjs > "$PRIVATE/starter-template.json"
```

Review a change set for prop-dragon-starter in us-east-1. Supply Pool and Members from the membership stack, Client from WebClient in the pilot stack and Catalog from the community stack. The initial Enabled parameter is no. Confirm anonymous POST is denied, IAM permissions and database schema match, and the offline browser checks in the pilot runbook pass. Set Enabled to yes after verification. Add Endpoint as starter to the public web configuration. Never embed credentials or personal identifiers in these settings.

To pause registration and generation, update Enabled to no. This also pauses current members' sign-in and preferences through this endpoint. Use support for urgent opt-outs. Check API Gateway errors, Lambda errors and throttles, the reservation counter and AWS billing. Avoid logging request bodies, tokens, identity claims and generated assets.
