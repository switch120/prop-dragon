# Prop Dragon beta test plan

Use [Web Studio](https://propdragon.aethercode.com/studio) for ordinary sign-in and [internal registration](https://propdragon.aethercode.com/studio#test-signup) for a new Aethercode test address. On the second screen enter the same full address as the username. Use a private browser profile per actor. Reuse the original address for return visits. A plus address gives a distinct Prop Dragon member, even when Google delivers all mail to one inbox. Use email codes for aliases. Google sign-in can return the underlying mailbox.

Use support+pd-RUN-SCENARIO@aethercode.com with a short unique run ID. Never use an existing customer or owner account for destructive tests. Keep codes, bearer tokens, personal data, payment details and private files out of screenshots and reports.

## Release checklist

| Scenario | Actor and actions | Expected result |
| --- | --- | --- |
| Gate | While paused try internal preparation and a new invitation. Then test an unreserved outside address, lookalike domain and revoked seat in fixtures. | No new membership. An active returning user still opens Studio. |
| First visit | Use a fresh tour alias, confirm the From address, enter the emailed code, inspect the first screen. | Community plan, ordinary role, empty personal library, marketing off. No card or purchase. |
| Copper | Take the tour. Verify each arrow, use Back and Skip, then Account → App settings → General → Replay tour. Complete it and reload. Repeat with Escape and keyboard navigation. | Visible controls only, no blocked focus, no duplicate welcome on this device, no credit change. |
| Recovery | On a separate verified alias use Forgot password, set a unique password, sign out, return by password and by code. Test an expired code. | Same workspace and credits on success. Invalid code grants no access. |
| Identity | Use a controlled Google test identity sharing the exact email. Start with the original method, cancel once, then verify both. Test mismatched email and replay in fixtures. | One member ID across Web and Desktop, no second allowance. No changes on cancellation or failed proof. |
| Build a game | Create a project from a Godot foundation, adjust a setting, export, reopen and play the exported project in a test environment. | Project name, setting and editable source survive. Record device testing separately. |
| Assets | Import a small owned GLB, inspect Models, upload intentionally, download and compare. Check another alias. | Private assets stay with their owner. No silent publication or cross-account access. |
| Creation and cost | In intercepted tests exercise Copper chat, concept, revision, model and error recovery. Check Usage and My Creations after refresh. | Exactly one charge per successful billable action. No duplicate charge on retry. Get approval before spending live credits. |
| Preferences | Change creator name, notification preference and opt-in on a fixture. Sign out and back in. | Choices persist only for that member. Signing up alone never grants consent. |
| Desktop | On an enrolled Mac test browser return, restore, sign-out and switching profiles. Check Local separately offline. | Same cloud owner and distinct local profiles. Local needs no account. |
| Closure | Sign out, close private windows, inventory test subjects, suspend test members after review. | No external invitation or marketing message. Keep claimed seats and audit history intact. |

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
