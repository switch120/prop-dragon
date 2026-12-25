extends "res://stage.gd"
var foot:MeshInstance3D
var surfaces = ["grass","dirt","leaves","rock","sand","water","wood"]
func build():
 elevation = .72
 target.y = 0.
 radius = 5.9
 for i in 7:
  _box(["568351","9c633d","be773e","86958d","dabe84","5ea69c","7c4a23"][i],Vector3((i-3)*.74,-.08,0),Vector3(.69,.16,1.54))
 foot = ball("linen",Vector3(-2.22,.1,0),Vector3(.39,.19,.76))
 caption("Footsteps   /   Space to audition seven surfaces")

func act():
 var i = (turns-1)%7
 var variation = 1+floori((turns-1)/7.)%3
 foot.position = Vector3((i-3)*.74,.42,.16 if active else -.16)
 play("step_"+surfaces[i]+"_"+str(variation))
 caption(surfaces[i].capitalize()+"   /   Take "+str(variation))

func tick(delta):
 foot.position.y = move_toward(foot.position.y,.1,delta*3.)
