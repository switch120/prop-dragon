# Appended to the stock input test after it completes the opening.
    var checks = JSON.parse_string(FileAccess.get_file_as_string("res://checks.json"))
    var rows = checks.cases
    var total := 0
    for row in rows:
        var act = game.Route.new(row.config)
        var events := []
        for frame in row.inputs:
            for turn in int(frame[0]):
                var before: int = act.points
                act.tick(Vector2(frame[1],frame[2]),frame[3],bool(frame[4]),bool(frame[5]))
                if act.points != before: events.append(act.ticks)
        var valid = act.won() and act.boosts == row.boosts and act.time == row.time
        if events.size() != row.events.size():
            valid = false
        else:
            for i in events.size():
                if events[i] != row.events[i]: valid = false
        if not valid:
            push_error("Trace mismatch %s %s %s %s %s events %s != %s bonus %s != %s" % [row.config.scenario, row.config.seed, row.config.speed, row.variant, total, events, row.events, act.boosts, row.boosts])
        else: total += 1
    print("Compared ", total, "/", rows.size(), " action routes")
    if total != rows.size():
        quit(1)
        return
    # Enter the actual loaded second stage and use physical actions. Replay a
    # contrasting strategy, then verify that R restores the original scene.
    for row in checks.stock:
        Input.action_press("interact")
        await physics_frame
        Input.action_release("interact")
        await physics_frame
        if not game.route:
            push_error("Missing second round")
            quit(1)
            return
        for frame in row.inputs:
            for k in ["right","left","forward","back","turn_left","turn_right","action"]:
                Input.action_release(k)
            if frame[1]: Input.action_press("right" if frame[1]>0 else "left")
            if frame[2]: Input.action_press("back" if frame[2]>0 else "forward")
            if frame[3]: Input.action_press("turn_left" if frame[3]>0 else "turn_right")
            if frame[4] or frame[5]: Input.action_press("action")
            for turn in int(frame[0]): await physics_frame
        for k in ["right","left","forward","back","turn_left","turn_right","action"]:
            Input.action_release(k)
        await physics_frame
        if not game.route.won() or game.route.boosts != row.boosts:
            push_error("Input trace failed %s %s %s" % [scenario,row.variant,game.route.label()])
            quit(1)
            return
        print("Second round ",scenario," ",row.variant," ",game.route.label())
    for cue in ["pickup","pulse","jump","bonus_sound"]: game.get_node(cue).stop()
    OS.delay_msec(200)
    current_scene = game
    Input.action_press("restart")
    await physics_frame
    Input.action_release("restart")
    await physics_frame
    if not current_scene or current_scene.route or current_scene.score != 0:
        push_error("Reset did not restore the opening")
        quit(1)
        return
    print("Restored ",scenario)
    quit(0)
