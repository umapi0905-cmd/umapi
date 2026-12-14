import { createAuthClient } from '@neondatabase/auth';
const $ = id => document.getElementById(id);
let auth, authBase, signup=false, user=null, busy=false, pendingEmail='', resendUntil=0, resendTimer=null;
const status = message => { $('status').textContent=message; };
function authErrorMessage(error, stage){
 const code=String(error?.code||'').toUpperCase();
 const http=Number(error?.status||error?.statusCode||0);
 if(http===429||['TOO_MANY_REQUESTS','RATE_LIMIT_EXCEEDED'].includes(code))return '短時間に操作が集中しています。1分以上待ってから再度お試しください。';
 if(['INVALID_EMAIL','INVALID_EMAIL_ADDRESS'].includes(code))return 'メールアドレスの形式を確認してください。入力間違いや余分な空白がないか確認してください。';
 if(code==='PASSWORD_TOO_SHORT'||code==='PASSWORD_TOO_LONG')return 'パスワードは8〜128文字で設定してください。';
 if(['TOO_MANY_ATTEMPTS','TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE','OTP_EXPIRED','TOKEN_EXPIRED'].includes(code))return '認証番号の有効期限または試行回数の上限に達しました。認証番号を再送してください。';
 if(http>=500||['FAILED_TO_SEND_VERIFICATION_EMAIL','FAILED_TO_SEND_OTP','FAILED_TO_CREATE_VERIFICATION'].includes(code))return '認証サービスでエラーが発生しました。時間をおいて再試行し、解決しない場合は運営者へご連絡ください。';
 if(stage==='signup')return '登録を完了できませんでした。入力内容をご確認ください。以前登録した場合はログイン、認証メールが届いている場合は認証番号の入力をお試しください。解決しない場合は運営者へご連絡ください。';
 if(stage==='resend')return '認証番号を再送できませんでした。少し時間をおいて再試行してください。繰り返し失敗する場合は運営者へご連絡ください。';
 if(stage==='verify')return '認証できませんでした。最新のメールに記載された6桁の番号をご確認ください。必要なら再送してください。';
 return 'ログインできませんでした。メールアドレスとパスワードをご確認ください。';
}
const callbackURL = new URL('/account',location.origin).href;
const otpSection=document.createElement('section');
otpSection.hidden=true;
otpSection.innerHTML='<h2>メールを確認してください</h2><p class="hint">メールに届いた6桁の認証番号を入力してください。メールが届かない場合は、受信トレイ・迷惑メール・隔離メールをご確認ください。学校・職場のメールでは受信制限がある場合があります。届かない場合は再送し、それでも届かないときは運営者へご連絡ください。</p><form id="otp-form"><label for="otp-email">メールアドレス</label><input id="otp-email" type="email" required autocomplete="email"><label for="otp-code">認証番号</label><input id="otp-code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required><button type="submit">認証する</button></form><button id="otp-resend" type="button" class="secondary">認証番号を再送</button><button id="otp-back" type="button" class="link">メールアドレスを変更・ログイン画面へ</button>';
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

const SURVEY_OPTIONS={"gender":["男性","女性","その他"],"region":["北海道","青森県","岩手県","宮城県","秋田県","山形県","福島県","茨城県","栃木県","群馬県","埼玉県","千葉県","東京都","神奈川県","新潟県","富山県","石川県","福井県","山梨県","長野県","岐阜県","静岡県","愛知県","三重県","滋賀県","京都府","大阪府","兵庫県","奈良県","和歌山県","鳥取県","島根県","岡山県","広島県","山口県","徳島県","香川県","愛媛県","高知県","福岡県","佐賀県","長崎県","熊本県","大分県","宮崎県","鹿児島県","沖縄県","海外"],"interests":["競馬が好き","乗馬・馬術が好き","引退競走馬に関心がある","馬の写真・動画を見るのが好き","馬に関わる仕事・活動をしている","特定の推し馬がいる","これから馬について知りたい"],"source":["Instagram","X（旧Twitter）","TikTok","YouTube","友人・知人の紹介","馬術部・牧場からの紹介","インターネット検索","その他"]};
const surveySection=document.createElement('section');
surveySection.hidden=true;
surveySection.innerHTML='<p class="hint">プロフィール設定</p><h2>生年月日を登録</h2><p class="hint">年齢に応じた安全対策のために登録してください。</p><form id="survey-form"><label for="survey-year">生年月日 <span style="color:#8c5329">必須</span></label><div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:6px"><select id="survey-year" aria-label="生まれた年" required></select><select id="survey-month" aria-label="生まれた月" required></select><select id="survey-day" aria-label="生まれた日" required></select></div><p class="hint">年齢に応じた安全対策と年代別の統計分析のために使用します。ほかのユーザー・発信者には公開しません。年齢は自己申告です。テスト版の応援ギフトは年齢にかかわらず体験できます。実際の請求はありません。</p><details id="survey-optional" style="margin-top:16px"><summary style="cursor:pointer;font-weight:600">その他のプロフィール項目（任意）</summary><p class="hint">回答はサービス改善・利用者層や支援傾向の統計分析に使用します。回答しないことによる不利益はありません。</p><label for="survey-gender">性別</label><select id="survey-gender"></select><label for="survey-region">お住まいの都道府県</label><select id="survey-region"></select><fieldset style="border:0;padding:0;margin:18px 0 0"><legend style="font-size:14px;font-weight:600">馬との関わり（複数選択可）</legend><div id="survey-interests"></div></fieldset><label for="survey-source">うまぴを知ったきっかけ</label><select id="survey-source"></select></details><p class="hint" style="margin-top:18px">入力内容は非公開で保存し、運営者の画面では少人数の集計を非表示にします。生年月日と任意項目は初回のみ登録できます。登録後は自分で変更できないため、よく確認してください。</p><button type="submit" id="survey-submit">保存してうまぴをはじめる</button><button type="button" id="survey-skip" class="secondary" hidden>任意項目をスキップ</button></form><button type="button" id="survey-logout" class="link">ログアウト</button><button type="button" id="survey-retry" class="secondary" hidden>再読み込み</button>';
$('member').after(surveySection);
const legalSection=document.createElement('section');legalSection.hidden=true;
legalSection.innerHTML='<h2>テスト利用前の確認</h2><p class="hint">うまぴのモニターテストに参加する前に、利用規約とプライバシーポリシーをご確認ください。</p><p><a href="/legal#terms" target="_blank" rel="noopener">テスト利用規約を読む ↗</a></p><p><a href="/legal#privacy" target="_blank" rel="noopener">プライバシーポリシーを読む ↗</a></p><p class="hint">本物のカード情報は入力しないでください。実際の請求・送金はありません。18歳未満の方は保護者の同意のもとご利用ください。テスト支援も無料です。</p><form id="legal-form"><label style="display:flex;align-items:flex-start;gap:10px;line-height:1.6"><input id="legal-agree" type="checkbox" required style="width:20px;min-height:20px;flex:none;accent-color:#285c43">利用規約とプライバシーポリシーを確認し、同意します。</label><button type="submit">同意して進む</button></form><button id="legal-retry" type="button" class="secondary" hidden>再読み込み</button><button id="legal-logout" type="button" class="link">同意せずログアウト</button>';
$('member').after(legalSection);
const inviteSection=document.createElement('section');inviteSection.hidden=true;inviteSection.innerHTML='<h2>モニター招待の確認</h2><p class="hint">現在は招待された方のみ利用できるテスト期間です。運営者から受け取った招待リンクを、登録時と同じブラウザで開いてください。リンクの有効期限や参加人数をご確認ください。</p><button id="invite-retry" type="button" class="secondary">招待状況を再確認</button><button id="invite-logout" type="button" class="link">ログアウト</button>';
$('member').after(inviteSection);$('invite-retry').onclick=()=>location.reload();$('invite-logout').onclick=()=>run(async()=>{const r=await auth.signOut();if(r.error)throw Error('logout');await refresh();status('ログアウトしました。');});
const INVITE_STORAGE='umapi-monitor-invite-v1';
let pendingInvite='';
try{const fragment=new URLSearchParams(location.hash.slice(1)),token=fragment.get('invite');if(token!==null){history.replaceState(null,'',location.pathname+location.search);if(/^[a-f0-9]{64}$/.test(token)){pendingInvite=token;try{sessionStorage.setItem(INVITE_STORAGE,token);}catch{}}else{try{sessionStorage.removeItem(INVITE_STORAGE);}catch{}}}else{const saved=sessionStorage.getItem(INVITE_STORAGE);if(saved&&/^[a-f0-9]{64}$/.test(saved))pendingInvite=saved;}}catch{}
function clearPendingInvite(){pendingInvite='';try{sessionStorage.removeItem(INVITE_STORAGE);}catch{}}
if(pendingInvite){const hint=document.createElement('p');hint.className='hint';hint.textContent='モニター招待リンクを確認しました。この画面で新規登録・メール認証を完了してください。';$('guest').prepend(hint);}
let legalVersion='';
async function checkLegal(){
 legalSection.hidden=true;inviteSection.hidden=true;$('legal-agree').checked=false;legalVersion='';
 if(!user?.emailVerified)return true;
 $('member').hidden=true;surveySection.hidden=true;
 try{if(pendingInvite){try{const joined=await surveyRequest('monitorRedeem',{token:pendingInvite});if(joined.joined!==true)throw Error('invite');clearPendingInvite();}catch(e){if(['invite_invalid','invite_unavailable'].includes(e.apiCode)){clearPendingInvite();}else throw e;}}
  const data=await surveyRequest('legalStatus');if(typeof data.accepted!=='boolean'||typeof data.version!=='string'||!data.version)throw Error('legal_status');legalVersion=data.version;
  if(data.invited===false){inviteSection.hidden=false;status('');return false;}
  if(data.accepted)return true;
  legalSection.hidden=false;$('legal-form').hidden=false;$('legal-retry').hidden=true;status('');return false;
 }catch{legalSection.hidden=false;$('legal-form').hidden=true;$('legal-retry').hidden=false;status('規約への同意状況を確認できません。再読み込みしてください。');return false;}
}
$('legal-form').addEventListener('submit',e=>{e.preventDefault();run(async()=>{
 if(!user?.emailVerified||!legalVersion||!$('legal-agree').checked||legalSection.hidden)return;
 const r=await surveyRequest('legalAccept',{version:legalVersion,agree:true});if(r.accepted!==true||r.version!==legalVersion)throw Error('legal_accept');
 legalSection.hidden=true;await checkSurvey();if(!surveySection.hidden)return;location.replace('/');
});});
$('legal-retry').onclick=()=>location.reload();
$('legal-logout').onclick=()=>run(async()=>{await fetch('/api/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'clearVideoSession'}),cache:'no-store'}).catch(()=>{});const r=await auth.signOut();if(r.error)throw Error('logout');await refresh();status('ログアウトしました。');});
const styleSurvey=document.createElement('style');styleSurvey.textContent='#survey-form select{width:100%;min-width:0;font:inherit;font-size:16px;min-height:48px;border:1px solid #9eafa3;border-radius:10px;padding:8px;background:white;color:#20362b}#survey-interests label{display:flex;align-items:center;gap:10px;margin:8px 0;padding:8px;border:1px solid #dce7df;border-radius:10px;font-weight:400;cursor:pointer}#survey-interests input{width:20px;min-height:20px;margin:0;accent-color:#285c43}';
document.head.append(styleSurvey);

function setOptions(el,values,placeholder){el.replaceChildren();const o=document.createElement('option');o.value='';o.textContent=placeholder;el.append(o);for(const v of values){const opt=document.createElement('option');opt.value=String(v);opt.textContent=String(v);el.append(opt);}}
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
function updateSurveyDays(value=''){const y=Number($('survey-year').value),m=Number($('survey-month').value);setOptions($('survey-day'),Array.from({length:y&&m?new Date(Date.UTC(y,m,0)).getUTCDate():31},(_,i)=>i+1),'日');if(value)$('survey-day').value=String(value);}
setOptions($('survey-year'),Array.from({length:Number(today().slice(0,4))-1899},(_,i)=>Number(today().slice(0,4))-i),'年');
setOptions($('survey-month'),Array.from({length:12},(_,i)=>i+1),'月');
updateSurveyDays();
$('survey-year').onchange=()=>updateSurveyDays();$('survey-month').onchange=()=>updateSurveyDays();
for(const k of ['gender','region','source'])setOptions($('survey-'+k),SURVEY_OPTIONS[k],'回答しない');
for(const label of SURVEY_OPTIONS.interests){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.name='survey-interest';c.value=label;l.append(c,document.createTextNode(label));$('survey-interests').append(l);}
async function surveyRequest(action,fields={}){
 const tokenReply=await fetch(authBase.replace(/\/$/,'')+'/token',{credentials:'include',cache:'no-store'});
 if(!tokenReply.ok)throw Error('survey_token');const {token}=await tokenReply.json();
 if(typeof token!=='string'||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('survey_token');
 const response=await fetch('/api/posts',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,...fields})});
 const data=await response.json();if(!response.ok){const e=Error('survey_request');e.apiCode=data.error;throw e;}return data;
}
function fillSurvey(profile){
 const [y,m,d]=(profile?.birthDate||'').split('-');$('survey-year').value=y||'';$('survey-month').value=m?String(Number(m)):'';updateSurveyDays(d?Number(d):'');
 for(const k of ['gender','region','source'])$('survey-'+k).value=profile?.[k]||'';
 surveySection.querySelectorAll('input[name="survey-interest"]').forEach(el=>el.checked=Array.isArray(profile?.interests)&&profile.interests.includes(el.value));
}
function showSurvey(){
 $('guest').hidden=true;$('member').hidden=true;otpSection.hidden=true;resetSection.hidden=true;surveySection.hidden=false;
 $('survey-form').hidden=false;$('survey-retry').hidden=true;
 fillSurvey(null);
}
async function checkSurvey(){
 surveySection.hidden=true;fillSurvey(null);
 if(!user?.emailVerified)return;
 $('member').hidden=true;
 try{
  const data=await surveyRequest('surveyStatus');if(typeof data.complete!=='boolean')throw Error('survey_data');
  if(!data.complete){showSurvey();status('');}else{$('member').hidden=false;}
 }catch{
  surveySection.hidden=false;$('survey-form').hidden=true;$('survey-retry').hidden=false;
  status('プロフィール設定を確認できませんでした。再読み込みしてください。');throw Error('survey_check');
 }
}
async function saveSurvey(skip){
 if(!user?.emailVerified||surveySection.hidden)return;
 const y=$('survey-year').value,m=$('survey-month').value,d=$('survey-day').value;
 if(!y||!m||!d){status('生年月日を選択してください。');return;}
 const birthDate=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');if(birthDate>today()){status('未来の生年月日は登録できません。');return;}
 const fields={birthDate,gender:skip?null:$('survey-gender').value||null,region:skip?null:$('survey-region').value||null,source:skip?null:$('survey-source').value||null,interests:skip?[]:Array.from(surveySection.querySelectorAll('input[name="survey-interest"]:checked'),c=>c.value)};
 if(!confirm('生年月日：'+y+'年'+m+'月'+d+'日\n'+(skip?'任意アンケートは回答せずに登録します。\n':'')+'登録後は自分で変更できません。入力内容に間違いはありませんか？'))return;
 try{
  const data=await surveyRequest('surveySave',fields);if(!data.complete||data.profile?.birthDate!==birthDate||['gender','region','source'].some(k=>(data.profile[k]||null)!==fields[k])||JSON.stringify([...(data.profile.interests||[])].sort())!==JSON.stringify([...fields.interests].sort()))throw Error('survey_saved');
 }catch(e){
  if(e.apiCode!=='survey_already_completed')throw e;
  const checked=await surveyRequest('surveyStatus');if(checked.complete!==true)throw e;
 }
 fillSurvey(null);surveySection.hidden=true;$('member').hidden=false;location.replace('/');
}
$('survey-form').addEventListener('submit',e=>{e.preventDefault();run(()=>saveSurvey(false));});
$('survey-skip').onclick=()=>run(()=>saveSurvey(true));
$('survey-retry').onclick=()=>location.reload();
$('survey-logout').onclick=()=>run(async()=>{await fetch('/api/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'clearVideoSession'}),cache:'no-store'}).catch(()=>{});const result=await auth.signOut();if(result.error)throw Error('logout');fillSurvey(null);await refresh();status('ログアウトしました。');});
function showOtp(email){
  pendingEmail=email||'';
  $('otp-email').value=pendingEmail; $('otp-email').readOnly=!!pendingEmail;
  $('otp-code').value='';
  $('password').value='';
  $('guest').hidden=true; $('member').hidden=true; surveySection.hidden=true; legalSection.hidden=true; otpSection.hidden=false;
  status('');
  $('otp-code').focus();
}
function setMode(){
  forgot.hidden=signup;
  $('form-title').textContent=signup?'うまぴをはじめよう':'ログイン';
  $('form-description').textContent=signup?'まずはアカウント情報を登録しましょう。':'おかえりなさい。推し馬の毎日を楽しもう。';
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
  user=result.data?.user??null;surveySection.hidden=true;legalSection.hidden=true;inviteSection.hidden=true;
  resetSection.hidden=true; otpSection.hidden=true; $('guest').hidden=!!user; $('member').hidden=!user;
  $('member-name').textContent=user?.name??'';
  $('member-avatar').textContent=Array.from(user?.name||'馬')[0];
  $('member-email').textContent=user?.email??'';
  $('verified').textContent=user?.emailVerified?'メール認証済み':'メール認証が必要です';
  $('member-resend').hidden=!!user?.emailVerified;
  closeEdit();
  $('password').value='';
  if(await checkLegal())await checkSurvey();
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
    if(result.error){status(authErrorMessage(result.error,signup?'signup':'signin'));return;}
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
  status(result.error?authErrorMessage(result.error,'resend'):'再送をリクエストしました。最新の認証メールをご確認ください。受信できない場合は迷惑メール・隔離メールもご確認ください。');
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
    if(result.error){status(authErrorMessage(result.error,'verify'));return;}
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
  fillSurvey(null);await refresh();status('ログアウトしました。');
}));
(async()=>{
  try{
    const response=await fetch('/api/auth-config',{cache:'no-store'});
    if(!response.ok)throw new Error('config');
    const {authUrl}=await response.json();
    authBase=authUrl;auth=createAuthClient(authUrl);
    await refresh();if(user&&!user.emailVerified){showOtp(user.email);}else{status('');}
  }catch{if(surveySection.hidden||!user?.emailVerified)status('認証サービスに接続できません。設定を確認してください。');}
})();
