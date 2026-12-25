# Adapted by Aethercode from game/utility_geometry.gd
# Original SHA-256 e3a329aaf7d6f89a28e57178bb9aa0074457b3a6812fc404b513b56ed580068d
extends "res://stage.gd"
var rotor:Node3D
func _box_switch(p,size,c): _box(c,p,size)
func path(c,points,d):
 for i in range(1,points.size()): pipe(c,points[i-1],points[i],d)
func build():
 radius = 7.2
 target.y = 1.12
 orbit = .94
 _box_switch(Vector3(0,.075,0),Vector3(5.65,.15,2.09),"cement")
 _box_switch(Vector3(-1.06,.85,0),Vector3(2.76,1.16,1.42),"b1_cast")
 _box_switch(Vector3(-2.548,1.153,0),Vector3(.361,1.75,1.77),"steel")
 for j in 25:
  _box("b1_iron",Vector3(-2.733,.437+.061*j,0),Vector3(.092,.041,1.53),Basis(Vector3.BACK,.37))
 for x in [-2.48,-1.81,-.51,.755,1.914]:
  _box("steel",Vector3(x,.243,0),Vector3(.184,.166,1.734))
  for z in [-.418,.418]:
   _box("b1_iron",Vector3(x,.429,z),Vector3(.133,.267,.289))
 for side in [-1.,1.]:
  var z = side*.89
  for y in [.179,.32]:
   _box("steel",Vector3(0,y,z),Vector3(5.48,.051,.223))
  _box("b1_iron",Vector3(0,.249,z),Vector3(5.43,.104,.086))
  for j in 9:
   var x = -2.56+j*.625
   pipe("b1_panel",Vector3(x,.314,z),Vector3(x,.38,z),.071)
  # Six rocker covers on each bank, injection gear and a heat shield.
  for j in 6:
   var x = -1.99+j*.387
   var roll = Basis(Vector3.RIGHT,side*.46)
   _box("b1_cast",Vector3(x,1.402,side*.43),Vector3(.372,.674,.506),roll)
   _box("b1_iron",Vector3(x,1.666,side*.576),Vector3(.343,.157,.511),roll)
   _box("bulk",Vector3(x,1.741,side*.609),Vector3(.326,.075,.443),roll)
   _box("steel",Vector3(x,1.21,z*.866),Vector3(.286,.41,.13))
   for h in 3: _box("bulk",Vector3(x,1.11+.1*h,z*.933),Vector3(.195,.023,.033))
   path("b1_copper",[Vector3(x,.708,z),Vector3(x+.042,.861,z),Vector3(x+.042,1.326,z),Vector3(x,1.495,side*.672)],.027)
   pipe("b1_panel",Vector3(x,.733,z),Vector3(x,.795,z),.058)
   pipe("steel",Vector3(x,.48,z*.89),Vector3(x,.686,z*.89),.186)
  pipe("b1_copper",Vector3(-2.32,.71,z),Vector3(.64,.71,z),.083)
  pipe("steel",Vector3(-2.21,1.91,side*.29),Vector3(.351,1.91,side*.29),.264)
  for x in [-2.17,-1.6,-.25,.23]:
   pipe("b1_panel",Vector3(x,1.91,side*.29),Vector3(x+.068,1.91,side*.29),.296)

 var axis = Vector3(0,1.195,0)
 pipe("b1_cast",axis+Vector3.RIGHT*.27,axis+Vector3.RIGHT*2.22,1.7)
 pipe("b1_iron",axis+Vector3.RIGHT*2.22,axis+Vector3.RIGHT*2.27,1.57)
 for i in 28:
  var rotation = Basis(Vector3.RIGHT,TAU*i/28.)
  _box("b1_cast",axis+Vector3.RIGHT*1.31+rotation.y*.862,Vector3(1.52,.085,.053),rotation)
  _box("steel",axis+Vector3.RIGHT*2.42+rotation.y*.781,Vector3(.615,.134,.14),rotation)
 rotor = group(axis+Vector3.RIGHT*2.43)
 for i in 9:
  var r = Basis(Vector3.RIGHT,TAU*i/9.)
  _box("b1_copper",r.y*.398,Vector3(.052,.594,.124),r*Basis(Vector3.UP,.46),rotor)
 pipe("steel",axis+Vector3.RIGHT*2.27,axis+Vector3.RIGHT*2.6,.39)
 caption("Standby generator   /   Start")

func act():
 if active: play("ambience_fan",true)
 else: music.stop()
 caption("Standby generator   /   Stop" if active else "Standby generator   /   Start")

func tick(delta):
 rotor.rotation.x += progress * delta * 8.
