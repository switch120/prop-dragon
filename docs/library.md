# Find and inspect assets

Start in **Models**. Filter by type and click tags to combine them. The search also matches embedded clip names, resource paths, aliases and referring files. Use the arrow to hide the library. The search icon or slash key brings it back. Sound Studio has its own collapsible cue list.

- **Models** are GLB files. Use the inspector to view materials, preview up to 48 embedded textures, toggle bones, select and play animation clips, and [compare poses](model-studio.md).
- **Maps** is a category in **Models**. Use the Maps shortcut or choose Maps in the category filter. For the first map, open its GLB and set **Category → Maps** in the inspector. Use Scenery for pieces such as walls and stairs. Existing Map tags and earlier manual additions and exclusions still count. **Free fly** works on any loaded GLB. Drag to look with inverted vertical movement, use WASD to move, Q and E to descend and ascend, Shift for speed and Escape to reset. At normal speed you can cross the longest side of the preview in about 1.5 seconds. Click the viewport if keyboard focus moves elsewhere. Flight ignores collisions. The preview shows the exported environment, without runtime scripts, spawned objects or game logic.
- **Sounds** are WAV, OGG and MP3 cues. Click a waveform to audition from that point or select a cue to open [Studio → Sound](sound-studio.md).
- **Scenes and scripts** stay in the project index for reference tracking and checks. The asset list shows only models and sounds.

## Organize a project

Each model has one primary category. Choose a category in the library, then narrow it with tags such as Rigged or Textured. The same tag can appear in multiple categories. The scan uses names, folders, tags, references and recurring asset families to suggest useful groups for this game. Maps is available even in an empty group.

To move a model, use **Category** in its Model details. Choose a group or **New category…** to create one by assigning this model. Other models in the project can now use that group. Choose **Suggested** to follow the current suggestion again. Manual choices apply to Models, Checks and the project catalog on this device. They survive rescans, including new Copper suggestions for that model. They leave file paths, shared tags and game content unchanged.

### Tell Copper where you plan to release

In **Project settings → Release targets**, select every planned destination and choose **Save project details**. Use **Other** for a destination outside the list. You can pair a storefront like Steam with specific operating systems. Guidance about controls, download size and platform services leaves every combination available. These choices inform Copper’s project and asset conversations, model reviews and optimization advice. They leave the game’s export configuration unchanged.

Leave the choices empty for automatic suggestions. Studio checks the linked game’s `project.godot` description and platform declarations, export presets and explicit statements in root README and AGENT or AGENTS files. For example, write **Release targets: iPad, Apple TV** in `README.md`. A generic iOS preset alone suggests iOS. Studio shows the evidence beside each suggestion. Copper treats these destinations as unconfirmed until you select and save them. Use **TBD** to skip inference altogether.

The scan runs locally. The release hints contain recognized names and source labels. Copper receives the destinations without the file labels or document bodies. Saved choices follow the existing Local or Cloud project details. Clearing all choices and saving returns to automatic suggestions on the device with the linked game.

### Optional Copper suggestions

For a connected Godot project, **Project settings → Copper organization** shows the cost of enabling automatic labels. Copper uses the game name, genre, recognized release targets, engine settings, input actions, asset names, catalog counts, recurring model terms and suggested groups. It can propose different categories in different games. Personal category names, custom target text, source code, paths and asset files stay out of these requests. Changing release targets alone costs no credits.

New or changed items cost 1 Agent per batch of up to 24 while enabled. Large scans prioritize models. Existing labels are reused without a paid refresh. Pause automatic labels to stop future batches. Local grouping and manual changes work without Copper.

## Review assets without editing the game

Use **Needs review** to narrow the library to open model decisions, sound shortlists with no recorded fit, and uncertain runtime links. For local game folders the scanner recognizes the Model, GLB and Decision columns of `previews/model-review/catalog.csv` and the file cue lists in `tools/sound_review/freesound.json`. Search by either the catalog name or the filename. These are review hints. A runtime match, a caller of that script or a shader loaded by it does not establish what appears in the running game.

1. Choose **Queue feedback** beside a model or the active A cue in **Studio → Sound**. Give each use its own note, including what to preserve and how to test it. New drafts save on this device as you type. Choose **Queue feedback** to include one. When editing an existing note, choose **Save changes** before closing.
2. Open **Feedback** on the left to jump back to an asset, edit notes, remove or undo. **Pass options → Start empty pass** keeps the old pass in the selector. The list is scoped to the local profile and project folder.
3. **Pass options → Export JSON** includes queued feedback for available assets with matching source and known reference versions. It excludes drafts, removals, missing and changed files. Reopen changed assets to review again. Store the export outside the game. **Restore JSON** adds a pass for that same project and checks versions first. A file copied to a different machine may have new versions.
4. The export contains names, relative paths, changes you requested and comparison metadata. Keep private notes local. It contains no media, payment, approval or instruction to write files. Restoring a queue never starts generation or applies edits.

Sound Studio remembers the comparison while switching cues. For a queued comparison, reopen the local sound folder after a restart to reconnect a matching candidate by its content hash. Check the pinned A cue when filtering. A single search result becomes the active cue. Multiple results leave the current cue selected. **New sound** matches the cue sample rate for supported mono PCM16 WAVs from 8 to 96 kHz. Other destinations retain the 48 kHz mono PCM16 take format. Check format warnings, shared uses and the mix before replacing any asset in your own tools.

### Preview feedback

- Select a row in the left list to see the full note and preview on the right. For a sound without a comparison, use **Play original** to hear the cue from the beginning, or click the waveform to listen from a particular point. Starting a new cue stops the previous one. The compact waveforms scale independently for legibility.
- Select a model thumbnail to orbit the original. If the file has a skeleton, turn on **Rig overlay**. For animation, select a clip, play it, drag its timeline or choose one of the three pose thumbnails. A note captured during playback opens at its recorded clip and time when available.
- Choose the **Feedback queue** breadcrumb, the close button or Escape to return to the list. **Open asset** takes you to the editor, where a **Feedback** shortcut brings you back. Use **Edit note** to revise the feedback. Find separate model reviews in **Optimizations**.

### Compare AI copies in Desktop

Choose the project at the top of Studio. **Feedback**, **Project** and **Concepts** use that selection. **Creations** shows quick models and ready concept meshes for this game. [Save models or bring them into Godot](creation-import.md). For a local game without a saved gallery, **Enable gallery for this project** saves its name against the current project key. Opening Concepts alone does not create a project.

1. Open **Feedback → Preview changes** in a registered local game and select up to eight notes. Check the provider and notes before choosing **Generate copies**. Prop Dragon AI charges two Agent credits per batch. Other configured providers use their own billing. The planner receives item numbers, kinds, uses and notes. Omit private material from those fields. Media and scripts stay on the device.
2. Choose mono or stereo PCM16 WAVs for attack, tail, fade and timing changes, or single-mesh static GLBs for airborne release blends. On Mac, Studio checks the registered game's flight scripts before showing matched settings for each supported prop. Changing the scales or vertical offset switches that copy to **Preview only**. **Use game settings** restores the tested values. A matching filename alone cannot enable installation. A WAV replacement affects every use of that file, so audition it against the ambient mix in each context. The service limits inputs to 24 MiB each and 64 MiB per batch. Unsupported operations remain queued.
3. Selecting a row opens its comparison alongside the list and checks both file fingerprints. A is the saved original and B is a separate local proposal. Both audio lanes use the same time and amplitude scales. Compare their peak times and RMS levels, then listen to either side or choose **Play A then B**. For throws, drag to orbit both previews together, scrub the release timeline or jump to **End of blend**. The Release animation centers the airborne model and eases its scale. Check shared sound uses, runtime shaders, physics, contacts and landing separately in gameplay before integration.
4. **Approve & next** advances to the next pending copy. **Approve copy** finishes the last one. Approval, **Reject** and **Undo decision** affect just that version of that note. Original and candidate bytes and decisions stay in the local Desktop profile. Editing or restoring a note starts a new review. A source or reference change blocks approval. Queue exports contain no copy or decision. There is no automatic game write or publish step.

### Apply approved feedback on Mac

If the game redirects a WAV through `catalog_swaps/sounds.json`, Desktop leaves it unchecked in Preview changes. An unreadable route map also limits WAVs to previews. Review the active sound file before spending credits. Desktop checks the route again when you confirm installation.

Copper proposes edits. Desktop creates comparison copies and records your decisions locally. Only a separate confirmation in the Mac app can install a batch. This workflow applies to a registered local Godot project. It never publishes a build or uploads the edited game.

1. In **Feedback → Queue**, select a row and compare the original with the proposed copy on the right. Choose **Approve & next** to keep reviewing. Approval alone leaves the game unchanged.
2. Eligible approvals start checked, including previously approved copies in this pass. Clear any you want to leave out. Select up to eight changes, one per asset. A WAV replacement affects **every use** of that file. If you want to change only one trigger, leave that cue unchecked until it has its own file.
3. Stop the game and close the Godot editor. Choose **Apply to game** at the top right. Check the folder and every destination in the Mac dialog. **Cancel** is the default. Confirm **Apply to game** only when all files are correct. Then choose [**Play game**](desktop.md#play-a-godot-project-and-review-runs) in the Studio header to import and try the applied changes.
4. To revert, close the game and Godot again. Choose **Undo last batch** and confirm **Restore files**. Repeat in reverse order for earlier batches. Changing an approval does not restore installed files. Undo stops if a newer edit would be lost. For an interrupted batch, inspect the files and use the same Undo command. Restored bytes have new filesystem versions, so queue fresh notes for further edits.

The supported edits are PCM16 WAV replacements and a version-specific Broadcast Zed integration for the airborne shockwave, snare and vortex. Select all desired throws together. Their shared GLBs stay intact. Desktop applies the reviewed timing, centered pivot and scale to the airborne branch of `game/field_supplies.gd`. Held scale is 0.42, original Y is −0.073, and flight scale is 0.57 for shockwave and vortex or 0.85 for snare. Another flight batch requires undoing the earlier one first. Other models remain previews.

Desktop checks approvals, source versions, references and regenerated copies before and after confirmation. It keeps original bytes and batch history under `feedback-changes/<project>` in the private native profile, including backup bytes after undo. Changes shows active batches and up to 50 completed restores for the registered game. Refresh compares each current file to the saved fingerprints. **Original restored** means the bytes match the file before that batch. A later edit or a missing file requires a new check. An older backup may have no recorded apply time. Protect that folder along with the rest of the profile. Each replacement is atomic per file. A multi-file installation can be interrupted.

## Copper tags and conversations

Desktop derives tags from files and direct references. Saving an asset to a cloud folder does not sync the local tag index. Desktop disables automatic cloud classification. Existing cached labels remain available.

**Ask Copper** opens an asset conversation. Choose **Optimize**, **Add rigging**, **Add animation** or **Add sound** for a dedicated topic. Messages use the configured OpenAI model, asset metadata, caller names and up to four previous exchanges. The chat displays up to 20 saved exchanges for that topic and file version. The current draft and local media are temporary. Video reference notes can be added to the message before sending. Sound takes can be played and downloaded in the conversation. Save them before closing. The browser does not upload recordings.

**Open in Blender review** carries the brief into the [candidate workflow](copper.md) for editing before submission. It supports adding child joints and rigid attachments to an existing rig. Planning a new rig, skinning, simplification or new motion in chat does not execute those operations. Use [Perform](perform.md) for guided motion on a rigged model.

## Project checks

To work through one part of your game, try **Models → Weapons → Checks → Guided review**. The shortcut carries over the category and a single selected tag. In Checks, counts refer to findings, so one model can contribute several.

The **Checks** badge counts open Critical and High findings across the project. Workshop samples are excluded. Open one group at a time. The thumbnail or asset name opens the editor for a model. Sounds have a waveform you can audition. A linked Web folder can show a placeholder until you open the model. **Back to Checks** or **Esc** returns to the same check. The workspace remembers filters, the open group, guidance level and scroll position for each project during this session.

**Rule priority** comes from local thresholds. For example, an empty model starts at Critical and a model above 400,000 triangles starts at High. Change the dropdown to set **Your priority** or choose **Suggested** to undo it. Priorities and review decisions stay on this device. Changed evidence or a replacement file reopens the check.

### Check a model in the editor

Open a model from Checks to see that issue and its steps beneath the model name. If you open the model from Models, choose **Show steps**. Switch between issues there or choose **View guide** to review the selected issue in Checks.

For **Large source**, compare the exported game size before and after a change. **Inspect textures** opens the Textures tab when textures are available. Try reducing one large texture in a copy. Keep the original if the export barely shrinks or the model loses detail at normal play distance.

### Review one asset

1. Choose **View guide** on a row or **Guided review** for the filtered list. The guide starts with the highest priority and groups checks for the same asset together. At equal priority, it puts measurable issues ahead of uncertain references.
2. Choose **Step by step** for the reason and a pair of checks, **Quick review** for a short action, or **Technical** for measurements and verification. Switch issues above the instructions to review the same asset from another angle.
3. For a model or sound, choose **Inspect** to see or hear it. **Ask Copper** opens an editable question focused on this issue. Review the draft and any provider cost before sending. Guided steps and filtering run locally.
4. **Record feedback** opens a note linked to that issue. Describe the scene, what happened and what you want to preserve. **Queue feedback** saves the note locally. Sending feedback for Preview changes and installing an approved change are separate actions.
5. **Mark reviewed** moves that issue to **Show reviewed** and continues with the other checks. It leaves the asset unchanged. **Next asset** skips ahead without marking anything reviewed. Use **Reopen** to put an issue back in the queue.

Use **Finding type → Exclude reference checks** to focus on file and geometry issues. For a dense model, check for existing lower-detail meshes at a distance. Compare a test copy against the original using the same camera and lighting. Verify close-up details, material slots, textures and animated attachments. Then use **Reference checks only** to trace scripts, cue banks and intentional source assets in play.

Checks flag repeated files, sources of at least 16 MiB, over 100,000 estimated mesh triangles, at least 250 mesh nodes, unreadable geometry, possible overlap with procedural geometry and assets without known direct links. A matching string in a script is a possible runtime link. Cue sheets can provide direct file references. Generated paths, UID references and external libraries can escape detection. Never delete a file on this evidence alone.

**Benchmark** redraws the selected model for 60 frames or three seconds. The result depends on this browser, hardware, display refresh and viewport. Verify runtime bottlenecks with the game profiler before changing assets.

### Comparing a model from Checks

Open a model finding and choose **Compare a copy**. Supply a second GLB with embedded textures on Web or Desktop (up to 160 MiB per file). Desktop can also build a temporary local copy of a supported static single mesh up to 64 MiB. It targets 40% of the triangles and leaves texture resolution unchanged. This uses no generation credits.

The previews start linked. Use **Link views** to change how you inspect them. **Record an in-game test** accepts your own frame times. Studio does not run or time the game. Choose a preference or **Keep flagged** to save the note locally. To revisit it, open the same comparison with the same files in this profile. **Save B** exports the copy separately. Choosing B leaves the game untouched.
