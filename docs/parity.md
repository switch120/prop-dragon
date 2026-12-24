# Review workflow parity

M1 records the baseline and supplies a snapshot utility. The new app still needs the behaviors below. Each row is a proposed acceptance test, not evidence of a passing implementation. Use the IDs in test names and migration reports. Work on disposable copies. Keep all original game data and captured output outside the repository.

## Evidence and fixtures

- **Library A** contains file-backed models, duplicate studies, embedded clips, gameplay motion, mixed audio and movies. Read its catalog guide, fitting guide, model inventory, sound guide and local review directory.
- **Library B** contains procedural objects, alternate skins, historical installs, direct code changes, audio edits and linked external sources. Read its model and sound guides, comparison recorder, installation tool, gameplay guide, local review directory and swap files.
- **Both** means repeat the check independently in each library. Use small original fixtures in public CI. Use the private libraries separately for acceptance. Never let a missing library silently count as a pass.
- Before a run, record the exact game revision, local modifications, review manifest digest, tool versions, renderer, hardware, and the counts for each record type. Capture all supported file content locally. Track unmaterialized or excluded records as gaps. An inventory alone cannot restore files.

## Import and continuity

| ID | Fixture and action | Required evidence |
| --- | --- | --- |
| M01 | Both. Capture ignored review state, import twice, restart and rescan. | Record IDs, decisions, versions, notes, links, flags, uploads, comparisons, pending work, license evidence, prior selections and swap targets agree with the source. A second import creates zero duplicates. |
| M02 | A. Supply cached previews and gameplay frames with no review database. | Previews remain available. Missing decisions stay unknown. No Keep, Replace or approval is inferred from a cache. |
| M03 | B. Import installed replacements and source-only changes. Remove one original from the disposable fixture. | The receipt preserves the assignment if present, matching views and provenance. Missing evidence is visible and repairable. A code change needs no fictitious upload. |
| M04 | B. Relink one renamed external source by hash and withhold another. | Only authorized locations are scanned. Unused items retain stable row references and comments even when fitted. Ambiguous matches await review. |
| M05 | Both. Interrupt import midway and resume from the same source. | Source hashes remain unchanged. Reconciliation lists every source row as imported, linked, conflicted or explicitly excluded. Interrupted copies cannot appear complete. |

## Discovery and review

| ID | Fixture and action | Required evidence |
| --- | --- | --- |
| D01 | A. Link duplicate model studies. B. Group a procedural object used in a hand, a pickup and a teammate animation. | Shared identity does not merge independent uses. Preserve both historical rows when discovering a third use. No new approval is inherited. |
| D02 | Both. Search descriptions, filenames, script paths, actions, credits and notes. Combine category, decision and provenance filters. Reload a deep link. | Current filters and selection survive. Previous and next navigate the filtered set. Follow links between a model and its sounds. |
| D03 | Both. Toggle Keep and Replace twice. Save a note and license proof. Change one row in two browsers. | Clear returns to undecided. Only the latest valid version saves. Conflicts preserve the draft. Follow-up lists include newly edited versions. CSV exports include relative paths, provenance and status. |
| D04 | Both. Change a shared source twice during rendering. Switch to a different project containing an identically named sound. | Only the latest relevant preview becomes current. No drafts, approvals or jobs cross project boundaries. Pinned projects continue and paused projects catch up. |

## Visuals, rigging and installation

| ID | Fixture and action | Required evidence |
| --- | --- | --- |
| V01 | Both. Orbit, pan, zoom and reset. Toggle skeleton and mesh. Select rest pose, alternate skin and a clip, then scrub, loop and change speed. | Track names, version, framing and overlay match the selected rig. Reduced motion starts paused. Assets without skeletons remain reviewable. |
| V02 | A. Inspect a gait transition. B. Inspect a first-person reload on a skin without embedded clips. | Game-driven captures remain distinct from embedded animation. Script references and repeatable actions survive. A rig or controller edit invalidates stale captures. |
| V03 | Both. Flag and unflag re-rig. Modify the fitted file in a copy. | Local, mixed, original, absent and unverified bindings are distinguishable. A hash mismatch invalidates evidence. Added sockets alone do not imply re-rigging. The flag changes no decision and places no order. |
| V04 | Both. Add two candidates, including a packed assembly. Remove the latest assignment while conversion runs. | Preserve original names, material paths, copies and source links. Only a current assignment can finish. Test the legacy 2 GB file boundary and long names. Unsafe archives cannot escape staging. |
| V05 | Both. Stage a static prop, then a dense mesh, a rig and a malformed input. Interrupt and resume. | Check bounds, pivot, normals, UVs, materials, triangle counts, image dimensions and map hashes. No silent simplification. Preserve original inputs for manual fitting. Isolate conversion from game writes, credentials and network. |
| V06 | Both. Compare original and fitted front and back views, zoom to actual size and inspect a gameplay view. | Angles switch together. Preserve original, prior and in-game evidence, including comparisons without a replacement decision. |
| V07 | Both. Review all affected uses, edit one input, then approve the stale candidate. Repeat with a valid candidate and undo it. | Refuse stale approvals. Show changed uses. Apply a fresh approval once, verify the game import and restore exact prior bytes. Preserve unrelated edits. A failed install leaves no partial changes. |
| V08 | Both. Archive, swap to a compatible target, restore, then try an incompatible target. | Archive preserves files. Restore reverses only an unchanged automatic mapping. Queue incompatible requests separately and allow cancellation. Protect active targets. Clearing a review never undoes a prior install. |

## Audio and discovery

| ID | Fixture and action | Required evidence |
| --- | --- | --- |
| A01 | Both. Filter music, effects, source, fallback and unused cues. Seek via waveform, repeat and inspect levels. A. Include a silent movie and one with sound. | Only the audible movie gets a row. Preserve sample format, timing, levels, provenance and credits. Waveform scaling leaves playback gain untouched. |
| A02 | A. Audition five linked cues as a sequence, motor pitch endpoints, weather alternatives, habitat mixes and film effects with score. | Each cue retains a separate decision. A new candidate affects only the selected cue. Preserve playback order, speed and mix balance. |
| A03 | B. Play a layered encounter and matched scene comparisons, then solo the selected clip. | Preserve original takes, cut points, timing, gains, pitch changes and layered sources. Backgrounds match between A and B. Reconstructed scenes are labeled. |
| A04 | Both. Attach, compare, unassign and reopen WAV, MP3, AIFF, FLAC and M4A samples. Include silence, duplicates, invalid headers, loops and oversized files. | Preserve source bytes. Test 64 MiB encoded, 128 MiB decoded, 10 minutes, one or two channels and 8–192 kHz at and beyond limits. Report conversion failures without installing anything. |
| A05 | Both. Use recorded search responses, roll alternatives, paste an ID, dislike, choose, undo and change a selection during a quota failure. | Preserve query history, source, creator, verification date, rejections, archived picks and checked versions. Manual and cached options still work. Unverified pasted licenses stay unverified. |
| A06 | Both. Request term suggestions with a stubbed provider and undo the terms. | Opening the catalog makes no paid discovery call. The search assistant excludes recordings and private review notes. Suggestions can fail without blocking manual selection. |

## Per-project handoff

1. Run the existing suites and save their results before migration. Map existing unit, rig and gameplay tests to the rows above. Report existing failures separately from regressions.
2. Rehearse on a disposable full copy, including current game files, host-local review directories and approved external media. Record each row's fixture, expected result, observed result, artifact digest and pass, fail or blocked verdict. Inspect visual and audio quality separately from automated checks.
3. Keep the original tools available. Pause edits for this project, finish outstanding transfers, capture the final changes and reconcile against the rehearsal. Resolve missing evidence and data conflicts before switching the active writer. Repeat independently for the second project.
4. Rehearse rollback to the old tools on a disposable copy. Preserve new decisions and do not overwrite changes made after cutover. Reopen both histories, verify file hashes and review the first new change before retiring either old workflow.
