extends "res://base.gd"

# The first act remains editable in base.gd. Seeded placements, raft stops
# and centimetre costs are the same data used in the Web and Desktop preview.
const REGION = __OVERHEAD__
const DISTRICT = preload("res://textures/district.svg")
const CREAM := Color("#fff1b8")
const MINT := Color("#55f8d4")
const GOLD := Color("#ffce61")
const RED := Color("#ff8567")
const SOFT := Color("#bed2ef")
const BELL := Vector2(1.5, 0)
const TAP := 1
const JUMP := 2
const UNDO := 4
const DEPART := 8
const PREV := 16
const NEXT := 32

var second := false
var region: Dictionary
var activity := ""
var pads: Array[Vector2] = []
var stops: Array[Vector2] = []
var pos := Vector2.ZERO
var ticks := 0
var marked := 0
var carried := -1
var keeper := -1
var timid := -1
var calm := 0
var hops := 0
var ride := 0
var bag := 2
var lowered := false
var links: Array[int] = []
var chain: Array[int] = []
var demand := 1
var route: Array[int] = []
var cursor := 0
var sailed := false
var leg := 0
var warning := false

func _physics_process(delta: float) -> void:
    if Input.is_action_just_pressed("restart"):
        get_tree().reload_current_scene()
        return
    if not second:
        if score < TOTAL:
            super._physics_process(delta)
            opening_frame(delta)
        elif Input.is_action_just_pressed("interact"):
            close_intro()
            start_district(REGION)
            set_up()
            paint()
        else:
            $Overlay/Status.text = "Complete!    %d / %d    E for next stage    R to restart" % [score, TOTAL]
        return
    if score == TOTAL:
        return
    var actions := 0
    if Input.is_action_just_pressed("interact"): actions |= TAP
    if Input.is_action_just_pressed("action"): actions |= JUMP
    if Input.is_action_just_pressed("back"): actions |= UNDO
    if Input.is_action_just_pressed("forward"): actions |= DEPART
    if Input.is_action_just_pressed("left"): actions |= PREV
    if Input.is_action_just_pressed("right"): actions |= NEXT
    advance(Input.get_vector("left","right","forward","back"), actions)
    paint()

func start_district(data: Dictionary):
    second = true
    score = 0
    region = data
    activity = data.scenario
    for i in TOTAL:
        pads.append(Vector2(data.pads[i][0], data.pads[i][1]))
        stops.append(Vector2(data.stops[i][0], data.stops[i][1]))
        links.append(1 + (int(data.seed) & 1) if i == 0 else terminal() if i < 3 else -1 if i + 1 == TOTAL else i + 1)
    if activity in ["post", "lotus", "spirit"]: pos = Vector2(0, 6)

func cue(key: String):
    if is_inside_tree(): get_node(key).play()

func terminal() -> int:
    return -1 if TOTAL == 3 else 3

func east() -> bool:
    return score < (TOTAL & ~1) and score % 4 in [1,2]

func has_site(i: int) -> bool:
    return (marked & (1 << i)) != 0

func available(i: int) -> bool:
    if has_site(i): return false
    return activity != "post" or (bag > 0 and east() == (pads[i].x > 4.0))

func near(p: Vector2) -> bool:
    return pos.distance_to(p) < 2.35

func nearest(all_sites := false) -> int:
    var target := -1
    var best := INF
    for i in TOTAL:
        var d := pos.distance_to(pads[i])
        if (all_sites or available(i)) and d < best:
            best = d
            target = i
    return target

func calming() -> bool:
    return activity == "spirit" and carried >= 0 and carried == timid and calm < 48

func boarding() -> bool:
    return activity == "lotus" and carried >= 0 and score > 0

func switch_at(i: int):
    if not has_site(i):
        marked |= 1 << i
        cue("pickup")
    else:
        if i >= 3: return
        links[i] = 3 - links[i] if i == 0 else 3 - i if links[i] == terminal() else terminal()
        cue("bonus_sound")
    chain.clear()
    var at := 0
    while at >= 0 and has_site(at) and not chain.has(at):
        chain.append(at)
        at = links[at]
    var built := 0
    for k in TOTAL:
        if has_site(k): built += 1
    var connected := chain.size()
    demand = 1 + connected + (built - connected) * 2
    score = connected + mini(built - connected, (TOTAL - connected) >> 1)

func junction() -> int:
    var first := links[0]
    return first if links[first] == terminal() else 3-first

func cost(preview := false) -> int:
    var last := TOTAL
    var total := 0
    for stop in route:
        total += int(region.costs[last][stop])
        last = stop
    if preview and route.size() < TOTAL:
        total += int(region.costs[last][cursor])
    return total

func select_stop(direction: int):
    if route.size() == TOTAL: return
    cursor = posmod(cursor + direction, TOTAL)
    while route.has(cursor): cursor = posmod(cursor + direction, TOTAL)

func chart(actions: int):
    if actions & UNDO and route.size():
        cursor = route.pop_back()
        warning = true
    elif actions & DEPART:
        if route.size() == TOTAL and cost() <= region.budget:
            sailed = true
            cue("bonus_sound")
        else:
            warning = true
    elif actions & TAP and route.size() < TOTAL:
        route.append(cursor)
        cue("bonus_sound")
        select_stop(1)
    elif actions & PREV: select_stop(-1)
    elif actions & NEXT: select_stop(1)

func sail():
    var i := route[score]
    var a := Vector2.ZERO if score == 0 else pads[route[score - 1]]
    var b := pads[i]
    var duration := maxi(1, roundi(a.distance_to(b) * 3))
    leg += 1
    pos = a.lerp(b, float(leg) / duration)
    yaw = atan2(b.x - a.x, b.y - a.y)
    if leg >= duration:
        leg = 0
        marked |= 1 << i
        score += 1
        cue("pickup")

func deliver():
    if score == 0: keeper = carried
    marked |= 1 << carried
    carried = -1
    score += 1
    cue("pickup")
    if activity == "spirit" and score == 1:
        var best := -1.0
        for i in TOTAL:
            var d := pads[i].length()
            if not has_site(i) and d > best:
                timid = i
                best = d

func travel(axis: Vector2, jump: bool):
    if hops: hops -= 1
    if axis.is_zero_approx(): return
    if jump and activity == "lotus" and not hops and carried < 0:
        hops = 69
        cue("jump")
    yaw = atan2(-axis.x,-axis.y)
    var next := (pos + axis.limit_length() * (SPEED / 60.0) * (2.0 if hops > 47 else 1.0)).clampf(-26.0,26.0)
    if activity == "post":
        if pos.x > 2.5 and pos.x < 5.5: next.y = clampf(next.y,-1.32,1.32)
        if next.x > 2.5 and next.x < 5.5 and (not lowered or absf(next.y) > 1.32):
            next.x = 2.5 if pos.x <= 2.5 else 5.5
    pos = next

func advance(axis: Vector2, actions: int):
    if score == TOTAL: return
    ticks += 1
    if activity == "harbor":
        if sailed: sail()
        else: chart(actions)
        return
    if ride > 0:
        ride += 1
        pos = stops[carried] * ((120 - ride) / 119.0)
        if ride == 120:
            ride = 0
            deliver()
        return
    travel(axis, bool(actions & JUMP))
    var tap := bool(actions & TAP)
    if activity == "outpost":
        var target := nearest(true)
        if tap and near(pads[target]): switch_at(target)
    elif activity == "post" and bag == 0:
        if near(Vector2.ZERO):
            bag = 2
            lowered = false
            cue("pulse")
    elif carried >= 0:
        if calming():
            calm = calm + 1 if axis.is_zero_approx() and near(stops[carried]) else 0
            if calm == 48: cue("bonus_sound")
        elif boarding():
            if tap and ticks % 240 < 120 and near(stops[carried]):
                ride = 1
                pos = stops[carried]
                cue("bonus_sound")
        elif near(Vector2.ZERO):
            deliver()
    elif tap:
        if activity == "post" and east() and not lowered and near(BELL):
            lowered = true
            cue("bonus_sound")
            return
        var target := nearest()
        if target < 0 or not near(pads[target]): return
        if activity == "post":
            bag -= 1
            marked |= 1 << target
            score += 1
            cue("pickup")
            if east() and bag:
                lowered = true
                cue("bonus_sound")
        else:
            carried = target
            hops = 0
            cue("pulse")

func address(i: int) -> String:
    return "ABCDEFGH"[i] if i >= 0 else "End"

func direction(p: Vector2) -> String:
    var d := p - pos
    return "  %s %d m" % [["↑","↗","→","↘","↓","↙","←","↖"][posmod(roundi(atan2(d.x,-d.y) * 4.0 / PI),8)],ceili(d.length())]

func route_hint() -> String:
    for i in route.size():
        if route[i] != region.route[i]: return "Undo to stop %d" % [i+1]
    return "Try %d" % [region.route[route.size()] + 1]

func tip() -> String:
    if score == TOTAL: return "Complete!    %d / %d    R to restart" % [score,TOTAL]
    if activity == "harbor":
        if sailed: return "Supply run    %d / %d unloaded" % [score,TOTAL]
        if route.size() == TOTAL: return "W  Depart" if cost() <= region.budget else "Over budget   S to undo   " + route_hint()
        return "A / D  Choose stop     E  Add stop     S  Undo    " + (route_hint() if warning else "")
    var n := nearest()
    var p := Vector2.ZERO
    var msg := ""
    if activity == "outpost":
        var i := nearest(true)
        var target := junction() if n < 0 else n
        p = pads[target]
        if near(pads[i]) and not has_site(i): msg = "E install " + address(i)
        elif near(pads[i]) and i < 3:
            msg = "E reroute " + address(i)
            if i != target: msg += "    Next " + address(target)
        elif n < 0: msg = "Switch " + address(junction())
        else: msg = "Build " + address(n)
    elif activity == "post":
        if not bag:
            msg = "Refill at post office"
        elif east() and not lowered:
            msg = "Ring crossing bell" if not near(BELL) else "E  Ring bell"
            p = BELL
        else:
            p = pads[n]
            msg = "E  Deliver" if near(p) else "East mail" if east() else "West mail"
        if lowered and (p.x - 4.0) * (pos.x - 4.0) < 0:
            p = Vector2(1 if pos.x > 4 else 7,0)
            msg = "Cross bridge"
    elif ride:
        msg = "Raft crossing"
    elif calming():
        p = stops[carried]
        msg = "Rest  %d%%" % floori(calm * 100 / 48.0) if near(p) else "Lead kitten to shelter"
    elif boarding():
        p = stops[carried]
        msg = "Board lily raft" if not near(p) else "E  Board now" if ticks % 240 < 120 else "Next ripple in %d s" % ceili((240 - ticks % 240) / 60.0)
    elif carried >= 0:
        msg = "Walk to lotus" if activity == "lotus" else "Lead home"
    else:
        p = pads[n]
        msg = "E  Call" if near(p) else "Find tadpoles" if activity == "lotus" else "Call a kitten"
    return "%d / %d   %s" % [score,TOTAL,msg] + direction(p)


@export var reduced_motion := false
var labels: Array[Label3D] = []
var rims: Array[MeshInstance3D] = []
var wires: Array[MeshInstance3D] = []
var tips: Array[MeshInstance3D] = []
var pylons: Array[Node3D] = []
var cargo: Array[MeshInstance3D] = []
var pieces: Array[MeshInstance3D] = []
var focus: MeshInstance3D
var pulse_ring: MeshInstance3D
var glow: OmniLight3D
var sign: Label
var spot: Label3D

func add_mesh(geometry: Mesh,tint: Color,where: Vector3) -> MeshInstance3D:
    var m := MeshInstance3D.new()
    m.mesh = geometry
    var paint_mat := StandardMaterial3D.new()
    paint_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
    paint_mat.albedo_color = tint
    m.material_override = paint_mat
    m.position = where
    m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
    add_child(m)
    return m

func station(at: Vector2,height := 0.18) -> Vector3:
    return Vector3(at.x,height,at.y)

func ring(at: Vector2,r: float,tint: Color,width := 0.18) -> MeshInstance3D:
    var rim := TorusMesh.new()
    rim.inner_radius = r - width
    rim.outer_radius = r
    rim.rings = 44
    rim.ring_segments = 6
    return add_mesh(rim,tint,station(at))

func box(x: float, y: float, z: float, w: float, h: float, d: float, tint: Color) -> MeshInstance3D:
    var block := BoxMesh.new()
    block.size = Vector3(w,h,d)
    return add_mesh(block,tint,Vector3(x,y,z))

func plaque(at: Vector3) -> Label3D:
    var p := Label3D.new()
    p.billboard = BaseMaterial3D.BILLBOARD_ENABLED
    p.pixel_size = 0.04
    p.outline_size = 20
    p.outline_modulate = Color("#121732")
    p.font_size = 35
    p.no_depth_test = true
    p.position = at
    add_child(p)
    return p

func set_up():
    var bay := activity == "harbor"
    var grid := activity == "outpost"
    $View.projection = Camera3D.PROJECTION_ORTHOGONAL
    $View.size = 38.0 / 0.88
    $View.position = Vector3(0,47,40)
    $View.look_at(Vector3.ZERO)
    var district := PlaneMesh.new()
    district.size = Vector2(64,64)
    var floor_art := add_mesh(district,Color.WHITE,Vector3(0,0.061,0))
    floor_art.material_override.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
    floor_art.material_override.albedo_texture = DISTRICT
    floor_art.material_override.render_priority = -1
    for child in get_children():
        if (grid or bay) and child is Node3D and child.owner == null and child.scene_file_path == $Prop0.scene_file_path:
            child.visible = false
    glow = OmniLight3D.new()
    glow.light_color = GOLD if activity == "post" else MINT
    glow.light_energy = 0.52 if bay or activity in ["spirit", "lotus"] else 2.1
    glow.omni_range = 8.6
    add_child(glow)
    spot = plaque(Vector3.ZERO)
    var banner := ColorRect.new()
    banner.color = Color("#10172ef5")
    # Leave room for a seven-stop itinerary and its undo hint.
    var width := 750 if bay and TOTAL > 5 else 618
    banner.position = Vector2((960 - width) * 0.5,490)
    banner.size = Vector2(width,38)
    $Overlay.add_child(banner)
    sign = Label.new()
    sign.size = banner.size
    sign.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
    sign.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
    sign.add_theme_font_size_override("font_size",18)
    banner.add_child(sign)
    focus = ring(Vector2.ZERO,2.7,GOLD if bay or grid else CREAM,0.29)
    var radius := 3.64 if activity=="spirit" else 3.43 if activity=="lotus" else 2.5
    pulse_ring = ring(Vector2.ZERO,radius,GOLD,0.32 if radius > 3.0 else 0.18)
    for i in TOTAL:
        var p := pads[i]
        var goal: Node3D = get_node("Goal%d" % i)
        goal.position = station(p,0.12)
        for marker in ["Beacon","Ring","Outline"]:
            if goal.has_node(marker): goal.get_node(marker).visible = false
        rims.append(ring(p,2.22,MINT))
        var below := p.y < -15
        var lift := 4.56 if below else 6.36 if grid else 5.02 if bay else 4.56
        labels.append(plaque(station(p + Vector2(0,(7.85 if bay else 8.72) if below else 0),lift)))
        if grid or bay:
            wires.append(box(0,0.15,0,1,0.05,1,GOLD))
            var head := CylinderMesh.new()
            head.top_radius = 0
            head.bottom_radius = 0.46
            head.height = 1.13
            head.radial_segments = 4
            tips.append(add_mesh(head,MINT,Vector3.ZERO))
        if grid:
            var tower: Node3D = $Bonus.duplicate()
            tower.position = station(p,0.12)
            tower.scale = Vector3.ONE * 1.04
            add_child(tower)
            pylons.append(tower)
        if bay:
            cargo.append(box(p.x,1,p.y+1.84,1.5,1.76,1.32,Color("#ef7c32")))
            pieces.append(box(0,0,0,0.68,0.7,0.81,Color("#ffa85a") if i%2 else Color("#df5031")))
            var beacon: Node3D = $Prop0.duplicate()
            beacon.position = station(p,0.06)
            beacon.scale = Vector3(1.46,1.0,1.46)
            add_child(beacon)
    pilot.visible = not bay
    $Bonus.visible = not grid
    $Bonus.scale = Vector3.ONE * (1.55 if bay else 0.76 if activity == "lotus" else 1.55)
    if activity == "post":
        for x in [2.18,5.82]:
            for z in [-1.78,1.78]:
                box(x,1,z,0.35,2.25,0.35,Color("#b53e28"))
                box(x,2.13,z,0.56,0.37,0.56,GOLD)
        for i in 10:
            pieces.append(box(2.29 + i * 0.38,0.2,0,0.34,0.16,3.3,Color("#e58644") if i%2 else Color("#e9a44d")))
        $Bonus.position = Vector3(4,0.18,0)
        $Bonus.scale = Vector3.ONE * 1.26
    elif grid:
        box(0,0.52,0,2,0.9,2,Color("#131c35"))
        for i in 3: box(0,0.6 + i * 0.44,0,1.7,0.2,1.7,GOLD if i%2 else MINT)
        glow.position = Vector3(0,2,0)

func cable(i: int, a: Vector2, b: Vector2, live: bool, pending := false):
    var wire := wires[i]
    var head := tips[i]
    var angle := atan2(b.x - a.x,b.y - a.y)
    wire.visible = true
    wire.position = station((a+b)*0.5,0.15)
    wire.rotation.y = angle
    wire.scale = Vector3(0.36 if pending else 0.21 if live else 0.31,1,a.distance_to(b))
    wire.material_override.albedo_color = GOLD if pending else Color("#4dbaaf") if activity == "harbor" else MINT if live else Color("#372534")
    head.visible = live
    head.material_override.albedo_color = wire.material_override.albedo_color
    head.rotation = Vector3(PI/2,angle,0)
    head.position = station(a.lerp(b,0.55 if reduced_motion else 0.5 + 0.13 * sin(ticks/24.0)),0.32)

func paint():
    var n := nearest()
    var target := Vector2.ZERO
    var caption := ""
    var bob := 0.0 if reduced_motion else sin(ticks/18.0)
    var grid := activity == "outpost"
    var bay := activity == "harbor"
    pilot.position = station(pos,1.24 if ride else 1.6 * sin((69 - hops)*PI/22) if hops>47 else 0.11)
    pilot.rotation.y = yaw
    spot.modulate = GOLD
    match activity:
        "post":
            var bell := east() and not lowered
            if bag and n >= 0: target = BELL if bell else pads[n]
            $Bonus.rotation.z = 0 if lowered else 1.1
            $Bonus.position.y = 0.18 if lowered else 1.74
            for piece in pieces: piece.visible = lowered
            spot.position = Vector3(4,6,-2.1)
            spot.text = "CROSS" if lowered else "E  BELL" if bell else "CLOSED"
            if lowered: spot.modulate = MINT
            pulse_ring.position = station(BELL,0.23)
            pulse_ring.visible = bell
            glow.position = Vector3(4,2,0)
            caption = "Canal mail    %d in bag    ·    " % bag + ("Return to office" if not bag else "E at the bell" if bell else "Any east ✉ →" if east() else "← Any west ✉")
        "spirit":
            var p := stops[timid] if timid >= 0 else Vector2.ZERO
            if n>=0 and carried<0: target = pads[n]
            if calming(): target = p
            $Bonus.visible = timid >= 0
            $Bonus.position = station(p + Vector2(0,-3.65),0.15)
            glow.visible = $Bonus.visible
            glow.position = station(p,2.1)
            spot.position = station(p + Vector2(0,-4.03),7.96)
            spot.text = ("CALM" if calm==48 else "REST") if timid>=0 else ""
            pulse_ring.visible = timid >= 0
            pulse_ring.position = station(p,0.23)
            pulse_ring.scale = Vector3.ONE * (1-0.16*calm/48)
            if calming(): caption = "Stay still at the shelter to calm the kitten    %d%%" % floori(calm * 100 / 48.0)
            elif carried>=0: caption = "Lead your kitten to the gate"
            elif timid>=0 and not has_site(timid): caption = "E calls a kitten    ·    Calm the shy one at the shelter"
            else: caption = "E calls a nearby kitten    ·    Lead it to the gate"
        "lotus":
            var p := pos if ride else stops[carried] if carried>=0 else Vector2.ZERO
            if n>=0 and carried<0: target = pads[n]
            if boarding(): target = p
            $Bonus.visible = boarding()
            $Bonus.position = station(p if ride else p+Vector2(-0.61,0),0.15)
            glow.visible = boarding()
            glow.position = station(p,2)
            var contact := ticks % 240 < 120
            if ride: pilot.position.y = 1.68
            spot.position = station(p,9.13)
            spot.text = ("E  BOARD" if contact else "WAIT") if boarding() and not ride else ""
            if contact: spot.modulate = MINT
            pulse_ring.visible = boarding()
            pulse_ring.position = station(p,0.22)
            pulse_ring.scale = Vector3.ONE * (1.12 + bob * 0.10 if contact else 0.89)
            pulse_ring.material_override.albedo_color = spot.modulate
            caption = "Petal ferry    ·    Returning to lotus" if ride else "Board on a bright ripple    ·    E" if boarding() else "Escort the first tadpole home" if carried>=0 else "Lily tide    ·    E calls a tadpole"
        "outpost":
            var redirect := junction()
            target = pads[redirect if n<0 else n]
            spot.position = Vector3(0,5.91,0)
            spot.text = "GEN"
            caption = "Load   " + "|".repeat(mini(demand,TOTAL+1)) + ".".repeat(maxi(0,TOTAL+1-demand)) + "    %d / %d" % [demand,TOTAL+1]
            if n < 0:
                var to := 3-redirect if links[redirect] == terminal() else terminal()
                caption += "    ·    E reroute [" + address(redirect) + "] → " + address(to)
            else:
                caption += "    ·    E install at any open site"
        "harbor":
            if score < TOTAL: target = pads[route[score] if sailed else cursor]
            $Bonus.position = station(pos,0.13)
            $Bonus.rotation.y = yaw
            for i in TOTAL:
                pieces[i].visible = i>=score
                pieces[i].position = Vector3((i%4 - 1.5)*0.71,1.22,2.1+(i>>2)*0.87).rotated(Vector3.UP,yaw) + $Bonus.position
            pulse_ring.position = station(pos,0.19)
            pulse_ring.scale = Vector3.ONE * (1.0+0.1*bob)
            glow.position = station(pos,2)
            var itinerary := PackedStringArray()
            for stop in route: itinerary.append(str(stop+1))
            var action := "W depart · S undo" if cost()<=region.budget else "S undo"
            if route.size()<TOTAL:
                action = "◆ Next %d · E add" % (cursor+1)
                if not route.is_empty(): action += " · S undo"
            var ports := "A/D choose   ·   " if route.is_empty() else "Route " + "›".join(itinerary) + " · "
            caption = "Supply run    ·    %d crates aboard" % (TOTAL-score) if sailed else ports + action + (" · If added" if route.size()<TOTAL else " ·") + " %.2f / %.2f m" % [cost(true)/100.0,region.budget/100.0]
    focus.visible = score < TOTAL
    focus.position = station(target,0.21)
    focus.scale = Vector3.ONE * ((1.27 if bay or grid else 1.0)+bob*0.06)
    for i in TOTAL:
        var goal: Node3D = get_node("Goal%d" % i)
        var hit := has_site(i)
        var tint := CREAM
        var label := ""
        goal.visible = not hit and not bay
        if carried == i: goal.position = station(pos + Vector2((6.6 if boarding() else 4.02) if activity == "lotus" else 3.33,1.1),1.36 if ride else 0.17)
        if activity == "spirit" and keeper == i:
            goal.visible = true
            goal.position = station(stops[timid] + Vector2(-3.63,0.96),0.15)
        rims[i].visible = goal.visible and carried != i and not hit
        if activity == "post" and not hit:
            label = ("✉  " if available(i) else "") + ("EAST" if pads[i].x>4 else "WEST")
            tint = MINT if available(i) else SOFT
        elif activity == "spirit" and i == timid and not hit and carried != i:
            label = "SHY"
            tint = GOLD
        elif activity == "spirit" and i == n and carried < 0 and not hit:
            label = "E  CALL" if near(pads[i]) else "NEAREST"
        elif grid:
            var to := links[i]
            pylons[i].visible = hit
            if to>=0:
                var arm := pads[to] - pads[i]
                pylons[i].rotation.y = atan2(arm.x,arm.y)
                cable(i,pads[i],pads[to],chain.has(i))
            label = address(i) + (" › " + address(to) if hit and i<3 else "")
            tint = MINT if hit and chain.has(i) else SOFT if hit else CREAM
            if n<0 and score<TOTAL and i==junction():
                label = "[" + address(i) + "] › " + address(to)
                tint = GOLD
            rims[i].visible = true
        elif bay:
            var active := i == cursor and not sailed and route.size() < TOTAL
            var j := route.find(i)
            cargo[i].visible = hit
            label = "◆ NEXT %d" % (i+1) if active else str(i+1) + (" ✓" if hit else " · %d" % [j+1] if j>=0 else "")
            tint = GOLD if active else MINT if j>=0 else SOFT
            wires[i].visible = false
            tips[i].visible = false
            if j>=0 or active:
                var prior: int = route[j-1] if j>0 else route[-1] if active and not route.is_empty() else -1
                cable(i,Vector2.ZERO if prior<0 else pads[prior],pads[i],true,active)
            rims[i].visible = true
        labels[i].text = label
        labels[i].modulate = tint
        rims[i].material_override.albedo_color = tint
    sign.text = "Complete   ·   R to restart" if score == TOTAL else caption
    sign.modulate = MINT if score == TOTAL else RED if demand > TOTAL+1 or (bay and not sailed and cost(true)>region.budget) else CREAM
    $Overlay/Status.text = tip()
