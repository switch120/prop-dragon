    # Append to tests/play-foundation.gd after completing the opening with input.
    for high in [true,false]:
        Input.action_press("interact")
        await physics_frame
        Input.action_release("interact")
        await physics_frame
        if not game.second or not game.found.is_empty():
            push_error("Could not start or replay course")
            quit(1)
            return
        for idx in count:
            var target: float = game.COURSE.steps[idx][0]+(0 if high or game.CLOCK else 115)
            for tick in 480:
                if game.found.has(idx): break
                var close: bool = absf(game.pilot.position.x-target)<10
                if close: Input.action_release("right")
                else: Input.action_press("right")
                if (close and game.grounded and not game.CLOCK) or (game.CLOCK and not close and idx>0):
                    Input.action_press("action")
                else: Input.action_release("action")
                await physics_frame
            Input.action_release("action")
            Input.action_release("right")
            if not game.found.has(idx):
                push_error("Stage 2 stalled: %d at %s" % [idx,game.pilot.position])
                quit(1)
                return
        if (not game.CLOCK and game.upper!=(count if high else 0)) or not game.get_node("Overlay/Status").text.begins_with("Complete!"):
            push_error("Wrong route or no result message")
            quit(1)
            return
        print("VERIFIED course ",scenario," ",game.get_node("Overlay/Status").text)
    game.get_node("bonus_sound").stop()
