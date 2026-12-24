# Test Prop Dragon Desktop

## Automated checks

Run from the repository root with Node 22.22.3 and Python 3.11 or later. The Linux CI job exercises the web client, API and desktop helpers. These checks use fixtures and require no account.

```sh
npm ci
npm test
npm run build:web
npm --prefix desktop test
node --test infra/members/members.test.cjs
python3 -B -m unittest discover -s infra/identity
python3 -I -B desktop/tests/render_test.py
PYTHONPATH="$PWD/scripts" python3 -B tests/lod_host_test.py
python3 -I -B tests/rotation_test.py
(cd tools/snapshots && python3 -B -m unittest discover)
git diff --check
```

## Native integration

On an Apple silicon Mac with a desktop session, Blender 5.2 and Godot 4.7 in Applications, package the app first. The integration test exercises the resulting bundle.

```sh
npm --prefix desktop ci
npm --prefix desktop run package
python3 -I -B scripts/check-blender-edits.py
python3 -I -B scripts/check-projects.py
```

The Blender check edits the Workshop rig, reopens the saved source and verifies the exported model. The ten-project test uses an isolated profile, database socket, loopback port 19147 and a random session key. It checks project separation, indexing, the pinned game, media integrity, request guards, metering, approval, installation and guarded undo. It never uses your configured accounts or real projects. Set `GAM_TEST_PORT` to another unused loopback port if needed.

Open the [built app](desktop.md). Verify sign-in appears first and that cancelling leaves Studio locked. Sign in with an authorized test account. Check Workshop and register a disposable project. Stop the service, sign in again and verify the project returns. Run both benchmarks in **App settings → Performance**. Confirm that the frame-time report identifies an Apple GPU and the Blender report has three validated CPU samples. Check for a Metal result or an explicit omission. Export the measurements outside the project.

With Playwright available to Node and the installed app closed, run `node desktop/tests/window.smoke.cjs`. A temporary profile must stay locked through reload with no native database or listener on port 19150. Set `PD_LIVE_LOGIN=1` to authenticate in the browser, quit completely, reopen automatically from encrypted storage, check Account and the admin directory when authorized, toggle saved sign-in off and on, register a generated fixture and sign out. The test checks that sign-out deletes the saved grant. This writes the signed-in account’s real member record. Adding `PD_LIVE_RELOGIN=1` exercises Stop and a second sign-in.

Keep provider-enabled [full review measurements](native-optimization.md) separate. They can incur charges. Inspect visual quality and frame time in the intended game on its target hardware before adopting an LOD change.
