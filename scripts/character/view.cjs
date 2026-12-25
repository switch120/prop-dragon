const fs=require('node:fs'),path=require('node:path'),{buildSync}=require('esbuild');
const [src,out]=process.argv.slice(2);
const js=buildSync({entryPoints:[__dirname+'/view.ts'],bundle:true,minify:true,write:false}).outputFiles[0].text;
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><title>Rowan · Motion study</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>
*{box-sizing:border-box}body{background:#171916;color:#fff8ec;margin:0;font:15px system-ui}main{max-width:1080px;padding:20px;margin:auto}
header,footer,nav{display:flex;gap:10px;align-items:center;flex-wrap:wrap}header,footer{justify-content:space-between}
h1{font-size:29px;letter-spacing:-1px;margin:0}small{font:600 11px ui-monospace,monospace;letter-spacing:2px;color:#ffb283}
button{background:#262a25;border:1px solid #494e47;color:inherit;font:inherit;border-radius:8px;padding:9px 15px;cursor:pointer}
button[aria-pressed=true]{background:#ffb283;color:#27170a;border-color:#ffb283}button:hover{border-color:#fff}
#stage{width:100%;height:min(68vh,720px);background:radial-gradient(ellipse at 50% 78%,#e8e1d2,#9ba4a9 85%);border-radius:14px;overflow:hidden;margin:16px 0}
canvas{display:block}input{accent-color:#ffb283;flex:1}#stats,p{color:#c9cbbd;font-size:14px}
@media(max-width:620px){#stage{height:87vw}button{padding:8px 10px}main{padding:12px}}
</style><main><header><div><small>COPPER / MOTION STUDY</small><h1>Rowan</h1></div>
<nav><button id="Idle">Idle</button><button id="Walk">Walk</button><button id="face">Face</button><button id="reset">Full body</button><button id="bones">Skeleton</button><button id="clay">Clay</button></nav></header>
<div id="stage"><canvas id="model" aria-label="Rowan animation"></canvas></div>
<footer><button id="play">Pause</button><input aria-label="Clip position" id="seek" type="range" min="0" max=".9999" step=".0001"><span id="stats">Opening GLB…</span></footer>
<p>Drag to orbit, scroll to zoom or scrub to inspect a pose. Walk plays in place.</p></main>
<script id="data" type="application/octet-stream">${fs.readFileSync(src).toString('base64')}</script><script>${js.replaceAll('</script','<\\/script')}</script><template>${fs.readFileSync('node_modules/three/LICENSE','utf8')}</template></html>`;
fs.writeFileSync(out,html);
