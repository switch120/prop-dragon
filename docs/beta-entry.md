# First visit and signed-out review

Run this pass before revealing the rest of the script to a simulated newcomer. Give each worker one row and a fresh session at [the public homepage](https://propdragon.app/). Record their first choice, visible evidence, dead ends and words they searched for. Stop at the form or sign-in page. Never submit, authenticate, download an installer, join a list or open checkout in this pass.

## Prompts for independent workers

| ID | Starting perspective | Prompt |
| --- | --- | --- |
| E1 | Curious player, phone width | You have never made a game. What would you be able to make on your first evening? Where would you start? Where could you learn more without joining? |
| E2 | Godot hobbyist, laptop | Find out how to start a playable game, open a project later and take a copy back to Godot. Which steps require an installed app or another provider? |
| E3 | Solo developer, small screen | You want a second game. What would that cost, when would you be charged and what would remain free? What does the yearly offer mean? Stop before signing in. |
| E4 | Interested visitor without an invitation | Find the place to ask to join. Avoid all marketing. Explain what would happen after sending and whether this gives immediate access. Leave the form blank. |
| E5 | Invited keyboard user | Find the time limit for entering an emailed code, how to use a password instead, where to save it and where to get help. Return to the overview. Do not enter any account details. |

Record an unassisted outcome before giving a hint. If a worker reaches the wrong surface twice or has no new evidence after three actions, record the screen and what they expected next. Offer one hint from the next section. Keep assisted outcomes separate from independent completion. The automated checks below locate known controls, so they cannot score independent discovery.

## Coordinator notes and repeatable checks

| ID | What to check | What requires judgment |
| --- | --- | --- |
| E1 | Check the opening artwork, invite notice and visibility of Watch the jump and Request access before scrolling. Activate Watch the jump and verify the Star Chase player draws and receives focus. Open Studio tour from Features (from the hero on older builds). Check that it starts with a game, cycle through all six slides with arrows, close with Escape and verify focus returns. Check Desktop availability. | Count scenes that demonstrate starting, playing or exporting a game. Distinguish a source build from the invite-only connected Mac app. |
| E2 | Follow All features. Try game-making language and technical terms. Record the returned topic count. Check a zero-result state, clear search and return. | Read the first matching result. A search hit for “play” can be animation playback. An actual answer should explain steps and supported editions. |
| E3 | Read the four cards with each billing cycle active. Compare credits, project counts, storage, monthly equivalent, annual total and intended destination against [the catalog](../shared/memberships.json). Expand examples and inspect the Creator card alone. | Can the visitor tell payments are paused at the moment of choosing? Can they estimate the cost of a task, and tell whether local work uses credits? |
| E4 | Follow Request access twice. Check focus on the explanation, request context on Aethercode, an email-only request and an optional unchecked Weekly control and keyboard order through the submit button. | Does a visitor expect to wait for human approval? Can someone reaching sign-in first find the request page? |
| E5 | Open the signed-out Creator annual URL, inspect the selected plan, email instructions, password-manager help and support. Return via Explore Prop Dragon. Re-enter via Open Web Studio and check that no stale plan is shown. | Observe the default sign-in method's visual emphasis and the path back to access. Code delivery, identity-provider screens and third-party vault behavior need separate private tests. |

## Run the public browser checks

Use the project's Playwright test environment with the matching browsers installed. The script takes a live snapshot of the public sites. It requires network access. A local checkout can be ahead of public pricing, so compare release versions before diagnosing differences.

```sh
export NODE_PATH="$PWD/.local/beta-deps/node_modules"
export SHOTS="$PWD/.local/entry-audit/$(date -u +%Y%m%dT%H%M%SZ)"
for engine in chromium firefox webkit; do
  PD_BROWSER="$engine" node preview/beta-entry.cjs || exit 1
done
```

To test a local candidate, set PD_BETA_SITE to the absolute path of the companion site’s built dist/web/browser directory and PD_BETA_HTML to the matching pilot file. The public Aethercode request page is still read by GET. Require a playable first slide, useful first-game, upgrade, password and invitation answers, help on no match, pause notices within each paid card and a request link on sign-in. Repeat without either override after publication.

For installed Brave, use a separate output directory and supply `PW_CHROMIUM` with its executable path. This still records the engine as Chromium. Give each parallel run a unique directory. The public pass belongs outside offline fixture runs.

The runner creates a fresh context per width, blocks service workers and declines downloads. It allows only GET requests to the two public origins. It never fills a live form, activates sign-in, or enters a payment flow. Each engine writes `entry-ENGINE-report.json` with checks, warnings, blocked requests, JavaScript errors and viewport measurements, plus PNGs named by engine, width and screen. Investigate any nonzero exit. Inspect warnings separately even after a pass. Keep dated reports locally, with actual engine version and OS. A viewport is a layout test. Real touch, assistive technology, Safari, device keyboards and password vaults remain separate checks.

## Keyboard comparison on macOS

WebKit runs the same keys on unstyled HTML before visiting either page. Inspect plainControls, formTabs and helpTab alongside the Option+Tab traces. When plain Tab leaves the same control types on both pages, require Option+Tab to reach Weekly, the request button and sign-in help in order. A difference from the plain controls remains a warning. Failure to reach a control is a failed check. [Apple’s keyboard guide](https://support.apple.com/guide/safari/keyboard-shortcuts-and-gestures-cpsh003/mac) explains the alternative setting. Keep a separate Safari pass with both keyboard configurations.

## Historical baseline before these changes · 26 December 2026

Brave using Chromium 159, Firefox 153 and WebKit 26.5 passed five scenarios at both 390 × 844 and 1440 × 900 on macOS. No blocked requests, uncaught page errors or horizontal page overflow occurred during the final runs. The six browser contexts represent scripted checks. Usability findings below are observations and hypotheses for the next unassisted pass.

1. **Show the first playable result.** The hero makes the pitch and both actions fit above the fold. The tour shows a model, starter library, rig, motion and sound. None shows a game being started, played or exported. Searching the twelve-topic guide for “new game”, “start a game” or “make a game” returns zero. Add a short first-game route to the tour and guide. Confirm the visitor can name a first action and how to keep their work.
2. **Repeat the beta terms at the choice.** At 390 pixels, when Creator is at the top of the viewport, the annual price and Choose Creator remain prominent while the payment warning has scrolled away. Consider “Preview Creator” and “No payment during beta” on each paid card. The next page correctly remembers Creator annual. “Upgrade” also returns no topics in guide search.
3. **Give uninvited visitors a way out of sign-in.** Google gets the strongest color even though invite instructions describe email first. The bottom overview link is below the first phone screen. There is no direct request link on sign-in. Test an email-first arrangement and a visible “Need an invitation? Request access” link. The request form itself clearly identifies the product and keeps Weekly optional.
4. **Record keyboard settings.** In this WebKit environment, Tab skipped checkboxes and links. Option+Tab reached the adult checkbox, Weekly, the submit control and sign-in help. Chromium and Firefox reached these with plain Tab. Retest with native Safari keyboard navigation both ways before assigning this behavior to the app.
