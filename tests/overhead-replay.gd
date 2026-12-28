extends SceneTree
# Replay every stock project through its actual input actions, then compare
# seed variants against the preview's objective checkpoints at fixed 60 Hz.
const ACTION := {"D":"right", "A":"left", "W":"forward", "S":"back", "E":"interact", "R":"restart"}
var held := ""

func _initialize():
    verify.call_deferred()

func keys(value: String):
    for k in held:
        if k not in value: Input.action_release(ACTION[k])
    for k in value:
        if k not in held: Input.action_press(ACTION[k])
    held = value

func verify():
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    current_scene = game
    await physics_frame
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://keys.json"))
    for seg in data.presses:
        keys(seg[0])
        for tick in int(seg[1]): await physics_frame
        if not game.second and game.REGION.scenario == "post":
            var address := -1
            var closest := INF
            for i in game.TOTAL:
                var resident: Node3D = game.get_node("Goal%d" % i)
                if not resident.visible or game.letters == 0: continue
                var distance := resident.position.distance_squared_to(game.pilot.position)
                if distance < closest:
                    closest = distance
                    address = i
            for i in game.TOTAL:
                if game.get_node("Goal%d/Ring" % i).visible != (address == i):
                    push_error("Wrong delivery ring at ", game.pilot.position, " after ", game.score, " letters")
                    quit(1)
                    return
        if seg[2] == "opening" and (game.second or game.score != game.TOTAL):
            push_error("Opening route stopped at ",game.score," ",game.get_node("Overlay/Status").text)
            quit(1)
            return
        if seg[2] == "begin" and not game.second:
            push_error("Failed to advance to act II")
            quit(1)
            return
    if not game.second or game.score != game.TOTAL or not "Complete" in game.get_node("Overlay/Status").text:
        push_error("Act II stopped at ",game.score," ",game.pos," ",game.get_node("Overlay/Status").text)
        quit(1)
        return
    print("FINISH ",game.activity," ",game.score,"/",game.TOTAL)
    # Drain queued audio before the accelerated test reloads the scene.
    for node in game.get_children():
        if node is AudioStreamPlayer: node.stop()
    OS.delay_msec(210)
    await process_frame
    keys("R")
    await physics_frame
    keys("")
    await physics_frame
    if not current_scene or current_scene.second or current_scene.score != 0:
        push_error("Failed to reset")
        quit(1)
        return
    current_scene.set_physics_process(false)
    var script = load("res://controller.gd")
    var errors := 0
    for trial in data.variants:
        var s = script.new()
        s.start_district(trial.plan)
        var at := 0
        for seg in trial.op:
            var axis := Vector2(int("D" in seg[0])-int("A" in seg[0]),int("S" in seg[0])-int("W" in seg[0]))
            var action := int({"E":1,"S":4,"W":8,"A":16,"D":32}.get(seg[0],0))
            for tick in int(seg[1]):
                s.advance(axis.normalized(),action if tick == 0 else 0)
            if seg[2] == "flip" and "Next " + s.address(s.junction()) not in s.tip():
                push_error("Wrong target in ",s.tip())
                errors += 1
            if seg[2] != "":
                var observed := [s.score,s.marked,s.ticks,s.calm,s.lowered,s.ride,s.demand,s.carried,s.timid]
                if observed.map(func(v): return int(v)) != trial.checks[at].map(func(v): return int(v)):
                    if errors < 3:
                        push_error("Seed ",trial.plan.seed," ",seg[2]," expected ",trial.checks[at]," observed ",observed)
                    errors += 1
                    break
                at += 1
        s.free()
    print("SEEDS ",data.variants.size()," errors ",errors)
    await process_frame
    quit(int(errors > 0))
