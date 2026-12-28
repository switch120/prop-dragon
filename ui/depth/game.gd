extends Node2D
# Each room holds [horizontal, depth] pairs on the floor. Height is independent.
const PLAN = __PLAN__
const VAULT = PLAN.vault
const GOLD = Color("ffdf82")
const SEA = Color("63fff2")
const INK = Color("101629ef")
const BACK = preload("res://textures/backdrop.jpg")
var art = {
    "pilot":preload("res://assets/pilot.png"), "strike":preload("res://assets/strike.png"),
    "raider":preload("res://assets/landmark.png"), "attack":preload("res://assets/attack.png"),
    "objective":preload("res://assets/objective.png"), "special":preload("res://assets/__SPECIAL__.png")
}
var sounds = {}
var hero := Vector2.ZERO
var foes := []
var shots := []
var loot := []
var sparks := []
var warning := 0.0
var danger := {}
var stage := 0
var score := 0
var hp := 8
var face := 1.0
var clock := 0.0
var stride := 0.0
var immune := 0.0
var special := 0.0
var jump := 0.0
var cool := 0.0
var combo := 0
var chain := 0.0
var spawn := 0.0
var scroll := 0.0
var active := false
var won := false

func _ready():
    if PLAN.pixel:
        get_window().content_scale_size = Vector2i(480,270)
        scale = Vector2(.5,.5)
    for cue in ["pulse","pickup","jump"]:
        var player = AudioStreamPlayer.new()
        player.stream = load("res://sounds/"+cue+".wav")
        player.volume_db = -12
        add_child(player)
        sounds[cue] = player
    start_room()

func start_room():
    if VAULT or stage==0:
        hero = Vector2(480,395) if VAULT else Vector2(155,258)
    spawn = 2.6
    warning = 1.55
    danger.clear()
    var room = PLAN.rooms[stage]
    for i in room.size():
        var kind = "spire" if VAULT else "boss" if i==0 and stage==PLAN.count-1 else "raider"
        add_foe(Vector2(room[i][0],room[i][1]),kind)
    if VAULT:
        add_foe(Vector2(480,110),"raider")
        if stage:add_foe(Vector2(480,245),"raider")

func add_foe(at:Vector2, kind:String):
    var life = 22 if kind=="boss" else 9 if kind=="spire" else 3 if VAULT else 7
    foes.append({"at":at,"kind":kind,"hp":life,"max":life,"wait":.45,"wind":0.0,
        "hit":0.0,"strike":0.0,"face":-1 if at.x>hero.x else 1})

func flash(at:Vector2,radius:float,color:Color):
    sparks.append({"at":at,"size":radius,"life":.3,"color":color})

func hit(f,power:int):
    f.hp -= power
    f.hit = .13
    flash(f.at,43,GOLD)
    if f.kind=="raider":
        f.at.x = clampf(f.at.x+signf(f.at.x-hero.x)*power*17,scroll+50,scroll+910)
        f.wait = .23
        f.wind = 0
    if f.hp<=0:
        if f.kind=="spire":
            loot.append(f.at)
        flash(f.at,90,Color("ff9843"))

func burst(radius:float):
    sounds.jump.play()
    flash(hero,radius,SEA)
    for f in foes:
        if f.hp>0 and hero.distance_to(f.at)<radius:
            hit(f,3)

func attack():
    var target
    for f in foes:
        if f.hp<=0: continue
        if not target or hero.distance_to(f.at)<hero.distance_to(target.at):
            target=f
        if not VAULT and absf(f.at.y-hero.y)<70 and absf(f.at.x-hero.x)<139:
            target=f
            break
    if not target:return
    sounds.pulse.play()
    if target.at.x!=hero.x:face=signf(target.at.x-hero.x)
    if VAULT:
        shots.append({"at":hero,"velocity":hero.direction_to(target.at)*625,"life":1.8})
        cool=.29
    else:
        combo=combo%3+1 if chain>0 else 1
        chain=.75
        cool=.56 if combo==3 else .32
        for f in foes:
            if f.hp>0 and absf(f.at.y-hero.y)<70 and absf(f.at.x-hero.x)<139 and (f.at.x-hero.x)*face>=-32:
                hit(f,3 if combo==3 else 1)

func chase(f,dt):
    f.hit-=dt
    f.strike-=dt
    f.wait-=dt
    if f.kind=="spire":return
    var boss=f.kind=="boss"
    var reach=145 if boss else 53 if VAULT else 90
    var d=hero.distance_to(f.at)
    if f.wind>0:
        f.wind=maxf(0,f.wind-dt)
        if f.wind==0:
            f.strike=.22
            f.wait=.74
            flash(f.at,reach+20,Color("ff6668"))
            if d<reach+20 and immune<=0:
                hp=maxi(0,hp-(2 if boss else 1))
                immune=.95
                sounds.pulse.play()
    elif f.wait<=0:
        if hero.x!=f.at.x:f.face=signf(hero.x-f.at.x)
        if d<reach:
            f.wind=.63 if boss else .4
        else:
            f.at=f.at.move_toward(hero,dt*(88 if VAULT else 131 if boss else 110))

func vault_step(dt):
    spawn-=dt
    var spires=foes.filter(func(f):return f.kind=="spire")
    if spawn<=0 and spires.size()>0 and foes.size()<spires.size()+5:
        var at=spires[int(clock)%spires.size()].at
        add_foe(at+Vector2(0,18),"raider")
        spawn=2.45 if stage else 3.5
    for item in loot.duplicate():
        if hero.distance_to(item)<=56:
            loot.erase(item)
            score+=1
            hp=mini(8,hp+1)
            sounds.pickup.play()
    if foes.is_empty() and loot.is_empty() and absf(hero.x-480)<94 and hero.y<82:
        if stage==1:
            won=true
        else:
            stage+=1
            shots.clear()
            start_room()
        sounds.pickup.play()

func dock_step():
    if foes.is_empty():
        if score==stage:
            score+=1
            hp=mini(8,hp+2)
            sounds.pickup.play()
        if score==PLAN.count:won=true
        elif hero.x>stage*650+835:
            stage+=1
            start_room()

func hazards(dt):
    if not foes.any(func(f):return f.kind=="spire" or f.kind=="boss"):
        danger.clear()
        return
    warning-=dt
    if warning<=0:
        danger={"at":hero,"life":1.0}
        warning=3.2 if VAULT and stage==0 else 2.45
    if danger.is_empty():return
    danger.life-=dt
    if danger.life>0:return
    var at=danger.at
    danger.clear()
    flash(at,110,Color("ff5431"))
    var inside=hero.distance_to(at)<106 if VAULT else absf(hero.y-at.y)<90
    if inside and immune<=0:
        hp=maxi(0,hp-2)
        immune=.95
        sounds.pulse.play()

func tick(dt:float,move:Vector2,fire:bool,skill:bool):
    if won or hp<=0:return
    if not active and not move and not fire and not skill:return
    active=true
    clock+=dt
    immune-=dt
    cool-=dt
    special-=dt
    chain-=dt
    if move:stride+=dt*13
    if move.x:face=signf(move.x)
    hero+=move.normalized()*PLAN.speed*dt
    hero.x=clampf(hero.x,scroll+(94 if VAULT else 55),scroll+(866 if VAULT else 905))
    hero.y=clampf(hero.y,40,451)
    if not VAULT:scroll=maxf(scroll,minf(stage*650+145,minf(hero.x-400,scroll+dt*450)))
    if skill and special<=0:
        special=3 if VAULT else 2.2
        immune=.65
        if VAULT:burst(215)
        else:
            jump=.54
            sounds.jump.play()
    if jump>0:
        jump=maxf(0,jump-dt)
        if jump==0:burst(183)
    if fire and cool<=0 and jump==0:attack()
    for b in shots:
        b.at+=b.velocity*dt
        b.life-=dt
        for f in foes:
            if f.hp>0 and b.at.distance_to(f.at)<36:
                hit(f,1)
                b.life=0
                break
    shots=shots.filter(func(b):return b.life>0)
    foes=foes.filter(func(f):return f.hp>0)
    for p in sparks:p.life-=dt
    sparks=sparks.filter(func(p):return p.life>0)
    for f in foes:chase(f,dt)
    hazards(dt)
    if hp<=0:return
    if VAULT:vault_step(dt)
    else:dock_step()

func _physics_process(dt):
    if Input.is_action_just_pressed("restart"):
        get_tree().reload_current_scene()
        return
    var move=Input.get_vector("left","right","forward","back")
    move+=Input.get_vector("ui_left","ui_right","ui_up","ui_down")
    tick(dt,move,Input.is_action_pressed("action"),Input.is_action_pressed("interact"))
    queue_redraw()

# Draw from back to front. Never change collision coordinates to fake height.
func project(p:Vector2):
    return Vector2(p.x-scroll,124+.79*p.y if VAULT else 315+.416*p.y)

func oval(at:Vector2,w:float,h:float,color:Color,line:=0.0):
    if w<=0 or h<=0:return
    draw_set_transform(at,0,Vector2(1,h/w))
    if line>0:draw_arc(Vector2.ZERO,w,0,TAU,52,color,line,true)
    else:draw_circle(Vector2.ZERO,w,color,true,-1,true)
    draw_set_transform(Vector2.ZERO)

func label(text:String,x:float,y:float,font_size:int,color:=GOLD):
    draw_string(ThemeDB.fallback_font,Vector2(x-300,y),text,HORIZONTAL_ALIGNMENT_CENTER,600,font_size,color)

func band(top:float,bottom:float,offset:float):
    var first=floori(offset/960)
    var source=Rect2(0,top*BACK.get_height()/540.0,BACK.get_width(),(bottom-top)*BACK.get_height()/540.0)
    for i in [first,first+1]:
        draw_set_transform(Vector2(i*960-offset+(960 if i%2 else 0),top),0,Vector2(-1 if i%2 else 1,1))
        draw_texture_rect_region(BACK,Rect2(0,0,961,bottom-top),source)
    draw_set_transform(Vector2.ZERO)

func actor(f):
    var p=project(f.at)
    var s=.76+.00094*f.at.y
    var player=f.kind=="hero"
    var tower=f.kind=="spire"
    var boss=f.kind=="boss"
    var item=f.kind=="loot"
    var action=cool>(.14 if VAULT else .36 if combo==3 else .16) if player else f.strike>0
    var frame="special" if item else "objective" if tower else "raider"
    if player:frame="strike" if action else "pilot"
    elif boss:frame="special" if action else "objective"
    elif action:frame="attack"
    var img=art[frame]
    var height=(46 if item else 114 if tower else 184 if boss else (91 if player else 72) if VAULT else 144)*s
    var width=height*img.get_width()/img.get_height()
    var rise=0.0
    if item:rise=16+6*sin(clock*4)
    elif player:rise=sin(jump/.54*PI)*121+absf(sin(stride))*6
    elif not tower:rise=absf(sin(clock*7+p.x*.009))*5
    oval(p,height*.39,height*.1,Color("150b2399"))
    if player:oval(p,height*.4,height*.115,SEA,3)
    if tower or item:oval(p,height*.52,height*.13,GOLD if item else Color("fa843d"),2)
    var color=Color.WHITE
    if f.hit>0 or (player and immune>0 and int(clock*12)%2):color.a=.55
    var dir=face if player else -f.face
    var reach=height*.18 if action else 0.0
    draw_set_transform(p-Vector2(0,rise),0,Vector2(dir,1))
    draw_texture_rect(img,Rect2(-width*.5+reach,-height,width,height),false,color)
    draw_set_transform(Vector2.ZERO)
    if not player and not item:
        draw_rect(Rect2(p.x-26,p.y-height-10,52,6),INK)
        draw_rect(Rect2(p.x-25,p.y-height-9,50.0*f.hp/f.max,4),GOLD if tower else Color("ff6266"))

func _draw():
    if VAULT:band(0,540,0)
    else:
        band(0,292,scroll*.26)
        band(292,540,scroll)
    if PLAN.tint!="" or (VAULT and stage):
        draw_rect(Rect2(0,0,960,540),Color((PLAN.tint if PLAN.tint!="" else "#4120aa")+"50"))
    for i in 36:
        var x=fposmod(i*191+sin(i+clock)*9,960)
        if VAULT:oval(Vector2(x,540-fposmod(clock*29+i*49,530)),1.6,2.6,Color("ffaa5096"))
        else:oval(Vector2(313+x*.4,239+i%43),3+2*sin(i+clock*4),1,Color("fff8bfbb"))
    if foes.is_empty() and loot.is_empty() and not won:
        if VAULT:oval(Vector2(480,132),78,15,GOLD,4)
        var at=Vector2(480,99) if VAULT else Vector2(827,258)
        draw_rect(Rect2(at-Vector2(102,28),Vector2(205,40)),INK)
        label("↑  Sun door" if VAULT else "Advance  →",at.x,at.y,22)
    if not danger.is_empty():
        var mark=project(danger.at)
        if VAULT:
            oval(mark,106,84,Color("fb443976"))
            oval(mark,106,84,GOLD,3)
            oval(mark,106*danger.life,84*danger.life,Color.WHITE,3)
        else:
            draw_rect(Rect2(0,mark.y-37.44,960,74.88),Color("f523437e"))
            for side in [-1,1]:
                var y=mark.y+side*37.44*danger.life
                draw_line(Vector2(0,y),Vector2(960,y),Color.WHITE,3)
        label("Dodge!" if VAULT else "Leap!",mark.x,mark.y-83,23)
    for f in foes:
        if f.wind>0:
            var r=165 if f.kind=="boss" else 73 if VAULT else 110
            var point=project(f.at)
            oval(point,r,r*(.79 if VAULT else .416),Color("f9494388"))
            oval(point,r,r*(.79 if VAULT else .416),Color("fff2c7"),3)
            label("!",point.x,point.y-(78 if VAULT else 152)*(.76+.00094*f.at.y),30,Color.WHITE)
    var actors=foes.duplicate()
    actors.append({"kind":"hero","at":hero,"hit":0})
    for p in loot:actors.append({"kind":"loot","at":p,"face":-1,"hit":0,"strike":0})
    actors.sort_custom(func(a,b):return a.at.y<b.at.y)
    for a in actors:actor(a)
    for b in shots:
        var point=project(b.at)-Vector2(0,38)
        draw_circle(point,23,Color("00edff48"))
        draw_circle(point,10,SEA)
        draw_circle(point,6,Color.WHITE)
    for p in sparks:
        var size=p.size*(1-p.life/.3)
        oval(project(p.at)-Vector2(0,10),size,size*(.79 if VAULT else .416),Color(p.color,p.life/.3),6)
    draw_rect(Rect2(16,15,253,52),INK)
    draw_rect(Rect2(705,15,239,52),INK)
    for i in 8:draw_rect(Rect2(29+29*i,25,24,13),Color("ff786e") if i<hp else Color("4b415f"))
    draw_rect(Rect2(29,47,227*clampf(1-special/(3 if VAULT else 2.2),0,1),8),SEA)
    label(("Sigils  " if VAULT else "Waves  ")+str(score)+" / "+str(PLAN.count),824,49,23)
    if not active:
        draw_rect(Rect2(202,480,556,46),INK)
        label("WASD   ·   Space fires   ·   E bursts" if VAULT else "WASD   ·   Space punches   ·   E leaps",480,511,22)
    if won or hp<=0:
        draw_rect(Rect2(234,194,492,137),INK)
        label(("The vault opens" if VAULT else "Harbor freed") if won else "Fallen",480,255,37)
        label("R   Play again",480,300,21,SEA)
