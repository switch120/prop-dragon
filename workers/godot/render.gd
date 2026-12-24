extends SceneTree
## A self-contained 3D fixture. This script never opens a mounted game.

var output := OS.get_environment("PD_SAMPLE_OUTPUT") if OS.has_environment("PD_SAMPLE_OUTPUT") else "/output"
var stage := Node3D.new()
var copper := paint("cf652f", 0.38)
var brass := paint("f4bd72", 0.46)
var enamel := paint("214653")
var rubber := paint("121f2a")
var glass := paint("62efdf")
var cream := paint("fff0c3")


func _initialize() -> void:
	call_deferred("render")


func render() -> void:
	var start := Time.get_ticks_usec()
	root.add_child(stage)
	studio()
	radio()
	for i in 3:
		await RenderingServer.frame_post_draw
	var frame := root.get_texture().get_image()
	var elapsed := (Time.get_ticks_usec() - start) / 1000.0
	if frame == null or frame.is_empty() or frame.get_size() != Vector2i(1280, 720):
		push_error("Missing or incorrectly sized viewport capture")
		quit(1)
		return
	if not has_radio(frame):
		push_error("Missing copper casing or illuminated tuning scale")
		quit(1)
		return
	if frame.save_png(output.path_join("scene.png")) != OK:
		push_error("Cannot save scene.png to the output mount")
		quit(1)
		return
	var report := {
		"version": Engine.get_version_info()["string"],
		"renderer": RenderingServer.get_current_rendering_method(),
		"driver": RenderingServer.get_current_rendering_driver_name(),
		"adapter": RenderingServer.get_video_adapter_name(),
		"api": RenderingServer.get_video_adapter_api_version(),
		"width": frame.get_width(), "height": frame.get_height(),
		"render_ms": elapsed, "frames": 3, "image": "scene.png",
	}
	if FileAccess.file_exists("/sys/fs/cgroup/memory.peak"):
		var peak := FileAccess.open("/sys/fs/cgroup/memory.peak", FileAccess.READ)
		if peak:
			report["peak_bytes"] = peak.get_line().to_int()
	var file := FileAccess.open(output.path_join("godot.json"), FileAccess.WRITE)
	if file == null or not file.store_string(JSON.stringify(report, "  ") + "\n"):
		push_error("Cannot write renderer report")
		quit(1)
		return
	file.close()
	print(JSON.stringify(report))
	quit()


func has_radio(frame: Image) -> bool:
	# Fail the smoke test on an empty or uniform image. Do not rely on a
	# platform-specific PNG hash or antialiasing of individual edge pixels.
	var warm := 0
	var cyan := 0
	for y in range(0, frame.get_height(), 8):
		for x in range(0, frame.get_width(), 8):
			var color := frame.get_pixel(x, y)
			if color.r > 0.6 and color.r > color.b + 0.35:
				warm += 1
			if color.g > 0.8 and color.b > 0.8 and color.r < 0.76:
				cyan += 1
	return warm > 240 and cyan > 40


func paint(hex: String, metal := 0.0) -> StandardMaterial3D:
	var surface := StandardMaterial3D.new()
	surface.albedo_color = Color(hex)
	surface.roughness = 0.38
	surface.metallic = metal
	return surface


func place(mesh: Mesh, at: Vector3, surface: Material) -> MeshInstance3D:
	var part := MeshInstance3D.new()
	part.mesh = mesh
	part.position = at
	part.material_override = surface
	stage.add_child(part)
	return part


func box(at: Vector3, size: Vector3, surface: Material, bevel := 0.0) -> MeshInstance3D:
	var cube := BoxMesh.new()
	cube.size = size
	if bevel == 0.0:
		return place(cube, at, surface)
	# Concentrate four edge loops on each bevel. Project the corners onto
	# the nearest point of the inset core to get continuous rounded normals.
	cube.subdivide_width = 8
	cube.subdivide_height = 8
	cube.subdivide_depth = 8
	var arrays := cube.get_mesh_arrays()
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
	var core := size * 0.5 - Vector3.ONE * bevel
	for i in vertices.size():
		var p := vertices[i]
		var corner := p.sign() * core
		var outward := ((p / size).abs() * 9.0 - Vector3.ONE * 0.5) * p.sign()
		normals[i] = outward.normalized()
		vertices[i] = corner + normals[i] * bevel
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	var rounded := ArrayMesh.new()
	rounded.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return place(rounded, at, surface)


func disc(at: Vector3, radius: float, depth: float, surface: Material) -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = depth
	mesh.radial_segments = 64
	place(mesh, at, surface).rotation.x = PI * 0.5


func radio() -> void:
	for x in [-1.34, 1.34]:
		box(Vector3(x, 0.11, 0), Vector3(0.44, 0.22, 1.06), rubber, 0.06)
	box(Vector3(0, 1.3, 0), Vector3(4.0, 2.3, 1.42), copper, 0.23)
	box(Vector3(0, 1.3, 0.675), Vector3(3.72, 2.02, 0.16), brass, 0.079)
	box(Vector3(0, 1.3, 0.73), Vector3(3.62, 1.92, 0.15), enamel, 0.074)
	# Speaker and curved grille.
	disc(Vector3(-0.81, 1.3, 0.81), 0.855, 0.08, brass)
	disc(Vector3(-0.81, 1.3, 0.852), 0.796, 0.04, rubber)
	for i in range(-6, 7):
		var y := i * 0.12
		var span := 2.0 * sqrt(0.785 * 0.785 - y * y)
		box(Vector3(-0.81, 1.3 + y, 0.9), Vector3(span, 0.061, 0.075), copper, 0.03)
	# Illuminated analog tuning scale with a red needle.
	glass.emission_enabled = true
	glass.emission = Color("2ddbd3")
	box(Vector3(0.925, 1.775, 0.82), Vector3(1.39, 0.6, 0.11), rubber, 0.05)
	box(Vector3(0.925, 1.775, 0.87), Vector3(1.27, 0.48, 0.07), glass, 0.034)
	for i in 21:
		var h := 0.19 if i % 5 == 0 else 0.09
		box(Vector3(0.365 + i * 0.056, 1.936 - h / 2, 0.91), Vector3(0.018, h, 0.012), enamel)
	box(Vector3(1.136, 1.76, 0.928), Vector3(0.039, 0.45, 0.025), paint("cc392c"))
	for x in [0.56, 1.285]:
		disc(Vector3(x, 1.0, 0.835), 0.32, 0.07, brass)
		disc(Vector3(x, 1.0, 0.93), 0.28, 0.15, rubber)
		disc(Vector3(x, 1.0, 1.016), 0.222, 0.035, copper)
		box(Vector3(x, 1.144, 1.041), Vector3(0.032, 0.122, 0.014), cream)
	for y in range(6):
		box(Vector3(2.0, 1.0 + y * 0.13, 0), Vector3(0.04, 0.06, 0.78), rubber, 0.019)
	# Carry handle and telescoping aerial.
	for x in [-0.98, 0.98]:
		box(Vector3(x, 2.48, 0), Vector3(0.36, 0.1, 0.39), brass, 0.04)
		box(Vector3(x, 2.69, 0), Vector3(0.16, 0.42, 0.21), enamel, 0.06)
	box(Vector3(0, 2.91, 0), Vector3(2.13, 0.215, 0.256), enamel, 0.094)
	box(Vector3(0, 2.91, 0), Vector3(1.48, 0.24, 0.285), rubber, 0.105)
	var base := Vector3(1.525, 2.45, -0.1)
	var stem := Vector3(0.955, 1.3, 0)
	box(base, Vector3(0.28, 0.23, 0.28), enamel, 0.1)
	box(base + stem * 0.5, Vector3(0.055, stem.length(), 0.055), brass).rotation.z = -atan2(stem.x, stem.y)
	box(base + stem, Vector3.ONE * 0.135, copper, 0.067)


func studio() -> void:
	var camera := Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.far = 36.0
	camera.size = 4.85
	camera.position = Vector3(4.7, 4.8, 10.6)
	stage.add_child(camera)
	camera.look_at(Vector3(0.12, 1.76, 0))
	var world := Environment.new()
	world.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.ambient_light_color = Color("e6f4ff")
	world.ambient_light_energy = 0.45
	camera.environment = world
	box(Vector3(0, -0.06, 0), Vector3(60, 0.12, 60), backdrop())
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-54, -32, 0)
	key.light_color = Color("ffe7ca")
	key.light_energy = 0.96
	key.shadow_enabled = true
	key.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	key.directional_shadow_max_distance = 24
	stage.add_child(key)
	var edge := OmniLight3D.new()
	edge.position = Vector3(2.0, 4.1, -1.5)
	edge.omni_range = 7
	edge.light_energy = 6
	edge.light_color = Color("9beeff")
	stage.add_child(edge)


func backdrop() -> ShaderMaterial:
	# A studio sweep with soft contact occlusion around the two feet.
	var material := ShaderMaterial.new()
	material.shader = Shader.new()
	material.shader.code = """
		shader_type spatial;
		varying vec2 floor_pos;
		void vertex() {
			floor_pos = VERTEX.xz;
		}
		void fragment() {
			vec2 edge = max(abs(floor_pos) - vec2(1.76, 0.54), vec2(0.0));
			vec2 feet = abs(vec2(abs(floor_pos.x) - 1.34, floor_pos.y));
			vec2 contact = max(feet - vec2(0.18, 0.45), vec2(0.0));
			float shade = 1.0 - 0.61 * exp(-3.8 * dot(edge, edge));
			shade *= 1.0 - 0.93 * exp(-54.0 * dot(contact, contact));
			float pool = exp(-0.035 * dot(floor_pos, floor_pos));
			ALBEDO = mix(vec3(0.048, 0.081, 0.12), vec3(0.22, 0.35, 0.4), pool) * shade;
			ROUGHNESS = 1.0;
		}
	"""
	return material
