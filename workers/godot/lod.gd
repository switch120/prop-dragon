extends RefCounted
## Feed distance divided by the model's world-space width. Keep one state
## per visible item. Reuse it across every moving copy of that same mesh.
var level := -1

func choose(widths: float) -> int:
	if level < 0:
		level = 0 if widths < 2.0 else (1 if widths < 6.0 else 2)
	elif widths > 6.6:
		level = 2
	elif widths < 1.8:
		level = 0
	elif (level == 0 and widths > 2.2) or (level == 2 and widths < 5.4):
		level = 1
	return level

func apply(parts: Array, meshes: Array, widths: float) -> int:
	assert(meshes.size() == 3 and widths >= 0.0)
	var next := choose(widths)
	for part in parts:
		if part.mesh != meshes[next]:
			part.mesh = meshes[next]
		# Avoid double simplification by imported LODs at normal distances.
		part.lod_bias = 128.0
	return next
