# Review a model with Copper

Start the Workshop with `./gam up` and [configure a dedicated key](key-rotation.md) on the Docker host. Choose Beacon under **Assets** and select **Ask Copper** to discuss it or **Edit in Blender** from the dropdown for drafts. In the inspector choose **Copper → Blender review** to open current and earlier runs. The library’s **Copper** button opens the project conversation. Enter submits the action displayed in the composer. **Start edit** or **Start optimization** dispatches a metered model task directly. **Prepare task** copies a message back into the composer for editing before dispatch. A matching current benchmark is included when discussing a specific model. Click a notification to open the corresponding conversation or review. The manual 3D tools and local rendering fixtures work without OpenAI.

## Try a small change

1. Ask “Add a small domed amber badge above the control panel. Create a child bone named BadgeSocket under Base and bind the badge to it. Preserve Wave.” Choose one or two candidates and check the [estimate](metrics.md) before submitting.
2. Copper renders the original from the front and side in Blender. It plans edits from the images, measurements and brief. Each pass starts from the original. If a recipe fails validation, Copper can use the failure reason to correct it. A finished draft needs clear, unclipped views, structural checks and a passing OpenAI visual review. The request allows three passes total, including revisions.
3. Switch views and open **Review log**. For geometry or rig changes, expand **Blender verified** for triangle and joint changes, rigid bindings, region selections and any sampled joint drift. The worker reopens the editable file and reimports the exported GLB. Inspect direct references, which can miss runtime uses. Recent completed requests on the same source inform follow-ups.
4. Choose **Reject** or **Approve for export** for each finished candidate. Decisions are final for this run. Approval checks the original file, known uses and candidate hashes again. If a check fails, refresh the model and request a new review. Only approved files can be downloaded. The editable Blender copy starts from the imported GLB. It cannot recover construction history, constraints or other information lost before GLB export. Older GLB-only reviews offer just that format.
5. Open the download separately to verify materials, motion, contact, sockets and gameplay before considering installation. Prop Dragon keeps the game mounted read-only. No approval changes a game.

## Optimize from project chat

Type “Optimize Breaker” with your model's exact name. A direct request for one model changes the send button to **Optimize** with the name. Enter starts the task. **Ask only** sends an ordinary question without starting Blender. Questions, uncertain matches and additional instructions outside the supported phrasing stay in discussion. If a name is ambiguous, select the file before starting work. Only the submitted request can start work, never the text of a previous message or a provider response.

**Start optimization** from project chat runs the same pipeline with a custom brief. The task can use four local Blender passes, three metered visual reviews (nine in Council mode), one local Godot benchmark and one performance discussion. The [configured provider](providers.md) handles the written recommendation. Step budgets and any hosted credit reservations apply. Three current, distinct passing candidates are required for the benchmark. Check the bell or **Open review** to see progress, inspect matched views and decide on export. If the performance provider fails, the measured rankings remain available. Ask a follow-up about the named model after restoring the provider.

## Compare lower-poly versions

Select **Ask Copper → Optimize → Compare lower-poly versions** or **Copper → Optimize**. Add optional viewing priorities and choose **Generate reductions**. The controls show the estimate for up to three metered visual reviews. The notes guide review. They do not change the three geometry targets.

The app uses meshoptimizer locally, starting from the same source for each attempt. Detail targets 40% of the source triangle count, Balanced 15% and Distance 5%. The simplifier considers normals and UVs when present. It keeps the attributes of retained vertices, rebuilds compact index and vertex streams and copies embedded images unchanged. Seams and the error limit can prevent reaching a target. Repeated triangle counts are skipped. The active game stays read-only.

Use a single static indexed triangle primitive in a self-contained GLB with separate tightly packed float positions and optionally normals, tangents and one UV set. The limits are 900,000 vertices and 1.5 million triangles within the usual file size limit. Skins, animation, morph targets and complex layouts are excluded. Blender must confirm the expected vertex count, unique face count, mesh, materials and packed image inventory. The GLB count includes duplicate faces Blender may drop. An unexplained discrepancy stops the run.

- Click a render to drag the comparison wipe. Switch from front to three-quarter view. **Differences** shows silhouette changes in cyan and amplified color differences in amber. Tiny differences may reflect sampling and denoising. Outline change counts pixels covered in only one render, divided by all pixels covered in either, using a 50% alpha threshold. A 5% change or greater in either view blocks approval, as does a failed visual review.
- Geometry size counts the GLB vertex and index streams. Total GLB size also includes images and metadata. Neither measures GPU memory. Triangle reduction leaves the primitive and material count unchanged.
- Timings use Prop Dragon’s software preview renderer on the Docker host. Each profile warms up twice and reports medians of five runs. Raster time covers the textured triangle loop at 288 × 288. Preview time also covers parsing, transforms, texture decoding, downsampling and PNG encoding. Measurements vary with host load. Verify actual frame time, imported LODs and close-up appearance in a representative Godot scene before replacing assets.

## Current scope

Use self-contained GLBs up to 64 MiB. Sparse, compressed or unsupported data can prevent editing. A draft can contain up to eight operations. Give exact part names when possible. Very large inventories may omit parts from the planner’s context.

- **Add geometry.** Create boxes, ellipsoids, cylinders or cones using existing materials.
- **Reshape.** Move or resize a named mesh or one of its material regions. Each axis can scale from 0.5× to 2×. A region edit leaves shared boundary vertices in place and requires a mesh without shape keys.
- **Rig.** On a model with one armature, add a child bone or rigidly bind a new part to an existing or new bone. Existing bones and skin weights cannot be edited directly.
- **Finish and motion.** Adjust base color, metallic and roughness by material or playback rate from 0.5× to 2× for linear or step clips. Color multiplies an existing texture. Request uniform model scaling from 0.65× to 1.5× separately from geometry or rig changes.

The worker checks the requested changes, material and clip names, packed image count, joint hierarchy and sampled positions where available. Samples and stills cannot establish deformation quality, physical contact or gameplay performance. Freeform sculpting, new texture painting and arbitrary scripts are unsupported.

## Data and processing

A network-isolated Blender service sees the job volume, without credentials or game folders. The API sends OpenAI your brief, relevant model metadata and references, recent context from up to three reviews on this source, checks and front/side PNGs. It keeps the original GLB and Blender files local. Review images can still reveal unreleased art. Keep secrets out of names and requests. Only use projects you are authorized to process. SDK tracing is disabled and requests use `store: false`. Sound and Perform recordings stay in the browser.

PostgreSQL retains prompts, results, decisions and local usage. The `drafts` volume retains originals, intermediate files and outputs. Treat both as private and allow disk space for several copies per review. One review runs at a time across the installation. You can cancel in the review window. Submitted calls may incur charges. Restarting during a review interrupts it. Wait for completion before rotating keys or updating the app.

## Models and budget

Set optional values in the private `.local/compose.env`, then run `./gam refresh` with the stack already running. Use `./gam rotate-key` for credentials and `./gam key-status` for the local reminder date. The launcher ignores general-purpose keys and rotation dates in your shell.

| Setting | Default | Purpose |
| --- | --- | --- |
| `COPPER_AUTO_LABELS` | on | Set to off to prevent AI tagging on project open and rescan. |
| `COPPER_LABEL_MODEL` | `gpt-6-luna` | Categorize relative names in batches. |
| `COPPER_CHAT_MODEL` | `gpt-6.2-sol` | Discuss the selected asset. |
| `COPPER_PLAN_MODEL` | `gpt-6.3-astra` | Inspect the brief and propose recipes |
| `COPPER_REVIEW_MODEL` | `gpt-6.3-astra` | Compare matched renders and decide whether to revise |
| `COPPER_MONTHLY_USD` | `100` | Estimated spending allowance shared across projects per UTC month. Set to zero to stop paid calls. |
| `COPPER_TASK_USD` | `100000` | Maximum across all calls in a request, subject to the remaining project and shared allowances. |
| `COPPER_PROJECT_LIMITS` | Empty | Optional JSON map of project IDs to monthly USD limits. Unlisted projects use the shared limit. |

Only models with a rate entry in [the usage meter](../api/usage.ts) can run. See [Metrics](metrics.md) to configure limits and understand per-call reservations, reported usage and forecasts. A review may stop between passes if the allowance is exhausted.
