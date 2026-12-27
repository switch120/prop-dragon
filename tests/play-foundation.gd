extends SceneTree

# Read positions to plan input. No teleporting or editing the score.

func _initialize():
    run.call_deferred()

func release_movement():
    for key in ["left", "right", "forward", "back"]:
        Input.action_release(key)

func walk_to(game, destination: Vector3, goal = null, radius := 1.0):
    for tick in 1200:
        release_movement()
        if goal != null and not goal.visible:
            break
        var offset: Vector3 = destination - game.pilot.position
        # Steering is relative to the current view, even after aiming a shot.
        offset = offset.rotated(Vector3.UP, -game.yaw)
        if Vector2(offset.x, offset.z).length() < radius:
            break
        if absf(offset.x) > 0.08:
            Input.action_press("right" if offset.x > 0 else "left")
        if absf(offset.z) > 0.08:
            Input.action_press("back" if offset.z > 0 else "forward")
        await physics_frame
    release_movement()

func approach_and_fire(game, goal: Node3D, reach: float):
    # Leave room for a beetle to move while we turn. Recheck its bearing
    # every tick, and approach again if it drifts beyond the weapon's reach.
    for attempt in 6:
        await walk_to(game, goal.position, goal, reach - 3.0)
        for tick in 150:
            var offset: Vector3 = goal.position - game.pilot.position
            if not goal.visible or game.remaining <= 0:
                return
            if offset.length() > reach - 0.1:
                break
            var angle := angle_difference(game.yaw, atan2(-offset.x, -offset.z))
            if absf(angle) < 0.03:
                Input.action_press("action")
                await physics_frame
                Input.action_release("action")
                if not goal.visible:
                    return
                await physics_frame
            else:
                var turn := "turn_left" if angle > 0 else "turn_right"
                Input.action_press(turn)
                await physics_frame
                Input.action_release(turn)

func run():
    var manifest = JSON.parse_string(FileAccess.get_file_as_string("res://foundation.json"))
    var mode: String = manifest.recipe.mode
    var scenario: String = manifest.recipe.get("scenario", "")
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
    var initial_x: float = game.get_node("Goal0").position.x
    await physics_frame
    if scenario == "swarm" and is_equal_approx(initial_x, game.get_node("Goal0").position.x):
        push_error("First beetle did not move")
    if scenario == "airmail" and not is_equal_approx(game.pilot.position.y, 2.7):
        push_error("Plane did not reach flight altitude")
    if scenario in ["reactor", "umbra"]:
        # The first core is straight ahead but beyond the weapon's range.
        Input.action_press("action")
        await physics_frame
        Input.action_release("action")
        if game.score != 0:
            push_error("Shot from spawn destroyed an out-of-range core")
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
        if scenario in ["airmail", "harbor"]:
            for j in count:
                if j != i and game.get_node("Goal%d" % j).visible:
                    push_error("Route exposed goal %d while pursuing %d" % [j, i])
                    quit(1)
                    return
        if mode == "platform":
            # A jump can catch a goal while running. Completion freezes physics.
            Input.action_press("right")
            for tick in 360:
                if game.pilot.position.x >= goal.position.x - 2 or not goal.visible:
                    break
                await physics_frame
            Input.action_release("right")
            # The clock spring launches automatically. Do not press action.
            for tick in 150:
                if not goal.visible or (scenario != "clock" and game.grounded):
                    break
                await physics_frame
            if scenario != "clock" and goal.visible:
                if not game.grounded:
                    push_error("Could not get footing under star %d" % i)
                Input.action_press("action")
                await physics_frame
                Input.action_release("action")
                for tick in 75:
                    if not goal.visible:
                        break
                    await physics_frame
        elif scenario in ["swarm", "reactor", "umbra"]:
            await approach_and_fire(game, goal, 14.0 if scenario == "swarm" else 8.0)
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
            if scenario == "post" and i > 0 and i % 2 == 0:
                if game.letters != 0:
                    push_error("Two deliveries did not empty the mailbag")
                await walk_to(game, Vector3.ZERO)
                if game.letters != 2:
                    push_error("Mailbag did not refill at the post office")
            await walk_to(game, goal.position, goal)
            if mode in ["rpg", "sim"]:
                Input.action_press("interact")
                await physics_frame
                Input.action_release("interact")
            if scenario in ["spirit", "lotus"]:
                if game.score != i or not goal.visible:
                    push_error("Kitten %d scored before reaching home" % i)
                    quit(1)
                    return
                await walk_to(game, Vector3.ZERO, goal)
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
