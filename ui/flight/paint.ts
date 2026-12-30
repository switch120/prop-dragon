import {fires,Island,ledges} from './island';
import mere from './mere.webp';
import ruins from './ruins.webp';
import ledge from './ledge.webp';
import cornice from './cornice.webp';
import relics from './relics.webp';
import flight from './flight.webp';
import silver from './sterling-flight.webp';
import portrait from './starter/portrait.webp';

function imageUrl(bytes:Uint8Array){
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return 'data:image/webp;base64,'+btoa(text);
}
export const cover=imageUrl(portrait);
export const sky=imageUrl(mere);
function load(url:string){
  const image=new Image();
  image.src=url;
  return image;
}
const {sin,cos,PI}=Math;
const tau=PI*2;
const landmarks=[[8,0,840,1],[1935,90,540,0],[3020,206,615,1],[4250,100,730,0],
  [5670,210,660,1],[6910,380,625,0],[8100,310,740,1],[8610,310,435,1]];

export class Painter{
  private x=-210;
  private y=0;
  private art={mere:load(sky),rock:load(imageUrl(ledge)),shelf:load(imageUrl(cornice)),ruins:load(imageUrl(ruins)),
    relic:load(imageUrl(relics))};
  private dragon:HTMLImageElement;
  readonly ready:Promise<void[]>;
  constructor(private c:CanvasRenderingContext2D,private calm:boolean,private sterling=false){
    this.dragon=load(imageUrl(sterling?silver:flight));
    this.ready=Promise.all([...Object.values(this.art),this.dragon].map(image=>image.decode()));
  }
  private glow(x:number,y:number,r:number,color:string){
    const c=this.c;
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,'transparent');
    c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
  }
  private star(x:number,y:number,r:number,color='#ffeab2'){
    const c=this.c;
    c.fillStyle=color;c.beginPath();
    for(let i=0;i<8;i++){
      const d=i%2?r*.24:r;
      c.lineTo(x+cos(i*PI/4)*d,y+sin(i*PI/4)*d*1.45);
    }
    c.closePath();c.fill();
  }
  private piece(part:'tree'|'arch'|'owl'|'bell'|'bowl',x:number,y:number,w:number){
    if(x+w*.5<0 || x-w*.5>1600)return;
    const prop=part==='tree'||part==='arch';
    const image=prop?this.art.ruins:this.art.relic;
    const scale=image.width/(prop?1774:2172);
    const [sx,sy,sw,sh]={tree:[904,0,870,887],arch:[0,0,903,887],bowl:[42,109,576,594],
      owl:[628,0,915,724],bell:[1554,0,610,724]}[part];
    const h=w*sh/sw;
    this.c.drawImage(image,sx*scale,sy*scale,sw*scale,sh*scale,x-w/2,y-h,w,h);
  }
  private scenery(t:number){
    const c=this.c,u=(this.x+325)/10000;
    c.drawImage(this.art.mere,-280-u*630,-34-69*u,2670,1028);
    c.globalAlpha=.48;
    for(const [x,h,w] of [[240,370,525],[1650,300,700],[3470,230,630],[4480,365,790],[6280,410,530]])
      this.piece('arch',x-this.x*.57,h+560+this.y*.39,w);
    c.globalAlpha=.36;
    for(const x of [300,1380,2950,3740,4750,5620,7260])this.piece('tree',x-this.x*.724,900+this.y*.45,630);
    c.globalAlpha=1;
    c.fillStyle='#203e5940';c.fillRect(0,0,1600,900);
    for(const [x,h,w,tree] of landmarks)
      this.piece(tree?'tree':'arch',800+(x-this.x-800)*.964,723+this.y-h,w);
    const mist=c.createLinearGradient(0,250,0,900);
    mist.addColorStop(0,'#17294a12');mist.addColorStop(.56,'#8fbed238');mist.addColorStop(1,'#142840ee');
    c.fillStyle=mist;c.fillRect(0,0,1600,900);
    for(let i=0;i<65;i++){
      c.fillStyle=i%3?'#ffe599a0':'#ec8d57a0';
      c.fillRect((i*1293+t*(25+i)+17000-this.x*.69)%1700-50,(i*347+t*(15+i*.2)+this.y*.42)%960,3,4);
    }
    const bx=10550-this.x,by=661+this.y-1215;
    if(bx<1900){
      this.piece('arch',bx+18,by+346,900);
      this.glow(bx,by,240,'#ffc758ad');
      this.piece('bell',bx,by+108,192);
    }
    ledges.forEach(([a,b,h,small],i)=>{
      const x=a-this.x,y=661+this.y-h,w=b-a;
      if(x>1610 || x+w<0 || y>960)return;
      if(small)c.drawImage(this.art.shelf,x-2,y-w*.076,w+4,w*.385);
      else{
        const height=Math.max(435,Math.min(680,w*.44));
        const image=this.art.rock,s=image.width/2172;
        const left=w>1200?0:i*349%585,right=w>1200?0:i*167%370;
        c.fillStyle='#060f19';c.fillRect(x+5,y+60,w-10,1200);
        c.drawImage(image,left*s,0,image.width-(left+right)*s,image.height,x-6,y-height*.125,w+12,height);
      }
    });
  }
  private objectives(g:Island,t:number){
    const c=this.c;
    fires.forEach(([a,h],index)=>{
      const x=a-this.x,y=661+this.y-h;
      if(x< -170 || x>1750)return;
      this.piece('bowl',x,y+4,150);
      if(index>=g.flames){
        const mark=y-192+6*sin(t*3);
        this.glow(x,mark,70,'#ffe9a5cf');
        this.star(x,mark,26,'#221526');this.star(x,mark,19,'#ffd060');
        return;
      }
      this.glow(x,y-165,180,'#ff7b16d9');
      for(let i=0;i<7;i++){
        const base=x+(i-3)*12;
        const size=102+32*sin(t*5+i*9)+46*sin(i*PI/6);
        for(const [j,col] of ['#ff501aba','#ffb02ee9','#fff2a7'].entries()){
          const r=24-j*7,tip=base+14*sin(t*6+i),top=y-130-size*(1-.29*j);
          c.fillStyle=col;c.beginPath();c.moveTo(base-r,y-125);
          c.quadraticCurveTo(base-r,y-170,tip,top);
          c.quadraticCurveTo(base+r*1.7,y-166,base+r,y-125);c.fill();
        }
      }
    });
    for(const [a,h] of g.feathers){
      const x=a-this.x,y=661+this.y-h+sin(t*3+a)*8;
      if(x< -100 || x>1700)continue;
      this.glow(x,y,78,'#fba930bf');this.star(x+23,y-34,8);
      c.fillStyle='#ffcd68';c.beginPath();c.ellipse(x,y,14,33,-.52,0,tau);c.fill();
      c.strokeStyle='#fff7da';c.lineWidth=3;c.beginPath();c.moveTo(x+23,y+37);c.lineTo(x-13,y-27);c.stroke();
    }
    if(g.flames===3 && this.x>7050){
      for(let i=0;i<54;i++){
        const u=(i*.174+t*(.31+sin(i*17)*.1))%1;
        const x=8905+(i*229.89)%550+52*sin(t*4+i)-this.x,y=416+this.y-u*1275;
        if(i%9===0)this.glow(x,y,184,'#62fdfd6a');
        if(i%3===0)this.star(x,y,9,'#a3fffa');
        c.fillStyle='#affffaac';c.fillRect(x,y,2,52+sin(i*14)*24);
      }
    }
  }
  private combat(g:Island,t:number){
    const c=this.c;
    for(const b of g.birds){
      const x=b.x-this.x,y=661+this.y-b.y,w=b.guard?308:218;
      if(x< -250 || x>1850)continue;
      if(b.guard && b.phase!=='return'){
        this.glow(x,y,175,'#650943e8');
        c.beginPath();c.arc(x,y,139,0,tau);c.lineWidth=4;c.strokeStyle='#ff91b8';c.stroke();
        for(let i=0;i<8;i++)this.star(x+139*cos(t+i*PI/4),y+139*sin(t+i*PI/4),8);
      }
      if(b.phase==='warn'){
        const tx=b.tx-this.x,ty=661+this.y-b.ty;
        c.setLineDash([11,11]);c.strokeStyle='#ff85ab';c.lineWidth=4;
        c.beginPath();c.moveTo(x,y);c.lineTo(tx,ty);c.stroke();c.setLineDash([]);
        c.beginPath();c.arc(tx,ty,69-50*b.clock,0,tau);c.stroke();
        this.glow(x,y,134,'#de186dbd');
      }
      this.piece('owl',x,y+w*.4,w);
      if(b.flash>0)this.glow(x,y,120,'#fff3cbce');
      for(let i=0;i<b.hp;i++)this.star(x+(i-(b.hp-1)/2)*19,y-w*.44,8,'#ff9faa');
    }
    for(const s of g.shots){
      const x=s.x-this.x,y=661+this.y-s.y;
      this.glow(x,y,70,'#ff6d00ef');
      for(let i=5;i>=0;i--){
        c.fillStyle=i?'#ff8b25aa':'#ffffbc';c.beginPath();
        c.arc(x-s.vx*i*.011,y+s.vy*i*.011,17-i*2,0,tau);c.fill();
      }
    }
  }
  frame(g:Island,seconds:number){
    const c=this.c,t=this.calm?0:g.time;
    const h=g.x>8750 && g.y>540?Math.min(1090,Math.max(340,g.y-190)):g.floor+Math.min(185,Math.max(0,(g.y-g.floor-140)*.7));
    this.x+=(Math.min(9500,Math.max(-325,g.x-620+65*g.face))-this.x)*(1-Math.exp(-seconds*7.5));
    this.y+=(h-this.y)*(1-Math.exp(-seconds*6.5));
    if(Math.abs(g.x-this.x-650)>1030){this.x=g.x-555;this.y=h;}
    c.save();c.scale(c.canvas.width/1600,c.canvas.height/900);
    this.scenery(t);this.objectives(g,t);this.combat(g,t);
    const x=g.x-this.x,y=661+this.y-g.y;
    if(g.grounded){
      c.fillStyle='#030717c0';c.beginPath();c.ellipse(x,y,108,12,0,0,tau);c.fill();
    }
    const row=g.grounded?(Math.abs(g.vx)>20?1:0):(g.vy>0?3:2);
    const frame=Math.floor((row===3 && g.flap>0?(.47-g.flap)*16:row===0?t*3:g.time*(row===1?18:7)))%8;
    // Keep world scale independent of sprite resolution. Both sheets have eight square cells per row.
    const cell=this.dragon.naturalWidth/8;
    const span=row>=2?2.92:(this.sterling?1.85:1.8);
    const side=span*219/.87;
    c.translate(x,y);c.scale(g.face,1);
    if(g.immunity>0)c.globalAlpha=.72;
    if(g.dash>0)this.glow(-128,-90,155,'#b8ffffbd');
    c.drawImage(this.dragon,cell*frame,cell*row,cell,cell,-side/2,-side/2-108,side,side);
    c.restore();
  }
}
