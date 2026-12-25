extends "res://stage.gd"
# The model filename is bound when exporting this project's manifest.
const MODEL = "@MODEL@"
var player:AnimationPlayer
var names:PackedStringArray
func build():
 var model = load("res://assets/"+MODEL).instantiate()
 pivot.add_child(model)
 var bounds := AABB()
 var first := true
 for mesh in model.find_children("*","MeshInstance3D",true,false):
  var box:AABB = mesh.global_transform * mesh.get_aabb()
  bounds = box if first else bounds.merge(box)
  first = false
 var ratio := 1.9 / maxf(.0001,bounds.size[bounds.size.max_axis_index()])
 pivot.scale = Vector3.ONE*ratio
 pivot.position = -bounds.get_center()*ratio
 target = Vector3.ZERO
 radius = 3.8
 player = model.find_child("AnimationPlayer",true,false)
 if player:
  names = player.get_animation_list()
  names.erase("RESET")
  run_clip()
 else: caption("Turntable   /   Space to rotate")

func run_clip():
 var clip = names[turns%names.size()]
 player.get_animation(clip).loop_mode = Animation.LOOP_LINEAR
 player.play(clip,.15)
 caption(MODEL.get_basename().capitalize()+"   /   "+clip)

func act():
 if player: run_clip()
 else: caption("Turntable   /   "+("Rotating" if active else "Paused"))
 play("ui_select")

func tick(delta):
 if active and not player:
  orbit += delta*.67
  aim()
