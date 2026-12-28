extends Node2D
## Scene director and input. The same controls drive both controller and keyboard.
const Flight = preload("res://scripts/flight.gd")
const Dragon = preload("res://scripts/sterling.gd")
const Painter = preload("res://scripts/painter.gd")
const Score = preload("res://scripts/sounds.gd")
enum { TITLE, RUN, PAUSE, END }
var world = Flight.new()
var dragon = Dragon.new()
var painter = Painter.new()
var sounds = Score.new()
var state := TITLE
var t := 0.
var end_at := 0.
var intro := 0.
var pad := false
var hints := true
var cam := Vector2(-210,0)
var shake := Vector2.ZERO
var motes := []
var clicked := false

var use_shake := true

func _ready():
	get_tree().auto_accept_quit=false
	get_window().close_requested.connect(shutdown)
	bindings()
	add_child(dragon)
	add_child(sounds)
	painter.game=self
	add_child(painter)
	wire()
	dragon.pose(0,1,-.62,0,false,0,0,0,0,true)
	get_window().focus_exited.connect(func():
		if state==RUN:state=PAUSE)

func wire():
	world.fx.connect(burst)
	world.note.connect(sounds.play)

func bindings():
	var keys = {
		"leftward":[[KEY_A,KEY_LEFT],JOY_BUTTON_DPAD_LEFT],
		"rightward":[[KEY_D,KEY_RIGHT],JOY_BUTTON_DPAD_RIGHT],
		"soar":[[KEY_SPACE,KEY_W,KEY_UP],JOY_BUTTON_A],
		"ignite":[[KEY_F,KEY_J],JOY_BUTTON_X],
		"rush":[[KEY_SHIFT,KEY_K],JOY_BUTTON_B],
		"begin":[[KEY_ENTER,KEY_KP_ENTER],JOY_BUTTON_START],
		"rest":[[KEY_ESCAPE,KEY_P],JOY_BUTTON_BACK],
		"repeat_run":[[KEY_R],JOY_BUTTON_Y],
		"tips":[[KEY_H],JOY_BUTTON_RIGHT_SHOULDER],
		"mute":[[KEY_M],JOY_BUTTON_LEFT_SHOULDER],
		"still":[[KEY_V],JOY_BUTTON_RIGHT_STICK]
	}
	for action in keys:
		if InputMap.has_action(action):continue
		InputMap.add_action(action)
		for key in keys[action][0]:
			var ev=InputEventKey.new()
			ev.physical_keycode=key
			InputMap.action_add_event(action,ev)
		var button=InputEventJoypadButton.new()
		button.button_index=keys[action][1]
		InputMap.action_add_event(action,button)
	for sign_x in [-1,1]:
		var stick=InputEventJoypadMotion.new()
		stick.axis=JOY_AXIS_LEFT_X
		stick.axis_value=sign_x
		InputMap.action_add_event("leftward" if sign_x<0 else "rightward",stick)

func _input(event):
	if event is InputEventJoypadButton:pad=true
	elif event is InputEventKey and event.pressed:pad=false
	if event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.pressed:
		clicked=true
	if event is InputEventKey and event.pressed and not event.echo and event.keycode==KEY_F11:
		get_window().mode=Window.MODE_WINDOWED if get_window().mode==Window.MODE_FULLSCREEN else Window.MODE_FULLSCREEN

func begin():
	world=Flight.new()
	wire()
	motes.clear()
	cam=Vector2(-210,0)
	state=RUN
	intro=1.
	sounds.play("quill")

func _physics_process(dt):
	var tap=clicked
	clicked=false
	var confirm=Input.is_action_just_pressed("begin")
	var pause=Input.is_action_just_pressed("rest")
	var retry=Input.is_action_just_pressed("repeat_run")
	var jump=Input.is_action_just_pressed("soar")
	if Input.is_action_just_pressed("tips"):hints=not hints
	if Input.is_action_just_pressed("mute"):sounds.toggle()
	if Input.is_action_just_pressed("still"):use_shake=not use_shake
	if state==PAUSE:
		if pause or confirm or tap:state=RUN
		elif retry:begin()
		painter.queue_redraw()
		return
	t+=dt
	if state==TITLE:
		if pause:shutdown()
		if confirm or jump or tap:begin()
	elif state==END:
		if t-end_at>0.9:
			if retry or confirm or tap:begin()
			elif pause:state=TITLE
	elif pause or confirm:
		state=PAUSE
	elif state==RUN:
		intro=maxf(0,intro-dt*1.5)
		var vel=Input.get_axis("leftward","rightward")
		world.step(dt,vel,jump,Input.is_action_pressed("soar"),Input.is_action_pressed("ignite") or Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT),Input.is_action_just_pressed("rush"))
		if world.won:
			state=END
			end_at=t
	if state==RUN or state==PAUSE:
		var ahead=620-65*world.face
		var aim=clampf(world.pos.x-ahead,-325,9500)
		var h=world.floor_height+clampf((world.pos.y-world.floor_height-140)*.7,0.,185.)
		if world.pos.x>8750 and world.pos.y>540:
			h=clampf(world.pos.y-190,340,1090)
		cam.x=lerpf(cam.x,aim,1-exp(-dt*7.5))
		cam.y=lerpf(cam.y,h,1-exp(-dt*6.5))
		if absf(world.pos.x-cam.x-650)>1030:cam=Vector2(aim,h)
	elif state==END:
		cam=cam.lerp(Vector2(9440,995),1-exp(-dt*3))
		world.pos=world.pos.lerp(Vector2(10315,995),1-exp(-dt*4))
		if int((t-end_at)*60)%12==0:burst("flare",Flight.BELL,3)
	shake=Vector2(sin(t*113),cos(t*134))*world.shake if use_shake and state==RUN else Vector2.ZERO
	if state==TITLE:
		dragon.pose(t,dt,-.64+.08*sin(t*.83),0,false,0,0,0,0,true)
	elif state==END:
		dragon.pose(t,dt,-.61,0,false,0,0,0,0,true)
	else:
		var strike=sin(clampf(world.flap/.47,0,1)*PI)
		dragon.pose(t,dt,world.face,absf(world.vel.x)/552,not world.on_floor,world.vel.y,strike,maxf(world.breath_cd*3,0),float(world.dash>0),false)
	for i in range(motes.size()-1,-1,-1):
		var m=motes[i]
		m.at+=m.v*dt
		m.v.y-=m.gravity*dt
		m.life-=dt
		if m.life<=0:motes.remove_at(i)
	painter.queue_redraw()

func burst(kind:String,p:Vector2,n:int):
	for i in n:
		var v=Vector2.from_angle(randf()*TAU)*randf_range(60,360)
		var color=Color("fbc35e")
		var gravity=320
		match kind:
			"wind":color=Color("d5fff6");gravity=20
			"hurt":color=Color("ee5c94")
			"dust":color=Color("bfb095");v.y=abs(v.y)*.42;gravity=520
			"flare":color=Color("ffe595");v.y+=175
		motes.append({"at":p,"v":v,"gravity":gravity,"color":color,
			"life":randf_range(.24,.78),"size":randf_range(1.5,5)})


func shutdown():
	set_physics_process(false)
	for player in sounds.get_children():
		player.stop()
		player.stream=null
	# Allow the audio server to retire active playback before the tree closes.
	await get_tree().create_timer(.14).timeout
	get_tree().quit()
