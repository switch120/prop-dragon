extends SceneTree

func _initialize():
 call_deferred("verify")

func verify():
 var stage = load(ProjectSettings.get_setting("application/run/main_scene")).instantiate()
 root.add_child(stage)
 await process_frame
 assert(stage.pivot.get_child_count()>0)
 for i in 22:
  stage.trigger()
  stage._process(.6)
  await process_frame
  assert(stage.turns==i+1 and stage.hint.text.length()>0)
 if stage.name=="Demo" and OS.get_environment("EXPORT_DEMO")=="yes":
  var doc = GLTFDocument.new()
  var state = GLTFState.new()
  assert(doc.append_from_scene(stage.pivot,state)==OK)
  assert(doc.write_to_filesystem(state,"/previews/"+OS.get_environment("SCENE")+".glb")==OK)
 print("VERIFIED ",ProjectSettings.get_setting("application/config/name"))
 stage.cue.stop()
 stage.music.stop()
 stage.queue_free()
 await create_timer(.22).timeout
 quit()
