extends "res://base.gd"
# The first act uses the original controller. All new positions, lanes and
# deadlines below come from the same offline layout as the Studio preview.
var second: Dictionary = __AFTER__
const PART = preload("res://assets/bonus.svg")
const DETAIL = preload("res://assets/detail.svg")
const CUE = preload("res://sounds/__CUE__.wav")
var night = false
var jammed = -1
var frozen = 0
var hut = -1
var shot = -1

func restart():
    opening = true
    night = false
    jammed = -1
    frozen = 0
    hut = -1
    shot = -1
    super.restart()

func bonus_sound():
    sound.stream = CUE
    sound.play()

func begin_night():
    restart()
    opening = false
    night = true
    charge = 3
    if game == "batter":
        b.pieces = second.waves[0].duplicate(true)
        focus = 1
    else:
        b.home = [480,280]
        pos = Vector2(480,280)
        b.obstacles = second.trees
        b.pieces = second.logs.duplicate(true)
    play_cue(0)

func _input(event):
    if paused: return
    if outcome and event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
        if Rect2(253,273,454,52).has_point(event.position):
            if event.position.x < 555: act(KEY_E)
            else: act(KEY_R)
        return
    super._input(event)

func act(key):
    if key == KEY_R:
        restart()
        return
    if outcome:
        if key == KEY_E and (night or score == b.n): begin_night()
        return
    if not night:
        super.act(key)
        return
    if game == "kindle":
        if key == KEY_E and hut == -1:
            var here = site()
            if here == -1 or bag == 0:
                note = "Bring one log to a marked site" if here == -1 else "Pick up one log first"
                damage_flash = 1.2
                return
            hut = here
            bag -= 1
            bonus_sound()
        return
    note = ""
    if key in [KEY_LEFT,KEY_A,KEY_UP,KEY_W]:
        focus = posmod(focus-1,3)
        return
    if key in [KEY_RIGHT,KEY_D,KEY_DOWN,KEY_S]:
        focus = posmod(focus+1,3)
        return
    if key not in [KEY_U,KEY_E,KEY_SPACE]: return
    var burst = key == KEY_E
    if key != KEY_SPACE and charge < 3:
        note = "Three hits refill a jar · Space to fire"
        return
    if key == KEY_U:
        for p in b.pieces:
            if p[0] == focus:
                charge = 0
                jammed = focus
                frozen = 2
                bonus_sound()
                return
        note = "Aim at an occupied lane"
        return
    damage_flash = 0.26
    shot = 3 if burst else focus
    if burst: charge = 0
    for lane in ([0,1,2] if burst else [focus]):
        var closest = []
        for p in b.pieces:
            if p[0] == lane and (closest.is_empty() or p[1] < closest[1]): closest = p
        if not closest.is_empty():
            b.pieces.erase(closest)
            if not burst: charge = min(3,charge+1)
    for p in b.pieces.duplicate():
        if p[0] == jammed: continue
        p[1] -= p[2]
        if p[1] <= 0:
            life -= 1
            b.pieces.erase(p)
    if frozen > 0:
        frozen -= 1
        if frozen == 0: jammed = -1
    if life <= 0:
        finish(false,"Midnight breach")
    elif b.pieces.is_empty():
        score += 1
        if score == b.n:
            finish(true,"Midnight feast saved")
            return
        b.pieces = second.waves[score].duplicate(true)
        frozen = 0
        jammed = -1
        shot = -1
        play_cue(1)
    else: play_cue(2)

func site():
    for i in second.sites.size():
        var p = second.sites[i]
        if pos.distance_to(Vector2(p[0],p[1])) < 62: return i
    return -1

func phase():
    return fmod(elapsed+3.0,11.0)

func _process(delta):
    if not paused: damage_flash = max(0.0,damage_flash-min(delta,0.05))
    super._process(delta)

func travel(dt,direction):
    if not night:
        super.travel(dt,direction)
        return
    if direction != Vector2.ZERO: active = true
    if not active or outcome: return
    var pace = 85+b.speed*19
    if direction.x: facing = sign(direction.x)
    pos += direction.normalized()*pace*dt
    pos = pos.clamp(Vector2(45,91),Vector2(915,449))
    var tick = dt*min(1.0,pace/192.0)
    elapsed += tick
    var camp = pos.distance_to(Vector2(480,280)) < 65
    var here = site()
    var inside = here != -1 and here == hut
    var storm = phase() >= 6
    if camp or inside:
        reserve = min(100.0,reserve+dt*(115 if inside else 85))
        if camp and bag > 0:
            score = min(b.n,score+bag)
            bag = 0
            play_cue(1)
    else:
        reserve -= tick*(49 if storm else 16)
        if reserve <= 0:
            finish(false,"Fire went dark")
            return
    for p in b.pieces:
        if bag < 2 and pos.distance_to(Vector2(p[0],p[1])) < 43:
            b.pieces.erase(p)
            bag += 1
            play_cue(1)
            break
    if score == b.n:
        if elapsed >= 8: finish(true,"Valley alight")
        else: note = "Fire stocked · Keep warm until the storm passes"
        return
    if damage_flash > 0: return
    note = ""
    if inside: note = "Safe here · The lean-to keeps you warm in a blizzard"
    elif here != -1 and hut == -1 and bag: note = "E  Build here for one log   ·   Or carry it back to camp"
    elif camp and reserve < 99: note = "Refilling warmth"
    elif reserve < 35: note = "Low warmth · Reach fire or shelter"
    elif camp and storm: note = "Wait for the skies to clear"
    elif storm: note = "Blizzard · Head for warmth"

func detail(center,edge,opacity=1.0):
    var size = Vector2.ONE*edge
    draw_texture_rect(DETAIL,Rect2(center-size/2,size),false,Color(1,1,1,opacity))

func part(center,edge,alpha=1.0):
    var size = Vector2.ONE*edge
    draw_texture_rect(PART,Rect2(center-size/2,size),false,Color(1,1,1,alpha))

func sights(center):
    detail(center,87)

func deadlines():
    for p in b.pieces:
        if p[1] > 7: continue
        var badge = Vector2(277+p[1]*88,183+p[0]*102)
        var eta = ceili(float(p[1])/p[2])+(frozen if p[0] == jammed else 0)
        draw_circle(badge,19,ROSE if eta == 1 else (MINT if p[0] == jammed else GOLD))
        draw_circle(badge,16,Color("#351735"))
        text(str(eta),badge,20)

func draw_siege(bob):
    sprite(2,Vector2(98,305),178)
    pad(Vector2(552,106),747,61,Color("#291632ee"))
    part(Vector2(218,103),62)
    text("WAVE %d / %d" % [min(score+1,b.n),b.n],Vector2(316,107),18,GOLD)
    text(note if note else "Numbers show turns to impact",Vector2(572,107),17 if note else 20,GOLD if note else CREAM)
    text(("STUCK × "+str(frozen)) if frozen else ("JAR READY" if charge==3 else "CHARGING"),Vector2(847,107),17,MINT)
    for i in 3:
        var y = 207+102*i
        if i == focus: pad(Vector2(552,y),749,97,GOLD)
        pad(Vector2(552,y),745,93,Color("#802740") if i==focus else Color("#32192cd9"))
        if i == jammed:
            pad(Vector2(552,y),738,87,Color("#b825647a"))
            for k in 13: draw_circle(Vector2(302+k*39,y+30+sin(k*1.5)*3),4+k%5,Color("#ff7caa"))
            part(Vector2(847,y),64)
        if i == focus:
            var nearest = 8
            for enemy in b.pieces:
                if enemy[0] == focus: nearest = min(nearest,enemy[1])
            var target_x = 252 + nearest * 88
            draw_dashed_line(Vector2(255,y),Vector2(target_x-40 if nearest<=7 else 868,y),GOLD,5,9)
            if nearest <= 7: detail(Vector2(target_x,y),87)
            sprite(1,Vector2(225,y),90)
        if damage_flash > 0 and shot in [3,i]:
            draw_line(Vector2(252,y-8),Vector2(895,y-8),Color("#ff87ad"),10)
    for p in b.pieces:
        var center = Vector2(252+p[1]*88,207+102*p[0]+bob)
        if p[2]==2:
            draw_circle(center,32,CREAM)
            draw_circle(center,30,Color("#ffdc94"))
        sprite(4 if p[2]==2 else 3,center,68)
    deadlines()

func command_tip(x,keys,detail,enabled=true):
    var inactive = Color("#c6bcca")
    text(keys,Vector2(x,487),19,CREAM if enabled else inactive)
    text(detail,Vector2(x,513),16,MINT if enabled else inactive)

func commands():
    var charged = charge == 3
    var cost = "1 jar" if charged else "Needs full jar"
    pad(Vector2(480,499),914,67,CREAM)
    pad(Vector2(480,499),912,65,Color("#141329"))
    for x in [209,416,655]: draw_line(Vector2(x,477),Vector2(x,522),Color("#fff2c941"),2)
    command_tip(116,"↑ ↓  Aim lane "+str(focus+1),"0 turns")
    command_tip(313,"Space  Shoot","1 turn · +1 per hit")
    command_tip(535,"E  Volley all lanes","1 turn · "+cost,charged)
    command_tip(796,"U  Jam lane %d for 2 turns"%(focus+1),"0 turns · "+cost,charged)

func forecast():
    var period = phase() if night else fmod(elapsed,12.0)
    var storm = period >= (6 if night else 8)
    var remaining = ((11 if storm else 6) if night else (12 if storm else 8))-period
    var seconds = ceili(remaining/(min(1.0,(85+b.speed*19)/192.0) if night else 1.0))
    var warning = ROSE if storm else GOLD
    pad(Vector2(821,39),243,62,warning)
    pad(Vector2(821,39),239,58,INK)
    draw_colored_polygon(PackedVector2Array([Vector2(725,19),Vector2(741,46),Vector2(709,46)]),warning)
    text("!",Vector2(725,36),18,INK)
    text(("BLIZZARD  " if storm else "STORM IN  ")+str(seconds)+"s",Vector2(837,28),18,warning)
    text("Faster heat loss outside",Vector2(837,51),15)

func glow(center,radius,col):
    for i in range(12,0,-1):
        draw_circle(center,radius*i/12.0,Color(col,0.12))

func draw_frost(bob,clock):
    var storm = phase() >= 6
    var home = Vector2(480,280)
    draw_rect(Rect2(0,0,960,540),Color("#020c36b5") if storm else Color("#0c1b538c"))
    for i in 104:
        var point = Vector2(fmod(i*197+(420 if storm else 21)*clock,960),fmod(i*257+(24+i%9)*clock,540))
        draw_line(point,point+Vector2(14 if storm else 1,3),Color("#eefaffb2"),2)
    for p in b.obstacles: sprite(4,Vector2(p[0],p[1]),115)
    for i in second.sites.size():
        if hut != -1 and hut != i: continue
        var site_pos = Vector2(second.sites[i][0],second.sites[i][1])
        var built = hut == i
        if built: glow(site_pos,128,Color("#ff9b42"))
        draw_circle(site_pos,62,GOLD if built else MINT,false,2)
        part(site_pos-Vector2(0,97),110 if built else 92,1.0 if built else 0.64)
        pad(site_pos+Vector2(0,64),168,29,INK)
        text("Restore warmth" if built else "E  Build · 1 log",site_pos+Vector2(0,64),17,GOLD if built else MINT)
    glow(home,147,Color("#ffc144"))
    detail(home,129,0.36)
    glow(home,77,Color("#ffb02c"))
    glow(home-Vector2(0,85),100,Color("#ff8b23"))
    draw_circle(home,65,GOLD,false,3)
    sprite(2,home-Vector2(0,94),88+bob)
    pad(home+Vector2(0,64),228,29,INK)
    text("Warm up · Deliver logs",home+Vector2(0,64),17,GOLD)
    if not outcome and (pos.distance_to(home)<65 or (hut != -1 and hut == site())):
        var right = pos.x <= 480
        var marker = pos+Vector2(82 if right else -82,0)
        pad(marker,76,34,CREAM)
        pad(marker,72,30,INK)
        text("‹ YOU" if right else "YOU ›",marker,17,GOLD)
    if not outcome and bag<2 and not b.pieces.is_empty():
        var closest = Vector2.INF
        for p in b.pieces:
            var point = Vector2(p[0],p[1])
            if pos.distance_to(point)<pos.distance_to(closest): closest = point
        draw_circle(closest,42+bob,GOLD,false,3)
    for p in b.pieces:
        var center = Vector2(p[0],p[1])
        glow(center,54,Color("#ffbd5a"))
        sprite(3,center,64)
    draw_circle(pos+Vector2(0,12),27,CREAM,false,2)
    sprite(1,pos,85,0,facing)
    pad(Vector2(115,31),190,41,INK)
    text("BANKED  %d / %d" % [score,b.n],Vector2(115,31),18,GOLD)
    draw_rect(Rect2(310,52,max(0,3.4*reserve),8),ROSE if reserve<32 else GOLD)
    forecast()

func _draw():
    if b.is_empty(): return
    if not night:
        super._draw()
        if not outcome and not paused:
            if game == "batter": deadlines()
            else: forecast()
    else:
        draw_texture_rect(ART[0],Rect2(0,0,960,540),false)
        if second.color: draw_rect(Rect2(0,0,960,540),Color(second.color+"7f"))
        draw_rect(Rect2(0,0,960,540),Color("#0e142335"))
        var clock = Time.get_ticks_msec()*0.001
        var bob = sin(clock*2)*3
        var header = ""
        var hint = ""
        if game == "batter":
            draw_siege(bob)
            header = "CAKE  %d   /   JAR  %d of 3" % [max(0,life),charge]
            commands()
        else:
            draw_frost(bob,clock)
            header = "WARMTH  %d%%   /   PACK  %d of 2" % [max(0,ceil(reserve)),bag]
            hint = "Walk over logs  ·  Deliver to the fire or build a shelter with E" if hut==-1 else "Deliver logs to camp  ·  Rest at the lean-to"
        pad(Vector2(480,31),406,41,INK)
        text(header,Vector2(480,31),19,GOLD)
        if game=="kindle":
            pad(Vector2(480,505),810,44,INK)
            text(note if note else hint,Vector2(480,505))
        if outcome or paused:
            pad(Vector2(480,262),572,151,INK)
            if score>=b.n and outcome and reserve>0:
                sprite(5,Vector2(480,161),104)
                text("★",Vector2(480,166),29,INK)
            text(outcome if outcome else "Paused",Vector2(480,244),34,GOLD)
            if not outcome: text("Return to resume",Vector2(480,295))
    if outcome and (night or score == b.n):
        var title = "Replay night" if night else ("Defend at midnight" if game=="batter" else "Face the blizzard")
        pad(Vector2(404,299),302,52,Color("#344469"))
        text("E  "+title,Vector2(404,299))
        pad(Vector2(635,299),144,52,Color("#344469"))
        text("R  Reset",Vector2(635,299))
