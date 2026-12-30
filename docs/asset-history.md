# Automatic asset history on Desktop

Open a registered Godot project and choose **History** beside **Asset library**. On narrower windows use the clock button. History starts off. Switching on history never grants permission to run the project or syncs files to Cloud.

## Choose what to protect

- **One asset** — inspect a model or sound, open **History** and turn on tracking. You can also use switches in the searchable project list. The first switch moves an inactive project to **Selected assets**.
- **All models** — select this scope and choose **Apply coverage**. This includes future GLB models.
- **Entire project** — choose **Entire project · Models and sounds** and **Apply coverage**. This protects the catalog’s GLB, WAV, OGG and MP3 files, including new files. Exclude individual paths with their switches. Applying a new all-model or entire-project scope resets individual choices.
- **Pause** holds capture for this project across restarts. **Off** stops tracking and retains saved versions under the retention policy. Project switching does not transfer someone else’s history or stop watching other enabled projects.

The project library indexes regular files up to 256 MiB. The history service skips links, hidden folders, nested projects, scripts, engine caches and generated previews. A separate texture or other dependency outside a GLB is outside that file’s history. A project-wide selection covers supported assets, not the whole repository.

The first stable file becomes recoverable when it shows **Protected**. Desktop checks the local catalog while the app is running and waits for two stable observations before recording changes. Play and imports take priority. Multiple quick exports can collapse to one version. Desktop can only save the file it sees when you reopen or resume. A tag, timestamp change or engine reimport alone adds no revision. After a rename, check both paths under History. The original remains under **Missing originals**.

## Review and recover

Choose an asset and open **Preview** or **Compare with…**, then choose a second version. Model previews share camera movement. Sound versions have separate playback. You can add a label or pin a version to keep it. Labels alone do not extend retention.

**Save as…** recovers a new file outside registered game folders and the Desktop profile. Use it when the original is missing. **Restore to game…** shows a native confirmation with the path and selected revision. Finish any game or import first. Desktop saves the current original before replacing it, checks for a concurrent edit, verifies the saved bytes, and records the restore as a new version. If the original changes during confirmation, reopen History and review it again.

A separate local library copy remains an optional standalone file for Studio. Saving details only records organization and review metadata. Neither action enables automatic history. Cloud version history remains separate.

## Storage

The default **3 GiB** limit covers the unique file content stored by this Desktop profile across projects. Choose a whole number from **1 to 100 GiB** and **Apply limit**. Desktop previews any required removals before lowering the limit. If the limit cannot hold all latest files and pins, choose a larger limit or clear unneeded history.

Desktop checks for at least **10 GiB free** after a capture. If space runs short, automatic capture waits and retries. No space is preallocated. Identical files share bytes within a profile while keeping separate timelines. Large files can use independent copy-on-write clones on macOS, so the logical file sizes can exceed the physical space newly used. A small private index stores labels, timestamps and model details.

The latest version of each asset stays available. Desktop keeps up to ten earlier unpinned versions per asset for up to 30 days, removing older versions sooner if space is needed. Pins count against the limit and stay until unpinned. To free space, switch off tracking for an asset, remove any pins and choose **Clear saved history…**. Confirm the asset in the native dialog. This permanently removes only that asset’s local timeline. Shared bytes remain while another timeline references them.

Keep a separate backup for disk failure. Local history is stored on the same Mac.
