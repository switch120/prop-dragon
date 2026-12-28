extends SceneTree

func _initialize():
    verify.call_deferred()

func tap(game,code):
    var key = InputEventKey.new()
    key.physical_keycode = code
    key.pressed = true
    game._input(key)

func play(game,actions,dt):
    for input in actions:
        if input is String:
            tap(game,input.to_upper().unicode_at(0))
        else:
            var keys = input[0]
            var d = Vector2(int("d" in keys)-int("a" in keys),int("s" in keys)-int("w" in keys))
            for frame in int(input[1]):
                if game.game == "cinder": game.drive(dt,d.y > 0)
                else: game.travel(dt,d)

# Runtime JSON uses floats, while the exact same layout baked into the
# downloaded controller uses integer coordinates and indices.
func integer_table(rows):
    for i in rows.size():
        if rows[i] is Array: integer_table(rows[i])
        else: rows[i] = int(rows[i])

func verify():
    var game = load("res://Main.tscn").instantiate()
    root.add_child(game)
    await process_frame
    game.set_process(false)
    var data = JSON.parse_string(FileAccess.get_file_as_string("res://routes.json"))
    for index in data.size():
        var r = data[index]
        tap(game,KEY_R)
        if game.night or game.score or game.outcome:
            push_error("Opening reset failed")
            quit(1)
            return
        if index == 0:
            # First run against the unmodified export including the opening.
            play(game,r.intro,0.016)
            if game.game in ["corsair","prism"]:
                # Finish the visible claim or turn without advancing the game.
                var final = [game.score,game.elapsed,game.outcome,game.focus]
                game.paused = true
                game._process(0.4)
                if not game.outcome or game.gesture_age != 0.0:
                    push_error("Final gesture missing or advanced while paused in "+game.game)
                    quit(1)
                    return
                game.paused = false
                for frame in 24: game._process(1.0/60)
                if game.gesture_age < 0.35 or final != [game.score,game.elapsed,game.outcome,game.focus]:
                    push_error("Final gesture failed to settle independently in "+game.game)
                    quit(1)
                    return
            game.queue_redraw()
            await process_frame
        else:
            game.second = r.after
            for rows in game.second.voyage.values(): integer_table(rows)
            game.score = game.b.n
            game.finish(true,"Cleared")
        tap(game,KEY_E)
        if not game.night or game.outcome:
            push_error("Second board unavailable")
            quit(1)
            return
        if index:
            game.b.n = int(r.count)
            game.b.speed = int(r.speed)
        else:
            game.queue_redraw()
            await process_frame
        play(game,r.actions,1.0/60)
        var stats = game.life == r.life and game.score == r.score and game.bag == r.bag and game.crossing == r.turn
        var choices = game.latches == r.latches and game.pirates == r.pirates and game.used_air == r.usedAir
        var clock = abs(game.elapsed-r.elapsed) < 0.01 and abs(game.reserve-r.reserve) < 0.1
        if not stats or not choices or not clock or game.outcome != r.outcome:
            push_error("Mismatch %s seed %d speed %d count %d, %s score %d turn %d fuel %.2f" % [game.game,r.seed,r.speed,r.count,game.outcome,game.score,game.crossing,game.reserve])
            quit(1)
            return
        if not index:
            game.queue_redraw()
            await process_frame
            tap(game,KEY_E)
            if not game.night or game.outcome or game.score:
                push_error("Stage replay failed")
                quit(1)
                return
    print("VOYAGE ",game.game," ",data.size())
    game.sound.stop()
    # Fixed-step tests run faster than the real audio mixer.
    OS.delay_msec(200)
    await create_timer(1.5).timeout
    game.queue_free()
    await process_frame
    quit(0)
