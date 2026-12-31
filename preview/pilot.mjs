// Build only from a verified, public endpoint configuration. No AWS or OAuth
// credentials, desktop identity file or personal data enter the web artifact.
import {createHash} from 'node:crypto';
export function hosted(value,logo){
  const {api,client,domain,origin}=value;
  if(!/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/.test(api)||
    typeof domain!=='string'||(domain!=='https://login.propdragon.app'&&
      !/^https:\/\/[a-z0-9-]+\.auth\.us-east-1\.amazoncognito\.com$/.test(domain))||
    origin!=='https://propdragon.app'||!/^[a-z0-9]+$/.test(client))throw Error('Invalid web configuration');
  if(value.starter!==undefined&&!/^https:\/\/[a-z0-9]+\.execute-api\.us-east-1\.amazonaws\.com$/.test(value.starter))throw Error('Invalid starter API');
  const events=value.eventHost;
  if(events!==undefined&&!/^[a-z0-9]+\.appsync-api\.us-east-1\.amazonaws\.com$/.test(events))throw Error('Invalid event API');
  const live=events?' wss://'+events.replace('.appsync-api.','.appsync-realtime-api.'):'';
  const emailLogin=value.emailLogin===true&&!!value.starter;
  const appleLogin=emailLogin&&value.appleLogin===true;
  const methods=emailLogin?`
    ${appleLogin?'<button id="apple" disabled>Continue with Apple</button>':''}
    <form id="email-form">
      <label id="test-address" hidden>Internal test address<input type="email" autocomplete="email" maxlength="80" placeholder="support+tour@aethercode.com"></label>
      <button id="email-login" type="submit" aria-describedby="email-help" disabled>Continue with email</button>
    </form>
    <p class="help" id="email-help">Use your full invited email as <strong>Username</strong>. Enter the newest sign-in code <strong>within 3 minutes</strong>. If it expires, start again.<br>Prefer a password? Choose <strong>Try another way → Password</strong>.</p>
    <button id="reset-login" aria-describedby="reset-help" disabled>Set or reset password</button>
    <p class="help" id="reset-help">For an email you’ve already verified with a code.</p>
    <details id="vault-help"><summary>Using a password manager?</summary>
      <p>Prop Dragon uses Amazon Cognito for sign-in. Your password manager may show <bdi>${new URL(domain).hostname}</bdi>. Use your full invited email as the username. In the same tab, choose <strong>Try another way → Password → Continue</strong>, then fill or save your password.</p>
      <p>If there’s no save prompt, use your extension to update that login. Email codes are single-use.</p>
    </details>
    <a class="support" href="mailto:support@aethercode.com">Get sign-in help</a>
    <a id="back-to-login" href="/studio" hidden>Back to sign-in</a>
    <button id="link-login" disabled>Link another sign-in method</button><button id="cancel-link" hidden>Cancel linking</button>`:'';
  const styles=`body{min-width:0;margin:0;background:#111417;color:#f5f1e9;font:15px/1.6 system-ui,sans-serif}
.pilot-login{display:grid;grid-template-columns:minmax(0,1fr);min-height:100dvh;place-items:center;background:radial-gradient(ellipse at 51% 0%,#36302b 0%,transparent 60%),#111417}
.pilot-login article{box-sizing:border-box;width:100%;min-width:0;max-width:475px;padding:34px clamp(16px,5vw,34px);overflow-wrap:anywhere;text-align:center}
@media(max-width:390px){.pilot-login h1{white-space:normal}.pilot-login button{white-space:normal}}
.pilot-login h1{margin:18px 0 12px;font-size:38px;font-weight:670;letter-spacing:-1.5px}
.pilot-login p{margin:0 auto 26px;color:#c0c4c8}
.pilot-login #login-status[data-pending=true]::after{content:"";display:block;margin:18px auto;width:20px;height:20px;border-radius:50%;border:3px solid #51433b;border-top-color:#ffaf78;animation:pilot-wait .85s linear infinite}
@keyframes pilot-wait{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.pilot-login #login-status[data-pending=true]::after{animation:none}}
.pilot-login button{width:100%;color:#221b16;border:none;background:#ffaf78;padding:13px 26px;font:650 15px system-ui;border-radius:10px;cursor:pointer}
.pilot-login button:hover{background:#ffc393}
.pilot-login button+button{margin-top:10px}
.pilot-login button:disabled{cursor:wait;opacity:.6}
.pilot-login #apple,.pilot-login #google:has(~ #email-form){background:#f5f1e9}
.pilot-login #login-status.rejected{padding:12px 16px;margin:0 auto 12px;border:1px solid #ee9562;background:#36231e;border-radius:10px;color:#ffe1c7;text-align:left}
.pilot-login #retry-email{margin-bottom:12px}
.pilot-login .entry-links{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:center;font-size:14px;margin-bottom:16px}
.pilot-login .entry-links a{color:#ffbf8c}
.pilot-login #email-form{margin-top:10px}
.pilot-login .support{color:#ffaf78;font-size:14px;display:block;margin-bottom:6px}
.pilot-login .help strong{color:#f5f1e9}
.pilot-login #back-to-login{color:#ffaf78}
.pilot-login #link-login:not(.next),.pilot-login #cancel-link,.pilot-login #reset-login{background:transparent;color:#ffb98a;text-decoration:underline;text-underline-offset:4px;padding:5px}
.pilot-login #test-address input{display:block;box-sizing:border-box;width:100%;padding:12px;margin:8px 0 16px;border-radius:9px;background:#25292d;border:1px solid #828785;color:white}
.pilot-login .help{font-size:14px;margin:16px 0 10px}
.pilot-login #reset-help{margin:0 0 14px}
.pilot-login #vault-help{font-size:14px;margin:0 auto 14px;overflow-wrap:anywhere;color:#f5f1e9}
.pilot-login #vault-help summary{cursor:pointer;color:#ffb98a}
.pilot-login #vault-help p{margin:10px 0;text-align:left}
.pilot-login small{display:block;margin:22px 0;color:#a5afa9;text-transform:uppercase;font-size:11px;letter-spacing:2px}
`;
  const login=`<div class="pilot-login"><article><img alt="" width="86" src="${logo}"><h1>Prop Dragon</h1><p id="login-status" tabindex="-1" role="status" data-pending="true">Opening Prop Dragon…</p><div id="login-actions" hidden inert>${emailLogin?'<button id="retry-email" hidden disabled>Try another email</button>':''}<div class="entry-links"><a href="/#request-access">Request access</a><a href="mailto:support@aethercode.com">support@aethercode.com</a></div><button id="google" disabled>Continue with Google</button>${methods}<small>Invite-only beta · Free · No card required</small><p style="font-size:13px">We use your verified email and account ID to save membership, credits and email choices. Updates are optional. Cloud projects, versions and files you choose to upload are stored privately. Studio recordings stay local unless you copy them to Cloud or explicitly attach them to a synced creation. <a href="/#privacy" style="color:#ffaf78">Privacy &amp; data</a></p><a href="/" style="color:#ffaf78">← Explore Prop Dragon</a></div></article></div>`;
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
  return {config:{api,client,domain,origin,starter:value.starter,eventHost:events,...emailLogin?{emailLogin:true}:{},...appleLogin?{appleLogin:true}:{}},callback,login,styles,connect:' '+api+' '+(value.starter||'')+' '+domain+' https://www.googleapis.com'+live};
}
