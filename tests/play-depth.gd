extends SceneTree

func _initialize():
    call_deferred("route")

func route():
    change_scene_to_file("res://Main.tscn")
    await scene_changed
    var game=current_scene
    var name="vault" if game.VAULT else "tide"
    var render=OS.get_cmdline_user_args().has("render")
    game.set_physics_process(not render)
    var previous=-1
    var action=false
    for i in 9000:
        if render and (game.stage!=previous or game.won or (not action and game.jump>0.2)):
            var id=str(game.stage)
            if game.won:id="win"
            elif game.jump>0.2:
                action=true
                id="slam"
            previous=game.stage
            game.queue_redraw()
            await RenderingServer.frame_post_draw
            root.get_texture().get_image().save_png("/proof/native-"+name+"-"+id+".png")
        if game.won and game.score==game.PLAN.count:
            print("FINISH ",name," frames ",i," hp ",game.hp)
            for player in game.sounds.values():
                player.stop()
            game.queue_free()
            # Let the audio mixer release the final one-shots before teardown.
            var end=Time.get_ticks_msec()+220
            while Time.get_ticks_msec()<end:
                await process_frame
                OS.delay_msec(5)
            quit()
            return
        var h=game.hero
        var goal=Vector2(480,46) if game.VAULT else h+Vector2(300,0)
        var best=INF
        for foe in game.foes:
            if h.distance_to(foe.at)<best:
                best=h.distance_to(foe.at)
                goal=foe.at
        var closest=INF
        for item in game.loot:
            if h.distance_to(item)<closest:
                closest=h.distance_to(item)
                goal=item
        var move=goal-h
        move.x=signf(move.x) if absf(move.x)>12 else 0
        move.y=signf(move.y) if absf(move.y)>12 else 0
        if render:
            game.tick(1.0/60.0,move,true,best<140)
        else:
            var controls={"left":move.x<0,"right":move.x>0,"forward":move.y<0,
                "back":move.y>0,"action":true,"interact":best<140}
            for key in controls:
                if controls[key]:Input.action_press(key)
                else:Input.action_release(key)
            await physics_frame
    print("Failed ",name," ",game.hp," ",game.score)
    quit(1)
