extends "res://stage.gd"
var trail:MeshInstance3D
func build():
 radius = 6.8
 target.y = 1.17
 elevation = .48
 _box("82684c",Vector3(0,-.09,0),Vector3(4.5,.18,3.6))
 trail = _box("ffffff",Vector3(.25,.006,.45),Vector3(1.8,.009,2.37))
 trail.material_override.albedo_texture = load("res://assets/ground-tracks.png")
 trail.material_override.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
 for i in 6:
  var p = [Vector3(-1.77,0,-1.11),Vector3(.34,0,-1.41),Vector3(1.75,0,-.9),Vector3(-1.67,0,.96),Vector3(1.8,0,1.3),Vector3(-.68,0,-1.33)][i]
  var top = p+Vector3(.23*cos(i),2.2+.54*sin(i*3.9),.06)
  var tree = pipe("ffffff",p,top,.17+.06*sin(i))
  tree.material_override.albedo_texture = load("res://assets/eucalyptus-bark.png")
  for j in 4:
   var end = top+Vector3(.42*sin(j*2.),.28*cos(j*2.3),.38*cos(j*2.))
   pipe("776045",p.lerp(top,.65),end,.059)
   ball(["597d4e","627e5a","6c865c","839952"][j],end,Vector3(1.04,.56,.83))
 for i in 6:
  _box("ffffff",Vector3(-1.12,.06,.19*i),Vector3(.78,.105,.178)).material_override.albedo_texture = load("res://assets/grove-timber.png")
 caption("Woodland   /   Hide the track decal")

func act():
 trail.visible = not active
 play("step_leaves_1")
 caption("Woodland   /   Reveal tracks" if active else "Woodland   /   Hide tracks")
