# Find and inspect assets

Start in **Models**. Filter by type and click tags to combine them. The search also matches embedded clip names, resource paths, aliases and referring files. Use the arrow to hide the library. The search icon or slash key brings it back. Sound Studio has its own collapsible cue list.

- **Models** are GLB files. Use the inspector to view materials, preview up to 48 embedded textures, toggle bones, select and play animation clips, and [compare poses](model-studio.md).
- **Environments** in the main navigation shows GLBs with the existing Map tag. Names and Copper categories suggest environments. In **Models**, select a GLB and choose **Add to Environments** in its Modeling details. **Remove from Environments** only changes membership for this browser and project. The original file stays in Models. **Free fly** works on any loaded GLB. Drag to look with inverted vertical movement, use WASD to move, Q and E to descend and ascend, Shift for speed and Escape to reset. At normal speed you can cross the longest side of the preview in about 1.5 seconds. Click the viewport if keyboard focus moves elsewhere. Flight ignores collisions. The preview shows the exported environment, without runtime scripts, spawned objects or game logic.
- **Sounds** are WAV, OGG and MP3 cues. Click a waveform to audition from that point or select a cue to open [Studio → Sound](sound-studio.md).
- **Scenes** are saved Godot node hierarchies in TSCN files. **Scripts** are GDScript files with geometry construction calls. Both show [static Godot previews](scene-preview.md) when supported, read-only source and links to referenced catalog assets. The scanner never runs game code.

## Copper tags and conversations

Local tags describe files and direct references. Desktop disables automatic cloud classification. Existing cached labels remain available.

**Ask Copper** opens an asset conversation. Choose **Optimize**, **Add rigging**, **Add animation** or **Add sound** for a dedicated topic. Messages use the configured OpenAI model, asset metadata, caller names and up to four previous exchanges. The chat displays up to 20 saved exchanges for that topic and file version. The current draft and local media are temporary. Video reference notes can be added to the message before sending. Sound takes can be played and downloaded in the conversation. Save them before closing. The browser does not upload recordings.

**Open in Blender review** carries the brief into the [candidate workflow](copper.md) for editing before submission. It supports adding child joints and rigid attachments to an existing rig. Planning a new rig, skinning, simplification or new motion in chat does not execute those operations. Use [Perform](perform.md) for guided motion on a rigged model.

## Project checks

The **Checks** badge counts open Critical and High findings in the current project. Empty models, scenes and sounds start at Critical. Workshop fixtures are excluded. Groups start collapsed. Expand a priority and check to see findings sorted by occurrence count and source size. Select an asset to reveal it in the catalog or send its finding to Copper for discussion. Change the priority or mark a finding reviewed to update the badge. These preferences are saved in this browser per project. Changed evidence or a replacement file reopens the finding.

Checks flag repeated files, sources of at least 16 MiB, over 100,000 estimated mesh triangles, at least 250 mesh nodes, unreadable geometry, possible overlap with procedural geometry and assets without known direct links. A matching string in a script is a possible runtime link. Cue sheets can provide direct file references. Generated paths, UID references and external libraries can escape detection. Never delete a file on this evidence alone.

**Benchmark** redraws the selected model for 60 frames or three seconds. The result depends on this browser, hardware, display refresh and viewport. Verify runtime bottlenecks with the game profiler before changing assets.
