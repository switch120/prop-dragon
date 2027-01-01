# Review a model with Copper

Open Workshop in connected Desktop. Prop Dragon AI is ready with your account. A [personal key](key-rotation.md) is optional. Choose Beacon under **Models** and select **Ask Copper** to discuss it. In the drawer below the viewer, select **Blender review** for drafts and earlier runs. The library’s **Copper · Project chat** button opens the project conversation. Use **Model**, **Split** and **Chat** to resize the drawer. Shift+Enter inserts a new line. Enter submits the action displayed in the composer. **Start edit** or **Start optimization** dispatches a metered model task directly. **Prepare task** copies a message back into the composer for editing before dispatch. A matching current benchmark is included when discussing a specific model. Click a notification to open the corresponding conversation or review. The manual 3D tools and local rendering fixtures work without OpenAI.

If the game slowed down during play, start with the [Desktop playthrough review](copper-check-handoff.md#review-a-playthrough). Copper can compare similar launches and suggest where to investigate before you change a model.

## Try a small change

1. Ask “Add a small domed amber badge above the control panel. Create a child bone named BadgeSocket under Base and bind the badge to it. Preserve Wave.” Choose one or two candidates and check the [estimate](metrics.md) before submitting.
2. Copper renders the original from the front and side in Blender. It plans edits from the images, measurements and brief. Each pass starts from the original. If a recipe fails validation, Copper can use the failure reason to correct it. A finished draft needs clear, unclipped views, structural checks and a passing OpenAI visual review. The request allows three passes total, including revisions.
3. Switch views and open **Review log**. For geometry or rig changes, expand **Blender verified** for triangle and joint changes, rigid bindings, region selections and any sampled joint drift. The worker reopens the editable file and reimports the exported GLB. Inspect direct references, which can miss runtime uses. Recent completed requests on the same source inform follow-ups.
4. Choose **Reject** or **Approve for export** for each finished candidate. Decisions are final for this run. Approval checks the original file, known uses and candidate hashes again. If a check fails, refresh the model and request a new review. Only approved files can be downloaded. The editable Blender copy starts from the imported GLB. It cannot recover construction history, constraints or other information lost before GLB export. Older GLB-only reviews offer just that format.
5. Open the download separately to verify materials, motion, contact, sockets and gameplay before considering installation. Export approval leaves game files untouched.

## Optimize from project chat

Type “Optimize Breaker” with your model's exact name. A direct request for one model changes the send button to **Optimize** with the name. Enter starts the task. **Ask only** sends an ordinary question without starting Blender. Questions, uncertain matches and additional instructions outside the supported phrasing stay in discussion. If a name is ambiguous, select the file before starting work. Only the submitted request can start work, never the text of a previous message or a provider response.

**Start optimization** from project chat runs the same pipeline with a custom brief. The task can use four local Blender passes, three metered visual reviews (nine in Council mode), one local Godot benchmark and one performance discussion. The [configured provider](providers.md) handles the written recommendation. Step budgets and any hosted credit reservations apply. Three current, distinct passing candidates are required for the benchmark. Check the bell or **Open review** to see progress, inspect matched views and decide on export. If the performance provider fails, the measured rankings remain available. Ask a follow-up about the named model after restoring the provider.

## Compare lower-poly versions

Select **Optimize** from the Copper conversation menu, then **Compare lower-poly versions**. Add optional viewing priorities and choose **Generate reductions**. The controls show the estimate for up to three metered visual reviews. The notes guide review. They do not change the three geometry targets.

The app uses meshoptimizer locally, starting from the same source for each attempt. Detail targets 40% of the source triangle count, Balanced 15% and Distance 5%. The simplifier considers normals and UVs when present. It keeps the attributes of retained vertices, rebuilds compact index and vertex streams and copies embedded images unchanged. Seams and the error limit can prevent reaching a target. Repeated triangle counts are skipped. The active game stays read-only.

Use a single static indexed triangle primitive in a self-contained GLB with separate tightly packed float positions and optionally normals, tangents and one UV set. The limits are 900,000 vertices and 1.5 million triangles within the usual file size limit. Skins, animation, morph targets and complex layouts are excluded. Blender must confirm the expected vertex count, unique face count, mesh, materials and packed image inventory. The GLB count includes duplicate faces Blender may drop. An unexplained discrepancy stops the run.

**Visual check** runs locally for each reduction, outside the timing samples. Open the check under the model to inspect the measured changes. The [regression screen](../api/optimization-check.ts) uses matched, unlit views from the front, back and two elevated angles. Both sides share a projection so a shift or a change in scale remains visible. It compares the overlap separately from the outline. A failed or incomplete screen blocks approval and skips the metered artist review for that take. Passing still requires Blender checks, artist review and the maker’s decision.

- **Rendered appearance.** At 288 × 288, the checker samples embedded base color with textures up to 512 pixels across. It averages over matching 3 × 3 neighborhoods. A strong change means at least 28 levels of mean absolute RGB error on a 0–255 scale. Hold if any view reaches 8% strongly changed overlapping pixels, 12 levels average error or 5% silhouette difference. At least two usable views are required. Transparency uses the alpha cutoff, approximating blended surfaces at half opacity.
- **UV mapping.** Measure texture-coordinate distance per unit of mesh length and weight by triangle area. For each primitive, compare both meshes against four times the source’s area-weighted 95th percentile. Hold if the area subject to extreme stretching or collapsed UVs grows by three percentage points. A long UV edge alone can be legitimate. Untextured assets without UVs skip only this test. Missing, malformed or unsupported evidence requires manual review.
- **Small marks.** Look for the densest 16 × 16 patch of overlapping surfaces whose mean absolute RGB change reaches 55 levels per pixel. Six such pixels trigger a 4× render of both models with textures up to 1,024 pixels across. Hold if at least 4% of the central 64 × 64 patch changes by that amount. Only the strongest site gets a close-up.
- **Materials.** Compare the sole used material or match unique names and verify the primitive bindings. An ambiguous match needs review. Report changes to alpha mode, effective alpha factor and mask cutoff, normal strength and base-color image reuse, roughness and metallic factors. Hold if the mode changes, a material becomes invisible, normals are disabled or reversed, or the base-color image takes over a normal slot. An intentional edit can explain a hold. It cannot clear it.
- **Normal maps.** Compare decoded maps at unit strength under four low-angle lights, independently of authored strength. Hold on a peak response change of at least 32 levels in 8% of samples, a mean peak change of 12 levels, or a drop below 15% of the original lateral relief when that relief started at 2% or more. Also hold if signed responses to opposing lights reverse on X or Y (correlation ≤ −0.90 and standard deviation ≥ 3 levels on both sides). A change of file format alone does not trigger a hold.
- **Limits.** These are provisional checks for unchanged texture layouts. Map measurements include texels outside visible faces. Check occluded details, lighting on the mesh, seams, motion and target-device behavior separately. A static pass cannot certify a new atlas or an animation.

- Click a render to drag the comparison wipe. Switch from front to three-quarter view. **Differences** shows silhouette changes in cyan and amplified color differences in amber. Tiny differences may reflect sampling and denoising. Outline change counts pixels covered in only one render, divided by all pixels covered in either, using a 50% alpha threshold. A 5% change or greater in either view blocks approval, as does a failed visual review.
- Geometry size counts the GLB vertex and index streams. Total GLB size also includes images and metadata. Neither measures GPU memory. Triangle reduction leaves the primitive and material count unchanged.
- Timings use Prop Dragon’s software preview renderer on this Mac. Each profile warms up twice and reports medians of five runs. Raster time covers the textured triangle loop at 288 × 288. Preview time also covers parsing, transforms, texture decoding, downsampling and PNG encoding. Measurements vary with host load. Verify actual frame time, imported LODs and close-up appearance in a representative Godot scene before replacing assets.

## Current scope

Use self-contained GLBs up to 64 MiB. Sparse, compressed or unsupported data can prevent editing. A draft can contain up to eight operations. Give exact part names when possible. Very large inventories may omit parts from the planner’s context.

- **Add geometry.** Create boxes, ellipsoids, cylinders or cones using existing materials.
- **Reshape.** Move or resize a named mesh or one of its material regions. Each axis can scale from 0.5× to 2×. A region edit leaves shared boundary vertices in place and requires a mesh without shape keys.
- **Rig.** On a model with one armature, add a child bone or rigidly bind a new part to an existing or new bone. Existing bones and skin weights cannot be edited directly.
- **Finish and motion.** Adjust base color, metallic and roughness by material or playback rate from 0.5× to 2× for linear or step clips. Color multiplies an existing texture. Request uniform model scaling from 0.65× to 1.5× separately from geometry or rig changes.

The worker checks the requested changes, material and clip names, packed image count, joint hierarchy and sampled positions where available. Samples and stills cannot establish deformation quality, physical contact or gameplay performance. Freeform sculpting, new texture painting and arbitrary scripts are unsupported.

## Data and processing

The native Blender process receives a staged copy of the asset in a network-restricted sandbox. The API sends OpenAI your brief, relevant model metadata and references, recent context from up to three reviews on this source, checks and front/side PNGs. It keeps the original GLB and Blender files local. Review images can still reveal unreleased art. Keep secrets out of names and requests. Only use projects you are authorized to process. SDK tracing is disabled and requests use `store: false`. Sound and Perform recordings stay in the browser.

PostgreSQL retains prompts, results, decisions and local usage. The native profile’s `jobs` directory retains originals, intermediate files and outputs. Treat both as private and allow disk space for several copies per review. One review runs at a time across the installation. You can cancel in the review window. Submitted calls may incur charges. Restarting during a review interrupts it. Wait for completion before rotating keys or updating the app.

## Models and budget

Set optional values in the private `providers.env` in the [native profile](desktop.md), then restart the studio. Use `./gam rotate-key` for credentials and `./gam key-status` for the local reminder date. The launcher ignores general-purpose keys and rotation dates in your shell.

| Setting | Default | Purpose |
| --- | --- | --- |
| `COPPER_LABEL_MODEL` | `gpt-6-luna` | Categorize relative names in batches. |
| `COPPER_CHAT_MODEL` | `gpt-6.2-sol` | Discuss the selected asset. |
| `COPPER_PLAN_MODEL` | `gpt-6.3-astra` | Inspect the brief and propose recipes |
| `COPPER_REVIEW_MODEL` | `gpt-6.3-astra` | Compare matched renders and decide whether to revise |
| `COPPER_MONTHLY_USD` | `100` | Estimated spending allowance shared across projects per UTC month. Set to zero to stop paid calls. |
| `COPPER_TASK_USD` | `100000` | Maximum across all calls in a request, subject to the remaining project and shared allowances. |
| `COPPER_PROJECT_LIMITS` | Empty | Optional JSON map of project IDs to monthly USD limits. Unlisted projects use the shared limit. |

Only models with a rate entry in [the usage meter](../api/usage.ts) can run. See [personal spending controls](metrics.md) to configure limits and understand per-call reservations, reported usage and forecasts. A review may stop between passes if the allowance is exhausted.
