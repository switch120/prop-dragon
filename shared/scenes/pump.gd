# Adapted by Aethercode from game/utility_geometry.gd
# Original SHA-256 e3a329aaf7d6f89a28e57178bb9aa0074457b3a6812fc404b513b56ed580068d
extends "res://stage.gd"
var gauge:Node3D
var wheel:Node3D
func path(c,points,d):
 for i in range(1,points.size()): pipe(c,points[i-1],points[i],d)
func turned(c,at,axis,h,d):
 pipe(c,at,at+axis*h,d)
func band(c,at,axis,r,h,_steps=32):
 pipe(c,at-axis*h*.5,at+axis*h*.5,r*2.)
func fastener(at,axis,d):
 pipe("brass",at,at+axis*.084,d)

func build():
 radius = 6.24
 target.y = 1.08
 elevation = .29
 _box("cement",Vector3(0,.089,0),Vector3(4.85,.178,1.92))
 var center = Vector3(-.576,1.177,-.128)
 for x in [-1.316,1.054]:
  ball("b1_panel",center+Vector3.RIGHT*x,Vector3(.902,1.548,1.548))
 pipe("b1_panel",center-Vector3.RIGHT*1.316,center+Vector3.RIGHT*1.054,1.548)
 for x in [-1.625,.228]:
  _box("steel",Vector3(x,.413,-.128),Vector3(.234,.473,1.185))
  _box("bulk",Vector3(x,.197,-.128),Vector3(.51,.058,1.472))
  band("steel",Vector3(x,1.177,-.128),Vector3.RIGHT,.778,.059,64)
  for z in [-.754,.478]:
   for dx in [-.17,.17]:
    pipe("b1_panel",Vector3(x+dx,.217,z),Vector3(x+dx,.279,z),.061)
 _box("steel",Vector3(1.727,.371,-.178),Vector3(1.076,.384,.814))
 turned("b1_cast",Vector3(1.741,.825,-.178),Vector3.RIGHT,1.064,.716)
 for j in 13:
  turned("steel",Vector3(1.35+.067*j,.825,-.178),Vector3.RIGHT,.031,.804)
 var endcap = Vector3(2.273,.825,-.178)
 band("brushed",endcap,Vector3.RIGHT,.332,.033)
 for j in 8:
  fastener(endcap+Vector3.UP.rotated(Vector3.RIGHT,TAU*j/8.)*.286,Vector3.RIGHT,.036)
 for x in [1.48,2.019]:
  pipe("b1_cast",Vector3(x,.891,-.178),Vector3(x,1.451,-.178),.322)
  pipe("steel",Vector3(x,1.402,-.178),Vector3(x,1.507,-.178),.387)
  pipe("b1_copper",Vector3(x,1.506,-.178),Vector3(x,1.708,-.178),.096)
 path("b1_copper",[Vector3(2.161,1.699,-.178),Vector3(1.031,1.699,-.178),
  Vector3(.719,1.381,-.178)],.121)
 path("steel",[Vector3(-1.943,.924,.167),Vector3(-1.943,.641,.609),
  Vector3(1.174,.641,.609),Vector3(1.174,.948,.609),Vector3(1.174,.948,-.178)],.125)
 var dial = Vector3(1.746,1.329,.385)
 _box("steel",dial-Vector3.BACK*.149,Vector3(.715,.61,.282))
 pipe("brass",dial-Vector3.BACK*.02,dial+Vector3.BACK*.046,.566)
 pipe("linen",dial+Vector3.BACK*.046,dial+Vector3.BACK*.054,.506)
 gauge = group(dial+Vector3.BACK*.084)
 _box("rubber",Vector3(0,.092,0),Vector3(.019,.22,.013),Basis.IDENTITY,gauge)
 for i in 17:
  var r = Basis(Vector3.BACK,1.9-i*.2375)
  _box("rubber" if i<14 else "paint",dial+r.y*.226+Vector3.BACK*.062,Vector3(.014,.044,.009),r)
 wheel = group(Vector3(.633,.655,.886))
 pipe("steel",wheel.position-Vector3.BACK*.299,wheel.position+Vector3.BACK*.081,.085)
 for i in 16:
  var r = Basis(Vector3.BACK,TAU*i/16.)
  _box("paint",r.y*.227,Vector3(.096,.039,.045),r,wheel)
  if i%4==0: pipe("paint",Vector3.ZERO,r.y*.227,.032,wheel)
 caption("Coolant pump   /   Open valve")

func act():
 play("focus_servo")
 caption("Coolant pump   /   Close valve" if active else "Coolant pump   /   Open valve")

func tick(_delta):
 wheel.rotation.z = TAU*progress
 gauge.rotation.z = 1.9-smoothstep(.1,1.,progress)*3.05
