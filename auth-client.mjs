import { createAuthClient } from '@neondatabase/auth';
const $ = id => document.getElementById(id);
let auth, signup=false, user=null, busy=false, pendingEmail='', resendUntil=0, resendTimer=null;
const status = message => { $('status').textContent=message; };
const callbackURL = new URL('/account',location.origin).href;
const otpSection=document.createElement('section');
otpSection.hidden=true;
otpSection.innerHTML='<h2>メールを確認してください</h2><p class="hint">メールに届いた6桁の認証番号を入力してください。</p><form id="otp-form"><label for="otp-email">メールアドレス</label><input id="otp-email" type="email" required autocomplete="email"><label for="otp-code">認証番号</label><input id="otp-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">認証する</button></form><button id="otp-resend" type="button" class="secondary">認証番号を再送</button><button id="otp-back" type="button" class="link">メールアドレスを変更・ログイン画面へ</button>';
$('guest').after(otpSection);
function showOtp(email){
  pendingEmail=email||'';
  $('otp-email').value=pendingEmail; $('otp-email').readOnly=!!pendingEmail;
  $('otp-code').value='';
  $('password').value='';
  $('guest').hidden=true; $('member').hidden=true; otpSection.hidden=false;
  status('');
  $('otp-code').focus();
}
function setMode(){
  $('form-title').textContent=signup?'うまぴをはじめよう':'ログイン';
  $('form-description').textContent=signup?'必要な情報は3つだけ。':'おかえりなさい。推し馬の毎日を楽しもう。';
  $('password-hint').hidden=!signup;
  $('password').type='password'; $('password-toggle').textContent='表示'; $('password-toggle').setAttribute('aria-pressed','false');
  $('name-row').hidden=!signup; $('name').required=signup;
  $('password').autocomplete=signup?'new-password':'current-password';
  $('submit').textContent=signup?'次へ：メール認証':'ログイン';
  $('switch').textContent=signup?'すでにアカウントをお持ちの方':'新しいアカウントを作成';
  $('password').value='';
}
async function refresh(){
  const result=await auth.getSession();
  if(result.error) throw new Error('session');
  user=result.data?.user??null;
  otpSection.hidden=true; $('guest').hidden=!!user; $('member').hidden=!user;
  $('member-name').textContent=user?.name??'';
  $('member-avatar').textContent=Array.from(user?.name||'馬')[0];
  $('member-email').textContent=user?.email??'';
  $('verified').textContent=user?.emailVerified?'メール認証済み':'メール認証が必要です';
  $('member-resend').hidden=!!user?.emailVerified;
  $('password').value='';
  return user;
}
async function run(fn){
  if(busy)return;busy=true;
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await fn();}catch{status('通信できませんでした。接続を確認してもう一度お試しください。');}
  finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
$('password-toggle').addEventListener('click',()=>{const show=$('password').type==='password';$('password').type=show?'text':'password';$('password-toggle').textContent=show?'隠す':'表示';$('password-toggle').setAttribute('aria-pressed',String(show));});
$('otp-code').addEventListener('input',()=>{$('otp-code').value=$('otp-code').value.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296)).replace(/[^0-9]/g,'').slice(0,6);});
$('switch').addEventListener('click',()=>{signup=!signup;setMode();status('');});
$('credentials').addEventListener('submit',event=>{
  event.preventDefault();
  run(async()=>{
    const email=$('email').value.trim(),password=$('password').value;
    const result=signup?await auth.signUp.email({email,password,name:$('name').value.trim(),callbackURL}):await auth.signIn.email({email,password,callbackURL});
    $('password').value='';
    if(result.error && ['EMAIL_NOT_VERIFIED','USER_EMAIL_NOT_VERIFIED'].includes(result.error.code)){showOtp(email);return;}
    if(result.error){status(signup?'登録できませんでした。すでに登録済みの場合はログインするか、認証番号を入力してください。':'ログインできませんでした。メールアドレスとパスワードを確認してください。');return;}
    if(signup && !result.data?.user?.emailVerified){showOtp(email);return;}
    const current=await refresh();
    if(current && !current.emailVerified){showOtp(email);return;}
    status(current?(current.emailVerified?'ログインしました。':'メール認証を完了してください。'):'メール認証が必要な場合は、受信メールを確認してからログインしてください。');
  });
});
async function resend(email){
  if(!email){showOtp('');status('メールアドレスを入力して認証番号を再送してください。');return;}
  if(Date.now()<resendUntil){status('再送は少し時間をおいてからお試しください。');return;}
  showOtp(email);
  const result=await auth.emailOtp.sendVerificationOtp({email,type:'email-verification'});
  if(!result.error){resendUntil=Date.now()+60000;clearTimeout(resendTimer);resendTimer=setTimeout(()=>{resendUntil=0;},60000);}
  status(result.error?'認証番号を再送できませんでした。時間をおいて再試行してください。':'認証メールをご確認ください。迷惑メールフォルダも確認してください。');
}
$('resend').addEventListener('click',()=>run(()=>resend($('email').value.trim())));
const openOtp=document.createElement('button');
openOtp.type='button';openOtp.className='link';openOtp.textContent='届いた認証番号を入力';
$('resend').before(openOtp);
openOtp.addEventListener('click',()=>showOtp($('email').value.trim()));
$('member-resend').addEventListener('click',()=>run(()=>resend(user?.email)));
$('otp-form').addEventListener('submit',event=>{
  event.preventDefault();
  run(async()=>{
    const email=$('otp-email').value.trim(),otp=$('otp-code').value.trim();
    const result=await auth.emailOtp.verifyEmail({email,otp});
    $('otp-code').value='';
    if(result.error){status('認証できませんでした。番号や有効期限を確認してください。');return;}
    signup=false;setMode();$('email').value=email;
    const current=await refresh();
    status(current?.emailVerified?'メール認証が完了しました。':'メール認証が完了しました。ログインしてください。');
  });
});
$('otp-resend').addEventListener('click',()=>run(()=>resend($('otp-email').value.trim())));
$('otp-back').addEventListener('click',()=>run(async()=>{signup=false;setMode();$('email').value=$('otp-email').value;await refresh();if(user&&!user.emailVerified){const result=await auth.signOut();if(result.error)throw new Error('logout');await refresh();}status('ログインしてください。');}));
$('logout').addEventListener('click',()=>run(async()=>{
  const result=await auth.signOut();if(result.error)throw new Error('logout');
  await refresh();status('ログアウトしました。');
}));
(async()=>{
  try{
    const response=await fetch('/api/auth-config',{cache:'no-store'});
    if(!response.ok)throw new Error('config');
    const {authUrl}=await response.json();
    auth=createAuthClient(authUrl);
    await refresh();if(user&&!user.emailVerified){showOtp(user.email);}else{status('');}
  }catch{status('認証サービスに接続できません。設定を確認してください。');}
})();
