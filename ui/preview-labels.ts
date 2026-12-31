// Draw in-world text at canvas resolution after pixelating the artwork.
// Flush before the HUD and end screen so they can cover world labels.
export function previewLabels(c:CanvasRenderingContext2D,low:CanvasRenderingContext2D|null,defaultColor:string){
  const pending:[string,number,number,number,string][]=[];
  function draw(text:string,x:number,y:number,size:number,color:string){
    c.textAlign='center';c.font='bold '+size+'px system-ui, sans-serif';
    c.fillStyle=color;c.fillText(text,x,y);
  }
  function label(text:string,x:number,y:number,size=21,color=defaultColor){
    if(low)pending.push([text,x,y,size,color]);
    else draw(text,x,y,size,color);
  }
  function finishWorld(){
    if(!low)return;
    low.drawImage(c.canvas,0,0,low.canvas.width,low.canvas.height);
    c.save();c.imageSmoothingEnabled=false;c.drawImage(low.canvas,0,0,c.canvas.width,c.canvas.height);c.restore();
    low=null;
    for(const args of pending)draw(...args);
  }
  return {label,finishWorld};
}
