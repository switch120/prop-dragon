extends RefCounted
## All positions are in island space, positive Y is up. A perch is
## [left edge, right edge, top height, optional small traversal shelf].
const LEDGES = [
	[-660,1190,0], [1510,2420,90], [2700,3440,206], [3650,4740,100],
	[5350,6080,210], [6510,7280,380], [7670,8890,310], [9710,11420,995],
	[2150,2480,405,1], [3160,3570,525,1], [5750,6040,507,1],
	[7070,7460,685,1], [8020,8480,600,1]]
const FIRES = [Vector2(900,0),Vector2(4290,100),Vector2(8550,310)]
const QUILLS = [Vector2(2330,506),Vector2(3400,626),Vector2(5870,608),Vector2(7270,786),Vector2(8270,701)]
const BELL = Vector2(10550,1215)
const ROOSTS = [Vector2(2060,300),Vector2(3170,399),Vector2(4060,340),Vector2(5820,420),Vector2(7020,609),Vector2(8130,528)]
const START = Vector2(360,0)
const WIND_LEFT = 8800
const WIND_RIGHT = 9590
const MAX_HP = 4
signal fx(kind:String, at:Vector2, amount:int)
signal note(sound:String)

var pos := START
var vel := Vector2.ZERO
var face := 1
var on_floor := true
var floor_height := 0.0
var safe_pos := START
var hp := MAX_HP
var lit := [false,false,false]
var feathers := []
var enemies := []
var shots := []
var time := 0.
var last_land := 0.
var flap_ready := true
var glide := false
var dash_ready := true
var recharge := 0.
var breath_cd := 0.
var flap := 0.
var dash := 0.
var immunity := 0.
var coyote := .12
var buffered := 0.
var won := false
var message := ""
var banner := 0.
var respawns := 0
var held_jump := false
var deaths := 0
var keeper_gone := false
var shake := 0.0

func _init():
	feathers.assign(QUILLS)
	for i in ROOSTS.size():
		var p = ROOSTS[i]
		var guard = i==ROOSTS.size()-1
		enemies.append({"at":p,"roost":p,"target":p,"from":p,"mode":"watch",
			"hp":4 if guard else 2, "clock":0.0,"phase":float(i),"flash":0.,"guard":guard})

func announce(text:String,duration:=2.25):
	message = text
	banner = duration

func active_wind() -> bool:
	return lit.count(true)==3

func in_wind() -> bool:
	return active_wind() and pos.x>WIND_LEFT and pos.x<WIND_RIGHT and pos.y<1270 and pos.y>-320

func next_fire() -> int:
	return lit.find(false)

func floor_below(x:float,y:float) -> float:
	var best := -950.
	for l in LEDGES:
		if x>=l[0]-14 and x<=l[1]+14 and l[2]<=y+.1:
			best=maxf(best,l[2])
	return best

func reappear(fall:=false):
	if fall:
		hp -= 1
		deaths += 1
		respawns += 1
	if hp<=0:
		hp=MAX_HP
		safe_pos=START
		for i in FIRES.size():
			if lit[i]:safe_pos=FIRES[i]-Vector2(145,0)
		announce("The flame remembers you.")

	elif fall:
		announce("A little more lift this time.",1.45)
	pos=safe_pos
	vel=Vector2.ZERO
	face=1
	on_floor=true
	floor_height=pos.y
	coyote=.12
	immunity=1.75
	dash=0.
	shake=0.
	flap_ready=true
	dash_ready=true
	buffered=0.
	recharge=0.
	shots.clear()
	for e in enemies:
		e.mode="watch"
		e.clock=0.
		e.at=e.roost
	fx.emit("flare",pos+Vector2(0,60),18)
	note.emit("wake")

func hurt(origin:Vector2):
	if immunity>0 or dash>0:return
	hp-=1
	shake=11
	immunity=1.55
	vel=Vector2(280*signf(pos.x-origin.x),290)
	on_floor=false
	fx.emit("hurt",pos+Vector2(0,90),18)
	note.emit("hit")
	if hp<=0:
		deaths+=1
		respawns+=1
		reappear()

func flare(i:int):
	if lit[i] or (i==2 and not keeper_gone):return
	lit[i]=true
	hp=MAX_HP
	safe_pos=FIRES[i]-Vector2(150,0)
	fx.emit("flare",FIRES[i]+Vector2(0,120),42)
	note.emit("wake")
	if active_wind(): announce("The updraft is awake.  Ride it to the bell.",2.8)
	elif i==0: announce("First flame    ·    Press jump again in the air to flap.",2.6)
	else: announce("Second flame    ·    Hold jump to glide across the breach.",2.6)

func shoot():
	breath_cd=.335
	var origin=pos+Vector2(face*(103 if on_floor else 130),136 if on_floor else 112)
	var target=origin+Vector2(face*660,0)
	var best=800.
	for e in enemies:
		var v:Vector2=e.at-origin
		if v.x*face>=-65 and absf(v.y)<245 and v.length()<best:
			target=e.at
			best=v.length()
	for i in FIRES.size():
		if i==2 and not keeper_gone:continue
		if not lit[i] and absf(pos.x-FIRES[i].x)<250 and absf(pos.y-FIRES[i].y)<175:
			flare(i)
			continue
		var v:Vector2=FIRES[i]+Vector2(0,120)-origin
		if not lit[i] and absf(v.y)<200 and v.x*face>=-155 and v.length()<best:
			if v.length()<145:
				flare(i)
			else:
				target=origin+v
				best=v.length()
	var dir=origin.direction_to(target)
	shots.append({"at":origin,"v":dir*1220,"age":0.0})
	fx.emit("spark",origin,8)
	note.emit("puff")

func combat(dt:float):
	for s in shots.duplicate():
		s.at+=s.v*dt
		s.age+=dt
		if s.age>.56:
			shots.erase(s)
			continue
		for i in FIRES.size():
			if (i!=2 or keeper_gone) and not lit[i] and s.at.distance_to(FIRES[i]+Vector2(0,120))<88:
				flare(i)
				shots.erase(s)
				break
		if not shots.has(s):continue
		for e in enemies:
			if s.at.distance_to(e.at)<(120 if e.guard else 88):
				shots.erase(s)
				if e.guard and e.mode!="return":
					fx.emit("wind",s.at,8)
					break
				strike(e,1)
				break
	var center=pos+Vector2(0,92)
	for e in enemies.duplicate():
		e.clock += dt
		e.flash=maxf(0,e.flash-dt)
		match e.mode:
			"watch":
				e.at=e.roost+Vector2(sin(time*1.7+e.phase)*75,25*sin(time*2.8+e.phase))
				if center.distance_to(e.at)<(800 if e.guard else 655) and immunity<1.0:
					e.mode="warn"
					e.clock=0.
					e.target=center
					note.emit("warn")
			"warn":
				if e.clock<.39:e.target=center
				if e.clock>.8:
					e.from=e.at
					e.target+=e.at.direction_to(e.target)*140
					e.clock=0.
					e.mode="dive"
			"dive":
				e.at=e.from.lerp(e.target,smoothstep(0.,.54,e.clock))
				if dash>0 and center.distance_to(e.at)<170:
					strike(e,2)
					e.mode="return"
					e.from=e.at
					e.clock=0.
					continue
				if center.distance_to(e.at)<(120 if e.guard else 92):
					hurt(e.at)
				if e.clock>.54:
					e.mode="return"
					e.clock=0.
					e.from=e.at
			"return":
				var duration=2.5 if e.guard else 1.45
				e.at=e.from.lerp(e.roost,smoothstep(0.,duration,e.clock))+Vector2(0,80*sin(e.clock*PI/duration))
				if e.clock>duration:
					e.mode="watch"
					e.clock=0.

func strike(e:Dictionary,damage:int):
	e.hp-=damage
	e.flash=.13
	note.emit("strike")
	shake=3.0
	fx.emit("spark",e.at,16)
	if e.hp<=0:
		if e.guard:
			keeper_gone=true
			announce("The bell keeper yields.  Light the last brazier.",1.65)
		fx.emit("hurt",e.at,28)
		enemies.erase(e)

func step(dt:float,axis:float,press:bool,hold:bool,fire:bool,dodge:bool):
	if won:return
	time+=dt
	banner-=dt
	immunity-=dt
	recharge-=dt
	breath_cd-=dt
	shake=maxf(0,shake-31*dt)
	flap=maxf(0,flap-dt)
	dash=maxf(0,dash-dt)
	coyote-=dt
	buffered-=dt
	if on_floor:coyote=.105
	if press:buffered=.125
	if absf(axis)>.1 and dash<=0:face=int(signf(axis))
	if dodge and recharge<=0 and dash_ready:
		dash=.175
		recharge=.81
		dash_ready=on_floor
		immunity=maxf(immunity,.30)
		fx.emit("wind",pos+Vector2(0,75),12)
		note.emit("rush")
	if dash>0:
		vel=Vector2(face*1170,0)
	else:
		vel.x=move_toward(vel.x,axis*552,dt*(3750 if on_floor else 2450))
		if buffered>0 and (coyote>0 or (flap_ready and lit[0])):
			if coyote<=0:
				flap_ready=false
				flap=.47
				vel.y=786
				fx.emit("wind",pos+Vector2(0,55),17)
				note.emit("rush")
			else:
				vel.y=902
				note.emit("jump")
				fx.emit("dust",pos,8)
			on_floor=false
			coyote=0.
			buffered=0.
		if not hold and held_jump and vel.y>540 and flap<=0:vel.y=540
		glide=hold and lit[0] and vel.y<=0 and not on_floor
		if in_wind():
			vel.y=move_toward(vel.y,970,dt*3350)
			flap_ready=true
			dash_ready=true
		else:
			vel.y=maxf(-260 if glide else -1340,vel.y-1850*dt)
	held_jump=hold
	var old=pos
	pos+=vel*dt
	pos.x=clampf(pos.x,28.,11110.)
	# Keep the exit on the far side of an unlit hearth out of reach.
	for i in FIRES.size():
		if not lit[i] and pos.x>FIRES[i].x+195:
			pos.x=FIRES[i].x+195
			vel.x=0.
	for ledge in LEDGES:
		if ledge.size()>3 or pos.y>ledge[2]:continue
		var side=0
		if old.x<ledge[0] and pos.x>=ledge[0]:side=-1
		if old.x>ledge[1] and pos.x<=ledge[1]:side=1
		if side==0:continue
		if pos.y>ledge[2]-35 and vel.y<=0:
			old.y=ledge[2]
		elif pos.y<ledge[2]-35:
			pos.x=ledge[0]-1 if side<0 else ledge[1]+1
			vel.x=0.
	on_floor=false
	for l in LEDGES:
		if pos.x<l[0]-14 or pos.x>l[1]+14:continue
		if vel.y<=0 and old.y>=l[2]-.01 and pos.y<=l[2]:
			pos.y=l[2]
			floor_height=pos.y
			if vel.y < -420:
				fx.emit("dust",pos,11)
				note.emit("land")
				last_land=time
			if l.size()==3 and pos.x>l[0]+85 and pos.x<l[1]-85:
				safe_pos=pos
			vel.y=0
			on_floor=true
			glide=false
			flap_ready=true
			dash_ready=true
			break
	if pos.y<floor_height-385:
		reappear(true)
		return
	if fire and breath_cd<=0:shoot()
	combat(dt)
	for q in feathers.duplicate():
		if q.distance_to(pos+Vector2(0,110))<122:
			feathers.erase(q)
			fx.emit("flare",q,16)
			hp=mini(MAX_HP,hp+1)
			note.emit("quill")
	if active_wind() and pos.x>BELL.x-125 and pos.y>=990:
		won=true
		shots.clear()
		fx.emit("flare",BELL,85)
		note.emit("bell")
