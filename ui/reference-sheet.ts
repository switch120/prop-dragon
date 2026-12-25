type Part=[string,string,number,number,number,number,number,number];
export type Design={title:string;parts:Part[]};

// Both views are projections of the same approved part list used for the GLB.
export function drawSheet(canvas:HTMLCanvasElement,design:Design){
  const c=canvas.getContext('2d')!,p=design.parts;
  c.fillStyle='#f4eddd';c.fillRect(0,0,1200,720);
  c.fillStyle='#dfd7c6';
  for(let x=40;x<=1160;x+=20)for(let y=100;y<=580;y+=20)c.fillRect(x,y,2,2);
  const bounds=[2,3,4].map(i=>{
    const a=Math.min(...p.map(t=>Number(t[i])-Number(t[i+3])/2));
    const b=Math.max(...p.map(t=>Number(t[i])+Number(t[i+3])/2));
    return {mid:(a+b)/2,size:b-a};
  });
  const scale=Math.min(490/bounds[0].size,428/bounds[1].size,490/bounds[2].size);
  c.fillStyle='#243434';c.font='bold 34px system-ui';c.fillText(design.title,42,60,790);
  c.fillStyle='#805335';c.font='bold 20px monospace';c.fillText('COPPER   /   FORM STUDY',878,58);
  c.strokeStyle='#988873';c.lineWidth=1;
  for(const y of [84,340+scale*bounds[1].size/2,606]){
    c.beginPath();c.moveTo(40,y);c.lineTo(1160,y);c.stroke();
  }
  for(const side of [false,true]){
    const cx=side?890:310,depth=side?2:4;
    c.fillStyle='#594a3d';c.fillText(side?'02  RIGHT':'01  FRONT',cx-56,590);
    for(const [shape,color,x,y,z,w,h,d] of [...p].sort((a,b)=>a[depth]-b[depth])){
      c.save();
      c.translate(cx+scale*(side?bounds[2].mid-z:x-bounds[0].mid),340-scale*(y-bounds[1].mid));
      const a=scale*(side?d:w)/2,b=scale*h/2;
      c.beginPath();
      if(shape==='sphere')c.ellipse(0,0,a,b,0,0,Math.PI*2);
      else if(shape==='cone'){c.moveTo(-a,b);c.lineTo(0,-b);c.lineTo(a,b);c.closePath();}
      else c.rect(-a,-b,2*a,2*b);
      c.fillStyle='#'+color;c.fill();
      const wash=c.createLinearGradient(-a,shape==='sphere'?-b:0,a,shape==='sphere'?b:0);
      wash.addColorStop(0,'#ffffff30');wash.addColorStop(.26,'#ffffff55');
      wash.addColorStop(.52,'#ffffff00');wash.addColorStop(.96,'#16282970');
      c.fillStyle=wash;c.fill();c.strokeStyle='#142329ac';c.lineWidth=1.8;c.stroke();
      c.restore();
    }
  }
  const colors=Array.from(new Set(p.map(t=>t[1]))),step=1120/colors.length;
  colors.forEach((hex,i)=>{
    c.fillStyle='#'+hex;c.fillRect(40+step*i,630,step-6,34);
    c.fillStyle='#473b31';c.font='17px monospace';c.fillText('#'+hex.toUpperCase(),40+step*i,691,step-7);
  });
}
