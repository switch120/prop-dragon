# Perform

Open a GLB in Animation or Rigging and choose **Perform**. The original viewport moves into the dialog. Its embedded animation pauses at the current frame. Start from rest if you want to measure rotations from the imported pose.

## Make a take

1. Write a brief under **Direction** and choose **Add note**. Choose **Creative Reference** for footage and instructions alone, or **Motion Capture** for guided two-point tracking. Models without bones support reference mode.
2. Import a browser-compatible local video or choose **Record camera**. Check **Include microphone** before recording if you want spoken direction. Only the record button requests capture permissions. Recordings stop after 90 seconds or when you choose **Stop recording**. Speech stays on the video soundtrack without transcription.
3. Add notes while recording or playing. Pause or scrub to add a review note at a precise time. Select a note's timestamp to revisit it.
4. For motion, choose a target bone. Pause the take, click the joint on the video, then click the end of its limb. For an upper arm, mark shoulder then elbow. The first pair sets the neutral angle. Scrub to another point and repeat in the same order. A new pair at the same time replaces the old one.
5. **Track +0.1 s** attempts one local optical tracking step. It follows small textured regions around both points. Check the result and correct it by marking the pair again. For poor matches, jumps or occlusion, place the next pair by hand. Adjust the local axis and gain, including negative gain for reversed motion. Repeat for additional bones and play the take to compare.
6. Choose **Download animated GLB** once one bone has two marked poses. The browser makes an independent copy containing a new **Perform** animation, preserving the source geometry, materials, rig and existing actions. If that name exists, the new clip gets a numeric suffix. Open the copy in Animation or a glTF editor to review it before using it in a game.
7. **Export JSON** downloads editable directions and, in motion mode, key poses for each marked bone. **Save video** downloads the original take separately. Closing the dialog discards the in-memory take and restores the model. Changing the asset or refreshing the page also discards it.

## What the GLB contains

The action includes only rotation tracks for bones with at least two key poses. Each rotation starts from that bone’s local orientation when Perform opened. The first and last poses hold to the ends of the video timeline. Extra keys preserve the direction of large turns. Untracked bones, position and scale use the model’s imported defaults when playing this action alone. Start from rest for the closest match. The exported clip excludes footage, audio, landmarks and direction notes.

Export supports an embedded GLB 2.0 with a single binary buffer and identifiable skin joints. It uses original node indices when available and otherwise requires an exact, unique joint name. Matrix transforms on target bones, external resources, ambiguous joints and invalid key times prevent export. Local limits are 128 MiB for the source, 16 MiB for its JSON, 1,024 tracks, 100,000 generated samples and one day of footage. The JSON and video downloads remain available separately.

## Scope of the prototype

The video stays in this browser. The camera and optional microphone stop on completion or close. No recording, joint data or note is sent to a provider. The preview never writes game files.

Guided capture measures each limb's change of angle in the image plane. It applies that change to one local axis per selected bone. It cannot recover depth, infer anatomy, solve foot contact or correct parent-child rotation automatically. A moving camera, a turn out of plane, or a rig with different axes may require manual adjustments.

The JSON format is `perform/1`. Times are seconds from the take start. Locations are normalized from the top left of the video. Local rotation offsets are in degrees relative to the pose at opening, with gain already applied. Keep the same source model and starting pose when interpreting these values. Use the separate GLB download for the playable action.
