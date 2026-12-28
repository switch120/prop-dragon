extends "res://base.gd"

# Studio supplies the fixed route coordinates, ornaments and colours.
# The same 60 Hz clock drives shutters, gusts, traps and the firing lock.
const CONFIG = __STAGE__

class Route:
    var game: String
    var legs: Array
    var speed: float
    var budget: int
    var shooter: bool
    var reach: float
    var pos := Vector2.ZERO
    var y := 0.0
    var facing := 0.0
    var dy := 0.0
    var ticks := 0
    var time := 0
    var points := 0
    var phase := 0
    var note := ""
    var flash := 0
    var hot := false
    var lock := 0
    var armed := false
    var powered := false
    var spent := false
    var leap := 0
    var takeoff := Vector2.ZERO
    var crossed := false
    var boosts := 0
    var sounds: Array[String] = []

    func _init(config: Dictionary):
        game = config.scenario
        legs = config.legs
        speed = config.speed
        shooter = game in ["umbra", "reactor", "swarm"]
        reach = 14.0 if game == "swarm" else 8.0
        var distance := 0.0
        for section in legs:
            distance += section.d
        budget = maxi(config.seconds, ceili(distance * 1.35 / speed) + legs.size() * 4) if shooter or game == "rally" else 0
        time = budget * 60

    func won() -> bool:
        return points == legs.size()

    func stopped() -> bool:
        return won() or (budget > 0 and time <= 0)

    func exposed() -> bool:
        return powered and (points < 2 or phase % 300 < 180)

    func leg() -> Dictionary:
        return legs[mini(points, legs.size() - 1)]

    func point(key: String) -> Vector2:
        var a: Array = leg()[key]
        return Vector2(a[0], a[1])

    func target() -> Vector2:
        if game != "swarm":
            return point("goal")
        var t := (phase % 240) / 240.0
        var sway: float = leg().side * (3 * sin(maxf(0, t - 0.5) * TAU) if points >= 3 else 0.0)
        return point("spawn").lerp(point("goal"), t) + point("right") * sway

    func prop() -> Vector2:
        match game:
            "umbra": return point("breaker")
            "airmail": return point("inlet")
            "reactor": return point("vent")
            "rally": return point("ramp")
        return point("goal")

    func aim(p: Vector2) -> bool:
        var delta := p - pos
        var sight := delta.rotated(facing)
        return delta.length() <= reach and sight.y < 0 and absf(sight.x) < 0.62

    func tell(message: String):
        note = message
        flash = 65

    func award():
        sounds.append("pickup")
        points += 1
        spent = false
        armed = false
        powered = false
        crossed = false
        hot = game == "reactor" and points >= 2 and not won()
        lock = 0
        phase = 0
        leap = 0
        if game == "rally": time += 480

    func shoot():
        if lock: return
        var hit := aim(target())
        var part := aim(prop())
        if game == "umbra":
            if part and not powered:
                powered = true
                phase = 0
                sounds.append("bonus_sound")
                return
            if not hit or not exposed():
                time = maxi(0, time - 180)
                tell("Deflected −3s")
                sounds.append("pulse")
                return
        elif game == "swarm":
            if not hit and part and not armed:
                armed = true
                sounds.append("bonus_sound")
                return
        elif hot and hit:
            hot = false
            lock = 120
            sounds.append("bonus_sound")
            return
        sounds.append("pulse")
        if hit: award()

    func tick(dir: Vector2, turn: float, space: bool, fire: bool):
        sounds.clear()
        if stopped(): return
        ticks += 1
        phase += 1
        if budget:
            time -= 1
            if time <= 0: return
        if flash: flash -= 1
        if lock: lock -= 1
        var old := pos
        facing += turn / 30
        var lift := game == "airmail"
        var rally := game == "rally"
        pos += dir.limit_length().rotated(-facing) * (speed / 60) * (1.85 if lift and space else 1.0)
        pos = pos.clamp(Vector2(-26, -26), Vector2(26, 26))
        if shooter:
            if hot and pos.distance_to(point("vent")) <= 1.5:
                hot = false
                tell("Vent cooled")
                sounds.append("bonus_sound")
                boosts += 1
            var before := points
            if fire: shoot()
            if game == "swarm" and armed and before == points and phase % 240 == 0:
                tell("Pollen catch")
                award()
                boosts += 1
            return
        if lift:
            if not spent and not space and pos.distance_to(point("inlet")) <= 1.5:
                spent = true
                leap = 15
                takeoff = pos
                sounds.append("bonus_sound")
                boosts += 1
                tell("Updraft!")
            if leap:
                var t := (16 - leap) / 15.0
                leap -= 1
                pos = takeoff.lerp(point("launch"), t)
                y = 2.65 * sin(PI * t)
                return
        if rally:
            var axis := point("f")
            var gap := point("gap")
            var lateral := (pos - gap).dot(point("right"))
            var prior := (old - gap).dot(axis)
            if fire and y == 0:
                dy = 7
                sounds.append("jump")
                leap = 1 if pos.distance_to(point("ramp")) < 1.9 and prior < -0.6 else 0
            dy -= 0.3
            y = maxf(0, y + dy / 60)
            var forward := (pos - gap).dot(axis)
            if absf(forward) < 0.58 and absf(lateral) < 2.7 and y <= 0.025:
                pos = point("ramp") if absf(prior) < 0.58 else old
                tell("Jump or detour")
            if leap and forward >= 0.58 and absf(lateral) < 2.7 and y > 0: crossed = true
            if y == 0 and leap:
                if not spent and crossed and forward >= 0.58:
                    spent = true
                    time += 240
                    sounds.append("bonus_sound")
                    boosts += 1
                    tell("Clean landing +4s")
                leap = 0
                crossed = false
        if (lift or (rally and y == 0)) and pos.distance_to(point("goal")) <= (2.9 if lift else 1.5) + 0.0001:
            award()

    func bearing(p: Vector2) -> String:
        var a := atan2(p.x - pos.x, pos.y - p.y) + facing
        var arrow: String = ["↑","↗","→","↘","↓","↙","←","↖"][posmod(roundi(a * 4.0 / PI), 8)]
        return "%s %d m" % [arrow, ceili(p.distance_to(pos))]

    func label() -> String:
        var n := "%d / %d" % [points, legs.size()]
        if stopped():
            return ("Complete · " if won() else "Time up · ") + n + " · E replay · R restart"
        var rest := " · %ds" % ceili(time / 60.0) if budget else ""
        var p := target()
        var hint := ""
        match game:
            "umbra":
                if not powered:
                    p = prop()
                    hint = "Shoot breaker"
                elif exposed():
                    hint = "Core open"
                    if points >= 2: hint += " %ds" % ceili((180 - phase % 300) / 60.0)
                else: hint = "Wait %ds" % ceili((300 - phase % 300) / 60.0)
            "reactor":
                if lock: hint = "Cooling %ds" % ceili(lock / 60.0)
                else: hint = "Shoot core"
            "swarm":
                if armed: hint = "Armed %ds" % ceili((240 - phase % 240) / 60.0)
                elif aim(p): hint = "Beetle"
                elif aim(prop()): hint = "Arm pod"
                else: hint = "Bug or pod"
            "rally": hint = "Scarab +8s" if spent else "Jump ramp +4s or detour"
            "airmail": hint = "Next hoop" if spent else ("Release Space for lift" if pos.distance_to(prop()) < 3 else "Hoop · Optional windsock")
        var aimed := shooter and not lock and (aim(p) or (game == "swarm" and not armed and aim(prop()))) and not (game == "umbra" and powered and not exposed())
        var guide := bearing(p)
        if shooter and pos.distance_to(p) <= reach and not aim(p):
            guide = "Aim ←" if (p - pos).rotated(facing).x < 0 else "Aim →"
        if hot: return n + rest + " · Vent " + bearing(prop()) + " or purge core " + ("SHOOT" if aimed else guide)
        return n + rest + " · " + (note + " · " if flash else "") + hint + " · " + ("SHOOT" if aimed else guide)

var route: Route
var pieces := {}
@export var reduced_motion := false
var carry := 0.0
var pending := false

func _physics_process(delta: float) -> void:
    if not route and score < TOTAL:
        super._physics_process(delta)
        return
    if Input.is_action_just_pressed("restart"):
        get_tree().reload_current_scene()
        return
    if (not route or route.stopped()) and Input.is_action_just_pressed("interact"):
        if not route: build_set()
        route = Route.new(CONFIG)
        carry = 0.0
        pending = false
    if not route:
        $Overlay/Status.text = "Complete!    %d / %d    E to play round two    R to restart" % [score, TOTAL]
        return
    pending = pending or Input.is_action_just_pressed("action")
    var axis := Input.get_vector("left", "right", "forward", "back")
    var turn := Input.get_axis("turn_right", "turn_left")
    carry += delta * 60
    while carry >= 1.0:
        route.tick(axis, turn, Input.is_action_pressed("action"), pending)
        for key in route.sounds: get_node(key).play()
        carry -= 1.0
        pending = false
    paint_set()
    $Overlay/Status.text = route.label()

func build_set():
    for key in ["base", "motion", "marker", "goal", "cover", "path", "steam"]:
        var group := Node3D.new()
        group.name = "Stage_" + key
        pieces[key] = group
        add_child(group)
    var bonus: Node3D = $Bonus
    bonus.reparent(pieces.base, false)
    bonus.show()
    var size: float = {"airmail":2.44, "rally":0.37, "reactor":0.58, "swarm":0.88, "umbra":1.0}[CONFIG.scenario]
    bonus.scale *= size
    if CONFIG.scenario == "airmail": bonus.scale *= Vector3(0.83, 1.39, 1)
    if CONFIG.scenario == "rally": bonus.scale *= Vector3(2.18, 1, 1.82)
    for spec in CONFIG.kit:
        var mesh := MeshInstance3D.new()
        var w: float = spec[5]
        var h: float = spec[6]
        var d: float = spec[7]
        if spec[1] == "box":
            var box := BoxMesh.new()
            box.size = Vector3(w, h, d)
            mesh.mesh = box
        elif spec[1] == "ring":
            var ring := TorusMesh.new()
            ring.inner_radius = w - d
            ring.outer_radius = w + d
            ring.rings = 36
            ring.ring_segments = 6
            mesh.mesh = ring
        else:
            var ball := SphereMesh.new()
            ball.radial_segments = 4 if spec[1] == "jewel" else 12
            ball.rings = 1 if spec[1] == "jewel" else 8
            mesh.mesh = ball
            mesh.scale = Vector3(w, h, d)
        var mat := StandardMaterial3D.new()
        var tint: String = spec[8]
        if tint.begins_with("#"):
            mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
            mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
        mat.albedo_color = Color(tint)
        if spec[12] < 1:
            mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
            mat.albedo_color.a = spec[12]
        mesh.material_override = mat
        mesh.position = Vector3(spec[2], spec[3], spec[4])
        mesh.rotation = Vector3(spec[11] + (PI/2 if spec[1] == "ring" else 0), spec[10], spec[9])
        pieces[spec[0]].add_child(mesh)

func paint_set():
    var p := route.pos
    var angle := route.facing
    var a := route.target()
    var b := route.prop()
    var lane := route.point("f")
    var flight := route.game == "airmail"
    var reactor := route.game == "reactor"
    var umbra := route.game == "umbra"
    var swarm := route.game == "swarm"
    pilot.visible = not route.shooter
    pilot.position = Vector3(p.x, route.y + (2.7 if flight else 0.0), p.y)
    pilot.rotation = Vector3(0, angle, 0)
    if route.shooter:
        $View.position = Vector3(p.x, 1, p.y)
        $View.rotation = Vector3(0, angle, 0)
        $Overlay/Reticle.modulate = Color("#72ffac") if "SHOOT" in route.label() else Color.WHITE
    else:
        var offset := Vector3(0, 3.8, 7) if flight else Vector3(0.65, 3, 5)
        var eye := pilot.position + offset.rotated(Vector3.UP, angle)
        var look := pilot.position + Vector3(0, 0.7, -3).rotated(Vector3.UP, angle)
        if flight:
            if reduced_motion:
                eye.y -= route.y
                look.y -= route.y
                pilot.position.y = 2.7
            else:
                eye.y -= route.y * 0.44
                look.y -= route.y * 0.76
                pilot.rotation.x = route.y * 0.105
        $View.position = eye
        $View.look_at(look)
    for i in TOTAL:
        var target_node: Node3D = get_node("Goal%d" % i)
        target_node.visible = i == route.points
        if target_node.visible:
            target_node.position = Vector3(a.x, 0, a.y)
            target_node.rotation.y = angle
    if route.won():
        for item in pieces.values(): item.visible = false
        return
    pieces.base.position = Vector3(b.x, 0, b.y)
    pieces.base.rotation.y = angle if route.shooter else atan2(-lane.x, -lane.y)
    pieces.base.visible = not (reactor and route.points > 0 and not route.hot and not (route.flash and route.note == "Vent cooled")) and not (flight and route.spent)
    pieces.goal.position = Vector3(a.x, 0, a.y)
    pieces.goal.rotation.y = angle
    pieces.goal.visible = not umbra or route.exposed()
    pieces.cover.position = pieces.goal.position
    pieces.cover.rotation.y = angle
    var hook := route.points >= 3 and route.phase % 240 >= 120 and route.phase % 240 < 180
    pieces.cover.visible = (umbra and not route.exposed()) or (reactor and route.hot) or (swarm and hook and (reduced_motion or route.phase % 30 < 15))
    pieces.marker.position = pieces.base.position
    pieces.marker.rotation.y = angle if route.shooter else 0.0
    pieces.marker.visible = (reactor and route.hot) or (swarm and route.armed) or (umbra and not route.powered)
    pieces.motion.position = pieces.base.position
    pieces.motion.visible = pieces.base.visible and (not umbra or route.powered)
    pieces.motion.rotation.y = angle if umbra else (0.0 if reduced_motion else -route.ticks * 0.018)
    if swarm or umbra:
        pieces.path.position = pieces.base.position
        pieces.path.rotation.y = atan2(b.x - a.x, b.y - a.y)
        pieces.path.scale.z = maxf(0.001, a.distance_to(b))
        pieces.path.visible = swarm or route.exposed()
    if reactor:
        pieces.steam.position = pieces.base.position
        pieces.steam.rotation.y = angle
        pieces.steam.visible = route.hot
        pieces.steam.scale.y = 1.0 if reduced_motion else 1.0 + 0.17 * sin(route.ticks * 0.08)
