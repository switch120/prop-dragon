# Test Prop Dragon Desktop

For browser coverage on Windows, see [the manual Edge and Chrome tests](windows-web.md). Record the operating system separately from the browser engine and native Desktop edition.

Before a major release, run the [computer-use rehearsal](beta-computer-use.md) for the mixed invite cohort. It includes [83 blind missions](beta-computer-use.md#coverage-map), cross-browser tests, an isolated native profile, optional [plan and Stripe sandbox checks](beta-plans.md) and the release decision.

## Cloud uploads in Brave

After building the pilot, run `PW_CHROMIUM="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser" node preview/picker.smoke.cjs` with Playwright available. This uses a temporary browser profile and a simulated cloud API. It checks picker cancellation, multiple selection, disk files dropped on both targets, byte integrity and rejected drops. The browser automation supplies the files. Native macOS dialogs and extension permissions require separate verification.

## Model sandbox on Apple silicon

After building the service and web client, run `node desktop/tests/sandbox.smoke.cjs` with Playwright and the [offline Docker runner](../tools/model-sandbox/README.md). It opens the built editor against a separate temporary profile, exercises Scene and Gameplay, saves run receipts and checks the source stays unimported. The test uses Chromium and the Desktop service. Verify the installed app separately.

## Automated checks

Run from the repository root with Node 22.22.3 and Python 3.11 or later. The Linux CI job exercises the web client, API and desktop helpers. These checks use fixtures and require no account.

```sh
npm ci
npm test
npm run build:web
npm --prefix desktop test
node --test infra/members/*.test.cjs infra/community/*.test.cjs
python3 -B -m unittest discover -s infra/identity
python3 -I -B desktop/tests/render_test.py
PYTHONPATH="$PWD/scripts" python3 -B tests/lod_host_test.py
python3 -I -B tests/rotation_test.py
(cd tools/snapshots && python3 -B -m unittest discover)
git diff --check
```

## Sterling’s First Flight

Run `node --test tests/first-flight.test.cjs` for the complete island route, checkpoint recovery and shield counter. Run `node --test tests/sterling.test.cjs` to verify the reusable ZIP inventory and Sterling rig. Check that the GLB downloaded separately matches the one in the ZIP. The Community walkthrough downloads Sterling, opens the showcase, checks keyboard and pointer fire, pauses, restarts and checks that the selection and focus survive closing. Confirm **All 22** still lists the reusable projects. Play as both dragons. Check the flight controls on a narrow touch screen and verify that the game pauses on window blur.

## Copper companion

The Models walkthrough exercises the Desktop toolbar, scope selection, check suggestions, paste, cost review, unsent drafts, motion and disabling the companion. The Web smoke test rejects Desktop companion access. The native window test runs with Electron 45.8.2 on a disposable virtual display using `xvfb-run -a electron desktop/tests/perch.smoke.cjs`. It intercepts the Studio origin locally and briefly registers a keyboard shortcut. Keep it off your active desktop.

On a packaged Mac, float Copper, drag the name strip, switch to another app and press **⌥⌘K**. Check that only this deliberate action or a click returns focus to Studio. Paste a cropped error screenshot, check the extracted text and cancel before sending. Dock, disable and sign out separately to verify the window closes and the shortcut is released.

## Hybrid editor

After `npm run build:preview`, run `node preview/hybrid.smoke.cjs` with Playwright available. Set `PW_CHROMIUM` for an alternate executable. The test uses a temporary profile and a synthetic local Godot root. It blocks outside requests and checks playback, sound links, joint focus, both downloads, matched and unmatched reports, candidate isolation and narrow layouts. The unit tests in `tests/hybrid.test.cjs` cover stale links, ambiguous recordings, malformed events, route validation and changed GLBs. Game timing and visual fidelity require separate runtime evidence.

## Native integration

On an Apple silicon Mac with a desktop session, Blender 5.2 and Godot 4.7 in Applications, package the app first. The integration test exercises the resulting bundle.

```sh
npm --prefix desktop ci
npm --prefix desktop run package
node desktop/tests/scene.smoke.cjs
python3 -I -B scripts/check-blender-edits.py
python3 -I -B scripts/check-projects.py
```

The Blender check edits the Workshop rig, reopens the saved source and verifies the exported model. The ten-project test uses an isolated profile, database socket, loopback port 19147 and a random session key. It checks project separation, indexing, the pinned game, media integrity, request guards, metering, approval, installation and guarded undo. It never uses your configured accounts or real projects. Set `GAM_TEST_PORT` to another unused loopback port if needed.

Open the [built app](desktop.md). Verify sign-in appears first and that cancelling leaves Studio locked. Sign in with an authorized test account. Check Workshop and register a disposable project. Stop the service, sign in again and verify the project returns. Run both benchmarks in **App settings → Performance**. Confirm that the frame-time report identifies an Apple GPU and the Blender report has three validated CPU samples. Check for a Metal result or an explicit omission. Export the measurements outside the project.

With Playwright available to Node and the installed app closed, run `node desktop/tests/window.smoke.cjs`. A temporary profile must stay locked through reload with no native database or listener on port 19150. Set `PD_LIVE_LOGIN=1` to authenticate in the browser, quit completely, reopen automatically from encrypted storage, check Account and the admin directory when authorized, toggle saved sign-in off and on, register a generated fixture and sign out. The test checks that sign-out deletes the saved grant. This writes the signed-in account’s real member record. Adding `PD_LIVE_RELOGIN=1` exercises Stop and a second sign-in.

Keep provider-enabled [full review measurements](native-optimization.md) separate. They can incur charges. Inspect visual quality and frame time in the intended game on its target hardware before adopting an LOD change.

## Models and Studio navigation

With Playwright and Chromium available, run `node desktop/tests/models.smoke.cjs` after `npm run build:web` and desktop packaging. Set `WEB` to the packaged `Contents/Resources/studio/dist/web/browser` directory to test that copy. Set `PW_CHROMIUM` for a custom Chromium executable. The test serves only fixture reads, uses two isolated window sizes and prints a temporary screenshot directory. It sends individual keyboard events to Copper, checks separate drafts, switches layouts, opens recording controls and saves a local rig and credit draft. It also inspects the local ZIP contents, credit line and model digest. It checks collapsed findings, open Critical and High counts, selection scrolling and free fly. A simulated desktop account exercises the privacy switch, stale revisions, the Usage tooltip, both balances, reload and service failure. It never logs in or starts hardware capture. See [Community verification](../infra/community/README.md) for the separate live deployment checks.

## Personal compute and installation access

Run `node --test infra/members/*.test.cjs infra/community/*.test.cjs desktop/tests/*.test.cjs` with local sockets available. The fixtures exercise both Lambda templates, authorization, signed request replay, privacy boundaries, mixed funding, simulated purchases and month rollover. Enrolled-account checks should read existing history before submitting any paid operation.

With Playwright resolvable and both apps closed, build Local and run `node desktop/tests/local.smoke.cjs` with a temporary profile. The test checks the archive, IPC, Workshop, two Godot mounts grouped under a project, selection on reload, a provider folder, the Rigging texture switch and saving the chat selection. Run `npm run build:preview` after packaging. Set SAMPLES to the packaged Contents/Resources/studio/samples path and run `node preview/smoke.cjs` to check the shared app from a file and a simulated HTTPS origin. It uses two provider fixtures, project switching, reconnect, rig controls, PNG export, mocked browser AI, Studio and Checks. Unexpected network requests fail the test.

## Cloud metrics and approved art

Build the browser preview with a disposable web pilot configuration as described in the [pilot guide](../infra/pilot/README.md). The following Playwright checks intercept the identity, account and provider endpoints. Use the workshop GLB for the Meshy transfer fixture.

```sh
node preview/pilot.smoke.cjs
node preview/starter.smoke.cjs
MESHY_FIXTURE="$SAMPLES/rig.glb" node preview/starter.smoke.cjs
node preview/workspace.smoke.cjs
node preview/release-targets.smoke.cjs
node preview/session.smoke.cjs
node preview/assets.smoke.cjs
node preview/picker.smoke.cjs
node preview/foundations.smoke.cjs
```

The pilot fixture checks on-demand owner access and clears data on a denied refresh. The starter fixture checks ordinary member navigation and the unbilled path to the optional Meshy panel. The [DynamoDB integration suite](../infra/starter/README.md#verify-and-release) separately tests authorization in the actual bundled handler. Use an existing temporary directory for SHOTS to capture workspace screenshots. Leave it unset to keep the checkout clean.

## Community game foundations

Open Community with a disposable member profile on both Web and Desktop. Games should be first. The original Studio captures in `ui/games` show the same version 2 recipes used for play and export.

| Game | Look for | Try |
| --- | --- | --- |
| Cinder Mile | Three lanes, blue fuel and burning barricades | Start with D. Brake, check fuel falls and avoid impacts. Reset after losing and reach the refuge on the second run. |
| Prismwake | A beam, mirrors and the pink gem | Click mirrors, undo, then win with arrows and Space. A reflected loop must never show full progress. |
| Bramble Burrow | Pots, seeds, mushrooms and a badger | Push a seed against a blocker and undo. Check every pot has a seed before winning. |
| Cloud Corsairs | Cyan routes and double points | Win by claiming the two southwest compass ports first. Reset, lose, then retry at four points on layout 1. |
| Batter Brigade | Three lanes and a jam cannon | Check that a miss cannot charge a volley. Land three shots and press E. Stay in one lane to lose. |
| Kindlefall | Fire, logs, trees and a warmth bar | Bring two loads home. Verify shelter under pines and pause by focusing another control. |
| Midnight Trench | Diving bell, moving jellies and pearls | Take a sting, recharge, then try a slow dive. Check that only deposited pearls count. |
| Sunspoke Rally | Forward arrow and first scarab at 17 m | Collect it and check the clock gains 8 s |
| Lilylight | Try E at spawn, then move and tap Space | Call a tadpole, check the marker disappears and walk it to the lotus |
| Umbra Station | Approach at 9 m, miss costs 3 s | At 8 m turn off target and check aim guidance. Fire when the crosshair turns green |
| Lantern Trail | Rover, Tower, Relic in Violet dusk | Drive with WASD and collect a relic |
| Star Chase | Fox, Stone, Star at Frost peak | Jump with Space and collect a star |
| Copper Outpost | Scout, Tower, Dock in Copper canyon | Walk to a marked dock and press E |
| Beacon Bay | Tugboat, Lighthouse, Buoy | Build the lit route in order |
| Cloudwake Run | Biplane, Windmill, Hoop | Hold Space to boost through the active gate |
| Clockwork Canopy | Finch, Spring, Gear | Steer with no jump input |
| Midnight Strays | Wisp, Shrine, Kitten | Call one stray with E and lead it back |
| Maple Post | Courier, Posthouse, Neighbor | Deliver twice and return to refill |
| Petal Patrol | Ranger, Blossom, Beetle | Lead a moving target and fire within 14 m |
| Reactor Rush | Bot, Reactor, Core | Confirm a shot from spawn misses, then move within 8 m |

Check All 22, three each in Adventure, RPG, Shooter and Survival, and two each in 2.5D, Platformer, Simulation, Puzzle and Strategy. After the offline preview build, run `node preview/game-controls.smoke.cjs` on Chromium and repeat with `PD_BROWSER=webkit` for phone-width controls. Run the Foundation test suite with FOUNDATION_GODOT set to verify every scenario from spawn to its completion message using controller input.

1. Play in the game detail. Check mute, R to restart, Escape to stop, switching games, and returning from the model catalog. Resize to a narrow window.
2. Download a Godot ZIP, all its models or sprites including the separate scenery prop where available and all four sounds. Follow the [stage playtest](foundations.md#stage-two-playtest). Compare the files with the ZIP and verify the credits and asset hashes. Import project.godot in Godot 4 and play to completion.
3. Fork Star Chase. Try “Forest, faster and 6 objectives” locally. Check the preview, undo, rename and save a private copy. Reopen it and check the original is unchanged. Confirm closing an untouched fork is immediate and discarding edits requires confirmation.
4. Repeat with a full cloud allowance. Download an edited ZIP without freeing a slot. Desktop should still offer local save. Do not use real member projects. Exercise the two-credit Copper action only with a metered fixture or an approved test account.
5. Run `node preview/foundations.smoke.cjs` after the offline build. It includes `preview/community-games.cjs` for in-place play, local fork edits, ZIP recipes and individual byte comparisons. The native beta journey uses this same script in Electron and intercepts file saves in its temporary directory. Set SHOTS to a private temporary directory for screenshots and ZIPs.

Run `npm --prefix desktop test` for the launcher and background import checks. After `npm run build:web`, run `node desktop/tests/game-import.smoke.cjs` with Playwright and Chromium available. It uses a simulated Desktop bridge and local fixtures to check live progress, collapse, account locks, pause, joining a background import, launch, stop and failure. Set `PW_CHROMIUM` for a custom executable. It does not launch Godot.
