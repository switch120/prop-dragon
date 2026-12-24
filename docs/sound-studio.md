# Sound Studio

Choose **Sound Studio** in the top bar, or open a sound under **Assets** and choose **Find alternatives in Sound Studio**. The selected project cue appears in A. Pick a candidate for B. The browser plays one preview at a time. The game and original recordings stay untouched.

## Make a private take

Open **Add sound** to record, import or synthesize effects. The browser keeps your takes in memory. You can close the dialog and reopen it during the same session. **Download WAV** saves a copy you can keep after leaving Sound Studio, switching projects or reloading the page. The editor holds 24 takes or four minutes of source audio, whichever comes first.

- **Record** uses the default microphone. Choose **Find inputs** to list other devices. Browsers can hide names until you grant recording access. Only **Start recording** requests the microphone. Use localhost or HTTPS in a browser that supports recording. Watch the input meter and waveform as you record. The speakers stay silent. **Stop recording** releases the microphone and adds a take. Recording stops automatically after 60 seconds or when the remaining space runs out. Closing the dialog during capture discards the unfinished take.
- **Import** accepts one or more files by picker or drag and drop. Each file must be at most 20 MiB and 60 seconds long. Codec support depends on the browser.
- **Synthesize** creates a fresh take entirely offline. Pick Wood step, Gravel step, Soft impact, Pickup, Button, Laser or Whoosh, adjust pitch and length, then choose **Generate take**. Repeat for variations.

Select a take to name it and audition your edits. Drag the upper copper handle to set the start and the lower handle to set the end, or type the **In** and **Out** points in seconds. The waveform shows the source. Play previews the edited region with short fades at both ends. **Cut rumble** applies a 75 Hz high-pass filter. **Normalize** targets a peak of −3 dBFS with a maximum boost of 24 dB. Changing pitch also changes speed and duration. **Reset** restores the original region and settings.

**Make two variations** creates copies at −2 and +2 semitones. For **Slice footsteps**, leave about a quarter second of quiet between steps. The detector compares energy in 10 ms windows and looks for at least 90 ms of quiet between impacts. Check each slice by ear, especially in noisy recordings. Both tools keep the source take.

**Download WAV** exports the edited take as mono, 48 kHz, 16-bit PCM. **Send to Studio** places a copy in **Local** and selects it for B. **Send all** also adds the other takes. Sending the same take again updates that entry. Removing a draft leaves its last sent copy in Local. Audio stays in this browser. Sending to Studio does not write game files, upload audio or search Openverse.

## Find and audition

1. Start with the local library. Search by filename, title, tag, script path or recorded description. Use a category to narrow the results. The starter worker synthesizes 30 original WAVs across footsteps, foley, impacts, interface, sci-fi and ambience. It uses no third-party recordings.

   Click anywhere on a small waveform to listen from that position. Click again to seek or press Escape to stop. The comparison stays in place. To change A or B, click the row outside the waveform. Keyboard users can focus the waveform, use Space to play or stop, the arrow keys to seek in five-percent steps, or Home to restart.

   Small waveforms show the relative peak in each of 48 intervals. Each row scales to its own maximum. Use the RMS readout to compare levels. Starter thumbnails are computed during synthesis. Other visible rows decode locally, with two thumbnail jobs at a time. A generic audio icon means the browser could not decode the thumbnail or the file exceeded the size limit.

2. Choose **Add local sound folder** for purchased packs or personal recordings on the computer running the browser. Files stay in the current Sound Studio session. The browser may describe the picker as an upload. The app reads selected files locally. Re-select them after switching projects or leaving the studio. Confirm that the pack permits your intended use and local processing.
3. Choose **Find similar** to rank up to the first 60 filtered candidates against A. The score compares timbre, amplitude envelope, duration and attack. It is a relative audio match. It cannot determine artistic quality or licensing. Narrow a long list first. Decoding depends on browser codec support. The analysis preview accepts up to 20 MiB and three minutes, using 24 kHz mono. For full-quality playback use the original file in Assets.
4. Play A or B. **Raw** plays the decoded candidate. **Match** fits duration and approximate RMS level to A with edge fades and peak protection. **−2** and **+2** also change pitch in semitones. Review the resulting level if the limiter intervenes. Matching by RMS is approximate and perceived loudness can differ.
5. Choose an optional project cue under **Mix preview**. Both A and B start with that background at the same relative gain. The mix is a local reconstruction. It cannot reproduce the game engine’s dynamic routing, spatialization or live transitions.
6. Use **Export evidence** for a local JSON review record with the project inventory, current audition, available file digests, recorded credits, background and shortlisted Openverse references. Keep exported evidence private. It can include project paths, search terms, creator names and URLs. It contains no recordings. No approvals or installs occur.

## Commercial review

Check **Filter rights evidence** in the project list. A record states what the original manifest reports. No state grants permission. Expand **Source record** to see the available evidence. The pilot reads adjacent sound and music manifests and the two known fitting manifest formats under `tools/sound_review/`. It only reads expected metadata fields. It does not recover all previous review decisions or locate unrelated packs.

- **No record** means no supported source record was found. Check original project documentation and pack licenses.
- **Needs review** includes missing or unavailable sources, incomplete attribution, license conditions and detected file changes. A file digest is checked when that cue is decoded and a corresponding SHA-256 value exists. Opening one cue does not validate the rest of the project.
- **Recorded claims** means a license was recorded for each listed source. Confirm who uploaded it, what the license covers, credit requirements, any third-party rights, and whether edits and commercial distribution are permitted. Preserve independent evidence. A matching file hash alone proves no rights.

Evaluate use inside a game separately from including raw samples in a Docker image, hosting searchable content, redistributing files or using material for model training. Review the provider agreement for previews, downloads, analysis and caching. Avoid redistributing purchased packs. Keep public releases limited to assets with documented distribution permission.

## Optional Openverse discovery

This feature was made using Openverse. Openverse does not endorse or certify Prop Dragon. Search is manual. The API receives submitted search terms and filters. No hidden project context or sound files accompany the search. Use generic descriptions if a project is confidential.

The adapter searches the Openverse index for non-mature, CC0 1.0 Freesound recordings. It checks identifiers, source links and preview URLs. Use **Roll another page** to request more, up to 12 pages. Quotas and provider outages can interrupt search. Saved metadata, dismissals and recent terms stay in this browser, scoped to a project and cue version. A new cue version has its own shortlist. The original review tools remain available for legacy history.

Anonymous search works without credentials. For registered access, provide both `OPENVERSE_CLIENT_ID` and `OPENVERSE_CLIENT_SECRET` to the server via the host environment or the private `.local/compose.env`, then run `./gam refresh`. Keep secrets out of source, frontend builds and support logs. No Freesound key is required. The app does not import credentials from a host keychain.

Freesound preview playback is off by default. If the operator has written permission covering the intended preview workflow, set `GAM_FREESOUND_PREVIEWS=approved` on the host and refresh. The browser can then stream a matching preview from the provider on request. Shortlists contain metadata only. Source links open the provider’s site. No original downloads, automatic remote auditions or provider audio redistribution are implemented.

Consult the [Openverse terms](https://docs.openverse.org/terms_of_service), [Freesound portal terms](https://freesound.org/help/tos_web/) and [CC0 deed](https://creativecommons.org/publicdomain/zero/1.0/) before commercial use. The recording license and access to the service are separate questions.
