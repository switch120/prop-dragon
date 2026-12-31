# Community library decision

## Playable games

Community opens on Games. **Sterling’s First Flight** is a free adventure above the reusable shelf. Light three braziers, counter the bell keeper and ride the wind to the bell. The showcase uses local artwork, rendered character frames and sound effects. It costs no credits and stores no progress. The Copper model, rig and original Godot project stay private. Aethercode reserves the mascot and its rendered images.

Fly as Sterling, Copper’s brother. Choose **Play as Copper** for a guest flight. Select **Godot ZIP** beside Sterling for a separate, editable version of the same island. Unzip, import `project.godot` in Godot 4.8 and press F5. The ZIP includes the reusable silver dragon in `art/sterling.glb`, the island scripts, scenery and sounds. Change the wing beat in `scripts/sterling.gd`. Edit the island directly in Godot. For the dragon alone, choose **Download GLB** or search the Model catalog for **Sterling**. The same rig includes Perch, Bound and Soar animation clips.

Aethercode created Sterling from its own character artwork using a paid Meshy API generation. [Meshy’s ownership guidance](https://help.meshy.ai/en/articles/16102098-can-i-use-meshy-assets-commercially) covers distribution of API outputs. Aethercode optimized, rigged and animated this model and permits reuse under the terms in the starter. The standalone GLB and the one in the ZIP are identical. This permission applies to Sterling only and does not extend to Copper.

Under **Game foundations**, choose from 22 first-party projects in nine categories. Play runs inside the detail view, Customize a private copy opens a free preview that uses a cloud project slot only when saved to Cloud and Download Godot ZIP includes the project, source, art, sound effects and credits. Use the individual GLB, SVG, PNG or WAV downloads to take just one part. Desktop forks start locally. No sharing step is part of a fork.

The [22 Foundations 3.0 games](foundations.md#foundations-30) include an open world under Adventure and two **2.5D** games. Move through the sun door in Embervault or walk right along the pier in Tidebreak to progress. For the other 19, win the opening and press E for the next stage. See the [stage playtest](foundations.md#stage-two-playtest) for controls and alternative paths.

Each card shows a staged view of the game's own characters, props and terrain. Select a title to see the first objective. **Play** shows the actual starting camera and controls. Stop to return to the same selection. Use the genre filters to narrow the shelf or **All 22** to browse again.

To reproduce the cover art locally with Playwright, Chromium, esbuild and sharp installed, run `node scripts/render-starter-covers.cjs .local/covers`. Use a fresh output directory. Set `PW_CHROMIUM` to select a local Chromium executable. Check the results at card size and full size before replacing the WebP files in `ui/games`. The renderer uses bundled starter inputs only.

A browser can tell Studio when it requested a download. Only the browser knows whether it saved the file. If it is missing, use the filename in the download notice to try again, or use **Save Link As** in the browser.

| Type | First starter | Second starter |
| --- | --- | --- |
| 2.5D | Embervault · break spires and collect sun sigils | Tidebreak · fight in depth and clear the wharf |
| Adventure | Lantern Trail · explore two caves and restore a ferry | Cloudwake Run · fly through hoops in sequence, hold Space to boost |
| Platformer | Star Chase · time jumps by hand | Clockwork Canopy · steer the bouncing finch, hold Space for a low jump |
| RPG | Midnight Strays · lead each stray home | Maple Post · carry two letters per trip |
| Shooter | Petal Patrol · track moving beetles within 14 m | Reactor Rush · approach within 8 m before firing |
| Simulation | Copper Outpost · choose any dock | Beacon Bay · build a lighthouse chain in order |
| Puzzle | Prismwake · turn mirrors to light a gem | Bramble Burrow · push acorns into pots |
| Strategy | Cloud Corsairs · claim islands before the pirates | Batter Brigade · time volleys and defend at midnight |
| Survival | Kindlefall · carry firewood and choose a shelter site | Midnight Trench · bring pearls to the diving bell |

Survival also includes **Cinder Mile**. Steer a salvage truck through burning barricades, ration fuel and reach the refuge. The reusable parts are Hauler, Floodlight, Fuel can and Barricade.

The 2.5D games each have six reusable character, action and object PNGs. Puzzle, Strategy and Survival starters each use four transparent PNGs. Download them individually from the game detail. The Godot ZIP also includes the painted setting, award, sound effects and an editable controller. These illustrations stay the same across palettes. The selected palette changes the scene lighting. Part IDs combine the scenario and role. The fourth PNG can be a hazard, scenery or a bonus.

Three featured starters add a fourth reusable model to their three gameplay parts. The landscape contains the placed scenery, while `assets/scenery.glb` is a standalone prop for other scenes. Its individual download has the same bytes and credit ID. These models and environments are built into the clients. No member data or model call is needed.

| Starter | What makes it different | Reusable models |
| --- | --- | --- |
| Sunspoke Rally | Desert drive with eight seconds earned per scarab | Sunrunner, Temple, Scarab, Mesa |
| Lilylight | Leap across a pond, call a tadpole and walk it home | Frog, Lotus, Tadpole, Irises |
| Umbra Station | Aim within eight metres on a lunar deck. A miss costs three seconds | Prospector, Repeater, Sentry, Satellite |

The ten earlier scenario kits add original first-party mesh and sprite designs. IDs use the game palette and the part name, for example <code>pd-v2-snow-biplane</code>. The manifest records each ID and digest. The scenery is generated per layout. An optional scenario field is restricted to a known version 2 game and its matching mode. Switching to Puzzle, Strategy or Survival opens its first starter. Use Starter to choose a different ruleset. Undo restores the previous scenario. A saved fork contains the recipe and project description, without the Copper request or an attached project folder.

## Invite-only beta

In catalog mode, active invited members can open Community → Model catalog → Game assets or Wildlife. The Godot scenes filter includes Manor hearth. Downloads are for private review while clearance is pending. Keep the version hashes and credits with each copy for reconciliation. Member profiles, social activity and publishing remain paused. The following describes the wider pilot when enabled.

## Foundation stock

The bundled catalog retains 64 original Foundation parts and adds 64 version 2 parts. Each set has ten model designs and six sprites in four palettes. With the eleven shared extras the inventory has 139 entries. The active recipe chooses the matching set, so the Library shows one set per theme. Downloaded parts keep their versioned IDs. Local scenery travels in the game ZIP. Member projects, Copper renders and hosted wildlife are separate from this collection.

## Member pilot · December 2026

**Community → Model catalog** is the same screen on connected Desktop and Web Studio. Offline Studio includes the first-party collection without member actions. These assets ship with the app, so only use work approved for unrestricted client delivery. **Library** remains the earlier starter, sound and animation library. **Prepare to share** creates private credit drafts. It does not publish them.

- **Profile.** Create a separate alias, icon and optional bio. Membership, account email, Studio profile and project names do not become a member portfolio. Follow creators from their profile. Remove listings before removing a profile.
- **Share.** Choose a starter or combine two models. Select a title, finish and visibility. The default is showcase. Explicit permission for reuse lets members keep and adapt copies for games with attribution. Private saves and follow selections stay with the viewer. Likes, followers and copies display as totals. Refresh to load new activity.
- **Original work.** A user-selected static GLB can be converted on the device into a bounded triangle and color copy. The source file is limited to 8 MiB and 9,000 triangles. Textures, animations, rigs, arbitrary metadata, external references and scripts are outside this path. The uploaded derivative and small preview remain pending until the owner reviews the geometry and approves it. Self-approval is blocked. Do not use this conversion for files carrying required identifiers or external licenses. Hosted copies share the monthly allowance described below. Local starters stay available to everyone.
- **Use.** Choose **Get a copy** on reusable member work. **Open in Models** adds the result to the selected project’s temporary preview library. It does not write into a registered game or sync a project file. **GLB + credits** saves a local ZIP. **Download Godot project** generates an independent game with the selected model in the objective slot. Platform mode includes a PNG sprite and source GLB. A compatible current foundation supplies the layout, otherwise the selected mode uses its default recipe. Recipe remixes retain up to eight generations of source credit. Member file downloads can be edited externally. They cannot be republished via the starter remix control.
- **Withdrawal.** The server removes the listing, preview and model from distribution. Independent copies already held by recipients remain usable. Private grant and delivery records, attribution on published descendants, and withdrawal evidence persist. Withdrawal is not account erasure. No automatic rights are granted by sign-in, likes, saved models, game scans, local drafts or renders.

### Game assets and Godot projects

**Community → Model catalog → Game assets** contains 103 originals. The [inventory](../shared/field.json) pins their file hashes, evidence, attribution and source paths. Browse eight GLBs, play 85 WAVs and inspect ten PNGs. The 32 clips stay embedded in their rigs. Open **Godot scenes** to download one of 18 projects. Extract the ZIP and open project.godot in Godot 4.7. Run with F5, press Space to interact and drag to orbit.

The two clients package the same [project scripts](../shared/scenes) with the selected assets, credits and provenance. Five projects adapt game builders. Five more demonstrate materials, woodland, footsteps, a drone and scanner effects. Eight use the approved model exports. The adapted examples use independent geometry helpers and controls. No game checkout, remote provider or plugin is required to run the examples. Model-containing exports share the model allowance below. Sounds and textures are included without using a model slot.

Run `python3 scripts/pilot-field.py <grove-root> <zed-root>` to check the approved files. The explicit `--upload-pilot` mode requires EXPECTED_ACCOUNT and a signed-in AWS profile. It only writes missing content-addressed objects in private, versioned storage and verifies each stored checksum. Larger PNGs travel in verified parts. The unmetered resource endpoint only accepts approved sound and image part hashes. For isolated testing, `node scripts/check-field.cjs <private-scratch-directory> <grove-root> <zed-root>` assembles project inputs. Run Godot import and [the scene exercise](../scripts/test-scene.gd) on scratch copies in the offline Godot container.

### Private optimization reviews

Select a registered game on Desktop and open **Feedback → Optimizations**. Start with the largest triangle reductions. Compare silhouettes, surface detail, playback, deforming joints, attachments and collisions on target hardware before replacing anything. **Prefer A**, **Prefer B** and **Keep flagged** save only local feedback. A flag marks a reviewed pair that needs more work. A note alone leaves an undecided pair unreviewed. **Export decisions** previews the visible rows by default. Choose **Full batch** for all rows. Private notes are excluded unless explicitly included. **Download JSON** checks the selected files again and saves a local report with the workspace, paths, hashes and choices. It contains no models. No choice writes back to either game.

Each native profile holds private review folders under `optimizations/<registered-project-id>/`. In Web Studio, choose **Review a folder** beside **Compare a copy** or use **Feedback → Optimizations → Open optimization folder**. Workshop needs no project slot. To recover saved choices, reopen the same prepared folder on this device under the original account and workspace. A connected project and Workshop have separate histories. If a check fails, reopen a corrected folder. Previous choices remain saved. The browser verifies local snapshots and keeps its own decisions. The Desktop viewer checks the live registered source, including the external maps of a packed original. Neither client shares these pairs with the community. Avoid copying the private review set to a public folder.

The [copy optimizer](../tools/optimize-copies/optimize.mjs) uses the [same automatic visual checks](copper.md) as Copper Optimize. Build the API with the installed root dependencies, then install the separate tool dependencies and run a private batch.

```sh
npm run build:api
npm ci --prefix tools/optimize-copies
node --test tools/optimize-copies/simplify.test.mjs
node tools/optimize-copies/optimize.mjs GAME_ROOT PRIVATE_MANIFEST EMPTY_OUTPUT
```

The manifest is an array of records with file, source SHA-256 and name. Each geometry attempt starts with the original. Preserve UV seams, normals and UV coordinates. Try smaller maps before further reducing the geometry. Skinned and morph targets require a specialist for changes to their geometry. A texture-only pass may preserve those meshes. The target is 4,000,000 bytes. A budget miss is preferable to dropping seams.

Each completed screen produces a digest-bound `.checks.json` report. A held or unscorable copy stays out of the output index. A repeat source in an existing index is skipped with a nonzero exit. Use a new empty output folder for rechecks. Review the evidence before staging any private Desktop pair. Keep superseded binaries by digest for comparison, and keep maker preferences associated with the original pair. No approval, project installation or distribution rights are implied.

### Wildlife pilot and free downloads

Choose **Community → Model catalog → Wildlife** on Desktop or Web Studio. Filter by group, name or clip, then open a card to inspect its provenance and animations before using a download. **Get a copy** loads the intact GLB with its textures, skeleton and animation tracks. Play a clip or turn on the rig overlay. **Download GLB + credits** saves the original, credit and provenance together in a ZIP. **Open in Models** previews a temporary copy. The source game remains read-only.

No asset price or Agent or Render credits apply. Free Community accounts can claim five new hosted model versions per UTC calendar month across wildlife and reusable member listings. Repeat copies of the same version stay free across clients and months. Authors can retrieve their own work. Creator, Workshop, Studio and the verified owner have unlimited downloads. Browsing previews, using the offline collection and failed original integrity checks consume no allowance. A verified delivery counts when the server grants the copy, even if the connection breaks. Reopen it to retry.

The [manifest](../shared/wildlife.json) identifies 40 Gumleaf Grove exports with 224 named animation clips. It records the original names, scene names, hashes, joint counts, source statement and pilot terms. The creator confirmed team or paid Meshy origin for the set. This statement does not assign an unverified provider to each model. Only previews and metadata ship with the app. Each signed-in request checks active membership and the exact allowed version, then verifies length and SHA-256 before granting a copy.

Run `python3 scripts/pilot-wildlife.py <path-to-assets/models>` against the approved source tree to verify every GLB without writing to it. Only for a pilot release, set `AWS_PROFILE` and `EXPECTED_ACCOUNT` and append `--upload-pilot` to provision missing objects. The script checks the account, public access block and versioning and verifies remote hashes. Keep the originals outside Git and static hosting.

#### Before public launch

- [ ] **Recheck distribution rights for every version before leaving pilot.** Match each export to team records or the provider job, plan at generation, input permissions and applicable terms. Check Meshy conditions on competing tools, distribution of editable files, required identifiers and attribution, including any changes since generation. Obtain written clarification where needed. Keep receipts private and withhold any unresolved files.
- [ ] Confirm that the proposed credit, game adaptation and standalone redistribution terms cover the rig, clips, textures and original geometry. Review free and paid access together even though downloads have no asset fee. Confirm the pilot allowance before publishing launch pricing.
- [ ] Test withdrawal and takedown for a hosted original. Remove the version from server distribution, retire the preview and document how affected members will be notified.

### Catalog and verification

The five groups in [collection.ts](../ui/collection.ts) each contain twelve models. Do not reorder or repurpose a published ID. Version the format before changing an existing recipe’s meaning. [Source records](../shared/heritage/sources.json) cover 17 first-party GLBs from Gumleaf Grove and three procedural Prop Dragon surfaces. The first-party animal meshes come from the original builders, separate from the later Meshy variants. The other 43 designs are assembled in [collection-art.ts](../ui/collection-art.ts).

Twelve designs use Fir, Slab or Plaster. The [material generator](../scripts/heritage-surfaces.cjs) creates wood grain, stone and lime plaster from seeded noise without reading source images. Each surface record pins the generator file and the 256 × 256 sRGB pixels by SHA-256. Run `node scripts/collect-heritage.cjs --surfaces` to rebuild just those three maps. Run `node --test tests/heritage-surfaces.test.cjs` to check reproducibility and compare the recorded source and payload hashes with hosted asset versions. The comparison detects exact matches only.

Run `node scripts/check-collection.cjs` with Playwright and a Chromium browser available. Set `PW_CHROMIUM` to select an executable. Set `PD_PACK_DIR` for the GLBs, 2D sprites and example projects and `PD_SHEET` for the preview sheet. Use `--refresh` to regenerate the embedded WebP previews only after reviewing intentional changes. The separate `npm run community:catalog` command checks the older library. Refreshing the approved GLBs and surfaces is a private maintainer action via `node scripts/collect-heritage.cjs <grove-root>`. A normal checkout needs no game project.

### Service and limits

The [Starter service](../infra/starter/social.cjs) handles the signed Desktop and authenticated web requests. The [Community stack](../infra/community/README.md) still owns the private catalog table, generation preferences and usage routes. Member browsing filters for active memberships. The owner alone receives moderation controls. Signals are per-account, grants are per-version and each member’s first receipt increments that model's copy count once. A recipe digest identifies its parameters. The file digest identifies the export bytes. Starter combinations can be reconstructed from the installed library. Showcase restricts the copy action and does not provide asset DRM.

This is a small beta. The service reads metadata before paginating previews in batches of twelve. Limits of 24 listings per creator and 240 overall are admission checks, not transactional global quotas. Plan an indexed feed and pagination of private edges before expanding. Define review coverage, escalation, takedown, abuse limits, evidence retention, account deletion and support for provider-specific license terms before wider release. Test against isolated DynamoDB with the two-identity Starter suite. Use first-party test recipes for live checks, then remove likes, saves, follows, listings and profiles.

**Future hosted generation.** A member who chooses standard hosted generation and accepts the contributor agreement once can have future eligible originals reused by default. Another member may receive those editable files without seeing a public listing or the original prompt. A private project, private request or account privacy setting takes priority. Public credit and listing require a separate decision for each version. See the [eligibility rules, proposed copy and launch checks](generated-assets.md).

## Reuse before generation

**Community → Library** combines built-in Copper props, foundation parts, sounds and Studio templates. Search locally, change palettes, play a cue or download a copy. **Try in foundation** previews the selected starter and palette in the current compatible foundation. Other slots keep their fitted choices. If a different game type is required, Studio opens a new preview. Nothing changes until you save. These options work offline.

In **Copper Cloud** and **Concepts**, a matching word in a new brief can surface a free model before generation. Matching uses names from the built-in catalog on this device. Check the silhouette and palette before choosing a suggestion. An exact repeat of a standalone brief also links to the saved concept in this project. Open earlier mesh versions above **Build 3D** before paying for another build. A click on Generate always requests new work.

**Community → My renders** opens the connected project's private Concepts gallery. Only successful images and meshes appear. Open a JPEG, orbit the standard Copper mesh, download a GLB or prepare a private contribution draft. **Try as foundation pilot** fits a copy to the base and heading of a visible 3D pilot. It uses the active adventure, RPG or simulation settings where available, otherwise an adventure preview. Download a Godot ZIP to keep that copy. This preview never writes the private mesh into a shared starter, saved recipe, attached folder or game. The pilot is static. For a weathered finish or different geometry settings, use Concepts. Quick shape studies remain in Creations.

## Growing the included catalog

Run `npm run community:catalog` from the repository root. It renders the in-house presets, starter models and sprites in each palette, the three WAV effects, reusable joint plans and motion keys. The first inventory contains 43 GLBs, 24 SVGs, three WAVs, two rig plans and three motion templates. Beacon is a packaged Workshop example and Custom is a blank rig tool. Neither is counted. Layout-specific landscape and terrain stay with their kit.

- Inputs are the explicitly named first-party modules in [the builder](../scripts/community-catalog.cjs). Add generic work there or to the underlying starter generators after source and rights review. Never point the build at a member workspace, provider cache or scan folder.
- The offline output is `dist/community/catalog.json` plus files under `objects/`. The companion `Prop-Dragon-Starters.zip` uses readable filenames, matching manifest paths and credits for local review. Use the manifest as the inventory. Each entry has a stable ID, a SHA-256 content version, a kind, a byte count and a relative object path. Identical bytes share a file. Keep previous releases for projects pinned to previous versions. Generated files stay out of source control. This command makes no network requests or cloud changes.
- Web builds render the three Copper presets from fixed palettes. For procedural parts the browser uses the same generators as the inventory, caching the bundled slot bytes by versioned ID for the session. The Godot ZIP includes source IDs and actual file hashes in `foundation.json` and a readable `CREDITS.txt`. Generated scenery and private pilot copies are labeled separately.
- Before merging, compare catalog entries by ID and digest, update expected coverage and verify at least one actual download against its project copy. An incompatible replacement needs a new ID and a migration plan for old recipes. CI exercises every starter fit, checks file digests and builds the inventory. The PR template asks about reuse and privacy for future asset work.

## Local package preview

Under **Community → Prepare to share**, select an asset, optional attachments and a creator or studio byline. **Save private draft** stores a credit record on this device. **Export credits** in Private drafts downloads that record for review. It contains no asset files. A typed signature is a byline, with no identity verification.

Browser previews, Web Studio and linked folders read the selected model directly from this device. Native project exports use the local catalog. Use **Export local ZIP** in the preparation form to inspect a package after confirming permission. This separate action includes the selected original GLB or sounds, opted-in trigger text, joint plans, rotation keys, credits and a per-file SHA-256 manifest. A GLB carries its embedded meshes, rig, clips, materials, textures and any author metadata. External dependencies remain outside the ZIP. Audio can contain speech or metadata. Review the actual files and list each source and license in the credit notes. Raw performance footage, rig reference images, private directions and chats stay out. An unfitted video needs saved rotation keys before it can join a package. The local preview supports 128 MiB of assets per package and does not publish or import third-party archives.

## What other members could receive after launch

| Creator choice | Service behavior |
| --- | --- |
| Bring a file, record a performance or derive work from either | Private by default, even after AI editing. If a cloud task requires a file, disclose the destination, purpose and deletion deadline before upload. Restrict temporary results and cache hits to the same owner and project. A contribution requires a separate rights review. |
| Generate a new original using a cleared hosted plan | With the member’s current agreement in place, default to unlisted member reuse after review. A new text brief must stand on its own, with no project context or private references. Without clearance, keep the result private. |
| Generate privately | Keep the output private even under a standing contributor agreement. Turning off **Always keep generated assets private** cannot restore an earlier grant. |
| List on Community | After reuse approval, also show the chosen byline, description, previews and license in the member catalog. Provide a pseudonym option where the license permits it. Keep email and account identifiers private. |

Never infer a grant from a login, membership plan, local scan, generated output, marketing preference or acceptance of revised general terms. A cache hit across owners can distribute a copy. Review [US copyright law §106](https://www.copyright.gov/title17/92chap1.html#106) with counsel before enabling it.

**Proposed confirmation for legal review**

> I have permission to share each selected file. Prop Dragon may store it, make previews and deliver this version to other members under the license shown here. Members can download the selected files and use them in commercial games as that license allows. Removing the listing stops future downloads after outstanding links expire. It cannot recall existing copies.

Show a component checklist, total bytes, attribution preview and full license before confirmation. Explain modification, standalone redistribution, commercial use, downstream game distribution, removal, existing grants and any hosting or sublicensing rights. Record the exact disclosure and license versions. Exclude training, private prompts, chat history, project paths, raw performances, voice tracks, reference photos and source footage by default. Require separate review for identifiable people, minors, commissioned work, purchased packs and confidential projects.

## Reuse has to survive a change of project

- Build a versioned manifest for the model, textures, embedded clips, rig, linked sounds and their trigger context. Require a rights record for each component. If one is missing, omit the component where separable or block the package. A game-use license may prohibit giving out a raw file.
- Record title, creator, public credit, rights holder, source URL and ID, retrieval date, license URL and version, changes, parent versions and evidence. For original or generated work add the tool, provider terms version, human contributions and clearance status. Keep receipts and releases private. Treat the byline as a contributor claim and verify authorship separately. The [US Copyright Office](https://www.copyright.gov/newsnet/2025/1060.html) distinguishes creative human contributions from prompting alone.
- Keep [Openverse discovery](sound-studio.md#optional-openverse-discovery) available. Its [terms](https://docs.openverse.org/terms_of_service) prohibit scraping and require independent verification. Check the source and [Freesound portal terms](https://freesound.org/help/tos_web/) before commercial access or mirroring. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) leaves privacy, publicity and trademark questions open. For [CC BY](https://creativecommons.org/licenses/by/4.0/), preserve attribution, license and modification notices. Only accept licenses compatible with the actual distribution terms.
- On **Add to project**, pin the approved version and include machine-readable provenance and a human-readable credits file. Use the same local application controls as Studio. Offer updates explicitly. Never silently replace an asset in a game.

## AWS design

The existing [Google and Cognito sign-in](../infra/identity/README.md) and [member API](../infra/members/README.md) remain in `us-east-1`. DynamoDB holds membership, plan, profile and marketing consent keyed by Cognito `sub`. The Community service has its own HTTP API, Lambda roles and throughput limits. It reads the existing member row in a transaction. Layout, device paths and private projects stay local. Desktop PostgreSQL still serves local projects.

### Why DynamoDB fits the pilot

The predictable operations are “get my privacy setting”, “is this exact version cleared?” and “list this owner’s work or recent approved items of this type”. They have known keys. A [transaction across both tables](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html) can prevent registration when a member is suspended or a permission changes mid-request. Privacy and pilot usage are exposed now. Keep expensive searches off this path. Do not put entire dependency trees or histories into one item.

**Where it gets awkward.** “Which games imported any of these 200 sounds under a superseded license?” is a join across versions, permissions and receipts. If these questions become regular moderation work, add a PostgreSQL reporting and search database. If queries about arbitrary combinations of tags, licenses and dependencies become the main workload before launch, put those catalog queries in PostgreSQL from the start. [DynamoDB filters run after a read](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Query.FilterExpression.html). Treat repeated scans, proliferating indexes and large reads that return few items as signals to change the design.

**Migration path.** Keep object keys, asset IDs, digests, grant revisions and manifests independent of physical table keys. Hide storage behind the API. Use [full and incremental exports to private S3](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/S3DataExport.HowItWorks.html) to populate SQL tables, reconcile counts and version digests, then compare results during a period of parallel reads. Keep one writer for permissions. A derived search result must always pass live authorization. An export still needs transformation, testing and a cutover plan. No SQL service or export job runs today.

### Catalog design as delivery comes online

| Record | Storage and lookup |
| --- | --- |
| Asset and immutable version | Separate on-demand DynamoDB catalog table keyed by asset ID and version. Include kind, owner, review state, approved manifest digest and private object references. Keep binaries and large manifests in private S3. [DynamoDB limits items to 400 KB](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html). |
| Browse and import | Index approved listings by kind, tag and date, and drafts by owner. Page results. Maintain dependency and reverse dependency links for withdrawal. Bind imports to version, member and license receipt. |
| Rights and moderation | Private, append-only events for grants, revocations, decisions and download receipts. Record actor, timestamp, version, evidence reference and disclosure digest. Keep public credits separate from member data. |

Start with exact filters and a searchable local copy of approved metadata. If the pilot needs full-text search or frequent joins across dependencies, licenses and moderation decisions, choose [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/) for the catalog. Keep the existing membership service independent. For a small test instance, 730 hours on a Single-AZ `db.t4g.micro` at $0.016/hour plus [20 GiB of gp3 storage](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_Storage.html) at $0.115 per unit-month comes to **$13.98/month** before extras. Budget separately for redundancy and production sizing. See the [Northern Virginia RDS rate file](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonRDS/current/us-east-1/index.json).

Compare [Aurora Serverless](https://aws.amazon.com/rds/aurora/pricing/) against measured peaks and idle periods. At $0.12 per ACU-hour, a writer averaging 0.5 ACU for 730 hours costs **$43.80** in compute alone. [Auto-pause](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html) can reduce idle compute on supported versions if connections clear. Keep large files in S3 in every case.

## Access from the official build

1. The connected pilot now checks an [operator-enrolled installation key](../infra/members/README.md) on every membership, usage and privacy call. This limits access to approved installations and is separate from release attestation. The [local Mac build](desktop.md) supports a pinned Apple Development identity. This preserves local Keychain continuity without establishing remote build proof. For distribution use [Developer ID and notarization](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/). Have CI sign a release manifest covering the app, web bundle, native tools and workers. Keep the production allowlist and revocations on the server. A public client ID, embedded [shared secret](https://www.rfc-editor.org/rfc/rfc8252#section-8.5) or self-reported digest provides no reliable build proof.
2. Prototype [App Attest on macOS 27 and later](https://developer.apple.com/videos/play/wwdc2026/201/) in the [full app running in the user session](https://developer.apple.com/forums/thread/836329). Check runtime support. Validate Apple evidence, app identity, environment and available release claims on the server. Bind the installation key to the member. Require fresh challenges bound to the action and version, and check assertion counters. Test the packaged Electron app and its mutable resources separately. An attested app identity alone cannot establish every loaded byte. If exact build proof is required, **keep hosted access closed** wherever that requirement has yet to be demonstrated.
3. Add scoped Cognito access tokens for catalog routes. The current desktop requests an ID token for membership. Update the client and [API Gateway authorizer](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-jwt-authorizer.html) together. Verify issuer, client, token purpose, expiry, scope, active membership, release policy, quota and per-object authorization on the server. Use [strong reads](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/HowItWorks.ReadConsistency.html) for grant and status checks before every transfer. An old search result grants no access.
4. Reserve bytes, issue a short upload grant for one fresh quarantine key and verify size, checksum and actual format. Scan in isolation, reject executable or external dependencies, strip private metadata and moderate before promotion. Deduplicate only within the same rights boundary. Keep each version’s grants independent. Deliver approved files via [CloudFront private origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html) with [short signed URLs](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-signed-urls.html). URLs can be forwarded while valid. If every byte request must prove possession, require a validating gateway per request instead. Treat [presigned S3 URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) as reusable credentials until expiry. Keep tokens, signed links and filenames out of logs.

## Pilot economics and launch gates

Illustrative monthly USD for Northern Virginia at December 2026 rates, assuming unused account allowances. Confirm current rates and actual shared usage before launch.

| Driver | Example |
| --- | --- |
| Storage | 10,000 packages averaging 0.05 GB including previews consume 500 GB. At [S3 Standard’s $0.023 per GB-month](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonS3/current/us-east-1/index.json), that is **$11.50**. |
| Catalog requests | 100,000 write units and 1 million read units at [DynamoDB Standard on-demand rates](https://aws.amazon.com/dynamodb/pricing/) cost about **$0.19**. Count index writes, transactions and item sizes. |
| Delivery | 10,000 full downloads add 500 GB. [CloudFront pay-as-you-go](https://aws.amazon.com/cloudfront/faqs/) includes 1 TB and 10 million requests monthly across the account. Direct regional delivery at an [illustrative $0.09/GB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.json) after the [shared 100 GB allowance](https://aws.amazon.com/about-aws/global-infrastructure/global-network/faqs/) would cost **$36**. |

These estimates exclude API and worker compute, signing, scans, object requests, metadata storage, backups, logs, moderation and taxes. Budget separately for each. Load thumbnails first, reuse verified local copies, limit bytes per member and organization, expire abandoned uploads, and set cost alerts plus a server-side transfer stop.

Before expanding the pilot to general file uploads, test suspension, expired grants, cross-account denial, tampered releases, quota races, duplicate imports, restore and takedown. Provide reporting on each version. On withdrawal, block new grants immediately, suppress dependent listings, invalidate caches, notify affected importers and expire unreferenced bytes under a published retention schedule. Preserve required evidence separately. Have US counsel review privacy and contributor terms, [§512 notice and counter-notice procedures](https://www.copyright.gov/512/), [designated agent registration](https://www.copyright.gov/dmca-directory/) and a [repeat-infringer policy](https://www.copyright.gov/title17/92chap5.html#512) before accepting public contributions.
