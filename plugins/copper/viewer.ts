import {renderAsset} from '../../ui/viewport';

const el=(id:string)=>document.getElementById(id)!;
const data=JSON.parse(el('pair').textContent!);
el('pair').remove();
const active=new AbortController();
const views=['a','b'];
const number=(n:number)=>n.toLocaleString();
const caption=(i:number)=>['A · Original','B · Candidate'][i]+'   ·   '+number(data.triangles[i])+' triangles   ·   '+(data.bytes[i]/1048576).toFixed(2)+' MiB';
el('asset').textContent=data.project+'  /  '+data.path;
el('note').textContent=data.review||'No saved review. Inspect small features and compare the same angle at player distance.';
el('copies').textContent=number(data.triangles[0]-data.triangles[1])+' fewer triangles';
views.forEach((key,i)=>el(key+'-title').textContent=caption(i));

async function load(key:string,i:number){
  const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.buffers[i]),x=>x.charCodeAt(0))]));
  data.buffers[i]=null;
  try{return await renderAsset(el(key),url,active.signal);}
  finally{URL.revokeObjectURL(url);}
}
async function start(){
  const [a,b]=await Promise.all(views.map(load));
  a.linkView(b);b.linkView(a);
  const controls=el('controls');
  const press=(button:HTMLElement,state:boolean)=>button.setAttribute('aria-pressed',String(state));
  const focusButtons:HTMLElement[]=[];
  function focus(label:string,fn:()=>void){
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>{fn();focusButtons.forEach(t=>press(t,t===button));};
    focusButtons.push(button);el('parts').append(button);
    return button;
  }
  const whole=focus('Whole model',()=>{b.reset();a.reset();});
  const options=a.detailViews().map(v=>({name:v.name,button:focus(v.name,v.focus)}));
  const wire=el('wire'),overlay=el('overlay'),divider=el('divider') as HTMLInputElement;
  wire.onclick=()=>{
    const show=wire.getAttribute('aria-pressed')!=='true';
    press(wire,show);a.wire(show);b.wire(show);
  };
  overlay.onclick=()=>{
    const show=el('stage').classList.toggle('overlay');
    press(overlay,show);divider.hidden=!show;
  };
  divider.oninput=()=>el('stage').style.setProperty('--split',divider.value+'%');
  el('save').onclick=async()=>{
    const images=await Promise.all([a,b].map(async v=>{const im=new Image();im.src=v.capture(1400);await im.decode();return im;}));
    const c=document.createElement('canvas'),w=images[0].width,h=images[0].height;
    c.width=w*2;c.height=h+54;
    const ctx=c.getContext('2d')!;
    ctx.fillStyle='#20272f';ctx.fillRect(0,0,c.width,c.height);ctx.font='bold 20px system-ui';ctx.fillStyle='#ffb77f';
    images.forEach((im,i)=>{ctx.drawImage(im,i*w,54,w,h);ctx.fillText(caption(i),i*w+12,34,w-24);});
    const link=document.createElement('a');link.download='copper-comparison.png';link.href=c.toDataURL();link.click();
  };
  controls.hidden=false;
  const match=options.find(item=>item.name===data.focus);
  (match?.button??whole).click();
  el('status').textContent=a.textureError||b.textureError?'A texture failed to load. Check appearance in Studio.':
    data.focus&&!match?'This part could not be isolated. Showing the whole model.':
    'Linked views · Drag to orbit, scroll to zoom. Part buttons frame the original region in both views.';
}
start().catch(()=>{active.abort();el('status').textContent='3D preview unavailable. Check WebGL or open the pair in Studio. The saved measurements are shown above.';});
window.addEventListener('pagehide',()=>active.abort(),{once:true});
