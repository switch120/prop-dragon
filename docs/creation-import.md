# My Creations and Godot imports

Choose a project and open **Creations**. You can create models before linking a Godot folder. **New model → Add game context** puts a selection from the project brief and asset notes in the editable prompt. Check the prompt and price before creating. Existing quick models keep their revisions and conversations. Opening a model in Studio leaves the game folder untouched.

**Project → Earlier creations without a project** lets you assign earlier quick models one at a time. The original and its history stay together. On services that have not enabled project assignments, Desktop remembers the link in this member’s local profile. Other devices can have different assignments. Connected projects with server support can sync new assignments. Ready concept meshes already belong to their originating project.

**Save locally…** exports one saved GLB to a new file outside Godot. This does not export Copper history or the rest of the project. To use it in another game, switch to that game, add the saved file in **Asset library** and select **Import into Godot…** on its saved copy. The original creation stays with its source game.

## Start from either end

- In Desktop, choose **Import into Godot…** on a model in the current project's Creations. This is available with a linked local game. If several folders are linked, open the intended game folder first.
- In a fresh Codex or Claude Code session with that game's Copper plugin, try “Ask Copper to import Desk lamp v4 into this game on the reception desk. Preserve the interaction.” Use the exact displayed creation title. The plugin can suggest a scene, node and local transform when it has evidence. The tool is named `copper_request_import`.
- Open the same local game in Desktop within 24 hours. Under **Creations**, select **Find model**, then **Review request…** on the matching model. The plugin cannot see your account library. A request is a local suggestion available to the same Mac user for that game folder. Avoid private notes in the request. Review before sending any details to an AI provider. Dismiss unwanted requests.

## Plan, confirm and test

**Place in a scene** adds one child under a saved 3D node in a supported Godot 4 text scene. Coordinates use the parent’s space. **Replace a visual** updates one supported model instance or mesh visual, keeping its transform. **Files only** puts a new self-contained GLB in `res://prop_dragon/`. Existing filenames get a numeric suffix.

Use **Discuss with Copper…** for scene advice or to plan a new interaction. It prepares an editable draft. Press **Return to import** after discussing the plan. Text in the message cannot change gameplay by itself. Use a game engineer for script-generated placements, inherited scenes and new logic.

Review the model preview, file paths, target and scene changes. Close the Godot editor and let running imports or games finish before applying. Confirm the write in Desktop. Applying the model leaves the original creation and other versions intact. Playtest placement, collision, visibility, map transitions and existing interactions separately. **Undo last import…** restores the saved scene and removes the new GLB when safe. It stops on newer changes or detected references. Review any code that constructs paths dynamically before undoing. Godot-generated import settings can remain.

**Checks → Review runtime world placement** is low priority. A sparse 3D main scene with a script that appears to construct the world can lack stable targets. Try named attachment points or one reusable room before changing how the game builds its maps. Compare startup, memory and map switching on the intended device.
