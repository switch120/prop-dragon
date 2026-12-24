extends SceneTree
## Fixed, generated geometry and the same Copper selector on both renderers.
const Switch = preload("res://lod.gd")
const WIDTHS = [1.0, 3.0, 9.0]
const SEGMENTS = [256, 128, 64]
const BLOCKS = 5
const FRAMES = 8

var view := SubViewport.new()

func _initialize():
	call_deferred("run")

func draw_batch(count: int) -> Image:
	for frame in count:
		RenderingServer.force_draw(false, 1.0 / 60.0)
		RenderingServer.force_sync()
	# Read one image per batch. Force the device to finish before stopping the clock.
	return view.get_texture().get_image()

func run():
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	view.size = Vector2i(1280, 720)
	view.msaa_3d = Viewport.MSAA_4X
	view.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(view)
	var meshes := []
	for segments in SEGMENTS:
		var sphere := SphereMesh.new()
		sphere.radial_segments = segments
		sphere.rings = segments / 2
		meshes.append(sphere)
	var display := MeshInstance3D.new()
	var material := StandardMaterial3D.new()
	material.albedo_color = Color("f78633")
	display.material_override = material
	display.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	view.add_child(display)
	var camera := Camera3D.new()
	camera.fov = 60
	camera.near = 0.01
	camera.far = 30
	view.add_child(camera)
	var light := DirectionalLight3D.new()
	view.add_child(light)
	light.rotation = Vector3(-0.6, -0.25, 0.0)
	var selector = Switch.new()
	var rows := []
	for shot in WIDTHS.size():
		camera.position = Vector3(0.25, 0.16, 1).normalized() * WIDTHS[shot]
		camera.look_at(Vector3.ZERO)
		camera.force_update_transform()
		var level = selector.apply([display], meshes, camera.position.length())
		if level != shot or display.mesh != meshes[shot]:
			quit(1)
			return
		var times := []
		var triangles := 0
		var calls := 0
		for block in BLOCKS:
			draw_batch(4)
			var start := Time.get_ticks_usec()
			var image := draw_batch(FRAMES)
			times.append((Time.get_ticks_usec() - start) / (1000.0 * FRAMES))
			var pixel := image.get_pixel(640, 360)
			if image.get_size() != view.size or pixel.r < pixel.b + 0.1:
				push_error("Missing 1280x720 frame or orange sphere")
				quit(1)
				return
			triangles = view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE, Viewport.RENDER_INFO_PRIMITIVES_IN_FRAME)
			calls = view.get_render_info(Viewport.RENDER_INFO_TYPE_VISIBLE, Viewport.RENDER_INFO_DRAW_CALLS_IN_FRAME)
			if calls != 1 or triangles != SEGMENTS[shot] * (SEGMENTS[shot] + 2):
				push_error("Incorrect submitted geometry")
				quit(1)
				return
		rows.append({"widths": WIDTHS[shot], "primitives": triangles, "draws": calls, "samples": times})
	print("PD_RESULT " + JSON.stringify({
		"rows": rows, "framesPerBatch": FRAMES,
		"version": Engine.get_version_info()["string"], "arch": Engine.get_architecture_name(),
		"adapter": RenderingServer.get_video_adapter_name(),
		"driver": RenderingServer.get_current_rendering_driver_name(),
		"renderer": RenderingServer.get_current_rendering_method(),
		"vsync": DisplayServer.window_get_vsync_mode()
	}))
	quit()
