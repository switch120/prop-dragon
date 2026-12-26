'use strict';
const http=require('node:http');
const {randomBytes,createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

const port=42173, callback='http://localhost:'+port+'/callback';
const random=()=>randomBytes(32).toString('base64url');
class BrowserLoginError extends Error {}

// The browser receives a standalone document. Neither the callback parameters
// nor the member profile are ever interpolated into the HTML.
const logo='data:image/svg+xml;base64,'+readFileSync(join(__dirname,'dragon.svg')).toString('base64');
const script="history.replaceState(null,'','/callback')";
const styles=readFileSync(join(__dirname,'style.css'),'utf8').replace(/\r\n?/g,'\n')+`
main { width: min(428px, 92%) }
section { padding-bottom: 28px }
.emblem { position: relative }
.status {
  display: grid;
  place-items: center;
  position: absolute;
  bottom: -4px;
  right: -5px;
  background: #ffaf78;
  color: #191c20;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 4px solid #242021;
}
.success .status { background: #8ae0bd }
.brand {
  margin-top: 32px;
  color: #ffaf78;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: .17em;
  text-transform: uppercase;
}
h1 { margin: 6px 0 12px; font-size: clamp(25px, 6vw, 32px); text-wrap: balance }
p { text-wrap: balance }
.close {
  margin-top: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-top: 1px solid #ffffff18;
  padding-top: 22px;
  color: #b2b6be;
  font-size: 14px;
}
footer a { color: #ffaf78; text-underline-offset: 3px }
footer a:hover { color: #ffd0ae }
footer a:focus-visible { outline: 2px solid #ffaf78; outline-offset: 4px }
@media (prefers-reduced-motion: no-preference) {
  .status { animation: appear .3s ease-out both }
  @keyframes appear { from { opacity: 0; transform: scale(.65) } }
}`;
const hash=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";
const policy="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; "+
  "img-src data:; script-src "+hash(script)+"; style-src "+hash(styles);
const messages={
  success:['You’re signed in','Return to the Prop Dragon desktop app to continue.'],
  failure:['Sign-in didn’t finish','Check the message in Prop Dragon, then try signing in again.'],
  cancelled:['Sign-in cancelled','Return to Prop Dragon and choose Sign in to Prop Dragon when you’re ready.'],
  timeout:['Sign-in timed out','Return to Prop Dragon to start a new sign-in.'],
  invalid:['Invalid sign-in link','Go back to Prop Dragon and start a new sign-in. Use the latest tab it opens.']
};
function respond(res,outcome){
  if(res.destroyed||res.writableEnded)return;
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',policy);
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Type','text/html; charset=utf-8');
  res.setHeader('Connection','close');
  if(outcome==='invalid')res.writeHead(400);
  const [heading,detail]=messages[outcome];
  const mark=outcome==='success'?'M5 12l5 5 9-10':'M12 6v7m0 5v.1';
  res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<script>${script}</script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading} · Prop Dragon</title>
<link rel="icon" href="${logo}">
<style>${styles}</style>
</head>
<body>
<main>
  <section class="${outcome}" aria-labelledby="title">
    <div class="emblem">
      <img src="${logo}" width="76" height="76" alt="">
      <span class="status"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="${mark}"/></svg></span>
    </div>
    <p class="brand">Prop Dragon</p>
    <h1 id="title">${heading}</h1>
    <p>${detail}</p>
    <p class="close">
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20m-12 3.5 4 4m0-4-4 4"/></svg>
      You can close this tab.
    </p>
  </section>
  <footer>Need help? <a href="mailto:support@aethercode.com" rel="noreferrer noopener">support@aethercode.com</a></footer>
</main>
</body>
</html>`);
}

function authorize(domain,clientId,openExternal,signal){
  if(signal.aborted)return Promise.reject(new BrowserLoginError('Sign-in cancelled.'));
  const state=random(),nonce=random(),verifier=random();
  const url=new URL('/oauth2/authorize',domain);
  url.search=new URLSearchParams({response_type:'code',client_id:clientId,redirect_uri:callback,
    prompt:'login',scope:'openid email profile',state,nonce,
    code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')});
  return new Promise((resolve,reject)=>{
    let stopped=false,response;
    const server=http.createServer({headersTimeout:5000,requestTimeout:10000},(req,res)=>{
      if(stopped||req.method!=='GET'||req.headers.host!=='localhost:'+port||
          req.headersDistinct.host?.length!==1||!req.url.startsWith('/callback?'))return respond(res,'invalid');
      const q=new URLSearchParams(req.url.slice('/callback?'.length));
      if(q.getAll('state').length!==1||q.get('state')!==state)return respond(res,'invalid');
      if(q.has('error')){
        respond(res,q.get('error')==='access_denied'?'cancelled':'failure');
        return fail('Sign-in was not completed. Try again.');
      }
      const code=q.get('code');
      if(q.getAll('code').length!==1||!code||code.length>4096)return respond(res,'invalid');
      // Release the port now. Only this response waits for membership checks
      // and any local studio linking prompt, with a separate bounded lifetime.
      stop();
      response=res;
      timer=setTimeout(()=>complete('timeout'),120000);
      resolve({code,nonce,verifier,finishBrowser:success=>complete(success===true?'success':'failure')});
    });
    function stop(){
      stopped=true;
      clearTimeout(timer);
      server.close();
    }
    function complete(outcome){
      if(!response)return false;
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      const res=response;
      response=undefined;
      respond(res,outcome);
      return true;
    }
    function fail(message){
      if(stopped)return;
      stop();
      signal.removeEventListener('abort',abort);
      reject(new BrowserLoginError(message));
    }
    function abort(){
      if(response)return complete('cancelled');
      fail('Sign-in cancelled.');
      server.closeAllConnections();
    }
    // Starts before the browser opens. Leave time for choosing a method and
    // reading mail. Cognito independently enforces its challenge lifetime.
    let timer=setTimeout(()=>fail('Sign-in timed out. Start again and use the newest code.'),300000);
    signal.addEventListener('abort',abort,{once:true});
    server.once('error',()=>fail('Could not open the local sign-in port. Close other sign-in windows and retry.'));
    server.listen(port,'127.0.0.1',async()=>{
      if(stopped){server.close();return;}
      try{await openExternal(url.href);}
      catch{fail('Could not open your browser. Check your default browser and retry.');}
    });
  });
}

module.exports={authorize,callback,BrowserLoginError};
