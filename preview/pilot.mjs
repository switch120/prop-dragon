// Build only from a verified, public endpoint configuration. No AWS or OAuth
// credentials, desktop identity file or personal data enter the web artifact.
import {createHash} from 'node:crypto';
export function hosted(value,logo){
  const {api,client,domain,origin}=value;
  if(!/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/.test(api)||
    !/^https:\/\/[a-z0-9-]+\.auth\.us-east-1\.amazoncognito\.com$/.test(domain)||
    origin!=='https://propdragon.aethercode.com'||!/^[a-z0-9]+$/.test(client))throw Error('Invalid web configuration');
  if(value.starter!==undefined&&!/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/.test(value.starter))throw Error('Invalid starter API');
  const events=value.eventHost;
  if(events!==undefined&&!/^[a-z0-9]+\.appsync-api\.us-east-1\.amazonaws\.com$/.test(events))throw Error('Invalid event API');
  const live=events?' wss://'+events.replace('.appsync-api.','.appsync-realtime-api.'):'';
  const styles=`body{min-width:0;margin:0;background:#111417;color:#f5f1e9;font:15px/1.6 system-ui,sans-serif}
.pilot-login{display:grid;min-height:100dvh;place-items:center;background:radial-gradient(ellipse at 51% 0%,#36302b 0%,transparent 60%),#111417}
.pilot-login article{max-width:475px;padding:34px;text-align:center}
.pilot-login h1{margin:18px 0 12px;font-size:38px;font-weight:670;letter-spacing:-1.5px}
.pilot-login p{margin:0 auto 26px;color:#c0c4c8}
.pilot-login button{width:100%;color:#221b16;border:none;background:#ffaf78;padding:13px 26px;font:650 15px system-ui;border-radius:10px;cursor:pointer}
.pilot-login button:hover{background:#ffc393}
.pilot-login small{display:block;margin:22px 0;color:#a5afa9;text-transform:uppercase;font-size:11px;letter-spacing:2px}
`;
  const login=`<div class="pilot-login"><article><img alt="" width="86" src="${logo}"><h1>Prop Dragon</h1><p id="login-status" role="status">Use your invited Google account to open Web Studio. Existing members can sign in as usual.</p><button id="google" disabled>Continue with Google</button><small>Invite-only beta · Free · No card required</small><p style="font-size:13px">We use your verified Google email and account ID to save membership, credits and email choices. Updates are optional. Cloud projects, versions and files you choose to upload are stored privately. Studio recordings stay local unless you copy them to Cloud or explicitly attach them to a synced creation. <a href="/#privacy" style="color:#ffaf78">Privacy &amp; data</a></p><a href="/" style="color:#ffaf78">← Explore Prop Dragon</a></article></div>`;
  const script=`const params=new URLSearchParams(location.search);history.replaceState({},'',location.pathname);
const statusText=document.querySelector('p');
async function finish(){
 if(!params.has('state')||(!params.has('code')&&!params.has('error')))throw Error();
 const result=await fetch('${api}/callback',{method:'POST',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({state:params.get('state'),code:params.get('code'),error:params.get('error')})});
 if(!result.ok)throw Error();
 statusText.textContent=params.has('error')?'Connection cancelled. You can close this tab.':'Return to Prop Dragon to finish connecting. You can close this tab.';
}
finish().catch(()=>statusText.textContent='This connection has expired. Reconnect in Prop Dragon.');`;
  const hash=createHash('sha256').update(script).digest('base64');
  const callback=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; connect-src ${api}; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Google Drive · Prop Dragon</title><style>${styles}</style><div class="pilot-login"><article><img width="64" alt="" src="${logo}"><h1>Google Drive</h1><p>Finishing your connection…</p></article></div><script>${script}</script></html>`;
  return {config:{api,client,domain,origin,starter:value.starter,eventHost:events},callback,login,styles,connect:' '+api+' '+(value.starter||'')+' '+domain+' https://www.googleapis.com'+live};
}
