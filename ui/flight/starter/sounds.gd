extends Node
var wind := AudioStreamPlayer.new()
var muted := false
var tracks := {}
func _ready():
	if DisplayServer.get_name()=="headless":
		muted=true
		wind.free()
		return
	for id in ["wind","jump","puff","rush","land","hit","strike","warn","wake","quill","bell"]:
		tracks[id]=load("res://sound/"+id+".wav")
	wind.stream=tracks.wind
	add_child(wind)
	wind.finished.connect(wind.play)
	wind.play()

func play(id:String):
	if muted or not tracks.has(id):return
	var p=AudioStreamPlayer.new()
	p.stream=tracks[id]
	p.pitch_scale=randf_range(.95,1.06) if id!="bell" else 1.0
	p.finished.connect(p.queue_free)
	add_child(p)
	p.play()

func toggle():
	muted=not muted
	AudioServer.set_bus_mute(0,muted)
