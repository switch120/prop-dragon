# Testing the self-hosted stack

Use a clean checkout and an empty local configuration for a release check. The
built-in Workshop creates its own media. No game folders, API keys, hosted
accounts or installed Blender and Godot applications are needed.

Run from the repository root with Python 3, Docker and the Docker Compose v2
plugin. The initial build downloads public packages and tool archives. The
three sample generators and the separate Copper renderer then run without network access.

```sh
./gam test
./gam up
./gam verify
python3 scripts/check-workers.py
python3 scripts/check-blender-edits.py
python3 scripts/check-projects.py
./gam stop
```

If port 9147 is occupied, run `export GAM_PORT=19147` before starting and
use that shell for all commands. The media check connects to the local web
port and waits up to four minutes for the three reports and catalog entries.

## What these commands test

- `./gam test` builds the application, runs the Node tests and checks the
  snapshot and key rotation tools against synthetic inputs. The tests use fake credentials and mock validation and restarts. See [Snapshot tests](snapshots.md).
- `./gam up` builds and starts the Compose stack. The sample generators are one-shot jobs. A successful job exits with code zero. The isolated Copper renderer remains running.
- `./gam verify` exercises the running app from inside its container. It checks tag availability, all five conversation histories, monthly metrics and project filters and expects malformed, unsigned and cross-origin Copper requests to fail before any OpenAI call.
- `python3 scripts/check-blender-edits.py` runs Blender in a disposable offline container. It adds geometry, reshapes a material region, tests a rigid binding and a socket, reopens the editable file, reimports the GLB, checks motion and exercises invalid requests.
- `python3 scripts/check-projects.py` checks out the Git index into an empty
  temporary directory, starts a separate Compose project on port 19147
  (override with `GAM_TEST_PORT`), and registers ten artificial games with
  different sounds at the same path. It adds new scenes outside the app,
  checks two active games and one pinned game, then opens a dormant game and
  verifies that it catches up. It also tests concurrent spending limits, usage
  reconciliation and scoped metrics against its disposable PostgreSQL database.
  Its temporary containers and volumes are
  removed on exit. Allow Docker access to the host's temporary directory.
- `python3 scripts/check-workers.py` uses only the host Python standard library.
  It downloads each Workshop asset through the local HTTP API and compares
  the content with the worker reports.
- `./gam stop` takes the stack down. Named volumes and local configuration
  persist. A fresh machine provides stronger evidence of a clean install.

| Workshop asset | Evidence required |
| --- | --- |
| Beacon | GLB with a skin, rigid joint bindings, the Wave action, three named joints including Socket.Tool and an embedded texture. Blender must verify its round trip with less than 0.001 scene units of socket drift. |
| Editable source | The original sample opens again in Blender with its packed texture, rig, action and socket. The downloaded source must match the worker digest. |
| Robot preview | Four distinct 400 × 400 PNGs from the reimported model, viewed from perspective, front, side and back. |
| Field radio | Decodable 1280 × 720 PNG from at least three frames of Godot's compatibility renderer. The log includes the graphics adapter. |
| Starter library | The worker checks 30 generated waveforms, lengths, levels, loop seams and repeatability. The API check rehashes all 30 files. The default integration path makes no Openverse or Freesound calls. |
| Power on | Three seconds of mono 48 kHz, 16-bit PCM with the expected file checksum. The check measures peak and RMS to catch silence or clipping. The worker verifies lossless FLAC conversion. |

The PNG checks inspect visible pixels and measure brightness variation.
A blank or nearly transparent capture fails even if it has the right dimensions.
Small differences between rendering devices are expected. Before a release,
open the Workshop, inspect the robot and radio and listen to the cue. Record
visual and listening results separately from automation.

## Browser checks

1. Under Assets, click halfway through the Power on waveform with Beacon selected. Verify the footer starts near 1.5 seconds and the model stays visible.
2. In Sound Studio select Quest complete for B. Click 75% and 20% along Woodland creek. Confirm playback jumps within the six-second cue, neither comparison slot changes and Escape stops the audition.
3. Under Modeling, capture Beacon, tint Porcelain and capture a second still. Compare them. Run model checks and look for any geometry, texture, skin or animation issues. Switch to the Blender renders, then return to 3D.
4. Under Rigging, select Socket.Tool and measure travel across Wave. Check the joint marker follows the arm with the mesh hidden. Restore the mesh and clear the stills.
5. Under Animation, set half speed and scrub. Use Three poses to compare a quarter, half and three quarters of the same clip. Close the comparison and verify the same pose or resumed playback. Check that changing projects clears the temporary changes.

6. In Sound Studio, choose Add sound, synthesize a take, make two variations and send all three to the comparison library. Verify the originals stay intact. Use a synthetic clip for import and slicing.
7. From Animation, open Perform. Import a synthetic video. Mark a pivot and tip, scrub to a second time, and mark a new angle. Check the rig moves on playback and animated GLB export is available. Test real camera and microphone access separately with consent.
8. In Copper, confirm the empty and unconfigured state on a fresh install. A live Workshop review requires a configured key and spends API budget. On an authorized test, ask for an amber badge bound to a new child of Base. Check both views, the Blender verification details, review log and absence of game writes. Never approve a user's real candidates in a test.
9. In Metrics, switch between All projects and Workshop. Expand the task to compare planning, Blender and review steps. Verify the JSON export matches the current page. Try moving local work to cloud workers in Plan simulator and confirm the shared allowance stays unchanged.

## Record both launch platforms

The [verification workflow](../.github/workflows/verify.yml) runs the sequence
on an x86-64 Ubuntu runner on pushes and pull requests. It has read-only
repository access and publishes no images. A workflow definition or a local
lint result alone cannot establish a passing Linux run.

Repeat the sequence on an Apple Silicon Mac with Docker Desktop. Check that
Linux AMD64 emulation is enabled for the Blender worker. Confirm that the
application and Godot use ARM64 images. Record the commit, host architecture,
Docker and Compose versions, worker versions, renderer, adapter, elapsed times
and test results for each host. Distinguish emulation from native runs. These
fixtures do not measure a game's frame rate or establish feature parity with
a private project. Follow the [parity checklist](parity.md) separately.

## Investigate a failure

Before stopping, run `./gam status` and `./gam logs`. Check the database and
app health, worker exit codes, the first failing tool and available Docker
disk space. A running web server can coexist with a failed render. Resolve the
failure, rerun the commands and retain the failing stage in the test record.
Avoid posting local game paths, project data or the contents of `.local`.
The CI job prints service diagnostics on failure and attempts teardown even
when a test fails.
