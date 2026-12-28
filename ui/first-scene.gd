# Opening props use the same metre-based parts and movement phase as Studio.
const INTRO = __INTRO__
var intro_nodes := {}
var intro_time := 0.0
var intro_phase := 0.0
var intro_weight := 0.0
var intro_bank := 0.0
var intro_impact := 0.0

func add_intro():
    for layer in ["set", "wake", "driver", "tool", "pulse"]:
        var parent := Node3D.new()
        intro_nodes[layer] = parent
        if layer == "pulse": intro_nodes.tool.add_child(parent)
        else: add_child(parent)
    for spec in INTRO.pieces:
        intro_nodes[spec[0]].add_child(build_ornament(spec))

func close_intro():
    for key in ["set", "wake", "driver", "tool"]:
        if intro_nodes.has(key): intro_nodes[key].queue_free()
    intro_nodes.clear()
    pilot.rotation.x = 0.0
    pilot.rotation.z = 0.0
    if INTRO.game in ["swarm","reactor","umbra"]:
        for i in INTRO.count:
            get_node("Goal%d"%i).rotation.z = 0.0
    intro_time = 0.0
    intro_phase = 0.0
    intro_weight = 0.0
    intro_bank = 0.0
    intro_impact = 0.0

func opening_frame(dt: float):
    if intro_nodes.is_empty(): add_intro()
    var axes := Input.get_vector("left", "right", "forward", "back")
    var walking := axes.length_squared() > 0
    var stepper := INTRO.game in ["outpost","post","lotus"]
    intro_time += dt
    if walking: intro_phase += dt * (13 if stepper else 7)
    intro_weight = 0.0 if reduced_motion else lerpf(intro_weight, float(walking), minf(1,dt*11))
    intro_bank = 0.0 if reduced_motion else lerpf(intro_bank, Input.get_axis("left","right"),minf(1,dt*8))
    intro_impact = 0.0 if reduced_motion else (1.0 if Input.is_action_just_pressed("action") else maxf(0, intro_impact-5*dt))
    var beat := intro_weight*sin(intro_phase)
    var lift := absf(beat)
    var salute := 0.0 if reduced_motion else sin(intro_time*6)*maxf(0,1-intro_time)
    if INTRO.game in ["reactor","umbra","swarm"]:
        var instrument: Node3D = intro_nodes.tool
        instrument.transform = $View.transform.translated_local(Vector3(0.19+beat*0.005,-0.122+0.006*lift,-0.34+intro_impact*0.018))
        instrument.scale = Vector3.ONE*0.78
        instrument.rotate_object_local(Vector3.UP,0.24)
        instrument.rotate_object_local(Vector3.RIGHT,0.11+intro_impact*0.21)
        intro_nodes.pulse.visible = intro_impact > 0
        intro_nodes.pulse.scale = Vector3.ONE * (1.16-0.5*intro_impact)
        for i in INTRO.count:
            get_node("Goal%d"%i).rotation.z = salute * (0.43 if INTRO.game=="reactor" else 0.28 if INTRO.game=="umbra" else 0.16)
        return
    var fly: bool = INTRO.game == "airmail"
    var boat: bool = INTRO.game == "harbor"
    var wheels := INTRO.game in ["rally","trail"]
    var pitch := 0.038*intro_weight if fly else 0.055*beat if boat else -0.094*lift if stepper else 0.027*beat if wheels else 0.0
    var roll := 0.13*salute-0.33*intro_bank if fly else 0.092*beat if boat else 0.063*beat if stepper else -0.049*intro_bank-0.079*salute if wheels else 0.127*beat
    pilot.rotation = Vector3(pitch,pilot.rotation.y,roll)
    intro_nodes.driver.visible = pilot.visible
    intro_nodes.driver.position = pilot.position
    intro_nodes.driver.rotation = Vector3(0,pilot.rotation.y,beat*0.094 if INTRO.game=="trail" else 0.0)
    intro_nodes.wake.position = pilot.position
    intro_nodes.wake.rotation = pilot.rotation
    intro_nodes.wake.visible = pilot.visible and intro_weight > 0.04
    intro_nodes.wake.scale.z = maxf(0.01,intro_weight*(1+0.064*cos(intro_phase))*(1.6 if fly and Input.is_action_pressed("action") else 1.0))
    if wheels:
        for detail in intro_nodes["set"].get_children():
            var offset: Vector3 = detail.position - $View.position
            detail.visible = offset.x*offset.x+offset.z*offset.z > 5

func build_ornament(spec: Array) -> MeshInstance3D:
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
    return mesh
