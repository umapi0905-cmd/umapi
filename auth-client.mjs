import { createAuthClient } from '@neondatabase/auth';
const $ = id => document.getElementById(id);
let auth, signup=false, user=null, busy=false;
const status = message => { $('status').textContent=message; };
const callbackURL = new URL('/account',location.origin).href;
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
  $('guest').hidden=!!user; $('member').hidden=!user;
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
    if(result.error){status(signup?'登録できませんでした。入力内容を確認してください。':'ログインできませんでした。入力内容とメール認証を確認してください。');return;}
    const current=await refresh();
    status(current?(current.emailVerified?'ログインしました。':'メール認証を完了してください。'):'メール認証が必要な場合は、受信メールを確認してからログインしてください。');
  });
});
async function resend(email){
  if(!email){status('メールアドレスを入力してください。');return;}
  const result=await auth.sendVerificationEmail({email,callbackURL});
  status(result.error?'認証メールを送信できませんでした。':'該当するアカウントの受信メールを確認してください。');
}
$('resend').addEventListener('click',()=>run(()=>resend($('email').value.trim())));
$('member-resend').addEventListener('click',()=>run(()=>resend(user?.email)));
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
    await refresh();status(user?'アカウント情報を表示しています。':'ログインまたは新規登録してください。');
  }catch{status('認証サービスに接続できません。設定を確認してください。');}
})();
