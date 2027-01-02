# Sounds in Studio

Choose **Studio** in the left toolbar and select **Sound**, or open a sound under **Models** and choose **Open in Studio**. The selected game cue appears in A. Pick a candidate for B. The browser plays one preview at a time. The game and original recordings stay untouched.

## Attach a sound to a model

Select a model and open **Sounds** in its details pane. Search game cues and saved sounds, pick one and click its waveform to listen. Enter a trigger such as “Walk · left foot lands” or choose an existing animation name and click **Attach sound**. Leave the trigger blank for a general attachment. You can reuse a sound at different moments or on multiple models. **Shared references** lists suggestions based on common callers. Check each suggestion before linking it.

**New sound** opens the editor with the model selected in Studio. **Browse or record in Studio** opens discovery instead. After saving a take or picking a candidate, check the active title under **Use on model**, enter the trigger and choose **Attach sound**. **Save & attach** first copies an unsaved local file or starter recording into the project library. Matching, pitch and backing settings in the audition panel are previews only. **View model** returns to its list of attachments.

Links and saved audio stay in the local Studio library for your account and project. Use **Assets → Copy from Studio** and confirm to upload a separate copy with audio and notes to the selected Cloud project. Removing a take leaves independent uploads and version history intact. They do not change game files, wire up runtime events or publish to Community. Game cues are linked by ID with source path, version and available credit evidence. Changed or missing sources are flagged. **Edit context** changes a trigger. The × button detaches a link without deleting the sound. To delete a local copy, detach it from all models, select it under **Project** in Studio, choose **Remove saved copy** in candidate B and confirm. Download WAV files you want to keep separately.

## Make a private take

Open **New sound** to record, import or synthesize effects. The editor keeps unsaved takes in memory. You can close the dialog and reopen it during the same session. Save or download your edits before switching tools, leaving Studio, changing projects or reloading. The editor holds 24 takes or four minutes of source audio, whichever comes first.

- **Record** uses the default microphone. Choose **Find inputs** to list other devices. Browsers can hide names until you grant recording access. Only **Start recording** requests the microphone. Use localhost or HTTPS in a browser that supports recording. Watch the input meter and waveform as you record. The speakers stay silent. **Stop recording** releases the microphone and adds a take. Recording stops automatically after 60 seconds or when the remaining space runs out. Closing the dialog during capture discards the unfinished take.
- **Import** accepts one or more files by picker or drag and drop. Each file must be at most 20 MiB and 60 seconds long. Codec support depends on the browser.
- **Synthesize** creates a fresh take entirely offline. Pick Wood step, Gravel step, Soft impact, Pickup, Button, Laser or Whoosh, adjust pitch and length, then choose **Generate take**. Repeat for variations.

Select a take to name it and audition your edits. Drag the upper copper handle to set the start and the lower handle to set the end, or type the **In** and **Out** points in seconds. The waveform shows the source. Play previews the edited region with short fades at both ends. **Cut rumble** applies a 75 Hz high-pass filter. **Normalize** targets a peak of −3 dBFS with a maximum boost of 24 dB. Changing pitch also changes speed and duration. **Reset** restores the original region and settings.

**Make two variations** creates copies at −2 and +2 semitones. For **Slice footsteps**, leave about a quarter second of quiet between steps. The detector compares energy in 10 ms windows and looks for at least 90 ms of quiet between impacts. Check each slice by ear, especially in noisy recordings. Both tools keep the source take.

Each take card shows the duration after trimming and speed changes. In and Out refer to the source timeline. The editor reports the filename and duration when it requests a download. Check your downloads to confirm the file arrived.

**Download WAV** exports the edited take as mono, 48 kHz, 16-bit PCM. **Save to project** places the edited WAV in **Project** and selects it for B. **Save all** also adds the other takes. Identical saves with the same name and source type reuse a stored file. Other edits create new copies so existing links keep their audio. Local metadata includes a digest, the source type and any available import filename or synthesis settings. A digest does not establish ownership. Keep independent rights documentation.

## Find and audition

1. Start with the local library. Search by filename, title, tag, script path or recorded description. Use a category to narrow the results. A migrated profile may include 30 starter sounds. Fresh installations show editable recipes under **Starter**. Select one to open its settings in the editor.

   Click anywhere on a small waveform to listen from that position. Click again to seek or press Escape to stop. The comparison stays in place. To change A or B, click the row outside the waveform. Keyboard users can focus the waveform, use Space to play or stop, the arrow keys to seek in five-percent steps, or Home to restart.

   Small waveforms show the relative peak in each of 48 intervals. Each row scales to its own maximum. Use the RMS readout to compare levels. Starter thumbnails are computed during synthesis. Other visible rows decode locally, with two thumbnail jobs at a time. A generic audio icon means the browser could not decode the thumbnail or the file exceeded the size limit.

2. Choose **Add local sound folder** for purchased packs or personal recordings on the computer running the browser. The browser may describe the picker as an upload. The app reads selected files locally. Unsaved files stay in the current Studio session. Select a candidate and choose **Save to project** to keep a private copy. Confirm that the pack permits your intended use and local processing.
3. Choose **Find similar** to rank up to the first 60 filtered candidates against A. The score compares timbre, amplitude envelope, duration and attack. It is a relative audio match. It cannot determine artistic quality or licensing. Narrow a long list first. Decoding depends on browser codec support. The analysis preview accepts up to 20 MiB and three minutes, using 24 kHz mono. For full-quality playback use the original file in Assets.
4. Play A or B. **Raw** plays the decoded candidate. **Match** fits duration and approximate RMS level to A with edge fades and peak protection. **−2** and **+2** also change pitch in semitones. Review the resulting level if the limiter intervenes. Matching by RMS is approximate and perceived loudness can differ.
5. Choose an optional project cue under **Mix preview**. Both A and B start with that background at the same relative gain. The mix is a local reconstruction. It cannot reproduce the game engine’s dynamic routing, spatialization or live transitions.
6. Use **Export evidence** for a local JSON review record with the project inventory, current audition, available file digests, recorded credits, background and shortlisted Openverse references. Keep exported evidence private. It can include project paths, search terms, creator names and URLs. It contains no recordings. No approvals or installs occur.

## Commercial review

Check **Filter rights evidence** in the project list. A record states what the original manifest reports. No state grants permission. Expand **Source record** to see the available evidence. The pilot reads adjacent sound and music manifests and the two known fitting manifest formats under `tools/sound_review/`. It only reads expected metadata fields. It does not recover all previous review decisions or locate unrelated packs.

- **No record** means no supported source record was found. Check original project documentation and pack licenses.
- **Needs review** includes missing or unavailable sources, incomplete attribution, license conditions and detected file changes. A file digest is checked when that cue is decoded and a corresponding SHA-256 value exists. Opening one cue does not validate the rest of the project.
- **Recorded claims** means a license was recorded for each listed source. Confirm who uploaded it, what the license covers, credit requirements, any third-party rights, and whether edits and commercial distribution are permitted. Preserve independent evidence. A matching file hash alone proves no rights.

Evaluate use inside a game separately from including raw samples in an application bundle, hosting searchable content, redistributing files or using material for model training. Review the provider agreement for previews, downloads, analysis and caching. Avoid redistributing purchased packs. Keep public releases limited to assets with documented distribution permission.

## Optional Openverse discovery

This feature was made using Openverse. Openverse does not endorse or certify Prop Dragon. Search is manual. The API receives submitted search terms and filters. No hidden project context or sound files accompany the search. Use generic descriptions if a project is confidential.

The adapter searches the Openverse index for non-mature, CC0 1.0 Freesound recordings. It checks identifiers, source links and preview URLs. Use **Roll another page** to request more, up to 12 pages. Quotas and provider outages can interrupt search. Saved metadata, dismissals and recent terms stay in this browser, scoped to a project and cue version. A new cue version has its own shortlist. The original review tools remain available for legacy history.

Anonymous search works without credentials. For registered access, provide both `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` in the native profile’s `providers.env`, then restart the studio. Keep secrets out of source, frontend builds and support logs. No Freesound key is required. The app does not import credentials from a host keychain.

Freesound preview playback is off by default. If the operator has written permission covering the intended preview workflow, set `GAM_FREESOUND_PREVIEWS=approved` in the same file and restart the studio. The browser can then stream a matching preview from the provider on request. Shortlists contain metadata only. Source links open the provider’s site. No original downloads, automatic remote auditions or provider audio redistribution are implemented.

Consult the [Openverse terms](https://docs.openverse.org/terms_of_service), [Freesound portal terms](https://freesound.org/help/tos_web/) and [CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/) before commercial use. The recording license and access to the service are separate questions.
