# Private reference snapshots

Use this host-side Python 3.11+ utility to capture **selected files** before a migration. It needs only the standard library. No game, renderer, database or cloud service starts. A reference snapshot is not a full project backup. Keep independent backups of the complete projects, databases, assets, archives, ignored review folders and any external source directories.

## Capture

Pause writers and finish uploads first. Work in a private directory outside the app repository and game. Use physical paths without links. The parent of each output must already exist. Every output directory must be new.

```sh
umask 077
mkdir -p "$HOME/review-backups"
python3 -B tools/snapshots/snapshot.py capture \
  --project "$GAME" \
  --include .asset-review \
  --include catalog_swaps \
  --index assets \
  --output "$HOME/review-backups/reference-01"
```

The tool always copies `project.godot`. Repeat `--include` for each available file or folder relative to the game. For a separate model review folder select the actual catalog, review records, replacement copies, unused-source list, installed receipts, progress, before/after views, original evidence, gameplay captures, backups and sounds. Include pending and checked versions, audio comparisons, edit manifests, discovery history and license evidence. Capture reviewed scripts and scenes for reference. Pick the folders that exist in this project. A missing selection fails capture.

- `--index assets` records hashes and sizes without copying content. To capture the content instead, use `--include assets`. Do not overlap selections.
- `--external library="$MEDIA"` copies allowed files from one explicitly approved, dedicated directory outside the game. Use distinct short lowercase labels. The tool never follows source references in JSON or scans the desktop on its own.
- On a Mac, add `--clone` to capture or restore on the same APFS volume. Files at least 1 MiB use copy-on-write clones. A failed clone aborts the command. Smaller files and normal mode use independent byte copies. Space consumption can grow as files change. Same-volume clones cannot protect against a failed disk.
- Use only trusted directories that you control. The tool rejects links, special files, traversal, overlapping inputs and existing outputs. It includes a limited set of project, review, audio and visual formats. It filters common secret files, saves, caches and logs and stops on likely credentials in selected text. This cannot detect all sensitive content. Review notes, paths inside records, binary metadata and skipped filenames may still be private. Keep all outputs offline. Preserve excluded archives and unknown formats separately under the same access controls.

## Verify and rehearse a restore

```sh
python3 -B tools/snapshots/snapshot.py verify "$HOME/review-backups/reference-01"
python3 -B tools/snapshots/snapshot.py restore "$HOME/review-backups/reference-01" \
  --output "$HOME/review-backups/rehearsal-01"
```

Inspect `manifest.json` before relying on any capture. Schema 1 lists each file's root, relative path, size, SHA-256 digest and `materialized` flag. Compare skipped paths with the private parity checklist. An indexed file is absent from restored output. Verify checks the manifest and stored bytes only. Preserve `manifest.sha256` independently for a later comparison. Checksums detect accidental changes and do not authenticate the author.

Restore creates a new `project/` folder plus one folder per external label and verifies copied bytes. Use it for offline comparison only. It does not reconstruct a working installation, apply database migrations, update a live checkout, recover external paths or restore original permissions. Never open a partial restoration as a game. A failed command can leave a partial output. Treat it as invalid, resolve the reported error and retry with a fresh name.

## Test the tool

Run from the repository root. The only bind mount contains the tool and synthetic tests.

```sh
docker run --rm --network none --read-only --user 65532:65532 --cap-drop ALL \
  --tmpfs /tmp:rw,mode=1777,size=64m -v "$PWD/tools/snapshots:/tests:ro" \
  python:3.12-slim python -B -m unittest discover -s /tests -v
```

Exercise the optional APFS path separately on an Apple Silicon Mac with a disposable sample over 1 MiB. Follow [the parity checklist](parity.md) to reconcile the results before replacing a review tool.
