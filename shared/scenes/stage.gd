extends Node3D
# Common sample stage. Each scene overrides build(), act() and tick().
var pivot := Node3D.new()
var camera := Camera3D.new()
var music := AudioStreamPlayer.new()
var cue := AudioStreamPlayer.new()
var hint := Label.new()
var elapsed := 0.0
var active := false
var progress := 0.0
var turns := 0
var orbit := 0.42
var elevation := 0.34
var radius := 5.0
var target := Vector3(0, 0.8, 0)
var palette := {
 "b1_cast":"366868","b1_iron":"253336","b1_copper":"bb7137","b1_panel":"528a82",
 "bulk":"283337","steel":"879da2","cement":"69675c","amber":"ffae38","mint":"64edc8",
 "rubber":"1a1d21","brushed":"8b9ba4","paint":"d34b23","linen":"f6dfc5","brass":"d4a561","walnut":"89523a"
}

func _ready():
 pivot.name = "Assembly"
 add_child(pivot)
 add_child(camera)
 add_child(music)
 add_child(cue)
 var env := Environment.new()
 env.background_mode = Environment.BG_COLOR
 env.background_color = Color("142631")
 env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
 env.ambient_light_color = Color("d3e8fc")
 env.ambient_light_energy = 0.75
 camera.environment = env
 camera.fov = 39
 for side in [-1,1]:
  var key := DirectionalLight3D.new()
  key.rotation_degrees = Vector3(-43,side*48,0)
  key.light_energy = 1.2 if side==1 else 0.48
  key.light_color = Color("ffe5be") if side==1 else Color("bddeff")
  add_child(key)
 var hud := CanvasLayer.new()
 add_child(hud)
 hud.add_child(hint)
 hint.position = Vector2(22,19)
 hint.add_theme_font_size_override("font_size",18)
 hint.add_theme_constant_override("outline_size",6)
 hint.add_theme_color_override("font_outline_color",Color("102128"))
 build()
 aim()

func aim():
 camera.position = target + radius * Vector3(sin(orbit)*cos(elevation),sin(elevation),cos(orbit)*cos(elevation))
 camera.look_at(target)

func _unhandled_input(event):
 if event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_SPACE:
  trigger()
 elif event is InputEventMouseMotion and event.button_mask & MOUSE_BUTTON_MASK_LEFT:
  orbit -= event.relative.x * 0.008
  elevation = clampf(elevation+event.relative.y*0.006,-0.15,1.4)
  aim()
 elif event is InputEventMouseButton and event.pressed:
  if event.button_index == MOUSE_BUTTON_WHEEL_UP: radius = maxf(0.5,radius*0.9)
  if event.button_index == MOUSE_BUTTON_WHEEL_DOWN: radius = minf(30,radius*1.1)
  aim()

func trigger():
 active = not active
 turns += 1
 act()

func _process(delta):
 elapsed += delta
 progress = move_toward(progress,float(active),delta*2.3)
 tick(delta)

func play(file:String,looping:=false):
 var player := music if looping else cue
 player.stream = load("res://assets/"+file+".wav").duplicate()
 if looping:
  player.stream.loop_mode = AudioStreamWAV.LOOP_FORWARD
  player.stream.loop_end = roundi(player.stream.get_length()*player.stream.mix_rate)
 player.volume_db = -7
 player.play()

func caption(text):
 hint.text = text + "\nSpace to interact    •    Drag to orbit    •    Wheel to zoom"

func group(at:Vector3,parent=null):
 var part := Node3D.new()
 (parent if parent else pivot).add_child(part)
 part.position = at
 return part

func surface(color):
 var mat := StandardMaterial3D.new()
 mat.albedo_color = Color(palette.get(color,color))
 if color in ["brass","steel","brushed","b1_copper"]:
  mat.metallic = 0.52
  mat.roughness = 0.34
 return mat

func shape(mesh,at,size,color,rot:=Basis.IDENTITY,parent=null):
 var part := MeshInstance3D.new()
 part.mesh = mesh
 part.material_override = surface(color)
 part.transform = Transform3D(rot.scaled_local(size),at)
 (parent if parent else pivot).add_child(part)
 return part

func _box(color,at,size,rot:=Basis.IDENTITY,parent=null):
 return shape(BoxMesh.new(),at,size,color,rot,parent)

func cylinder(color,at,height,diameter,rot:=Basis.IDENTITY,parent=null):
 var mesh := CylinderMesh.new()
 mesh.height = 1
 mesh.radial_segments = 24
 return shape(mesh,at,Vector3(diameter,height,diameter),color,rot,parent)

func pipe(color,a,b,d,parent=null):
 return cylinder(color,(a+b)*0.5,a.distance_to(b),d,Basis(Quaternion(Vector3.UP,(b-a).normalized())),parent)

func ball(color,at,size,parent=null):
 var mesh := SphereMesh.new()
 mesh.height = 1
 return shape(mesh,at,size,color,Basis.IDENTITY,parent)

func build(): pass
func act(): pass
func tick(_delta): pass
