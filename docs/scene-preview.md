# Inspect scenes and geometry scripts

In **Models**, select **Scenes** or **Scripts** and choose an asset. Supported geometry opens in **Godot** with a local 1280 × 720 still. You can open **Source** while it renders. **Used by** opens a referring scene. **Details** links to models, sounds, scripts and scenes that the selected file references.

- **Scenes** show static geometry with studio lighting. **Nodes** displays the saved hierarchy, including nodes omitted from the frame. Embedded box, sphere, cylinder, capsule, plane, quad, prism and torus meshes can appear. A saved primitive may carry a literal material color. Referenced GLBs use a neutral material. A nested scene or model needs an exact catalog path.
- **Scripts** shows the geometry builders found by the [catalog](library.md). **Meshes** lists supported literal primitive declarations. Godot lays them out individually at a common size. Their arrangement, color and relative scale in the game may differ. A builder that generates its vertices at runtime opens to read-only source.
- **Source** shows the first 196,608 characters with line numbers. Keep source private when sharing a screen. If Godot is unavailable or the scene has no supported 3D content, the viewer falls back to the saved nodes or code. The Workshop radio keeps its original sample capture.

## Isolation and limits

The desktop session can inspect an exact catalogued source version over the local API. Project source stays out of asset downloads, thumbnail requests and the render worker. The API reads the scanned file with symlink and version checks. A separate process extracts numeric GLB triangles and skips textures and external references.

The packaged Godot worker runs in a temporary sandbox with a bundled project, bounded numeric geometry and a short list of built-in mesh types. It never loads the game project or its scripts. Runtime animation, procedural placement, game cameras, plug-ins, shader effects, 2D composition and unsupported resources are omitted. Inspect a model directly for its material and animation preview. Use the game editor to verify the final scene.

The viewer limits a frame to four nested scene levels, 16 scene visits, 256 geometry placements and 12 distinct GLBs. Each GLB can contain up to 150,000 triangles and occupy up to 64 MiB. Across placed GLBs the frame permits 300,000 triangles. Large or unsupported content can produce a partial view. Up to ten frames are cached in memory by project, asset and catalog revision. The source view and render use the local service without a cloud provider.

## Verify

Run `node --test tests/scene-preview.test.cjs tests/thumbnail-image.test.cjs` after building the API. After packaging on a Mac with Godot installed, run `node desktop/tests/scene.smoke.cjs` from the repository root. The smoke test creates an isolated fixture using the packaged Workshop GLB, checks both scene and script frames for dimensions and visible variation, then cleans up the fixture. It does not read registered games or sign in.
