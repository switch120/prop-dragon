extends Node2D
## World layers are drawn back-to-front. The transparent viewport is a
## real 3D scene with an orthographic camera and three-point lighting.
const SKY = preload("res://art/mere.webp")
const RUINS = preload("res://art/ruins.webp")
const CORNICE = preload("res://art/cornice.webp")
const ROCK = preload("res://art/ledge.webp")
const RELIC = preload("res://art/relics.webp")
const Flight = preload("res://scripts/flight.gd")
const GOLD = Color("ffcf78")
const PALE = Color("fff1ce")
const AQUA = Color("a3f6ef")
const INK = Color("0b121e")
const BOWL = Rect2(42,109,576,594)
const OWL = Rect2(628,0,915,724)
const BELL = Rect2(1554,0,610,724)
const TREE = Rect2(904,0,870,887)
const ARCH = Rect2(0,0,903,887)
var game
var w
var t := 0.
var scroll:Vector2
var halo:GradientTexture2D
var fade:GradientTexture2D
var text_face := FontVariation.new()
var display_face := FontVariation.new()
var leaves: Array[Vector3] = []

func _ready():
	texture_filter=CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	text_face.base_font=ThemeDB.fallback_font
	text_face.variation_opentype={2003265652:690}
	display_face.base_font=ThemeDB.fallback_font
	display_face.variation_opentype={2003265652:760}
	halo=gradient(true)
	fade=gradient(false)
	var rng=RandomNumberGenerator.new()
	rng.seed=133
	for i in 114:leaves.append(Vector3(rng.randf()*1700,rng.randf()*980,rng.randf()))

func gradient(radial:bool):
	var tex=GradientTexture2D.new()
	tex.width=256
	tex.height=256 if radial else 8
	tex.gradient=Gradient.new()
	tex.gradient.colors=PackedColorArray([Color.WHITE,Color(1,1,1,0)])
	if radial:
		tex.fill=GradientTexture2D.FILL_RADIAL
		tex.fill_from=Vector2(.5,.5)
		tex.fill_to=Vector2(1,.5)
		tex.gradient.add_point(.33,Color(1,1,1,.42))
		tex.gradient.add_point(.61,Color(1,1,1,.102))
	return tex

func glow(p:Vector2,rx:float,ry:float,c:Color):
	draw_texture_rect(halo,Rect2(p-Vector2(rx,ry),Vector2(2*rx,2*ry)),false,c)

func shade(p:Vector2,size:Vector2,c:Color,angle:float):
	draw_set_transform(p,angle)
	draw_texture_rect(fade,Rect2(Vector2.ZERO,size),false,c)
	draw_set_transform(Vector2.ZERO)

func label(s:String,p:Vector2,size:int,color:Color=PALE,book:=false,center:=false,outline:=true):
	var f:Font=display_face if book else text_face
	var a=p.round()
	if center:a.x-=round(f.get_string_size(s,HORIZONTAL_ALIGNMENT_LEFT,-1,size).x*.5)
	if outline:draw_string_outline(f,a,s,HORIZONTAL_ALIGNMENT_LEFT,-1,size,4,Color("071320b5"))
	draw_string(f,a,s,HORIZONTAL_ALIGNMENT_LEFT,-1,size,color)

func diamond(p:Vector2,b:float,h:float,c:Color):
	draw_colored_polygon(PackedVector2Array([p+Vector2(-b,0),p+Vector2(0,-h),p+Vector2(b,0),p+Vector2(0,h)]),c)

func star(p:Vector2,r:float,c:Color):
	diamond(p,r,r*.16,c)
	diamond(p,r*.2,r*1.48,c)
	draw_circle(p,r*.23,c)

func flourish(p:Vector2,length:float):
	for sign_x in [-1,1]:
		draw_line(p+Vector2(13*sign_x,0),p+Vector2(length*sign_x,0),Color("be935c"),1.8,true)
		diamond(p+Vector2(24*sign_x,0),7,3,GOLD)
		diamond(p+Vector2(length*sign_x,0),4,4,GOLD)
	star(p,12,GOLD)

func loc(p:Vector2)->Vector2:
	return Vector2(p.x-scroll.x,661+scroll.y-p.y)

# Sprite regions use the original art coordinates. Rescale to the packaged sheets.
func region_for(tex:Texture2D, region:Rect2) -> Rect2:
	var scale_factor = tex.get_size()/Vector2(1774,887) if tex==RUINS else tex.get_size()/Vector2(2172,724)
	return Rect2(region.position*scale_factor,region.size*scale_factor)

func asset(tex:Texture2D,region:Rect2,foot:Vector2,width:float,col:=Color.WHITE,flip:=false):
	var size=Vector2(width,width*region.size.y/region.size.x)
	if foot.x+width*.5<0 or foot.x-width*.5>1600 or foot.y<0 or foot.y-size.y>900:return
	draw_set_transform(foot,0,Vector2(-1 if flip else 1,1))
	draw_texture_rect_region(tex,Rect2(Vector2(-size.x*.5,-size.y),size),region_for(tex,region),col)
	draw_set_transform(Vector2.ZERO)

func backdrop(menu:bool):
	var u=clampf((scroll.x+200)/10000.,0.,1.)
	var offset=616.0 if menu else 280+u*630
	draw_texture_rect(SKY,Rect2(-offset,-34-69*u,2670,1028),false,Color("b7d4e0"))
	glow(Vector2(1485-offset,205-u*69),350,350,Color("ffecae40"))
	for i in 5:
		var v=float(i)
		var p=Vector2(fposmod(i*557-t*(6+i)-scroll.x*.08,2270)-280,560+74*sin(v*5+t*.18))
		glow(p,820,135,Color("bae7ea61"))
	if menu:return
	# Far ruins are separated from the playing plane by the mist.
	for item in [[240,370,525],[1650,300,700],[3470,230,630],[4480,365,790],[6280,410,530]]:
		var p=Vector2(item[0]-scroll.x*.57,item[1]+560+scroll.y*.39)
		asset(RUINS,ARCH,p,item[2],Color("44647db9"))
	for x in [300,1380,2950,3740,4750,5620,7260]:
		asset(RUINS,TREE,Vector2(x-scroll.x*.724,900+scroll.y*.45),630,Color("35516f90"),true)
	glow(Vector2(780,685),1600,380,Color("84bbce5c"))
	# Local landmarks. Shafts of light and parallax pass behind the solid ledges.
	for item in [[8,0,840,1],[1935,90,540,0],[3020,206,615,1],[4250,100,730,0],
			[5670,210,660,1],[6910,380,625,0],[8100,310,740,1],[8610,310,435,1],[10420,995,1040,0]]:
		var p=loc(Vector2(item[0],item[1]))
		p.x=800+(p.x-800)*.964
		p.y+=62
		if item[1]==995:continue
		var is_tree=item[3]==1
		asset(RUINS,TREE if is_tree else ARCH,p,item[2],Color("91a8bf"),item[0]==8840)
		if not is_tree:glow(p-Vector2(item[2]*.02,item[2]*.56),100,122,Color("ffad5250"))
	for j in 5:
		glow(Vector2(160*j+450,625+sin(t*.5+j)*22),650,148,Color("8fbdcd2b"))

func weather():
	for a in leaves:
		var p=Vector2(fposmod(a.x+t*(27+44*a.z)-scroll.x*(.38+a.z*.81),1700)-50,
			fposmod(a.y+t*(15+22*a.z)+27*cos(a.x+t*1.55)+scroll.y*.58,980)-40)
		if a.z<.77:
			var f=.45+.36*sin(a.x+3*t)
			draw_circle(p,1+a.z*1.8,Color(1,.88,.49,f))
			if a.z>.58:glow(p,12,12,Color(1,.66,.2,.38*f))
		else:
			draw_set_transform(p,a.x+t*(1+a.z))
			diamond(Vector2.ZERO,3+sin(t*4+a.y)*2,7,Color("c57846d0") if a.y>520 else Color("8e432ccc"))
			draw_set_transform(Vector2.ZERO)

func cliff(x:float,y:float,width:float,small:bool,variant:int):
	if x>1600 or x+width<0 or y>945:return
	if small:
		draw_texture_rect(CORNICE,Rect2(x-2,y-width*.076,width+4,width*.385),false)
		glow(Vector2(x+width*.5,y+width*.082),42,34,Color(1,.72,.18,.38+.22*sin(t*3)))
		return
	var h=clampf(width*.44,435.,680.)
	var ox=0 if width>1200 else (variant*349)%585
	var region=Rect2(ox,0,2172-ox-(0 if width>1200 else (variant*167)%370),724)
	draw_rect(Rect2(x+5,y+60,width-10,1200),Color("060f19"))
	draw_texture_rect_region(ROCK,Rect2(x-6,y-h*.125,width+12,h),region_for(ROCK,region))
	shade(Vector2(x+6,y+h*.86),Vector2(h*.48,width-12),Color("060f19"),-PI/2)
	# A scatter of gold lichens along the rim.
	for k in int(width*.086):
		var u=fposmod(k*131.285+variant*234,width-21)+11
		var f=sin(k*178.3+variant)
		var start=Vector2(x+u,y-3+4*f)
		for j in 3:
			draw_line(start,start+Vector2(5+6*j+5*f,-6-j*4-5*sin(k*92.83)),Color("bc945795"),1.8,true)

func shadow(p:Vector2,r:float):
	glow(p,r,16,Color("050714f6"))
	glow(p,r*.7,11,Color("030510dd"))

func tongue(base:Vector2,height:float,width:float,seed_value:int,c:Color):
	var points=PackedVector2Array()
	for j in 21:
		var a=float(j)/10.
		var u=1.-absf(1.-a)
		var sway=u*(sin(seed_value+t*9-u*6)*12+14*u)+u*u*11*sin(t*6+seed_value)
		var radius=width*sqrt(1.-u)*(.76+.2*sin(t*8+seed_value+u*9))
		points.append(base+Vector2(sway+signf(a-1.)*radius,-u*height))
	draw_colored_polygon(points,c)

func fire(p:Vector2,power:float):
	glow(p-Vector2(0,35),155*power,177*power,Color("ff6d13a2"))
	for i in 7:
		var f=float(i)/6.
		var height=power*(64.+28*sin(t*5+i*9)+48*sin(PI*f))
		var base=p+power*Vector2((f-.5)*66,1)
		tongue(base,height,power*23,i,Color("f35616bb"))
		tongue(base,height*.72,power*14,i,Color("ffaf29eb"))
		tongue(base,height*.40,power*10,i,Color("fff8a6"))
	glow(p,71*power,83*power,Color("fff292e0"))
	for j in 13:
		var u=fposmod(j*.23+t*.8,1)
		draw_circle(p+Vector2(sin(j*56+u*3)*39+u*45,-u*169)*power,2.6,Color(1,.8,.24,1-u))

func quill(p:Vector2,scale_factor:float):
	draw_set_transform(p,-.56,Vector2.ONE*scale_factor)
	var pts=PackedVector2Array([Vector2(-6,12),Vector2(-12,-9),Vector2(-7,-7),Vector2(-12,-15),Vector2(-8,-27),Vector2(5,-38),Vector2(11,-18),Vector2(6,-10),Vector2(11,-13),Vector2(10,0),Vector2(0,14)])
	draw_colored_polygon(pts,GOLD)
	draw_line(Vector2(-4,22),Vector2(2,-31),Color("79401e"),2,true)
	draw_line(Vector2(-1,22),Vector2(4,-31),PALE,2,true)
	draw_set_transform(Vector2.ZERO)

func landmarks():
	var bell=loc(Flight.BELL)
	if bell.x<1680:
		asset(RUINS,ARCH,bell+Vector2(18,346),900)
		glow(bell,228,225,Color("ffcc6380"))
		draw_line(bell-Vector2(0,154),bell-Vector2(0,103),Color("362921"),7,true)
		draw_set_transform(bell-Vector2(0,118),sin(t*(4.6 if w.won else 1.4))*(.43 if w.won else .045))
		draw_texture_rect_region(RELIC,Rect2(-96,0,192,228),region_for(RELIC,BELL))
		draw_set_transform(Vector2.ZERO)
		if w.won:
			for i in 3:
				var a=fposmod((t-game.end_at)*.51+.34*i,1)
				draw_arc(bell,60+520*a,0,TAU,100,Color(1,.84,.49,(1-a)*.85),3.,true)
	for l in Flight.LEDGES.size():
		var data=Flight.LEDGES[l]
		var a=loc(Vector2(data[0],data[2]))
		cliff(a.x,a.y,data[1]-data[0],data.size()>3,l)
	for i in Flight.FIRES.size():
		var p=loc(Flight.FIRES[i])
		if p.x< -200 or p.x>1800:continue
		shadow(p,100)
		asset(RELIC,BOWL,p+Vector2(0,4),150)
		if w.lit[i]:
			fire(p+Vector2(0,-127),1.27)
			glow(p,158,31,Color("ff7a243d"))
		else:
			var at=p-Vector2(0,193+6*sin(t*3))
			glow(at,72,72,Color("fff5bd80"))
			diamond(at,15,23,INK)
			diamond(at,12,19,GOLD)
			diamond(at,9,16,INK)
			star(at,7,GOLD)
			# The three gates are part of the extinguished braziers.
			for j in 35:
				var u=fposmod(j*.28+t*.45,1.)
				draw_circle(p+Vector2(240+sin(t*3+j*7)*11,-u*360),2,Color(1,.59,.28,1-u))
	for feather in w.feathers:
		var p=loc(feather)+Vector2(0,sin(t*3+feather.x)*8)
		glow(p,73,82,Color("ffad26bd"))
		quill(p,1.3)
		star(p+Vector2(18,-30),6+sin(t*7)*3,PALE)
	if w.active_wind():
		for i in 54:
			var a=fposmod(i*.174+t*(.31+sin(i*17)*.1),1)
			var p=loc(Vector2(8905+fposmod(i*229.89,550)+52*sin(t*4+i),245+a*1275))
			var c=Color(.6,1,.96,sin(a*PI)*.76)
			draw_line(p,p+Vector2(-7,44+28*sin(i*13.58)),c,2,true)
			if i%3==0:star(p,7,c)
			if i%9==0:glow(p,130,480,Color(.39,1.,.98,sin(a*PI)*.36))


func sentries():
	for e in w.enemies:
		var p=loc(e.at)
		if p.x< -260 or p.x>1860:continue
		var size=308 if e.guard else 218
		glow(p,size*.7,size*.58,Color("1b1749ad"))
		if e.guard and e.mode!="return":
			var r=139+5*sin(t*5)
			glow(p,r*1.3,r*1.26,Color("560943b8"))
			draw_arc(p,r,0,TAU,96,Color("45133a"),6,true)
			draw_arc(p,r,0,TAU,96,Color("ff95ac"),2,true)
			for i in 8:
				star(p+Vector2.from_angle(t*.46+i*TAU/8)*r,8,Color("ffe4ba"))
		if e.mode=="warn":
			var mark=loc(e.target)
			var s=1.-e.clock/.8
			draw_dashed_line(p,mark,Color("891947db"),2,11,true,true)
			draw_arc(mark,27+44*s,0,TAU,52,Color("8f1651"),4,true)
			draw_arc(mark,25+44*s,0,TAU,52,Color("ffb1ae"),2,true)
			glow(p,size*.8,size*.55,Color("de186d94"))
		if e.mode=="dive":
			for j in 4:
				glow(p.lerp(loc(e.from),.11*j),75,45,Color("ac184279"))
		asset(RELIC,OWL,p+Vector2(0,size*.4),size,Color(2.9,1.4,1.4) if e.flash>0 else Color.WHITE)
		if e.guard or e.hp<2:
			for j in (4 if e.guard else 2):
				var q=p+Vector2(j*19-(28.5 if e.guard else 9.5),-size*.44)
				diamond(q,8,10,INK)
				diamond(q,5,7,Color("f06585") if j<e.hp else Color("574153"))
		if e.mode=="warn":
			star(p+Vector2(-size*.033,-size*.13),10,Color("ff559a"))
			star(p+Vector2(size*.033,-size*.13),10,Color("ff559a"))

func sterling(p:Vector2,height:float,menu:=false):
	if menu:shadow(p,height*.71)
	else:
		var floor_y=w.floor_below(w.pos.x,w.pos.y)
		if w.pos.y-floor_y<470:shadow(loc(Vector2(w.pos.x,floor_y)),145-clampf((w.pos.y-floor_y)*.19,0,90))
		if w.dash>0:
			for i in 9:
				var a=p+Vector2(-w.face*randf_range(20,165),-randf_range(38,167))
				draw_line(a,a-Vector2(w.face*148,0),Color("fff2bda3"),2,true)
	var span=game.dragon.cam.size
	var side=height*span/.87
	var origin=p-Vector2(side*.5,side*(.5+.428/span))
	var tint=Color.WHITE
	if not menu and w.immunity>0.0 and w.dash<=0.0:
		tint=Color(1.3,1.1,1.,.81+.16*sin(t*26))
	glow(p-Vector2(0,height*.42),height*.92,height*.80,Color("ffaf4c28"))
	var extent = Vector2.ONE * side
	if game.dragon.direction > 0:
		extent.x = -side
	draw_texture_rect(game.dragon.get_texture(),Rect2(origin,extent),false,tint)

func bolts():
	for s in w.shots:
		var p=loc(s.at)
		glow(p,130,95,Color("ff622abb"))
		var heading=Vector2(s.v.x,-s.v.y).angle()
		draw_set_transform(p,heading)
		for j in 6:
			var points=PackedVector2Array()
			var length=minf(s.age*640.,135.+39*sin(t*15+j*42))
			for i in 31:
				var u=1.-absf(1.-i/15.)
				var width=(1.-u)*13.+3.*sin(PI*u)
				var v=sin(j*32.+t*11.+u*6)*u*17+sin(j*61)*8
				points.append(Vector2(-u*length,v+width*signf(i-15)))
			draw_colored_polygon(points,Color(1,.24+.1*j,.05,.75))
		draw_set_transform(Vector2.ZERO)
		draw_circle(p,19,Color("ffb329"),true,-1,true)
		glow(p,52,44,Color("ffff8ff7"))
		star(p,13,PALE)
	for m in game.motes:
		var p=loc(m.at)
		var c=m.color
		c.a=minf(1,m.life*4.)
		draw_line(p,p-Vector2(m.v.x,-m.v.y)*.022,c,m.size,true)

func menu():
	backdrop(true)
	asset(RUINS,TREE,Vector2(1620,833),1010,Color("acb1c6"),true)
	asset(RUINS,ARCH,Vector2(113,774),1000,Color("455063"),true)
	cliff(-140,739,1950,false,0)
	shade(Vector2.ZERO,Vector2(1090,900),Color("040d19fc"),0)
	shade(Vector2.ZERO,Vector2(860,900),Color("040d19c5"),0)
	shade(Vector2(0,900),Vector2(218,1600),Color("070f1bd9"),-PI/2)
	sterling(Vector2(1132,739),457,true)
	weather()
	var x=449
	flourish(Vector2(x,136),121)
	label("E M B E R F A L L",Vector2(x,190),21,GOLD,false,true)
	label("Sterling’s",Vector2(x,348),116,PALE,true,true)
	label("First Flight",Vector2(x,479),121,GOLD,true,true)
	label("T H E   B E L L   O F   E M B E R F A L L",Vector2(x,558),20,PALE,false,true)
	var p=Vector2(x,687)
	glow(p,245,61,Color(1.,.64,.18,.19+.065*sin(t*3)))
	for j in [-1,1]:
		var edge=p+Vector2(190*j,0)
		draw_line(edge,p+Vector2(241*j,0),Color("d5ae70"),1.7,true)
		diamond(edge,7,7,GOLD)
	label("START   ·   Begin flight" if game.pad else "ENTER   ·   Begin flight",p+Vector2(0,10),28,PALE,false,true)
	label("M   Sound "+("off" if game.sounds.muted else "on")+"      /      F11   Full screen      /      Esc   Quit",Vector2(800,852),20,Color("ccd1cd"),false,true)

func hud():
	shade(Vector2(1600,0),Vector2(156,1600),Color("050d1bdb"),PI/2)
	shade(Vector2(0,900),Vector2(188,1600),Color("030912ff"),-PI/2)
	for j in Flight.MAX_HP:
		var p=Vector2(67+j*39,58)
		diamond(p,21,27,INK)
		diamond(p,17.5,24,GOLD)
		diamond(p,15,21,Color("2b2331"))
		if j<w.hp:
			diamond(p,12,18,Color("dc4736"))
			diamond(p+Vector2(0,-5),9,10,Color("ff8650"))
			diamond(p+Vector2(-2,-8),3,5,PALE)
	for i in 2:
		var p=Vector2(49,104+12*i)
		draw_line(p,p+Vector2(154,0),INK,8)
		var fill=1-clampf(w.recharge/.81,0,1) if i==0 else float(w.flap_ready and w.lit[0])
		if fill>0:draw_line(p,p+Vector2(154*fill,0),AQUA if i==0 else GOLD,4)
	var fires=w.lit.count(true)
	var objective="Light the three braziers" if fires<3 else "Reach the bell"
	var fighting=w.pos.x>7360 and not w.keeper_gone
	if fighting:objective="The bell keeper"
	label(objective,Vector2(800,64),32,PALE,true,true)
	for i in 3:
		var p=Vector2(760+i*40,100)
		diamond(p,12,15,INK)
		diamond(p,10,13,GOLD)
		diamond(p,8,11,Color("ed5c24") if w.lit[i] else INK)
		if w.lit[i]:
			glow(p,40,44,Color("ff8627a2"))
			star(p,8,PALE)
	quill(Vector2(1433,65),.79)
	label("%d / 5"%(5-w.feathers.size()),Vector2(1470,69),28,PALE)
	if w.immunity>.95 and w.hp<4:
		shade(Vector2(0,900),Vector2(215,1600),Color(.61,.02,.11,(w.immunity-.95)*.86),-PI/2)
	if w.banner>0:
		glow(Vector2(800,819),585,76,Color("0b1220fb"))
		label(w.message,Vector2(800,828),31,GOLD,true,true)
	elif game.hints:
		var hint=""
		if not w.lit[0] or w.pos.x<810:
			hint="Move with A / D     ·     Hold F to breathe fire"
		elif w.pos.x<1470:
			hint="Space to leap     ·     Tap again to flap, then hold to glide"
		elif w.pos.x<3050:
			hint="Hold F to fight     ·     Shift to dash through a dive"
		elif w.pos.x<4200:
			hint="Golden feathers restore health.  Look above the path."
		elif w.pos.x<5470:hint="Leap from the edge.  Flap near the top, then hold to glide."
		elif w.pos.x<7500:hint="Follow the rising path.  Each landing restores your wingbeat."
		elif fighting:hint="Dash through the dive.  Breathe fire when the shield drops."
		elif not w.active_wind():hint="Breathe fire into the last brazier."
		elif w.pos.x<9560:hint="Stay in the updraft until you rise above the tower."
		else:hint="Fly to the bell."
		if game.pad:
			hint=hint.replace("A / D","the left stick").replace("Space","A").replace("Hold F","Hold X").replace("Shift","B")
		label(hint,Vector2(800,823),27,PALE,false,true)
	if game.hints:
		var row="A  Jump      X  Fire      B  Dash      RB  Hints      Start  Pause" if game.pad else "Space  Jump      F  Fire      Shift  Dash      H  Hints      Esc  Pause"
		label(row,Vector2(800,872),21,Color("d2dce0"),false,true)
	if game.intro>0:draw_rect(Rect2(0,0,1600,900),Color(.03,.06,.09,game.intro*.78))

func pause():
	draw_rect(Rect2(0,0,1600,900),Color("07111bde"))
	flourish(Vector2(800,128),180)
	label("A moment to rest",Vector2(800,239),74,PALE,true,true)
	var commands=["A / D   or   ← / →","Space","F   or   left click","Shift","H","V","M"]
	if game.pad:commands=["Left stick","A","X","B","RB","Right stick press","LB"]
	var details=["Move","Jump, flap again in midair, hold to glide","Breathe fire","Dash through danger","Hints   ·   "+("on" if game.hints else "off"),"Camera shake   ·   "+("on" if game.use_shake else "off"),"Sound   ·   "+("off" if game.sounds.muted else "on")]
	for i in details.size():
		label(commands[i],Vector2(406,325+i*49),26,GOLD)
		label(details[i],Vector2(691,325+i*49),26,PALE)
	label("Lighting a brazier heals you and sets a checkpoint.",Vector2(800,694),24,PALE,true,true)
	label("Start   Resume      /      Y   Restart" if game.pad else "Esc   Resume      /      R   Restart",Vector2(800,795),29,GOLD,false,true)

func ending():
	shade(Vector2.ZERO,Vector2(920,900),Color("07111bf8"),0)
	shade(Vector2.ZERO,Vector2(840,900),Color("07111be0"),0)
	var x=350
	flourish(Vector2(x,202),134)
	label("E M B E R F A L L",Vector2(x,268),23,GOLD,false,true)
	label("First flight",Vector2(x,383),92,PALE,true,true)
	label("“Did you see me?  I flew!”",Vector2(x,460),33,GOLD,true,true)
	label("%d of 5 feathers     ·     %d falls"%[5-w.feathers.size(),w.deaths],Vector2(x,545),27,PALE,false,true)
	label("Start   Fly again     /     Back   Title" if game.pad else "Enter   Fly again     /     Esc   Title",Vector2(x,680),25,GOLD,false,true)

func _draw():
	t=game.t
	w=game.world
	scroll=game.cam+game.shake
	if game.state==game.TITLE:
		menu()
		return
	backdrop(false)
	landmarks()
	sentries()
	sterling(loc(w.pos),239 if game.state==game.END else 219)
	bolts()
	weather()
	if game.state==game.END:ending()
	elif game.state==game.PAUSE:pause()
	else:hud()
