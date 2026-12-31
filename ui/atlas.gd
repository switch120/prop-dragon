extends Node2D
# The board is game data, generated and validated by Prop Dragon.
const LEVEL = __BOARD__
const ART = [preload("res://textures/backdrop.jpg"), preload("res://assets/pilot.png"),
    preload("res://assets/landmark.png"), preload("res://assets/objective.png"),
    preload("res://assets/scenery.png"), preload("res://textures/award.png")]
const FX = [preload("res://sounds/jump.wav"), preload("res://sounds/pickup.wav"), preload("res://sounds/pulse.wav")]
const INK = Color("#10172f")
const GOLD = Color("#ffdc74")
const MINT = Color("#5af6df")
const ROSE = Color("#ff7b90")
const CREAM = Color("#fff5d9")
var b: Dictionary
var game = LEVEL.game
var pos: Vector2
var focus = 0
var score = 0
var pirates = 0
var crossing = 0
var damage_flash = 0.0
var charge = 0
var life = 3
var bag = 0
var reserve = 100.0
var active = false
var elapsed = 0.0
var immune = 0.0
var facing = 1
var outcome = ""
var note = ""
var history = []
var paused = false
var sound = AudioStreamPlayer.new()

# Only two-act kits opt in. These display values never drive the board.
@export var reduced_motion := false
var opening = false
var gesture_age = 1.0
var gesture_origin = Vector2.ZERO
var gesture_source = -1
var steering_kick = 0
var walk_phase = 0.0
var stride_distance = 0.0
var travel_direction = Vector2.ZERO
var tracks = []
var opening_time = 0.0

func gesture():
    if not opening: return
    gesture_age = 1.0 if reduced_motion else 0.0
    gesture_source = focus
    gesture_origin = pos

func footprints(delta,from_pos):
    if reduced_motion:
        tracks.clear()
        walk_phase = 0.0
        travel_direction = Vector2.ZERO
        stride_distance = 0.0
        return
    var offset = pos - from_pos
    travel_direction = offset.normalized()
    for spot in tracks: spot.age += delta
    while not tracks.is_empty() and tracks[0].age >= 0.65: tracks.pop_front()
    walk_phase += offset.length()/7
    stride_distance += offset.length()
    if stride_distance >= 17:
        stride_distance = fmod(stride_distance,17.0)
        var side = 4 if sin(walk_phase)>0 else -4
        tracks.push_back({"point":from_pos+Vector2(-travel_direction.y,travel_direction.x)*side,"age":0.0})


func _ready():
    add_child(sound)
    sound.volume_db = -9
    restart()

func restart():
    b = LEVEL.duplicate(true)
    pos = Vector2(b.start[0], b.start[1])
    focus = 0
    crossing = 0
    damage_flash = 0.0
    if game == "cinder": focus = 1
    if game == "corsair": focus = ports(1)[0]
    if game == "batter": focus = b.pieces[0][0]
    score = 0
    pirates = 0
    charge = 0
    life = 3
    bag = 0
    reserve = 100.0
    elapsed = 0.0
    immune = 0.0
    facing = 1
    active = false
    outcome = ""
    note = ""
    history.clear()
    gesture_age = 1.0
    gesture_source = -1
    steering_kick = 0
    walk_phase = 0.0
    stride_distance = 0.0
    tracks.clear()
    travel_direction = Vector2.ZERO
    opening_time = 0.0
    if b.pixel: texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
    queue_redraw()

func play_cue(index):
    sound.stream = FX[index]
    sound.play()

func finish(won, message):
    outcome = message
    play_cue(1 if won else 2)

func _notification(what):
    if what == NOTIFICATION_APPLICATION_FOCUS_OUT: paused = true
    if what == NOTIFICATION_APPLICATION_FOCUS_IN: paused = false

func _input(event):
    if paused: return
    if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and outcome == "":
        if game == "batter" and event.position.y > 155 and event.position.y < 462:
            focus = int((event.position.y - 155) / 103)
            act(KEY_SPACE)
        if game == "prism" or game == "corsair":
            for i in b.pieces.size():
                var p = b.pieces[i]
                var center = prism_at(p) if game == "prism" else Vector2(p[0],p[1])
                if center.distance_to(event.position) < (35 if game == "prism" else 66):
                    if game == "corsair" and not ports(1).has(i): return
                    focus = i
                    act(KEY_SPACE)
                    return
    if event is InputEventKey and event.pressed and not event.echo:
        act(event.physical_keycode)

func act(key):
    if key == KEY_R:
        restart()
        return
    if outcome != "": return
    var delta_cell = Vector2.ZERO
    match key:
        KEY_LEFT, KEY_A: delta_cell = Vector2.LEFT
        KEY_RIGHT, KEY_D: delta_cell = Vector2.RIGHT
        KEY_UP, KEY_W: delta_cell = Vector2.UP
        KEY_DOWN, KEY_S: delta_cell = Vector2.DOWN
        KEY_SPACE, KEY_E: pass
        KEY_U:
            gesture_age = 1.0
            if not history.is_empty():
                var prev = history.pop_back()
                pos = prev[0]
                focus = prev[1]
                score = prev[2]
                b.pieces = prev[3]
                note = ""
            return
        _: return
    note = ""
    var move = int(delta_cell.x + delta_cell.y)
    if game == "cinder":
        if delta_cell.x or key in [KEY_SPACE,KEY_E]:
            active = true
            var target_lane = clampi(focus + int(delta_cell.x),0,2)
            if opening and target_lane != focus:
                gesture()
                steering_kick = target_lane - focus
            focus = target_lane
        return
    if game == "prism" or game == "burrow":
        var prior = [pos, focus, score, b.pieces.duplicate(true)]
        if game == "prism":
            if move:
                focus = posmod(focus + move, b.n)
                return
            gesture()
            b.pieces[focus][2] = 1 - b.pieces[focus][2]
            var path = beam()
            var hits = {}
            for point in path: hits[point] = true
            score = max(0,hits.size() - 3)
            if path.back() == b.home:
                score = b.n
                finish(true, "Sanctuary alight")
        else:
            if not move: return
            var next = pos + delta_cell
            if blocked(next): return
            var i = b.pieces.find([int(next.x),int(next.y)])
            if i >= 0:
                var dest = next + delta_cell
                var pair = [int(dest.x),int(dest.y)]
                if blocked(dest) or pair in b.pieces:
                    note = "Blocked · U to undo"
                    return
                b.pieces[i] = pair
            gesture()
            if opening and delta_cell.x: facing = sign(delta_cell.x)
            pos = next
            score = 0
            for p in b.pieces:
                if p in b.targets: score += 1
            if score == b.n: finish(true, "Garden in bloom")
        if history.size() >= 256: history.pop_front()
        history.push_back(prior)
    elif game == "batter":
        if move:
            focus = posmod(focus + move, 3)
            return
        var burst = key == KEY_E
        if burst and charge < 3:
            note = "Charge with three hits"
            return
        gesture()
        if burst:
            if opening: gesture_source = 3
            charge = 0
        for lane in ([0,1,2] if burst else [focus]):
            var target = []
            for p in b.pieces:
                if p[0] == lane and p[1] <= 7 and (target.is_empty() or p[1] < target[1]):
                    target = p
            if not target.is_empty():
                b.pieces.erase(target)
                if not burst: charge = min(charge+1,3)
        while not b.pieces.is_empty():
            var visible_unit = false
            for p in b.pieces.duplicate():
                p[1] -= p[2]
                if p[1] <= 0:
                    life -= 1
                    b.pieces.erase(p)
                elif p[1] <= 7: visible_unit = true
            if visible_unit: break
        score = b.n - ceili(b.pieces.size()/2.0)
        if life <= 0:
            score = min(score, b.n-1)
            finish(false,"Cake overrun")
        elif b.pieces.is_empty(): finish(true,"Castle defended")
    elif game == "corsair":
        var options = ports(1)
        if move:
            focus = options[posmod(options.find(focus)+move,options.size())]
            return
        if not focus in options: return
        gesture()
        b.pieces[focus][3] = 1
        score += b.pieces[focus][2]
        if score >= b.n:
            finish(true,"Sky routes secured")
            return
        var ai = rival()
        if ai != -1:
            b.pieces[ai][3] = 2
            pirates += b.pieces[ai][2]
        if pirates >= b.n: finish(false,"Pirates took the skies")
        if ports(1).is_empty():
            if outcome == "": finish(false,"Routes blocked")
        else: focus = ports(1)[0]
    else: return
    if outcome == "": play_cue(2 if game == "batter" else 0)

func blocked(v):
    return v.x < 0 or v.y < 0 or v.x >= 9 or v.y >= 7 or [int(v.x),int(v.y)] in b.obstacles

func beam():
    var v = Vector2i(0,b.start[1])
    var d = Vector2i.RIGHT
    var path = [[-1,v.y]]
    for i in 4*b.n+1:
        while v.x >= 0 and v.x < 9 and v.y >= 0 and v.y < 5:
            var hit = false
            for p in b.pieces:
                if p[0] == v.x and p[1] == v.y:
                    path.push_back([v.x,v.y])
                    d = Vector2i(d.y,d.x) * (-1 if p[2] else 1)
                    hit = true
                    break
            v += d
            if hit: break
        if v.x < 0 or v.x >= 9 or v.y < 0 or v.y >= 5:
            path.push_back([v.x,v.y])
            break
    return path

func ports(team):
    var result = []
    for i in b.pieces.size():
        if b.pieces[i][3]: continue
        var available = i%4 == (0 if team == 1 else 3)
        for edge in b.targets:
            if i in edge and b.pieces[edge[1-edge.find(i)]][3] == team:
                available = true
        if available: result.push_back(i)
    return result

func rival():
    var choice = -1
    for i in ports(2):
        if choice < 0 or b.pieces[i][2] > b.pieces[choice][2] or (b.pieces[i][2] == b.pieces[choice][2] and i%4 < choice%4):
            choice = i
    return choice

func jelly(p):
    return Vector2(p[0],285+sin(elapsed*1.24+p[1])*p[2])

func _process(delta):
    queue_redraw()
    if paused: return
    # The winning move still has to land after gameplay stops.
    if opening:
        gesture_age = 1.0 if reduced_motion else min(1.0,gesture_age+delta)
    if outcome != "": return
    if opening:
        opening_time = 0.0 if reduced_motion else opening_time+delta
    if game == "cinder":
        drive(min(delta,0.05),Input.is_physical_key_pressed(KEY_DOWN) or Input.is_physical_key_pressed(KEY_S))
        return
    if game not in ["kindle","trench"]: return
    var right = int(Input.is_physical_key_pressed(KEY_RIGHT) or Input.is_physical_key_pressed(KEY_D))
    var left = int(Input.is_physical_key_pressed(KEY_LEFT) or Input.is_physical_key_pressed(KEY_A))
    var up = int(Input.is_physical_key_pressed(KEY_UP) or Input.is_physical_key_pressed(KEY_W))
    var down = int(Input.is_physical_key_pressed(KEY_DOWN) or Input.is_physical_key_pressed(KEY_S))
    var from_pos = pos
    travel(min(delta,0.05),Vector2(right-left,down-up))
    if opening: footprints(delta,from_pos)

func drive(dt,brake):
    if not active or outcome: return
    var rate = 0.42 + b.speed*0.048
    damage_flash = max(0.0, damage_flash-dt)
    elapsed += dt*rate*(0.55 if brake else 1.0)
    reserve -= dt*rate*12
    pos.x = move_toward(pos.x,focus,dt*7)
    if reserve <= 0:
        finish(false,"Out of fuel")
        return
    if elapsed < crossing+1: return
    var gate = b.pieces[crossing]
    crossing += 1
    var lane = roundi(pos.x)
    if lane in [gate[0],gate[2]]:
        life -= 1
        damage_flash = 0.43
        play_cue(2)
        if life == 0:
            finish(false,"Engine wrecked")
            return
    elif lane == gate[1]:
        reserve = min(100.0,reserve+40.0)
        play_cue(1)
    score = floori(crossing/3.0)
    if score == b.n: finish(true,"Reached the refuge")

func travel(dt,direction):
    if direction != Vector2.ZERO: active = true
    if not active or outcome != "": return
    var ice = game == "kindle"
    elapsed += dt
    immune = max(0.0,immune-dt)
    if direction.x: facing = sign(direction.x)
    pos += direction.normalized() * (85+b.speed*19)*dt
    pos = pos.clamp(Vector2(45,91),Vector2(915,449))
    var camp = pos.distance_to(Vector2(b.home[0],b.home[1])) < 65
    var storm = ice and fmod(elapsed,12.0) >= 8
    var shelter = false
    for p in b.obstacles:
        if ice and pos.distance_to(Vector2(p[0],p[1])) < 58: shelter = true
        if not ice and not camp and immune <= 0 and pos.distance_to(jelly(p)) < 41:
            reserve -= 26
            immune = 1.25
            play_cue(2)
    if camp:
        score += bag
        bag = 0
        reserve = min(100.0,reserve+dt*85)
        if score == b.n:
            finish(true,"Fire until sunrise" if ice else "Treasures recovered")
            return
    else:
        var rate = (0 if shelter else (31 if storm else 15)) if ice else 8
        reserve -= dt * min(1.0,(85+b.speed*19)/192.0) * rate
    if reserve <= 0:
        finish(false,"Lost in the cold" if ice else "Out of oxygen")
        return
    for p in b.pieces:
        if pos.distance_to(Vector2(p[0],p[1])) < 43 and (not ice or bag < 2):
            b.pieces.erase(p)
            bag += 1
            play_cue(1)
            break
    note = ""
    if camp and reserve < 99: note = "Refilling"
    elif not camp and ((ice and bag == 2) or b.pieces.is_empty() or reserve < 32):
        note = "Return to the fire" if ice else "Return to the bell"
    elif shelter: note = "Sheltered under pines"
    elif storm: note = "Blizzard · Find cover"
    elif immune > 0: note = "Stung · Lost oxygen"

# The two-act siege supplies a sight texture. The original kit has no extra art.
func sights(_center):
    pass

func shine(center,radius,col):
    for i in range(12,0,-1):
        draw_circle(center,radius*i/12.0,Color(col,0.13*col.a))

func ribbon(label,center,width,col):
    pad(center,width,30,INK)
    text(label,center,16,col)

func sprite(index,center,edge,angle=0,face=1):
    var tex = ART[index]
    var size = tex.get_size() * edge / max(tex.get_width(),tex.get_height())
    draw_set_transform(center,angle,Vector2(face,1))
    draw_texture_rect(tex,Rect2(-size/2+Vector2(1,4),size),false,Color(0,0,0,0.36))
    draw_texture_rect(tex,Rect2(-size/2,size),false)
    draw_set_transform(Vector2.ZERO)

func pad(center,w,h,col):
    var style = StyleBoxFlat.new()
    style.bg_color = col
    style.set_corner_radius_all(mini(16,int(h*0.25)))
    draw_style_box(style,Rect2(center-Vector2(w,h)/2,Vector2(w,h)))

func text(value,center,size=20,col=CREAM):
    var font = ThemeDB.fallback_font
    var w = font.get_string_size(value,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x
    draw_string(font,center+Vector2(-w/2,size*0.33),value,HORIZONTAL_ALIGNMENT_LEFT,-1,size,col)

func prism_at(p):
    return Vector2(480+77*(p[0]-4),263+62*(p[1]-2))

func _draw():
    if b.is_empty(): return
    draw_texture_rect(ART[0],Rect2(0,0,960,540),false)
    if b.color != "": draw_rect(Rect2(0,0,960,540),Color(b.color+"7f"))
    draw_rect(Rect2(0,0,960,540),Color("#0e142335"))
    if opening:
        var tint = {"prism":"#28142f20","burrow":"#23132e62","batter":"#331b3b52","trench":"#0015394d","kindle":"#001f3d1c"}
        if game in tint: draw_rect(Rect2(0,0,960,540),Color(tint[game]))
    var header = ""
    var hint = ""
    var clock = Time.get_ticks_msec()*0.002
    if opening: clock = opening_time*2.0
    var bob = sin(clock)*3
    var beat = sin(gesture_age/0.3*PI) if gesture_age<0.3 else 0.0
    match game:
        "prism":
            header = "LIGHT THE SUNSTONE"
            hint = "Click to turn  ·  Arrows + Space  ·  U Undo"
            pad(Vector2(480,263),698,322,Color("#042943cc"))
            if opening:
                pad(Vector2(480,262),684,308,Color("#06143755"))
                for a in [-1,1]:
                    for d in [-1,1]:
                        var corner = Vector2(480+316*a,262+130*d)
                        draw_polyline(PackedVector2Array([corner+Vector2(-39*a,14*d),corner+Vector2(-14*a,14*d),corner+Vector2(14*a,-14*d),corner+Vector2(14*a,-40*d)]),GOLD,3,true)
                        draw_circle(corner+Vector2(7*a,7*d),6,CREAM,false,2)
            for x in 9:
                for y in 5: draw_circle(prism_at([x,y]),2,CREAM)
            var path = beam()
            for i in range(1,path.size()):
                var tail = prism_at(path[i])
                if i == path.size()-1 and outcome == "": tail = tail.clamp(Vector2(131,101),Vector2(829,424))
                draw_line(prism_at(path[i-1]),tail,GOLD,10)
                draw_line(prism_at(path[i-1]),tail,Color.WHITE,4)
            sprite(1,Vector2(91,prism_at(b.start).y+47),148)
            if opening:
                shine(Vector2(91,prism_at(b.start).y),44+beat*18,GOLD)
                sprite(4,Vector2(72+beat*19,129+bob*2-beat*10),98,beat*0.15)
                if b.home[0]==9: ribbon("Sunstone",Vector2(871,prism_at(b.home).y+61),119,GOLD)
            else: sprite(4,Vector2(68,130+bob),79)
            sprite(3,prism_at(b.home).clamp(Vector2(0,86),Vector2(900,449)),(82 if b.home[0]==9 else 55)+bob)
            for i in b.pieces.size():
                var p = b.pieces[i]
                var center = prism_at(p)
                if opening:
                    var struck = beat if gesture_source==i else 0.0
                    if struck: shine(center,67,Color("#87e9ff"))
                    draw_circle(center,30,Color("#a65819") if i==focus else Color("#37617b"))
                    draw_circle(center,25,Color("#162341"))
                    draw_circle(center,25,GOLD if i==focus else Color("#aee8fc"),false,4 if i==focus else 2)
                    for side in [-1,1]:
                        var pin = center+Vector2(side*(28+struck*7),0)
                        draw_circle(pin,5,GOLD if i==focus else MINT)
                        if i==focus: draw_line(center+Vector2(side*7,-40),center+Vector2(0,-34),GOLD,4)
                else:
                    draw_circle(center,30,GOLD if i==focus else MINT)
                    draw_circle(center,26,INK)
                var v = Vector2(19,-19 if p[2] else 19)
                if opening and i==gesture_source:
                    var swing = max(0.0,1-gesture_age/0.14)
                    v = Vector2.from_angle((1-2*swing*swing)*v.angle())*27
                draw_line(center-v,center+v,MINT,8)
                sprite(2,center,57,v.angle())
                if opening and i==gesture_source and gesture_age>=0.14 and gesture_age<0.23:
                    draw_circle(center+v*(2*(gesture_age-0.14)/0.09-1),3.5,CREAM)
        "burrow":
            header = "PLANT EVERY ACORN"
            hint = "Arrows  Walk & push  ·  U Undo"
            var hop = min(1.0,gesture_age/0.20)
            var glide = (1-hop)*(1-hop)
            var rise = sin(hop*PI)
            var offset = gesture_origin-pos
            var pushed = opening and glide>0 and not history.is_empty() and [int(pos.x),int(pos.y)] in history.back()[3]
            pad(Vector2(480,268),556,419,Color("#233723"))
            for x in 9:
                for y in 7:
                    var center = Vector2(240+x*60,95+y*58)
                    var pot = [x,y] in b.targets
                    if opening:
                        pad(center,58,56,Color("#536238"))
                        pad(center-Vector2(0,2),58,52,Color("#86a85d") if (x+y)%2 else Color("#a6be73"))
                        draw_line(center-Vector2(19,24),center+Vector2(17,-24),Color("#eefaaa83"),2)
                    else: pad(center,58,56,Color("#8caa63") if (x+y)%2 else Color("#a7be77"))
                    if pot: sprite(2,center,48)
                    if [x,y] in b.pieces:
                        if pot: draw_circle(center,26,MINT,false,3)
                        if pushed and Vector2(x,y)==pos-offset:
                            sprite(3,center+offset*Vector2(60,58)*glide,32 if pot else 49,-offset.x*rise*0.46)
                        else: sprite(3,center,32 if pot else 49)
                    if [x,y] in b.obstacles:
                        pad(center,54,52,Color("#475839"))
                        sprite(4,center,48)
                    if pos == Vector2(x,y):
                        pad(center,56,54,CREAM)
                        if not opening: sprite(1,center,55)
            if opening:
                var pilot = Vector2(240,95)+(pos+offset*glide)*Vector2(60,58)
                draw_circle(pilot+Vector2(0,12),12,Color("#6434132e"))
                sprite(1,pilot+Vector2(0,-rise*9+bob*0.15),52,-offset.x*rise*0.19,facing)
        "batter":
            header = "CAKE  %d   /   VOLLEY  %d of 3" % [max(0,life),charge]
            hint = "E  Volley ready! Hit one in each lane" if charge == 3 else "Up / down  Aim  ·  Space  Shoot  ·  3 hits charge a volley"
            if opening:
                ribbon("Numbers show turns to impact",Vector2(552,111),308,CREAM)
                shine(Vector2(97,305),139,Color("#48152d"))
            sprite(2,Vector2(98,305),178)
            for i in 3:
                var y = 207+102*i
                pad(Vector2(552,y),747,95,Color("#802740da") if i==focus else Color("#32192ccc"))
                if opening:
                    for k in range(1,8): draw_circle(Vector2(252+88*k,y),4,Color("#fdf5d568"))
                if i == focus:
                    if opening:
                        var nearest = 8
                        for enemy in b.pieces:
                            if enemy[0] == focus: nearest = min(nearest,enemy[1])
                        var target_x = 252 + nearest * 88
                        draw_dashed_line(Vector2(255,y),Vector2(target_x-40 if nearest<=7 else 868,y),GOLD,5,9)
                        if nearest <= 7: sights(Vector2(target_x,y))
                        var kick = 0.0
                        if gesture_age<0.24 and gesture_source in [i,3]:
                            kick = gesture_age/0.06 if gesture_age<0.06 else pow((0.24-gesture_age)/0.18,2)
                        sprite(1,Vector2(225-kick*7,y),90,-0.08*kick)
                    else:
                        draw_dashed_line(Vector2(251,y),Vector2(866,y),GOLD,4)
                        sprite(1,Vector2(225,y),90)
                if opening and gesture_age<0.35 and gesture_source in [i,3]:
                    draw_line(Vector2(252,y-8),Vector2(895,y-8),Color("#ff87ad"),10)
                    shine(Vector2(880-(0.35-gesture_age)*1650,y-8),49,Color("#ffeedc"))
            for p in b.pieces:
                if p[1] <= 7:
                    var enemy_pos = Vector2(252+p[1]*88,207+102*p[0]+bob)
                    if opening and p[2]==2: draw_circle(enemy_pos,31,GOLD)
                    sprite(4 if p[2]==2 else 3,enemy_pos,68 if opening else 80)
        "corsair":
            header = "YOU  %d   /   FIRST TO %d   /   PIRATES  %d" % [score,b.n,pirates]
            hint = "Choose a cyan port  ·  Compass +2  ·  Red marks pirate target"
            var available = [] if outcome else ports(1)
            var danger = -1 if outcome else rival()
            for pair in b.targets:
                var a = b.pieces[pair[0]]
                var z = b.pieces[pair[1]]
                draw_dashed_line(Vector2(a[0],a[1]),Vector2(z[0],z[1]),CREAM,3)
            if opening:
                shine(Vector2(85,250),215,Color("#100f30d9"))
                shine(Vector2(875,286),215,Color("#160d28d9"))
                ribbon("You",Vector2(83,355),92,MINT)
                ribbon("Pirates",Vector2(875,390),113,ROSE)
            var lift = sin(gesture_age*2*PI/0.65)*10*max(0,1-gesture_age/0.65)
            sprite(1,Vector2(85,250+bob+lift),151,-0.08*beat)
            sprite(3,Vector2(875,286-bob),149,0.08*beat)
            for i in b.pieces.size():
                var p = b.pieces[i]
                var center = Vector2(p[0],p[1])
                var col = MINT if i in available or p[3]==1 else (ROSE if i==danger or p[3]==2 else CREAM)
                if not outcome and i==focus: draw_circle(center,57,GOLD,false,2 if opening else 4)
                draw_circle(center,52,col)
                draw_circle(center,48,INK)
                if opening and p[3] and (i!=gesture_source or gesture_age>=0.35):
                    sprite(1 if p[3]==1 else 3,center+Vector2(0,8+bob),84,sin(clock+i)*0.04)
                else: sprite(2,center,94)
                if opening and i in available:
                    var plus = center-Vector2(40,33)
                    draw_circle(plus,15,MINT)
                    text("+",plus,25,INK)
                var badge = center+Vector2(33,-24)
                if p[3]:
                    draw_circle(badge,23,col)
                    text("You" if p[3]==1 else "Foe",badge,17,INK)
                elif not outcome and p[2]==2:
                    sprite(4,badge,47)
                    pad(badge,31,25,INK)
                    text("+2",badge,17,GOLD)
                if i == danger:
                    pad(center+Vector2(0,43),62,26,ROSE)
                    text("Next",center+Vector2(0,43),16,INK)
            if opening and gesture_age<0.35 and gesture_source>=0:
                var dest = b.pieces[gesture_source]
                var u = gesture_age/0.35
                var arrival = Vector2(85,250).lerp(Vector2(dest[0],dest[1]),u)-Vector2(0,48*sin(u*PI))
                shine(arrival,42,MINT)
                sprite(1,arrival,68,-0.16*cos(u*PI))
        "cinder":
            header = "HULL  %d / 3     FUEL  %d%%" % [life,max(0,ceil(reserve))]
            hint = "Dodge fires  ·  Take blue cans  ·  Down to brake" if active else "Left / right to start  ·  Collect blue fuel cans"
            draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve<32 else MINT)
            if opening:
                shine(Vector2(33,274),375,Color("#040b1bba"))
                shine(Vector2(927,274),375,Color("#040b1bba"))
                shine(Vector2(480,111),280,Color("#09122b97"))
                shine(Vector2(480,296),104,Color("#06091bb0"))
                if crossing < b.pieces.size():
                    var incoming = b.pieces[crossing]
                    for lane in 3:
                        var danger = lane in [incoming[0],incoming[2]]
                        if danger or incoming[1]==lane:
                            ribbon("× Fire" if danger else "+ Fuel",Vector2(480+(lane-1)*200,88),103,ROSE if danger else MINT)
            for side in [-1,1]:
                for k in 12:
                    var v = 1.0/(1.0+1.35*(k+1-fmod(elapsed*4,1.0))/4.0)
                    draw_line(Vector2(480+side*95*v,214+222*v),Vector2(480+side*103*v,214+241*v),CREAM,5*v)
                    if opening:
                        draw_line(Vector2(480+side*285*v,214+222*v),Vector2(480+side*292*v,214+227*v),Color("#ffc178db"),7*v)
            for i in range(mini(b.pieces.size()-1,crossing+2),crossing-1,-1):
                var v = 1.0/(1.0+1.35*(1+i-elapsed))
                var y = 214+210*v
                var gate = b.pieces[i]
                if not opening: sprite(2,Vector2(480+(1 if i%2 else -1)*355*v,y-56*v),170*v)
                for lane in [gate[0],gate[2]]:
                    if lane == -1: continue
                    var barrier = Vector2(480+(lane-1)*200*v,y)
                    if opening and i == crossing:
                        shine(barrier+Vector2(0,36*v),84*v,Color("#090815"))
                        shine(barrier-Vector2(0,29*v),87*v,Color("#ff5200"))
                    sprite(4,barrier,148*v)
                if gate[1] != -1:
                    var can_pos = Vector2(480+(gate[1]-1)*200*v,y)
                    draw_circle(can_pos,62*v,MINT,false,3)
                    sprite(3,can_pos,107*v)
            if opening:
                var car = Vector2(480+(pos.x-1)*200,406+(sin(clock*17)*2 if active else 0.0))
                shine(Vector2(car.x,421),132,Color("#030b15"))
                var roll = 0.018*max(0.0,(0.28-gesture_age)/0.1)
                if gesture_age<0.1: roll = -0.052*gesture_age/0.1
                elif gesture_age<0.18: roll = -0.052+0.07*(gesture_age-0.1)/0.08
                sprite(1,car,152,roll*steering_kick)
                for side in [-1,1]:
                    shine(car+Vector2(side*44,8),17,Color("#ff5425b2"))
                    if active and not reduced_motion:
                        for j in 3:
                            var f = fmod(clock+j/3.0,1.0)
                            var drift = steering_kick*beat*14
                            shine(car+Vector2(side*(46+f*15)-drift,61+f*25),12+f*13,Color("#e6af7755"))
            else: sprite(1,Vector2(480+(pos.x-1)*200,406+sin(clock*17)*2),152,(focus-pos.x)*0.08)
            if damage_flash>0: draw_rect(Rect2(0,0,960,540),Color(1,0.18,0,damage_flash))
        _:
            var ice = game == "kindle"
            header = ("WARMTH" if ice else "OXYGEN")+"  %d%%   /   PACK  %d" % [max(0,ceil(reserve)),bag]
            hint = "Carry logs to the fire  ·  Pines shelter you" if ice else "Dodge jellies  ·  Bring pearls to the diving bell"
            if not active: hint = "Arrows or WASD to start  ·  "+hint
            var home = Vector2(b.home[0],b.home[1])
            if opening:
                for spot in tracks:
                    var f = spot.age/0.65
                    if ice:
                        draw_line(spot.point+Vector2(-2,26),spot.point+Vector2(2,29),Color(Color("#002448"),(1-f)*0.52),5)
                        draw_line(spot.point+Vector2(-2,30),spot.point+Vector2(1,32),Color(CREAM,1-f),2)
                    else: draw_circle(spot.point-Vector2(0,26*f),5-3*f,Color(CREAM,1-f),false,1.5)
                if ice:
                    shine(home,168,Color("#ff9b28a3"))
                    for i in 8:
                        var f = fmod(opening_time*0.8+i/8.0,1.0)
                        var spark = home+Vector2(sin(7*i+f*5)*18,-27-f*72)
                        draw_line(spark,spark+Vector2(1,3),GOLD,2)
                shine(home,119,Color("#ffc144df") if ice else Color("#00f9ffcf"))
                if not active and not b.pieces.is_empty():
                    ribbon("YOU",pos-Vector2(0,51),60,GOLD)
                    var first = b.pieces[0]
                    draw_circle(Vector2(first[0],first[1]),42+bob,GOLD,false,3)
            for p in b.obstacles:
                sprite(4,Vector2(p[0],p[1]) if ice else jelly(p),115 if ice else 90+bob)
            draw_circle(home,65,GOLD if ice else MINT,false,3)
            sprite(2,home,96+bob)
            if not outcome: pad(home+Vector2(0,56),150,26,INK)
            if not outcome: text("Campfire" if ice else "Bell · Refill",home+Vector2(0,56),17)
            for p in b.pieces:
                var pickup = Vector2(p[0],p[1])
                if opening:
                    var warmth = Color("#ffbd5a91") if pos.distance_to(pickup)>200 else Color("#ffbd5aeb")
                    shine(pickup,54,warmth if ice else Color("#d394ffeb"))
                sprite(3,pickup+Vector2(0,bob*0.65),64 if ice else 70)
            if immune <= 0 or int(clock*5)%2 == 0:
                if opening:
                    var walking = travel_direction!=Vector2.ZERO
                    var stride = sin(walk_phase) if walking else 0.0
                    var center = pos+Vector2(0,-abs(stride)*5 if ice and walking else sin(clock*2)*2)
                    var angle = (stride*0.075 if ice else travel_direction.y*0.17)*facing
                    shine(center,66 if ice else 87,Color("#074066bd") if ice else Color("#001831fe"))
                    if not ice:
                        var rear = center-Vector2(40*facing,0)
                        var blade = Vector2(0,12*cos(walk_phase))
                        draw_line(rear-blade,rear+blade,GOLD,4)
                        if walking:
                            for j in 3:
                                var u = fmod(walk_phase*0.12+j/3.0,1.0)
                                draw_circle(rear-Vector2(facing*(8+26*u),18*u*u),5-3*u,CREAM,false,1.5)
                    sprite(1,center,85 if ice else 94,angle,facing)
                else: sprite(1,pos,85 if ice else 94,0,facing)
            draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve<32 else MINT)
    pad(Vector2(480,31),406,41,INK)
    text(header,Vector2(480,31),19,GOLD)
    if game == "prism" or game == "batter":
        var unit = "Beam progress" if game == "prism" else "Waves cleared"
        pad(Vector2(135,31),234,41,INK)
        text("%s  %d / %d" % [unit,score,b.n],Vector2(135,31),18)
        if not outcome:
            pad(Vector2(804,31),222,41,INK)
            text("One turn can link mirrors" if game == "prism" else "2 attackers per wave",Vector2(804,31),16)
    else:
        pad(Vector2(82,31),122,41,INK)
        text("%d / %d" % [score,b.n],Vector2(82,31))
    pad(Vector2(480,505),810,44,INK)
    if not outcome: text(note if note else hint,Vector2(480,505))
    if outcome or paused:
        pad(Vector2(480,262),572,151,INK)
        if score>=b.n:
            sprite(5,Vector2(480,161),104)
            text("★",Vector2(480,166),29,INK)
        text(outcome if outcome else "Paused",Vector2(480,252),34,GOLD)
        text("R   Play again" if outcome else "Return to resume",Vector2(480,295))
