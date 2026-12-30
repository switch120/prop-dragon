extends SceneTree
# Run against an unpacked First Flight export with Godot 4.7.2, GL Compatibility.
# godot --import, then ATLAS_PATH=sterling-flight.webp godot --script /absolute/path/to/sterling-atlas.gd
const CELL = 480
func _initialize():
	call_deferred("bake")

func bake():
	var dragon = load("res://scripts/sterling.gd").new()
	root.add_child(dragon)
	var atlas = Image.create(8*CELL, 4*CELL, false, Image.FORMAT_RGBA8)
	for row in 4:
		for col in 8:
			var theta = col*TAU/8.0
			var fly = row >= 2
			var flap = maxf(0, sin(theta)) if row == 3 else 0.0
			dragon.phase = theta - (15 if row == 1 else 12)
			dragon.kick = flap
			var velocity = [0.0, 0.0, -150.0, 450.0][row]
			dragon.pose(theta/(6 if fly else 2.4), 1, 1, float(row == 1), fly, velocity, flap, 0, 0, false)
			dragon.cam.size = 2.92 if fly else 1.85
			await process_frame
			await RenderingServer.frame_post_draw
			var image = dragon.get_texture().get_image()
			image.flip_x()
			image.resize(CELL, CELL, Image.INTERPOLATE_LANCZOS)
			var rect = image.get_used_rect()
			print(row, " ", col, " ", rect)
			if rect.size.x == 0 or not Rect2i(3, 3, CELL-6, CELL-6).encloses(rect):
				push_error("Sterling must fit inside every cell")
				quit(1)
				return
			atlas.blit_rect(image, Rect2i(0,0,CELL,CELL), Vector2i(col,row)*CELL)
	var result = atlas.save_webp(OS.get_environment("ATLAS_PATH"), true, 0.95)
	quit(0 if result == OK else 1)
