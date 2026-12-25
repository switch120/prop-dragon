extends "res://stage.gd"
var drone:Node3D
var rotors := []
func build():
 target.y = .73
 radius = 3.32
 cylinder("steel",Vector3(0,-.065,0),.13,2.)
 cylinder("rubber",Vector3(0,.005,0),.017,1.76)
 drone = group(Vector3(0,.24,0))
 ball("linen",Vector3.ZERO,Vector3(.52,.232,.72),drone)
 ball("amber",Vector3(0,.081,-.05),Vector3(.443,.163,.526),drone)
 _box("rubber",Vector3(0,-.077,.323),Vector3(.243,.148,.115),Basis.IDENTITY,drone)
 pipe("steel",Vector3(0,-.075,.351),Vector3(0,-.075,.413),.115,drone)
 for i in 4:
  var p = Vector3(.485*signf(sin(i*PI*.5+.2)),.073,.452*signf(cos(i*PI*.5+.2)))
  pipe("rubber",Vector3.ZERO,p,.091,drone)
  pipe("steel",p-Vector3.UP*.066,p+Vector3.UP*.067,.128,drone)
  pipe("rubber",p-Vector3.UP*.042,p*.74-Vector3.UP*.272,.035,drone)
  var hub = group(p+Vector3.UP*.093,drone)
  _box("b1_iron",Vector3.ZERO,Vector3(.58,.014,.061),Basis.IDENTITY,hub)
  ball("paint" if i%2 else "mint",Vector3.ZERO,Vector3(.059,.045,.059),hub)
  rotors.append(hub)
 caption("Survey drone   /   Launch")

func act():
 if active: play("vehicle_drone",true)
 caption("Survey drone   /   Land" if active else "Survey drone   /   Launch")

func tick(delta):
 drone.position.y = .24+smoothstep(0.,1.,progress)*(.91+sin(elapsed*2.1)*.059)
 for i in 4: rotors[i].rotation.y += delta*minf(1.,progress*5.)*(29. if i%2 else -29.)
 if not active and progress==0.: music.stop()
