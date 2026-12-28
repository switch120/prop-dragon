// The same locally bundled portrait must render in Desktop and the single-file Web build.
const assert=require('node:assert/strict');
module.exports=async function checkCopper(locator){
  await locator.waitFor();
  assert(await locator.evaluate(async el=>{
    const css=getComputedStyle(el,el.classList.contains('copper-by')?'::before':null);
    const url=css.backgroundImage.match(/^url\("(data:image\/webp;base64,[^"]+)"\)$/);
    if(!url||css.width!==css.height||parseFloat(css.width)<24)return false;
    const image=new Image();
    image.src=url[1];
    await image.decode();
    return image.naturalWidth>0;
  }),'Expected a visible, embedded Copper portrait');
};
