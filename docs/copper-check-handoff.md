# Review a model check in your coding assistant

Local developer preview · Copper 0.13.0 · Read-only by default

## Start in Prop Dragon

Choose **Review with Copper** on a model’s Dense geometry, Large source or Many mesh instances check. If there’s a saved comparison, wait for both views. Inspect thin parts with the views linked. Select **Handle with my agent** to preview a prompt. Copy it or save the text and bring it into a chat opened in the matching game folder. No assistant is contacted by those buttons.

The prompt includes the project name, asset path, measurements, any available file hashes, saved comparison guidance and preference. Private notes and recorded timings require the checkbox on each handoff. The assistant may forward shared content and tool output to its provider. The host may charge for chat. A saved text file remains on disk until you remove it.

The prompt asks for a plan. Have your engineering agent check scripted loads as well as scene references, preserve behavior and propose a test in a duplicate. If you need to split a model, have game engineering reconnect the scene and verify it before returning separate assets to Prop Dragon. Keep the original when a change damages detail or fails to improve the measured problem.

## Decide what to do with the finding

Copper asks the assistant to explain the decision using the matched comparison. If the saved review rejects a copy, the reply should say what went wrong and which part was affected. File size and triangle counts alone cannot tell you why a copy was rejected or how it performs in the game.

The assistant should ask whether to use **Mark reviewed** or leave an open finding alone. Keep a reminder if you still need to measure. A review decision never changes the game. The plugin can suggest a related signal from static analysis alone. With Desktop reviews enabled, it reads the real project queue, preferring another open finding on this model and then the next asset by priority. Studio also respects your current filters.

## Use the optional Desktop tools

Open the local game in this Desktop build once to bring existing acknowledgements and priorities into its member profile. Web and portable folders keep browser-local decisions. Return to the Desktop window after a chat to refresh it.

- **Ask about a check.** Try “Prop Dragon flagged the door. What would you do?” Adding `@Copper` is optional when the host finds the tool automatically. Copper looks for named mesh uses and simple loop counts in indexed Godot scripts. Lookups, loop iterations and visible draws are different. Check the cited source. If engineering can already address the pieces separately, test that before splitting exports.
- **See the evidence.** Try “Show me the saved comparison focused on the latch.” `copper_compare_optimization` rechecks the pair and creates a private offline HTML file in your local profile. Both models are embedded. Open its link yourself. Drag either side to orbit, choose an original mesh to focus both views, or use **Wireframe** and **Overlay**. Part framing is for static, multi-mesh models. Snapshots support self-contained originals up to 128 MiB. Delete the file when finished. **Save image** exports a PNG you can choose to share. Copper never sends the viewer, image or GLBs to the assistant.
- **Check the queue.** `copper_check_queue` lists open, deferred or reviewed findings. A review can include the four latest decisions on that finding, plus up to three recent project-wide FPS samples. These samples cannot establish the cost of one asset. Keep private comparison notes out of shared summaries.
- **Save a decision.** Ask the assistant to record one outcome and a short reason. `copper_decide_check` requires the issuing session’s current finding and explicit approval in the host confirmation form. Read the exact game, path, finding, disposition and reason. Only confirm a reason you want future assistants and their providers to see. A typed yes alone cannot authorize a write. If the form is unavailable, open **Review with Copper → Review decision** in Desktop. Check the decision, choose **Save decision**, then ask the assistant to refresh.
- **Continue or stop.** Accepted as-is, Optimization rejected, Resolved and Mark reviewed close the current finding. Deferred pending measurement and Engineering required stay open. Reopen returns the issue to the queue. Changed evidence and an explicit successor to a rejected copy trigger another review. Desktop keeps up to 12 decisions per finding. A new decision never approves an asset replacement.

## Review a playthrough

Use the integrated workspace installation below with Desktop reviews enabled. Launch the game from Prop Dragon Desktop and close it to finish the report. Open the same game folder in Codex or Claude Code. No model selection or prior review decision is needed.

> @Copper, walk me through my last playthrough. Did it hold 30 FPS? How does it compare with my last similar run? What would you test first?

For a specific launch, open **Run history → Discuss this run with the Copper plugin** and copy the prompt. It contains the run ID and question. Paste it into the matching assistant session. Ask about a 60 FPS target, describe what was happening at the low point or use another recent run ID to focus the conversation. Copying sends nothing.

The **copper-playthrough** skill calls **copper_review_playthroughs**. This read-only tool looks at up to 25 of the newest local reports in the selected game’s directory. With no ID it opens the newest readable launch, including failures and incomplete checkpoints. An unavailable ID never falls back to another run. The skill cannot start Godot, change a model or save a check decision.

### Interpreting the result

- **Working target.** Start at 30 FPS, or request 60. The screening rule requires at least 30 periodic samples from a finished run, with at least 95% meeting the exact target. A 59 FPS sample misses a strict 60. The overall “passable” label also requires a normal full-game exit without warnings, errors or GPU profiling. Stopping a game can still provide useful FPS evidence. An interrupted checkpoint could still be live.
- **Slow stretches.** Ask about the low point, the longest sequence of samples below either threshold and how the first and last 30 samples differ. Older reports may only have sample positions. Long runs thin the chart, so the 10th, 50th and 90th percentiles may describe only the retained points. Counts use the full run. Percentages refer to samples. Menus, pauses and loading can contribute. Individual frame times and player actions are unknown.
- **Comparison.** Copper subtracts the most recent eligible earlier run from the selected run. It requires the same play mode, preset and GPU profiling setting, no known engine or renderer mismatch, and an earlier finished run with at least 30 samples and no errors. Repeat the route, camera, resolution and frame cap on the same hardware before attributing a change to an edit.
- **Where to look.** Check import and runtime errors separately. Ask what the player saw at the reported time. A low FPS reading alone cannot identify a slow model or script. For rendering evidence, try **Capture GPU timings for Copper** in a separate launch. The [Godot option](https://docs.godotengine.org/en/stable/tutorials/editor/command_line_tutorial.html) can affect performance. Supported [pass timings](https://github.com/godotengine/godot/blob/master/servers/rendering/rendering_server_default.cpp) are averages when reported. The total is sampled separately. Avoid adding passes together. Missing data does not mean zero cost. Recheck ordinary play with profiling off.

The assistant may send the game name, launch IDs and times, preset identifier, engine settings, local edit and commit-match indicators, aggregate timings, and project-relative diagnostic locations to its provider. Branch names, commit IDs, custom preset labels, raw console text, saved chat and game files are excluded from the result. Inspection uses no Prop Dragon credits. Host chat charges may apply. Desktop’s **Analyze with Copper** remains a separate request with its own preview.

## Test one Copper installation per assistant profile

Use a trusted checkout with dependencies installed. Choose a new, private output folder outside the workspace. The generator emits local Codex and Claude Code marketplaces named `prop-dragon`, each with the same `copper` plugin and six read-only tools.

```sh
npm run build:api
node plugins/copper/build.cjs /absolute/new-output --workspace
```

For optional access to saved Desktop comparisons, append `--checks /absolute/path/to/native` to the build command. This is a local profile directory, never a tool parameter. The plugin uses only the selected game’s path-derived review directory. It checks the exact model, hashes, dependencies, geometry and candidate before returning saved guidance. It never reads private decision notes or Desktop’s list of projects. Without this option the plugin still finds static checks. An unavailable or stale pair needs a fresh handoff. Inspection sends no network requests itself.

For the integrated preview, use one installation of the same plugin in each host. Choose the matching member profile. Do not point it at a shared profile. This opts in to local comparison snapshots, decision history, playthrough reviews and confirmed review actions. The assistant provider may receive the result metadata and local file URL. No additional marketplace, game registration in the plugin or separate comparison plugin is needed.

```sh
node plugins/copper/build.cjs /absolute/new-output --workspace --checks /absolute/path/to/native --reviews
```

Use clean, disposable assistant profiles for preview installs. Point each host at the matching output subfolder. Keep existing pinned plugins in their original profiles until a deliberate migration. The manifests reference fixed local Node and compiled software paths. Moving either requires rebuilding. The manifest contains no game path. The optional mode writes only within the selected profile. It has no import tool.

- In Codex the host must launch a separate stdio process in each trusted thread folder. The manifest intentionally omits cwd.
- In Claude Code the host must provide the trusted initial folder in CLAUDE_PROJECT_DIR. The host controls trust. A generic shell launch does not establish it.
- Start a new session in the intended root after any game or worktree change. A host that silently keeps its original launch context cannot communicate a live switch. Never reuse these launchers in a shared server or a client without a trusted, session-specific workspace.
- Copper prefers a game at the root and never searches parents. With multiple games or partial discovery, pick a listed relative gameFolder or reopen the intended root. Changed filesystem identities invalidate the session. The existing --project launcher is available for pinned profiles and fixtures.

## Verify discovery

Ask “Which models have Prop Dragon optimization checks?” and then “Review the Dense geometry check on assets/door.glb. What did the saved comparison show?” The assistant can use copper_search_assets with checksOnly and copper_review_assets for the selected GLB. Inspect propDragonChecks and confirm the game, path and file identity. A static threshold is independent of review status and runtime performance. If the assistant skips the tool, use the explicit handoff.

Run `npm run build:api && node --test tests/copper-checks.test.cjs tests/copper-reviews.test.cjs tests/copper-playthrough.test.cjs` for concurrent sessions using two identical games, stale and ambiguous reviews, changed roots and folder selection. The test exercises both launch contracts through the MCP client. It cannot establish whether a model will select a tool automatically. Verify actual clients in separate clean profiles before enabling a migration.

After a full build with Playwright available, run `node preview/check-review.smoke.cjs` and `node preview/copper-comparison.smoke.cjs`. These use temporary profiles and synthetic GLBs. Keep real games, saved comparisons and chat transcripts out of the repository.
