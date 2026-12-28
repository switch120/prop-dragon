# Prop Dragon beta test plan

Use [Web Studio](https://propdragon.app/studio) for ordinary sign-in and [internal registration](https://propdragon.app/studio#test-signup) for a new Aethercode test address. Open the registration link both in a new tab and from the normal signed-out Studio page. Check that it offers email only. Submit once with Enter and check the return link separately. On the managed screen enter the same full address as the username. Choose Next instead of Google. Use a private browser profile per actor. Reuse the original address for return visits. A plus address gives a distinct Prop Dragon member, even when Google delivers all mail to one inbox. Use email codes for aliases. Google sign-in can return the underlying mailbox.

Use support+pd-RUN-SCENARIO@aethercode.com with a short unique run ID. Never use an existing customer or owner account for destructive tests. Keep codes, bearer tokens, personal data, payment details and private files out of screenshots and reports.

## Release checklist

| Scenario | Actor and actions | Expected result |
| --- | --- | --- |
| Gate | While paused try internal preparation and a new invitation. Then test an unreserved outside address, lookalike domain and revoked seat in fixtures. | No new membership. An active returning user still opens Studio. |
| First visit | Use a fresh tour alias, confirm the From address, enter the emailed code, inspect the first screen. | Community plan, ordinary role, empty personal library, marketing off. No card or purchase. |
| Copper | Confirm focus starts on Take the tour. Press Enter. Verify each stop including Community at 320×650, 390×844, 844×390 and 1400×920, use Back and Skip, then Account → App settings → General → Replay tour. Complete it, reload and sign back in with the same address. Repeat with Escape and keyboard navigation. | Visible controls only, no blocked focus, no duplicate welcome on this device, no credit change. |
| Compact play | Choose Browse starter games, play Maple Post, tap Interact and fork a private preview. Try 320×568, 375×667, 390×844, 568×320 and 844×390. Also try both characters in Sterling’s First Flight. | The entire canvas, score and game buttons fit together without scrolling to play. Check the last row above the status bar. The project stays unsaved. |
| Recovery | Use a verified test member with a saved project. Open a fresh browser profile. Choose Set or reset password, cancel once, restart, then have the tester enter the recovery code and a unique password only on the managed page. Sign in with the password, reopen the project and export it. Sign out and return by email code. | Same member, saved settings, file hashes, credits and consent. No new seat. Recovery cancellation grants no access. |
| Time limits | Check the three-minute guidance before requesting a sign-in code. Try an expired challenge in a fixture and restart from Studio. Test a late Desktop callback before and after five minutes. | Only the new active flow succeeds. The five-minute Desktop browser wait starts at launch and cannot extend the provider’s challenge. |
| Identity | Use a controlled Google test identity sharing the exact email. Start with the original method, cancel once, then verify both. Test mismatched email and replay in fixtures. | One member ID across Web and Desktop, no second allowance. No changes on cancellation or failed proof. |
| Community games | In Web and Desktop, choose a genre, select a title with the keyboard, explain the displayed goal, then **Play** and stop. Try the narrow shelf by touch. Repeat with reduced motion. Use **Download Godot ZIP** and check one individual artwork download. | Cover, title, goal and player agree. Inputs work during gestures. Stop restores the selected game. The ZIP opens in Godot and the part matches its project file. Rotate through [all 22 starters](foundations.md#foundations-30). |
| Build a game | Create a project from a Godot foundation, adjust a setting, export, reopen and play the exported project in a test environment. | Project name, setting and editable source survive. Record device testing separately. |
| Assets | Import a small owned GLB, inspect Models, upload intentionally, download and compare. Check another alias. | Private assets stay with their owner. No silent publication or cross-account access. |
| Creation and cost | In intercepted tests exercise Copper chat, concept, revision, model and error recovery. Check Usage and My Creations after refresh. | Exactly one charge per successful billable action. No duplicate charge on retry. Get approval before spending live credits. |
| Preferences | Change creator name, notification preference and opt-in on a fixture. Sign out and back in. | Choices persist only for that member. Signing up alone never grants consent. |
| Desktop | On an enrolled Mac test browser return, restore, sign-out and switching profiles. Check Local separately offline. | Same cloud owner and distinct local profiles. Local needs no account. |
| Closure | Sign out, close private windows, inventory test subjects, suspend test members after review. | No external invitation or marketing message. Keep claimed seats and audit history intact. |

## Rehearse with an existing game

Use a licensed test project with enough models to scroll, similar filenames in different directories, a rig, sounds, Godot references and a mix of expensive and simple meshes. Use one disposable copy, isolated browser or Desktop profile and unique test data directory per actor. Record the source revision and hash every file before starting. Keep profile data, game names, screenshots and exports out of the public repository. Use local or intercepted services with external traffic blocked. Skip real invitations, cloud writes, billing and provider calls.

1. Assign a task before revealing the route. Record the first action, wrong turns, keyboard or scroll cost, recovery and any assistance. Keep scripted observations separate from human feedback.
2. Open the copy. Search and select a model. From the selected row press Tab and Enter to reach model tools. Change Category, filter Models and open Checks. Compare asset counts with finding counts. Try an empty category and Clear filters.
3. In Web, note the project geometry count. Use **Inspect next model**, wait for the model to load and go Back to Checks. Verify the count falls by one, filters survive and keyboard focus returns. Finish one entire queue per release. A project with pending geometry must never appear fully checked.
4. Have a beginner use Step by step, a returning creator use Quick review and a performance specialist use Technical. Adjust priority, restore the suggestion, inspect an asset, return, mark reviewed, reopen and queue feedback.
5. Visit Model, Textures, Rigging, Animation and Sounds. Compare default tools with Advanced and reload. Verify category, notes, attachments and review choices survive as designed. Reopen the same Web project after sign-in and reconnect the original folder. Check a sound link and detach it without changing the game.
6. In Feedback → Optimizations use a prebuilt A/B pair, inspect both versions from matching angles and enter a note. Check labels, file sizes, Reset and decision controls at 1050×710, 1280×800 and 1440×940. Export the copy and decisions, verify the copy hash and reopen the review. Record which tools needed advance setup.
7. Compare all source and clone hashes after exit. Measure runtime and visual quality separately in a disposable game before recommending any replacement. A smaller GLB, fewer warnings or an automated preference alone cannot approve a game change.

For the next run, rotate the level builder, audio specialist, keyboard reviewer, returning designer, student, touch user, technical artist, performance engineer and generalist between platforms. Keep a per-persona record of device, build, task, result, friction, recovery, evidence, follow-up and retest.

## Maintaining coverage

For each feature PR, add or revise the affected row, identify a stable visible control and add a regression test to the appropriate preview or backend suite. Update ui/tour.ts whenever navigation changes. Run the hosted smoke suite against the release artifact. For screenshots set PD_TOUR_CHECK to a private output directory when running preview/starter.smoke.cjs, then run it again normally for the full journey.

Append a row per release or failed rerun. Record only the alias tag and private evidence location. Distinguish actual production sessions, intercepted browser tests and manual checks still outstanding.

| Build / date | Scenario and alias tag | Environment | Result and follow-up |
| --- | --- | --- | --- |
| 2026-12-26 UTC · 33d7e6bade46 | Gate and preservation | Production | Both pre-invite claims protected. Both original records matched except one last-seen timestamp. Paused test and external lookalike requests returned 403. |
| 2026-12-26 UTC · 33d7e6bade46 | First visit · pd-tour-3dd8 | Production | Test route succeeded. Managed sign-in reached Verify code. Login mail delivered to the plus alias in Inbox. No member created before verification. |
| 2026-12-26 UTC · 33d7e6bade46 | Copper | Chromium with intercepted services | Seven stops. Skip, Back, replay, viewport bounds and Finish passed. |
| 2026-12-26 UTC · 33d7e6bade46 | Identity and invitations | DynamoDB Local and test tokens | Link, replay denial, original ownership, suspended accounts, distinct plus tags, domain toggle and revocation passed. |
| 2026-12-26 UTC · 33d7e6bade46 | Studio workflow | Chromium with intercepted services | Sign-in, preferences, import, picker, project sync, credit flow and downloads passed. Live recovery and enrolled Mac session still need a controlled test. |
| 2026-12-26 UTC · 33d7e6bade46 | First visit · pd-4d26-tour | Production | Mail delivered from the login address. The tester entered the code directly. One new Community member, marketing off, zero cloud projects. Both existing accounts unchanged except last seen. |
| 2026-12-26 UTC · 33d7e6bade46 | Copper · pd-4d26-tour | Production | Back, Skip, replay, all seven stops, Finish and Escape worked. Usage showed 0 of 60 Agent and 0 of 50 Render credits consumed. Found initial focus in the blank project field and a clipped card on narrow screens. |
| 2026-12-26 UTC · 33d7e6bade46 | Build and sign out · pd-4d26-tour | Production and headless Godot 4.7.2 | Shuffled Pine to layout 5774, saved privately and exported the ZIP. Imported the download and tested movement and five pickups. Signed out and closed the browser. Test membership retained pending review. Evidence in the private Signup QA 2026-12-26 folder. |
| 2026-12-26 UTC · 9c452c23fad9 | Registration and Copper fixes | Intercepted browser | Direct and same-tab links, invalid input, denial, retry, Enter, back to ordinary login, focus, Escape, replay and repeat visit passed. Seven highlights and card bounds checked at 320 × 650, 390 × 844 and 1400 × 920. |
| 2026-12-26 UTC · 699846e | Access and session boundaries | Automated | Tested admission, linking, replay denial, suspension, account separation, credit handling and Desktop sessions in fixtures. Live password recovery, Google linking and an enrolled Desktop round trip require separate controlled sessions. |

### Organize and compare a disposable game

Use a separate copy and a clean profile per tester. Record the starting file hashes. Keep cloud sync and paid tools out of this exercise.

1. Finish the tour by keyboard, search Community for a title outside the selected genre, play it, then open its fork. On a short touch screen use Edit to reach the settings. Check that closing restores focus.
2. Open the game folder. Find a model, change its category, and reopen it from Checks. Toggle Advanced, switch tabs, then return to the filtered list. Record the steps needed to recover your place. On Web, start Measure all remaining, stop midway and resume. Verify that completed measurements remain.
3. From a model finding, choose Compare a copy. Try the identical file first, then a different self-contained GLB. Include a file larger than 64 MiB. On Desktop also try Create smaller copy for an eligible static mesh. Test an unsupported model and confirm the prepared-copy path remains usable.
4. Rotate and zoom both ways with views linked. Unlink, move just one view, then relink. Inspect textures, seams, silhouettes and moving parts close up and at the intended play distance. Do not infer a speedup from triangle counts.
5. If you can run the game, measure the same route on the same device with identical camera, settings and frame cap. Record both frame times and add them to the note. Otherwise mark runtime untested. Choose a preference or keep the model flagged. Reopen the same pair to check the saved note. Check a different copy does not inherit it.
6. Confirm the original hashes match. Record problems per persona, including viewport, input method, expected action, observed result, recovery and untested steps. Keep private game files and screenshots out of public reports.
