# Running a simulated beta

Start with [the operator's script](beta-computer-use.md). Give a fresh tester a single generated card, a clean screen and permitted assets. Record what they believe has happened before inspecting the actual data. These exercises can expose misleading language and missing paths. Passing them cannot establish that a proportion of people will succeed.

## More blind missions

| ID | Start | Mission |
|---|---|---|
| U01 | An invitee whose email is rejected | You used the wrong address. Find the next safe step and how to ask for help. Do not create another account. |
| U02 | A returning member on another computer | You normally use a vault and want to use a password. Show where to do that and what you would do if you forgot it. Stop before typing any secrets. |
| U03 | An interested player without a seat | Get occasional product news without joining the beta. What still needs to happen? How would you stop it later? Stop before submitting. |
| U04 | Member who previously opted out | You want the newsletter again. Tell me when you will actually receive it. Change only fixture settings, then put things back. |
| U05 | A creator with a small monthly budget | I need a dark teal lantern. How would you make one here, what will it cost, how many can you afford and what could you try for free? Stop before spending or generating. |
| U06 | Maker returning to a full workspace | I want a third game without losing either of my two games. Compare the least I could pay today and for a year. Is it available now? Stop before buying. |
| U07 | Annual selection in an isolated payment simulation | Back out at the last moment and then try again. Tell me which commitment you are making both times. Do not enter payment details. |
| U08 | A simulated invoice that has just settled | I came back after paying but nothing changed. Check again without buying twice. Show the new allowance on my other device. |
| U09 | An existing sandbox subscriber | I need more room this month. Compare the difference due today with my future bill. Keep my existing work. Stop before payment. |
| U10 | Sandbox subscription near renewal | Avoid another bill, then change your mind. Verify when access would end, the next renewal, and what would happen to earlier work. |
| U11 | Member whose paid plan has expired over quota | Retrieve the game you need most. Find out what you may still do and how to get back under the limit without deleting anything. |
| U12 | Small screen, private game | A preview froze. Prepare a report without sending the project or personal information. Show what the team would receive. Do not send. |
| U13 | Creator with no mouse | Revisit the introduction, dismiss it, then find your current membership. Go back to your starting screen using only the keyboard. |
| U14 | Small laptop after a connection loss | Find the last good copy. Check whether you can keep working and tell me which changes are safe before quitting. |
| U15 | Private creator on a shared computer | Find out which work another member could see and what a public profile would reveal. Leave the device safe for someone else. |
| U16 | New member, end of first session | Tell a friend what you can make, what you would need to install, where the project lives, and which steps cost money. Use only what you found in the app. |

## Coordinator setup

1. Run the card generator. The numbered core covers complete journeys, E covers public entry, C covers creative tools, U covers decision points. P01–P08 in [the plan guide](beta-plans.md) are evaluator scenarios. Keep the answers, source, previous findings and other missions out of the test agent's context.
2. Use the real release artifact on disk where possible. Record its hash and release receipt. Set NODE_PATH to the absolute path of .local/beta-deps/node_modules. For a fresh build, use the pilot in the release run's src/dist/pilot. Each command below starts a **separate** long-running process. Use one new anonymous tag per attempt. The worker can interact through a second process while the first remains open.
3. Assign at most three concurrent browser workers on a development Mac. Serialize native, provider and payment tests. Use separate private actor directories and fresh workers. Rotate engines and widths on subsequent passes. Repeat failures on another engine before calling them browser-specific.

```sh
export NODE_PATH="$PWD/.local/beta-deps/node_modules"
export PD_BETA_HTML="/absolute/path/to/trusted/pilot/index.html"
node scripts/beta-persona.cjs maker01 start chromium 1280x800 welcome
```

Give the tester the following instructions with the assigned card. Replace maker01 with their tag.

> Operate only the prepared test window. Run `node scripts/beta-persona.cjs maker01 view`. Open the returned screenshot. For the next action replace view with `click x y`, `move x y`, `scroll x y delta`, `type 'text'` or `key Tab`. Inspect each new screenshot and decide again. Point only at controls you see now. Never replay recorded positions, read code, inspect files outside your assigned screenshots or use developer tools. A download count is observer evidence. Describe what you saw in the app separately. Give your first choice, doubts, expected result, actual outcome, key frames and one suggestion. Do not send anything externally. Leave the process running for the coordinator.

| Worker | Engine and dimensions | Start | Assignment | Independent check |
|---|---|---|---|---|
| First game | Chromium 1280x800 | welcome | 03 | Inspect the saved recipe and ZIP, then run in Godot. |
| Return | Firefox 1050x710 | return | Find Mango Ridge, play it, identify a setting and export without editing. | Snow, platform, speed 5 and seed 3015 unchanged. |
| Third game | WebKit 1050x710 | full | U06 | Two projects, no plan change. Compare the quote against the catalog. |
| Budget | Firefox 1280x800 | empty | U05 | Compare the quote to the actual action and both pools. |
| Help | Chromium 390x844 | empty | U12 | Preview the exact payload. No request to send a report. |
| Recovery | WebKit 1440x940 | denied | U01 | Verify the refusal and return path, no membership. |
| Orientation | Chromium 1050x710 | login | U13 | Track focus, Tab, Shift+Tab, Enter and Escape. The email callback is a fixture. |
| Canceled checkout | Firefox 1050x710 | canceled | U07, returning after backing out. Ask the tester to identify the intended commitment and resume up to the simulation boundary. | Check that the handoff log has sameSession true, one session and Community. |
| Delayed confirmation | WebKit 1280x800 | settling | U08, Web portion. Ask what changed and how much can still be used. | One session, Creator, 270 Agent and 225 Render remaining. Check Desktop separately in the native annual run. |

These two optional return states run entirely in memory with the [P03–P04 fixture](../preview/beta-plans-fixture.cjs). The canceled state preserves an open annual Creator session. The settling state shows pending confirmation before the simulated provider activates the subscription offscreen. A simulated handoff ends the task. Neither state uses Stripe, a hosted form, credentials or a real account. Keep the actor log and verify the final session count, selection and balances after stopping. Use a different worker for each case.

The harness is for **Web discovery**. It uses real Studio HTML, a synthetic verified email callback and a fresh local membership service in an in-memory Docker database per actor. It has no paid mode. The return state has one seeded project. Empty skips the welcome screen. Network requests are intercepted. Unsupported operations, including generation, are unavailable. A stub, harness error or blocked resource is not evidence of product failure. Record all such cases as limited. For assisted passes the coordinator can use offline, online or reload. Stop with `node scripts/beta-persona.cjs maker01 stop`. This logs final projects, closes the browser and removes the database. Idle windows time out after 15 minutes. Verify cleanup if interrupted. Keep the temporary .local/personas directory private. Never point this at a real profile.

## Evidence and escalation

- **Before opening admission** run E1–E5, 01–04, 07–08, 10–15, C01–C08, U01–U06 and U12–U16 in the matching environments. Distinguish the authentication fixture from the separately controlled email code, password and vault checks. Confirm unsolicited marketing is off, resubscription requires confirmation and reporting never attaches files.
- **Before distributing Desktop** add 05–06, the Desktop cases in C09–C32, both account-switch directions, offline Local, install, upgrade, restart and recovery on a clean Mac. Use the app's own native UI for the file picker, device permissions and sign-in return. Browser emulation cannot qualify a Mac installer.
- **Before selling plans** run 09, U07–U11, P01–P08 and all supplemental gates in the plan guide. Separate selection, session, invoice, sync and cancellation proofs. Keep hosted card entry with a human in the test environment. Use only test credentials, test records and a sandbox return origin. No production membership table.
- **On every major candidate** map every available creative feature to C01–C32. Include failed imports, data conflicts, interrupted saves, stale balances, keyboard, zoom, reduced motion and recovery. For 200% zoom check the actual browser in addition to a narrow viewport. Use a real phone for touch, soft keyboard, permission and download behavior.
- **Triage** by user consequence. Keep first-attempt results separate from guided regression passes. Record build, worker, mission, platform, window, first incorrect expectation, observed before/after, reproduction, severity and retest. Use the observation sheet, with a row per attempt. A method that needed a hint stays assisted. A skipped or unavailable lane stays open. Never average an isolation, consent, billing or data-loss failure into a pass rate.

## Additional runtime checks

For a saved, unrenamed game downloaded by the actor, stop its window and run `node scripts/beta-check-export.cjs maker01`. Optionally pass a download number as a second argument. This compares the stored archive hash, manifest asset hashes, source and final saved recipe. A deliberately unsaved export needs a separate comparison. Use `FOUNDATION_GODOT=/path/to/godot node --test tests/foundations.test.cjs` for the independent engine checks of five game modes and alternate assets. Test the actual trusted downloads in separate empty folders too. The generated game checks simulate movement and scoring. Test real timing, audio, input and enjoyment separately.

The optional Linux run uses the local Microsoft Playwright Ubuntu image and its matching client. It checks plans across three engines and runs intercepted sign-in, offline game creation and file selection on Chromium. It requires the image to be present locally, the project's installed Three dependency and two HTML artifacts. Provide trusted paths to the pilot and offline builds, or leave unset to use dist/pilot/index.html and dist/preview/index.html. The container receives selected read-only copies with networking disabled. Never mount a home directory, deployment profile or third-party account.

```sh
npm install --prefix .local/beta-linux-deps --no-save --no-audit --no-fund --ignore-scripts playwright@1.57.0
docker pull mcr.microsoft.com/playwright:v1.57.0-noble
PD_BETA_HTML=/path/to/pilot/index.html PD_OFFLINE_HTML=/path/to/preview/index.html sh scripts/beta-linux.sh
```

Keep the quick and sustained drop results separate. Check for a missing drop event or a stuck highlight when the label changes under the pointer. Reproduce with a physical mouse and trackpad if the two attempts differ.

Use the [Playwright engine matrix](https://playwright.dev/docs/browsers) first. For a later cross-device release, use a clean physical Mac and a small [real-device pass](https://www.browserstack.com/live) for iOS Safari, Android Chrome and Windows Edge. Verify the exact selected browser and operating system. A Chromium viewport does not emulate a password manager, real downloads or GPU. Do not upload private projects, recorded sessions or accounts to an external test provider. Use a disposable environment and explicit authorization for costs.
