# Adapted by Aethercode from game/manor_details.gd
# Original SHA-256 122610b4e8fb906052a663532d9378363de836b8f3f789c58dd80e380feef5d5
extends "res://stage.gd"
const ASH="655b52"
const PATINA="986838"
const GOLD="d4a561"
enum {STONE,BRASS}
var glow := OmniLight3D.new()
var fire:Node3D
func _block(c,p,size,_kind,rot:=Basis.IDENTITY): _box(c,p,size,rot)
func _turn(c,p,h,d,_kind,rot:=Basis.IDENTITY): cylinder(c,p,h,d,rot)

func build():
 target.y = 1.66
 radius = 6.47
 elevation = .14
 _block("423831",Vector3(0,1.632,-.27),Vector3(2.585,3.25,.209),STONE)
 _block(ASH,Vector3(0,.079,0),Vector3(3.096,.158,.749),STONE)
 _block("29211e",Vector3(0,.934,-.15),Vector3(1.961,1.552,.082),STONE)
 for i in 9:
  for k in 6:
   var x = (k-2.5)*.354+(.091 if i%2 else 0.)
   _block("443730",Vector3(x,.239+i*.154,-.108),Vector3(.344,.142,.058),STONE)
 # Carved lintel and projecting keystone over the arched inner reveal.
 _block("85796a",Vector3(0,1.712,-.039),Vector3(2.666,.487,.522),STONE)
 for s in [-1.,1.]:
  var x = s*1.169
  _block(ASH,Vector3(x,.856,-.061),Vector3(.515,1.39,.619),STONE)
  for h in [.273,1.388]:
   _block("99866e",Vector3(x,h,0),Vector3(.573,.199,.663),STONE)
  for dx in [-.132,.132]:
   _turn("938271",Vector3(x+dx,.821,.235),1.02,.188,STONE)
   for y in [.411,1.239]:
    _turn("b39977",Vector3(x+dx,y,.235),.063,.224,STONE)
  for i in 9:
   var u = (i+.5)/9.
   var angle = atan(.654*u)
   _block("9a8773" if i%2 else "846e5e",Vector3(s*.923*u,1.505-u*u*.296,.065),
    Vector3(.1*sqrt(1.+pow(.654*u,2.)),.279,.438),STONE,Basis(Vector3.BACK,-s*angle))
 _turn(PATINA,Vector3(0,1.581,.29),.082,.298,BRASS,Basis(Vector3.RIGHT,PI/2))
 _block(GOLD,Vector3(0,1.579,.337),Vector3(.113,.113,.042),BRASS,Basis(Vector3.BACK,PI/4))
 for strip in [[1.877,.138,2.871,.573],[1.978,.071,3.006,.696],[2.053,.091,3.1,.744],
   [3.242,.12,2.71,.365],[3.343,.092,2.981,.425]]:
  _block("918476",Vector3(0,strip[0],-.37+strip[3]*.5),Vector3(strip[2],strip[1],strip[3]),STONE)
 _block("665c51",Vector3(0,2.642,-.218),Vector3(2.47,1.091,.291),STONE)
 for i in 11:
  _turn("777065",Vector3((i-5)*.208,2.657,-.081),1.013,.185,STONE)
 for i in 23:
  _block("766557",Vector3((i-11)*.119,1.85,.206),Vector3(.065,.090,.076),STONE)
 # A quatrefoil carved into the centre of the overmantel.
 var crest = Vector3(0,2.656,.02)
 var face := Basis(Vector3.RIGHT,PI/2)
 _turn("a29075",crest,.106,1.,STONE,face)
 _turn("514638",crest+Vector3.BACK*.067,.063,.891,STONE,face)
 for side in 4:
  var axis = Vector3.UP.rotated(Vector3.BACK,side*PI*.5)
  _turn("b7a385",crest+Vector3.BACK*.113+axis*.212,.071,.37,STONE,face)
  _turn("524634",crest+Vector3.BACK*.135+axis*.212,.046,.296,STONE,face)
  ball(PATINA,crest+Vector3.BACK*.162+axis*.233,Vector3(.123,.123,.052))
 _block(GOLD,crest+Vector3.BACK*.144,Vector3(.194,.194,.08),BRASS,Basis(Vector3.BACK,PI/4))
 for i in 4:
  cylinder("37271b",Vector3(0,.242+i*.071,.2),1.31,.17,Basis(Vector3.BACK,PI*.5+i*.14))
 fire = group(Vector3(0,.351,.24))
 for i in 11:
  ball("ff8025",Vector3((i-5)*.121,.16,0),Vector3(.236,.3+sin(i*17.)*.12,.161),fire)
 fire.add_child(glow)
 glow.position.z = .33
 glow.light_color = Color("ff7c32")
 glow.omni_range = 3.7
 fire.visible = false
 caption("Manor   /   Light the hearth")

func act():
 play("interact")
 fire.visible = active
 caption("Manor   /   Douse the hearth" if active else "Manor   /   Light the hearth")

func tick(_delta):
 glow.light_energy = 2.1 + sin(elapsed*12.)*.38
 for i in 11:
  fire.get_child(i).scale.y = .45 + sin(elapsed*7.+i*13.)*.215
