# Local and Cloud projects

Use **New project** beside the project selector. Signed-in Web Studio creates Cloud projects. Connected Desktop also offers Local projects, with no project count limit. Standalone editions keep work on the device. In **Models → Asset library**, browse the models and sounds in your connected folder immediately. **Manage** opens the full list, including other saved project files. A single row can show both **Game folder** and **Local copy** or **Cloud copy**. Scanning a game does not duplicate its files.

| Project | Where it opens | How assets get there |
| --- | --- | --- |
| Local | This Desktop profile | Connect a game folder, save in Studio or explicitly copy files |
| Cloud | Web Studio and connected Desktop under the same account | Save a model or rig, import a copy or select existing game assets |

## Existing work

- **Project settings → Move to Cloud** copies the displayed details and saved Foundation recipe. The project keeps its ID and local folder connections. Existing Local files need an explicit **Keep in cloud**. Editing their tags alone leaves the file on the device.
- **Add Godot root** connects a read-only local folder. The game remains authoritative. Each device remembers its own links. Project names alone never identify a match. A web folder selection may need to be repeated after reload.
- Existing member projects stay accessible even above the new plan limit. Earlier owner pilot folders remain independent. Open the previous folder in **Sources** to preview or copy individual files or all completed files. Repeating a copy skips already imported file IDs. A copy uses project storage and leaves the original in the previous folder. Older clients and services retain the separate folder controls.
- Keep independent backups of editable sources. Clearing browser or profile storage can remove Local projects, pending changes, links and cached files.

## Share a catalog or a file

1. Choose **Asset library → Manage**. Open an original or use **Save details or copy…** for one item. For multiple items, use **Select originals…**. A search or collection filter limits the choices. Nothing starts checked.
2. Check the destination, select the originals, and review the byte total. **Save details only** keeps metadata and previews on this device. For Cloud projects, **Sync details only** sends the selected details to the private project. Neither action adds a file copy. **Copy files to this device** or **Copy files to Cloud** also saves independent files. Later edits in the game do not replace saved copies. You can browse the connected game without saving anything. Game folder paths, scripts, scenes, Git data and editor caches stay on the device.
3. Use **Save details** for tags, collections, a review decision and notes for Copper. The Map tag suggests **Maps** in Models. A personal category override on this device takes priority and leaves the shared tags intact. Copper can use project details and a short summary of catalog entries when you ask for help. The Feedback queue, optimization comparisons and local working drafts remain separate.
4. **Import files** asks before saving copies. **Copy from Studio** brings an existing take into the project. New model and rig saves in a Cloud project queue automatically. Sound and animation saves stay in Studio on this device. Confirm the separate Cloud copy to upload media and notes now or on reconnect. Deleting the original leaves that separate copy and any version history intact. **Open asset** and Drive previews are temporary until you import or save. My Creations retains its own editable model history.
5. Use **New version** for a replacement of the same type. **Version history → Restore as new version** keeps the later revisions. This never writes back into a game or Drive folder.

| Type | Accepted inputs | What travels |
| --- | --- | --- |
| Model | Self-contained GLB 2.0 | Original model including embedded clips and bones |
| Sound | WAV, OGG, MP3, FLAC, M4A, .pdsound | Original audio, plus saved notes and provenance for Studio copies |
| Animation | MP4, MOV, WebM, .pdanimation, Perform JSON | Video reference or editable tracks, directions and cues. Studio copies include the attached video if present |
| Blender source | .blend | Downloadable source, opened outside Studio |
| Rig | PNG, JPEG, WebP, .pdrig, rig plan JSON | Image as a reference for a skeleton, or joint names, positions and hierarchy with an optional image |

Playback depends on device codecs. JSON must be a Prop Dragon rig-plan/1 or perform/1 export. It is converted to a Studio file for upload. Imported image references start with a biped template. Adjust the template and joints in Studio. Opening a raw video does not generate motion tracks.

## Google Drive and other sources

Open **Google Drive** in the project sources or Studio. Connecting requires separate read access to Google Drive. The full-window browser starts in My Drive or a linked folder. Browse, filter by asset type, search names and paths or choose **Scan subfolders**. Scanning reads listings, follows pagination and can be stopped. Select a file to fetch its contents. Preview GLBs, audio, videos, pictures, rigs and Studio data. Inspect Blender source separately in Blender.

Choose a project in **Import destination**, then **Import to Local** or **Import to Cloud**. Local project destinations require Desktop. **Save local copy** downloads the source on either surface. A link records the folder ID and label on this device. Disconnect ends the app session. Reconnect after restarting or after the short-lived Google grant expires. Drive originals stay unchanged.

**Link a folder** uses the device picker for Google Drive, Dropbox, OneDrive, iCloud Drive or another synced directory. Choose a trusted folder with 1–500 supported assets. Reselect to refresh its snapshot. Offline editions require this approach for external providers.

## Sync and storage

**Live** means this device is listening for Cloud changes. After a save finishes, other signed-in devices check the latest version. Visible projects also check about every ten minutes, or every 45 seconds while live updates are disconnected. Reopening a project, returning to a tab and reconnecting trigger immediate checks. Click the sync status inside **Assets** to refresh. Previously opened project metadata and downloaded files use local storage. While offline, save asset edits in the open project. Keep the profile intact until sync finishes. Sign-in, a fresh web launch, cloud project creation and cloud history require a connection.

**Resolve changes** lets you keep your version on top of the other revision or use the latest cloud version and keep a recovered draft locally. A pending asset can be paused and resumed separately. Open storage usage to check your allowance and clear cached downloads. The latter keeps drafts and online versions. Deleting a project in settings permanently removes its private versions and frees the corresponding storage. Independent downloads, provider files, My Creations and connected Godot folders stay intact.

| Plan | Cloud projects | Private project storage | Monthly transfer each way |
| --- | ---: | ---: | ---: |
| Community | 2 | 256 MiB | 1 GiB |
| Creator | 10 | 5 GiB | 10 GiB |
| Workshop | 30 | 20 GiB | 40 GiB |
| Studio | Unlimited | 50 GiB | 100 GiB |

Storage includes project file blocks, incomplete uploads and catalog versions across projects. Transfers reset monthly in UTC. Files are limited to 64 MiB. Raw audio and images are limited to 20 MiB, Studio metadata and supported JSON to 2 MiB. Private sync uses no Agent or Render credits. Asking Copper or enabling AI organization has [separate costs](usage.md). Sync grants no Community publication or reuse rights.

See [Foundations](foundations.md) for creating a game locally and [service setup](../infra/starter/README.md) for the server changes required by this client.
