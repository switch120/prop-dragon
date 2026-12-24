extends SceneTree

const Switch = preload("res://lod.gd")
const SHOTS = [1.0, 3.0, 9.0]
const NAMES = ["Detail", "Balanced", "Distance"]
const MODES = ["current", "automatic", "copper"]
const BLOCKS = 3
const SAMPLES = 8
var display := MeshInstance3D.new()
var camera := Camera3D.new()
var meshes := []
var selector = Switch.new()
var source_bias := 1.0

func _initialize():
	call_deferred("run")

func read_mesh(path: String) -> Mesh:
	var model = load(path).instantiate()
	var parts = model.find_children("*", "MeshInstance3D", true, false)
	if model is MeshInstance3D:
		parts.push_front(model)
	assert(parts.size() == 1)
	var mesh = parts[0].mesh
	model.free()
	return mesh

func run():
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	source_bias = float(OS.get_cmdline_user_args()[0])
	for i in 4:
		meshes.append(read_mesh("res://mesh%d.glb" % i))
	var reduced := meshes.slice(1)
	var size: AABB = meshes[0].get_aabb()
	var width = size.get_longest_axis_size()
	root.add_child(display)
	display.mesh = meshes[0]
	display.position = -size.get_center()
	display.material_override = display.mesh.surface_get_material(0)
	display.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(camera)
	camera.fov = 60.0
	camera.near = width * 0.01
	camera.far = width * 30.0
	var light := DirectionalLight3D.new()
	root.add_child(light)
	light.rotation = Vector3(-0.6,-0.25,0.0)
	var rows = []
	for shot in SHOTS.size():
		camera.position = Vector3(0.25,0.16,1).normalized() * width * SHOTS[shot]
		camera.look_at(Vector3.ZERO)
		var samples = [[],[],[]]
		var counters = [null,null,null]
		for block in BLOCKS:
			for slot in 3:
				var mode = (slot + block) % 3
				if mode == 2:
					var picked = selector.apply([display],reduced,camera.position.length()/width)
					assert(picked == shot and display.mesh == meshes[shot+1])
				else:
					display.mesh = meshes[0]
					display.lod_bias = source_bias if mode == 0 else 1.0
				for i in 4:
					await RenderingServer.frame_post_draw
				RenderingServer.force_sync()
				for i in SAMPLES:
					var start := Time.get_ticks_usec()
					await RenderingServer.frame_post_draw
					RenderingServer.force_sync()
					var elapsed = (Time.get_ticks_usec() - start) / 1000.0
					var triangles = root.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
					var calls = root.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE,Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
					assert(triangles > 0 and calls > 0)
					if counters[mode] == null:
						counters[mode] = [triangles,calls]
					assert(counters[mode] == [triangles,calls])
					samples[mode].append(elapsed)
		var row = {"level":NAMES[shot],"widths":SHOTS[shot]}
		for mode in 3:
			var a = samples[mode]
			a.sort()
			var n = a.size()
			row[MODES[mode]] = {"ms":(a[n/2-1]+a[n/2])*0.5,"p95":a[ceili(n*0.95)-1],
				"primitives":counters[mode][0],"draws":counters[mode][1],"samples":a}
		rows.append(row)
	var result = {"rows":rows,"bias":source_bias,"frames":BLOCKS*SAMPLES,
		"godot":Engine.get_version_info()["string"],"adapter":RenderingServer.get_video_adapter_name(),
		"renderer":RenderingServer.get_current_rendering_method(),"width":root.size.x,"height":root.size.y}
	var out = FileAccess.open("res://result.json" if OS.has_environment("PD_NATIVE") else "/tmp/result.json",FileAccess.WRITE)
	out.store_string(JSON.stringify(result))
	out.close()
	quit()
