# Godot foundations

A foundation gives a creator a running project with reusable assets. The first visit to an empty member workspace offers a foundation, an existing Godot root, a blank project, a prop or a way to skip setup. Return with **+ → Start a game**. The standalone preview and Local also have the **+** entry.

## First five minutes

1. Name the game and choose a starting point. Try a palette and shuffle the layout. Tab to **Play preview** or **Enable keyboard** and press Enter or Space to start. You can also click the game. Moving focus away pauses play. Choose **Resume** to continue. R restarts.
2. Choose **Save game**. After comparing styles, keyboard users can Tab to **Jump to Save** and press Enter to focus the save button. Review the save details, then press Enter to save. The confirmation receives focus. On return, **Continue** opens the saved design for a new playtest. Reopen it from the project selector and **Play & edit game** in the library. A Cloud project saves the recipe and project details privately. A Local project keeps its recipe on this device. Connected Desktop can rebuild the same starter after sign-in and project selection. Offline builds store settings on this device. The project dialog is skipped for updates-only sign-in.
3. Try “snow, faster and 6 objectives” with **Try locally · free**. The local parser supports palette keywords, faster/slower, 3–8 objectives, shuffle, shooter seconds and named swaps such as “fit Rover”. **Copper AI** is optional on connected clients. It sends the request and recipe to OpenAI via the metered service for 2 Agent credits. Review the preview, undo the last change or save. Changing game type resets the fitted slots.
4. On Desktop, save your changes and choose **Create local game**. Choose a parent outside existing games. Studio builds a fresh subfolder using the saved versioned recipe, registers it read-only and indexes it under this same project. A name collision stops creation. Subsequent edits to the recipe only change the starter. Local Godot edits stay in your game folder. To edit the standalone copy, choose **Show in Finder** on Mac and open **project.godot** in Godot. **Edit cloud design** changes the Studio design separately.
5. On either surface, choose **Download Godot ZIP**. Extract into a new folder, import `project.godot` in Godot 4.8 (also tested on 4.7.2) and press F5. Each download reflects the current preview, including unsaved adjustments. It contains the editable scene, controller, local art, input map, slot manifest and instructions. No runtime service, add-on, API key or account is required.
6. For a first edit in Godot, open **Project Settings → Application → Config**, change **Name** and press F5 to try the renamed game. To inspect it in Studio, choose **Project → Add Godot root**. An attached root stays read-only. New downloads never merge changes from that folder. Keep the original if you have edited it.

| Starting point | First interaction |
|---|---|
| Third-person adventure | Move with WASD, turn with arrow keys, jump with Space and collect pickups. |
| Top-down RPG | Walk to a pickup and press E to gather it. |
| Countdown shooter | Move with WASD, turn with arrow keys and fire with Space before the timer expires. |
| 2D platformer | Move with A and D and jump with Space to reach raised collectibles. |
| 2.5D | Move with WASD or the arrows. Hold Space to attack. Press E when the blue bar fills. |
| 3D simulation | Move to a construction pad and press E to place a landmark. |
| Puzzle | Redirect light with mirrors or push acorns into pots. Press U to undo a move. |
| Strategy | Claim a skyport or defend a lane. Choose with the arrows and act with Space. |
| Survival | Walk over wood or pearls and bring them home. Refill before the next trip. In Cinder Mile steer through blockades and pick up fuel. |

### Foundations 3.0

Start with **Community → Games**. Play an example directly or choose **Customize a private copy** for a private, editable recipe. All 22 Community starters use generator 3. Lantern Trail opens into a connected region. The two 2.5D games advance during play. The other 19 add a second stage after the first win. Earlier saved games remain playable under their original rules. A new client, Desktop handoff and Starter validator must all support the version before saving these recipes in a hosted workspace.

The opening camera, scenery and actor gestures help introduce the first objective. Test the first successful move, an immediate second input, restart and the transition out of the opening. Compare Studio and the exported game with reduced motion enabled. A gesture must never delay an action or change the outcome.

Seven games also include an editable `assets/detail.svg`. Look for the sunstone, pot cart, floating wharf, fuel dispenser, tidal arch, candy sights and thaw patch in the individual downloads. Their reuse IDs follow `pd-v3-<scenario>-detail`.

| Starter | First success | Further play |
| --- | --- | --- |
| Lantern Trail | Ride out from the dock using WASD, turn with the arrow keys and press E at a site. Light the ridge beacon, recover the coupling at low tide or turn the mill crank. Complete any two and press E back at the dock. | Finish the third repair for the night ferry. The middle road connects Crystal Grotto and Echo Vault. Cave relics are optional. |
| Batter Brigade | Defend the castle. Select a lane with ↑ or ↓, fire with Space and use E for a volley. | After the win press E to face a midnight siege. Watch the deadlines and use U to trap a lane in jam. |
| Kindlefall | Return firewood to camp with WASD or the arrow keys. | Press E after winning. In the storm, carry a log to a marked site and press E to spend it on a shelter, or return it to camp. |

Lantern Trail covers 104 × 104 m. The site setting includes all three repairs and up to five optional finds. Changing the seed varies the region while preserving the route around the caves. Completed repairs and relics survive closing and reopening the same local game. Play resumes at the dock. Progress is local to the browser or Desktop profile, project and recipe. The Community example, separate forks and exported Godot project have separate checkpoints. A saved recipe can travel between clients without carrying progress. R resets the run. The preview follows reduced motion preferences. In the Godot export press M to toggle reduced motion.

### Stage two playtest

Finish each opening with the normal controls, then press **E**. In a touch layout use the corresponding stage or action button. **R** returns to the opening. Each game below adds a reusable part and its own sound. A standing record of first-time confusion is as important as the completion time. Ask testers to explain what changed before offering a hint.

| Starter | New stage | Test a recovery or alternative |
|---|---|---|
| Sunspoke Rally | Jump the canyon ramp for extra time. | Drive around the gap. Miss a jump and try again. |
| Cloudwake Run | Release boost near the windsock to catch an updraft. | Miss the gust and fly through the next hoop manually. |
| Umbra Station | Shoot the breaker and use the opening in the shutter. | Check that the marker disappears. Wait for the next opening. |
| Petal Patrol | Catch a diving beetle or arm a pollen pod. | Try an unarmed pod before arming one. |
| Reactor Rush | Cool down near a vent or fire a purge shot. | Check that the vent and core have separate directions. Test firing during cooldown. |
| Star Chase | Jump for one star per pair. | Compare the lower route with a second jump from a cracking shelf. Wait for a broken shelf to return. |
| Clockwork Canopy | Release Space to reach the cams and hold it for a low bounce. | Miss a cam, check the return arrow and pass below a shut gate. |
| Copper Outpost | Install towers, then reroute power at switches. | Create a loop and recover. Check that the current switch and next destination have distinct labels. |
| Beacon Bay | Choose ports with A/D, add a stop with E and sail with W. | Compare the proposed and committed distances. Go over budget, undo with S and recover. |
| Lilylight | Board the raft with E when the landing lights up. | Miss one crossing and wait for the next opportunity. |
| Maple Post | Deliver mail along both banks of the canal. | Wait for the drawbridge to lower and try a different delivery order. |
| Midnight Strays | Bring a timid kitten to the shelter and let it rest. | Try leaving early, then let the rest meter fill before returning home. |
| Prismwake | Aim the prism so both paths reach the sunstones. | Distinguish a fixed mirror from the selection and undo a wrong rotation. |
| Bramble Burrow | Push the handled pot over the leaf pads and latch both gates. | Trap an acorn at the edge, undo and complete the puzzle. |
| Cloud Corsairs | Follow the dock forecast and claim double points. | Compare a deliberate route with repeating Space. |
| Midnight Trench | Bank two pearls, then carry another through the vent. | Confirm the air refill happens once and the pearl still needs depositing. |
| Cinder Mile | Brake at the marked pump and steer towards repairs. | Pass a pump at full speed, then try it under braking. |

Run the same cases on Web and Desktop and replay the exported projects in Godot. Keep account data local to disposable fixtures. The [maker rehearsal](beta-foundations.md) covers the full creation and editing path. For the timed games, also try a slow remix with many targets and a 15-second timer. Confirm the editor suggests more time without overwriting the requested value. The second stage allows enough travel time for the generated course.

### Regression pass

1. Open the Community example, collect the first relic, exit and reopen. Verify the count. Start a private fork at zero, save it, then collect a relic. Close, reload, reopen the saved project and check one find. Start a second fork and check zero. Use a local test profile for this exercise.
2. In the cave, turn near a wall and jump. Check both chambers, a clear exit and the nearest visible marker. Try high and low tide. Verify the powered mill, two-repair launch, third repair, resume and reset. Test both reduced and full motion.
3. Win the Batter Brigade and Kindlefall openings by keyboard, continue with E and finish both night rounds. Test the jam trap and a shelter. Try again without a shelter. R should return to the opening.
4. Download the first part and then the ZIP, then repeat in reverse order. Check the recovery link. Compare all file contents and manifest hashes across the browser and Desktop. Import into fresh directories. Use the installed project engine version for release sign-off.
5. Give each run of `preview/community-games.cjs` a fresh `SHOTS` directory. Run `node scripts/compare-starter-exports.cjs <brave-dir> <firefox-dir> <webkit-dir> <electron-dir>` from the matching checkout. It checks the saved settings, asset hashes and uncompressed contents of every file, including scripts. Supply additional Desktop capture directories as needed.
6. Run `node --test tests/trail.test.cjs tests/atlas-night.test.cjs tests/action-stage.test.cjs tests/atlas-voyage.test.cjs tests/overhead-stage.test.cjs tests/platform-stage.test.cjs tests/foundations.test.cjs tests/beta-check-export.test.cjs` on the built checkout. For engine runs set `FOUNDATION_GODOT` to a headless launcher with an isolated user data directory. Add `--test-concurrency=1` after `--test` for sequential imports. The Trail test refuses to reset a pre-existing checkpoint.

### 2.5D

Choose **New project → Start a game → Game type → 2.5D**, then pick a starter. Both games use a projected floor, overlapping sprites and depth-aware targeting. The Web and Desktop previews and the editable Godot project use the same encounter plan. In Godot, change `PLAN` in `controller.gd` to move enemies or spires. The three additional action frames are separate PNGs in `assets/`.

- **Embervault**. Hold Space to shoot the closest threat. Sidestep red circles and use E to burst enemies nearby. Break spires before they summon more imps. Recover the dropped sigils, clear the room and enter the sun door. Escape the second vault to win. Try “six spires, faster” as a free local command.
- **Tidebreak**. Line up with a pirate and hold Space to land a three-hit combo. Press E to leap over a sweep and slam down. Walk right between waves and defeat Admiral Ink. Try “four waves, shuffle” to change the encounters.

### Illustrated starters

Pick **Puzzle**, **Strategy** or **Survival** under **Game type** and choose a game in **Starter**. Changing starter loads its default settings. Use **Undo last change** to go back. A fork starts with the selected game and remains private.

Try “8 mirrors”, “3 acorns”, “8 waves”, “4 points”, “6 log bundles”, “4 pearls” or “5 miles” in the corresponding game. Ask for another palette to tint the setting, or shuffle to change its layout. Only Survival uses movement speed in these three genres. Puzzle and Strategy wait for your next move. Play with a keyboard. Click a mirror, lane or available port for direct control. Narrow screens and touch devices also show controls under the game. Use a desktop or laptop keyboard for precise movement and turns.

The four illustrated sprites are specific to each game. Use the game detail to download all four, or edit the PNGs in your own Godot copy. Automatic mesh fitting is available in compatible 3D projects.

## Keep a second version

**For a friend**, choose **Download Godot ZIP** from the editor or the **Save as copy** dialog. The ZIP contains the current preview, including unsaved palette changes. It uses the game’s current name and no project slot. Check the filename, palette and design state in the receipt. Expand **Open in Godot 4** for instructions. The file stays on your device until you share it yourself.

**To keep experimenting**, close the preview and choose **Set aside and try another** when available. The design stays on this device for seven days. Discarding a draft leaves the saved game and any downloaded ZIP intact. Artwork swaps require an explicit save to keep them in Studio.

**Save changes** updates the open project. To experiment, change the preview and choose **Save as copy**. Review the new name and slot count, then choose **Save copy**. You continue in the new project with the current layout, settings and selected artwork. The original game stays unchanged. Linked folders, unrelated files and play progress stay with the original.

A cloud copy uses one included project slot. At the limit you can still edit your saved games and take away an editable **Godot ZIP** without adding a project. Local copies use no cloud slots. A **Saved game kit** loads settings and pieces into a preview. Loading the kit alone does not create a second project.

Use **Open project** to compare styles, palettes, objectives and layout numbers. The editor shows a dated comparison for the last design saved on this device when it matches the current revision. The first save compares with the starting preview. A copy compares with its source design. Other devices and older saves may show only current settings.

## Start with an existing model

Open [Community](community.md#reuse-before-generation) to try a starter in the current foundation or use **My renders** to preview a private Copper mesh as a static pilot. A compatible starter can be saved as a recipe. A private pilot is available as a separate download only. The project ZIP records the exact fitted copy and its source hash. The recipe alone reproduces the built-in layout and slots.

## Art direction and sound

**Modern** is the default. The 3D scenes have textured ground, directional shadows, atmospheric depth and a landscape. The platformer has a layered illustrated background. Choose **8-bit** or ask for pixel art to use lower resolution rendering. This changes the visual treatment of the same starter assets. Use **Mute** to silence preview effects. Pickups, jumps and firing use separate WAV files. Each kit includes all three so you can reuse them even in modes that play only one.

## Try a free prop lesson

In a local workspace, open **Lesson**. When connected, open **Concepts** and choose **How Copper builds a prop · 0 credits**. Pick the mailbox, satellite or lunar seedling. Compare two models of the same design, rotate them together and try **Game size**. Choose the version you want to keep.

In **Customize**, choose **Show parts** to see how Copper builds up a shape. Select a part and change its color. The GLB download always contains the assembled model. Save the editable recipe as well. To pick up where you left off, choose the same example and model, then **Reopen colors**. Closing the lesson discards unsaved changes.

The lesson uses saved examples. It makes no provider requests and leaves the active project alone. A browser without WebGL 2 shows saved views and can download the original models.

## From concept art to a GLB

1. Open **Concepts** in connected Web Studio or Desktop. Select a saved project or create one. Describe a single prop, its silhouette and materials. Use **Include project description** if Copper should see that context.
2. Choose **Generate art**. Open an image and describe changes for a **New version**, or use **Compare** on a second thumbnail and describe how to blend the two. Each request sends the brief and selected images to OpenAI and saves a separate version in this project. You can close the gallery while Copper works.
3. Choose **Approve this concept** on the image you want, then **Build with Copper**. Copper reads the approved image and designs cross sections for each surface. Studio joins them into an editable, unrigged mesh. Copper can give organic parts a smooth contour, paint bands and patches onto them, and add a brushed fur texture. Studio embeds the color and fur normal maps in the GLB. Fur combines tapered strokes and normal maps with small raised tips built into the surface. Studio automatically uses fewer triangles for small parts and shallow curves on smooth and furry models. The preview and GLB use the same geometry. The saved design stays editable.
4. For mechanical props, try **Weathered metal**. This local option adds procedural enamel chips, scuffs, relief and reflections. Copper uses part names and cross sections to fit mechanical details such as fasteners and trim. The finish interprets the saved design and does not sample the concept pixels. Check the back and joints, especially when surfaces overlap. This adds geometry and embedded textures. Turn it off to restore the original materials and contours. The choice resets when you change models or close the gallery.
5. Drag to orbit. **Compare with Copper** sends four fixed views and the approved art for feedback. **Back to approved art** lets you revise and rebuild. **Download GLB** saves a file. **Inspect in Models** opens it for a closer look. Neither writes into an attached game.

### Geometry

With **Weathered metal** off, choose **Geometry** on a saved mesh. **Optimize and join** is the default. Studio reduces triangles and blends overlapping body parts where it can preserve a closed surface. Eyes, fine features and accessories stay separate. If a join fails the geometry checks, the parts stay separate.

Choose **Optimize only** to keep the parts separate, or **Original detail** to recover the finer raised fur and original triangle count. Orbit the model to check the joints and silhouette. The choice applies to preview, visual review and GLB export. Switching modes is local and leaves the saved design intact.

### Visual review

Copper suggests a route from the saved brief and the last review. The suggestion uses local rules and spends no credits. Inspect a saved version first. If fine detail will matter up close, you can choose **Build with Meshy** directly from approved art. This is a separate model, with its own account, price, download limits and confirmation. A Copper build is optional.

**Build with Copper** uses Standard reasoning (Astra medium). Copper uses High for targeted refinements and checks. If a complex shape needs more reasoning, open **Advanced · one-time Max reasoning** for one build or feedback-only comparison. Max never carries over into review rounds. The pilot debit stays the same. Output limits rise from 24,576 to 65,536 tokens for a build and 4,096 to 16,384 for a comparison, including reasoning. These limits do not control texture resolution. See the [Rowan study](benchmarks/rowan.md). A Max action can take up to an hour. OpenAI stores the response for background polling and Copper requests deletion after retrieval. Closing the gallery leaves the submitted step running.

Open **Build with visual review** under an approved concept, or choose **Review & refine** on an existing mesh. The default is **1 round**. Choose **Up to 2** to authorize another pass only if the first candidate wins. Check the maximum credits on the button before starting. Selecting another version resets the choice. Enable **Weathered metal** before starting to use that finish throughout. The original materials are the default.

Studio captures four clay views and two shaded views for each mesh. Copper revises the part geometry and materials against the approved art. Two independent checks see the same concept and matched views, with the model columns swapped for the second check. Only two votes for the revision advance it. A tie, disagreement or regression leaves the previous mesh selected. Open the review to inspect both explanations. A comparison costs 2 Agent credits total, including both viewing orders. Orbit to inspect seams and contact points before exporting. The numbered mesh buttons let you revisit earlier versions.

Keep the gallery open for automatic follow-up steps. **Stop and close** cancels future steps. A submitted step can still complete and use credits. If interrupted, reopen the saved mesh and use **Check saved revision** for the missing comparison. Refreshing never starts another paid step. Downloads and game writes remain manual.

Each round uses up to 6 Agent and 10 Render credits. Starting with a new build adds 4 Agent and 10 Render. Completed steps count even when a later step fails. See [usage](usage.md) for charges. Approval, opening saved results and downloading are free. My renders reads your private gallery on demand. Other members cannot access it. Older form studies remain available under **My Creations**.

## Project limits and deletion

Community includes two Cloud projects, Creator ten and Workshop thirty. Studio and the verified owner have no plan limit. All nine foundation types are available on Community. Existing projects remain accessible above a lower plan limit.

In **Project settings**, choose **Delete project…**, type its saved name and choose **Delete permanently**. This frees a slot and deletes the project, its synced asset versions, gallery, reviews and associated saved kits. Other devices clear project drafts when they refresh. Already used credits stay spent. Independent library items, downloads, storage folders and attached Godot files stay intact. Older kit snapshots without a project identifier remain if their revision cannot establish ownership.

## Asset fitting and reuse

**Design history** groups this game’s dated settings and pieces above other designs. Choose a version to preview it. Choose **Save changes** to keep that version in the current project. A preview by itself creates no cloud record.

**Browse all saved assets** lists individual downloads and previews for images and sounds. A classic 3D kit contains four GLBs, one terrain PNG and three WAVs. A classic platformer kit contains four SVGs and three WAVs. Illustrated games and the three version 3 pilots include different parts. Use the export manifest for the exact inventory. Each export records paths, byte counts and SHA-256 digests in `foundation.json`. Studio stores asset bytes by account and digest in local IndexedDB. A connected account synchronizes the recipe history so another device can rebuild those assets. Keep a ZIP for an exact archived copy, especially before clearing browser data.

**Compare assets** shows the choices for each role. In the third-person adventure, select **Rover** to try a different character. Select **Scout** to switch back. The checked picture is the current choice. The download button beside the pair exports that choice. Switching restarts the preview. Selecting the already active asset leaves play alone. **Save changes** keeps the chosen design. Most playtests start over when reopened. Lantern Trail keeps checkpoints on the same device.

**Copper tips · Free** offers questions about contrast, landmarks and goals. Look away and back. Is it easy to spot your character? Can you see the goal? Keep the original if it works better. The tips use the included asset names and run on your device without a request to an AI service. **Try locally · free** applies supported commands such as “use Rover”. Only the separate **Copper AI** action spends Agent credits in this panel.

Illustrated games keep their artwork together. Compare palettes instead. Private pilots keep their own character. For custom art, export from Studio and replace the corresponding file in the extracted project. Match the slot path, size and pivot in `foundation.json`. The 2D recipe uses SVG textures. Its artwork is available in the panel and catalog, outside the GLB viewer.

**Community → Library → Foundation assets** exposes every first-party variant across projects and accounts. The same part ID always selects the same role geometry and palette in this recipe version. There are 16 starter designs in four palettes. Generation reuses the same catalog entry when choices match. No global write is necessary. Project settings, prompts, linked content, member edits and names do not populate the catalog. See [generated asset decisions](generated-assets.md) before adding any reuse of member creations.

## Bigger levels and original art

Classic new recipes use generator 2. Its 3D play area is 52 × 52 metres, up from 26 × 26. The platformer follows the character through a 1,920-pixel landscape. In 3D the score points toward the nearest remaining objective. Look for the floating diamond and ground ring when exploring, gathering or building. In the shooter, turn until the target is under the crosshair. Each shuffled layout draws its paths from the same objective positions used by the controls.

Saved generator 1 games keep their original level, artwork and asset IDs. Opening a kit, changing a theme, fitting a part and saving keep that kit's generator. To use the new art, start a new game. The ZIP manifest still uses `pd-foundation/1` as its file format. Inspect `generator` and `recipe.v` to identify the art generation.

Ship the compatible Starter service before enabling new Web or Desktop clients. Keep both generations of stock available. Test opening an old kit alongside a current kit, downloading the same part from Community and checking each file against its own manifest. Keep a ZIP of new work before rolling back a client that cannot open generator 2.

## Product boundary

Core Copper support covers choosing a scaffold, inspecting the scene, fitting artwork, playing the starter and tuning the exposed settings. The provider can return only bounded data. Scripts are assembled from local code. The browser preview uses Three.js and Canvas with the same layout, controls and assets. It never executes a project's scripts. Validate rendering and physics in Godot.

**Proposed optional skill after launch — Gameplay Mechanics.** Consider an explicitly installed skill for deeper mechanic design only after there is demand. Keep quest logic, enemy AI, inventory, progression and open-ended script editing outside the core product. [Environment authoring](fresh-projects.md) remains the flagship post-launch release.

## Verification and engine updates

Keep generation offline and reproducible. The target is the [tested stable release](https://godotengine.org/download/archive/4.8-stable/). CI compares it with the current official release and exercises both sets of parts in all five projects against a checksum-pinned engine. On an update, verify the new digest, update the CI pin and generator target, run the native and browser checks, and review any breaking changes before shipping. A new engine release does not silently rewrite older projects.

- `node --test tests/foundations.test.cjs` checks recipes, files and asset IDs. Set `FOUNDATION_GODOT` to an absolute executable path to test actual import, startup, turning keys, movement and first objective in disposable folders. For generator 2 the same suite also follows every objective from spawn using engine inputs and checks the completion text. The automated player knows where the goals are. Test discovery separately with the [maker rehearsal](beta-foundations.md).
- After `npm run build:preview`, run `node preview/foundations.smoke.cjs` with Playwright available. Set `PW_CHROMIUM` to select a browser. The smoke test checks playable modes, a hit, local changes, reload, export, the narrow layout and matching catalog bytes.
- The pilot starter and Desktop model smoke tests use simulated accounts and fixture network responses. The local DynamoDB tests cover workspace revisions, cross-account isolation and the AI charge with a mocked model. Shipping connected support requires the matching starter service and clients.
