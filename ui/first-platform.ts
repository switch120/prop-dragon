// The stock subjects stay detachable. These effects belong to the level and
// use the same local coordinates in the canvas and Godot's opening controller.
export function firstHorizon(sky:string,clock:boolean,pads:number[][]){
  let paint='<defs><radialGradient id="sunburst"><stop stop-color="#fffedf" stop-opacity=".82"/><stop offset="1" stop-color="#fffedf" stop-opacity="0"/></radialGradient></defs>';
  if(!clock){
    // Cool air across the foothills separates the fox and gold pickups from
    // their surroundings. Keep the sky open above the entire jump arc.
    paint+=`<defs>
      <linearGradient id="blue-hour" x2="0" y2="1">
        <stop stop-color="#112c6d" stop-opacity=".66"/>
        <stop offset=".25" stop-color="#fd9194" stop-opacity=".18"/>
        <stop offset=".48" stop-color="#8e7eac" stop-opacity=".18"/>
        <stop offset=".76" stop-color="#213b78" stop-opacity=".45"/>
        <stop offset="1" stop-color="#85ddef" stop-opacity=".12"/>
      </linearGradient>
    </defs>
    <rect width="1920" height="486" fill="url(#blue-hour)"/>
    <ellipse cx="695" cy="120" rx="174" ry="155" fill="url(#sunburst)" opacity=".55"/>`;
    // Only the upper lip of the ledge can be landed on. Short, pale
    // facets underneath don't suggest a spike hazard or a second landing.
    for(const [x,y] of pads){
      paint+=`<g transform="translate(${x} ${y})">
        <path fill="#314e7d" d="M-46 12L-33 24 -7 26 4 33 28 23 39 23 46 13Z"/>
        <path fill="#6598cc" d="M-37 16L-28 22 -11 22 4 30 19 20 30 21 41 15Z"/>
        <path fill="#b2edff" d="M-26 15L-17 21 -11 15 4 28 4 14 26 20 30 14Z"/>
      </g>`;
    }
  }else{
    paint+='<ellipse cx="49" cy="444" rx="94" ry="42" fill="url(#sunburst)"/>';
    for(const [x,y] of pads){
      paint+='<g transform="translate('+x+' '+y+')">'+
        '<circle cy="-52" r="48" fill="url(#sunburst)"/>'+
        '<path d="M-19 -84l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z M24 -48l1 4 5 2-5 1-1 5-2-5-4-1 4-2Z" fill="#fffef2"/>'+
        '<path d="M-40 11Q-33 32 -17 30L0 43 17 30Q33 32 40 11Z" fill="#583949"/>'+
        '<path d="M-35 13Q-28 30 -15 26L0 39 15 26Q28 30 35 13Z" fill="#be6a32"/>'+
        '<path d="M-24 18H24L0 34Z" fill="#3b6960"/><circle cy="24" r="6" fill="#ffe094"/><circle cy="24" r="3" fill="#713539"/>'+
        '</g>';
    }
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
  }
  return sky.replace('</svg>',paint+'</svg>');
}

// Keep the first pickup highlight with the live object, never baked into the sky.
export function starGlint(ctx:CanvasRenderingContext2D,x:number,y:number){
  ctx.save();
  const light=ctx.createRadialGradient(x,y,4,x,y,40);
  light.addColorStop(0,'#ffdf74aa');light.addColorStop(1,'#ffebaa00');
  ctx.fillStyle=light;ctx.fillRect(x-40,y-40,80,80);
  ctx.restore();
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
