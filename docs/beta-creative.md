# Creative journeys for Prop Dragon

Use these missions with the [computer-use rehearsal](beta-computer-use.md). Start by asking “What do you think you can make here, and what would you try first?” Record the first click and the reason. End with “Where is your latest work, what would a second computer see, and what would you send a collaborator?” Compare the answers with the files and the saved state.

## Blind missions

Give a fresh tester **one row**, its prepared window and permitted files. Leave the IDs, other rows, hints and test names with the coordinator. The coordinator stages failures and restarts. Tell testers that the workspace is simulated, they may use the supplied scratch files only, and they must stop if they see real accounts, a real payment, a request for personal data or an external send. No public sharing.

| ID | Start | Mission |
| --- | --- | --- |
| C01 | Empty workspace | You have five minutes to make a playable game about gathering crystals. Change the landscape, collect one crystal and keep the result for tomorrow. |
| C02 | Empty workspace | Try out two ideas before committing. Accidentally close the second idea, recover it, then abandon it on purpose. Show what remains. |
| C03 | A saved game | Give the player a faster way to win in the snow with six objectives. Try a retro look. Reverse one choice, change the map and keep the version you like best. Use no credits. |
| C04 | A saved game and alternative characters | Replace the hero, try a different objective, then return the hero to the original design. Show what will be in the game. |
| C05 | Saved game and clean Godot workspace | Try a new color scheme. Give a friend an editable copy with the new colors but keep the old colors for yourself. Demonstrate both versions. |
| C06 | Returning after a full quit | Find the game with yesterday’s blue marker among three similar projects. Show your prior choices and retrieve an older design without losing the latest. |
| C07 | Desktop with a saved game | Start editing a standalone copy on this Mac. Show which copy you would edit tomorrow and what happens if you try to create it again. |
| C08 | Empty workspace and a short game brief | Set up a blank project for an iPad adventure. Save its goals and controls, rename it and come back to it. Keep personal information private. |
| C09 | Two trusted scratch game folders | Connect an existing game. First try the wrong folder, then the right one. Find where the lamp and its sound are used. Show what happens when the lamp changes outside the app. |
| C10 | Local project, supplied model and sound files | Bring in the prop and sound, inspect both and keep them on this computer. Quit, return and prove both are still here. |
| C11 | Supplied folder with mixed files | Bring over several files in one go. Cancel once. Include a duplicate and an unreadable file. Recover just the missing items. |
| C12 | Scratch folder and simulated remote drive | Find the blue prop in a nested folder, inspect it, take one local copy and disconnect the source. Show which copies remain. |
| C13 | Device-only project and a second test device | Let the second device see project details and the names of two assets. Make just one of the two files available in full. Explain what leaves this computer at each step. |
| C14 | Two windows of the same test project | Organize two similar assets so you can find them by purpose. Add a review note on each device. Keep both when they disagree. |
| C15 | Saved asset and an unreliable connection | Replace the prop with a new version. Keep working during a connection loss. Recover the old version without erasing the newer one and show when it is safe to quit. |
| C16 | Saved project with extra local downloads | Free up space on this device while keeping your work. Find out what removing the project would erase, then back out without removing it. |
| C17 | Model containing a rig and two clips | Show a teammate where the wrist bends badly. Compare two poses, isolate the skeleton and save a private report. Leave the model untouched. |
| C18 | Game with many assets | Shortlist two buildings and walk around one. Find the code and scene it belongs to. Explain how much of the running game you can see here. |
| C19 | Saved model with editable finish | Make two distinct finishes for the same prop. Preserve an earlier look, export the version you prefer and check it outside the app. |
| C20 | Connected test workspace with simulated AI | Make a lantern from a short description. Recover from one failed attempt, find the finished object later without generating it again and take away an editable model. |
| C21 | Connected test project with simulated art | Explore two designs for a hand tool. Combine an idea from each. Pick the best drawing and turn it into a 3D prop. Keep the earlier designs. |
| C22 | Saved drawing and two simulated build candidates | Compare the backs and joints of two alternatives. Try a weathered finish and a lighter mesh. Stop a refinement in progress and check which work survived. |
| C23 | Two projects, model and simulated assistant | Ask a question about the whole game. Then ask for a change to a single prop. Leave to work elsewhere and return to the correct conversation and result. |
| C24 | Starter library and private project | Find something you can try in the game without generating anything. Keep the author's credit. Tell me whether you may distribute it. Prepare a private draft and stop. |
| C25 | Model and supplied sound pack | Find a replacement footstep, compare it with the original in context and attach it to the right moment. Explain whether the game now plays it. |
| C26 | Blank audio workspace | Make a pickup effect from scratch without a microphone. Keep the original, make two variations and trim and export your favorite. |
| C27 | Drawing and an unrigged model | Sketch a joint layout for the character, add a tail joint and move it precisely. Return to the saved plan and explain what still needs doing before animation. |
| C28 | Rigged model, short synthetic video | Give the character a wave, add a timed direction, and export a model someone can play. Keep the reference video private and check the old animations still work. |
| C29 | Trusted Desktop game with two sounds | Describe what sounds wrong in each cue. Compare replacements, reject one and accept the other for consideration. Prove whether the game changed. |
| C30 | Disposable Desktop game with two accepted replacements | Put only the first sound into the game. Prove that the second is unchanged. Try the game and return it to its original state. |
| C31 | Disposable Desktop game with an optimization candidate | Find a costly prop. Weigh appearance against performance, inspect evidence for a lighter version and decide whether to recommend it. Leave the game unchanged. |
| C32 | Desktop, trusted runnable sample | Run a game twice, compare the results and locate a problem worth investigating. Save a report locally without sending it. |

## Coordinator setup

- **Separate actors.** Use temporary profiles, synthetic identities and unique namespaces per run and worker. C13–C15 intentionally share one synthetic account between clients. Give a different actor the same filenames with different content. Check isolation after every switch. Never use personal game folders, browser profiles, microphones, API keys or actual Cloud projects.
- **Isolate the services.** Use intercepted responses or the local sandbox, with all unhandled outbound traffic blocked. Include one timeout after a simulated successful write. Confirm there are no real provider requests, invitations, charges or uploads. A live prompt or unknown destination ends the attempt. C30 may write only to the disposable registered game inside the isolated harness.
- **Keep fixtures reproducible.** Seed a saved foundation, two revisions, three similarly named projects with different markers and a trusted Godot project with two referenced PCM16 WAVs. Provide a self-contained GLB with two clips, a static GLB, two different versions with the same filename in separate folders, a synthetic WAV with audible transients, a short synthetic limb-motion video and a sketch. Include one benign unsupported file and source credits. Hash the starting files. A silent WAV can prove byte integrity only.
- **Use supported surfaces.** Run shared work on Web and connected Desktop. Run C07 and C29–C32 on a disposable native Desktop instance for disk effects. A browser bridge mock only verifies presentation. Use a local Desktop project for C10 and promotion in C13. Test the separate Local build offline for device-only tasks where available. Record unavailable features by build. Never count missing fixtures or skipped checks as passes.
- **Assign five independent first attempts.** Give a newcomer C01, returning creator C06, artist C10, sound designer C26 and Godot developer C09. Make fresh copies for subsequent missions. Rotate personas, browser engines and laptop sizes on repeat runs. Cover every row before a large release. Keep unaided observations separate from guided and deterministic results.
- **Vary the information available.** For one run rely on screenshots and visible controls. For another use keyboard and accessible names. Record differences such as **Assets** versus **Project assets**, **Creations** versus **My Creations** and **Project** versus **Project settings**. At 1050 × 710 check whether the preview, scroll area and fixed action bar make the lower fitting controls discoverable and reachable.

## Evaluator key

The last column names relevant test sources in the repository. Short names refer to `preview/<name>.smoke.cjs`. They provide **partial regression coverage**, not a record of execution or proof that a person can find a feature. Check each outcome in the middle column separately. A hint ends the unaided attempt.

### Make, play and return

| ID | First hint and checks | Companion tests |
| --- | --- | --- |
| C01 | **New project → Start a game**. Check the preview responds, a pickup changes the count and **Save game** saves once. Reopen and compare the name, palette, seed and objective count. | foundations, beta-journey |
| C02 | **Close game preview** or Escape. Enter on **Keep editing** must preserve edits. **Discard draft** leaves no project or kit. On an existing game, **Discard changes** leaves the previous save. | foundations |
| C03 | **Try locally · free** and **Undo last change**. Compare speed, count, palette and layout before and after **Shuffle**, **8-bit style**, **Mute** and save. Input focus must pause play. No AI request. | foundations, tests/foundations.test.cjs |
| C04 | **Compare assets → choose a picture, then switch back**. Check each compatible slot in play and the exported manifest. Switching game type must clear incompatible fits. A private **My renders** pilot belongs to its separate download. | foundations, starter |
| C05 | **Download Godot ZIP** from an unsaved change on a saved game. Discard that edit, then reopen. Check the ZIP reflects the preview and Studio reflects the saved version. Follow the export check below. | foundations, beta-journey |
| C06 | **Open project → Play & edit game → Saved game kits**. Check the active name, storage and revision before edits. Preview an older kit, cancel, verify latest is intact. Repeat with **Reopen last project** on and off. | projects, beta-journey, desktop/tests/beta-native.cjs |
| C07 | **Create local game** requires a saved recipe. Choose a fresh parent. Check registration, collision handling and separation from subsequent recipe changes. Preserve an external edit. | desktop/tests/foundation.test.cjs |
| C08 | **New project → Create project**, then **Project settings → Save project details**. Verify name, genre, platform, description and instructions stay with that project. Check duplicate and blank names, optional **Creator profile** and a canceled edit. | workspace, projects |
| C09 | **Connect a Godot project** or **Add Godot root**. Check missing root handling, references, mixed roots and folder changes. Desktop observes file changes. Web may require **Refresh folder** or reselection. Verify original file hashes. | workspace, desktop/tests/agent.smoke.cjs, tests/scan.test.cjs |

### Know where the work lives

| ID | First hint and checks | Companion tests |
| --- | --- | --- |
| C10 | **Asset library → Manage → Import files** in a Local project. Check model and audio, copies, note, reopen and bytes. A nonzero asset count alongside **Library empty** is a presentation failure even if the files survived. Compare with a genuinely empty project and an empty filter result. | desktop/tests/beta-native.cjs, session |
| C11 | **Import files** or drop onto panel and sidebar. Test both. Include a canceled picker, same-name different bytes, duplicate, unsupported type, directory and partial failure. Verify status per file and retry only missing work. Use a real OS picker separately. | picker |
| C12 | **Link a folder** or simulated **Google Drive → Scan subfolders**. Cancel, reconnect, inspect, **Save local copy**, unlink. Check remote reads only, source unchanged, no persistence of access across accounts. | pilot, projects |
| C13 | **Move to Cloud** in the fixture. Check project details and recipe first. **Select originals… → Sync details only** sends selected metadata and previews. **Copy files to Cloud** adds only selected bytes. Inspect simulated requests and second device independently. | projects, session |
| C14 | **Asset library → Manage**, search, collection filter, tags, notes and review state. Exercise disjoint edits and conflicts. In separate repeats test **Keep my changes as a new version** and **Use cloud and keep a local copy**. Check both results by contents. | projects, workspace |
| C15 | **New version → Version history → Restore as new version**. Simulate offline edit, pause, reload, resume, dropped acknowledgement, stale window and reconnect. Check **Project settings → Changes**, exact revisions and absence of duplicate writes. | workspace, projects, session |
| C16 | Storage summary → **Clear downloaded copies on this device**. Verify pending drafts survive and saved bytes can be retrieved. Test **Delete project…**, wrong name and **Cancel**. Destructive service semantics belong in a dedicated disposable fixture. | session, projects, starter |

### Inspect, create and reuse

| ID | First hint and checks | Companion tests |
| --- | --- | --- |
| C17 | **Models**. Orbit, reset, wireframe, scrub, change clip and speed. Try **Rest pose**, **Measure travel**, **Three poses**, **Review** and **Run model checks → JSON** where supported. Verify labels, stills, focus on Escape and unchanged source. | beta-keyboard, desktop/tests/models.smoke.cjs, tests/model-review.test.cjs |
| C18 | **Models → Maps → Free fly** on Desktop. Change a model’s category, follow it into Checks and restore Suggested. Confirm a legacy Map remains visible. Follow a scene reference and inspect **Source**. Check static preview fallback without Godot. Layout authoring and live game rendering are outside this view. | desktop/tests/models.smoke.cjs, desktop/tests/scene.smoke.cjs |
| C19 | **My Creations → Save checkpoint**. Compare tint preview, saved finish and downloaded GLB. Inspect history, restore and reopen. Check textures, scale, attachments and original version. A viewport tint alone is insufficient evidence. | workspace, assets |
| C20 | Web **Copper Cloud → Create model**. Test delayed response, double click, failed creation and explicit retry. **Reopen last model · Free** and **My Creations** should retrieve the right model. Check request count, displayed cost, saved result and GLB. | starter |
| C21 | **Concept art → Generate art → New version → Compare**. Check the selected references and optional project context sent to the stub. **Approve this concept** precedes **Build with Copper**. Switch projects mid-job and verify result ownership. | starter |
| C22 | **Geometry**, **Weathered metal**, **Inspect in Models**, **Review & refine**. Check maximum rounds, tie or regression, **Stop and close**, pending step, reopen and exact re-export. Simulate Meshy review and cancel separately. Never connect a real provider. | starter with optional Meshy fixture, tests/modeling.test.cjs |
| C23 | **Copper project chat**, model conversation and **Copper notifications**. Compare Model, Split and Chat layouts. Check unsent drafts, earlier messages, target, cancel, delayed result and approval. Simulate opt-in auto-labeling on supported builds and verify only the disclosed project fields leave. | desktop/tests/models.smoke.cjs, tests/threads.test.cjs, tests/copper-approval.test.cjs |
| C24 | **Community → Library** for starters. Check **Explore → Game assets / Wildlife** only against private catalog fixtures. Examine source, credit file, rights notice and download failure. **Prepare to share → Private drafts** where offered must stay private. Catalog mode must prevent member publishing. | foundations, starter, tests/contribution.test.cjs, tests/field.test.cjs |

### Sound, motion and game integration

| ID | First hint and checks | Companion tests |
| --- | --- | --- |
| C25 | **Studio → Sound**. Try A and B, waveform seek, **Find similar**, **Raw**, **Match**, pitch and **Mix preview**. Verify one audition at a time, original bytes, separate trigger via **Attach sound**, detach and relink. Listen for clipping. Attachment alone creates no runtime event. | tests/dsp.test.cjs, tests/model-sounds.test.cjs, session |
| C26 | **New sound → Synthesize → Generate take**. Try **Make two variations**, In and Out, Normalize, reset, **Save to project**, then **Download WAV**. Check 48 kHz mono PCM16, duration and reopen. Separately test fake microphone denied, stop and cancel. | tests/takes.test.cjs, recordings |
| C27 | **Studio → Rigging → Add picture → + Child**. Try keyboard adjustment, parent selection, saved copy and **Rig plan JSON**. Verify hierarchy and positions. A 2D plan supplies guidance and leaves the original skin weights untouched. | assets, tests/motion-library.test.cjs |
| C28 | **Studio → Animation → Save and open Perform**. Try **Creative Reference** on a static prop and **Motion Capture** on a rig. Mark two poses on one bone, correct an occlusion and export JSON and animated GLB. Reopen the clip. Check no footage or notes in the GLB. Only a separate simulated **Copy from Studio** may upload the take. | recordings, tests/perform-export.test.cjs, tests/performance-motion.test.cjs |
| C29 | **Queue feedback → Feedback → Preview changes** with a stub. Verify per-cue note and use, cached candidate, rejection, approval, undo decision and queue export. **Changes** distinguishes pending approvals from written files. Compare initial hashes. | feedback, tests/feedback-sync.test.cjs |
| C30 | **Apply to game** on one supported WAV. Check destinations, cancel once, try while playing, then confirm in the scratch harness only. **Play game**, stop, **Undo last batch** and verify byte restoration. On a fresh repeat change the target externally before undo. Verify refusal and preservation. | feedback, tests/game-changes.test.cjs |
| C31 | **Project checks**, then model **Benchmark** or simulated **Start optimization**. Compare angles, silhouette, material loss, timings and failures. Decline installation. A viewport result cannot establish in-game performance. Test installation separately in a scratch fixture. | tests/lod.test.cjs, tests/reduction.test.cjs, tests/model-preview.test.cjs |
| C32 | **Play game → Stop game → Run history → Export JSON** with a trusted sample only. Test cancel and missing tools. Compare the same scene and frame cap. Verify launch errors are legible, report matches the correct run and no other process stops. | desktop/tests/game-runner.test.cjs, feedback |

### Community retest on release candidates

Run the same candidate with disposable identities on Web and Desktop. Use keyboard and pointer at 1050 × 710 and at a larger size. Record commit, Web and Desktop bundle hashes, client engine, profile state, actual controls and the exported files. Keep production projects and invitations out of this run. These tasks supplement the unaided missions.

| Role | Task | Required observations |
| --- | --- | --- |
| New maker | Find Bramble Burrow, play, fork, change the palette and acorn count, then save and reopen. | The controls are clear once the game has focus. The original stays unchanged. The saved settings and extracted files belong to the new game. |
| Creator with one occupied cloud slot | Fork Kindlefall and change four log bundles to three. Try Escape, Back, reload and closing the tab. Cancel each exit. | Keep editing retains the three-bundle preview. The dialog offers a route to a ZIP and avoids disabled save actions. Existing cloud data stays unchanged. An applied change and an unsent request each trigger warnings. No warning remains after clearing the text and undoing. No prompt text appears in the ZIP. |
| Asset hunter | In Model catalog, find Sentry and Jellyfish. Open the source game and return to search. | File names, credit IDs and bytes agree across search, game detail and ZIP. After the covers decode, Play is on screen. Back to Model catalog restores search and focus. |
| Keyboard-first developer | Change genre rapidly, play, stop and export. Repeat after editing a slider. | Shelf, title and ZIP agree even on rapid input. Escape and Stop return focus to Play. Tab reaches Fork, then ZIP. On macOS WebKit use Option+Tab when Tab skips buttons. A focus hint explains how to resume controls. Exporting a fork leaves focus on its ZIP button. |
| Godot developer | Open each of the 60 starters in Model catalog without changing the dropdown. Then explicitly switch the Rescue helicopter foundation and reopen the model. | The selected label, file name, manifest mode and Godot description agree. Repeat with an existing illustrated project. Check ZIP integrity and import the first-party games offline in disposable folders. |
| Returning Desktop maker | Download one part and its game. Make a local remix, leave Community and return, restart, sign out and switch identities. | The local copy opens with the new rules even at the cloud limit. Selection survives same-member workspace changes. No previous member’s edit text, search or private project appears. |

Use `PD_STARTERS_ONLY=1` with `node preview/beta-journey.smoke.cjs --native` in the isolated beta fixture. Confirm account and workspace both report starters, hosted browse returns 403, and all 22 built-in games can play, fork and download. Omit the variable to exercise the catalog fixture separately. Keep billing off. Unpack every ZIP and validate every manifest asset and all 130 individual downloads against the corresponding files. Record simulated service checks separately from live configuration and signed release verification.

For remix evaluation, freeze inputs and expected full recipes before requesting changes. Include negation, relative counts, word and numeric counts, scenario nouns, unsupported requests and multi-setting changes. Score the entire result, including untouched fields. Separate templated instructions from varied natural language. For guidance, verify the first suggested action is enabled **now** in the actual dialog. A correct destination that is blocked behind an open modal is a failed recovery.


## Export check and verdict

For C01 and C03–C05 repeat across [the five original foundations](foundations.md), substituting each game's objective for gathering crystals. Verify movement and a pickup in adventure, E to gather in RPG, fire and timer expiry in shooter, a raised jump in platformer and E to build in simulation. Check restart, focus loss and mute. At phone width record whether a touch-only tester can actually play or can discover keyboard requirements.

For each ZIP extract to a fresh directory. Validate paths, byte lengths and SHA-256 against `foundation.json`. Check `project.godot`, editable scene and controller, art, WAVs, input settings and instructions. Import the actual download offline in a clean Godot environment. Play the same objective and compare the layout, rule and fitted slot. Mark archive validation, headless import, interactive play and human assessment separately.

Record one result per mission, variant and surface. Include run tag, build digest, engine and OS, dimensions and input, fresh or returning, expected action, first choice, detours, seconds deciding versus waiting, hints, observed file or service changes, retained evidence, severity and retest. Repeat high-risk paths at laptop size, keyboard only and 200% zoom. Check focus return, scroll access to sticky actions, readable disabled states and interruption recovery. On first confusion save a redacted screenshot and exact words. On data loss, unauthorized writes, cross-account exposure or unexpected spend stop that worker immediately and preserve the fixture.

Use **unaided**, **assisted**, **failed**, **blocked** or **out of scope** for each discovery attempt. Report deterministic checks separately. A passing archive test cannot answer whether someone can find the export or tell a private copy from a published one.
