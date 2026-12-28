# Windows Web and Desktop smoke test

[Windows Web and Desktop smoke](../.github/workflows/windows-web.yml) runs the installed Edge and Chrome browsers headlessly on separate GitHub-hosted Windows Server 2025 x64 runners. Both browsers use Playwright's Chromium driver. A missing browser fails the run.

Once the workflow is on the default branch, choose **Actions → Windows Web and Desktop smoke → Run workflow**, then select the revision to check. Only a manual dispatch starts it. Each browser has a 30 minute job timeout. The games test allows up to 60 seconds per action on the software renderer. Record slow interactions separately from functional failures. The independent Desktop job has an 18 minute timeout. GitHub provides [standard hosted runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions) free for public repositories. Check the allowance before running on a private fork.

| Evidence folder under each browser | What is under test | What can leave the runner |
|---|---|---|
| `public` | [First visit](beta-entry.md) on the live Prop Dragon and Aethercode sites at 390 × 844 and 1440 × 900. Checks the tour, guide, prices against the selected revision's catalog, request form and sign-in page. | The browser tests permit public GET requests to those sites. Forms stay empty. |
| `games` | Offline Studio, Community, all 20 playable starters, forks and editable exports. | Screenshots only. Generated ZIPs stay on the runner. |
| `candidate` | [Plan changes](beta-plans.md) in `dist/pilot/index.html`, built from the selected revision with fixture endpoints. Covers checkout cancellation, delayed confirmation, failed upgrades, credit resets, resumption and expiry. | The test intercepts browser requests and simulates accounts and billing locally. |

The build downloads npm dependencies. No test needs a production session, Stripe key, cloud credentials or Docker. No invitations, checkout submissions or deployments occur.

Download the `windows-web-Edge` and `windows-web-Chrome` artifacts within three days. Match the commit and browser versions in `versions.txt` to the run. Look in each browser's folders for screenshots, `entry-chromium-report.json` and `plan-results.json`. Review warnings and observations even on a passing run. A failed test may leave only a screenshot and log. If public pricing differs from an unreleased revision, compare the deployed version before attributing the difference to Windows.

## Desktop rehearsal

A separate job packages a disposable x64 Local executable from the same revision. It uses a temporary Windows profile with a restricted access list and a local PostgreSQL instance. Windows-specific path checks and a loopback database launcher apply only to the temporary copy. It checks local startup, project scanning, model thumbnails, categories, guided Checks, feedback, shortcuts and restart in a Unicode path. Inspect the job log and the `windows-desktop` screenshots within three days. No executable or user data is published.

These tests run on Windows Server. Windows 11 desktop interaction, file pickers, installed Prop Dragon Desktop, Godot, Blender and hardware GPU rendering require separate tests.

## When to add a Windows 11 machine

Keep the beta on Windows Web until there is a Windows Desktop build. [Windows containers](https://learn.microsoft.com/en-us/virtualization/windowscontainers/quick-start/lift-shift-to-containers) lack an interactive desktop. For a real desktop session, [Windows 365 Business](https://www.microsoft.com/en-us/windows-365/faq) includes the OS in the subscription. If the team already has an eligible Visual Studio subscription, consider [Windows 11 Enterprise on Azure for dev/test](https://learn.microsoft.com/en-us/azure/virtual-machines/windows/client-images) and budget for the VM separately.

Before testing a Windows installer, replace the [Mac-only build](../desktop/build.mjs), bundle the right [PostgreSQL binaries and transport](../desktop/service.cjs), and verify [saved sessions](../desktop/session-store.cjs), file permissions, Godot and Blender discovery on Windows. Start with a clean x64 VM under a standard user. Test install, sign-in, window switching, reopening a project from a path containing spaces and non-ASCII characters, offline restart, upgrade and uninstall. Keep the project intact. Test hardware rendering separately on a GPU-capable machine.
