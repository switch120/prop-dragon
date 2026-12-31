extends "res://base.gd"
# The opening win screen unlocks an independent, replayable
# second board. Board positions and itineraries are shared with Studio.
var second: Dictionary = __AFTER__
const PART = preload("res://assets/bonus.svg")
const DETAIL = preload("res://assets/detail.svg")
const CUE = preload("res://sounds/__CUE__.wav")
const STAGE = {"prism":"Split the beam", "burrow":"Latch the garden", "corsair":"Ride the trade winds",
    "trench":"Dive deeper", "cinder":"Cross the scrap yard"}
var night = false
var pot = 1
var latches = 0
var used_air = false

func restart():
    opening = true
    night = false
    pot = 1
    latches = 0
    used_air = false
    super.restart()

func begin_night():
    restart()
    opening = false
    night = true
    var v = second.voyage
    b.pieces = v.pieces.duplicate(true)
    b.obstacles = v.obstacles
    b.targets = v.targets
    b.start = v.start
    b.home = v.home
    pos = point(b.start)
    if game == "corsair":
        pirates = 1
        focus = port_cursor()
    play_cue(0)

func bonus_sound():
    sound.stream = CUE
    sound.play()

func point(p):
    return Vector2(p[0],p[1])

func cell(p):
    return [int(p.x),int(p.y)]

func _input(event):
    if paused: return
    if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
        if outcome and (night or score >= b.n):
            if Rect2(253,273,454,52).has_point(event.position):
                act(KEY_E if event.position.x < 555 else KEY_R)
            return
        if night and game == "prism":
            for i in b.n:
                if prism_at(b.pieces[i]).distance_to(event.position) < 35:
                    focus = i
                    act(KEY_SPACE)
                    return
            return
    super._input(event)

func act(key):
    if key == KEY_R:
        restart()
        return
    if outcome:
        if key == KEY_E and (night or score >= b.n): begin_night()
        return
    if not night:
        var prior = b.pieces.duplicate(true) if game == "burrow" else []
        super.act(key)
        if game == "burrow" and key != KEY_U:
            for p in b.pieces:
                if p not in prior and trapped(p): note = "Acorn trapped at edge · U to undo"
        return
    if game == "trench": return
    if game == "cinder":
        super.act(key)
        return
    var d = Vector2.ZERO
    match key:
        KEY_LEFT, KEY_A: d = Vector2.LEFT
        KEY_RIGHT, KEY_D: d = Vector2.RIGHT
        KEY_UP, KEY_W: d = Vector2.UP
        KEY_DOWN, KEY_S: d = Vector2.DOWN
        KEY_E, KEY_SPACE: pass
        KEY_U:
            if not history.is_empty():
                var prev = history.pop_back()
                pos = prev[0]
                focus = prev[1]
                score = prev[2]
                b.pieces = prev[3]
                pot = prev[4]
                latches = prev[5]
                crossing -= 1
                damage_flash = 0.0
                note = ""
            return
        _: return
    note = ""
    var move = int(d.x+d.y)
    if game == "corsair":
        claim(move)
        return
    if game == "prism" and move:
        focus = posmod(focus+move,b.n)
        return
    var previous = [pos,focus,score,b.pieces.duplicate(true),pot,latches]
    var special = false
    if game == "prism":
        b.pieces[focus][2] = 1-b.pieces[focus][2]
        var rays = beams()
        special = rays.size() > 1
        score = 0
        for stone in b.targets:
            if lit(stone,rays): score += 1
        if score == 2: finish(true,"Twin stones alight")
    else:
        if not move or barred(pos+d): return
        var next = pos+d
        var dest = next+d
        if next == Vector2(pot,3):
            if not d.x or dest.x < 1 or dest.x > 5 or barred(dest) or cell(dest) in b.pieces:
                note = "Slide the pot along the rail · Cross an open gate to lock it"
                return
            pot = int(dest.x)
            special = pot in [2,5]
            if special: damage_flash = 0.18
        var acorn = b.pieces.find(cell(next))
        if acorn >= 0:
            if barred(dest) or cell(dest) in b.pieces or dest == Vector2(pot,3):
                note = "Blocked · U to undo"
                return
            b.pieces[acorn] = cell(dest)
            if trapped(cell(dest)): note = "Acorn trapped at edge · U to undo"
        var gate = second.voyage.gates.find(cell(next))
        if gate >= 0 and not (latches & (1<<gate)):
            latches |= 1<<gate
            special = true
        pos = next
        score = 0
        for p in b.pieces:
            if p in b.targets: score += 1
        if score == b.n and latches == 3: finish(true,"Both gates in bloom")
    crossing += 1
    if history.size() >= 256: history.pop_front()
    history.push_back(previous)
    if not outcome:
        if special: bonus_sound()
        else: play_cue(0)

func gate_open(index):
    return (latches & (1<<index)) or pot == second.voyage.gates[index][0]-1

func barred(v):
    if blocked(v): return true
    for i in 2:
        var gate = second.voyage.gates[i]
        if v.x == gate[0] and not (latches & (1<<i)) and (v.y != gate[1] or not gate_open(i)): return true
    return false

func trapped(p):
    if p in b.targets: return false
    for axis in 2:
        if p[axis] != 0 and p[axis] != (8 if axis == 0 else 6): continue
        var possible = false
        for target in b.targets:
            if target[axis] != p[axis]: continue
            var here = point(p)
            var goal = point(target)
            while here != goal and not blocked(here): here = here.move_toward(goal,1.0)
            if here == goal: possible = true
        if not possible: return true
    return false

func ray(start,d):
    var here = start
    var path = [cell(here)]
    # At most four incident directions for each of the eight mirrors.
    for step in 33:
        var mirror = []
        while true:
            here += d
            if here == Vector2i(3,2) or here.x < 0 or here.x >= 9 or here.y < 0 or here.y >= 5: break
            for p in b.pieces:
                if p[0] == here.x and p[1] == here.y:
                    mirror = p
                    break
            if not mirror.is_empty(): break
        path.push_back(cell(here))
        if mirror.is_empty(): break
        d = Vector2i(d.y,d.x) * (-1 if mirror[2] else 1)
    return path

func beams():
    var rays = [ray(Vector2i(-1,2),Vector2i.RIGHT)]
    if rays[0].back() == [3,2]:
        rays.push_back(ray(Vector2i(3,2),Vector2i.DOWN if b.pieces[0][1] == 0 else Vector2i.UP))
        rays.push_back(ray(Vector2i(3,2),Vector2i.RIGHT))
    return rays

func lit(stone,rays):
    return rays.size() > 1 and (rays[1].back() == stone or rays[2].back() == stone)

func wind():
    var order = second.voyage.wind
    for i in order.size():
        if b.pieces[order[i]][2] != 2: continue
        for j in range(1,order.size()):
            var next = order[(i+j)%order.size()]
            if not b.pieces[next][3]: return next
    return -1

func port_cursor():
    var available = ports(1)
    for i in available:
        if b.pieces[i][2] == 1: return i
    return available[0]

func claim(move):
    var choices = ports(1)
    if move:
        focus = choices[posmod(choices.find(focus)+move,choices.size())]
        return
    if focus not in choices: return
    b.pieces[focus][3] = 1
    score += b.pieces[focus][2]
    crossing += 1
    if score >= b.n:
        finish(true,"Trade winds mastered")
        return
    var foe = rival()
    if foe != -1:
        b.pieces[foe][3] = 2
        pirates += b.pieces[foe][2]
    if pirates >= b.n:
        finish(false,"Pirates won the race")
        return
    var available = ports(1)
    if available.is_empty():
        finish(false,"Trade route cut")
        return
    var next = wind()
    for p in b.pieces: p[2] = 1
    if next >= 0: b.pieces[next][2] = 2
    focus = port_cursor()
    bonus_sound()

func _process(delta):
    if night and not paused: damage_flash = max(0.0,damage_flash-min(delta,0.05))
    super._process(delta)

func drive(dt,brake):
    if not night:
        super.drive(dt,brake)
        return
    if not active or outcome: return
    var advance = dt*(0.44+b.speed*0.035)*(0.6 if brake else 1.0)
    elapsed += advance
    reserve -= advance*(16 if brake else 12)/3.0
    pos.x = move_toward(pos.x,focus,dt*7)
    if reserve <= 0:
        finish(false,"Out of fuel")
        return
    if elapsed < crossing+1: return
    var gate = b.pieces[crossing]
    var lane = roundi(pos.x)
    crossing += 1
    note = ""
    if lane == gate[0]:
        life -= 1
        damage_flash = 0.34
        play_cue(2)
        if not life:
            finish(false,"Engine wrecked")
            return
    elif lane == gate[1]:
        if crossing <= 6 or brake:
            note = "Tank filled · +36 fuel"
            reserve = min(100,reserve+36)
            bonus_sound()
        else: note = "Hold Down at a pump for fuel"
    elif lane == gate[2]:
        note = "Hull full" if life == 3 else "Hull repaired · +1"
        life = min(3,life+1)
        bonus_sound()
    score = floori(crossing/3.0)
    if score == b.n: finish(true,"Across the scrap yard")

func travel(dt,direction):
    if not night:
        super.travel(dt,direction)
        return
    if direction != Vector2.ZERO: active = true
    if not active or outcome: return
    var pace = 85+b.speed*19
    elapsed += dt
    immune = max(0.0,immune-dt)
    if direction.x: facing = sign(direction.x)
    pos += direction.normalized()*pace*dt
    pos = pos.clamp(Vector2(45,91),Vector2(915,449))
    if pos.distance_to(point(b.home)) < 65:
        score += bag
        bag = 0
        reserve = min(100,reserve+dt*85)
        note = "Refilling at bell" if reserve < 99 else ""
        if score == b.n: finish(true,"Abyss collection complete")
        return
    reserve -= dt*min(1.0,pace/192.0)*(13 if pos.x > 630 else 8)
    if not immune:
        for p in b.obstacles:
            if pos.distance_to(jelly(p)) < 41:
                reserve -= 26
                immune = 1.25
                play_cue(2)
                break
    if reserve <= 0:
        finish(false,"Out of oxygen")
        return
    if bag < 2:
        for p in b.pieces:
            if pos.distance_to(point(p)) < 43:
                b.pieces.erase(p)
                bag += 1
                play_cue(1)
                break
    var vent = second.voyage.vent
    if score >= vent[2] and bag and not used_air and pos.distance_to(point(vent)) < 54:
        reserve = min(100,reserve+vent[3])
        used_air = true
        damage_flash = 1.3
        bonus_sound()
    note = ""
    if damage_flash > 0: note = "Air pocket used · Bring pearls back to the bell"
    elif immune: note = "Stung · Lost oxygen"
    elif reserve < 36 or bag == 2 or b.pieces.is_empty(): note = "Return to the bell"
    elif pos.x > 630: note = "High pressure · Faster oxygen loss"

func detail(center,edge):
    var size = Vector2.ONE*edge
    draw_texture_rect(DETAIL,Rect2(center-size/2,size),false)

func part(center,edge,opacity=1.0):
    var size = Vector2.ONE*edge
    draw_texture_rect(PART,Rect2(center-size/2,size),false,Color(1,1,1,opacity))

func halo(center,radius,color):
    for i in range(6,0,-1): draw_circle(center,radius*i/6.0,Color(color,0.1))

func banner(label,center,width,col=CREAM):
    pad(center,width,31,INK)
    text(label,center,17,col)

func arrow(a,z,col):
    var end = (a-z).normalized()*13
    draw_line(a,z,col,4,true)
    for side in [-1,1]: draw_line(z,z+end.rotated(side*0.54),col,4,true)

func draw_prism(bob):
    pad(Vector2(480,263),698,322,Color("#042943cc"))
    for x in 9:
        for y in 5: draw_circle(prism_at([x,y]),2,Color(CREAM,0.55))
    var rays = beams()
    for j in rays.size():
        var path = rays[j]
        for i in range(1,path.size()):
            var a = prism_at(path[i-1])
            var z = prism_at(path[i]).clamp(Vector2(95,92),Vector2(865,434))
            var col = [GOLD,MINT,Color("#f18bf5")][j]
            draw_line(a,z,Color(col,0.2),17)
            if j == 2:
                draw_dashed_line(a,z,col,8,12)
                draw_dashed_line(a,z,Color.WHITE,3,12)
            else:
                draw_line(a,z,col,8)
                draw_line(a,z,Color.WHITE,3)
        if j and path.back() not in b.targets:
            var miss = prism_at(path.back()).clamp(Vector2(95,92),Vector2(865,434))
            draw_circle(miss,11,INK)
            draw_circle(miss,11,ROSE,false,2)
            text("×",miss,19,ROSE)
    sprite(1,Vector2(91,310),148)
    sprite(4,Vector2(68,130+bob),68)
    var prism = prism_at([3,2])
    halo(prism,86,MINT if rays.size() > 1 else ROSE)
    part(prism,76)
    banner("PRISM",prism+Vector2(0,52),82)
    for target in b.targets:
        var center = prism_at(target)
        var on = lit(target,rays)
        var color = MINT if on else CREAM
        halo(center,70,MINT if on else ROSE)
        draw_circle(center,37,INK)
        draw_circle(center,37,color,false,3)
        if on: detail(center,75)
        else:
            var size = ART[3].get_size() * 62.0 / max(ART[3].get_width(),ART[3].get_height())
            draw_texture_rect(ART[3],Rect2(center-size/2,size),false,Color(1,1,1,0.65))
        banner("LIT" if on else "OFF",center+Vector2(0,50),70,color)
    for i in b.pieces.size():
        var mirror = b.pieces[i]
        var center = prism_at(mirror)
        var tilt = Vector2(1,-1 if mirror[2] else 1)
        if i >= b.n:
            pad(center,38,38,Color("#302844"))
            draw_line(center-tilt*12,center+tilt*12,GOLD,6,true)
        else:
            draw_circle(center,28,INK)
            draw_circle(center,28,GOLD if i == focus else MINT,false,5 if i == focus else 2)
            draw_line(center-tilt*19,center+tilt*19,MINT,8,true)
            sprite(2,center,54,tilt.y*PI/4)
    banner("Gold = selected",Vector2(118,60),178,GOLD)
    if b.n < b.pieces.size(): banner("Square = fixed",Vector2(843,60),174)

func garden(p):
    return Vector2(240+p[0]*60,95+p[1]*58)

func draw_garden(bob):
    pad(Vector2(480,269),556,419,Color("#233723ed"))
    for x in 9:
        for y in 7:
            var center = garden([x,y])
            pad(center,58,56,Color("#536238"))
            pad(center-Vector2(0,2),58,52,Color("#86a85d") if (x+y)%2 else Color("#a6be73"))
            draw_line(center+Vector2(-19,-24),center+Vector2(17,-24),Color("#eefaaa83"),2)
            if (x+3*y)%4 == 1:
                draw_line(center+Vector2(-17,15),center+Vector2(-20,10),Color("#678443"),3,true)
                draw_line(center+Vector2(-17,15),center+Vector2(-13,8),Color("#d1e58d"),3,true)
            if y == 3 and x >= 1 and x <= 5:
                for dy in [-10,10]:
                    draw_line(center+Vector2(-29,dy),center+Vector2(29,dy),Color("#6f4b2a"),6)
                    draw_line(center+Vector2(-29,dy-1),center+Vector2(29,dy-1),GOLD,2)
                if x in [2,5]:
                    draw_circle(center,25,Color("#14554b"))
                    draw_circle(center,25,MINT,false,3)
                    draw_set_transform(center,0.76)
                    draw_colored_polygon(PackedVector2Array([Vector2(0,-21),Vector2(11,-4),Vector2(8,11),Vector2(0,21),Vector2(-9,11),Vector2(-10,-4)]),Color("#bbff62"))
                    draw_line(Vector2(0,-11),Vector2(0,20),INK,3)
                    draw_set_transform(Vector2.ZERO)
    for p in b.obstacles:
        pad(garden(p),54,52,Color("#475839"))
        sprite(4,garden(p),48)
    for p in b.targets:
        draw_circle(garden(p),26,MINT if p in b.pieces else CREAM)
        sprite(2,garden(p),48)
    for p in b.pieces:
        var planted = p in b.targets
        sprite(3,garden(p),32 if planted else 49)
        if planted: draw_circle(garden(p)+Vector2(17,16),8,MINT)
    for i in 2:
        var gate = second.voyage.gates[i]
        var center = garden(gate)
        var latched = latches & (1<<i)
        var opened = gate_open(i)
        if not latched:
            pad(Vector2(center.x,269),54,50,Color("#594536"))
            for y in [260,277]: draw_line(Vector2(center.x-20,y),Vector2(center.x+20,y),Color("#f69842"),7)
            if opened: arrow(center+Vector2(-17,0),center+Vector2(14,0),INK)
            else: part(center,57)
        if opened: halo(center,36,MINT)
        var x = 104 if i == 0 else 852
        part(Vector2(x,204),80)
        var tag = "LATCHED" if latched else ("CROSS NOW" if opened else "GATE %d" % (i+1))
        banner(tag,Vector2(x,265),157,MINT if opened else GOLD)
        if not latched:
            var arch = "Lower arch" if gate[1] > 3 else "Upper arch"
            banner(arch if opened else "Leaf pad %d" % (i+1),Vector2(x,302),141)
    var handled = garden([pot,3])
    draw_circle(handled,28,GOLD)
    detail(handled,61)
    var target = 5 if latches&1 else 2
    if latches != 3 and pot < target:
        var tip = garden([target,3])
        draw_circle(tip,27,GOLD,false,3)
        if pot+1 < target:
            draw_line(handled+Vector2(32,0),tip-Vector2(32,0),INK,11)
            arrow(handled+Vector2(32,0),tip-Vector2(32,0),GOLD)
        if pos != Vector2(pot-1,3):
            draw_circle(handled-Vector2(60,0),19,INK)
            arrow(handled-Vector2(71,0),handled-Vector2(47,0),GOLD)
    pad(garden(cell(pos)),56,54,Color("#eddba2"))
    sprite(1,garden(cell(pos))+Vector2(0,bob*0.25),55)

func draw_ports(bob):
    var available = [] if outcome else ports(1)
    var danger = -1 if outcome else rival()
    var drift = -1 if outcome else wind()
    for edge in b.targets:
        var a = point(b.pieces[edge[0]])
        var z = point(b.pieces[edge[1]])
        draw_line(a,z,Color(INK,0.65),6)
        draw_dashed_line(a,z,CREAM,3)
    banner("You",Vector2(83,355),92,MINT)
    banner("Pirates",Vector2(875,390),113,ROSE)
    sprite(1,Vector2(85,250+bob),151)
    sprite(3,Vector2(875,286-bob),149)
    for i in b.pieces.size():
        var p = b.pieces[i]
        var center = point(p)
        var col = MINT if i in available or p[3] == 1 else (ROSE if i == danger or p[3] == 2 else Color(CREAM,0.55))
        if not outcome and i == focus: draw_circle(center,57,GOLD,false,4)
        draw_circle(center,50,Color("#28223d"))
        draw_circle(center,50,Color(CREAM,0.55) if p[3] == 1 else col,false,5 if i in available else 2)
        if not outcome and p[2] == 2:
            if drift != -1:
                var target = point(b.pieces[drift])
                var dir = center.direction_to(target)
                draw_dashed_line(center+dir*57,target-dir*67,GOLD,4,7)
                arrow(target-dir*66,target-dir*55,GOLD)
            halo(center,80,GOLD)
            detail(center,98)
        elif p[3] == 1: part(center,82)
        else: sprite(2,center,94)
        if i in available:
            var plus = center-Vector2(40,33)
            draw_circle(plus,15,MINT)
            draw_circle(plus,15,INK,false,2)
            text("+",plus,24,INK)
        var badge = center+Vector2(33,-24)
        if p[3]:
            draw_circle(badge,23,col)
            text("You" if p[3] == 1 else "Foe",badge,17,INK)
        elif not outcome and p[2] == 2:
            sprite(4,badge,47)
            banner("+2",badge,36,GOLD)
        if i == danger:
            pad(center+Vector2(0,43),62,26,ROSE)
            text("Next",center+Vector2(0,43),16,INK)

func draw_road(clock):
    draw_rect(Rect2(0,0,960,540),Color("#0508237d"))
    banner("MILE  %d / %d" % [min(b.n,score+1),b.n],Vector2(123,33),162,GOLD)
    if crossing < b.pieces.size():
        var gate = b.pieces[crossing]
        for lane in 3:
            var col = CREAM
            var label = "Clear"
            if lane == gate[0]:
                col = ROSE
                label = "× FIRE"
            elif lane == gate[1]:
                col = MINT
                label = "↓ Brake · +36 fuel" if crossing >= 6 else "+36 fuel"
            elif lane == gate[2]:
                col = GOLD
                label = "+1 repair"
            var center = Vector2(480+(lane-1)*200,134)
            if lane == focus: pad(center,190,39,CREAM)
            banner(label,center,180,col)
    for side in [-1,1]:
        for k in 12:
            var v = 1.0/(1.0+1.35*(k+1-fmod(elapsed*4,1.0))/4.0)
            draw_line(Vector2(480+side*95*v,214+222*v),Vector2(480+side*103*v,214+241*v),CREAM,5*v)
    for i in range(mini(b.pieces.size()-1,crossing+2),crossing-1,-1):
        var v = 1.0/(1.0+1.35*(1+i-elapsed))
        var y = 214+210*v
        var gate = b.pieces[i]
        sprite(2,Vector2(480+(1 if i%2 else -1)*355*v,y-56*v),170*v)
        sprite(4,Vector2(480+(gate[0]-1)*200*v,y),148*v)
        if gate[1] != -1:
            var can = Vector2(480+(gate[1]-1)*200*v,y)
            var repair = Vector2(480+(gate[2]-1)*200*v,y)
            halo(repair,85*v,GOLD)
            part(repair-Vector2(0,20*v),146*v)
            if i >= 6:
                var pump = can-Vector2(0,7*v)
                draw_circle(pump,75*v,MINT,false,3)
                detail(pump,132*v)
            else:
                draw_circle(can,62*v,MINT,false,3)
                sprite(3,can,107*v)
    sprite(1,Vector2(480+(pos.x-1)*200,406+sin(clock*17)*2),152,(focus-pos.x)*0.08)
    if damage_flash > 0: draw_rect(Rect2(0,0,960,540),Color(1,0.18,0,damage_flash))

func draw_dive(clock,bob):
    draw_rect(Rect2(0,0,960,540),Color("#03052356"))
    draw_rect(Rect2(630,0,330,540),Color("#2c10494d"))
    var vent = second.voyage.vent
    var center = point(vent)
    var awake = score >= vent[2] and not used_air
    banner("BANK  %d / %d" % [score,b.n],Vector2(96,36),148,GOLD)
    var tag = "VENT EMPTY" if used_air else ("VENT · +%d AIR" % vent[3] if awake else "BANK 2 FOR AIR")
    banner(tag,center-Vector2(0,90),181,GOLD if awake else CREAM)
    if awake:
        halo(center,120,GOLD)
        for j in 11:
            var p = fmod(clock*0.29+j*0.091,1.0)
            draw_circle(center+Vector2(-26*p+sin(p*8)*9,18-84*p),17-12*p,CREAM,false,2)
    draw_circle(center,54,GOLD if awake else CREAM,false,3)
    if awake: detail(center,111)
    else: part(center,86,0.55)
    var home = point(b.home)
    halo(home,100,MINT)
    draw_circle(home,65,MINT,false,3)
    sprite(2,home,90)
    banner("Deposit + refill O₂",home+Vector2(0,90),176)
    for p in b.obstacles: sprite(4,jelly(p),90+bob)
    for p in b.pieces: sprite(3,point(p)+Vector2(0,bob*0.65),70)
    if not active: draw_circle(point(b.pieces[0]),42+bob,GOLD,false,3)
    if immune <= 0 or int(clock*5)%2 == 0:
        sprite(1,pos,94,0,facing)
        if not outcome: banner("YOU",pos+Vector2(0,50 if pos.y < 148 else -50),60)
    if awake:
        return "Swim through the gold vent for air  ·  Keep your pearl" if bag else "Collect a pearl to use the gold vent"
    if used_air: return "Swim back to the bell  ·  Avoid the jellies"
    return "WASD to swim  ·  Return two pearls to the bell to wake the vent"

func stage_prompt():
    pad(Vector2(480,262),572,151,INK)
    if score >= (2 if night and game == "prism" else b.n):
        sprite(5,Vector2(480,161),104)
        text("★",Vector2(480,166),29,INK)
    text(outcome,Vector2(480,243),33,GOLD)
    pad(Vector2(400,299),294,45,MINT)
    text("E   "+("Replay stage" if night else STAGE[game]),Vector2(400,299),19,INK)
    pad(Vector2(633,299),136,45,CREAM)
    text("R   Reset",Vector2(633,299),19,INK)

func _draw():
    if not night:
        super._draw()
        if outcome and score >= b.n: stage_prompt()
        elif game == "prism" and not paused:
            var path = beam()
            for p in b.pieces:
                var square = [p[0],p[1]]
                if path.count(square) > 1: draw_circle(prism_at(p),34,ROSE,false,3)
        return
    draw_texture_rect(ART[0],Rect2(0,0,960,540),false)
    if b.color != "": draw_rect(Rect2(0,0,960,540),Color(b.color+"7f"))
    draw_rect(Rect2(0,0,960,540),Color("#0e142335"))
    var clock = Time.get_ticks_msec()*0.002
    var bob = sin(clock)*3
    var header = ""
    var hint = ""
    match game:
        "prism":
            draw_prism(bob)
            header = "TWIN SUNSTONES    %d / 2" % score
            hint = ("Trace the missed ray" if score == 1 else "Click to turn a mirror")+"   ·   Arrows select   ·   Space turns   ·   U undo"
        "burrow":
            draw_garden(bob)
            header = "ACORNS  %d / %d    LATCHES  %d / 2" % [score,b.n,(latches&1)+(latches>>1)]
            if latches == 3: hint = "Push the acorns into their pots"
            elif gate_open(1 if latches&1 else 0): hint = "Walk through the open arch to latch it"
            elif latches&1: hint = "Walk behind the pot and push it right to the next pad"
            else: hint = "Push the handled pot onto the leaf pad"
            hint += "   ·   U undo"
        "corsair":
            draw_ports(bob)
            header = "YOU  %d   /   FIRST TO %d   /   PIRATES  %d" % [score,b.n,pirates]
            hint = "Claim a + port   ·   Dock scores 2   ·   Dashed arrow shows drift"
            if not crossing: hint = "Pirates lead by 1   ·   Click a + port or use arrows and Space"
        "cinder":
            draw_road(clock)
            header = "HULL  %d / 3     FUEL  %d%%" % [life,max(0,ceil(reserve))]
            hint = "Steer left or right  ·  Avoid fires" if active else "Left / right to start  ·  Choose fuel or repairs"
        "trench":
            hint = draw_dive(clock,bob)
            header = "OXYGEN  %d%%    /    PEARLS  %d" % [max(0,ceil(reserve)),bag]
    pad(Vector2(480,31),406,41,INK)
    text(header,Vector2(480,31),19,GOLD)
    if game in ["trench","cinder"]:
        draw_rect(Rect2(310,52,340,8),INK)
        draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve < 32 else MINT)
        if game == "trench" and score >= 2 and not used_air and bag:
            var x = 310+3.4*reserve
            for i in range(int(x),int(min(650,x+85))-5,8): draw_line(Vector2(i,59),Vector2(i+5,53),GOLD,3)
    pad(Vector2(480,505),850,44,INK)
    if outcome:
        stage_prompt()
    elif paused:
        text("Paused · Return to resume",Vector2(480,505))
    else:
        text(note if note else hint,Vector2(480,505),20,GOLD if note else CREAM)
