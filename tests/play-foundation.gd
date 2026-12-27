extends SceneTree

# Read positions to plan input. No teleporting or editing the score.

func _initialize():
    run.call_deferred()

func run():
    var manifest = JSON.parse_string(FileAccess.get_file_as_string("res://foundation.json"))
    var mode: String = manifest.recipe.mode
    var count := int(manifest.recipe.count)
    for asset in manifest.assets:
        var path = "res://" + asset.path
        var resource = load(path)
        if path.ends_with(".glb"):
            if not (resource is PackedScene):
                push_error("GLB import failed: " + path)
            else:
                var model = resource.instantiate()
                var meshes = model.find_children("*", "MeshInstance3D", true, false)
                if meshes.is_empty() or meshes[0].mesh == null:
                    push_error("No imported geometry: " + path)
                model.free()
        elif path.ends_with(".wav"):
            if not (resource is AudioStream) or resource.get_length() <= 0.0:
                push_error("Audio import failed: " + path)
        elif not (resource is Texture2D) or resource.get_width() <= 0 or resource.get_height() <= 0:
            push_error("Texture import failed: " + path)
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await physics_frame
    if InputMap.action_get_events("turn_left")[0].physical_keycode != KEY_LEFT or InputMap.action_get_events("turn_right")[0].physical_keycode != KEY_RIGHT:
        push_error("Wrong turn keys")
    # Use only action input, starting at spawn and running the ordinary controller.
    var child_count: int = game.get_child_count()
    for i in count:
        var goal = game.get_node("Goal%d" % i)
        if game.score != i or not goal.visible:
            push_error("Goal %d already completed" % i)
            quit(1)
            return
        if mode == "platform":
            # Move along the floor, then jump directly under the star.
            Input.action_press("right")
            for tick in 360:
                if game.pilot.position.x >= goal.position.x - 2:
                    break
                await physics_frame
            Input.action_release("right")
            # A jump can also catch the next lower star while running.
            # Completion freezes physics, even when the pilot is midair.
            for tick in 120:
                if game.grounded or not goal.visible:
                    break
                await physics_frame
            if goal.visible:
                if not game.grounded:
                    push_error("Could not get footing under star %d" % i)
                Input.action_press("action")
                await physics_frame
                Input.action_release("action")
                for tick in 75:
                    if not goal.visible:
                        break
                    await physics_frame
        elif mode == "shooter":
            # Find the bearing of the target from spawn and turn until within
            # half a physics step (2 radians/sec, 60 ticks/sec). No yaw writes.
            var delta_pos: Vector3 = goal.position - game.pilot.position
            var bearing := atan2(-delta_pos.x, -delta_pos.z)
            var turn := "turn_left" if angle_difference(game.yaw, bearing) > 0 else "turn_right"
            for tick in 110:
                if absf(angle_difference(game.yaw, bearing)) <= 0.017:
                    break
                Input.action_press(turn)
                await physics_frame
            Input.action_release(turn)
            Input.action_press("action")
            await physics_frame
            Input.action_release("action")
        else:
            for tick in 950:
                if not goal.visible:
                    break
                var offset: Vector3 = goal.position - game.pilot.position
                if offset.length() < 1.0:
                    break
                for key in ["left", "right", "forward", "back"]:
                    Input.action_release(key)
                if absf(offset.x) > 0.08:
                    Input.action_press("right" if offset.x > 0 else "left")
                if absf(offset.z) > 0.08:
                    Input.action_press("back" if offset.z > 0 else "forward")
                await physics_frame
            for key in ["left", "right", "forward", "back"]:
                Input.action_release(key)
            if mode in ["rpg", "sim"]:
                Input.action_press("interact")
                await physics_frame
                Input.action_release("interact")
        await physics_frame
        await physics_frame
        if game.score != i+1 or goal.visible:
            push_error("Goal %d failed, score %s at %s vs target %s yaw %s" % [i, game.score, game.pilot.position, goal.position, game.yaw])
            quit(1)
            return
        if mode == "sim":
            var building = game.get_child(-1)
            if game.get_child_count() != child_count+i+1 or not building.visible or building.position.distance_to(goal.position) > 0.001:
                push_error("Landmark placement failed for goal %d" % i)
    if mode == "platform" and game.get_node("View").position.x < 1439:
        push_error("Side scrolling did not reach the second screen")
    if mode == "shooter" and game.remaining <= 0.0:
        push_error("Timed out")
    var label = game.get_node("Overlay/Status").text
    if not label.begins_with("Complete!") or not label.contains("%d / %d" % [count, count]) or game.score != count:
        push_error("No final completion message: " + label)
    for i in count:
        if game.get_node("Goal%d" % i).visible:
            push_error("Goal remained visible: %d" % i)
    print("VERIFIED ", mode, " ", label)
    game.set_physics_process(false)
    # --fixed-fps runs faster than the real-time audio mixer.
    for cue in ["pickup", "pulse", "jump"]:
        game.get_node(cue).stop()
    OS.delay_msec(200)
    await create_timer(1.5).timeout
    game.queue_free()
    await process_frame
    quit()
