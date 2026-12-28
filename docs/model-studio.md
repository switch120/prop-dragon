# Working with 3D assets

Choose a GLB in **Models**, then open **Model**, **Textures**, **Rigging**, **Animation** or **[Sounds](sound-studio.md)** in the inspector. Each tab uses the same loaded model. Keep the current camera, pose, temporary material colors, stills and review results while switching between tabs. The browser discards those changes when the file reloads, you reopen a model or you leave the 3D workspaces. No change is written to a game.

The catalog in **Models** shows static previews even when Copper is expanded. As rows approach the screen, the desktop service renders small images from the current GLB geometry and embedded PNG or JPEG base colors. Previews are cached by project, asset and file version. This runs locally without a GPU, Blender job or OpenAI call. Workshop keeps its Blender preview. The cube remains visible for unsupported files. Use the full viewer to inspect posed geometry, lighting and exact materials.

## Inspect motion and sound from a game folder

Connect the Godot project root to include its game files. **Model → Motion & sound** shows embedded GLB data, game references and Studio work side by side. Select a row to inspect its sources. **Animation** lists motion and animation resources, **Rigging** lists skeletons and attachment points, and **Sounds** lets you audition the original recordings. GLB sound counts refer to event markers. Opening a GLB alone cannot discover its game files.

### Manage a hybrid model

1. Expand **Copper** in **Motion & sound** for a proposed split between the editable asset and the game. Keep repeatable poses, pivots, sockets, skinning and cue timing with the asset. Keep responsive reach, state, interruption, blending and audio selection in the game. **Discuss with Copper** prepares a draft for review.
2. In **Sounds**, select a project recording and optionally choose an action, a rig or an attachment. This records the intended context of a sound, including for procedural actions. Detach removes the link and keeps the recording.
3. With an embedded animation, select the action under **Clip cues**. Scrub to the event, choose **+ Cue**, and select a recording and optional joint. Use **Link** to resolve a missing or ambiguous recording. Select a saved marker to return to the joint. Timed links are scoped to the model version in local Studio storage. Check any unresolved links after changing files.
4. Enable **Sound** to hear markers during playback. **Preload clips** prepares animation bindings for this viewer. It does not measure Godot or build game libraries.
5. **Save plan JSON** downloads the source hash, asset structure, references, Studio notes, routing and advice. It may contain private project paths. **Save GLB with markers** adds new event names and times to a separate self-contained GLB. Existing events remain in place. Recording overrides and joint context are in the plan. The game needs a controller to consume markers.

### Review a benchmarked library

Open a trusted **.copper-hybrid** report with **Load benchmark…** in the Copper section. Use **Match GLBs…** to select the candidate files together. The editor checks SHA-256 hashes against the selected original and the candidates. It uses only recordings already in the selected project. Reattach the report and files when starting a new review session.

Choose **Compare matched GLB** to inspect a pair, or **Open candidate in editor** for a separate local preview with its own Studio links. **Back to original** closes that preview. The report describes a specific revision and workload across the roster. Verify the revision and hardware before relying on it. Matching model bytes cannot verify a report's author, game scripts or runtime build.

When a report includes a game trace, the editor matches each occurrence by candidate hash, clip index, cue and time. **Hear** plays the selected take with its layers. Every layer must resolve to one project recording. A missing file leaves the event silent. The observation count comes from the report. A **Stop marker voices** entry interrupts handling or movement sounds while independent effects continue. A local link overrides the take for that marker. The preview does not reproduce spatial mixing, variant selection or effects driven by the current game state.

### Test a model in context

Expand **Copper** to review triangle count, level of detail, rig, motion and audio for any model. Triangle count covers the source model. Check the number of visible copies, silhouette, shading and measured frame cost at real camera distances before simplifying.

Open the original GLB in a linked Desktop project. Choose the scene and node under **Scene test** when more than one placement exists. **Save plan JSON** keeps that location with the model digest. Choose a mode under **Motion & sound**.

* **Model** keeps the normal editor, rig, clip and sound controls.
* **Scene** shows the model with its surroundings. Orbit, isolate, restore, play a clip or step through a pose. A standalone stage is labeled when no placement was found.
* **Gameplay** opens a supported game scenario or the selected scene. For dynamic models it can try the game entry. Check the target and camera before drawing conclusions. Input durations use direct script evidence first, then an optional Gameplay suggestion and finally a manual tap. You can switch an Input Map action to a twelve-frame hold. Scenarios have their own controls.

Review the setup before selecting **Run in a copy**. Trust the game before running its scripts. The [Desktop runner](../tools/model-sandbox/README.md) needs the preinstalled offline Docker image. It opens no native Godot window. Use **Save run JSON** to record the model and runner hashes, installed specialist versions, commands and final state. Keep these local reports private. **Stop & return to model** discards the copy. The web preview supports the model and plan. Hardware profiling remains a separate test.

The local scan follows text scene nodes, resource assignments, animation libraries, recognizable script references and cue sheets. References are evidence to check in the game. Shared scripts can mention unrelated actions, and runtime generation, binary resources and dynamic paths can leave gaps. No project script runs during this scan. The browser can inspect individual GLBs up to 160 MiB from a read-only game root. Separate GLB imports retain their 64 MiB limit.

For Broadcast Zed’s first-person weapons, use **Rigging** to highlight the fitted sockets. In **Animation**, play or scrub Fire and Reload. This timing illustration uses game timing and a generic body gesture. Use a saved capture for measured poses. Reopen the game to verify hand contact, shader-driven moving parts, camera motion, interruptions and the final audio mix.

### Compare an action with Copper

Select **Animation** or **Rigging** and scroll to **Copper · Motion review**. Copper considers the existing rig, embedded actions and references. The recommendation describes what can move into a clip and which decisions need to stay in Godot.

- **Generate comparison** appears for a saved Desktop capture or supported Godot transform resources. The left side plays the captured transforms or resource keys directly. The right side plays the independently loaded export. Both use the same geometry. Confirm the capture revision before drawing conclusions about current game code.
- **Compare local file…** works with any loaded model. Choose a compatible `.copper-motion` file to generate a trial or a candidate GLB to compare two files. A matching action plays on both models. When the names differ, the original stays in its rest pose.
- Drag to orbit both views. Step between keys, scrub or change playback speed. Toggle the skeleton to inspect joints. Selecting a marker seeks to the event. Enable sound to hear linked project cues. Only one set of cues plays. The final sound mix and game effects require a game test.
- **Copper Labs** appears when the capture includes a runtime comparison for the same recorded revision, export digest and tested import settings. Expand it for the measured animation update cost and failed cases, including interruptions. Hybrid playback combines scripted placement with recorded motion. Peak offsets use model space. A matching digest identifies an export but cannot authenticate a report. Use trusted captures and verify the game revision independently.
- **Discuss comparison** opens a draft with scope, sizes, key counts and any matching import and benchmark results. Review before sending. The draft excludes frame data, file paths, source code and recorded sound. **Save GLB copy** downloads a separate file with markers in animation extras. Audio stays external. A controller must map those events to the game.

The local resource importer requires an AnimationPlayer directly inside the GLB instance with its default root. It supports the sole GLB root and its unambiguous direct children, with Godot 4 packed position, rotation and scale keys using linear or step interpolation. It declines nested scene paths, mixed method tracks, unsupported easing, loops, missing targets and ambiguous names. Review the resulting node mapping. A capture is required for arbitrary script behavior, procedural hands and motion on hardware absent from the source GLB. With no recording, some single rigid models also offer **Save GLB trial** for a timing illustration.

The game is never executed by the scanner. Desktop reads data-only captures from the current private profile under `motion/<project id>/<asset id>.copper-motion`. Browser sessions can open a capture explicitly. The source digest must match, and a replacement rig must match its own digest. The display checks engine measurements against the new GLB digest before showing them. Measurements describe the supplied snapshot and settings. External scripts can change independently of model bytes. Import tests measure playback fidelity. Measure game frame cost on target hardware separately.

Use shared action and socket names and test interruption, cancellation, hand contact and variable speeds in an isolated project. Keep input, ammo, timing decisions, audio selection and blending in Godot. Neither the trial nor the comparison writes to the game.

## Try the Workshop robot

1. Open **Model** and choose a camera angle. Drag to orbit or scroll to zoom. Use the grid and wireframe controls to explore the silhouette. The dimensions show the rest bounds on each axis before display scaling. Capture A, choose Porcelain, try a tint and capture B. Open **Review** to compare the two and clear the stills.
2. Open **Rigging** and choose Socket.Tool. Turn **Textures** off to see the rig through a translucent neutral surface. **Mesh** hides the surface entirely. Leaving Rigging restores the original materials and preview tints. Isolate the skeleton or hide it to see only the marker against the surface. Play Wave. **Measure travel** estimates the path of the selected joint or attachment over 25 evenly spaced poses in the clip, including the first and last. A hand can travel far and still end where it started. The start-to-end distance measures that difference. Both distances use the source scene’s units. Named attachment nodes are hints and may not represent a game socket.
3. Open **Animation**. Scrub to a specific time, change playback speed or use **Rest pose** to restore the imported transforms. With the stills empty, choose **Three poses**. The viewer captures the selected clip at 25%, 50% and 75% from a fixed camera and returns to the previous playback state. Capture manually instead for a specific contact event.
4. Choose **Render** to inspect four images of the original exported robot from the isolated Blender worker. Preview tints and poses only affect the interactive 3D view. **Download Beacon.blend** saves the original editable sample with its packed face image, rig and Wave action. The worker reopens it, checks the socket at five frames and repeats the checks after GLB export and reimport. Only this sample has a source download.

## Interpret the checks

**Run model checks** inspects decoded geometry, material UV channels, skin weights and joint indices, and animation tracks. Each class of problem shows a count when repeated and an example to investigate. Expand **What was checked** to see the coverage. Larger assets can reach inspection limits. A partial review reports the limit. Importers may normalize weights or sanitize names. The display uses the original joint name when available.

**JSON** exports a local report with the selected project and file identity, relative paths, references, model statistics, checks, findings and any active joint measurement. Keep reports private when they contain project information. The inspector does not measure game performance or prove contact, deformation or runtime behavior. Embedded GLB animations can differ from game-driven motion.

## Make a separate candidate

[Perform](perform.md) lets you work from a local video or record a demonstration. Use Creative Reference for notes or Motion Capture to trace a limb and export a rotation track.

[Ask Copper](copper.md) to reshape a named mesh or a material region, add geometry, create a child bone or bind a new part to a joint. Copper also supports material, scale and playback changes. Each draft starts from the original GLB. Copper sends matched renders and review context to OpenAI. Temporary viewport tints and poses stay local. Check the [cost estimate](metrics.md) before submitting and inspect the approved download in a separate project before integrating it. Automatic gameplay verification and reversible installation remain planned.

Specialist texture creation stays outside the app. Keep origin, usage rights and required credits with externally prepared assets. Check materials, UVs and appearance locally. The pilot does not upload models, sign in to a 3D generation service, run game scripts or install candidates.
