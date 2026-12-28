extends SceneTree

# Use the real controller and action map. Route planning reads the scene but
# never moves nodes, advances the tide or grants objectives by editing state.
var game
var scene: PackedScene

func _initialize():
    run.call_deferred()

func check(ok: bool, message: String):
    if not ok:
        push_error(message)
        quit(1)

func start():
    game = scene.instantiate()
    root.add_child(game)
    await physics_frame
    await physics_frame

func unload_game():
    # The simulated run advances much faster than the real-time mixer.
    for cue in ["pickup", "pulse", "jump", "relay"]:
        game.get_node(cue).stop()
    OS.delay_msec(200)
    game.queue_free()
    await process_frame

func reload_game():
    await unload_game()
    await process_frame
    await start()

func press(key: String):
    Input.action_press(key)
    await physics_frame
    Input.action_release(key)
    await physics_frame

func toggle_motion():
    for pressed in [true, false]:
        var event := InputEventKey.new()
        event.physical_keycode = KEY_M
        event.pressed = pressed
        Input.parse_input_event(event)
        await process_frame
        await physics_frame

func walk_to(x: float, z: float):
    for tick in 3000:
        var delta := Vector2(x, z) - Vector2(game.pilot.position.x, game.pilot.position.z)
        if delta.length() < 0.35:
            return
        var key_x := "right" if delta.x > 0 else "left"
        var key_z := "back" if delta.y > 0 else "forward"
        if absf(delta.x) > 0.15:
            Input.action_press(key_x)
        if absf(delta.y) > 0.15:
            Input.action_press(key_z)
        await physics_frame
        Input.action_release(key_x)
        Input.action_release(key_z)
    check(false, "Could not walk from %s to (%s, %s)" % [game.pilot.position, x, z])

func collect(i: int):
    var goal: Node3D = game.get_node("Goal%d" % i)
    var lamp: OmniLight3D = game.get_node("Relay%d/Lamp" % i)
    await walk_to(goal.position.x, goal.position.z)
    check(goal.visible and not lamp.visible, "Site collected before pressing E")
    game.get_node("relay").stop()
    game.get_node("pickup").stop()
    await press("interact")
    check(game.get_node("relay").playing == (i < 3), "Latch should play only for repairs")
    check(game.get_node("pickup").playing == (i >= 3), "Relics should keep the pickup cue")
    check(not goal.visible and lamp.visible, "Missed site %d" % i)
    check(not goal.get_node("Marker").visible, "Claimed diamond remained visible")

func run():
    scene = load("res://Main.tscn")
    await start()
    if FileAccess.file_exists(game.save_path):
        check(false, "Run this test in a disposable project without an existing save")
        return
    check(game.hint().contains("Marsh coupling"), "Expected a nearby repair before an optional relic")
    if game.has_node("Goal3"):
        check(game.markers[3].scale.x > 2.0, "Distant cave marker too small")
    await press("interact")
    check(not game.crossed, "Ferry launched without repairs")
    await press("action")
    check(game.pilot.position.y > 0 and game.get_node("jump").playing, "Jump or jump cue failed")
    await walk_to(0, 22)
    if game.has_node("Goal4"):
        check(not game.markers[4].visible, "Far chamber visible through tunnel mouth")
        check(game.get_node("Relay4").position.x < -2.5, "Echo relay blocks causeway")
    await walk_to(0, 12)
    if game.has_node("Goal4"):
        check(game.markers[3].visible and game.markers[4].visible, "Missing nearby diamonds inside tunnel")
        check(game.markers[3].scale.x > game.markers[4].scale.x, "Closest pickup needs the large diamond")
    if game.has_node("Goal3"):
        check(game.hint().contains("· Crystal grotto"), "Cave should reveal the local relic")
        await collect(3)
    await walk_to(0, 0)
    Input.action_press("right")
    for tick in 180:
        await physics_frame
    Input.action_release("right")
    check(game.pilot.position.x > 3.8 and game.pilot.position.x < 4.3, "Walked through cave")
    Input.action_press("turn_left")
    for tick in 47:
        await physics_frame
    Input.action_release("turn_left")
    check(game.view.position.distance_to(game.pilot.position) < 3, "Camera did not retract")
    Input.action_press("turn_right")
    for tick in 47:
        await physics_frame
    Input.action_release("turn_right")
    await walk_to(0, 0)
    if game.has_node("Goal4"):
        await collect(4)
    check(game.jobs == 0, "A relic incorrectly counted as a repair")
    await walk_to(0, -20)
    await walk_to(-38, -20)
    await collect(0)
    check(is_equal_approx(game.pilot.position.y, 6.0), "Ridge floor height mismatch")
    await walk_to(-38, -20)
    await walk_to(game.get_node("Goal2").position.x, -20)
    var mill: Node3D = game.get_node("Mill")
    check(is_zero_approx(mill.rotation.z), "Mill already running")
    await collect(2)
    var blade_angle := mill.rotation.z
    await physics_frame
    check(not is_equal_approx(blade_angle, mill.rotation.z), "Crank did not start the mill")
    check(game.jobs == 2 and not game.crossed, "Expected a launch prompt after two repairs")
    await walk_to(0, -20)
    await walk_to(0, 36)
    check(game.hint().contains("Launch ferry"), "Missing return prompt")
    await press("interact")
    check(game.get_node("pulse").playing, "Ferry should keep the pulse cue")
    var ferry_x: float = game.get_node("Ferry").position.x
    for tick in 15:
        await physics_frame
    check(game.crossed and game.get_node("Ferry").position.x != ferry_x, "Ferry did not launch")
    while fmod(game.tide, 4.0) > 3.5:
        await physics_frame
    await toggle_motion()
    var still_tide: float = game.tide_ring.position.y
    for tick in 8:
        await physics_frame
    check(game.reduced_motion and is_equal_approx(game.get_node("Ferry").position.x, 8.0), "Ferry still moving")
    check(is_equal_approx(mill.rotation.z, PI / 4.0), "Powered windmill should stop diagonally")
    check(is_equal_approx(game.tide_ring.position.y, still_tide), "Tide still rippling")
    await toggle_motion()
    check(not game.reduced_motion, "Could not restore moving effects")
    var saved: int = game.flags
    await reload_game()
    check(game.crossed and game.flags == saved and game.get_node("Relay0/Lamp").visible, "Save did not resume")
    await walk_to(40, 36)
    await walk_to(40, game.get_node("Goal1").position.z)
    for tick in 500:
        if game.tide > 4.1 and game.tide < 7.8:
            break
        await physics_frame
    check(game.hint().contains("low tide"), "Missing tide countdown")
    check(game.tide_ring.position.y > 0.5, "Submerged coupling not marked")
    var high_color: Color = game.tide_ring.material_override.albedo_color
    await press("interact")
    check(game.jobs == 2 and not game.get_node("relay").playing, "Collected a submerged coupling")
    for tick in 260:
        if game.tide < 3.8:
            break
        await physics_frame
    check(game.tide_ring.position.y < 0.2, "Water level failed to recede")
    check(game.tide_ring.material_override.albedo_color != high_color, "No low tide tint")
    await collect(1)
    await reload_game()
    check(game.jobs == 3 and game.hint() == "Night ferry running", "Night ferry did not persist")
    await press("restart")
    check(not FileAccess.file_exists(game.save_path), "Restart kept progress on disk")
    await reload_game()
    check(game.flags == 0 and not game.crossed and game.get_node("Goal0").visible, "Restart failed")
    await unload_game()
    print("VERIFIED adventure Complete!")
    quit()
