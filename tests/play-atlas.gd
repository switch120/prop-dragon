extends SceneTree
# Repeat the winning keyboard routes from the browser rehearsal with fixed 16 ms steps.
func _initialize():
    verify.call_deferred()

# Exercise the physical positions used by KeyboardEvent.code in Studio.
func key_event(physical, pressed):
    var event = InputEventKey.new()
    event.physical_keycode = physical
    event.keycode = {KEY_A: KEY_Q, KEY_W: KEY_Z}.get(physical, physical)
    event.pressed = pressed
    return event

func verify():
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    game.set_process(false)
    var routes = {
        "prism":" d d dd d ",
        "burrow":"awwsddsdwwssasswaawass",
        "corsair":"ss d w a ",
        "batter":" w  e s w e"
    }
    var moves = {
        "kindle":[["ds",27],["d",2],["dw",28],["w",49],["as",64],["a",31],["",65],["aw",55],["a",31],["as",35],["s",53],["dw",55],["d",54]],
        "trench":[["aw",5],["a",32],["",240],["s",30],["ds",53],["ds",41],["d",35],["dw",6],["d",129],["a",143],["aw",130],["",65],["d",116],["ds",73],["aw",64],["a",22],["aw",10],["a",94]]
    }
    if game.game == "cinder":
        for gate in game.b.pieces:
            var lane = gate[1]
            if lane == -1:
                lane = 0
                while lane in [gate[0],gate[2]]: lane += 1
            for j in abs(game.focus-lane): game.act(KEY_RIGHT if lane>game.focus else KEY_LEFT)
            game.act(KEY_SPACE)
            var prior = game.crossing
            for frame in 180:
                game.drive(0.016,false)
                if game.crossing != prior: break
        if game.life != 3: push_error("Unexpected road damage")
    elif game.game in routes:
        for k in routes[game.game]:
            game._input(key_event(k.to_upper().unicode_at(0), true))
    else:
        for leg in moves[game.game]:
            for k in leg[0]:
                Input.parse_input_event(key_event(k.to_upper().unicode_at(0), true))
            Input.flush_buffered_events()
            for i in leg[1]: game._process(0.016)
            for k in leg[0]:
                Input.parse_input_event(key_event(k.to_upper().unicode_at(0), false))
            Input.flush_buffered_events()
    game.queue_redraw()
    await process_frame
    print("FINISH ",game.game," ",game.outcome," ",game.score,"/",game.b.n)
    if game.score < game.b.n or game.outcome == "" or game.life <= 0:
        quit(1)
        return
    game.act(KEY_R)
    var reset = game.score == 0 and game.outcome == ""
    # The headless test clock runs faster than the real audio mixer.
    game.sound.stop()
    OS.delay_msec(200)
    await create_timer(1.5).timeout
    game.queue_free()
    await process_frame
    quit(0 if reset else 1)
