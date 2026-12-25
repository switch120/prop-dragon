# Project folders and storage pilot

## Desktop 0.11.1 and the [hosted web app](https://propdragon.aethercode.com/studio)

Private folders and Drive require separate owner access. A free Copper Cloud account does not grant folder access.

Use **New project** beside the project selector to create a project. The sync checkbox creates one private Prop Dragon folder and shares the project name across signed-in devices. It starts on for the web pilot and off on Desktop. You can connect an existing local project later by opening **Cloud folders → Prop Dragon → Create cloud folder**. Pick the project already shown on the other device to avoid creating a duplicate.

Desktop opens local folders first. **Add folder** registers a Godot folder. Existing catalog IDs, checks, native scans, Copper history and Studio takes stay with the original folder. Local paths and provider links stay on that device. Web opens cloud folders first. Browser Studio takes use browser storage.

## Move an asset between devices

1. Open **Cloud folder** from Studio or **Cloud folders → Prop Dragon** in Models. Drop one or more files onto the connected **Prop Dragon** row or anywhere inside the open Prop Dragon folder. A mint outline shows where the files will go. You can also select **Upload asset** for one or more files or **From Studio** for a saved item. Selecting the upload row copies its notes, editable data and any attached source media to the private folder. Save changes in Studio first. For individual catalog sounds or models, use the selected asset action.
2. Open the same project on the other device. Search by name or type. A GLB opens in the model viewer. Other assets open in a preview with **Import to Studio** and **Save local copy**. Studio items with embedded media also offer **Save source media**.
3. Import creates a separate item in the current folder’s local Studio library. Choose a model on that device. Local object IDs and attachments stay with the source project. Give a revised asset a new name before uploading. Cloud deletion requires confirmation and has no undo. Keep originals and independent backups.

Uploads run one file at a time. The folder shows a count and lists any failures by name. Existing files stay intact. Drop individual files, since folders and their contents are skipped as a batch. Google Drive and other linked sources are read-only.

**Save local copy** uses your browser’s download settings. If the system asks where to save the file, choose a destination and confirm **Save**. This step is separate from uploading.

| Type | Accepted inputs | What travels |
| --- | --- | --- |
| Model | Self-contained GLB 2.0 | Original model including embedded clips and bones |
| Sound | WAV, OGG, MP3, FLAC, M4A, .pdsound | Original audio, plus saved notes and provenance for Studio copies |
| Animation | MP4, MOV, WebM, .pdanimation, Perform JSON | Video reference or editable tracks, directions and cues. Studio copies include the attached video if present |
| Rig | PNG, JPEG, WebP, .pdrig, rig plan JSON | Image as a reference for a skeleton, or joint names, positions and hierarchy with an optional image |

Playback depends on device codecs. JSON must be a Prop Dragon rig-plan/1 or perform/1 export. It is converted to a Studio file for upload. Imported image references start with a biped template. Adjust the template and joints in Studio. Opening a raw video does not generate motion tracks.

## Automatic refresh

The visible app checks the private catalog about every 12–15 seconds with the folder open and about once a minute elsewhere. Returning to the app or reconnecting triggers a check. Hidden tabs pause polling. Failures back off, and **Refresh** is available immediately. The server compares the stored revision, plan and UTC month. An unchanged response returns no asset list. Catalog checks use API requests but no asset transfer quota. Only opening an asset downloads bytes. The app keeps current previews and local edits intact. Saving remains explicit, with no background uploads or automatic local deletions.

## Import from another provider

All third-party folders are read-only sources. Opening a model creates a preview. In **Modeling**, choose **Save local copy** to download the original GLB, or **Import to Prop Dragon…** to review the destination project and confirm the upload. These actions copy the source file. They do not bake viewer adjustments into it. Other files offer **Import to Studio**, **Save local copy** and, in the connected pilot, **Import to Prop Dragon** directly in the preview. Removing a link leaves the provider untouched.

- **Google Drive** on connected Desktop and the hosted site opens Google in the browser. No sync client is required. Google requests read access to all Drive files separately from sign-in. Browse folders and supported files in My Drive. The open listing checks for changes roughly every 30 seconds while visible. The app requests file contents only when you select an asset. Linking saves a folder ID and label on the device. Disconnect clears the app session. Reconnect after restarting or after up to an hour. Google account settings manage the grant itself.
- **Synced folder** (called **Linked folders → Link a folder** in offline editions) uses the file picker for synced Google Drive, Dropbox, OneDrive, iCloud Drive or other folders on any edition. Choose a trusted folder with 1–500 supported assets including subfolders. The system picker supplies a snapshot. The browser may describe the selection as an upload. Opening an online-only file may hydrate it through the sync client. Select the folder again after restarting or when its contents change.
- Standalone HTML and Local have no Prop Dragon account connection. Local project registration remains separate from downloading a copy. Native tools need a registered project.

## Pilot limits

Use trusted files. Models, video and Studio files are limited to 64 MiB each, audio and images to 20 MiB, and JSON or Studio metadata to 2 MiB. The pilot supports 40 cloud projects and a 32,000-byte catalog per owner. The catalog can fill before the byte allowance. Temporary model previews have a separate per-folder limit of 50 files or 128 MiB. Reloading clears previews. No asset is published or made reusable by saving it.

The following allowances are configured in the [service](../infra/community/folders.cjs). Access is restricted to the invited owner. Storage is shared across projects. Transfer counters reset each UTC calendar month. Starting an upload reserves the whole file and one operation. Downloads use one operation per 3 MiB part. Interrupted uploads consume space until deleted. Transfer reservations are separate from AI credits.

| Membership | Stored | Monthly upload | Monthly download | Transfer operations per month |
| --- | ---: | ---: | ---: | ---: |
| Community | 256 MiB | 1 GiB | 1 GiB | 200 |
| Creator | 5 GiB | 10 GiB | 10 GiB | 2,000 |
| Workshop | 20 GiB | 40 GiB | 40 GiB | 8,000 |
| Studio | 50 GiB | 100 GiB | 100 GiB | 20,000 |

At [Northern Virginia S3 Standard rates](https://aws.amazon.com/s3/pricing/), 256 MiB stored for a month costs about $0.006. The pilot encodes file parts in base64 over the API. A 1 GiB download sends roughly 1.33 GiB before HTTP overhead, about $0.12 at [$0.09 per GB](https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AWSDataTransfer/current/us-east-1/index.json) after shared allowances. Requests, compute, metadata, logs and taxes are separate. See [pilot operations](../infra/pilot/README.md) before changing eligibility.
