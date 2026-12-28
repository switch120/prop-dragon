extends SceneTree

func _initialize():
    verify.call_deferred()

func tap(game,code):
    var key = InputEventKey.new()
    key.physical_keycode = code
    key.pressed = true
    game._input(key)

# Use the shipped opening routes before testing the remaining synthetic seeds.
func intro(game):
    if game.game == "batter":
        for k in " W  E S W E": tap(game,k.unicode_at(0))
    else:
        var moves = [[1,1,27],[1,0,2],[1,-1,28],[0,-1,49],[-1,1,64],[-1,0,31],[0,0,65],[-1,-1,55],[-1,0,31],[-1,1,35],[0,1,53],[1,-1,55],[1,0,54]]
        for m in moves:
            for i in m[2]: game.travel(0.016,Vector2(m[0],m[1]))

func verify():
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    game.set_process(false)
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://routes.json"))
    var keys = {"KeyE":KEY_E,"KeyU":KEY_U,"Space":KEY_SPACE,"down":KEY_DOWN}
    for index in data.size():
        var route = data[index]
        tap(game,KEY_R)
        if index == 0:
            intro(game)
        else:
            game.second = route.after
            game.score = game.b.n
            game.finish(true,"Cleared")
        tap(game,KEY_E)
        if index != 0: game.b.speed = int(route.speed)
        if not game.night or game.outcome:
            push_error("Night transition failed")
            quit(1)
            return
        for move in route.actions:
            if move[0] is String:
                tap(game,keys[move[0]])
                if index == 0 and move[0] in ["KeyU","KeyE"]:
                    game.queue_redraw()
                    await process_frame
            else:
                for i in int(move[2]):
                    game.travel(1.0/60,Vector2(move[0],move[1]))
        var stats = game.life == route.life and game.hut == route.hut and game.score == route.score and game.bag == route.bag
        var clock = abs(game.elapsed-route.elapsed) < 0.01 and abs(game.reserve-route.reserve) < 0.1
        if not stats or not clock or game.outcome != route.outcome:
            push_error("Mismatch at seed %d speed %d, %s score %d" % [route.seed,route.speed,game.outcome,game.score])
            quit(1)
            return
    game.queue_redraw()
    await process_frame
    game.act(KEY_R)
    print("NIGHT ",game.game," ",data.size())
    game.sound.stop()
    # The headless test clock runs faster than the audio mixer.
    OS.delay_msec(240)
    await create_timer(1.5).timeout
    game.queue_free()
    await process_frame
    quit(0)
