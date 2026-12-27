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
            focus = clampi(focus + int(delta_cell.x),0,2)
        return
    if game == "prism" or game == "burrow":
        var prior = [pos, focus, score, b.pieces.duplicate(true)]
        if game == "prism":
            if move:
                focus = posmod(focus + move, b.n)
                return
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
        if burst: charge = 0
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
    if paused or outcome != "": return
    if game == "cinder":
        drive(min(delta,0.05),Input.is_physical_key_pressed(KEY_DOWN) or Input.is_physical_key_pressed(KEY_S))
        return
    if game not in ["kindle","trench"]: return
    var right = int(Input.is_physical_key_pressed(KEY_RIGHT) or Input.is_physical_key_pressed(KEY_D))
    var left = int(Input.is_physical_key_pressed(KEY_LEFT) or Input.is_physical_key_pressed(KEY_A))
    var up = int(Input.is_physical_key_pressed(KEY_UP) or Input.is_physical_key_pressed(KEY_W))
    var down = int(Input.is_physical_key_pressed(KEY_DOWN) or Input.is_physical_key_pressed(KEY_S))
    travel(min(delta,0.05),Vector2(right-left,down-up))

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
    var header = ""
    var hint = ""
    var clock = Time.get_ticks_msec()*0.002
    var bob = sin(clock)*3
    match game:
        "prism":
            header = "LIGHT THE SUNSTONE"
            hint = "Click to turn  ·  Arrows + Space  ·  U Undo"
            pad(Vector2(480,263),698,322,Color("#042943cc"))
            for x in 9:
                for y in 5: draw_circle(prism_at([x,y]),2,CREAM)
            var path = beam()
            for i in range(1,path.size()):
                var tail = prism_at(path[i])
                if i == path.size()-1 and outcome == "": tail = tail.clamp(Vector2(131,101),Vector2(829,424))
                draw_line(prism_at(path[i-1]),tail,GOLD,10)
                draw_line(prism_at(path[i-1]),tail,Color.WHITE,4)
            sprite(1,Vector2(91,prism_at(b.start).y+47),148)
            sprite(4,Vector2(68,130+bob),79)
            sprite(3,prism_at(b.home).clamp(Vector2(0,86),Vector2(900,449)),(82 if b.home[0]==9 else 55)+bob)
            for i in b.pieces.size():
                var p = b.pieces[i]
                var center = prism_at(p)
                draw_circle(center,30,GOLD if i==focus else MINT)
                draw_circle(center,26,INK)
                var v = Vector2(19,-19 if p[2] else 19)
                draw_line(center-v,center+v,MINT,8)
                sprite(2,center,57,v.angle())
        "burrow":
            header = "PLANT EVERY ACORN"
            hint = "Arrows  Walk & push  ·  U Undo"
            pad(Vector2(480,268),556,419,Color("#233723"))
            for x in 9:
                for y in 7:
                    var center = Vector2(240+x*60,95+y*58)
                    var pot = [x,y] in b.targets
                    pad(center,58,56,Color("#8caa63") if (x+y)%2 else Color("#a7be77"))
                    if pot: sprite(2,center,48)
                    if [x,y] in b.pieces:
                        if pot: draw_circle(center,26,MINT,false,3)
                        sprite(3,center,32 if pot else 49)
                    if [x,y] in b.obstacles:
                        pad(center,54,52,Color("#475839"))
                        sprite(4,center,48)
                    if pos == Vector2(x,y):
                        pad(center,56,54,CREAM)
                        sprite(1,center,55)
        "batter":
            header = "CAKE  %d   /   VOLLEY  %d of 3" % [max(0,life),charge]
            hint = "E  Volley ready! Hit one in each lane" if charge == 3 else "Up / down  Aim  ·  Space  Shoot  ·  3 hits charge a volley"
            sprite(2,Vector2(98,305),178)
            for i in 3:
                var y = 207+102*i
                pad(Vector2(552,y),747,95,Color("#802740da") if i==focus else Color("#32192ccc"))
                if i == focus:
                    draw_dashed_line(Vector2(251,y),Vector2(866,y),GOLD,4)
                    sprite(1,Vector2(225,y),90)
            for p in b.pieces:
                if p[1] <= 7: sprite(4 if p[2]==2 else 3,Vector2(252+p[1]*88,207+102*p[0]+bob),80)
        "corsair":
            header = "YOU  %d   /   FIRST TO %d   /   PIRATES  %d" % [score,b.n,pirates]
            hint = "Choose a cyan port  ·  Compass +2  ·  Red marks pirate target"
            var available = ports(1)
            var danger = rival()
            for pair in b.targets:
                var a = b.pieces[pair[0]]
                var z = b.pieces[pair[1]]
                draw_dashed_line(Vector2(a[0],a[1]),Vector2(z[0],z[1]),CREAM,3)
            sprite(1,Vector2(85,250+bob),151)
            sprite(3,Vector2(875,286-bob),149)
            for i in b.pieces.size():
                var p = b.pieces[i]
                var center = Vector2(p[0],p[1])
                var col = MINT if i in available or p[3]==1 else (ROSE if i==danger or p[3]==2 else CREAM)
                if i==focus: draw_circle(center,57,GOLD,false,4)
                draw_circle(center,52,col)
                draw_circle(center,48,INK)
                sprite(2,center,94)
                var badge = center+Vector2(33,-24)
                if p[3]:
                    draw_circle(badge,23,col)
                    text("You" if p[3]==1 else "Foe",badge,17,INK)
                elif p[2]==2:
                    sprite(4,badge,47)
                    pad(badge,31,25,INK)
                    text("+2",badge,17,GOLD)
                if i == danger:
                    pad(center+Vector2(0,43),62,26,ROSE)
                    text("Next",center+Vector2(0,43),16,INK)
        "cinder":
            header = "HULL  %d / 3     FUEL  %d%%" % [life,max(0,ceil(reserve))]
            hint = "Dodge fires  ·  Take blue cans  ·  Down to brake" if active else "Left / right to start  ·  Collect blue fuel cans"
            draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve<32 else MINT)
            for side in [-1,1]:
                for k in 12:
                    var v = 1.0/(1.0+1.35*(k+1-fmod(elapsed*4,1.0))/4.0)
                    draw_line(Vector2(480+side*95*v,214+222*v),Vector2(480+side*103*v,214+241*v),CREAM,5*v)
            for i in range(mini(b.pieces.size()-1,crossing+2),crossing-1,-1):
                var v = 1.0/(1.0+1.35*(1+i-elapsed))
                var y = 214+210*v
                var gate = b.pieces[i]
                sprite(2,Vector2(480+(1 if i%2 else -1)*355*v,y-56*v),170*v)
                for lane in [gate[0],gate[2]]:
                    if lane != -1: sprite(4,Vector2(480+(lane-1)*200*v,y),148*v)
                if gate[1] != -1:
                    var can_pos = Vector2(480+(gate[1]-1)*200*v,y)
                    draw_circle(can_pos,62*v,MINT,false,3)
                    sprite(3,can_pos,107*v)
            sprite(1,Vector2(480+(pos.x-1)*200,406+sin(clock*17)*2),152,(focus-pos.x)*0.08)
            if damage_flash>0: draw_rect(Rect2(0,0,960,540),Color(1,0.18,0,damage_flash))
        _:
            var ice = game == "kindle"
            header = ("WARMTH" if ice else "OXYGEN")+"  %d%%   /   PACK  %d" % [max(0,ceil(reserve)),bag]
            hint = "Carry logs to the fire  ·  Pines shelter you" if ice else "Dodge jellies  ·  Bring pearls to the diving bell"
            if not active: hint = "Arrows or WASD to start  ·  "+hint
            var home = Vector2(b.home[0],b.home[1])
            for p in b.obstacles:
                sprite(4,Vector2(p[0],p[1]) if ice else jelly(p),115 if ice else 90+bob)
            draw_circle(home,65,GOLD if ice else MINT,false,3)
            sprite(2,home,96+bob)
            if not outcome: pad(home+Vector2(0,56),150,26,INK)
            if not outcome: text("Campfire" if ice else "Bell · Refill",home+Vector2(0,56),17)
            for p in b.pieces: sprite(3,Vector2(p[0],p[1]+bob*0.65),64 if ice else 70)
            if immune <= 0 or int(clock*5)%2 == 0: sprite(1,pos,85 if ice else 94,0,facing)
            draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve<32 else MINT)
    pad(Vector2(480,31),406,41,INK)
    text(header,Vector2(480,31),19,GOLD)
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
