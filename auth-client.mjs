import { createAuthClient } from '@neondatabase/auth';
const $ = id => document.getElementById(id);
let auth, signup=false, user=null, busy=false, pendingEmail='', resendUntil=0, resendTimer=null;
const status = message => { $('status').textContent=message; };
const callbackURL = new URL('/account',location.origin).href;
const otpSection=document.createElement('section');
otpSection.hidden=true;
otpSection.innerHTML='<h2>メールを確認してください</h2><p class="hint">メールに届いた6桁の認証番号を入力してください。</p><form id="otp-form"><label for="otp-email">メールアドレス</label><input id="otp-email" type="email" required autocomplete="email"><label for="otp-code">認証番号</label><input id="otp-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">認証する</button></form><button id="otp-resend" type="button" class="secondary">認証番号を再送</button><button id="otp-back" type="button" class="link">メールアドレスを変更・ログイン画面へ</button>';
$('guest').after(otpSection);

const resetSection=document.createElement('section');
resetSection.hidden=true;
resetSection.innerHTML='<h2>パスワード再設定</h2><p class="hint" id="reset-hint">登録したメールアドレスを入力してください。</p><form id="reset-request"><label for="reset-email">メールアドレス</label><input id="reset-email" type="email" autocomplete="email" required maxlength="254"><button type="submit">認証番号を送信</button></form><form id="reset-confirm" hidden><label for="reset-code">メールに届いた6桁の認証番号</label><input id="reset-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><label for="reset-password">新しいパスワード</label><div class="password-wrap"><input id="reset-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><button id="reset-toggle" type="button" aria-pressed="false">表示</button></div><p class="hint">8文字以上で設定してください。</p><label for="reset-repeat">新しいパスワード（確認）</label><input id="reset-repeat" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><button type="submit">パスワードを変更</button><button id="reset-resend" class="link" type="button">認証番号を再送</button></form><button id="reset-back" class="link" type="button">ログインに戻る</button>';
$('guest').after(resetSection);
const forgot=document.createElement('button');
forgot.type='button';forgot.className='link';forgot.textContent='パスワードを忘れた方はこちら';
$('credentials').after(forgot);
let resetEmail='', resetUntil=0;
function clearReset(){ $('reset-code').value='';$('reset-password').value='';$('reset-repeat').value='';$('reset-password').type='password';$('reset-repeat').type='password';$('reset-toggle').textContent='表示';$('reset-toggle').setAttribute('aria-pressed','false'); }
forgot.addEventListener('click',()=>{if(busy)return;clearReset();$('reset-email').value=$('email').value.trim();$('password').value='';$('guest').hidden=true;resetSection.hidden=false;$('reset-request').hidden=false;$('reset-confirm').hidden=true;$('reset-hint').textContent='登録したメールアドレスを入力してください。';status('');$('reset-email').focus();});
$('reset-back').addEventListener('click',()=>{clearReset();resetSection.hidden=true;signup=false;setMode();$('guest').hidden=false;status('');});
$('reset-toggle').addEventListener('click',()=>{const show=$('reset-password').type==='password';$('reset-password').type=$('reset-repeat').type=show?'text':'password';$('reset-toggle').textContent=show?'隠す':'表示';$('reset-toggle').setAttribute('aria-pressed',String(show));});
$('reset-code').addEventListener('input',()=>{$('reset-code').value=$('reset-code').value.replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296)).replace(/[^0-9]/g,'').slice(0,6);});
async function sendReset(email){
 if(Date.now()<resetUntil){status('再送は60秒ほど時間をおいてください。');return;}
 resetUntil=Date.now()+60000;
 const result=await auth.forgetPassword.emailOtp({email});
 if(result.error && !['USER_NOT_FOUND','EMAIL_NOT_FOUND'].includes(result.error.code)){status('送信できませんでした。時間をおいて再試行してください。');return;}
 resetEmail=email;$('reset-request').hidden=true;$('reset-confirm').hidden=false;clearReset();
 $('reset-hint').textContent='登録済みの場合、認証番号が届きます。迷惑メールフォルダもご確認ください。';
 status('');$('reset-code').focus();
}
$('reset-request').addEventListener('submit',e=>{e.preventDefault();run(()=>sendReset($('reset-email').value.trim()));});
$('reset-resend').addEventListener('click',()=>run(()=>sendReset(resetEmail)));
$('reset-confirm').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
 const password=$('reset-password').value;
 if(password!==$('reset-repeat').value){status('パスワードが一致しません。');return;}
 const result=await auth.emailOtp.resetPassword({email:resetEmail,otp:$('reset-code').value,password});
 if(result.error){status('変更できませんでした。認証番号や有効期限を確認し、必要なら再送してください。');return;}
 clearReset();resetSection.hidden=true;signup=false;setMode();$('email').value=resetEmail;await refresh();status('パスワードを変更しました。新しいパスワードでログインしてください。');
});});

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
  forgot.hidden=signup;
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
  resetSection.hidden=true; otpSection.hidden=true; $('guest').hidden=!!user; $('member').hidden=!user;
  $('member-name').textContent=user?.name??'';
  $('member-avatar').textContent=Array.from(user?.name||'馬')[0];
  $('member-email').textContent=user?.email??'';
  $('verified').textContent=user?.emailVerified?'メール認証済み':'メール認証が必要です';
  $('member-resend').hidden=!!user?.emailVerified;
  closeEdit();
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
const edit=document.createElement('form');
edit.id='profile-edit';edit.hidden=true;
edit.innerHTML='<label for="profile-name">ニックネーム</label><input id="profile-name" autocomplete="nickname" maxlength="80" required><p class="hint">アプリ内で表示される名前です。</p><button type="submit">保存する</button><button type="button" class="link" id="profile-cancel">キャンセル</button>';
const editButton=document.createElement('button');
editButton.type='button';editButton.className='secondary';editButton.textContent='プロフィールを編集';
$('member-resend').before(editButton,edit);
editButton.addEventListener('click',()=>{if(!user?.emailVerified)return;edit.hidden=false;editButton.hidden=true;$('profile-name').value=user.name||'';$('profile-name').focus();status('');});
function closeEdit(){edit.hidden=true;editButton.hidden=!user?.emailVerified;$('profile-name').value='';}
$('profile-cancel').addEventListener('click',closeEdit);
edit.addEventListener('submit',event=>{event.preventDefault();run(async()=>{
  if(!user?.emailVerified){closeEdit();return;}
  const name=$('profile-name').value.trim();
  if(!name||name.length>80){status('ニックネームを1〜80文字で入力してください。');return;}
  const result=await auth.updateUser({name});
  if(result.error){status('保存できませんでした。もう一度お試しください。');return;}
  await refresh();
  if(user?.name!==name){status('保存結果を確認できませんでした。画面を再読み込みしてください。');return;}
  closeEdit();status('プロフィールを保存しました。');
});});
$('logout').addEventListener('click',()=>run(async()=>{
  await fetch('/api/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'clearVideoSession'}),cache:'no-store'}).catch(()=>{});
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
