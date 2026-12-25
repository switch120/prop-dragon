# Working with 3D assets

Choose a GLB in **Models**, then open **Model**, **Textures**, **Rigging**, **Animation** or **[Sounds](sound-studio.md)** in the inspector. Each tab uses the same loaded model. Keep the current camera, pose, temporary material colors, stills and review results while switching between tabs. The browser discards those changes when the file reloads, you reopen a model or you leave the 3D workspaces. No change is written to a game.

The catalog in **Models** shows static previews even when Copper is expanded. As rows approach the screen, the desktop service renders small images from the current GLB geometry and embedded PNG or JPEG base colors. Previews are cached by project, asset and file version. This runs locally without a GPU, Blender job or OpenAI call. Workshop keeps its Blender preview. The cube remains visible for unsupported files. Use the full viewer to inspect posed geometry, lighting and exact materials.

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
