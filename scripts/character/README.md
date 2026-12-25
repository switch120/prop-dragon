# Segmented biped research prototype

This is a local benchmark for a trusted, static Copper loft export with two separate eyes, two ears, two segmented feet, two arms and a curled tail. It assumes Y up and +Z forward, one untransformed group with mesh children sharing a translation, one material per part, packed float attributes and eye textures that can be replaced independently. It does not accept arbitrary GLBs or replace the Studio rig editor.

The planner receives approved art, four views, an eye close-up and indexed measurements in mesh coordinates. The fixed joint hierarchy, projected eye painter, weight rules, gait phase functions, two-link IK and export code are deterministic. Copper supplies joint positions, role assignments, optical parameters, poses and gait controls. Compare Blender results and send contact sheets and measurements to the independent reviewer before revising. There is no provider or automatic billing call in these scripts.

From the repository root with project dependencies installed, replay the exported plan into a new file.

```sh
node scripts/character/build.cjs Rowan.glb result3.json replay.glb
node scripts/character/view.cjs replay.glb replay.html
blender -b --factory-startup --disable-autoexec --python-exit-code 1 -P scripts/character/check.py -- replay.glb result3.json check.json
```

The checker measures loop closure and paw travel at animation keys in Blender. Stance displacement includes the expected reverse travel of an in-place cycle. Surface intersections at a subset of poses test for separated parts. A passing result does not rule out collisions or unwanted compression. Blinks use scaled eye joints. Feet stay flat and the rig has no facial controls beyond the eyes and ears. Enable looping in the destination engine.
