extends "res://base.gd"

const COURSE = __COURSE__
const CLOCK = COURSE.clock
const BACKDROP = preload("res://textures/passage.svg")
const PART = preload("res://assets/bonus.svg")

var second := false
var found := {}
var fracture := []
var age := 0.0
var upper := 0
var message := ""
var flash := 0.0
var hit := false

# Articulated tail or wing for the opening only, independent of the hitbox.
const PLUME = __PLUME__
const FINCH = __FINCH__
@export var reduced_motion := false
var stride := 0.0
var facing := 1.0
var feather_angle := 0.0

func _ready():
    $Horizon.z_index = -1
    # The Runner has no animated plume to refresh the parent drawing.
    if not CLOCK: $Goal0.visibility_changed.connect(queue_redraw)

func animate_opening(dt: float):
    if PLUME.is_empty(): return
    var direction := Input.get_axis("left","right")
    if direction != 0: facing = signf(direction)
    var running := direction != 0 and grounded and not reduced_motion
    var air := 0.0 if reduced_motion else clampf(vertical/540,-1,1)
    if running: stride += dt*15
    var beat := sin(stride) if running else 0.0
    $Pilot.flip_h = facing < 0
    $Pilot.offset.y = -absf(beat)*3
    pilot.rotation = facing*((0.065 if running else 0.0)+air*0.14)
    feather_angle = air*0.58+beat*0.33 if FINCH else air*0.65+beat*0.15
    queue_redraw()

func draw_plume():
    if PLUME.is_empty(): return
    var pivot := Vector2(-6*facing,6 if FINCH else 11)
    draw_set_transform(pilot.position+pivot.rotated(pilot.rotation),pilot.rotation+feather_angle*facing,Vector2(facing,1))
    for layer in PLUME:
        var points := PackedVector2Array()
        for i in range(1,layer.size(),2):
            points.append(Vector2(layer[i],layer[i+1]))
        draw_colored_polygon(points,Color(layer[0]))
    draw_set_transform(Vector2.ZERO)

func begin_course():
    $Pilot.flip_h = false
    $Pilot.offset.y = 0
    pilot.rotation = 0
    second = true
    age = 0
    upper = 0
    flash = 0
    hit = false
    found.clear()
    fracture.clear()
    for i in TOTAL:
        fracture.append(-1.0)
        get_node("Ledge%d" % i).hide()
        get_node("Goal%d" % i).hide()
    $Horizon.hide()
    pilot.position = Vector2(66,464)
    vertical = 0
    grounded = true
    update_view()

func gate_open(i: int) -> bool:
    return fmod(age + COURSE.steps[i][2]*0.03,3.6) < 1.25

func _physics_process(dt: float) -> void:
    if Input.is_action_just_pressed("restart"):
        get_tree().reload_current_scene()
        return
    var enter := Input.is_action_just_pressed("interact")
    if not second:
        if score < TOTAL:
            super._physics_process(dt)
            animate_opening(dt)
        elif enter:
            begin_course()
        else:
            $Overlay/Status.text = "Complete!   %d / %d    E for next stage    R to restart" % [score,TOTAL]
        return
    if found.size() == TOTAL:
        if enter: begin_course()
        return
    age += dt
    flash = maxf(0, flash-dt)
    if grounded and (CLOCK or Input.is_action_just_pressed("action")):
        vertical = -392 if CLOCK and Input.is_action_pressed("action") else -660
        grounded = false
        $jump.play()
    var foot := pilot.position.y+22
    vertical += 1150*dt
    var nx := clampf(pilot.position.x+Input.get_axis("left","right")*dt*COURSE.speed,22,COURSE.width-24)
    var landing := foot+dt*vertical
    var floor_y := 486.0
    hit = false
    for i in TOTAL:
        var px: float = COURSE.steps[i][0]
        var py: float = COURSE.steps[i][1]
        if CLOCK:
            var gate := px+153
            if not gate_open(i) and pilot.position.y < 374 and absf(nx-gate)<38 and absf(nx-gate)<absf(pilot.position.x-gate):
                hit = true
        else:
            if fracture[i]>=0:
                var elapsed: float = age-fracture[i]
                if elapsed>=3.35: fracture[i]=-1.0
                elif elapsed>=0.69: continue
            if absf(px-pilot.position.x)<76 and foot<=py and landing>=py and vertical>=0:
                floor_y = py
                if fracture[i]<0:
                    fracture[i] = age
                    $bonus_sound.play()
                    message = "Ice cracking · jump"
                    flash = 0.68
    if not hit: pilot.position.x = nx
    grounded = landing>=floor_y and vertical>=0
    pilot.position.y = (floor_y if grounded else landing)-22
    if grounded: vertical = 0
    for i in TOTAL:
        if found.has(i): continue
        var x: float = COURSE.steps[i][0]
        var y: float = COURSE.steps[i][1]
        var high := not CLOCK and absf(pilot.position.x-x)<43 and pilot.position.y<=y-140
        var low := not CLOCK and absf(pilot.position.x-x-115)<34 and absf(pilot.position.y-386)<=35
        if high or low or (CLOCK and absf(pilot.position.x-x)<42 and pilot.position.y<=326):
            found[i] = true
            if high: upper+=1
            message = "Cam wound" if CLOCK else ("Upper star" if high else "Lower path")
            flash = 0.78
            if CLOCK or high: $bonus_sound.play()
            else: $pickup.play()
    update_view()

func update_view():
    $View.position.x = clampf(pilot.position.x+130,480,COURSE.width-480)
    var tip := "Release Space at the cam · Hold it under gates" if CLOCK else "Jump for one star per pair · Spring from ice for the high route"
    if flash>0: tip = message
    if hit: tip = "Hold Space to bounce low under the gate"
    var goal := 0
    while goal < TOTAL and found.has(goal): goal += 1
    if goal==TOTAL:
        var result := " cams" if CLOCK else " pairs · %d upper" % upper
        $Overlay/Status.text = "Complete!   %d / %d%s   E replay   R restart" % [TOTAL,TOTAL,result]
    else:
        var arrow := "← " if pilot.position.x>COURSE.steps[goal][0]+(42 if CLOCK else 120) else "→ "
        var title := "Brass Hollow" if CLOCK else "Aurora Cavern"
        $Overlay/Status.text = "%s · %d / %d · %s%s" % [title,found.size(),TOTAL,arrow,tip]
    queue_redraw()

func orb(p: Vector2,high: bool):
    draw_circle(p,25,Color("#152039"))
    draw_circle(p,23,Color("#fee59a") if high else Color("#abf7db"))
    draw_circle(p,20,Color("#233559"))
    draw_texture_rect($Goal0.texture,Rect2(p-Vector2(16,16),Vector2(32,32)),false)

func _draw():
    if not second:
        if not CLOCK and $Goal0.visible:
            var center: Vector2 = $Goal0.position
            for i in range(10,0,-1):
                draw_circle(center,i*4,Color("#ffdf741a"))
        draw_plume()
        return
    draw_texture(BACKDROP,Vector2.ZERO)
    var next := 0
    while next<TOTAL and found.has(next): next+=1
    for i in TOTAL:
        var x: float = COURSE.steps[i][0]
        var y: float = COURSE.steps[i][1]
        if CLOCK:
            var gate := x+153
            var opened := gate_open(i)
            draw_rect(Rect2(gate-11,0,22,130 if opened else 291),Color("#271e2c"))
            draw_rect(Rect2(gate-4,0,8,130 if opened else 291),Color("#db9145"))
            draw_texture_rect(PART,Rect2(gate-68,55 if opened else 230,136,136),false)
            draw_circle(Vector2(gate,382),17,Color("#182638"))
            if opened: draw_circle(Vector2(gate,382),8,Color("#9efad4"))
            else: draw_colored_polygon(PackedVector2Array([Vector2(gate-10,377),Vector2(gate+10,377),Vector2(gate,390)]),Color("#ffab69"))
        else:
            var elapsed: float = age-fracture[i] if fracture[i]>=0 else -1.0
            var cracking := elapsed>=0 and elapsed<0.69
            var shake := sin(age*52)*3 if cracking else 0.0
            draw_texture_rect(PART,Rect2(x-78+shake,y-30,156,102),false,Color(1,1,1,0.17 if elapsed>=0.69 else 1.0))
            if cracking: draw_rect(Rect2(x-68,y-12,136*(1-elapsed/0.69),5),Color("#ffe090"))
        if found.has(i):
            draw_circle(Vector2(x,y-70),13,Color("#193244"))
            draw_polyline(PackedVector2Array([Vector2(x-7,y-70),Vector2(x-1,y-65),Vector2(x+7,y-76)]),Color("#9df7d6"),4)
        else:
            if i==next:
                var top := 297.0 if CLOCK else y-166.0
                var marker := PackedVector2Array([Vector2(x-15,top-46),Vector2(x,top-34),Vector2(x+15,top-46)])
                draw_polyline(marker,Color("#192638"),11)
                draw_polyline(marker,Color("#ffda72"),6)
            if not CLOCK:
                var mid := (y+220)/2
                draw_dashed_line(Vector2(x,y-166),Vector2(x+115,386),Color("#bff6f0"),2,6)
                draw_circle(Vector2(x+57,mid),17,Color("#16243e"))
                draw_string(ThemeDB.fallback_font,Vector2(x+40,mid+4),"or",HORIZONTAL_ALIGNMENT_CENTER,34,15,Color("#fff5d9"))
                orb(Vector2(x+115,386),false)
            orb(Vector2(x,(297 if CLOCK else y-166)+sin(age*3+i)*3),true)
    for j in 38:
        draw_circle(Vector2($View.position.x-480+fmod(j*139+37*age,960),fmod(41*j+18*age,530)),1+j%2,Color("#fffbd7a3"))
    draw_circle(pilot.position,25,Color("#10203888"))
