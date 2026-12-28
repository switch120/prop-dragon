# Copper releases

**Roadmap · 27 December 2026.** Give makers one Copper version to recognize, one set of release notes and one project they can try. The names below are working examples. No launch date or live entitlement is set.

## One version for the suite

Use **Copper 1.0** for the first supported suite. **Copper 1.1** could improve an existing workflow. Reserve **Copper 2.0** for a substantial change in what a maker can accomplish. Keep the Prop Dragon app version separate so a Desktop update alone never implies a new Copper release.

Ship the combination we tested. Each specialist can improve independently. Carry forward unchanged components and leave unfinished work out. Keep a private record of the exact model revisions, external providers, tools, settings and compatible Web Studio and Desktop builds behind each version. Use that record to reproduce a result or restore the previous version.

Name a specialist in the notes when its contribution matters. Explain whether the improvement came from a trained model, a geometry rule, a provider change or a better editing tool. Keep research clearly labeled until someone can use it in the supported product. Ship urgent repairs to affected users immediately and record routine fixes in the changelog.

## Specialist review for each suite release

Review Copper Labs candidates before every preview. Record **included**, **carried forward** or **research only** for each specialist under consideration. A lab experiment can inform a tool or a recommendation without shipping its weights. Identify the implementation that actually produced the result.

In the private release record, pair each decision with the artifact digest and version, where it runs, supported clients, baseline, held-out evaluation, failure examples, fallback and rollback version. Verify the installed client uses the selected implementation and behaves safely if the specialist is unavailable. Keep private examples, training data and unqualified weights out of release packages.

For motion, review performance and playback fidelity separately. Compare the same controller inputs in a disposable project, including changes in speed, interrupted actions, hand placement, external cues and material bindings. Check render cost on the intended hardware. A faster replay with broken transitions remains a research result. Before enabling a learned recommendation, compare missed regressions against a simple rule on unfamiliar rigs and games.

## One release cycle

| When | Product and evidence | Weekly and Founding Creators |
| --- | --- | --- |
| Before preview | Choose one task. Run the current version and the candidate on the same inputs. For a new capability, compare with manual work. Verify the export in Godot. Check rights, privacy, costs and rollback. | Prepare one cleared sample, a before-and-after clip and a [creator challenge](founding-creators.md#copper-release-challenges). Keep drafts private until approved. |
| Preview opens | Offer the tested suite to Workshop and Studio for [14 days](memberships.md#copper-early-access). Show dates, supported clients, usage costs, known limits and how to switch back. | In the next approved [Weekly issue](newsletter.md#copper-release-issues), show the change and give everyone a useful exercise. Eligible creators can compare both versions. |
| During preview | Track failed exports, corrections, time to a usable result and actual hosted cost. Recheck the release candidate after fixes. | Collect voluntary feedback. Ask permission separately for any quote, clip or project. |
| After 14 days | Review the evidence and obtain release approval. Confirm availability on each supported client. If blocked, close the preview, keep the previous version available and update the status. | Once available, publish the notes and sample together. Invite the remaining approved creators to try the challenge. Get permission before featuring their work in Weekly. |
| Two weeks after general release | Review repeat use, what makers kept, costs and regressions. Decide what needs another pass. | Share a useful fix or a creator’s technique. Record unanswered questions for the next cycle. |

## What goes in the release notes

Start with the task and a link to the editable sample. For each meaningful change, show the old behavior, the new result, how we checked it and one limitation. Include availability, credit changes and a route for reporting problems. Keep the full record on one release page linked from Studio, Weekly and the creator brief.

**Illustration only · Copper 1.1 · Press E to open.** Show a maker taking a solid treasure chest into Godot, opening the lid and changing the swing angle. Under **Anatomy**, show whether the handle stays with the lid. Under **Editing**, show how to correct a misplaced pivot. Report manual fixes and end-to-end time. A correct lid selection alone cannot establish that the chest opens successfully.

## Local specialist preview

Keep the private suite ledger in Copper Labs. Each release has a unique suite ID, a runtime package digest, an interface version, feature-level decisions, implementation kind, component version, evidence and fallback. A carried-forward feature must retain its artifact identity. Compare a run receipt with the corresponding private manifest and the tested Desktop revision. The receipt includes the runner and image identities independently of the suite. A Desktop rebuild alone does not advance a Copper version.

Gameplay owns game-specific scenarios and learned input suggestions. Optimize owns test priorities and future measured cost models. Perform studies motion, contacts and event timing. Engine observations and reviewed rules remain distinct from trained weights. Prop Dragon owns the editor, basic inspection, file identity, explicit run controls and process isolation. The editor can work without a suite and rejects an unrecognized artifact. The installed local preview does not enable a cloud service or publish a specialist.

The first two private revisions exercise this separation. The practice adapter changed in the second revision. The input classifier and optimization rules stayed fixed. Anatomy and Perform weights are still research only.
