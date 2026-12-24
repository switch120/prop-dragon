# Find and inspect assets

Start in **Assets**. Filter by type and click tags to combine them. The search also matches embedded clip names, resource paths, aliases and referring files. Use the arrow to hide the library. The search icon or slash key brings it back. Sound Studio has its own collapsible cue list.

- **Models** are GLB files. Use the inspector to view materials, preview up to 48 embedded textures, toggle bones, select and play animation clips, and [compare poses](model-studio.md).
- **Maps** are a subset of models. Names and Copper categories suggest environments. Use **Register as map** or **Remove from Maps** to correct the list for this browser and project. **Free fly** works on any loaded GLB. Drag to look with inverted vertical movement, use WASD to move, Q and E to descend and ascend, Shift for speed and Escape to reset. Click the viewport if keyboard focus moves elsewhere. Flight ignores collisions. The preview shows the exported environment, without runtime scripts, spawned objects or game logic.
- **Sounds** are WAV, OGG and MP3 cues. Click a waveform to audition from that point or select a cue to enter [Sound Studio](sound-studio.md).
- **Scenes** are saved Godot node hierarchies in TSCN files. **Scripts** are GDScript files with geometry construction calls. Both show references and link to directly referenced catalog assets. The scanner never runs game code.

## Copper tags and conversations

Local tags describe files and direct references. With an OpenAI key, opening a catalog starts automatic classification of missing or changed entries. The application sends batches of up to 32 asset types, the last three components of relative asset paths, and short related script, sound or caller filenames. It skips file contents for tagging. Results are suggestions stored in PostgreSQL by project, asset and file version. Check **Metrics → Stages** for spending. A failed batch can be retried from the library. Set `COPPER_AUTO_LABELS=off` in the host’s private `.local/compose.env` and run `./gam refresh` to stop new classification calls. Existing cached labels remain available.

**Ask Copper** opens an asset conversation. Choose **Optimize**, **Add rigging**, **Add animation** or **Add sound** for a dedicated topic. Messages use the configured OpenAI model, asset metadata, caller names and up to four previous exchanges. The chat displays up to 20 saved exchanges for that topic and file version. The current draft and local media are temporary. Video reference notes can be added to the message before sending. Sound takes can be played and downloaded in the conversation. Save them before closing. The browser does not upload recordings.

**Open in Blender review** carries the brief into the [candidate workflow](copper.md) for editing before submission. It supports adding child joints and rigid attachments to an existing rig. Planning a new rig, skinning, simplification or new motion in chat does not execute those operations. Use [Perform](perform.md) for guided motion on a rigged model.

## Performance

The project console runs local checks on the current catalog. It groups findings by priority and check, then sorts by the number of occurrences and source size. Select an asset to inspect it or send its finding to Copper for discussion. Change the priority or mark the finding reviewed. These preferences are saved in this browser per project. Changed evidence or a replacement file reopens the finding. Workshop fixtures are excluded.

Checks flag repeated files, sources of at least 16 MiB, over 100,000 estimated mesh triangles, at least 250 mesh nodes, unreadable geometry, possible overlap with procedural geometry and assets without known direct links. A matching string in a script is a possible runtime link. Cue sheets can provide direct file references. Generated paths, UID references and external libraries can escape detection. Never delete a file on this evidence alone.

**Benchmark** redraws the selected model for 60 frames or three seconds. The result depends on this browser, hardware, display refresh and viewport. Verify runtime bottlenecks with the game profiler before changing assets.
