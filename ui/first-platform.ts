// The stock subjects stay detachable. These effects belong to the level and
// use the same local coordinates in the canvas and Godot's opening controller.
export function firstHorizon(sky:string,clock:boolean,pads:number[][]){
  const lights=clock?'#ffdf82':'#a6efff';
  let paint='<defs><radialGradient id="sunburst"><stop stop-color="#fffedf" stop-opacity=".82"/><stop offset="1" stop-color="#fffedf" stop-opacity="0"/></radialGradient></defs>';
  // Clear the silhouette at the left edge and carry the eye to the first ledge.
  paint+='<ellipse cx="49" cy="444" rx="94" ry="42" fill="url(#sunburst)"/>';
  for(const [x,y] of pads){
    paint+='<g transform="translate('+x+' '+y+')">'+
      '<circle cy="-52" r="48" fill="url(#sunburst)"/>'+
      '<path d="M-19 -84l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z M24 -48l1 4 5 2-5 1-1 5-2-5-4-1 4-2Z" fill="#fffef2"/>'+
      (clock?
        '<path d="M-40 11Q-33 32 -17 30L0 43 17 30Q33 32 40 11Z" fill="#583949"/>'+
        '<path d="M-35 13Q-28 30 -15 26L0 39 15 26Q28 30 35 13Z" fill="#be6a32"/>'+
        '<path d="M-24 18H24L0 34Z" fill="#3b6960"/><circle cy="24" r="6" fill="#ffe094"/><circle cy="24" r="3" fill="#713539"/>':
        '<path fill="#294976" d="M-48 12L-38 40 -30 25 -19 46 -9 31 9 57 16 29 24 35 31 25 40 39 45 14Z"/>'+
        '<path fill="#6094ca" d="M-43 15L-38 35 -33 17 -19 39 -18 18 8 50 9 15 23 30 29 17 39 34 42 16Z"/>'+
        '<path fill="'+lights+'" d="M-24 18L-19 37 -19 16 -7 21 7 39 0 15 16 21 16 16 35 24 33 15Z"/>')+
      '</g>';
  }
  if(clock){
    // Strings of lights cast small pools of light on the greenhouse glass.
    sky=sky.replace('opacity=".74"','opacity=".59"');
    for(let j=0;j<4;j++){
      paint+='<g transform="translate('+480*j+' 0)"><path d="M0 8Q240 142 480 8" fill="none" stroke="#633352" stroke-width="4"/>';
      for(let k=1;k<10;k++){
        const y=8+268*k*(10-k)/100;
        paint+='<g transform="translate('+48*k+' '+y+')"><circle r="22" cy="14" fill="url(#sunburst)"/>'+
          '<path fill="#62343a" d="M-2 -1H2V5L7 10V20L0 28 -7 20V10L-2 5Z"/>'+
          '<path fill="#ef8d35" d="M-5 11H5V19L0 25 -5 19Z"/><path fill="#fffdbe" d="M-3 11H3V19L0 22 -3 19Z"/></g>';
      }
      paint+='</g>';
    }
  }else{
    // Frame the mountains with a high cable and an enamel ski gondola.
    for(let i=0;i<2;i++){
      paint+='<g transform="translate('+960*i+' 0)"><path d="M0 25Q480 133 960 25" fill="none" stroke="#273860" stroke-width="3"/>'+
        '<g transform="translate(295 71)"><path stroke="#182743" stroke-width="5" d="M-17 -2L18 2M0 0V20"/>'+
        '<path fill="#17284d" d="M-27 14H26L31 51 20 63H-20L-31 52Z"/>'+
        '<path fill="#de4434" d="M-25 18H24L27 49 17 59H-18L-27 49Z"/>'+
        '<path fill="#27395d" d="M-21 21H20L23 43H-24Z"/>'+
        '<path fill="#92cde5" d="M-18 24H-4V39H-21Z M0 24H17L19 39H0Z"/>'+
        '<path fill="#fffedf" d="M-17 24H-8L-21 36Z M1 24H10L1 33Z M-25 47H26V50H-25Z M-27 17Q-18 9 1 13 Q21 10 28 17Z"/></g></g>';
    }
  }
  return sky.replace('</svg>',paint+'</svg>');
}

export function plume(finch:boolean){
  const ink='#241e3b',cream='#fff2ce';
  return finch?[
    [ink,3,4,-9,8,-21,3,-18,0,-28,-11,-12,-10,-3,-7],
    ['#28b7b2',0,2,-9,5,-16,2,-13,0,-23,-9,-11,-8,-3,-5],
    [cream,-23,-9,-10,-7,-7,-4,-15,-5]
  ] as const:[
    [ink,3,3,-9,7,-20,4,-27,-3,-30,-17,-21,-12,-9,-12,-3,-8],
    ['#ee562b',0,2,-9,5,-19,2,-25,-4,-27,-14,-20,-10,-10,-10,-4,-6],
    [cream,-27,-14,-20,-10,-16,-10,-19,-6,-16,-5,-19,1,-25,-4]
  ] as const;
}

export function drawPilot(ctx:CanvasRenderingContext2D,pilot:HTMLImageElement,x:number,y:number,
  finch:boolean,speed:number,stride:number,face:number,air:number){
  ctx.save();ctx.translate(x,y);
  ctx.scale(face,1);
  ctx.rotate(speed*.065+air*.14);
  ctx.save();ctx.translate(-6,finch?6:11);
  ctx.rotate(finch?air*.58+stride*.33:air*.65+stride*.15);
  for(const [color,x0,y0,...vertices] of plume(finch)){
    ctx.beginPath();ctx.moveTo(x0,y0);ctx.fillStyle=color;
    for(let i=0;i<vertices.length;i+=2)ctx.lineTo(vertices[i],vertices[i+1]);
    ctx.fill();
  }
  ctx.restore();
  if(pilot.naturalWidth)ctx.drawImage(pilot,-18,-22-Math.abs(stride)*3);
  ctx.restore();
}
