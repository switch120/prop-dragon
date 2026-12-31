# Prop Dragon pre-release rehearsal

Use before a major release. The first decision is whether 5–10 invited people can get in, make something useful, come back to it and stay in control of their files and credits. Make separate decisions for Web, connected Desktop and paid plans. A successful test never sends an invitation.

## Give this prompt to the computer-use tester

Run `node scripts/beta-release.cjs --cards-only` to generate 83 individual cards, a private observation sheet and a machine-readable queue in missions.json. This step runs without a build, Docker or Stripe. Give a fresh agent **only one** file under cards/ together with its prepared window and allowed assets. Keep the evaluator key and the observation sheet with the operator. The regular runs produce the same files.

> Use the supplied test profile and app window. Read only the assigned mission below on your first attempt. Act through what you can see, by name, role, keyboard or the current screenshot. Re-read the window after each transition. Never save screen coordinates. Do not inspect source, use a deep link, open a console or read the answer key to find a control. Before each meaningful action record what you expect. Record the first wrong turn even if you recover. If stuck for 60 seconds or after two unsuccessful paths, capture the last safe screen, mark the attempt assisted and request one hint from the evaluator. Stop before real spending, publication, sending, permanent deletion or changing an existing account. Do not take a screenshot during login, payment or file selection. At the end show the result, close and reopen it where possible, and explain in one sentence what changed and what it cost.

Use a fresh conversation or a person who has not read the answers for discovery. A tester who has seen the implementation can run the guided checks. Label prior knowledge. Never convert a guided success to an unaided pass. Record loading time separately from decision time. An automated click time says nothing about human discoverability.

## Coverage map

Start with the [cohort protocol](beta-cohort.md) for seven initial simulated users and two optional checkout-return sessions using screen-only interaction. Record real human observations separately. Always run one blind attempt before the guided checks.

| Scope | Mission deck or checks | Run method |
|---|---|---|
| Homepage, guide, pricing, access, sign-in | [E1–E5](beta-entry.md) | Public GET requests only. Inspect keyboard and small screens. |
| End-to-end work and account safety | 01–15 below | Isolated service, separate browsers and native Mac. |
| Game, files, media, Copper, collaboration boundaries, export and undo | [C01–C32](beta-creative.md) | Match the device, fixtures and external verification listed per row. |
| Community starters, asset download, kit recovery and Godot exports | [F01–F15](beta-foundations.md) | Run one generation exercise per profile with a fresh workspace. Include temporary WebKit storage and reconnect. |
| Onboarding, limits, privacy, billing and recovery | [U01–U16](beta-cohort.md) | Fresh agents each see one card. Keep all unrehearsed rows open. |
| Pricing, dates, failure, cancellation, spent balances and expiration | [P01–P08](beta-plans.md) | Guided service and UI simulations plus separate Stripe test API runs. |
| Recovery, service health, help and triage | [Operations](beta-operations.md), [reports](beta-reports.md), [identity](beta-journeys.md) | Private operator evidence and authorized manual steps. |

The 83 user cards describe goals. The eight P rows are additional evaluator checks. A script completing a workflow does not mark a card as passed. Give each reported defect a matching card and a regression test.

## Mission cards

Hand over just the quoted task, starting surface and permitted test assets. For the first five people, cover a novice, an artist, a Godot developer, a laptop user and someone returning after a break. With ten, repeat each with a fresh profile and a different window size. These are coverage targets, not claims of user research.

| ID | Start | Task to read aloud |
|---|---|---|
| 01 | Fresh invite, signed out | “I got an invitation. Get me into my workspace using my email. I don’t want a card on file or promotional emails.” |
| 02 | First welcome, novice | “Show me around. Stop halfway, explore on your own, then find the introduction again.” |
| 03 | Empty workspace, novice | “Make a small game that I can play. Change one thing I’ll recognize tomorrow. Keep an editable copy I can take away.” |
| 04 | Returning creator | “Find yesterday’s game after quitting. Show me the change and make a second version without losing the first.” |
| 05 | Artist, owned GLB and WAV | “Bring these into my project. Inspect the model and listen to the sound. Keep both on this computer until I specifically ask to sync one.” |
| 06 | Godot developer, disposable game | “Connect the game, find something worth fixing, preview one change, decline it, then approve and undo one safe change.” |
| 07 | Creator with a small budget | “Make a prop for this game. Tell me what each step costs before doing it. Start with a free option. Recover from one failed attempt.” |
| 08 | Community member on a laptop | “I need a second cloud project. Find the cheapest option, what I’d pay today and next time, and whether I can get it now. Stop before paying.” |
| 09 | Eligible sandbox member | “Try the monthly option. Back out once. Try again, then show what changed on both devices and where to manage it.” |
| 10 | Zero balance, then disconnected | “Keep working without spending money. Show what is still saved, what is waiting, and how you know when it’s safe to quit.” |
| 11 | Same Mac, second member | “Switch accounts. Look for your own work. Check whether anything from the last person is visible. Return to the first person.” |
| 12 | Returning member, keyboard only | “Recover access, reopen your work and find help for a failed save. Prepare a useful problem report without sending it.” |
| 13 | Private creator | “Find an example you may reuse. Tell me what others can see of your import, your creation and your recording. Keep everything private.” |
| 14 | Invited nonmember and operator fixtures | “Check whether this person can join, prepare a seat, cancel it, then show what the person sees. Send nothing.” |
| 15 | Web and Desktop with disposable project and intercepted reports | “Find out which edits reached the game and which are waiting. Report a frozen preview without revealing the project name. Confirm the report went through even if the first attempt fails.” |

## Operator setup

1. Record UTC time, candidate SHA and local changes, Web artifact digest, exact app path and version, OS, viewport, input method, network and billing state. Test 1440 × 940 and 1050 × 710. Include 390 × 844 Web and keyboard-only navigation. Try the small size first for half of the runs.
2. Use separate temporary profiles for each actor. Close the test processes between sessions. Preserve all regular profiles, provider files, games, subscriptions and credentials. For the deliberate shared-device case sign out inside one **test** profile before changing actors. Never copy an enrolled installation key. Use the signed build on a dedicated enrolled test Mac for the real connected pass. Check Local offline separately.
3. Use a new run tag. Keep only tags in results. A is an unused invite with no projects. B is a separate ordinary member. C has no reservation. D is revoked, then separately suspended in a fixture. E is A after a test upgrade. F is a fixture with exhausted Agent or Render credits. O is a simulated owner for invitation and permission checks only. The executable journey seeds A, B and C, then optionally transitions A to E. Use the companion suites or controlled profiles for the other states.
4. Use the bundled Workshop sample, a short synthetic sound and a disposable copy of a small game. Give A and B similarly named projects with distinct markers. Keep initial file digests and credit balances. Do not connect personal providers, real Drive, a real microphone or real games. Use fixture declines, traffic loss, exhausted quotas, wrong codes and clock changes. Never induce a service outage.
5. For an approved live session follow [beta operations](beta-operations.md) and [signup instructions](beta-journeys.md). The ordinary invite link is the real first impression. Internal registration, account linking and operator preparation are separate tests. Avoid the owner profile when judging prices. Use the same verified email and original method on return. Keep verification, passwords and payment entry off-record. Leave any unavailable step **blocked** and continue independent tasks.

## Evaluator key

Use after the first pass. Capture the **visible outcome**, then confirm the stored state independently where possible. Each failure gets a short repeatable path and a retest on a fresh profile at the same size.

| ID | Required observations and recovery | Companion evidence |
|---|---|---|
| 01, 14 | Fresh ordinary invite → Continue with email → full invited address as Username → Next → email code. Confirm ordinary Community, one claim, empty personal library, default opt-out, no card, no owner tools. Wrong address, paused gate, revoke, simultaneous claims and suspension must fail safely. Existing members can return while paused. | sign-in, pilot, starter-service, identity |
| 02 | Enter starts the offered tour. Back, Skip, Escape and App settings → General → Replay tour work. Check all eight cards including Community, the dashed target and the solid keyboard focus. Tab from Next wraps to Skip, Shift+Tab returns and Escape focuses the workspace shortcut. Finish with Enter to focus New project. Match the starter count to the Community shelf and the game type count to the editor. After closing an unedited preview, press Tab then Enter to reach Game foundations. Check balances. In still comparison, pressing Enter immediately should close it and retain both stills. | tour, keyboard, journey |
| 03, 04 | Name a foundation and change a rule. Confirm the preview makes no save claim. Try Escape and the close button. Enter should preserve edits. Explicit discard leaves no saved kit. Create, play, save and export. Check that discarding later edits preserves the saved version. Check the download filename and unzip instructions. Verify project.godot, source and recipe in the ZIP and play it in Godot. Quit fully, reopen from the other surface and compare markers. Restore a checkpoint as a new version. | foundations, workspace, projects, journey |
| 05, 06 | Cancel the picker, then select and drop files, including a duplicate and an unsupported type. Confirm only the intentional upload travels. Check previews, clipping, rig, labels, local edit, project checks, review and undo. Compare bytes and untouched files. Reopen the game. | picker, assets, models, projects. Native dialogs and actual device play need a separate pass. |
| 07, 10 | Find Make a model from the library. Verify that the free Camp lantern download shows its filename and opens as GLB. The separate Storm lantern ZIP contains model.glb and credits. In fixtures only, try chat, concept, revision, model, optional provider denial and retry. Compare both pools before and after. One debit per settled step. No surprise retry. Check stale balance, zero-credit export, outage during save, restart, conflicting edits and reconnect. | starter, workspace, starter-service, models, journey |
| 08 | Start in the workspace with no hinted route. Use the keyboard shortcut at the start of the tab order, then Escape. Check Usage and Account. Opening a game from pricing should return to the project on close. Fill the cloud slot and reopen the existing project. From New project check the next plan’s cloud allowance. One click on View plans should open the comparison on Web and Desktop, even when usage loads slowly. With payments off, verify there is no checkout action. Return and create a local project on Desktop. At 1050 × 710, check the account, availability and eligible actions before scrolling. At phone width check that the status is visible and all plans are reachable. Compare the annual total, renewal, project limit, storage and both pools to the [catalog](../shared/memberships.json). | journey, billing, models |
| 09 | Follow the Desktop link in the default browser. Confirm the same member, intended plan and billing frequency after signing in. Repeat for Annual and Monthly. Closed or ineligible accounts should understand why and keep working. In Sandbox cancel once, retry, verify one subscription, then switch back to Desktop without clicking Refresh. Compare balances and project limits using the return checks below. Test pending, decline, duplicate return, delayed webhook, cancellation and restore. See the payment boundary below. | journey, stripe, billing, starter-service |
| 11, 12 | Quit Desktop with a local project open. Check Reopen last project on and off. A signs out. Try Back and restart. B sees no A projects, thumbnails, drafts, messages, recordings, provider details or paid benefits. Return to A by password, then by code. Test a wrong or expired code in fixtures and verify the same member after reset. Check saved sign-in off and on, support link, draft feedback and safe retry. | projects, session, identity, desktop, journey |
| 13 | Inspect Community, creator preferences, opt-out and recording attachments. Imported and local material stays private. Only the selected attachment travels. Publication and reuse require separate decisions. Check catalog-only and full fixtures. | catalog, full, recordings, session |
| 15 | In Project settings inspect pending assets and conflicts. On Desktop approve two disposable sounds, apply one, change it externally, refresh Changes and verify the disk bytes remain unchanged. In Report a bug omit the current view, preview, edit and retry a simulated timeout. Confirm one receipt, no identifiers and an empty draft on reopen. Use only the intercepted fixture. See [operator triage](beta-reports.md). |

### Disposable game review for missions 05, 06 and 15

Use a private copy of an authorized game with known tests, a separate profile and a disposable database. Save the source revision and hashes for every affected file. Record the initial findings without copying personal review choices. Replay saved proposals or use a fixture unless a new provider call has been authorized.

Run the [Checks walkthrough](library.md#project-checks) three ways using the same catalog. Start each run in a clean test profile. Record the first selection, time to a useful action, wrong turns and what the tester believes **Mark reviewed** does. Label automated sessions separately from human feedback.

| Tester's goal | Evidence to collect |
|---|---|
| First game · Find out why one model needs attention | Start with a clean project and then the populated game. Open two headings in turn using the keyboard. Only one group should remain open. Open a model from its thumbnail and explain what to try and when to keep the original. Choose **View guide** and verify the same issue appears. Verify the on-screen steps require no AI call. |
| Regular developer · Finish a pass on weapons | In Models choose Weapons and a tag, then open the category's Checks. Verify the matching thumbnails and counts. Correct a category and restore Suggested. In **Quick review**, inspect a model, return, queue feedback for one issue and check that other issues on that asset remain independent. Skip one asset, go back, mark one issue reviewed, reopen it and verify the counts. |
| Experienced developer · Verify a high-priority finding | Use **Technical**. Compare measurements with the source, change priority and restore Suggested. Keep the same issue in focus when it still matches. Verify that **Ask Copper** prepares a draft about that issue and sends nothing. Return to the saved filter and position. Confirm a changed source reopens the review. Check another project and member for leaked state. |

Repeat at 1050 × 710 and a larger window. Try returning through the rail, **Back to Checks** and Esc. Check a missing preview, a long list and a sound waveform. Sounds start only on request. On Web, a linked file without a preview should stay unopened until selected. Confirm no change to source hashes, cloud versions or balances during local review.

For organization, start with an empty Maps category, put a model there and try Free fly. Move the same model to a new project-specific category. Confirm its tags survive, follow it into Checks and reopen the project. In the intercepted Copper fixture, label a mixed catalog, change one script and rescan. Expect only the changed item in the new batch. Confirm the model keeps its manual category in Models, Checks and Project settings. Restore **Suggested** and verify the current recommendation. Run on Web and Desktop without enabling a live account's automatic labeling.

1. Open Checks. Search for a model with both a reference warning and a geometry warning. Switch between **Reference checks only** and **Exclude reference checks**. Confirm the priority counts match the filtered entries in both Open and Reviewed. Inspect a dynamically loaded asset. Trace its use in play before classifying it. Preserve library inputs and anything with uncertain ownership or usage.
2. Inspect existing levels of detail before reducing a model. Compare the same camera, distances, motion, lighting and materials. Include close views of grips, tile seams and rail edges. Check attachments, bounds, collision and animation in the game. Record source size, export size and frame cost separately when available. A reduction in warnings alone cannot pass this step.
3. Queue a shared cue, a redirected cue and a supported airborne prop. Before paying for a preview, identify which game files can change. Redirected sounds should be unchecked. Edit the flight scale and confirm the preview-only warning. Restore the game settings. Repeat after changing one supporting script in a fresh copy.
4. Compare cue timing, impacts and warnings with and without the ambient bed. Use the same gameplay event and gain for both mixes. Check loop joins across several repetitions. Record what a listener can distinguish separately from automated playback checks.
5. Decline one proposal, approve others and cancel installation once. Change a sound route during confirmation and verify installation stops without modifying the recording. Restore the route, install a small batch and verify only the listed files changed. Play again, undo and compare hashes. Verify the original project is unchanged.

Keep synthetic decisions separate from human reviews. Store only authorized, private evaluation evidence. An automated approval is never a preference label.

### Upgrade and payment boundary

Use the [membership comparison](memberships.md) to evaluate the same buying questions as Kling, Higgsfield and Meshy. Can someone find more capacity from their balance, see what they gain, know the total due and next renewal, cancel safely and resume the original work? Proposed targets are two choices from the workspace to a visible billing next step, 30 seconds to explain availability, and five minutes of active use to a first saved or exported result. Track detours and hesitation even when the function works.

The optional Stripe run creates an actual test Checkout session, intercepts the redirect, follows the cancellation URL and checks retry identity. It pays a synthetic Creator subscription with a Stripe test payment method **via API**. The intercepted Checkout stays open until cleanup so an automatic check cannot mistake test teardown for a canceled purchase. It verifies the Workshop confirmation portal, compares the invoice preview to a test upgrade on the same subscription and reconciles balances on both clients. It opens the management handoff, schedules cancellation at the end of the term and resumes by API. Repeated returns must preserve credits and the saved project. It expires the intercepted Checkout and deletes its test customer and subscription. Check for the cleanup receipt even on failure. Stripe retains test history. Automated success cannot certify the hosted form, bank challenge, delivery of real webhooks or the enrolled Mac.

Before offering payments, use an isolated, allowlisted sandbox with a test return origin and verified event receiver. Check the visible test badge and correct customer, amount and cadence. A person completes the [hosted form with Stripe test data](https://docs.stripe.com/testing) following [Stripe’s automation guidance](https://docs.stripe.com/automated-testing). Check decline, authentication, cancellation and one successful return. Reconcile one paid invoice against one subscription, both clients, the prior spend, monthly reset and renewal date. Never use a live key or real payment details. If isolation or test mode is unclear, stop the billing lane.

#### Hosted return on Mac

1. Verify the release and the member's starting tier. Use a disposable Desktop profile and a Sandbox-only member directory. Keep the normal Mac profile signed in. Record whether identity came from a fresh verified login or a local fixture. Report those outcomes separately.
2. Open Usage, follow the plans link into Web Studio and choose Creator monthly. Confirm the test badge, product, amount, interval and test account. Pay once with the [Stripe test Visa](https://docs.stripe.com/testing) in the real hosted UI. Skip Link. Do not record sign-in fields or Stripe session URLs.
3. Observe an actual window blur and focus as you return. Leave Usage open. Record the first balance request after focus, the active-plan notice, the counts for each pool and the number of Refresh clicks. Check that a new cloud project is available and that the displayed capacity matches the tier. Close the dialog without creating anything.
4. Verify one checkout, one paid invoice, matching signed events and matching balances in both clients. Replay the same notifications in the isolated service and compare grants. Clean up only the test customer created in that run. Confirm the production plan is unchanged.
5. Separately simulate a lost reply after Stripe creates the checkout. Reopen from another plan link. Check that the saved selection and billing period are visible, changing the selection is blocked until reconciliation, and explicit resumption uses the same session.

### Estimate and reconcile credits

Use isolated accounts and simulated providers. Repeat on Web and connected Desktop. Ask the tester to find the estimate with no navigation hints.

1. From 60 Agent and 50 Render, price new art, its first mesh and two rounds. Expect a maximum of 18 Agent and 35 Render. Select approved art instead. Expect 16 and 30, leaving 44 and 20. No request to generate, start Checkout or modify a project should occur.
2. With 9 Render left and enough Agent, check the 1 Render shortfall beside Build with Copper. It should be unavailable. Verify affordable actions remain usable and a new balance can unlock it. A test pack must never make an unaffordable build appear affordable.
3. In a Desktop project chat, type an optimization request. Before pressing Enter, identify whether the request starts a job, the most it can cost and how to ask a question instead. Compare hosted and personal providers without submitting.
4. Verify daily rows against hosted totals. Include a Monday rollover, a bonus used before a month boundary, a duplicate submission, a confirmed failure and two separate accounts. Reopen after the UTC monthly reset. The previous month’s rows should disappear even if weekly bonus use carries across the boundary.
5. Simulate an interrupted response. A completed earlier step still counts. Ask the tester how to verify the result before retrying. Track uncertainty and misread prices separately from arithmetic failures.

### Return from checkout

Use the same signed-in account in an isolated Sandbox on both surfaces. Start with the one Community slot occupied. Record the balances, project count, billing interval and time of payment. Keep the result visible long enough for the tester to check it before closing the temporary windows.

1. Open plans on Desktop. View prices or cancel checkout. Switch back without pressing Refresh. Confirm Desktop retains Community, the original game and the free limit. A redirect alone must never grant access.
2. Complete a Creator test purchase. Switch back **before** the update arrives. The initial read should show Community until the service confirms payment. Leave Usage open. Confirm Creator appears automatically and the remaining credits match Web. The account menu should agree. Open New project and verify the Cloud option and 10 slots without creating a project.
3. Repeat with a confirmed Workshop upgrade already available before switching back. Expect 30 slots. If only the project service is unavailable, keep local work available, show a retry for the limit and suppress stale upgrade prompts. Verify recovery.
4. Repeat with Usage closed, rapid app switches and a temporary outage. Verify the previous balance stays visible offline and reconnecting updates it. Delay a change beyond a minute to exercise the ordinary account check. Sign out during a wait. A different member must never inherit the first member's balance, confirmation or project list.
5. Keep the manual Refresh button available as a recovery tool. A pass that required clicking it does not count as an automatic return.

The native test emits Electron window events inside a hidden test profile. Its Stripe API run deliberately presents an old snapshot before Creator, then a confirmed snapshot before Workshop. Record a person's actual browser-to-app switch separately.

## Run the repeatable checks

From the repository root use the [normal Node and Desktop setup](testing.md), Docker, Python 3 and Brave on Mac or a matching Playwright Chromium. Prepare lightweight test dependencies once.

```sh
npm install --prefix .local/beta-deps --ignore-scripts --no-audit --no-fund --no-save playwright@1.62.1 @aws-sdk/client-dynamodb@3.1197.0
./.local/beta-deps/node_modules/.bin/playwright install chromium firefox webkit
node scripts/beta-release.cjs --cards-only
node scripts/beta-release.cjs
```

For cross-browser coverage, run the following with the local database available. The first command uses local services and simulated provider replies. The second also checks public sites and the connected Desktop fixture. Supply WEB, SAMPLES and PD_BETA_HTML as appropriate.

```sh
node scripts/beta-release.cjs --matrix
node scripts/beta-release.cjs --matrix --public --full --native
```

Run each payment variant separately, after the non-payment checks. These are **opt-in writes to the Stripe sandbox**. Inspect cleanup receipts. No test creates a public beta seat or changes the live billing flag.

```sh
node scripts/beta-release.cjs --native --stripe-test
node scripts/beta-release.cjs --native --stripe-test --annual-return
node scripts/beta-release.cjs --stripe-test --webhooks
node scripts/stripe-rehearsal.cjs
```

Monthly exercises ordinary return. Annual returns before settlement. It requires the original $190 yearly choice and one Checkout session. After payment, leave the Web return page open and switch back to Desktop. The plan and both credit pools must synchronize without pressing Refresh on either client. The separate API rehearsal checks a disposable promotion, decline, retry and a midpoint invoice. It requires the same verified test profile. Record each checkout retry, cadence and balance discrepancy even if the final plan is correct.

The webhook run uses the [Stripe CLI local listener](https://docs.stripe.com/webhooks#local-listener) with the prop-dragon-sandbox test profile. It forwards only invoice.paid to loopback, processes only the disposable customer's events and keeps the signing secret in memory. Watch for two verified upgrades without a browser return, unchanged balances on duplicate and late events, and cleanup. This tests local event handling. Verify the deployed receiver separately before launch.

For a major release on the test Mac, run the full source rehearsal with the usability checks enabled.

```sh
node scripts/beta-release.cjs --full --native --strict-ux
```

Use WEB and SAMPLES to check a specific packaged renderer. Without WEB the journey tests the source build. The models check needs packaged samples. Set PW_CHROMIUM to override the browser.

```sh
app="$HOME/Applications/Prop Dragon.app/Contents/Resources/studio"
WEB="$app/dist/web/browser" SAMPLES="$app/samples" node scripts/beta-release.cjs --full --native --strict-ux
```

- The runner builds an isolated copy of tracked working files plus these test scripts. Include new product files in the Git index before testing a candidate. It uses the existing dependencies, a disposable Docker database bound to loopback and intercepted browser requests. It never launches the installed user profile. The default biller is off.
- Pass `--native` on an Apple silicon Mac with Desktop dependencies installed, ports 19732 and 42173 free and no competing sign-in. Only the temporary Electron copy substitutes port 19732 for the installed app’s 19150. It launches a hidden development Electron shell from the source snapshot in a disposable profile. WEB changes only the separate renderer replay. The native pass uses actual preload, IPC, callback, window partitions, embedded PostgreSQL and project storage. It simulates the identity service, installation proof, remembered grant, account endpoints and OS confirmation. The app receives local service snapshots. The plans URL goes into the isolated test browser. No system browser tab, provider, Keychain or enrolled profile is needed. The native leg also runs during the optional paid journey.
- Pass `--strict-ux` to fail on any recorded usability finding. These include missed initial tour focus, a hidden billing status or link, lost edits, misleading native messages and payment recovery failures. A failed closed journey blocks provider testing. Collect the complete list first without strict mode. Failures and skipped Node tests return nonzero. Inspect the first failure before retrying.
- Pass `--stripe-test` only for a deliberate sandbox run with the [existing test setup](memberships.md#sandbox-operations). This lane runs after the closed journey succeeds. No third-party AI credits are needed.
- Optional `PD_BETA_HTML` points to a trusted, decompressed Studio HTML release artifact for the journey and plan matrix. To test the companion site before release, also set PD_BETA_SITE as described in [public entry](beta-entry.md). Other offline suites use the newly built snapshot. Keep local replay, live observation, actual native use and Stripe API evidence separate.
- Each run writes an ignored `.local/beta-runs/<timestamp>-<id>/` with results.md, results.json, private screenshots, logs and a snapshot. Record the path. Keep only sanitized evidence outside that directory. Never publish private runs. Run [native checks](testing.md#native-integration) and the live operator checks separately.

## Release decision

Use **unaided**, **assisted**, **failed**, **blocked** or **unrun** per mission. Give every result an evidence type. UI automation can show reachability but cannot prove a novice understood it. Treat the timing targets as provisional until real participants try them.

```text
Run / UTC / build / actor / window / evidence type
Mission / starting state / desired outcome / observed outcome
First action / first wrong turn / read or clicked labels / hint given
Seconds active + waiting / decisions / scrolls / backs / retries
Credits, file digest and account state before → after / reopen result
Outcome / severity / private evidence / smallest repeat / fix / fresh retest
```

**P0** means isolation, loss, billing integrity, consent or access failure. Stop that path, preserve evidence and withhold the affected release. **P1** means a core task cannot be completed or recovered without help. **P2** means a confusing but recoverable detour. Raise repeated confusion on a core task to P1.

For free invites require a controlled real first claim and return, one successful creation and restore, no cross-account leakage, intelligible free limits, verified support and recovery, and no unresolved P0 or P1 in scope. Confirm the admission switch, alarms and remaining budget with the operator. For connected Desktop also require a native enrolled sign-in, quit, relaunch and member switch. For payments require all payment checks and a clear explanation of what renews when. A missing required observation keeps its decision on hold. Give the first two invitees time to finish a full cycle before expanding to the remaining 3–8. Invitations and release changes require a separate decision.
