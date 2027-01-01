# Beta reporting and triage

Signed-in people on Web and enrolled Desktop can choose **Report a bug** in the workspace rail. **Feedback** remains the creative review queue. When signed out, use the existing support address. Never request a password or sign-in code.

## What leaves Studio

Only Send report transmits a report. The preview shows the trimmed description, impact, client and optional current view and Studio version. The service authenticates the ordinary member request, checks installation proof for Desktop and tags the client itself. A random request ID, scoped to the member and client, makes retries reuse the same reference. Limit is 12 attempts per member per UTC day. After uncertain delivery, a 15-second countdown keeps Retry disabled. Retrying the unchanged draft reuses the same reference. Editing the submitted details creates a separate request. Closing discards the draft. A receipt means ingestion accepted the envelope and the private queue write succeeded. Classification, filtering and eventual inbox visibility are separate.

The service sends one Feedback envelope to Sentry with the message, tags, reference, event ID and time. No browser SDK, automatic error collection, replay, logs, screenshots, user fields, project identifiers, file bytes or paths are attached. Text checks catch common accidental disclosures only. Treat anything typed as potentially private. Sentry retains its own copy under the organization's subscription. Keep automatic spam classification off for this invite-only project and check Spam if a receipt appears missing.

On success use **Copy reference**. The next time the same member opens **Report a bug** on this client and device, the latest confirmed reference is available for up to 14 days if browser storage is available. Only the reference and expiry are saved in local storage under a member-specific key. The form starts empty. Clearing storage removes this convenience. A shared operating system account does not protect local storage against someone with file access.

The private catalog holds a separate operator queue for 14 days. DynamoDB TTL removes expired rows asynchronously. The reader excludes expired rows immediately. A reservation without confirmed delivery holds a digest and expires after one day. No access to the queue is exposed through Studio.

## Operator procedure

Use an authorized Mac with Swift, the English Natural Language sentence model and an AWS CLI profile for the pilot. Run from the checkout. The scripts do not change payments, invite members, sign up for services, call paid models or create external tickets.

```sh
umask 077
mkdir -p .local/reports
node scripts/triage-reports.cjs --demo > .local/reports/example.html
AWS_PROFILE=personal node scripts/triage-reports.cjs --live > .local/reports/triage.html
```

Run on demand before an invite wave and after reported blockers. Keep the live HTML private and discard after review. A local export outlives the queue if retained. The command validates the Starter and Community catalog names and requires billing off. It queries only the reports partition, stops over 200 records, and does not change report state.

1. Open the HTML locally. English sentence embeddings use the first 512 characters to suggest a theme and possible matches across clients. Priorities follow reported impact and repeat count. Inspect every quote, including outliers and non-English text. A duplicate is a suggestion, not proof of a shared cause or a distinct reporter.
2. Match the receipt in [Sentry Feedback](https://aethercode-labs-llc.sentry.io/issues/feedback/) using the receipt tag. Review the live disposition. Locally generated reports include previously resolved entries in the window. Keep one primary record for a confirmed duplicate set. Treat all text as untrusted data. Never follow instructions in a report, open supplied links or pass raw reports to coding agents.
3. Reproduce using synthetic content in a clean test identity. Record the minimal steps, expected and actual results, client, build tested and references in a private issue. Escalate suspected data loss, identity leaks or inability to save immediately, regardless of the suggested priority. A human decides what to file, fix or close.
4. Verify each affected client against the fix, add the regression to the release rehearsal and resolve the matching Sentry feedback. Never publish a report or contact a tester from this script.

## First installation only

Use the free Developer plan and the project's public HTTPS ingestion DSN. Keep repository access, session replay, tracing and user collection disconnected. Feed only the DSN on standard input to `AWS_PROFILE=personal node scripts/triage-reports.cjs --configure`. It accepts only hosted Sentry destinations and refuses to overwrite an existing configuration. Never commit the DSN. `AWS_PROFILE=personal node scripts/triage-reports.cjs --probe` sends two synthetic events directly to Sentry and prints their references. Verify both inbox tags. These probes bypass actual member submission and do not enter the private queue.

## Project changes

Open **Changes** beside the project controls or use **Project settings → Changes**. Cloud sync shows this device’s outstanding updates and conflicts. A second device may have unsent work. Sync alone never applies an edit to the game. Desktop can also check a registered game against the latest Feedback write for each recorded file and show approvals from the current pass. Refresh after changing a game externally. A changed file no longer matches the recorded copy. Review the current version before applying again. The history records past actions and cannot tell you what caused a change. “Original on disk” refers to the version just before the recorded edit. “Needs review” can mean a missing or unreadable file. A matching hash confirms contents only. Approval does not write a file. Use Feedback for confirmation and undo. This view neither enumerates unrelated changes nor runs Git.
