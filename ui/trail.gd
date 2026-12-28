extends Node3D

# Edit the destinations in the scene and this plan together. The first three
# are repairs. Other stops hold optional collectibles, including both caves.
const PLAN = __TRAIL__
const DOCK := Vector2(0, 36)
const REPAIRS := ["Light the ridge", "Recover coupling", "Turn the crank"]
const COMPASS := ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"]

@export var reduced_motion := false
@onready var pilot: Node3D = $Pilot
@onready var tide_ring: MeshInstance3D = $Goal1/Ring
var markers: Array[MeshInstance3D] = []
@onready var view: Camera3D = $View
var flags := 0
var crossed := false
var elapsed := 0.0
var yaw := 0.0
var jump_height := 0.0
var velocity_y := 0.0
var save_path: String

var jobs: int:
    get: return (flags & 1) + ((flags >> 1) & 1) + ((flags >> 2) & 1)

var tide: float:
    get: return fmod(elapsed, 8.0)

func _ready():
    # Godot scopes user:// to the game. Different forks of the same game
    # can also have different seeds, objectives, speeds or art settings.
    save_path = "user://trail-v3-" + JSON.stringify(PLAN).sha256_text() + ".json"
    for i in PLAN.sites.size():
        var marker: MeshInstance3D = get_node("Goal%d/Marker" % i)
        marker.material_override = marker.get_active_material(0).duplicate()
        markers.append(marker)
    resume_trail()
    refresh_sites()
    refresh_view()
    opening_frame(0.0)

func checkpoint():
    var save := FileAccess.open(save_path, FileAccess.WRITE)
    if save:
        save.store_string(JSON.stringify({"flags": flags, "crossed": crossed, "tide": tide}, "", true, true))

func resume_trail():
    if not FileAccess.file_exists(save_path):
        return
    var save := FileAccess.open(save_path, FileAccess.READ)
    if not save or save.get_length() > 512:
        return
    var data = JSON.parse_string(save.get_as_text())
    if not data is Dictionary or not data.get("crossed") is bool:
        return
    var mask = data.get("flags")
    var phase = data.get("tide")
    if not (mask is float or mask is int) or not (phase is float or phase is int):
        return
    if not is_finite(mask) or mask < 0 or mask >= (1 << PLAN.sites.size()) or mask != int(mask):
        return
    if not is_finite(phase) or phase < 0.0 or phase >= 8.0:
        return
    flags = int(mask)
    crossed = jobs >= 2 and data.crossed
    elapsed = phase

func restart():
    close_intro()
    if FileAccess.file_exists(save_path):
        DirAccess.remove_absolute(ProjectSettings.globalize_path(save_path))
    flags = 0
    crossed = false
    elapsed = 0.0
    yaw = 0.0
    velocity_y = 0.0
    jump_height = 0.0
    pilot.position = Vector3(DOCK.x, 0, DOCK.y)
    refresh_sites()
    refresh_view()

# Mirror the height field and cave walls in the exported landscape mesh.
func elevation(x: float) -> float:
    return 6.0 * smoothstep(0.0, 1.0, (-x - 17.0) / 16.0)

func blocked(x: float, z: float) -> bool:
    var wall := 4.25 + 2.6 * pow(sin(PI * z / 15.0), 2)
    return absf(z) < 15 and absf(x) < 16 and absf(x) > wall

func move(delta: float):
    yaw += Input.get_axis("turn_right", "turn_left") * 2.0 * delta
    var axes := Input.get_vector("left", "right", "forward", "back")
    var step := Vector3(axes.x, 0, axes.y).rotated(Vector3.UP, yaw) * float(PLAN.speed) * delta
    var p := pilot.position
    var x := clampf(p.x + step.x, -52, 52)
    var z := clampf(p.z + step.z, -52, 52)
    # Try axes separately to slide along the edge of the ridge.
    if not blocked(x, p.z):
        p.x = x
    if not blocked(p.x, z):
        p.z = z
    if Input.is_action_just_pressed("action") and jump_height <= 0:
        velocity_y = 7.0
        $jump.play()
    velocity_y -= 18.0 * delta
    jump_height = maxf(0, jump_height + delta * velocity_y)
    if jump_height == 0:
        velocity_y = 0
    p.y = elevation(p.x) + jump_height
    pilot.position = p

func refresh_view():
    pilot.rotation.y = yaw
    var p := pilot.position
    var back := Vector3.BACK.rotated(Vector3.UP, yaw)
    # Retract before the camera could clip through a cave wall.
    var reach := 5.0
    var distance := 0.3
    while distance < 5.0:
        var sample := p + back * distance
        if blocked(sample.x, sample.z):
            reach = maxf(0.25, distance - 0.35)
            break
        distance += 0.15
    pilot.visible = reach > 1.15
    $Lantern.position = p + Vector3(0.48, 1.7, -0.78).rotated(Vector3.UP, yaw)
    var depth := clampf((17 - absf(p.z)) * 0.28, 0, 1) if absf(p.x) < 9 else 0.0
    $Sky.environment.ambient_light_energy = (0.75 if flags & 1 else 0.53) - 0.38 * depth
    $Moon.light_energy = 0.56 - 0.51 * depth
    view.position = p + Vector3.UP * (1.68 + 0.154 * reach) + back * reach
    view.look_at(p + Vector3.UP - back * 4.0)
    refresh_markers(-Vector2(back.x, back.z))
    $Ferry.position.x = (8.0 if reduced_motion else 16.0 * sin(elapsed * 0.24)) if crossed else 0.0
    var high := tide >= 4.0
    var ripple := 0.0 if reduced_motion else 0.05 * sin(elapsed * 3.0)
    tide_ring.position.y = ((0.72 if high else 0.18) + ripple) / 1.2
    tide_ring.material_override.albedo_color = Color("#397aff") if high else Color("#52ffba")
    $Mill.rotation.z = (PI / 4.0 if reduced_motion else -elapsed * 0.85) if flags & 4 else 0.0
    $Overlay/Status.text = hint()

func clear_sight(start: Vector2, target: Vector2) -> bool:
    # At the mouth of a tunnel reveal only the first chamber.
    if absf(start.y) >= 15 and absf(target.x) < 8 and absf(target.y) < 15 and start.y * target.y < 0:
        return false
    var direction := start.direction_to(target)
    var distance := start.distance_to(target)
    var step := 0.3
    while step < distance:
        var point := start + direction * step
        if blocked(point.x, point.y):
            return false
        step += 0.3
    return true

func refresh_markers(forward: Vector2):
    var pos := location()
    var nearest := -1
    var best := 40.0
    for i in markers.size():
        var marker := markers[i]
        var offset := site(i) - pos
        var distance := offset.length()
        marker.visible = (flags & (1 << i)) == 0 and distance < 40 and offset.dot(forward) > 0 and clear_sight(pos, site(i))
        if not marker.visible:
            continue
        # Account for the 1.2x parent objective scale.
        marker.material_override.albedo_color = Color("#42f1ff")
        marker.scale = Vector3.ONE * (0.75 / 1.2)
        if distance < best:
            nearest = i
            best = distance
    if nearest >= 0:
        markers[nearest].scale = Vector3.ONE * (maxf(1.25, best * 0.094) / 1.2)
        markers[nearest].material_override.albedo_color = Color("#42f1ff").lerp(Color("#fbff75"), clampf((best - 14.0) / 12, 0, 1))

func refresh_sites():
    var count := 0
    for i in PLAN.sites.size():
        var found := (flags & (1 << i)) != 0
        get_node("Goal%d" % i).visible = not found
        get_node("Relay%d/Lamp" % i).visible = found
        if found:
            count += 1
    var mission := "Repair any two" if jobs < 2 else "Return to dock"
    if crossed:
        mission = "Complete · Night ferry" if jobs == 3 else "Complete · Ferry running"
    $Overlay/Progress.text = "%s   ·   %d/3 repairs   ·   %d/%d sites" % [mission, jobs, count, PLAN.sites.size()]

func location() -> Vector2:
    return Vector2(pilot.position.x, pilot.position.z)

func site(i: int) -> Vector2:
    return Vector2(PLAN.sites[i].x, PLAN.sites[i].z)

func nearest_site(repairs_only: bool = false) -> int:
    var nearest := -1
    var best := INF
    var limit: int = 3 if repairs_only else PLAN.sites.size()
    for i in limit:
        if flags & (1 << i):
            continue
        var distance := location().distance_to(site(i))
        if distance < best:
            best = distance
            nearest = i
    return nearest

func interact():
    var i := nearest_site()
    if i >= 0 and location().distance_to(site(i)) < 3:
        if i == 1 and tide >= 4:
            return
        flags |= 1 << i
        if i < 3:
            $relay.play()
        else:
            $pickup.play()
    elif location().distance_to(DOCK) < 3 and jobs >= 2 and not crossed:
        crossed = true
        $pulse.play()
    else:
        return
    checkpoint()
    refresh_sites()

func hint() -> String:
    var i := nearest_site()
    var pos := location()
    if i >= 0 and pos.distance_to(site(i)) < 3:
        if i == 1 and tide >= 4:
            return "Marsh · low tide in %ds" % ceili(8 - tide)
        return "E · " + (REPAIRS[i] if i < 3 else "Collect relic")
    if pos.distance_to(DOCK) < 3 and jobs >= 2:
        if not crossed:
            return "E · Launch ferry"
        return "Night ferry running" if jobs == 3 else "Ferry running · Find the last repair"
    var dock := jobs >= 2 and not crossed
    if i < 0 and not dock:
        return "Night ferry running"
    var label := "Lantern Trail"
    var in_cave := absf(pos.y) < 15 and absf(pos.x) < 8
    if in_cave:
        label = "Echo vault" if pos.y < 0 else "Crystal grotto"
    elif pos.x < -26:
        label = "High ridge"
    elif pos.x > 29:
        label = "Marsh"
    # Nearby items still respond to E. Above ground, point visitors to a
    # repair first, even when an optional relic is closer to the path.
    if not dock and jobs < 3 and not in_cave:
        i = nearest_site(true)
    var target: String = "Dock" if dock else PLAN.sites[i].name
    var offset := (DOCK if dock else site(i)) - pos
    var angle := atan2(offset.x, -offset.y) + yaw
    var arrow: String = COMPASS[posmod(floori(angle * 4 / PI + 0.5), 8)]
    return "%s · %s %s %d m" % [label, target, arrow, ceili(offset.length())]

func _unhandled_key_input(event: InputEvent):
    if event is InputEventKey and event.pressed and not event.echo and event.physical_keycode == KEY_M:
        reduced_motion = not reduced_motion

func _physics_process(delta: float):
    if Input.is_action_just_pressed("restart"):
        restart()
        return
    elapsed += delta
    move(delta)
    if Input.is_action_just_pressed("interact"):
        interact()
    refresh_view()
    opening_frame(delta)
