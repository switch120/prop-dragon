extends SceneTree
# Lab runner for trusted copies inside an isolated Linux container. This is
# not an isolation boundary. The caller supplies a disposable, offline project.
var focus:Node3D
var eye=Camera3D.new()
var center=Vector3.ZERO
var radius=1.
var yaw=.55
var pitch=.53
var scale_factor=1.
var alone=false
var hidden=[]
var player:AnimationPlayer
var clips=[]
var clip=-1
var overlay=Label.new()
var panel=CanvasLayer.new()
func _initialize(): build.call_deferred()
func fail(reason):
	printerr("Review unavailable. ",reason)
	quit(2)
func build():
	if OS.get_name()!="Linux" or ProjectSettings.globalize_path("res://").trim_suffix("/")!="/work/game":
		fail("Use the disposable review runner.")
		return
	if "interactive" in OS.get_cmdline_user_args():
		interactive(JSON.parse_string(FileAccess.get_file_as_string("/work/control/plan.json")))
		return
	var plan=JSON.parse_string(FileAccess.get_file_as_string("/work/out/plan.json"))
	if not plan is Dictionary or plan.get("format")!="copper-model-plan-1" or not plan.get("sceneTest") is Dictionary:
		fail("Choose a plan with a scene instance.")
		return
	var location=plan.sceneTest
	var scene=location.get("scene","")
	var target=location.get("node","")
	if not scene is String or not target is String or not scene.ends_with(".tscn") or target=="":
		fail("Invalid scene location.")
		return
	for name in [scene,target]:
		if name.begins_with("/") or ":" in name or "\\" in name or ".." in name.split("/"):
			fail("Expected project-relative paths.")
			return
	var packed=load("res://"+scene)
	if not packed is PackedScene:
		fail("Scene unavailable.")
		return
	var world=packed.instantiate()
	var candidate=world.get_node_or_null(NodePath(target))
	if not candidate is Node3D or not candidate.scene_file_path.to_lower().ends_with(".glb") or FileAccess.get_sha256(candidate.scene_file_path)!=plan.get("source"):
		world.free()
		fail("The selected node no longer matches the source GLB.")
		return
	root.add_child(world)
	current_scene=world
	frame_world(world,candidate)
	print("FRAMED ",scene," / ",target," meshes ",focus.find_children("*","MeshInstance3D",true,false).size()," actions ",clips.size())
	if "smoke" in OS.get_cmdline_user_args():
		for i in 3:await process_frame
		var first=eye.position
		command(KEY_RIGHT)
		if first==eye.position:
			fail("Orbit failed.")
			return
		command(KEY_I)
		for item in hidden:
			if item.visible:
				fail("Isolation failed.")
				return
		var previous=hidden.duplicate()
		command(KEY_I)
		for item in previous:
			if not item.visible:
				fail("Scene visibility was not restored.")
				return
		command(KEY_R)
		if clips.size():
			command(KEY_N)
			command(KEY_SPACE)
			if player.is_playing():
				fail("Pause failed.")
				return
			command(KEY_SPACE)
			if not player.is_playing():
				fail("Resume failed.")
				return
		for i in 3:await process_frame
		RenderingServer.force_draw()
		var image=root.get_texture().get_image()
		if not image or image.save_jpg("/work/out/scene.jpg",.94)!=OK:
			fail("Could not render scene.")
			return
		print("SCENE OK ",image.get_size())
		quit()
func view():
	eye.global_position=center+Vector3(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch))*radius*2.53*scale_factor
	eye.look_at(center)
	overlay.text=focus.name+"   /   "+("Isolated" if alone else "Scene")+"     Arrows orbit    Wheel zoom    I isolate    R reset    Esc exit"
	if clips.size():overlay.text+="    N next clip    Space pause"
func command(key):
	match key:
		KEY_ESCAPE:quit()
		KEY_LEFT:yaw-=.15
		KEY_RIGHT:yaw+=.15
		KEY_UP:pitch=minf(pitch+.1,1.45)
		KEY_DOWN:pitch=maxf(pitch-.1,-1.45)
		KEY_R:
			yaw=.55
			pitch=.53
			scale_factor=1.
		KEY_I:
			alone=not alone
			if alone:
				for node in current_scene.find_children("*","GeometryInstance3D",true,false):
					if node!=focus and not focus.is_ancestor_of(node) and not node.is_ancestor_of(focus) and node.visible:
						node.hide()
						hidden.append(node)
			else:
				for node in hidden:
					if is_instance_valid(node):node.show()
				hidden.clear()
		KEY_N:
			if clips.size():
				if player:player.stop()
				clip=(clip+1)%clips.size()
				player=clips[clip][0]
				player.play(clips[clip][1])
		KEY_SPACE:
			if player:
				if player.is_playing():player.pause()
				else:player.play()
	view()
func handle(event):
	if event is InputEventKey and event.pressed:command(event.keycode)
	if event is InputEventMouseButton and event.pressed:
		if event.button_index==MOUSE_BUTTON_WHEEL_UP:scale_factor=maxf(.05,scale_factor*.85)
		if event.button_index==MOUSE_BUTTON_WHEEL_DOWN:scale_factor=minf(18.,scale_factor/.85)
		view()

func frame_world(world,candidate):
	focus=candidate
	var visuals=focus.find_children("*","MeshInstance3D",true,false)
	if focus is MeshInstance3D:visuals.append(focus)
	var box
	for node in visuals:
		if node.mesh and node.is_visible_in_tree():
			var bounds=node.global_transform*node.get_aabb()
			box=bounds if box==null else box.merge(bounds)
	if box==null:
		fail("No visible mesh.")
		return
	center=box.get_center()
	radius=maxf(.01,box.size.length()*.5)
	for a in focus.find_children("*","AnimationPlayer",true,false):
		for item in a.get_animation_list():
			if item!="RESET":clips.append([a,item])
	root.add_child(eye)
	eye.current=true
	eye.fov=42
	eye.near=radius*.001
	eye.far=radius*200.
	if world.find_children("*","DirectionalLight3D",true,false).is_empty():
		var key=DirectionalLight3D.new()
		key.rotation_degrees=Vector3(-53,-35,0)
		key.light_energy=1.6
		root.add_child(key)
	if world.find_children("*","WorldEnvironment",true,false).is_empty():
		var env=Environment.new()
		env.background_mode=Environment.BG_COLOR
		env.background_color=Color("#233041")
		env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color=Color("#edf4ff")
		env.ambient_light_energy=.58
		eye.environment=env
	root.add_child(panel)
	panel.add_child(overlay)
	panel.layer=112
	overlay.position=Vector2(16,12)
	overlay.add_theme_color_override("font_outline_color",Color.BLACK)
	overlay.add_theme_constant_override("outline_size",6)
	root.window_input.connect(handle)
	view()

# An unprivileged container reads a single command slot. Frames return on
# stdout. No file written by game code is opened by the host.
var driver
var live_plan
var serial=0
var sequence=0
var running=false
var capture
var held={}
var live_target
var game_mode=false
func interactive(plan):
	live_plan=plan
	game_mode=plan.mode=="gameplay"
	if game_mode:
		var path=plan.scene
		var packed=load(path)
		if not packed is PackedScene:
			fail("Missing game scene.")
			return
		var world=packed.instantiate()
		if plan.has("adapter"):
			driver=load("res://__copper/adapter.gd").new()
			driver.prepare(world)
		root.add_child(world)
		current_scene=world
		if driver:
			if not driver.attach(world,int(plan.adapter)):
				fail("Cannot prepare this action.")
				return
		for i in (6 if driver else 3):await process_frame
		if driver:
			live_target=driver.target()
			if not contains_source(live_target):
				fail("Game target changed.")
				return
		elif plan.has("node"):
			live_target=world.get_node_or_null(NodePath(plan.node))
			if not contains_source(live_target):
				fail("Scene target changed.")
				return
		if not root.get_camera_3d() and live_target is Node3D:
			frame_world(world,live_target)
			panel.hide()
	else:
		var scene=load(plan.scene)
		if not scene is PackedScene:
			fail("Missing scene.")
			return
		var world=scene.instantiate()
		var instance=world.get_node_or_null(NodePath(plan.node))
		if not instance is Node3D or not contains_source(instance):
			world.free()
			fail("Scene target changed.")
			return
		root.add_child(world)
		current_scene=world
		live_target=instance
		frame_world(world,instance)
		panel.hide()
	for i in 2:await process_frame
	paused=true
	capture=AudioEffectCapture.new()
	capture.buffer_length=.25
	AudioServer.add_bus_effect(0,capture)
	var steps=0
	var refresh=true
	var tick=0
	while true:
		if steps==0 and not running:paused=true
		if refresh or tick>=6 or (steps==0 and tick>0 and not running):
			RenderingServer.force_draw()
			var image=root.get_texture().get_image()
			if image==null:
				fail("Frame unavailable.")
				return
			if image.get_width()>768:image.resize(768,maxi(1,roundi(image.get_height()*768./image.get_width())))
			var target=live_target
			if game_mode and not is_instance_valid(target) and is_instance_valid(current_scene):
				for child in current_scene.find_children("*","Node3D",true,false):
					if child.scene_file_path==live_plan.model:
						live_target=child
						target=child
						break
			var visible=is_instance_valid(target) and target is Node3D and target.is_visible_in_tree()
			var detail=driver.info() if driver else ""
			if is_instance_valid(player):detail=player.assigned_animation
			sequence+=1
			var packet={"seq":sequence,"ack":serial,"running":running,"visible":visible,"detail":detail,"clips":clips.size(),"camera":eye.is_inside_tree(),"isolated":alone,"image":Marshalls.raw_to_base64(image.save_jpg_to_buffer(.81))}
			if tick or refresh:
				var audio=capture.get_buffer(capture.get_frames_available())
				if audio.size()>0:
					packet["audio"]=Marshalls.raw_to_base64(audio.to_byte_array())
					packet["rate"]=AudioServer.get_mix_rate()
			print("PD_FRAME ",JSON.stringify(packet))
			refresh=false
			tick=0
		var file=FileAccess.open("/work/control/input.json",FileAccess.READ)
		if file:
			var data=JSON.parse_string(file.get_as_text())
			file.close()
			if data is Dictionary and data.id>serial:
				serial=int(data.id)
				var key=data.key
				refresh=true
				if key=="stop":
					quit()
					return
				elif key=="play":running=true
				elif key=="pause":
					running=false
					steps=0
				elif key=="step":
					running=false
					steps=1
				elif key=="advance":steps=12
				elif key=="clip" and clips.size():
					command(KEY_N)
					running=true
				elif key=="action" and data.index>=0 and data.index<plan.actions.size():
					var action=plan.actions[int(data.index)]
					if driver:driver.press(action.name)
					else:
						var ev=InputEventAction.new()
						ev.action=action.name
						ev.pressed=true
						Input.parse_input_event(ev)
						Input.action_press(action.name)
						held[action.name]=int(data.get("ticks",action.ticks))
					steps=maxi(steps,int(data.get("ticks",action.ticks))+1)
				elif key=="zoomIn" or key=="zoomOut":
					scale_factor=clampf(scale_factor*(.8 if key=="zoomIn" else 1.25),.05,18.)
					view()
				elif eye.is_inside_tree():
					var keys={"left":KEY_LEFT,"right":KEY_RIGHT,"up":KEY_UP,"down":KEY_DOWN,"reset":KEY_R,"isolate":KEY_I}
					if key in keys:command(keys[key])
		if steps>0 or running:
			paused=false
			steps=maxi(0,steps-1)
			tick+=1
			OS.delay_msec(14)
			await process_frame
			for name in held.keys():
				held[name]-=1
				if held[name]<=0:
					var ev=InputEventAction.new()
					ev.action=name
					ev.pressed=false
					Input.parse_input_event(ev)
					Input.action_release(name)
					held.erase(name)
		else:
			OS.delay_msec(45)
			await process_frame

func contains_source(node):
	if not is_instance_valid(node):return false
	if FileAccess.get_sha256(live_plan.model)!=live_plan.source:return false
	if node.scene_file_path==live_plan.model:return true
	for sub in node.find_children("*","Node3D",true,false):
		if sub.scene_file_path==live_plan.model:return true
	return false
