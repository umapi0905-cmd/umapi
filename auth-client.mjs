import { createAuthClient } from '@neondatabase/auth';
const $ = id => document.getElementById(id);
let auth, signup=false, user=null, busy=false, pendingEmail='';
const status = message => { $('status').textContent=message; };
const callbackURL = new URL('/account',location.origin).href;
const otpSection=document.createElement('section');
otpSection.hidden=true;
otpSection.innerHTML='<h2>メール認証</h2><p>メールに届いた6桁の認証番号を入力してください。</p><form id="otp-form"><label for="otp-email">メールアドレス</label><input id="otp-email" type="email" required autocomplete="email"><label for="otp-code">認証番号</label><input id="otp-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">認証する</button></form><button id="otp-resend" type="button" class="secondary">認証番号を再送</button><button id="otp-back" type="button" class="secondary">ログイン画面へ戻る</button>';
$('guest').after(otpSection);
function showOtp(email){
  pendingEmail=email||'';
  $('otp-email').value=pendingEmail;
  $('otp-code').value='';
  $('password').value='';
  $('guest').hidden=true; $('member').hidden=true; otpSection.hidden=false;
  status('メールに届いた認証番号を入力してください。');
  $('otp-code').focus();
}
function setMode(){
  $('form-title').textContent=signup?'新規登録':'ログイン';
  $('name-row').hidden=!signup; $('name').required=signup;
  $('password').autocomplete=signup?'new-password':'current-password';
  $('submit').textContent=signup?'登録する':'ログイン';
  $('switch').textContent=signup?'ログインはこちら':'新規登録はこちら';
  $('password').value='';
}
async function refresh(){
  const result=await auth.getSession();
  if(result.error) throw new Error('session');
  user=result.data?.user??null;
  otpSection.hidden=true; $('guest').hidden=!!user; $('member').hidden=!user;
  $('member-name').textContent=user?.name??'';
  $('member-email').textContent=user?.email??'';
  $('verified').textContent=user?.emailVerified?'メール認証済み':'メール認証が必要です';
  $('member-resend').hidden=!!user?.emailVerified;
  $('password').value='';
  return user;
}
async function run(fn){
  if(busy)return;busy=true;
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await fn();}catch{status('処理に失敗しました。入力内容や接続状態を確認して再試行してください。');}
  finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
$('switch').addEventListener('click',()=>{signup=!signup;setMode();status('');});
$('credentials').addEventListener('submit',event=>{
  event.preventDefault();
  run(async()=>{
    const email=$('email').value.trim(),password=$('password').value;
    const result=signup?await auth.signUp.email({email,password,name:$('name').value.trim(),callbackURL}):await auth.signIn.email({email,password,callbackURL});
    $('password').value='';
    if(result.error && ['EMAIL_NOT_VERIFIED','USER_EMAIL_NOT_VERIFIED'].includes(result.error.code)){showOtp(email);return;}
    if(result.error){status(signup?'登録できませんでした。入力内容を確認してください。':'ログインできませんでした。入力内容とメール認証を確認してください。');return;}
    if(signup && !result.data?.user?.emailVerified){showOtp(email);return;}
    const current=await refresh();
    if(current && !current.emailVerified){showOtp(email);return;}
    status(current?(current.emailVerified?'ログインしました。':'メール認証を完了してください。'):'メール認証が必要な場合は、受信メールを確認してからログインしてください。');
  });
});
async function resend(email){
  if(!email){status('メールアドレスを入力してください。');return;}
  showOtp(email);
  const result=await auth.emailOtp.sendVerificationOtp({email,type:'email-verification'});
  status(result.error?'認証番号を再送できませんでした。時間をおいて再試行してください。':'該当するアカウントの受信メールを確認してください。');
}
$('resend').addEventListener('click',()=>run(()=>resend($('email').value.trim())));
const openOtp=document.createElement('button');
openOtp.type='button';openOtp.className='secondary';openOtp.textContent='届いた認証番号を入力';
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
$('otp-back').addEventListener('click',()=>run(async()=>{signup=false;setMode();$('email').value=$('otp-email').value;await refresh();status('ログインしてください。');}));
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
    await refresh();if(user&&!user.emailVerified){showOtp(user.email);}else{status(user?'アカウント情報を表示しています。':'ログインまたは新規登録してください。');}
  }catch{status('認証サービスに接続できません。設定を確認してください。');}
})();
