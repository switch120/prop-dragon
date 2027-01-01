# Copper for Codex and Claude Code

**Copper plugin 0.13.0 · Local developer preview**

For one plugin that follows the active game in Codex and Claude Code, use the [workspace setup](copper-check-handoff.md#test-one-copper-installation-per-assistant-profile). With Desktop reviews enabled, try “@Copper, walk me through my last playthrough. Did it hold 30 FPS? What should I investigate first?” See [playthrough review](copper-check-handoff.md#review-a-playthrough) for the evidence and limits. The pinned setup below remains available for individual projects.

Ask your engineering assistant which model a scene uses, what travels with that model and what the game controls. The maker directs the game. The engineering agent owns code and integration. Copper explains the asset and the evidence behind its advice.

Try “Review the character before I change its animations. Which file is actually referenced, which clips should I preserve and what still needs a playtest?” Or “Review the reload sequence. Separate what the GLB contains from what the controller and audio system do. Make no changes.”

## When Copper earns a call

Use local inspection for a known setting or an ordinary code question. Bring Copper in when changing an asset could break a binding, an override or an animation-dependent action. Give it one decision to inform. The engineering agent checks the branch in source and the maker decides whether to make the change.

| Maker’s change | Copper should establish | Engineering agent should check |
|---|---|---|
| Replace a character while keeping an object attached | Which model is used, available clips, joint hints and likely controller locations | Which transform is sampled, including fallback when playback is disabled |
| Change a reload animation or sound | Asset identity, authored markers, known timing and relevant scripts | Which event commits the state, what interruption cancels and what needs a playtest |
| Change impact particles to loop | Scene references, signal paths and candidate cleanup methods | Whether collision, damage and deletion can still occur exactly once |

For example, ask “If I loop the impact effect, can the projectile damage a target twice or stay alive? Check the active scene and tell me what you would verify before changing anything.” A scoped host can make one call like this.

```json
{
  "query": "launcher.tscn",
  "task": "Make the impact effect loop",
  "question": "Which guard prevents a second hit, and what frees the projectile when playback never finishes?"
}
```

A useful answer identifies the binding, the controlling branch and its consequence, cites the relative path and line, then proposes one observable failure test. Separate a source prediction from anything verified at runtime. Skip Copper if local evidence already answers the question. No edits, import requests or game execution are needed for this workflow.

### Check what else could break

When a task or question is supplied, the combined review may include `dependencyChecks`. Follow the referenced locations to other users of a resource, timer or clip and to any completion or cleanup handlers. These are bounded, partial static observations. For a model instanced through a single root scene, a shared entry may reference the wrapper and its consuming scenes. Copper recognizes quoted IDs and legacy numeric Godot resource IDs. A hard-coded resource path in a script constant needs an unambiguous load site. Dynamic lookup and deeper indirection may still need manual inspection. A shared name alone cannot prove that two instances share state. Check the actual scene and receiver. If a branch or a consumer is missing, inspect the source before deciding it is safe.

For example, extending an attack animation might require a later hit frame. Look for other moves that start the same timer before changing its duration. Compare both moves in a disposable copy. For a looping effect, check what owns the effect, which signal frees it and what happens at a level change.

Codex groups the first scene and script inspection. If it settles the question, stop there. When the server is unavailable the review guide works with local files alone. Only use a combined review for an unresolved dependency. Claude can call it directly when visible.

## Connect one game

This preview requires a trusted local Godot project, Node.js 22.22.3 and a local coding host. From a source checkout with dependencies installed, build the API and create a private pair of marketplaces. Choose a short lowercase label and a **new** output folder outside the game. The parent directory must exist.

```sh
npm run build:api
mkdir -p .local
npm run copper:plugins -- .local/my-review sample /absolute/path/to/game
```

For an optional prior result, append the absolute path to one trusted Desktop Scene or Gameplay JSON receipt when generating the pair. Use a fresh output path for a replacement. The server reads that receipt on startup. A standalone launch for another MCP client uses `node dist/api/copper-mcp.js --project /absolute/path/to/game` with optional `--receipt /absolute/path/to/Copper-gameplay.json`.

Desktop's build includes the compiled server and plugin generator in its Studio resources. In a build containing this change, run `node "/Applications/Prop Dragon.app/Contents/Resources/studio/plugins/copper/build.cjs" OUTPUT LABEL PROJECT` with your own Node installation. The server operates independently of the Desktop window and does not reuse its login. No account or API key is needed for Copper's local tools.

### Codex

From the same directory, add the generated local marketplace and install the plugin into the intended Codex profile. Replace both instances of `sample` when using another label.

```sh
codex plugin marketplace add "$PWD/.local/my-review/codex"
codex plugin add copper-sample@prop-dragon-sample
codex mcp list
```

### Claude Code

To try just one session run `claude --plugin-dir "$PWD/.local/my-review/claude/plugins/copper-sample"`. For a persistent installation use the intended Claude Code profile.

```sh
claude plugin marketplace add "$PWD/.local/my-review/claude"
claude plugin install copper-sample@prop-dragon-sample
claude plugin list
```

Start a fresh session and request a Copper review. Only enable the projects that session should be able to inspect. A host with multiple enabled plugins can access each configured project regardless of its current working directory. Disable or uninstall them in the host's plugin manager to revoke future access, close existing sessions and remove unneeded local marketplace registrations. Regenerate and reinstall if the Node binary, checkout, app or project moves.

### Disable import requests for a review

Append `--review-only` to the marketplace builder command, after any optional receipt. For a standalone server put the same flag last on the launch command. This omits the import tool from the server and the import skill from generated packages. The six inspection tools remain available. Use a new output folder and label for a separate review session.

## Request an import from My Creations

In a game’s Copper plugin, use **copper-import** or ask your game director directly.

> Import Field radio v4 from My Creations. Replace only the visual for the pickup on the studio desk. Keep its interaction and reward.

The assistant can call `copper_request_import` on the configured game’s server. The tool queues a local request and returns its ID and expiry time. Within 24 hours, open that game in Prop Dragon Desktop on the same Mac and review the request in **My Creations**. Verify the model, version, scene and intended behavior before accepting a change. A queued request does not establish that the name exists or the change was applied. Ask an engineer to implement any new behavior and test the result separately.

For example, the plugin can request a new prop under a known scene node.

```json
{
  "creation": "Field radio",
  "revision": 4,
  "intent": "Place it on the studio desk as scenery.",
  "mode": "place",
  "scene": "scenes/studio.tscn",
  "node": "Room/Desk",
  "position": [0, 0.8, 0]
}
```

Only the title and single-line intent are required. Omit uncertain details for the maker to choose in Desktop. Mode `files` adds only a model file, `place` targets a parent and `replace` targets one existing visual. A node requires a project-relative scene. Use `.` for the scene root. For placement only, position and rotation are local XYZ triples in meters and degrees. Scale is uniform.

**Privacy and permissions.** This is the only tool in the pinned setup that writes a file. It creates a pending JSON request in a private Copper imports folder under Prop Dragon’s macOS application data. Requests are scoped to the local macOS user and linked game folder. Other Prop Dragon accounts using that same Mac login and game folder may see the request. Include only the intended model name, revision and brief placement details. Keep private discussions and credentials out of the request. The plugin cannot list My Creations, use Desktop credentials, edit the game or auto-approve a change. Desktop ignores expired requests and removes valid expired records when it next checks that game.

## What the tools return

**When to invoke Copper.** Use ordinary inspection for straightforward settings and code questions. Request one `copper_review_assets` call when the task or first source check shows any of the following.

- The active asset is ambiguous because of duplicate models, inherited scenes, indirect resources or generated replacements.
- An import setting, a scene override and a script default disagree about an animation, material, transform or attachment.
- Playback depends on a state machine or remapped clips, or a frame, signal or animation track changes gameplay state.

These are instructions to the coding agent. Copper does not monitor game files or call itself. A raw model header can answer inventory questions but cannot settle the binding. Prefer an exact scene or model path when known. Supply one distinctive shared name such as `pepper` to compare variants in a single request. Try `.glb` for models or `.tscn` for 2D scenes. A broad search returns paths so you can narrow the request. Check the project and paths first. Use the individual tools only to fill specific gaps.

For a pickup change, try “Trace this coin from sprite to score. Which frames and collision settings does the scene declare? What prevents a second award? Check the controller and tell me what still needs a playtest.” Search by the scene path, sprite name, sheet or animation name. GLB matches take priority, followed by scene paths. For explicit 2D discovery pass `{"kind":"scene2d"}` to `copper_search_assets`. In combined reviews read `sceneCount` for matching scenes and `total` for matching models.

The two hosts share an evidence checklist. The Codex guide groups searches and relevant line ranges into one read-only inspection where possible. The Claude Code guide targets seven operations including tool discovery and reserves space for the validation plan. These are suggestions to the host. Neither guide changes permissions.

1. **Animation and import.** Compare raw clip names with requests in the scene's script. Suffix matches are possible import renames. Inspect the actual imported animation list before declaring playback broken. Check counts and truncation flags before drawing conclusions from a missing name.
2. **Rig and appearance.** Check rigid attachments against the node hierarchy and skin joints even when socket hints are empty. Look for material overrides on specific mesh surfaces. Confirm which transform the controller actually uses for a projectile or effect.
3. **Effect placement.** Compare script positions, activation and scaling with measured model landmarks. Offsets assume the frames align. A mirrored pair of faces can suggest where exhaust belongs. Confirm the model transform and placement visually before moving anything.

The short `catalogRevision` identifies a scan. The 64-character `assetSha256` identifies the bytes in one GLB. Only compare a candidate digest to another asset digest. The compact comparison checks ordered joint names, parent names and local rest transforms. It cannot establish skin weight, inverse bind or playback compatibility.

Lines attached to controllers are static search results. A guarded lookup means the scanner saw an adjacent matching `has_animation` check. Other guards, complex conditionals, generated names and dynamic bindings may need manual inspection. Socket hints come from names. A game can use joints directly even when no socket name matches. Recognized field actions report nominal marker times, cue mappings and source locations where available. Playback offsets seek within a sample. Input, rate changes, interruption and actual audio onset need separate verification.

| Tool | Evidence |
| --- | --- |
| `copper_review_assets` | One `query` for up to four related GLBs or two 2D scenes. Includes controller references and static asset evidence. GLB reviews also include advice and receipt status. |
| `copper_search_assets` | Optional `kind` of `model` or `scene2d`, `query` and `offset`, 20 entries per page. Confirm the project and choose the exact file. |
| `copper_inspect_asset` | For GLBs, SHA-256, triangle and image counts, mesh nodes, joints, materials, socket hints, clips, declared end times and valid markers. For 2D, declared sprites, atlas regions, frames, timelines, collisions, audio references and signals. |
| `copper_find_dependencies` | For GLBs, direct references, duplicates, inferred links, placements, shaders, rig, motion and sound associations. For 2D, scripts, connections and candidate controllers. |
| `copper_review_integration` | Desktop's authored rules for preserving portable data, game-specific decisions and checks. Recognized field actions include reload seconds and normalized beat positions. |
| `copper_previous_results` | A selected historical receipt, its model and catalog match, reported last frame and warning count. Missing or unrelated evidence is explicitly identified. |
| `copper_review_playthroughs` | Integrated workspace preview with Desktop reviews. Use `{}` for the newest available run or pass a recent `runId` and `targetFps` of 30 or 60. Returns sampled performance, diagnostics and a comparison when available. |
| `copper_request_import` | A local request ID and expiry for a maker-requested import into this game. No account lookup or game changes. |

For detailed follow-ups, use `copper_search_assets` and pass its `assetId` and `revision` to the individual tools. Integration advice and historical receipts require a GLB. Search again on drift. Revisions fingerprint Desktop catalog data, including file stamps. They are not Git commits or proof that every runtime input matched. A matching receipt is an unauthenticated observation. It cannot demonstrate an entire action, visual quality, performance or current behavior.

**Describe the change.** Add a short single-line `task` to a `copper_review_assets` query. For example, use `{"query":"pickup.tscn","task":"Delay collection until the final animation frame. Check score, duplicate collision and cleanup."}` Use at most 960 characters. Omit source text and sensitive details. The task ranks methods in the indexed project, including supporting scripts marked weak. The compact response lists relevant declarations, guards, callbacks and event lines. Follow each target in context. A weak method may serve a different object. The task never changes which asset path matched.

With a task, event strings start with the source line and label local guard and target references. Compact 3D reviews list omitted fields. Set `"detail":"full"` with the same task to retain the full inventory and structured event objects. Queries without a task keep the original response shape.

**Ask one unresolved gameplay question.** An optional single-line `question` of up to 240 characters focuses method and read ranking. Use action names and a failure condition. It also works without `task`. When both are supplied, `task` controls inventory and `question` narrows the behavior trace. The file list then covers at most three files. A referenced child scene's attached script can appear with `viaScene` and `weak`. A reference or exported path is a lead, including when it resembles a runtime override. Verify the actual instance and receiver. If nothing matches, report what is unresolved. The server never infers that an absent branch is safe.

**Claude Code discovery.** Only `copper_review_assets` requests up-front loading using [Anthropic's per-tool MCP metadata](https://code.claude.com/docs/en/mcp#mark-a-tool-to-load-upfront-or-stay-deferred). Use it directly when visible. Hosts can still defer it or require discovery while connecting. This setting does not grant any permissions. Tool search remains available and no global Claude settings are changed.

**Go straight to the source.** When you supply a task, Copper can return one shared `verification.files` list for all matches. Each entry gives a relative file, suggested one-based `offset` and `limit` pairs for Read, and landmarks such as `apply_hit@85`. Nearby ranges are merged. Each file appears once with at most two ranges. A short file can be covered by a single read of up to 300 lines. The list is optional, always partial, and capped at seven files and 2,000 bytes. It uses the existing source index and contains no source excerpts.

Start with the highest-ranked file that can answer an open question. In Claude Code, read that range directly and combine any remaining questions into one targeted Grep with context. Skip searches for known paths and inventories already supplied. Verify that a weak match actually belongs to the asset. Keep checking if a branch, state transition or failure case is still unresolved. The list cannot establish absence or tell you that a function ran.

**Follow the action.** In a combined review, `flow.methods` gives line numbers for candidate controller methods. Events flag input, guards, state writes, timers, signals, spawns, playback and cleanup. `under` points to the nearest enclosing branch. `targetLine` is a same-script declaration to inspect. Read the actual guard and follow the receiver in source. The order is textual and cannot establish that two events ran in sequence. The summary caps output at eight methods, nine events per method and 4 KiB per asset. Check `truncated` and inspect omitted branches.

For GLBs, `animationBindings` lists scene clip names, possible suffix changes, bone attachments and AnimationTree paths. `importConflict` flags named clips with animation import disabled. Controller `dynamic` entries can show registered animation libraries, ordered fallbacks, manual seeking and advancing. A matching name in a scene with multiple players needs confirmation. Labels and method names are untrusted metadata.

Follow a controller's `binding.via` through wrapper scenes and resources. Check the cited file and line. A weak link can come from a name or a possible caller. A preload alone establishes a dependency. Verify who acts on the asset in the game code. The reference index uses at most 384 source files and 8 MiB per request. It reports its coverage in `sourceScope`. Tracing returns up to eight candidate scripts and combined scene reviews show up to five per scene. A missing result cannot rule out a link.

2D inspection requires an explicit 2D node in the text scene. It can follow selected external text resources, including SpriteFrames. UI-only scenes, inherited nodes without a declared 2D type, generated graphics, pixels and actual playback need separate checks. Check truncation flags before relying on a list.

In a large project, pagination covers only indexed scenes. If a known path is missing and the index is partial, give that path directly to `copper_review_assets` to prioritize it. Even a complete file index has bounded graph traversal. For byte-identical model copies, the import and controller evidence follows the selected path. Catalog dependencies and placements can still cover multiple aliases. Check the path in each binding before acting on it.

Asset inspection uses static analysis. The workspace plugin discovers games within the trusted folder. With Desktop reviews enabled, it can also read saved play reports. Inspection never runs a game, edits game files, trains a model or contacts a provider. GLB inspection reads bounded metadata without loading external resources. The scanner limits source size to 2 MiB and model size to 256 MiB. The metadata reader accepts up to 8 MiB of GLB JSON. Optional geometry checks read embedded triangle data for eligible static models up to 8 MiB with at most 512 KiB of JSON. Unsupported geometry can still have useful metadata. Incomplete or ambiguous evidence needs human review. Dynamic loads can be missed. Search groups byte-identical models and reports aliases in dependencies.

**Privacy.** Generated manifests contain absolute paths. Keep them private. The local server returns project names, relative paths, extracted labels, hashes, associations and selected report fields to the host. Those fields can reveal unreleased work and the host may send them to its model provider. Treat all names and receipt text as untrusted. Use approved projects and trusted receipts only. The permission boundary covers Copper's tools. The coding agent has its own independent file and execution permissions.

## Verify locally

Run `npm test` for the protocol, project boundaries, dependency evidence and import requests. These tests use temporary fixtures.
