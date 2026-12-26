'use strict';

// Only fixed editorial text and provider placeholders belong here. No remote
// assets, contact attributes, tracking or sign-in links in account messages.
function frame(label, preview, title, content, foot) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Prop Dragon · ${label}</title></head>
<body style="margin:0;background:#0e1115">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${preview}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#0e1115">
<tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;text-align:left">
<tr><td style="padding:0 6px 20px;font:bold 23px/1.3 Arial,sans-serif;color:#faf8f4">
<span aria-hidden="true" style="color:#ffab70">✦&nbsp;</span> Prop <span style="color:#ffab70">Dragon</span></td></tr>
<tr><td bgcolor="#191e25" style="border-top:3px solid #ffab70;border-radius:8px;padding:26px 22px;color:#e1e5eb;font:16px/1.55 Arial,sans-serif">
<div style="font:bold 12px/1.5 monospace;letter-spacing:1.7px;text-transform:uppercase;color:#ffb987">${label}</div>
<h1 style="margin:10px 0 16px;font:bold 28px/1.15 Arial,sans-serif;color:#faf8f4">${title}</h1>
${content}
</td></tr><tr><td style="padding:18px 8px;color:#bec6d2;font:14px/1.5 Arial,sans-serif">
${foot}<p style="margin:18px 0 0;color:#ffb987">Prop Dragon · Aethercode Labs</p>
</td></tr></table></td></tr></table></body></html>`;
}

function confirmation(token, source, returning) {
  if (!/^[\w-]{43}$/.test(token)) throw Error('Invalid confirmation');
  const url = 'https://propdragon.app/#confirm-newsletter='+token;
  const proof = source === 'delivery-check';
  const member = ['web-product-updates-v1','desktop-updates-v1'].includes(source);
  const subject = proof ? 'Prop Dragon Weekly delivery check' : returning ?
    'Confirm your return to Prop Dragon Weekly' : 'Confirm your Prop Dragon Weekly signup';
  const title = proof ? 'Test flight' : returning ? 'Back to the workshop?' : 'A little spark for your next build';
  const preview = proof ? 'This check won’t subscribe you.' : returning ?
    'One fresh confirmation to get Weekly again.' : 'One Godot tip, once a week. Confirm your email to join.';
  const intro = proof ? 'This is a delivery check. Confirming won’t subscribe this inbox.' :
    (member ? 'You asked for product updates in Prop Dragon. Weekly is optional. ' : '')+
    (returning ? 'Copper saved you a seat. ' : 'Even a treasure chest deserves a good creak. ')+
    'Get one Godot tip to try in your own scene each week, plus new tools and release notes from Prop Dragon.';
  const action = proof ? 'Check delivery' : returning ? 'Rejoin Prop Dragon Weekly' : 'Join Prop Dragon Weekly';
  const next = 'Open the link and choose “Confirm subscription” within 24 hours.';
  const foot = (proof ? '' : (returning ? 'You’ll stay unsubscribed unless you confirm. ' : '')+
    'Weekly is separate from beta access. Unsubscribe in any issue. ')+
    'If you didn’t ask for this, you can ignore this email.';
  const text = ['Prop Dragon Weekly',title,intro,action,url,next,foot,'Prop Dragon · Aethercode Labs'].join('\n\n');
  const html = frame('Prop Dragon Weekly', preview, title, `<p style="margin:0 0 22px">${intro}</p>
<a style="display:inline-block;box-sizing:border-box;border:12px solid #ffab70;border-radius:6px;background:#ffab70;color:#11151a;font:bold 16px/1.35 Arial,sans-serif;text-decoration:none" href="${url}">${action}</a>
<p style="margin:16px 0 0;color:#c8cfd9;font-size:15px">${next}</p>`, foot);
  return {subject,text,html};
}

function account(kind, code = '{####}') {
  const [subject,title,instructions] = {
    Authentication:['Your Prop Dragon sign-in code','Your sign-in code','Enter this code in the Prop Dragon sign-in window to get back to your build.'],
    ForgotPassword:['Your Prop Dragon password reset code','Set a new password','Enter this code where you requested a new Prop Dragon password.'],
    Verify:['Your Prop Dragon verification code','Verify your email','Enter this code in the Prop Dragon window where you requested it.']
  }[kind];
  const safety = 'Keep this code private. Our team will never ask for it.';
  const html = frame('Account security', safety, title, `<div style="margin:18px 0;padding:16px 8px;background:#0e1115;border-radius:6px;text-align:center;color:#ffb987;font:bold 30px/1.3 monospace;letter-spacing:3px">${code}</div>
<p style="margin:0 0 12px">${instructions}</p>
<p style="margin:0">${safety}</p>`, 'If you didn’t request a code, ignore this email.');
  return {subject,html};
}

// Cognito substitutes its own placeholder after this function returns.
async function handler(event) {
  const kind = event.triggerSource?.split('CustomMessage_')[1];
  if (!['Authentication','ForgotPassword','SignUp','ResendCode','UpdateUserAttribute','VerifyUserAttribute'].includes(kind)) return event;
  const code = event.request?.codeParameter;
  if (code !== '{####}') return event;
  const message = account(['Authentication','ForgotPassword'].includes(kind) ? kind : 'Verify', code);
  event.response.emailSubject = message.subject;
  event.response.emailMessage = message.html;
  return event;
}
module.exports = {account, confirmation, handler};
if (require.main === module) console.log(JSON.stringify(account('Verify')));
