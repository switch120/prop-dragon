# Fresh Project

## Public launch

**[Godot foundations](foundations.md)** give new creators a playable starting point. Generate one of five small projects from a recipe, fit starter assets and tune the exposed settings. Keep a blank workspace and a read-only Godot connection equally accessible. Deeper gameplay direction is a candidate for an optional Gameplay Mechanics skill after launch.

**Environments** is a dedicated view of existing GLBs. Browse the project, add or remove models from the collection, explore with Free fly and discuss a selection with Copper. Godot scene inspection stays in Models. Launch requires no layout editor or new export format.

## Flagship release after launch — Environment authoring

The first authoring milestone is a small reusable set. Place two instances of one prop, change one independently, then export the layout and its dependencies for use in a game. Use the train platform below as the acceptance example. Terrain tools, procedural generation and gameplay systems are outside this milestone.

### Longer-term project direction

A project should be a durable collection of assets, references, decisions and delivery targets. A game can consume several collections. A collection should survive a change of engine.

## The first five minutes

Choose **Start blank**, **Bring a folder** or **Connect a Godot project**. All three open the same studio. Start blank needs only a name and creates private managed storage. No game path, AI key, folder layout or engine choice required.

The empty workspace offers a drop zone and a conversation with Copper. Try “A rainy train platform at closing time, for a handheld game.” Copper proposes a short kit you can edit before spending anything.

| Asset | First review | Useful handoff |
|---|---|---|
| Modular shelter | Silhouette, scale and snap points | Editable source, mesh, materials, collision and LODs |
| Wet platform | Free flight, sightlines, seams and scale | Map, linked pieces, placement transforms and dependency list |
| Fluorescent hum | Audition the loop and its seam | Source, loop points, loudness and playback-ready file |

Pick one piece to establish the direction. Approve the look or sound before commissioning the rest. A brief can capture palette, scale, budgets, target hardware, rights requirements and example references. Copper suggests tags and a theme for review. A developer can skip any of this and import a file.

## How the studio owns work

- Stable asset IDs link editable sources, approved versions, generated derivatives and independent uses. Collections and labels are virtual. Moving a card does not rename a file.
- Imported folders default to linked and read-only. Offer an explicit copy into managed storage. Keep the origin and license on every derivative. Flag unclear rights before commercial delivery.
- An unmapped asset in a blank project is normal. Flag a broken link, missing dependency or budget regression. Report unused assets only against a chosen delivery target where usage can be assessed.
- A map is an authored asset with layout, materials, lighting, collision, anchors, ambient sound placements and dependency versions. A preview can walk it and audition it. Enemy spawning, quest state, inventory, rules and progression belong to the consuming game.
- Handoff starts with a portable, versioned folder of approved outputs plus a machine-readable manifest of IDs, dependencies, hashes, scale, axes, sockets, provenance and attribution. Show the delta on the next delivery. Never overwrite edits downstream without resolving conflicts.
- Engine adapters can propose import settings, materials, LOD switches and bindings. Show the affected uses, file changes, measurements and undo path before applying. Keep the authoring project usable without a live game connection.

## Post-launch authoring acceptance plan

1. Separate the studio project ID from its mounted source paths. Give existing mounts persistent project IDs without losing review history.
2. Create a blank project, add a brief and import a model and sound. Restart the studio and recover both assets and the conversation without a game checkout.
3. Assemble a small map using two instances of one model. Approve an alternate version for one use. Show impact before changing both.
4. Export the kit twice. The second export should contain only the changed files and an updated manifest. Verify all dependencies in a clean destination.
5. Link a Godot project later and preview the same delivery as a reversible proposal. A disconnected mount must leave the source collection intact.

Success means another tool can assemble the game using the delivered assets without needing Prop Dragon at runtime.
