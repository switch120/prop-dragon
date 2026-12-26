# Perform

## Start in Studio

Use **Studio → Animation** to import an MP4 or WebM and add direction. Choose **Save to project** without a target to keep an unfitted take. You can also try **Wave**, **Nod** or **Tail swish** from the Prop Dragon library. Each is a short, editable motion for one joint. The preview uses a simple skeleton.

Open a saved item, search for a model and choose **Save and open Perform**. Changing the target saves a copy so the original stays available. Videos are references until you mark poses. A saved track fits automatically only when one bone has the exact name. Choose a free bone for each unmatched track and select **Apply to selected bone**. For library clips, select another target to move the motion. Play the result and check the local axis and gain on the target model. An unrigged model can only use a creative reference.

**Save to Studio** stores the video if present, notes, cues and editable pose tracks under the current account and project on this device. Save before leaving the tool. These entries stay in the app's local library. A project folder copy does not include them. Use **Download animated GLB** for a separate, playable model.

## Plan a rig

Use **Studio → Rigging** for an editable 2D suggestion. Pick a biped, side-view quadruped or custom structure, optionally choose a model, then add a PNG, JPEG or WebP. For a contrasting sketch on a plain background, the editor estimates the drawing bounds and snaps nearby joints to marks. For a busy photo, expect to place the template by hand. Drag any joint to adjust it or select a joint and use the arrow keys with the drawing focused. Shift moves farther.

For a custom plan, explain how the parts move, select a parent and use **+ Child**. Rename and position the new joint before branching again. The remove button deletes the selected joint and all its descendants. **Save and view on model** opens the plan in the target's Rigging panel. **Rig plan JSON** exports the joint hierarchy, normalized positions and instructions separately from the picture. The plan does not infer depth, bind skin weights or change the game's skeleton.

## Start from a model

Open a GLB in Animation or Rigging and choose **Perform**. The original viewport moves into the dialog. Its embedded animation pauses at the current frame. Start from rest if you want to measure rotations from the imported pose.

## Make a take

1. Write a brief under **Direction** and choose **Add note**. Choose **Creative Reference** for footage and instructions alone, or **Motion Capture** for guided two-point tracking. Models without bones support reference mode.
2. Import a browser-compatible local video or choose **Record camera**. Check **Include microphone** before recording if you want spoken direction. Only the record button requests capture permissions. Recordings stop after 90 seconds or when you choose **Stop recording**. Speech stays on the video soundtrack without transcription.
3. Add notes while recording or playing. Pause or scrub to add a review note at a precise time. Select a note's timestamp to revisit it.
4. For motion, choose a target bone. Pause the take, click the joint on the video, then click the end of its limb. For an upper arm, mark shoulder then elbow. The first pair sets the neutral angle. Scrub to another point and repeat in the same order. A new pair at the same time replaces the old one.
5. **Track +0.1 s** attempts one local optical tracking step. It follows small textured regions around both points. Check the result and correct it by marking the pair again. For poor matches, jumps or occlusion, place the next pair by hand. Adjust the local axis and gain, including negative gain for reversed motion. Repeat for additional bones and play the take to compare.
6. Choose **Download animated GLB** once one bone has two marked poses. The browser makes an independent copy containing a new **Perform** animation, preserving the source geometry, materials, rig and existing actions. If that name exists, the new clip gets a numeric suffix. Open the copy in Animation or a glTF editor to review it before using it in a game.
7. **Export JSON** downloads editable directions and, in motion mode, key poses for each marked bone. **Save video** downloads the original take separately. Closing the dialog restores the model. Closing, changing assets or refreshing the page discards unsaved edits.

## What the GLB contains

The action includes only rotation tracks for bones with at least two key poses. Each rotation starts from that bone’s local orientation when Perform opened. The first and last poses hold to the ends of the video timeline. Extra keys preserve the direction of large turns. Untracked bones, position and scale use the model’s imported defaults when playing this action alone. Start from rest for the closest match. The exported clip excludes footage, audio, landmarks and direction notes.

Export supports an embedded GLB 2.0 with a single binary buffer and identifiable skin joints. It uses original node indices when available and otherwise requires an exact, unique joint name. Matrix transforms on target bones, external resources, ambiguous joints and invalid key times prevent export. Local limits are 128 MiB for the source, 16 MiB for its JSON, 1,024 tracks, 100,000 generated samples and one day of footage. The JSON and video downloads remain available separately.

## Scope of the prototype

The Studio take stays on this device. To send the video, microphone audio, notes and tracks to your private Cloud project, choose **Assets → Copy from Studio** and confirm. Removing the local take leaves separate Cloud copies intact. The camera and optional microphone stop on completion or close. Perform does its tracking locally. The preview never writes game files.

Guided capture measures each limb's change of angle in the image plane. It applies that change to one local axis per selected bone. It cannot recover depth, infer anatomy, solve foot contact or correct parent-child rotation automatically. A moving camera, a turn out of plane, or a rig with different axes may require manual adjustments.

The JSON format is `perform/1`. Times are seconds from the take start. Locations are normalized from the top left of the video. Local rotation offsets are in degrees relative to the pose at opening, with gain already applied. Keep the same source model and starting pose when interpreting these values. Use the separate GLB download for the playable action.
