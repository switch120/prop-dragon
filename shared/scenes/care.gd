# Adapted by Aethercode from scripts/props_3d.gd
# Original SHA-256 1834c600d71d12a01db58379d761b34b2ad1c4613c8a3b383dca70db64e79828
extends "res://stage.gd"
static var _sphere: SphereMesh
static var _cube: BoxMesh
static var _cylinder: CylinderMesh
static var _materials: Dictionary = {}
var door:Node3D

func build():
 target.y = .52
 radius = 3.7
 var carrier := make_carrier()
 pivot.add_child(carrier)
 door = carrier.get_node("Door")
 var feeder := make_feeder()
 pivot.add_child(feeder)
 feeder.position.x = 0.95
 var branch := make_branch()
 pivot.add_child(branch)
 branch.position.x = -0.98
 _box("walnut",Vector3(0,-.054,0),Vector3(3.2,.108,1.5))
 caption("Care station   /   Open the carrier")

func act():
 play("door")
 caption("Care station   /   Close the carrier" if active else "Care station   /   Open the carrier")

func tick(_delta):
 door.rotation.y = -PI * 0.57 * smoothstep(0.,1.,progress)

static func make_carrier(opened: bool = false) -> Node3D:
 var carrier := Node3D.new()
 carrier.name = "Carrier"
 var shell := _mat("9bae89")
 var edge := _mat("516c59")
 var bars := _mat("718376", 0.45)
 _crate_box(carrier, Vector3(0.0, 0.04, 0.0), Vector3(0.94, 0.08, 0.71), edge)
 _crate_box(carrier, Vector3(0.0, 0.68, 0.0), Vector3(0.94, 0.09, 0.71), shell)
 _crate_box(carrier, Vector3(0.0, 0.36, -0.325), Vector3(0.94, 0.60, 0.06), shell)
 for side in [-1.0, 1.0]:
  _crate_box(carrier, Vector3(side * 0.444, 0.34, 0.0), Vector3(0.06, 0.63, 0.69), shell)
  for i in range(3):
   _crate_box(carrier, Vector3(side * 0.477, 0.43, -0.19 + i * 0.18), Vector3(0.012, 0.155, 0.046), edge)
 _ellipsoid(carrier, Vector3(0.0, 0.107, 0.012), Vector3(0.80, 0.095, 0.55), _mat("d9bd80"))
 _crate_box(carrier, Vector3(0.0, 0.817, 0.0), Vector3(0.27, 0.048, 0.067), edge)
 for side in [-1.0, 1.0]:
  _crate_box(carrier, Vector3(side * 0.117, 0.77, 0.0), Vector3(0.035, 0.10, 0.067), edge)
 var door := Node3D.new()
 door.name = "Door"
 door.position = Vector3(-0.419, 0.0, 0.363)
 carrier.add_child(door)
 for y in [0.088, 0.636]:
  _crate_box(door, Vector3(0.419, y, 0.0), Vector3(0.853, 0.035, 0.035), edge)
 for x in [0.0, 0.168, 0.335, 0.502, 0.670, 0.838]:
  _crate_box(door, Vector3(x, 0.36, 0.0), Vector3(0.020, 0.55, 0.026), bars)
 _crate_box(door, Vector3(0.80, 0.37, 0.035), Vector3(0.061, 0.080, 0.047), _mat("d8b776"))
 door.rotation.y = -PI * 0.57 if opened else 0.0
 return carrier


static func make_branch() -> Node3D:
 var branch := Node3D.new()
 branch.name = "ClimbingBranch"
 var wood := _mat("997954")
 _rod(branch, Vector3.ZERO, Vector3(0.07, 1.20, -0.035), 0.063, wood)
 _rod(branch, Vector3(0.024, 0.49, -0.01), Vector3(-0.44, 1.04, 0.07), 0.040, wood)
 _rod(branch, Vector3(0.052, 0.77, -0.02), Vector3(0.43, 1.09, 0.12), 0.037, wood)
 _rod(branch, Vector3(-0.24, 0.79, 0.045), Vector3(-0.45, 0.89, -0.20), 0.025, wood)
 return branch

static func make_feeder() -> Node3D:
 var feeder := Node3D.new()
 feeder.name = "LeafFeeder"
 var wood := _mat("a8906d")
 _rod(feeder, Vector3(0.0, 0.02, 0.0), Vector3(0.0, 0.84, 0.0), 0.042, wood)
 for side in [-1.0, 1.0]:
  _rod(feeder, Vector3.ZERO, Vector3(side * 0.27, 0.035, 0.12), 0.033, wood)
 _rod(feeder, Vector3.ZERO, Vector3(0.0, 0.035, -0.28), 0.033, wood)
 _rod(feeder, Vector3(-0.32, 0.76, 0.0), Vector3(0.32, 0.76, 0.0), 0.037, wood)
 for side in [-1.0, 1.0]:
  var sprig := _leafy_sprig()
  sprig.position = Vector3(side * 0.17, 0.87, 0.015)
  sprig.rotation.z = side * -0.30
  feeder.add_child(sprig)
 return feeder


static func _leafy_sprig() -> Node3D:
 var sprig := Node3D.new()
 sprig.name = "FreshLeaves"
 _rod(sprig, Vector3(0.0, -0.23, 0.0), Vector3(0.0, 0.30, 0.0), 0.012, _mat("9c8356"))
 for i in range(8):
  var side: float = -1.0 if i % 2 == 0 else 1.0
  var y: float = -0.08 + float(i) * 0.046
  var leaf := _ellipsoid(sprig, Vector3(side * 0.070, y, 0.0), Vector3(0.068, 0.205, 0.020), _mat("7d9e62" if i % 3 == 0 else "537e57"))
  leaf.rotation.z = side * -0.82
  leaf.rotation.y = sin(float(i)) * 0.38
 return sprig


static func _mat(hex_color: String, roughness: float = 0.82) -> StandardMaterial3D:
 var key := "%s/%.2f" % [hex_color, roughness]
 if not _materials.has(key):
  _materials[key] = StandardMaterial3D.new()
  _materials[key].albedo_color = Color(hex_color)
  _materials[key].roughness = roughness
 return _materials[key] as StandardMaterial3D


static func _crate_box(parent: Node3D, at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
 if _cube == null:
  _cube = BoxMesh.new()
  _cube.size = Vector3.ONE
 return _instance(parent, _cube, at, size, material)


static func _ellipsoid(parent: Node3D, at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
 if _sphere == null:
  _sphere = SphereMesh.new()
  _sphere.radius = 0.5
  _sphere.height = 1.0
  # Smooth enough for the faces, gloves and browse seen at first-person range.
  _sphere.radial_segments = 20
  _sphere.rings = 10
 return _instance(parent, _sphere, at, size, material)


static func _rod(parent: Node3D, from: Vector3, to: Vector3, radius: float, material: Material) -> MeshInstance3D:
 if _cylinder == null:
  _cylinder = CylinderMesh.new()
  _cylinder.top_radius = 0.5
  _cylinder.bottom_radius = 0.5
  _cylinder.height = 1.0
  _cylinder.radial_segments = 16
 var direction := to - from
 var node := _instance(parent, _cylinder, (from + to) * 0.5, Vector3(radius * 2.0, direction.length(), radius * 2.0), material)
 node.quaternion = Quaternion(Vector3.UP, direction.normalized())
 return node


static func _instance(parent: Node3D, mesh: Mesh, at: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
 var node := MeshInstance3D.new()
 node.mesh = mesh
 node.material_override = material
 node.position = at
 node.scale = size
 parent.add_child(node)
 return node
