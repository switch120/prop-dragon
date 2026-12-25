# Adapted by Aethercode from game/relay_office.gd
# Original SHA-256 74a78b8f739a6aca2f6ac25b5919e48213fac081a287423429e6ffb4054451e9
extends "res://stage.gd"
var arm:Node3D
var lamp:MeshInstance3D
func turned(color,at,axis,d,h):
 pipe(color,at,at+axis*h,d)
func tray(color,at,size,_edge,_lip,rot):
 _box(color,at,size,rot)

func build():
 target.y = 1.02
 radius = 2.58
 elevation = .56
 _box("walnut",Vector3(0,.792,.12),Vector3(2.5,.071,1.13))
 var center := Vector3(0,.93,.119)
 var rake := Basis(Vector3.RIGHT,.141)
 tray("rubber",center-rake.y*.035,Vector3(1.981,.726,.109),.016,.009,rake*Basis(Vector3.RIGHT,-PI*.5))
 _box("171b1b",center-rake.z*.343-rake.y*.078,Vector3(1.923,.129,.114))
 for side in [-1.,1.]:
  _box("brass",center+rake.z*.351*side+rake.y*.021,Vector3(1.943,.009,.011),rake)
 for side in [-1.,1.]:
  tray("walnut",center+Vector3.RIGHT*side,Vector3(.066,.724,.101),.019,.008,rake*Basis(Vector3.RIGHT,-PI*.5))
 # Raised faders and bus-select lamps are visible even at a grazing angle.
 for i in 14:
  var x = (i-6.5)*.131
  var offset = .119+sin(1.582*i)*.083
  _box("121819",center+rake*Vector3(x,.021,.143),Vector3(.022,.009,.336),rake)
  var cap := center+rake*Vector3(x,.04,offset)
  _box("linen" if i<11 else "paint",cap,Vector3(.061,.029,.039),rake)
  _box("rubber",cap+rake.y*.0148,Vector3(.054,.002,.004),rake)
  var id = ["mint","amber","171b1b","171b1b","171b1b"][i%5]
  _box(id,center+rake*Vector3(x,.025,-.077),Vector3(.044,.01,.023),rake)
  for j in 2:
   var knob = center+rake*Vector3(x,.019,-.138-j*.072)
   turned("rubber",knob,rake.y,.051,.047)
   turned("brushed",knob+rake.y*.047,rake.y,.041,.003)
   var turn := rake*Basis(Vector3.UP,sin(i*2.451+j)*2.12)
   _box("rubber",knob+turn*Vector3(0,.051,-.013),Vector3(.005,.002,.018),turn)
  for j in 3:
   var key := center+rake*Vector3(x+.044*(j-1),.028,-.278)
   _box("rubber",key,Vector3(.039,.016,.031),rake)
   _box("amber" if (i+j)%6==0 else "brushed",key+rake.y*.009,Vector3(.029,.004,.009),rake)

 var base = Vector3(-1.056,.84,-.22)
 pipe("steel",base,base+Vector3.UP*.55,.045)
 arm = group(base+Vector3.UP*.55)
 var tip = Vector3(.76,.16,.087)
 for i in [-1,1]:
  var origin = Vector3.UP*i*.035
  pipe("rubber",origin,tip+origin,.023,arm)
 ball("brass",tip,Vector3.ONE*.08,arm)
 cylinder("steel",tip-Vector3.UP*.13,.21,.093,Basis.IDENTITY,arm)
 ball("rubber",tip-Vector3.UP*.245,Vector3(.129,.16,.129),arm)
 lamp = _box("rubber",Vector3(.88,1.15,-.21),Vector3(.241,.081,.061))
 caption("Studio   /   Swing the boom on air")

func act():
 play("mix-cable")
 lamp.material_override = surface("paint" if active else "rubber")
 caption("Studio   /   Live" if active else "Studio   /   Standby")

func tick(_delta):
 arm.rotation.y = -.86 * progress
