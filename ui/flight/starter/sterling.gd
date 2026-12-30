extends SubViewport
## Sterling is rendered from his skinned GLB every frame. Flight and ground
## movement use the same hierarchy, including the extra paw and sail joints.
var cam := Camera3D.new()
var body: Node3D
var rig: Skeleton3D
var hot: OmniLight3D
var phase := 0.0
var direction := -0.62
var speed := 0.0
var fly := 0.0
var leap := 0.0
var kick := 0.0
var recoil := 0.0
var tucked := 0.0
var loft := 0.0
var joints := {}

func _ready():
	size = Vector2i(640,640)
	transparent_bg = true
	own_world_3d = true
	render_target_update_mode = SubViewport.UPDATE_ALWAYS
	msaa_3d = Viewport.MSAA_2X
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = 1.34
	cam.position = Vector3(0,0.14,3)
	add_child(cam)
	cam.look_at(Vector3.ZERO)
	var env = Environment.new()
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("f0faff")
	env.ambient_light_energy = 0.65
	cam.environment = env
	for key in [[Vector3(1.8,2,2.1),"fff3e6",0.98],[Vector3(-1.7,1.3,-1.7),"c3efff",2.5],[Vector3(-2,0,2),"ffc1ab",0.36]]:
		var lamp = DirectionalLight3D.new()
		add_child(lamp)
		lamp.position = key[0]
		lamp.look_at(Vector3.ZERO)
		lamp.light_color = Color(key[1])
		lamp.light_energy = key[2]
	hot = OmniLight3D.new()
	hot.light_color = Color("ff9635")
	hot.omni_range = 1.05
	hot.light_energy = 0
	add_child(hot)
	body = preload("res://art/sterling.glb").instantiate()
	add_child(body)
	rig = body.find_children("*","Skeleton3D",true,false)[0]
	for i in rig.get_bone_count():
		joints[rig.get_bone_name(i)] = i
	assert(joints.size()==16)

func turn(joint:String,x:float,y:=0.0,z:=0.0):
	rig.set_bone_pose_rotation(joints[joint],Quaternion.from_euler(Vector3(x,y,z)*PI/180.0))

func pose(t:float, dt:float, face:float, run:float, airborne:bool, vy:float, flap:float, breath:float, dash:float, portrait:bool):
	var ease = 1.0-exp(-dt*15)
	direction = lerpf(direction,face,ease)
	speed = lerpf(speed,run if not airborne else 0.0,ease)
	fly = lerpf(fly,float(airborne),ease)
	kick = lerpf(kick,flap,ease*0.8)
	leap = lerpf(leap,clampf(vy/900.0,-1,1),ease)
	recoil = lerpf(recoil,breath,ease)
	tucked = lerpf(tucked,dash,ease)
	phase += dt*(12.0+speed*3.0)
	# Keep the coiled tail behind the paws in either direction. The painter
	# mirrors this view at the turn, without reflecting the rig or its bones.
	var facing = -absf(direction)
	var idle = sin(t*2.4)
	var stride = sin(phase)*speed
	var push = cos(phase)*speed
	cam.size=1.85+1.07*fly+.08*speed
	var wing = kick*7.0+fly*(-14+18*sin(t*6))+speed*4*sin(phase+.8)
	var head = 3*sin(t*1.1) if portrait else 0.0
	loft = (1.0+sin(phase*2-.5))*0.016*speed
	body.rotation.y = facing*(.91+.17*fly)
	body.rotation.x = .28*fly-.085*leap+.065*speed+.07*tucked
	body.position = (body.basis.y-Vector3.UP)*.23 + Vector3(.015*facing,loft+.041*speed+.02*fly,0)
	turn("Chest",-1.4*idle+4*speed+fly*4-4*leap+3*recoil)
	turn("Neck",-idle-13*fly-4*recoil,-facing*5)
	turn("Head",-3+idle*1.3+head-3*speed-3*fly+3*recoil,-3*facing+1.5*sin(t),1.2*cos(t*1.45))
	for side in [-1,1]:
		var suffix = ".L" if side==1 else ".R"
		turn("Wing"+suffix,2-22*fly,side*(5+idle-14*fly+wing*.04),-side*(2+wing))
		turn("Sail"+suffix,-2*idle,side*wing*.08,-side*wing*.19)
		turn("Fore"+suffix,side*stride*15+13*fly-7*leap+10*tucked)
		turn("Hind"+suffix,-side*push*17+fly*9+4*speed)
	turn("Coil",0,7+59*fly+2*cos(t*3),-14*fly)
	turn("Tail",4*fly-2.5*idle,7+3*sin(t*3-.6)+46*fly,-3*fly)
	turn("Fan",5*fly+3*cos(t*3),5+35*fly+3*sin(t*3-1.2))
	turn("Tail.Tip",4*fly,6+5*sin(t*3-1.8)+27*fly,-3+7*cos(t*3))
	hot.position = Vector3(facing*.56,.02,.28)
	hot.light_energy = recoil*.65
