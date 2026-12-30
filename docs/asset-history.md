# Automatic asset history on Desktop

**Design for review.** Desktop does not capture this history yet. The proposal keeps the game file as the working original. Open an asset and choose **History** to see what changed, compare revisions or recover a file. A project setting controls coverage and shows the estimated space before you enable it.

## A model changes

1. With history enabled, Desktop saves the first stable file in the background. The asset shows **Protected** only after that file is recoverable. The initial scan can be paused. Play and browsing stay available.
2. An artist exports the model twice during a save. Desktop waits for writes to settle and saves one revision if the final bytes differ. An unchanged file, a new tag, or a Godot reimport costs no new file space.
3. **History** shows the current game file and earlier revisions with timestamps, file sizes, previews, and changes to triangles, textures, bones and animations when available. Label or pin a revision. Compare two models at the same camera angle or audition sounds at matched volume.
4. **Save as…** recovers a separate file. **Restore to game…** previews the target and changes. After confirmation, preserve the current file, verify the original is still the one reviewed, then replace it atomically and record the restore as a new revision. Cancel if the source changed, storage is insufficient or the game is busy. Let the usual import service refresh a restored file.

A **local copy** is a separate working file for Studio when the original becomes unavailable. Keep this action in the asset’s secondary menu. **Save details only** covers organization without saving file bytes. Existing Cloud history covers versions explicitly synced there. Turning on local history never grants import trust or uploads anything.

## Storage choices

Start with automatic capture **off**. Offer **Selected assets**, **All models** and **Models and sounds**. Show the projected first save, actual bytes used, space remaining, pinned bytes and a list of skipped items. Recommend **3 GiB per Desktop profile shared across projects**, adjustable, with an independent **10 GiB minimum free disk space**. These are proposed settings.

For a catalog with 70 models and 282 sounds, a first save takes about 1,709 MiB after removing identical files. A median model is 23.6 MiB. The largest is 84.2 MiB. Counts below assume no other projects, enough free disk, and revisions distributed across assets. They exclude preview and index overhead.

| Total budget | Space left after first save | More median model revisions |
|---|---:|---:|
| 1 GiB | Short by 685 MiB | Select fewer files |
| 2 GiB | 339 MiB | 14 |
| 3 GiB | 1,363 MiB | 57 |
| 5 GiB | 3,411 MiB | 144 |

The first save is essential for files edited outside Desktop. By the time a watcher reports an overwrite, the previous bytes may already be gone. A lower-cost option is protecting just actively edited models. For example, the ten largest models in this sample total about 504 MiB.

- Count unique stored bytes once per profile, including pinned content, previews and temporary work. Reserve space before starting. Use a streaming Desktop store outside game folders so the current 64 MiB library transfer limit does not exclude larger models. Propose a 256 MiB individual limit with explicit exceptions.
- Keep the latest protected version of every tracked path. Keep up to ten earlier automatic revisions per asset for 30 days. Keep pins until unpinned, inside the budget. Prune superseded, unpinned versions oldest first when needed. Show the retention rules before enabling history and preview removals before lowering the budget.
- If protected files or the disk reserve leave too little space, pause new captures. Show **History paused** with the missing space and actions to free space or narrow coverage. Never delete originals, pins or the only protected version to make room. Switching off capture retains history until explicit removal. This local history shares the disk’s failure risk.

## Capture and verification

Use the existing catalog to identify changed files, then verify bytes independently. Start with self-contained GLB, WAV, OGG and MP3 files in registered local folders. Exclude engine caches, generated previews, scripts, symlinks, credentials and Quick Play copies. Keep a separate timeline for each project and path, even when files share content. Treat renames as moves only when identity is unambiguous.

- Wait for stable file metadata across two checks, then stream and hash through a verified file handle. Recheck the file, folder identity and active profile before committing the manifest. Retry on concurrent writes. Never consider an offline volume a mass deletion.
- Coalesce rapid edits, throttle while playing or importing, and reconcile on reopen. Display gaps where Desktop was closed or paused. Only the last observable file can be recovered after several offline edits.
- For deletions keep the last protected file available under **Missing originals**. For Git branch changes group the changes into a single event. Keep automatic capture independent of Cloud project switches and cancel pending work on profile changes.
- Test restart, interrupted captures, duplicates, source replacement, profile separation, missing drives, files over 64 MiB, full storage, pins, pruning, recovery and restore conflicts. Verify no game writes before a confirmed restore and no new imports from history storage.
