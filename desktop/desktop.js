'use strict';
const signInBridge = window.startup;
const message = document.querySelector('[role="status"]');
const login = document.querySelector('#login');
const cancel = document.querySelector('#cancel');
const device = document.querySelector('#device');
const intro = document.querySelector('#intro');
let attempt = 0;

function ready(text) {
  // A late response from a cancelled attempt must not reset the next sign-in.
  attempt++;
  intro.textContent = 'Enter the newest code within 3 minutes. For a password, choose Try another way → Password.';
  device.hidden = false;
  cancel.hidden = true;
  login.hidden = false;
  login.disabled = false;
  message.textContent = text;
  login.focus();
}

login.addEventListener('click', async () => {
  const current = ++attempt;
  intro.textContent = 'Finish in your browser within 5 minutes.';
  device.hidden = true;
  login.hidden = true;
  cancel.hidden = false;
  cancel.textContent = 'Cancel sign-in';
  cancel.disabled = false;
  cancel.focus();
  message.textContent = 'Use your invited email as Username. Choose Try another way → Password or enter the newest code within 3 minutes. If it expires, cancel here and start again.';
  try {
    const result = await signInBridge.start(device.querySelector('input').checked);
    if (current !== attempt) return;
    if (result?.error) return ready(result.error);
    cancel.disabled = true;
    message.textContent = 'Opening your local studio…';
  } catch {
    if (current === attempt) ready('Could not start sign-in. Please try again.');
  }
});

cancel.addEventListener('click', async () => {
  const current = attempt;
  cancel.disabled = true;
  message.textContent = 'Cancelling sign-in…';
  try {
    const result = await signInBridge.cancel();
    if (current !== attempt) return;
    if (!result?.error) return ready('Sign-in cancelled.');
    message.textContent = result.error;
  } catch {
    if (current !== attempt) return;
    message.textContent = 'Could not cancel sign-in. Please try again.';
  }
  cancel.disabled = false;
});

if(signInBridge?.local){
  intro.textContent='Starting your self-hosted studio…';
  device.hidden=true;
  cancel.hidden=true;
  document.querySelector('h1').textContent='Prop Dragon Local';
  signInBridge.resume().then(result=>{
    if(result?.error)message.textContent=result.error;
  }).catch(()=>{message.textContent='Could not start the local studio.';});
}else if (signInBridge) {
  signInBridge.message(ready);
  signInBridge.opening(()=>{
    intro.textContent = 'Your membership is active.';
    cancel.disabled = true;
    cancel.textContent = 'Opening Studio…';
    message.textContent = 'Preparing your local workspace.';
  });
  const first = attempt;
  signInBridge.resume().then(result=>{
    if(attempt===first&&!result?.value)ready(result?.error || 'Your browser will open. Use your full invited email as Username.');
  }).catch(()=>{if(attempt===first)ready('Could not check your saved sign-in. Please try again.');});
} else {
  cancel.hidden = true;
  intro.textContent = 'Sign in to open your local studio.';
  message.textContent = 'Open the Prop Dragon desktop app to sign in.';
}

document.querySelector('#copy-support').addEventListener('click',async()=>{
  const address=document.querySelector('#support');
  const status=document.querySelector('#copy-result');
  try{
    await navigator.clipboard.writeText(address.textContent);
    status.textContent='Support email copied.';
  }catch{
    window.getSelection()?.selectAllChildren(address);
    status.textContent='Address selected. Press Command+C to copy.';
  }
});
