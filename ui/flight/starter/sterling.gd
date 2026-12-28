extends SubViewport
## Sterling, a little silver sky dragon. Reusable on his own with no asset files.
## Add this script to a SubViewport and call pose() from your game's update loop.
const SILVER = "b4cedf"
const PEARL = "fff3d3"
const SLATE = "455578"
const TEAL = "127b91"
const SURF = "46e5d6"
const GOLD = "ffb74e"
const INK = "111530"

var cam := Camera3D.new()
var root := Node3D.new()
var head := Node3D.new()
var tail := Node3D.new()
var wings := []
var legs := []
var eyes := []
var materials := {}
var phase := 0.0
var turn := -2.13
var fly := 0.0
var speed := 0.0

func material(color:String):
	if not materials.has(color):
		var m = StandardMaterial3D.new()
		m.albedo_color = Color(color)
		m.roughness = .45
		m.metallic = .22 if color==SILVER else .06
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		materials[color] = m
	return materials[color]

func part(parent:Node3D,shape:Mesh,at:Vector3,color:String):
	var piece = MeshInstance3D.new()
	piece.mesh = shape
	piece.material_override = material(color)
	parent.add_child(piece)
	piece.position = at
	return piece

func oval(parent:Node3D,at:Vector3,r:Vector3,color:String):
	var ball = SphereMesh.new()
	ball.radial_segments = 20
	ball.rings = 11
	var piece = part(parent,ball,at,color)
	piece.scale = r*2.0
	return piece

func bone(parent:Node3D,a:Vector3,b:Vector3,base:float,tip:float,color:String):
	var rod = CylinderMesh.new()
	rod.radial_segments = 12
	rod.bottom_radius = base
	rod.top_radius = tip
	rod.height = a.distance_to(b)
	var piece = part(parent,rod,(a+b)*.5,color)
	piece.quaternion = Quaternion(Vector3.UP,a.direction_to(b))
	return piece

func wing(side:int):
	var pivot = Node3D.new()
	root.add_child(pivot)
	wings.append(pivot)
	pivot.position = Vector3(-.04,.015,.105*side)
	var elbow = Vector3(-.18,.26,.20*side)
	var tips = [Vector3(-.55,.51,.48*side),Vector3(-.55,.22,.55*side),
		Vector3(-.48,.03,.46*side),Vector3(-.38,-.11,.32*side),Vector3(-.20,-.12,.07*side)]
	bone(pivot,Vector3.ZERO,elbow,.051,.034,SILVER)
	oval(pivot,elbow,Vector3.ONE*.046,GOLD)
	bone(pivot,elbow,elbow+Vector3(.018,.12,.025*side),.032,0,PEARL)
	for i in tips.size():
		var a:Vector3 = tips[i]
		bone(pivot,elbow,a,.024 if i==0 else .014,.004,SLATE)
		if i==tips.size()-1:break
		var b:Vector3 = tips[i+1]
		var notch = (a+b)*.34+elbow*.32
		var sheet = SurfaceTool.new()
		sheet.begin(Mesh.PRIMITIVE_TRIANGLES)
		for p in [elbow,a,notch,elbow,notch,b]:sheet.add_vertex(p)
		sheet.generate_normals()
		part(pivot,sheet.commit(),Vector3.ZERO,TEAL if i%2==0 else "269fae")
		bone(pivot,notch,a,.008,.004,SURF)
		bone(pivot,notch,b,.008,.004,SURF)

func face(side:int):
	var socket = Node3D.new()
	head.add_child(socket)
	socket.position = Vector3(.087,.038,.139*side)
	socket.rotation.y = .42*side
	eyes.append(socket)
	oval(socket,Vector3.ZERO,Vector3(.066,.086,.029),SLATE)
	oval(socket,Vector3(.002,0,.009*side),Vector3(.061,.078,.029),PEARL)
	oval(socket,Vector3(.014,0,.022*side),Vector3(.047,.068,.025),SURF)
	oval(socket,Vector3(.021,.009,.034*side),Vector3(.034,.055,.018),INK)
	oval(socket,Vector3(.034,.034,.046*side),Vector3.ONE*.015,"ffffff")
	oval(socket,Vector3(.013,-.009,.048*side),Vector3.ONE*.006,"ffffff")
	oval(head,Vector3(.258,-.023,.059*side),Vector3(.016,.011,.014),INK)
	oval(head,Vector3(.032,-.048,.16*side),Vector3(.042,.016,.01),TEAL)
	bone(head,Vector3(-.09,.10,.094*side),Vector3(-.19,.24,.145*side),.061,.035,SLATE)
	bone(head,Vector3(-.19,.24,.145*side),Vector3(-.31,.31,.15*side),.037,0,GOLD)
	bone(head,Vector3(-.152,.189,.126*side),Vector3(-.168,.21,.135*side),.05,.047,PEARL)
	bone(head,Vector3(-.095,.03,.101*side),Vector3(-.24,.12,.26*side),.063,0,TEAL)

func paws(side:int,front:bool):
	var hip = Node3D.new()
	legs.append(hip)
	root.add_child(hip)
	hip.position = Vector3(.11 if front else -.183,-.16,.12*side)
	oval(hip,Vector3(0,-.04,0),Vector3(.072,.104,.064) if front else Vector3(.109,.125,.091),SILVER)
	bone(hip,Vector3(0,-.068,0),Vector3(.018,-.213,0),.054,.043,SLATE)
	oval(hip,Vector3(.017,-.178,0),Vector3(.057,.021,.052),GOLD)
	oval(hip,Vector3(.043,-.224,0),Vector3(.091,.049,.067),SILVER)
	for i in [-1,0,1]:
		oval(hip,Vector3(.107,-.242,.034*i),Vector3(.044,.025,.021),PEARL)

func _ready():
	size=Vector2i(640,640)
	transparent_bg=true
	own_world_3d=true
	msaa_3d=Viewport.MSAA_2X
	add_child(cam)
	cam.projection=Camera3D.PROJECTION_ORTHOGONAL
	cam.position=Vector3(0,.12,3)
	cam.look_at(Vector3.ZERO)
	var env=Environment.new()
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color("d5ebff")
	env.ambient_light_energy=.64
	cam.environment=env
	for item in [[Vector3(1,2,2),"ffecd6",1.02],[Vector3(-2,1,-2),"60edff",2.7],[Vector3(-2,0,1),"afbbff",.52]]:
		var sun=DirectionalLight3D.new()
		add_child(sun)
		sun.position=item[0]
		sun.look_at(Vector3.ZERO)
		sun.light_color=Color(item[1])
		sun.light_energy=item[2]
	add_child(root)
	root.add_child(head)
	root.add_child(tail)
	head.position=Vector3(.217,.181,0)
	tail.position=Vector3(-.18,-.13,0)
	oval(root,Vector3(-.048,-.12,0),Vector3(.283,.198,.178),SILVER)
	oval(root,Vector3(.096,-.08,0),Vector3(.157,.229,.158),SILVER).rotation.z=-.43
	oval(root,Vector3(.146,-.09,0),Vector3(.127,.211,.14),PEARL).rotation.z=-.35
	oval(root,Vector3(.24,.007,0),Vector3(.04,.048,.041),GOLD)
	oval(head,Vector3.ZERO,Vector3(.203,.18,.181),SILVER)
	oval(head,Vector3(.142,-.109,0),Vector3(.145,.059,.127),PEARL)
	oval(head,Vector3(.16,-.085,0),Vector3(.144,.045,.136),INK)
	oval(head,Vector3(.157,-.056,0),Vector3(.157,.069,.145),SILVER)
	for i in 3:
		var p=Vector3(-.019-i*.06,.148-i*.016,0)
		bone(head,p,p+Vector3(-.09,.105,.002),.044,0,TEAL if i else SURF)
	for side in [-1,1]:
		face(side)
		wing(side)
		paws(side,true)
		paws(side,false)
	var curve=[Vector3.ZERO,Vector3(-.159,-.06,0),Vector3(-.32,-.13,0),
		Vector3(-.462,-.14,0),Vector3(-.59,-.055,0),Vector3(-.64,.07,0)]
	for i in 5:
		var radius=.116-i*.019
		oval(tail,curve[i],Vector3.ONE*radius,SILVER)
		bone(tail,curve[i],curve[i+1],radius,radius-.019,SILVER)
		bone(tail,curve[i]+Vector3.UP*radius*.65,curve[i]+Vector3(-.05,radius+.068,0),.033,0,TEAL)
	for i in [-1,0,1]:
		bone(tail,curve.back(),curve.back()+Vector3(.087*i,.155-.052*abs(i),0),.037,0,SURF if i==0 else TEAL)
	pose(0,1,1,0,false,0,0,0,0,false)

func pose(t:float,dt:float,face_dir:float,run:float,airborne:bool,vy:float,flap:float,breath:float,dash:float,portrait:bool):
	var ease=1.0-exp(-dt*14)
	turn=lerpf(turn,-PI/2+1.18*face_dir,ease)
	fly=lerpf(fly,float(airborne),ease)
	speed=lerpf(speed,clampf(run,0,1) if not airborne else 0.0,ease)
	phase+=dt*(10+speed*5)
	cam.size=1.85+.36*fly
	root.rotation=Vector3(0,turn,fly*(clampf(vy/3200,-.2,.2)-.15)-.11*dash)
	root.position=Vector3(.063*face_dir,.035*speed+.01*speed*sin(phase*2),0)
	head.rotation.z=.054*sin(t*2.4)-.13*breath+.11*fly
	head.rotation.y=.12*sin(t*1.4) if portrait else 0.0
	tail.rotation.y=.36*sin(t*2)
	tail.rotation.z=.09*sin(t*3)-.24*fly
	for eye in eyes:eye.scale.y=.08 if fmod(t,4.1)>3.98 else 1.0
	for i in 2:
		wings[i].rotation.x=(1 if i else -1)*(.18+.084*sin(t*3)+fly*(.42+.35*sin(t*6))+flap*.67)
	for i in 4:
		legs[i].rotation.z=sin(phase+(PI if i==1 or i==2 else 0))*.6*speed-.76*fly
