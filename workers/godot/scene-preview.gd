extends SceneTree
## Rebuild a bounded numeric snapshot. The mounted game, user resources and
## scripts are never part of this temporary project.
var geometry := {}
var palette := [Color("79b9b2"), Color("ec9c64"), Color("89a0ce"), Color("d8bf81")]

func _initialize() -> void:
	call_deferred("capture")

func triangles(id: int) -> Mesh:
	if geometry.has(id):
		return geometry[id]
	var data := FileAccess.get_file_as_bytes("res://%d.bin" % id).to_float32_array()
	if data.is_empty() or data.size() % 9 != 0 or data.size() > 1350000:
		return null
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	for i in range(0, data.size(), 9):
		var a := Vector3(data[i], data[i+1], data[i+2])
		var b := Vector3(data[i+3], data[i+4], data[i+5])
		var c := Vector3(data[i+6], data[i+7], data[i+8])
		var n := (c-a).cross(b-a).normalized()
		vertices.append(a)
		vertices.append(b)
		vertices.append(c)
		for j in 3:
			normals.append(n)
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	geometry[id] = mesh
	return mesh

func primitive(row: Dictionary) -> Mesh:
	var mesh: Mesh
	match row.kind:
		"Triangles": return triangles(int(row.buffer))
		"BoxMesh": mesh = BoxMesh.new()
		"PlaneMesh": mesh = PlaneMesh.new()
		"QuadMesh": mesh = QuadMesh.new()
		"CylinderMesh": mesh = CylinderMesh.new()
		"SphereMesh": mesh = SphereMesh.new()
		"CapsuleMesh": mesh = CapsuleMesh.new()
		"PrismMesh": mesh = PrismMesh.new()
		"TorusMesh": mesh = TorusMesh.new()
		_: return null
	var dims: Array = row.get("size", [])
	if (mesh is BoxMesh or mesh is PrismMesh) and dims.size() == 3:
		mesh.set("size", Vector3(dims[0], dims[1], dims[2]))
	if mesh is PlaneMesh and dims.size() == 2:
		mesh.set("size", Vector2(dims[0], dims[1]))
	if mesh is CylinderMesh:
		mesh.top_radius = row.get("top_radius", 0.5)
		mesh.bottom_radius = row.get("bottom_radius", 0.5)
		mesh.height = row.get("height", 2.0)
	if mesh is CapsuleMesh or mesh is SphereMesh:
		if row.has("radius"):
			mesh.set("radius", row.radius)
		if row.has("height"):
			mesh.set("height", row.height)
	return mesh

func capture() -> void:
	var plan: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://layout.json"))
	var scene := Node3D.new()
	root.add_child(scene)
	var bounds := AABB()
	var count := 0
	for row: Dictionary in plan.shapes:
		var mesh := primitive(row)
		if mesh == null:
			continue
		var part := MeshInstance3D.new()
		part.mesh = mesh
		var mat := StandardMaterial3D.new()
		mat.albedo_color = palette[count % palette.size()] if plan.studies else Color("8dbdba")
		if row.has("color"):
			mat.albedo_color = Color(row.color[0], row.color[1], row.color[2])
		mat.roughness = 0.77
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		part.material_override = mat
		var a: Array = row.transform
		part.transform = Transform3D(Vector3(a[0],a[1],a[2]), Vector3(a[3],a[4],a[5]), Vector3(a[6],a[7],a[8]), Vector3(a[9],a[10],a[11]))
		if plan.studies:
			var width := mini(plan.shapes.size(), ceili(sqrt(plan.shapes.size() * 1.6)))
			var size := mesh.get_aabb().get_longest_axis_size()
			part.scale = Vector3.ONE / maxf(0.001, size)
			part.position = Vector3(1.45 * (count % width), -1.45 * floorf(float(count)/width), 0)
			part.rotation_degrees = Vector3(19,-26,0)
		scene.add_child(part)
		var box := part.transform * mesh.get_aabb()
		bounds = box if count == 0 else bounds.merge(box)
		count += 1
	var extent := bounds.get_longest_axis_size()
	if count == 0 or extent < 0.00001:
		quit(1)
		return
	scene.scale = Vector3.ONE / extent
	scene.position = -bounds.get_center() / extent
	var camera := Camera3D.new()
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.position = Vector3(0,0,4) if plan.studies else Vector3(2.4,2.3,4.2)
	root.add_child(camera)
	camera.look_at(Vector3.ZERO)
	var frame := camera.global_transform.affine_inverse() * (scene.transform * bounds)
	camera.size = maxf(frame.size.y, frame.size.x * 9.0/16.0) * 1.22
	var world := Environment.new()
	world.background_mode = Environment.BG_COLOR
	world.background_color = Color("1e262f")
	world.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	world.ambient_light_color = Color("d3e6ff")
	world.ambient_light_energy = 0.45
	camera.environment = world
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-50,-32,0)
	key.light_color = Color("ffedd7")
	key.light_energy = 1.12
	root.add_child(key)
	var rim := DirectionalLight3D.new()
	rim.rotation_degrees = Vector3(-22,140,0)
	rim.light_color = Color("acdeff")
	rim.light_energy = 0.6
	root.add_child(rim)
	for i in 3:
		await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	if image == null or image.is_empty() or image.save_png("res://frame.png") != OK:
		quit(1)
		return
	quit()
