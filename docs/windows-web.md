# Windows Web smoke test

[Windows Web smoke](../.github/workflows/windows-web.yml) runs the installed Edge and Chrome browsers headlessly on one GitHub-hosted Windows Server 2025 x64 runner. Both browsers use Playwright's Chromium driver. A missing browser fails the run.

Once the workflow is on the default branch, choose **Actions → Windows Web smoke → Run workflow**, then select the revision to check. The initial test branch also runs on push to `codex/windows-web-smoke-03015`. Remove the branch trigger before merging. One run consumes up to 20 Windows runner minutes, subject to the repository's Actions allowance.

| Evidence folder under each browser | What is under test | What can leave the runner |
|---|---|---|
| `public` | [First visit](beta-entry.md) on the live Prop Dragon and Aethercode sites at 390 × 844 and 1440 × 900. Checks the tour, guide, prices against the selected revision's catalog, request form and sign-in page. | The browser tests permit public GET requests to those sites. Forms stay empty. |
| `candidate` | [Plan changes](beta-plans.md) in `dist/pilot/index.html`, built from the selected revision with fixture endpoints. Covers checkout cancellation, delayed confirmation, failed upgrades, credit resets, resumption and expiry. | The test intercepts browser requests and simulates accounts and billing locally. |

The build downloads npm dependencies. Neither test needs a production session, Stripe key, cloud credentials or Docker. No invitations, checkout submissions or deployments occur.

Download the `windows-web` artifact within three days. Match the commit and browser versions in `versions.txt` to the run. Look in each browser's folders for screenshots, `entry-chromium-report.json` and `plan-results.json`. Review warnings and observations even on a passing run. A failed test may leave only a screenshot and log. If public pricing differs from an unreleased revision, compare the deployed version before attributing the difference to Windows.

This checks browser behavior on Windows Server. Windows 11 desktop interaction, file pickers, installed Prop Dragon Desktop, Godot, Blender and hardware GPU rendering require separate tests.
