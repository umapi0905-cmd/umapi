import { showGifts, giftDecorations, giftRows, forgetGiftRows, memorySummary } from './gift-window.mjs';
import { openHorseGuide } from './horse-guide.mjs';
import { giftEstimate, usagePanel } from './support-purpose.mjs';
import { homeQueue,horseMedia,reuseHomePhotos } from './home-feed.mjs';
// The complete SDK is needed for account actions and the session fallback.
async function accountClient(){
 if(!client){
  const {createAuthClient}=await import('@neondatabase/auth');
  client??=createAuthClient(authBase);
 }
 return client;
}
import { createMemberDM } from './member-dm.mjs';
import { put as putVideo } from '@vercel/blob/client';
const PHONE_VIDEO_MAX=100000000;
const phoneVideoType=file=>['video/mp4','video/quicktime'].includes(file?.type)?file.type:/\.mov$/i.test(file?.name||'')?'video/quicktime':/\.mp4$/i.test(file?.name||'')?'video/mp4':'';
const isPhoneVideoResponse=response=>['video/mp4','video/quicktime'].includes((response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase());
window.umapiAccount={state:'loading'};
let client, authBase, saving=false, tokenPending=null;
const isAccountToken=t=>typeof t==='string'&&/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(t);
async function obtainAccountToken(verified=false){
 if(!verified){const session=await (await accountClient()).getSession();if(session.error||!session.data?.user?.emailVerified)throw Error('F01');}
 const reply=await fetch(authBase.replace(/\/$/,'')+'/token',{credentials:'include',cache:'no-store'});
 if(!reply.ok)throw Error('F02');
 const token=(await reply.json()).token;
 if(!isAccountToken(token))throw Error('F03');
 return token;
}
function requestToken(){
 if(!tokenPending)tokenPending=obtainAccountToken().finally(()=>{tokenPending=null;});
 return tokenPending;
}
async function accountRequest(path,body,startupToken){
 const token=await (startupToken||requestToken());
 const response=await fetch(path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!response.ok){const info=await response.json().catch(()=>({}));const stage=['database','session','table','write','read','header','identity'].includes(info.stage)?info.stage:'';const code=typeof info.code==='string'&&/^[A-Z0-9]{5}$/.test(info.code)?info.code:'';const error=Error('F'+response.status+(stage?' / '+stage:'')+(code?' / '+code:''));error.status=response.status;error.apiCode=typeof info.error==='string'?info.error:'';throw error;}
 return response.json();
}
// First-party, best-effort daily measurement. No IP, device fingerprint or message contents.
const behaviorStates=new WeakMap();
const behaviorDay=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
function behaviorRecord(a,kind,id,startupToken){
 if(a?.state!=='member'||window.umapiAccount!==a||document.hidden)return;
 if(kind&&(!['reel','story'].includes(kind)||!/^[0-9a-f-]{36}$/i.test(id)))return;
 const day=behaviorDay();let state=behaviorStates.get(a);
 if(!state||state.day!==day){if(state?.timer)clearTimeout(state.timer);state={day,active:false,sent:new Set(),pending:new Map(),timer:null,busy:false,retryAfter:0};behaviorStates.set(a,state);}
 if(kind){const key=kind+':'+id;if(!state.sent.has(key)&&state.pending.size<100)state.pending.set(key,{kind,id});}
 if(state.active&&!state.pending.size||state.timer||state.busy)return;
 const flush=async()=>{
  state.timer=null;
  if(window.umapiAccount!==a||document.hidden||state.day!==behaviorDay()||behaviorStates.get(a)!==state)return;
  state.busy=true;const views=[...state.pending.values()].slice(0,20);
  try{const firstToken=startupToken;startupToken=undefined;const result=await accountRequest('/api/posts',{action:'activityRecord',views},firstToken);if(result.recorded!==true)throw Error('activity');state.active=true;for(const v of views){const key=v.kind+':'+v.id;state.pending.delete(key);state.sent.add(key);}state.retryAfter=0;}
  catch{state.retryAfter=Date.now()+30000;}
  finally{state.busy=false;if(window.umapiAccount===a&&!document.hidden&&(!state.active||state.pending.size)&&behaviorStates.get(a)===state)state.timer=setTimeout(flush,Math.max(2000,state.retryAfter-Date.now()));}
 };
 state.timer=setTimeout(flush,Math.max(kind?2500:1000,state.retryAfter-Date.now()));
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)behaviorRecord(window.umapiAccount);});
setInterval(()=>behaviorRecord(window.umapiAccount),60000);
let videoSession=null;
async function prepareVideoSession(account){
 if(window.umapiAccount!==account||account?.state!=='member')throw Error('session');
 if(videoSession?.account===account&&(videoSession.pending||videoSession.expiresAt>Date.now()+30000))return videoSession.pending||videoSession.expiresAt;
 if(videoSession?.account===account&&videoSession.retryAfter>Date.now())throw Error('session_retry');
 const state={account,expiresAt:0,pending:null,retryAfter:0};videoSession=state;
 state.pending=accountRequest('/api/posts',{action:'videoSession'}).then(data=>{if(videoSession!==state||window.umapiAccount!==account||!Number.isFinite(data.expiresAt)||data.expiresAt<=Date.now())throw Error('session');state.expiresAt=data.expiresAt;return state.expiresAt;}).catch(e=>{state.retryAfter=Date.now()+15000;throw e;}).finally(()=>{state.pending=null;});return state.pending;
}
const safeVideoPoster=v=>typeof v==='string'&&v.length<=48000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v)?v:'';
function firstFramePoster(v){
 if(v.readyState<2||!v.videoWidth||!v.videoHeight||v.currentTime>.25)return '';
 try{const c=document.createElement('canvas'),scale=Math.min(1,480/Math.max(v.videoWidth,v.videoHeight));c.width=Math.max(1,Math.round(v.videoWidth*scale));c.height=Math.max(1,Math.round(v.videoHeight*scale));const ctx=c.getContext('2d');ctx.drawImage(v,0,0,c.width,c.height);for(const quality of [.8,.65,.45,.3,.2]){const p=safeVideoPoster(c.toDataURL('image/jpeg',quality));if(p)return p;}}catch{}return '';
}
async function prepareFirstFrame(v){
 if(v.readyState>=2)return firstFramePoster(v);
 v.preload='auto';
 return new Promise(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);v.removeEventListener('loadeddata',finish);v.removeEventListener('error',finish);resolve(firstFramePoster(v));};const timer=setTimeout(finish,2500);v.addEventListener('loadeddata',finish);v.addEventListener('error',finish);if(v.readyState>=2)finish();});
}
function posterCache(a){return a.videoPosters||=(new Map());}
async function loadVideoPosters(a,ids,startupToken){
 if(window.umapiAccount!==a||a?.state!=='member')return;
 const cache=posterCache(a),now=Date.now(),wanted=[...new Set(ids)].filter(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id)).slice(0,8),missing=[];
 for(const id of wanted){const entry=cache.get(id);if(!entry||(!entry.pending&&entry.until<=now)){missing.push(id);}}
 if(missing.length){const job=accountRequest('/api/posts',{action:'videoPosters',ids:missing},startupToken).then(data=>{
  if(window.umapiAccount!==a)return;for(const id of missing){const old=cache.get(id);if(old?.pending!==job)continue;const p=safeVideoPoster(data.posters?.find(x=>x.id===id)?.poster);cache.set(id,{poster:p,until:Date.now()+(p?60000:15000)});}
 }).catch(()=>{for(const id of missing)if(cache.get(id)?.pending===job)cache.delete(id);});
 for(const id of missing)cache.set(id,{poster:'',pending:job});
 }
 await Promise.allSettled(wanted.map(id=>cache.get(id)?.pending).filter(Boolean));
}
function cachedVideoPoster(a,id){const entry=posterCache(a).get(id);return entry?.until>Date.now()?entry.poster:'';}
function rememberFirstFrame(a,id,v){
 if(window.umapiAccount!==a||cachedVideoPoster(a,id))return '';
 const p=firstFramePoster(v);if(!p)return '';
 posterCache(a).set(id,{poster:p,until:Date.now()+60000});
 const row=managerMediaRows(a).find(x=>x.id===id);if(row?.mine&&a.managerHorses?.includes(row.managed_horse))void accountRequest('/api/posts',{action:'setVideoPoster',id,poster:p}).catch(()=>{});
 return p;
}
const streamVideoUrl=id=>'/api/posts?video='+encodeURIComponent(id)+'&stream=1';
async function fetchFullVideo(id,signal,token){const jwt=await (token||tokenPending||obtainAccountToken());if(signal.aborted)throw Error('aborted');const response=await fetch('/api/posts?video='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+jwt},cache:'no-store',signal});if(!response.ok||!isPhoneVideoResponse(response))throw Error('video');const file=await response.blob();if(!file.size||file.size>PHONE_VIDEO_MAX||signal.aborted)throw Error('video');return file;}
// Native playback can request ranges before the full original file arrives. Fall back once.
async function attachDialogVideo(v,id,account,signal,current,status,mayPlay=()=>true){
 let objectUrl='',fallback=false,disposed=false;const live=()=>!disposed&&!signal.aborted&&current()&&window.umapiAccount===account;
 function cleanup(){disposed=true;v.removeEventListener('error',onError);v.removeEventListener('playing',onPlaying);v.removeEventListener('timeupdate',renew);v.pause();v.removeAttribute('src');v.load();if(objectUrl)URL.revokeObjectURL(objectUrl);}
 signal.addEventListener('abort',cleanup,{once:true});
 function onPlaying(){if(live())status('');}
 function renew(){if(live()&&!fallback&&!v.paused&&videoSession?.expiresAt<Date.now()+30000)void prepareVideoSession(account).catch(()=>{});}
 function attempt(){if(live()&&mayPlay()&&!document.hidden)v.play().catch(()=>{});}
 async function full(){if(!live()||fallback)return;fallback=true;v.pause();v.removeAttribute('src');v.load();status('動画を読み込み中…');try{const file=await fetchFullVideo(id,signal);if(!live())return;objectUrl=URL.createObjectURL(file);v.src=objectUrl;status('再生ボタンを押してください。');attempt();}catch{if(live())status('動画を読み込めませんでした。開き直してください。');}}
 function onError(){if(!live()||!v.error)return;if(!fallback)void full();else status('この端末で動画を再生できません。');}
 v.addEventListener('playing',onPlaying);v.addEventListener('error',onError);v.addEventListener('timeupdate',renew);
 try{await prepareVideoSession(account);if(!live())return;v.preload='auto';v.src=streamVideoUrl(id);status('再生ボタンを押してください。');attempt();}catch{if(live())await full();}
}
function supportDialog(title){
 if(document.getElementById('umapi-support'))return null;
 const d=document.createElement('dialog');d.id='umapi-support';d.style.cssText='width:min(440px,calc(100% - 24px));margin:auto;max-height:90dvh;overflow:auto;border:0;border-radius:20px;padding:20px;box-sizing:border-box;color:#193c30;background:#fff;font:inherit';
 d.innerHTML='<header style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><b id="su-title"></b><button type="button" class="btn soft" aria-label="閉じる" id="su-close">×</button></header><p style="background:#fff4d9;border-radius:10px;padding:12px;color:#69451c;font-size:13px;font-weight:700">テスト環境：実際の請求・馬への支援は発生しません。本物のカード情報は入力しないでください。</p><div id="su-body"></div><p id="su-status" role="status" style="font-size:13px;white-space:pre-wrap"></p>';
 const q=id=>d.querySelector('#su-'+id);q('title').textContent=title;q('close').onclick=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();return {d,q};
}
const supportStateLabel=r=>r.status==='paid'?'完了':r.status==='expired'?'終了（未払い）':r.has_session===false||r.hasSession===false?'決済未開始・接続失敗':'未払い・確認待ち';
function closeSupportDialog(d){d.close();d.remove();}
const supportGifts={carrot:{name:'応援にんじん',price:300,icon:'🥕',note:'馬の生活全般への気軽な応援'},bunch:{name:'にんじんの束',price:1000,icon:'🥕',note:'デジタル応援カード'},basket:{name:'にんじんバスケット',price:3000,icon:'🧺',note:'もっと大きな応援を届ける特別ギフト'},bouquet:{name:'にんじんブーケ',price:10000,icon:'💐',note:'あなただけのオリジナルお礼動画（後日）'}};
const giftTitle=r=>(supportGifts[r.gift_kind||'carrot']||supportGifts.carrot).name+((r.gift_kind||'carrot')==='carrot'?' '+r.quantity+'個':'');
function supportMember(){const a=window.umapiAccount;if(a?.state==='member')return a;if(a?.state==='guest')location.href='/account';else if(typeof toast==='function')toast('アカウントを確認しています…');return null;}
function horseUsage(horse,options={}){
 return usagePanel({horse,name:horseNames[horse],request:accountRequest,media:photoGallery,...options});
}
document.addEventListener('click',e=>{
 const horse=e.target.closest?.('[data-support-usage]')?.dataset.supportUsage;
 if(!horse||!Object.hasOwn(horseNames,horse)||!supportMember())return;
 const ui=supportDialog(horseNames[horse]+'の応援');
 if(ui)ui.q('body').append(horseUsage(horse,{open:true}));
});
function launchGifts(options){
 const a=supportMember();if(!a)return;
 return showGifts(a,options,{
  request:accountRequest,estimate:giftEstimate,usage:horseUsage,
  result:id=>void openSupportResult(id),history:()=>void window.umapiOpenSupportHistory(),
  dm:horse=>{
   if(window.umapiAccount!==a||!Object.hasOwn(horseNames,horse))return;
   a.dmSection='horse';a.dmHorse=horse;delete a.dmOrders;
   document.querySelector('#tabbar [data-arg="dm"]')?.click();
  }
 });
}
window.umapiOpenSupport=horse=>Object.hasOwn(horseNames,horse)?launchGifts({horse}):undefined;
document.addEventListener('click',e=>{
 if(e.target.closest?.('[data-gift-album]'))void launchGifts({album:true});
});
function openGiftInAlbum(d,r,id){
 closeSupportDialog(d);
 void launchGifts({album:true,horse:r.horse,order:id});
}
function memoryDate(value){const d=new Date(value||'');return Number.isFinite(+d)?d.toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'long',day:'numeric'}):'日付未記録';}
function memoryHorseArt(horse,size=92){
 try{if(Object.hasOwn(horseNames,horse)&&typeof H==='function'&&typeof avatar==='function'){const h=H(horse);if(h)return avatar(h,'',size);}}catch{}
 return '<span aria-hidden="true" style="font-size:'+Math.round(size*.64)+'px">🐴</span>';
}
const supportLevels=[
 {min:0,name:'推し馬ファン',icon:'♡',color:'#53735b'},
 {min:300,name:'はじめての応援',icon:'🌱',color:'#527a4c'},
 {min:1500,name:'にんじんサポーター',icon:'🥕',color:'#996224'},
 {min:3000,name:'うまぴサポーター',icon:'🐴',color:'#346747'},
 {min:10000,name:'ブロンズサポーター',icon:'🥉',color:'#905c39'},
 {min:30000,name:'シルバーサポーター',icon:'🥈',color:'#5c6b78'},
 {min:50000,name:'ゴールドサポーター',icon:'🥇',color:'#88651e'},
 {min:100000,name:'ダイヤモンドサポーター',icon:'💎',color:'#386c8a'}
];
function supportAmount(value){const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:null;}
function supportLevel(amount){const n=supportAmount(amount)??0;let lv=0;for(let i=1;i<supportLevels.length;i++)if(n>=supportLevels[i].min)lv=i;return lv;}
function supportLevelCard(amount){
 const n=supportAmount(amount);if(n===null)return '<p class="mute" style="font-size:12px">応援レベルを取得できませんでした。</p>';
 const lv=supportLevel(n),g=supportLevels[lv],next=supportLevels[lv+1],pct=next?Math.max(0,Math.min(100,(n-g.min)/(next.min-g.min)*100)):100;
 return '<div style="background:#fff;border:1px solid #e0e8dd;border-radius:13px;padding:13px;margin-top:12px"><div style="display:flex;gap:10px;align-items:center"><span aria-hidden="true" style="font-size:32px">'+g.icon+'</span><div><small style="font-weight:800;color:'+g.color+'">'+(lv?'LEVEL '+lv:'FAN')+'</small><div style="font-weight:800;color:#193c30">'+g.name+'</div></div></div><p class="mute" style="font-size:12px;margin:12px 0 2px">累計テスト応援額</p><b style="font-size:21px;color:#193c30">¥'+n.toLocaleString('ja-JP')+'</b>'+(next&&lv?'<p class="mute" style="font-size:11px;margin:10px 0 5px">次の称号：'+next.name+'</p><div role="progressbar" aria-label="現在の応援レベル内の進捗" aria-valuenow="'+Math.round(pct)+'" aria-valuemin="0" aria-valuemax="100" style="height:7px;background:#e7ede4;border-radius:8px;overflow:hidden"><div style="height:100%;width:'+pct+'%;background:'+g.color+';border-radius:8px"></div></div><p class="mute" style="font-size:11px;text-align:right;margin:6px 0 0">次のレベルまであと ¥'+(next.min-n).toLocaleString('ja-JP')+'</p>':lv===7?'<p style="font-size:12px;color:#386c8a;margin:8px 0 0">最高レベル</p>':'<p class="mute" style="font-size:12px;margin:8px 0 0">応援のかたちは人それぞれ。推している毎日も大切な思い出です。</p>')+'</div>';
}
function levelChange(m,horse){
 if(!m||m.horse!==horse)return null;
 const before=supportAmount(m.previous_amount),gift=supportAmount(m.order_amount);
 if(before===null||gift===null||!Number.isSafeInteger(before+gift)||gift<=0)return null;
 const from=supportLevel(before),to=supportLevel(before+gift);
 return {from,to,amount:before+gift,count:Number.isInteger(m.previous_count)?m.previous_count+1:null};
}
function supportLevelCelebration(change){
 const g=supportLevels[change.to];
 return '<style>@keyframes umapiLevelRise{0%{opacity:0;transform:translateY(12px) scale(.92)}70%{opacity:1;transform:translateY(0) scale(1.03)}100%{opacity:1;transform:none}}@media(prefers-reduced-motion:reduce){#umapi-level-rise{animation:none!important}}</style><div id="umapi-level-rise" style="animation:umapiLevelRise .7s ease-out both;background:linear-gradient(145deg,#fff8e9,#f3e9cf);border:1px solid #e4d5ae;border-radius:16px;padding:20px 12px;text-align:center;margin:14px 0;color:#765b30"><small style="font-weight:800;letter-spacing:.16em">LEVEL UP!</small><div aria-hidden="true" style="font-size:55px;margin:8px 0">✧ '+g.icon+' ✧</div><div style="font-size:23px;font-weight:800">'+(change.from?'Lv.'+change.from+' → ':'')+'Lv.'+change.to+'</div><b style="font-size:17px">'+g.name+'</b><p style="font-size:12px;margin:8px 0 0">応援の思い出が増えました。ありがとう！</p></div>';
}
async function readSupportMemories(orderId){
 if(!orderId)return memorySummary(await giftRows(window.umapiAccount,accountRequest));
 const data=await accountRequest('/api/posts',{action:'supportMemories',...(orderId?{orderId}:{})});
 if(data.test!==true||!Array.isArray(data.horses)||!Array.isArray(data.recent))throw Error('memories');
 return data;
}
function supportCelebration(root,r){
 const horse=Object.hasOwn(horseNames,r.horse)?horseNames[r.horse]:'推し馬',g=supportGifts[r.gift_kind]||supportGifts.carrot;
 root.innerHTML='<style>@keyframes umapiGiftFloat{0%{transform:translateY(28px) scale(.65);opacity:0}65%{transform:translateY(-8px) scale(1.1);opacity:1}100%{transform:translateY(0) scale(1);opacity:1}}@keyframes umapiGiftSpark{0%{opacity:0;transform:scale(.4)}55%{opacity:1;transform:scale(1.2)}100%{opacity:.85;transform:scale(1)}}#umapi-gift-float{animation:umapiGiftFloat .85s cubic-bezier(.2,.7,.2,1) both}#umapi-gift-sparks{animation:umapiGiftSpark 1.1s ease-out both}@media(prefers-reduced-motion:reduce){#umapi-gift-float,#umapi-gift-sparks{animation:none!important}}</style><section style="background:linear-gradient(150deg,#edf5e9,#fff8e6);border:1px solid #dde8d7;border-radius:20px;text-align:center;padding:22px 12px;margin:14px 0;color:#193c30"><div style="font-size:11px;letter-spacing:.18em;font-weight:800;color:#53735b">GIFT COMPLETE</div><div style="height:126px;display:grid;place-items:center;position:relative;margin:10px auto;max-width:240px"><div style="width:108px;height:108px;display:grid;place-items:center;background:#dbe9d7;border-radius:50%;overflow:hidden;border:3px solid white;box-shadow:0 4px 16px #173c3020">'+memoryHorseArt(r.horse,102)+'</div><span id="umapi-gift-float" aria-hidden="true" style="position:absolute;right:32px;bottom:0;font-size:46px">'+g.icon+'</span><div id="umapi-gift-sparks" aria-hidden="true" style="position:absolute;inset:0;pointer-events:none;color:#bd9850;font-size:22px"><span style="position:absolute;left:12px;top:15px">✦</span><span style="position:absolute;right:12px;top:4px">✧</span><span style="position:absolute;left:24px;bottom:5px">♡</span></div></div><h2 style="font-size:22px;line-height:1.45;margin:8px 0">'+horse+'への応援<br>ありがとう！</h2><p style="font-size:13px;line-height:1.7;margin:8px 0">あなたの応援が、馬の毎日を支える力になります。</p><div style="border-top:1px solid #d8e3d4;padding-top:14px;margin-top:16px"><small style="color:#53735b">'+horse+'への応援回数</small><div id="su-memory-count" style="font-size:30px;font-weight:800;line-height:1.4">確認中…</div><p style="font-size:12px;margin:6px 0 0">推し馬との思い出に記録されました</p></div></section><div id="su-memory-level"></div><p style="font-size:13px;text-align:center">'+giftTitle(r)+'（テスト金額 ¥'+Number(r.amount).toLocaleString('ja-JP')+'）</p>';
}
window.umapiOpenSupportMemories=async function(){
 const a=supportMember();if(!a)return;const ui=supportDialog('推し馬との思い出');if(!ui)return;const {d,q}=ui;
 const live=()=>d.open&&d.isConnected&&window.umapiAccount===a;let busy=false;
 const load=async()=>{if(busy||!live())return;busy=true;q('status').textContent='思い出を読み込み中…';q('body').replaceChildren();
 try{const data=await readSupportMemories();if(!live())return;
 const paid=new Map(data.horses.filter(x=>Object.hasOwn(horseNames,x.horse)&&Number.isInteger(x.support_count)&&x.support_count>0).map(x=>[x.horse,x]));
 const favorites=Array.isArray(a.favorites)?a.favorites.filter(h=>Object.hasOwn(horseNames,h)):[];
 const ids=[...new Set([...favorites,...paid.keys()])];
 const escText=s=>postEscape(String(s??''));
 q('body').innerHTML='<p style="font-size:13px;line-height:1.7;margin:12px 0">大好きな馬と過ごす日々を、あなたの思い出に。応援回数とレベルは決済が完了したテストギフトから馬ごとに集計します。毎月リセットされず、自分だけに表示されます。支援額はファンの価値を決めるものではありません。</p>'+
 (ids.length?ids.map(h=>{const m=paid.get(h),n=m?.support_count||0,days=window.umapiFollowDays?.(h);return '<article style="border:1px solid #dce7dc;background:#f8faf6;border-radius:16px;padding:14px;margin:10px 0"><div style="display:flex;gap:12px;align-items:center"><div style="flex-shrink:0;width:58px;height:58px;border-radius:50%;overflow:hidden;display:grid;place-items:center;background:#e2eee1">'+memoryHorseArt(h,58)+'</div><div><b style="font-size:17px">'+horseNames[h]+'</b><p class="mute" style="font-size:12px;margin:4px 0">推し馬との思い出</p></div></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px;text-align:center"><div style="padding:10px;background:white;border-radius:10px"><small>推して何日目</small><div style="font-size:23px;font-weight:800;color:#346747">'+(days==null?'—':days+'日')+'</div></div><div style="padding:10px;background:white;border-radius:10px"><small>応援した回数</small><div style="font-size:23px;font-weight:800;color:#346747">'+n+'回</div></div></div>' +supportLevelCard(m?m.support_amount:0)+(n?'<div style="margin-top:12px;border-top:1px solid #dce7dc;padding-top:12px"><b style="font-size:14px">♡ はじめての応援記念</b><p style="font-size:12px;margin:5px 0">'+escText(memoryDate(m.first_paid))+'</p><small class="mute">最後の応援：'+escText(memoryDate(m.last_paid))+'</small></div>':'<p class="mute" style="font-size:12px;margin:12px 0 0">一緒に過ごす日々を大切に。</p>')+'</article>';}).join(''):'<p class="mute" style="padding:20px 0;text-align:center">推し馬を登録すると、ここに思い出が増えていきます。</p>')+
 (data.recent.length?'<h3 style="font-size:15px;margin:20px 0 10px">最近の応援の思い出</h3>'+data.recent.filter(r=>Object.hasOwn(horseNames,r.horse)).map(r=>'<div style="display:flex;gap:10px;align-items:center;border-bottom:1px solid #e5e9e6;padding:10px 0"><span aria-hidden="true" style="font-size:23px">'+(supportGifts[r.gift_kind]||supportGifts.carrot).icon+'</span><div><b style="font-size:13px">'+horseNames[r.horse]+'・'+escText(giftTitle(r))+'</b><p class="mute" style="font-size:12px;margin:3px 0">'+escText(memoryDate(r.paid_at))+'</p></div></div>').join('')+'<p class="mute" style="font-size:11px;margin-top:8px">最近20件まで表示。応援回数は全期間の合計です。</p>':'');
 q('status').textContent='';
 }catch{if(live()){q('status').textContent='思い出を取得できませんでした。';const btn=document.createElement('button');btn.type='button';btn.className='btn soft block';btn.textContent='再読み込み';btn.onclick=()=>void load();q('body').append(btn);}}
 finally{busy=false;}
 };await load();
};
async function openSupportResult(id,cancelledReturn=false){
 const a=supportMember();if(!a||!/^[0-9a-f-]{36}$/i.test(id||''))return;
 const ui=supportDialog('テスト支援の結果');if(!ui)return;const {d,q}=ui;const live=()=>d.open&&window.umapiAccount===a;let busy=false;
 const actionButton=(label,action)=>{const b=document.createElement('button');b.type='button';b.className='btn soft block';b.style.marginTop='8px';b.textContent=label;b.onclick=action;q('body').append(b);return b;};
 async function refresh(cancel=false){
  if(!live()||busy)return;busy=true;q('status').textContent=cancel?'Stripeで決済を終了しています…':'Stripeに決済結果を確認中…';q('body').querySelectorAll('button').forEach(b=>b.disabled=true);
  try{const r=await accountRequest('/api/posts',{action:cancel?'supportCancel':'supportVerify',id});if(!live())return;if(r.test!==true)throw Error('support');
   q('body').textContent=(horseNames[r.horse]||'推し馬')+'への'+giftTitle(r)+'（テスト金額 ¥'+Number(r.amount).toLocaleString('ja-JP')+'）';
   q('status').textContent=r.status==='paid'?'テスト決済が完了しました。実際の請求はありません。':r.status==='expired'?'決済は終了しました。支払いはありません。':r.hasSession===false?'決済はまだ確認されていません。同じ注文で再開またはキャンセルできます。':cancelledReturn?'決済画面から戻りました。未払いの場合は再開または終了できます。':'決済は未払い、または確認待ちです。';
   if(r.status==='paid'){
    forgetGiftRows(a);
    q('title').textContent='応援ギフトを届けました';
    supportCelebration(q('body'),r);
    q('body').append(giftEstimate(r.amount),horseUsage(r.horse));
    const count=q('body').querySelector('#su-memory-count');
    void readSupportMemories(id).then(data=>{if(!live()||!count?.isConnected)return;
     const row=data.horses.find(x=>x.horse===r.horse),change=levelChange(data.milestone,r.horse);
     count.textContent=change?.count?change.count+'回目':Number.isInteger(row?.support_count)&&row.support_count>0?row.support_count+'回':'思い出を見る';
     const level=q('body').querySelector('#su-memory-level');if(!level)return;
     let celebrate=Boolean(change&&change.to>change.from);
     if(celebrate){try{const key='umapi.levelSeen.v1.'+id;if(localStorage.getItem(key))celebrate=false;else localStorage.setItem(key,'1');}catch{}}
     if(celebrate)level.innerHTML=supportLevelCelebration(change);
     if(row)level.insertAdjacentHTML('beforeend',supportLevelCard(row.support_amount));
    }).catch(()=>{if(live()&&count?.isConnected)count.textContent='思い出を見る';});
    if(r.gift_version===5)actionButton('アルバムで特典を見る',()=>openGiftInAlbum(d,r,id));
    const memories=actionButton('推し馬との思い出を見る',()=>{closeSupportDialog(d);void window.umapiOpenSupportMemories();});memories.className='btn primary block';
   }
   if(r.status==='pending'){if(r.canPurchase===true)actionButton('同じ注文の決済を再開',async()=>{if(!live()||busy)return;busy=true;q('body').querySelectorAll('button').forEach(b=>b.disabled=true);try{const result=await accountRequest('/api/posts',{action:'supportCreate',id,horse:r.horse,quantity:Number(r.quantity),gift:r.gift_kind||'carrot'});if(!live())return;if(result.test!==true||result.orderId!==id)throw Error('support');if(result.verify!==true)throw Error('support');busy=false;await refresh();return;}catch(e){if(live()){q('status').textContent=e.apiCode==='support_underage'?'18歳未満の方は決済を再開できません。':e.apiCode==='survey_required'?'生年月日の登録が必要です。':'決済を再開できませんでした。結果を再確認してください。';q('body').querySelectorAll('button').forEach(b=>b.disabled=false);}}finally{busy=false;}});
    if(r.canPurchase!==true){const note=document.createElement('p');note.textContent='この注文は再開できません。未払いの場合はキャンセルして新しいテスト支援をお試しください。';note.style.cssText='font-size:13px;line-height:1.6;margin-top:8px';q('body').append(note);}actionButton('この決済をキャンセル',()=>void refresh(true));}
   if(r.status==='pending')actionButton('決済結果を再確認',()=>void refresh());
   actionButton('支援履歴を見る',()=>{closeSupportDialog(d);void window.umapiOpenSupportHistory();});
  }catch{if(live()){q('status').textContent='結果を確認できませんでした。再確認してください。';q('body').querySelectorAll('button').forEach(b=>b.disabled=false);if(!q('body').querySelector('button'))actionButton('決済結果を再確認',()=>void refresh());}}finally{busy=false;}
 }
 await refresh();
}
window.umapiOpenSupportHistory=async function(){
 const a=supportMember();if(!a)return;const ui=supportDialog('テスト支援履歴');if(!ui)return;const {d,q}=ui;q('status').textContent='読み込み中…';
 try{const data=await accountRequest('/api/posts',{action:'supportHistory'});if(!d.open||window.umapiAccount!==a)return;if(data.test!==true||!Array.isArray(data.orders))throw Error('support');q('status').textContent=data.orders.length?'':'テスト支援履歴はまだありません。';
 for(const r of data.orders){const item=document.createElement('div');item.style.cssText='border-bottom:1px solid #e3e9e4;padding:12px 0';const title=document.createElement('b');title.textContent=(horseNames[r.horse]||'推し馬')+' '+giftTitle(r);const detail=document.createElement('p');detail.style.cssText='margin:6px 0;font-size:13px';detail.textContent='¥'+Number(r.amount).toLocaleString('ja-JP')+'（テスト）・'+supportStateLabel(r)+'・'+new Date(r.created_at).toLocaleString('ja-JP');item.append(title,detail);if(r.status==='paid'){
  item.append(giftEstimate(r.amount),horseUsage(r.horse));
  if(r.gift_version===5){
   const view=document.createElement('button');view.type='button';view.className='btn soft block';
   view.textContent='アルバムで特典を見る';view.onclick=()=>openGiftInAlbum(d,r,r.id);item.append(view);
  }
 }if(r.status==='pending'){const button=document.createElement('button');button.className='btn soft sm';button.textContent='決済結果を確認';button.onclick=()=>{closeSupportDialog(d);void openSupportResult(r.id);};item.append(button);}q('body').append(item);}
 }catch{if(d.open)q('status').textContent='履歴を取得できませんでした。';}
};
document.addEventListener('click',e=>{if(e.target.closest?.('#umapi-support-history'))void window.umapiOpenSupportHistory();if(e.target.closest?.('[data-support-memories]'))void window.umapiOpenSupportMemories();});
// Real gift messages inside the original DM tab; account-scoped data, no sample messages.
let dmMount=null;
function clearSupportDM(){
 memberDM.clearList();
 if(!dmMount)return;
 dmMount.abort.abort();for(const url of dmMount.urls)URL.revokeObjectURL(url);
 dmMount=null;
}
const dmDate=value=>{const d=new Date(value);return Number.isFinite(+d)?d.toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'long',day:'numeric'}):'';};
const dmTime=value=>{const d=new Date(value);return Number.isFinite(+d)?d.toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit'}):'';};
function dmHorseAvatar(h,size){
 try{if(typeof avatar==='function'&&typeof H==='function'&&H(h))return avatar(H(h),'',size);}catch{}
 return '<div class="avatar" style="width:'+size+'px;height:'+size+'px;background:#e5ece5;display:grid;place-items:center;flex:none">🐴</div>';
}
function dmThanks(r){
 if(r.gift_kind==='bouquet')return 'にんじんブーケをありがとう！💐 こんなに応援してくれてうれしいな。あなただけのお礼動画も楽しみに待っていてね。';
 if(r.gift_kind==='bunch')return 'にんじんの束をありがとう！応援カードはマイページの思い出アルバムに届いているよ。';
 if(r.gift_kind==='basket')return 'にんじんバスケットをありがとう！🧺 みんなの応援が、僕たちの毎日の生活の力になるよ。';
 return '応援にんじんを'+Number(r.quantity)+'個ありがとう！🥕 ごはんや毎日の生活に大切に使わせてもらうね。';
}
function dmEvents(orders){
 const events=[];
 for(const r of orders){
  if(r.status!=='paid'||!Object.hasOwn(horseNames,r.horse))continue;
  events.push({r,kind:'gift',at:r.paid_at||r.created_at,body:dmThanks(r)});
  if(r.gift_kind==='bouquet'&&r.thanks_sent_at)events.push({r,kind:'video',at:r.thanks_sent_at,body:'お待たせ！ あなただけのお礼動画が届いたよ。いつも応援ありがとう🐴'});
 }
 return events.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||String(a.r.id).localeCompare(String(b.r.id))||a.kind.localeCompare(b.kind));
}
window.umapiSupportDMView=()=>'<div id="umapi-real-dm" class="dm-page"><div class="dm-title"><div><span class="eyebrow">DIRECT MESSAGE</span><h1 class="page">メッセージ</h1></div></div><div class="sec"><p class="mute">読み込み中…</p></div></div>';
function mountSupportDM(root){
 memberDM.sync();
 const node=root.querySelector('#umapi-real-dm'),a=window.umapiAccount;
 if(!node){clearSupportDM();if(a)delete a.dmHorse;return;}
 if(dmMount?.node===node&&dmMount.account===a)return;
 const sameAccount=dmMount?.account===a;clearSupportDM();
 const m={node,account:a,abort:new AbortController(),urls:new Set(),loading:false};dmMount=m;
 const alive=()=>dmMount===m&&node.isConnected&&window.umapiAccount===a&&!m.abort.signal.aborted;
 const shell=()=>'<div class="dm-title"><div><span class="eyebrow">DIRECT MESSAGE</span><h1 class="page">メッセージ</h1></div><button type="button" class="btn soft sm" data-dm-refresh aria-label="メッセージを更新">更新</button></div>';
 if(a?.state!=='member'){node.innerHTML=shell()+'<div class="sec"><p class="mute">'+(a?.state==='guest'?'ログインすると友だちや推し馬のメッセージを確認できます。':a?.state==='error'?'アカウント情報を取得できませんでした。':'アカウントを確認しています…')+'</p>'+(a?.state==='guest'?'<a class="btn primary block" href="/account">ログイン・新規登録</a>':'')+'</div>';return;}
 function tabs(){
  return '<div style="display:flex;gap:4px;background:#eef3ef;border-radius:16px;margin:12px 20px 18px;padding:4px">'+
   [['friends','友だち'],['horse','推し馬']].map(([id,label])=>{
    const active=id===(a.dmSection||'friends');
    return '<button class="btn" type="button" data-dm-section="'+id+'" aria-pressed="'+active+'" style="flex:1;min-height:40px;border-radius:12px;background:'+(active?'white;color:#215d43;box-shadow:0 1px 4px #153c2514':'transparent;color:#607569')+'">'+label+'</button>';
   }).join('')+'</div>';
 }
 function draw(scroll=false){
  if(!alive())return;
  memberDM.clearList();
  for(const url of m.urls)URL.revokeObjectURL(url);m.urls.clear();
  if(a.dmSection!=='horse'){
   node.innerHTML=shell()+tabs()+'<div data-member-inbox></div>';
   memberDM.mount(a,node.querySelector('[data-member-inbox]'));memberDM.badge();
   if(scroll)root.scrollTop=0;
   return;
  }
  const events=dmEvents(a.dmOrders||[]),groups=Object.keys(horseNames).map(h=>({h,events:events.filter(e=>e.r.horse===h)})).filter(g=>g.events.length).sort((x,y)=>Date.parse(y.events.at(-1).at)-Date.parse(x.events.at(-1).at));
  const group=groups.find(g=>g.h===a.dmHorse);
  if(!group){
   const rows=groups.map(g=>{const e=g.events.at(-1);return '<button type="button" data-dm-thread="'+g.h+'" style="display:flex;align-items:center;gap:12px;width:100%;padding:16px 20px;text-align:left;border-bottom:1px solid var(--line);min-width:0">'+dmHorseAvatar(g.h,50)+'<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:5px"><b style="font-size:15px">'+horseNames[g.h]+'</b><span class="chip" style="font-size:9px">公式</span></div><p style="font-size:12px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:5px">'+postEscape(e.kind==='video'?'あなた宛てのお礼動画が届いたよ！':e.body)+'</p></div><small style="font-size:10px;color:var(--mute);flex:none">'+postEscape(dmTime(e.at))+'</small><span aria-hidden="true" style="color:var(--mute)">›</span></button>';}).join('');
   node.innerHTML=shell()+tabs()+'<p style="font-size:12px;color:var(--mute);padding:0 20px 12px">推し馬から届いたお便り</p><div role="status" data-dm-status style="padding:0 20px;color:var(--mute);font-size:11px"></div>'+rows+(!groups.length&&!m.loading?'<div class="sec" style="text-align:center;padding:45px 20px"><div style="font-size:32px;margin-bottom:10px">✉️</div><b>まだメッセージはありません</b><p class="mute" style="font-size:12px;line-height:1.7;margin-top:8px">応援ギフトを贈ると、推し馬からお便りが届きます。</p></div>':'')+'<div class="dm-reply-note">テスト環境 ・ 実際の請求や支援はありません</div>';
   memberDM.badge();if(scroll)root.scrollTop=0;return;
  }
  const h=group.h;let lastDate='';
  const messages=group.events.map(e=>{const date=dmDate(e.at),divider=date!==lastDate?'<div class="dm-date">'+postEscape(date)+'</div>':'';lastDate=date;const r=e.r;
   const video=e.kind==='video'&&/^[0-9a-f-]{36}$/i.test(r.id)?'<div class="dm-video-card"><div data-dm-media style="background:linear-gradient(135deg,#203c30,#41634d);padding:25px 12px;color:white;text-align:center"><button type="button" data-dm-play="'+r.id+'" style="display:block;margin:auto;width:54px;height:54px;border-radius:50%;background:#ffffff30;color:#fff;font-size:22px" aria-label="お礼動画を再生">▶</button><p style="font-size:11px;margin-top:10px">あなただけの動画</p></div><div class="dm-video-caption"><b>💐 特別なお礼動画</b><small>購入者本人限定</small></div><div style="padding:8px 10px"><button type="button" class="btn soft block" data-dm-save="'+r.id+'" style="width:100%;font-size:13px">動画を保存する ↓</button><div data-dm-save-result role="status" style="font-size:11px;color:var(--mute);overflow-wrap:anywhere"></div></div></div>':'';
   const waiting=e.kind==='gift'&&r.gift_kind==='bouquet'&&!r.thanks_sent_at?'<div style="margin:8px 0 0;padding:9px 11px;background:#f4f0e5;border-radius:12px;color:#77613b;font-size:11px">💐 あなた宛ての動画を準備中です</div>':'';
   return divider+'<div class="dm-bubble-row" style="margin-bottom:15px">'+dmHorseAvatar(h,32)+'<div class="dm-bubble-wrap" style="min-width:0"><small>'+horseNames[h]+' 公式アカウント</small><div class="dm-bubble">'+postEscape(e.body)+'</div>'+video+waiting+'<small class="dm-time">'+postEscape(dmTime(e.at))+'</small></div></div>';}).join('');
  node.innerHTML='<div class="dm-thread-head" style="margin-top:0;padding:12px 14px;position:sticky;top:0;z-index:2;background:#fff"><button type="button" data-dm-back aria-label="メッセージ一覧に戻る" style="font-size:23px;width:36px;min-height:44px">‹</button><button type="button" data-act="horse" data-arg="'+h+'" style="display:flex;align-items:center;gap:9px;flex:1;min-width:0;text-align:left">'+dmHorseAvatar(h,42)+'<div class="grow"><b>'+horseNames[h]+'</b><small>推し馬公式アカウント</small></div></button><button class="btn soft sm" type="button" data-dm-refresh aria-label="メッセージを更新">更新</button></div><div role="status" data-dm-status style="padding:0 20px;color:var(--mute);font-size:11px"></div>'+messages+'<div class="dm-reply-note" style="border-top:1px solid var(--line)">推し馬からのお便り専用です<br>テスト環境 ・ 返信機能は未対応</div>';
  if(scroll)requestAnimationFrame(()=>{if(alive())root.scrollTop=root.scrollHeight;});
 }
 function status(s){const el=node.querySelector('[data-dm-status]');if(el)el.textContent=s;}
 async function refresh(){
  if(!alive()||m.loading)return;m.loading=true;status('更新中…');
  try{const data=await accountRequest('/api/posts',{action:'supportHistory',view:'horseDM'});if(!alive())return;if(data.test!==true||!Array.isArray(data.orders))throw Error('dm');if(data.orders.some(r=>r.thanks_sent_at&&!a.dmOrders?.some(old=>old.id===r.id&&old.thanks_sent_at)))forgetGiftRows(a);a.dmOrders=data.orders;if(a.dmSection!=='horse')return;const before=root.scrollTop,nearBottom=root.scrollHeight-root.clientHeight-before<100;m.loading=false;draw(Boolean(a.dmHorse&&nearBottom));}
  catch{if(alive()){m.loading=false;status('取得できませんでした。更新を押して再試行してください。');}}finally{m.loading=false;}
 }
 node.addEventListener('click',async e=>{
  const back=e.target.closest('[data-dm-back]'),thread=e.target.closest('[data-dm-thread]'),refreshButton=e.target.closest('[data-dm-refresh]'),play=e.target.closest('[data-dm-play]'),save=e.target.closest('[data-dm-save]');
  const section=e.target.closest('[data-dm-section]')?.dataset.dmSection;
  if(section){
   if(section===(a.dmSection||'friends'))return;
   a.dmSection=section;delete a.dmHorse;draw(true);
   if(section==='horse')void refresh();
   return;
  }
  if(back){delete a.dmHorse;draw(true);return;}
  if(thread&&Object.hasOwn(horseNames,thread.dataset.dmThread)){a.dmHorse=thread.dataset.dmThread;draw(true);return;}
  if(refreshButton){if(a.dmSection==='horse')void refresh();else void memberDM.refresh();return;}
  if(save){
   if(save.disabled||!alive())return;
   const id=save.dataset.dmSave,order=a.dmOrders?.find(r=>r.id===id&&r.horse===a.dmHorse&&r.status==='paid'&&r.gift_kind==='bouquet'&&r.thanks_sent_at);if(!order)return;
   const result=save.parentElement.querySelector('[data-dm-save-result]');if(!result)return;
   const current=()=>alive()&&save.isConnected&&a.dmHorse===order.horse;
   save.disabled=true;save.textContent='保存を準備中…';result.replaceChildren();
   try{const token=await obtainAccountToken();if(!current())return;const resp=await fetch('/api/posts?supportVideo='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:m.abort.signal});if(!resp.ok||!isPhoneVideoResponse(resp))throw Error('video');const blob=await resp.blob();if(!current())return;if(!blob.size||blob.size>PHONE_VIDEO_MAX)throw Error('video');const ext=blob.type.split(';')[0].toLowerCase()==='video/quicktime'?'mov':'mp4';const filename='umapi-'+order.horse+'-thanks-'+id+'.'+ext;const url=URL.createObjectURL(blob);m.urls.add(url);
    const link=document.createElement('a');link.href=url;link.download=filename;link.className='btn primary block';link.textContent='端末にダウンロード';link.style.cssText='display:block;text-align:center;margin:8px 0';result.append(link);
    if(typeof File==='function'&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'){const file=new File([blob],filename,{type:blob.type});if(navigator.canShare({files:[file]})){const share=document.createElement('button');share.type='button';share.className='btn soft block';share.textContent='共有メニューから保存';share.style.margin='6px 0';share.onclick=async()=>{if(!current())return;try{await navigator.share({files:[file]});}catch(err){if(err?.name!=='AbortError'&&current())status('共有できませんでした。ダウンロードをお試しください。');}};result.append(share);}}
    const hint=document.createElement('small');hint.textContent='スマホでは端末のダウンロード先や共有メニューから保存できます。';result.append(hint);save.hidden=true;save.style.display='none';
   }catch{if(current()){result.textContent='保存の準備ができませんでした。もう一度お試しください。';save.disabled=false;save.textContent='動画を保存する ↓';}}return;
  }
  if(!play||play.disabled||!alive())return;
  const id=play.dataset.dmPlay;if(!a.dmOrders?.some(r=>r.id===id&&r.horse===a.dmHorse&&r.status==='paid'&&r.gift_kind==='bouquet'&&r.thanks_sent_at))return;
  const media=play.closest('[data-dm-media]');play.disabled=true;play.textContent='…';status('動画を読み込み中…');
  try{const token=await obtainAccountToken();if(!alive()||!media.isConnected)return;const resp=await fetch('/api/posts?supportVideo='+encodeURIComponent(id),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:m.abort.signal});if(!resp.ok||!isPhoneVideoResponse(resp))throw Error('video');const blob=await resp.blob();if(!alive()||!media.isConnected||!blob.size||blob.size>PHONE_VIDEO_MAX)throw Error('video');const url=URL.createObjectURL(blob);m.urls.add(url);const v=document.createElement('video');v.controls=true;v.playsInline=true;v.preload='metadata';v.src=url;v.style.cssText='display:block;width:100%;max-height:360px;object-fit:contain;background:#101b15';media.style.padding='0';media.replaceChildren(v);status('');v.play().catch(()=>{});}
  catch{if(alive()&&media.isConnected){status('動画を再生できませんでした。もう一度お試しください。');play.disabled=false;play.textContent='▶';}}
 });
 draw(false);if(a.dmSection==='horse'&&(!sameAccount||!a.dmOrders))void refresh();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dmMount)dmMount.node.querySelectorAll('video').forEach(v=>v.pause());});
async function openManagerSupport(horse,{orderId,waiting=false}={}){
 let lastSent='';
 const a=supportMember();if(!a||!a.managerHorses?.includes(horse))return;const ui=supportDialog(horseNames[horse]+'のテスト支援管理');if(!ui)return;const {d,q}=ui;const live=()=>d.open&&window.umapiAccount===a;let busy=false,loading=false,filter=waiting?'waiting':'all',gift='all',search='';
 // Keep feedback visible even when a long order list is scrolled.
 const status=q('status'),bar=document.createElement('div'),header=d.querySelector('header');
 bar.style.cssText='position:sticky;top:-20px;background:white;z-index:2;padding-top:12px;margin-top:-12px;border-bottom:1px solid #e1e8e3;margin-bottom:10px';
 header.style.marginBottom='0';
 status.style.cssText='color:#286348;font-size:13px;padding:7px 0;overflow-wrap:anywhere';
 d.prepend(bar);bar.append(header,status);
 let focusOrder=Boolean(orderId||waiting);
 function revealOrder(row){
  if(!row)return;
  requestAnimationFrame(()=>{
   if(!live()||!row.isConnected||row.hidden)return;
   d.scrollTop+=row.getBoundingClientRect().top-d.getBoundingClientRect().top-bar.offsetHeight;
  });
 }
 const money=n=>'¥'+Number(n||0).toLocaleString('ja-JP');
 const jst=v=>v?new Date(v).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'日時不明';
 async function load(){if(!live()||busy||loading)return;loading=true;q('status').textContent='読み込み中…';try{const data=await accountRequest('/api/posts',{action:'supportManager',horse,orderId});if(!live())return;if(data.test!==true||!Array.isArray(data.orders)||!data.summary)throw Error('support');
 const body=q('body');body.replaceChildren();const stats=data.summary;
 a.awaiting={...a.awaiting,[horse]:stats.awaiting};paintGiftQueue(a);
 const queue=document.createElement('button');
 queue.type='button';queue.className='btn block';queue.disabled=!stats.awaiting;
 queue.style.cssText='width:100%;padding:12px;border-radius:12px;background:'+(stats.awaiting?'#fff1d6;color:#73430f':'#eaf4ec;color:#286348');
 queue.textContent=stats.awaiting?'お礼動画 未送信 '+stats.awaiting+'件　送信先を見る ›':'お礼動画の未送信はありません';
 body.append(queue);
 const reports=document.createElement('details');
 reports.open=!waiting&&!orderId;
 const overview=document.createElement('summary');
 overview.textContent='支援実績・ギフトの受付設定';
 overview.style.cssText='font-size:14px;font-weight:700;padding:14px 0;cursor:pointer';
 reports.append(overview);body.append(horseUsage(horse,{edit:true}),reports);
 const section=(label,value,detail)=>{const el=document.createElement('div');el.style.cssText='min-width:0;border:1px solid #dfe8e1;border-radius:14px;background:#f7faf7;padding:12px;overflow-wrap:anywhere';const l=document.createElement('div');l.textContent=label;l.style.cssText='font-size:12px;color:#63716a';const v=document.createElement('strong');v.textContent=value;v.style.cssText='font-size:21px;display:block;margin:6px 0';const t=document.createElement('small');t.textContent=detail;el.append(l,v,t);return el;};
 const cards=document.createElement('div');cards.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:16px 0';
 cards.append(section('今月の支援',money(stats.month_amount),Number(stats.month_orders||0)+'件・日本時間'),section('累計支援',money(stats.amount),stats.orders+'件・テスト決済'),section('お礼動画 未送信',Number(stats.awaiting||0)+'件','ブーケ購入者への対応'),section('お礼動画 送信済み',Number(stats.sent||0)+'件','購入者限定'));
 reports.append(cards);
 const distribution=data.distribution;
 if(distribution?.estimate===true&&['month','all'].every(k=>['gross','horse','serviceFee'].every(key=>Number.isSafeInteger(distribution[k]?.[key])))){
  const panel=document.createElement('section');panel.style.cssText='border:1px solid #dfe8e1;border-radius:14px;padding:14px;margin:12px 0';
  const heading=document.createElement('b');heading.textContent='支援実績';panel.append(heading);
  const tabs=document.createElement('div');tabs.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0';const periodButtons={};
  const detail=document.createElement('div');detail.setAttribute('aria-live','polite');let expanded=false;
  function showPeriod(key){const p=distribution[key];for(const [k,b] of Object.entries(periodButtons)){b.className='btn '+(k===key?'primary':'soft');b.setAttribute('aria-pressed',String(k===key));}detail.replaceChildren();
   const main=document.createElement('div');main.style.cssText='border-radius:12px;background:#f1f6f1;padding:14px;margin:8px 0';const label=document.createElement('small');label.textContent=(key==='month'?'今月':'累計')+'の受取予定額（試算）';const value=document.createElement('strong');value.textContent=money(p.horse);value.style.cssText='display:block;font-size:28px;margin:5px 0';const message=document.createElement('small');message.textContent='ファンの皆さまから届いた応援';message.style.color='#63716a';main.append(label,value,message);detail.append(main);
   const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0';
   for(const [name,amount] of [['応援総額',money(p.gross)],['還元率（試算）',distribution.horseRate+'％']]){const tile=document.createElement('div');tile.style.cssText='border:1px solid #dfe8e1;border-radius:10px;padding:11px;min-width:0;overflow-wrap:anywhere';const l=document.createElement('small');l.textContent=name;const v=document.createElement('b');v.style.cssText='display:block;font-size:19px;margin-top:5px';v.textContent=amount;tile.append(l,v);grid.append(tile);}detail.append(grid);
   const disclosure=document.createElement('details');disclosure.open=expanded;disclosure.style.cssText='border:1px solid #dfe8e1;border-radius:10px;padding:10px;margin:10px 0';const title=document.createElement('summary');title.textContent='手数料・受取額の内訳';title.style.cssText='cursor:pointer;font-size:13px;font-weight:700;padding:4px 0';disclosure.append(title);
   for(const [label,amount] of [['支援総額',money(p.gross)],['サービス手数料 '+distribution.serviceFeeRate+'％（決済費用込み）','−'+money(p.serviceFee)],['受取予定額（試算）',money(p.horse)]]){const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 0;border-top:1px solid #edf0ed;font-size:12px';const l=document.createElement('span');l.textContent=label;const v=document.createElement('b');v.style.whiteSpace='nowrap';v.textContent=amount;row.append(l,v);disclosure.append(row);}disclosure.addEventListener('toggle',()=>{expanded=disclosure.open;});detail.append(disclosure);
   const hint=document.createElement('small');hint.style.cssText='display:block;margin-top:9px;color:#63716a;line-height:1.65';hint.textContent='テスト決済のみ・還元率70％／サービス手数料30％で試算しています。決済完了分を注文ごとに円単位で計算し、日本時間の決済確認日で集計します。実際の振込・税金・返金等は未確定です。';detail.append(hint);
  }
  for(const [k,label] of [['month','今月'],['all','累計']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>showPeriod(k);periodButtons[k]=b;tabs.append(b);}panel.append(tabs,detail);showPeriod('month');reports.append(panel);
 }
 const policy=data.policy;
 if(policy&&Object.keys(supportGifts).every(k=>typeof policy[k]?.open==='boolean')){
 const panel=document.createElement('section');panel.style.cssText='border:1px solid #dfe8e1;border-radius:14px;padding:12px;margin:12px 0';
 const ph=document.createElement('b');ph.textContent='ブーケの受付設定（1万円）';panel.append(ph);
 const desc=document.createElement('p');desc.style.cssText='font-size:12px;color:#63716a;line-height:1.6';desc.textContent='この馬の個別お礼動画付きギフトだけを休止できます。300円・1,000円・3,000円は引き続き受け付けます。休止しても、受付済みの注文へのお礼動画は送れます。';panel.append(desc);
 const p=policy.bouquet,row=document.createElement('div');row.style.cssText='border-top:1px solid #e3e9e4;padding:12px 0;display:grid;gap:7px';
 const label=document.createElement('label');label.style.cssText='display:flex;align-items:center;gap:8px;font-size:14px';
 const open=document.createElement('input');open.type='checkbox';open.checked=p.open;label.append(open,document.createTextNode('1万円の新規受付を許可'));
 const limitLabel=document.createElement('label');limitLabel.style.cssText='display:grid;gap:5px;font-size:13px';limitLabel.textContent='月間受付上限（注文数）';
 const limit=document.createElement('input');limit.type='number';limit.min='1';limit.max='10000';limit.step='1';limit.inputMode='numeric';limit.placeholder='上限なし';limit.value=p.limit??'';limit.style.cssText='box-sizing:border-box;width:100%;border:1px solid #dfe8e1;border-radius:10px;padding:9px;font-size:16px';limitLabel.append(limit);
 const used=document.createElement('small');used.textContent='保存済み：今月の受付済み '+p.used+'件 / '+(p.limit===null?'上限なし':p.limit+'件')+' ・ '+(!p.open?'休止中':p.available?'受付中':'上限到達');
 const note=document.createElement('small');note.style.cssText='color:#63716a;line-height:1.6';
 note.textContent='空欄は上限なし。日本時間の注文月で集計します。決済待ちの注文も含み、キャンセルや期限切れが確定すると枠が戻ります。';
 row.append(label,limitLabel,note,used);panel.append(row);
 const save=document.createElement('button');save.type='button';save.className='btn primary block';save.textContent='受付設定を保存';const preview=document.createElement('button');preview.type='button';preview.className='btn soft block';preview.style.marginTop='8px';preview.textContent='保存して購入画面を確認';const feedback=document.createElement('p');feedback.setAttribute('role','status');feedback.setAttribute('data-support-policy-feedback','');feedback.style.cssText='font-size:12px;margin:8px 0;color:#365941';panel.append(save,preview,feedback);
 open.onchange=limit.oninput=()=>{feedback.textContent='未保存の変更があります。保存ボタンを押してください。';};
 async function savePolicy(showPreview){
  if(!live()||busy||loading)return;
  if(!limit.checkValidity()){feedback.textContent='上限は1〜10,000件の整数、または空欄にしてください。';return;}
  const bouquet={open:open.checked,limit:limit.value===''?null:limit.valueAsNumber};
  const settings={carrot:{open:true,limit:null},bunch:{open:true,limit:null},basket:{open:true,limit:null},bouquet};
  busy=true;save.disabled=preview.disabled=open.disabled=limit.disabled=true;feedback.textContent='保存中…';
  try{
   const result=await accountRequest('/api/posts',{action:'supportPolicySave',horse,settings});
   if(!live())return;
   if(result.test!==true||result.policy?.bouquet?.limit!==bouquet.limit||result.policy?.bouquet?.open!==bouquet.open)throw Error('policy');
   const checked=await accountRequest('/api/posts',{action:'supportStatus',horse});
   if(!live())return;
   const received=checked.availability?.bouquet;
   if(!received||(received.reason!=='paused')!==bouquet.open||received.limit!==bouquet.limit||(bouquet.limit!==null&&!Number.isInteger(received.remaining)))throw Error('policy_readback');
   busy=false;
   if(showPreview){closeSupportDialog(d);void window.umapiOpenSupport(horse);return;}
   await load();
   if(live()){
    const saved=q('body').querySelector('[data-support-policy-feedback]');
    if(!saved)return;
    q('status').textContent='受付設定を保存しました。';
    saved.textContent=(!bouquet.open?'1万円の新規受付を休止しました。':!received.available?'今月の受付上限に達しています。':'1万円のギフトを受付中です。')+'ほかの3種類は受付中です。';
   }
  }catch(e){
   if(live())feedback.textContent='保存・購入画面への反映を確認できませんでした。再試行してください。'+(e.message==='policy_readback'?'（購入データ不一致）':'');
  }finally{busy=false;save.disabled=preview.disabled=open.disabled=limit.disabled=false;}
 }
 save.onclick=()=>void savePolicy(false);preview.onclick=()=>void savePolicy(true);reports.append(panel);
 }
 const breakdown=document.createElement('section');breakdown.style.cssText='border:1px solid #dfe8e1;border-radius:14px;padding:12px;margin:12px 0';
 const bh=document.createElement('b');bh.textContent='ギフト別の実績（累計）';breakdown.append(bh);
 for(const [k,g] of Object.entries(supportGifts)){const line=document.createElement('div');line.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid #edf0ed;font-size:13px';const name=document.createElement('span');name.textContent=g.icon+' '+g.name;const num=document.createElement('b');num.textContent=Number(stats[k+'_orders']||0)+'件'+(k==='carrot'?' / '+Number(stats.carrots||0)+'個':'');line.append(name,num);breakdown.append(line);}reports.append(breakdown);
 const note=document.createElement('p');note.style.cssText='font-size:11px;color:#63716a;line-height:1.6';note.textContent='表示金額はテスト決済の総額です。手数料・実際の受取額・振込額ではありません。';reports.append(note);
 const header=document.createElement('div');header.style.cssText='display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:16px';const heading=document.createElement('b');heading.textContent='支援履歴';const refresh=document.createElement('button');refresh.type='button';refresh.className='btn soft';refresh.textContent='更新';refresh.onclick=()=>{if(!busy)void load();};header.append(heading,refresh);body.append(header);
 const controls=document.createElement('div');controls.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0';
 const selector=(label,items,value,change)=>{const el=document.createElement('select');el.setAttribute('aria-label',label);el.style.cssText='width:100%;min-width:0;padding:9px 6px;border:1px solid #dfe8e1;border-radius:10px;background:#fff;font:inherit;font-size:13px';for(const [v,t] of items){const opt=document.createElement('option');opt.value=v;opt.textContent=t;el.append(opt);}el.value=value;el.onchange=()=>change(el.value);return el;};
 const resultInfo=document.createElement('p');resultInfo.style.cssText='font-size:12px;color:#63716a;margin:8px 0';const rows=document.createElement('div');
 function apply(){let n=0;for(const row of rows.children){const ok=(filter==='all'||row.dataset.thanks===filter)&&(gift==='all'||row.dataset.gift===gift)&&(!search||row.dataset.search.includes(search.trim().toLocaleLowerCase('ja-JP')));row.hidden=!ok;row.style.display=ok?'':'none';if(ok)n++;}resultInfo.textContent=n+'件表示 / 取得 '+data.orders.length+'件'+(Number(stats.orders)>data.orders.length?'（最大100件・未送信優先）':'');if(!n)resultInfo.textContent+=' ・該当する支援はありません';}
 controls.append(selector('お礼動画の状態',[['all','すべての状態'],['waiting','動画 未送信'],['sent','動画 送信済み']],filter,v=>{filter=v;apply();}),selector('ギフトの種類',[['all','すべてのギフト'],...Object.entries(supportGifts).map(([k,g])=>[k,g.name])],gift,v=>{gift=v;apply();}));
 const query=document.createElement('input');query.type='search';query.placeholder='名前・ニックネームで検索';query.setAttribute('aria-label','名前・ニックネームで検索');query.value=search;query.style.cssText='grid-column:1/-1;width:100%;box-sizing:border-box;border:1px solid #dfe8e1;border-radius:10px;padding:10px;font:inherit;font-size:16px';query.oninput=()=>{search=query.value;apply();};controls.append(query);body.append(controls,resultInfo,rows);
 queue.onclick=()=>{
  if(busy||loading)return;
  filter='waiting';gift='all';search='';query.value='';
  controls.children[0].value=filter;controls.children[1].value=gift;
  reports.open=false;apply();revealOrder(rows.querySelector('[data-thanks=waiting]:not([hidden])'));
 };
 for(const r of data.orders){const row=document.createElement('section');row.style.cssText='border:1px solid #dfe8e1;border-radius:12px;padding:12px;margin-bottom:8px;overflow-wrap:anywhere';row.dataset.gift=r.gift_kind||'carrot';row.dataset.thanks=r.gift_kind==='bouquet'?(r.thanks_sent_at?'sent':'waiting'):'none';row.dataset.search=[r.supporter,r.gift_nick].join(' ').toLocaleLowerCase('ja-JP');const title=document.createElement('b');title.textContent=r.supporter+' さん';const detail=document.createElement('p');detail.textContent=giftTitle(r)+'・¥'+Number(r.amount).toLocaleString('ja-JP')+'・'+jst(r.paid_at);row.append(title,detail);
 if(r.gift_nick||r.gift_message){
  const note=document.createElement('p');note.style.cssText='padding:10px;margin:8px 0;background:#f3f6ed;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:10px;font-size:13px';
  note.textContent=[r.gift_nick?((r.gift_kind==='bouquet'?'動画で呼ぶ名前　':'ニックネーム　')+r.gift_nick):'',r.gift_message].filter(Boolean).join('\n');
  row.append(note);
 }
 if(r.id===orderId){
  row.style.border='2px solid #33815c';row.style.background='#f6fcf7';
  const label=document.createElement('div');label.textContent='通知から開いたギフト';
  label.style.cssText='font-size:12px;color:#286348;margin-bottom:6px;font-weight:bold';row.prepend(label);
 }
 if(r.gift_kind!=='bouquet'){
  const auto=document.createElement('small');auto.textContent='お礼は自動DMで表示されます。個別動画は不要です。';row.append(auto);
 }
 if(r.gift_kind==='bouquet'){const note=document.createElement('p');note.textContent=r.thanks_sent_at?'個別動画：送信済み ・ '+jst(r.thanks_sent_at):'個別動画：未送信（購入者限定）';note.style.cssText='padding:8px;border-radius:8px;font-size:12px;font-weight:700;background:'+(r.thanks_sent_at?'#eef5ee':'#fff4d9')+';color:'+(r.thanks_sent_at?'#365941':'#69451c');row.append(note);if(!r.thanks_sent_at&&!data.videoEnabled){const msg=document.createElement('p');msg.textContent='現在、動画送信は利用できません。';row.append(msg);}if(!r.thanks_sent_at&&data.videoEnabled){const file=document.createElement('input');file.type='file';file.accept='video/mp4,video/quicktime,.mp4,.mov';file.style.maxWidth='100%';const button=document.createElement('button');button.className='btn primary block';button.textContent='個別お礼動画を送る';button.style.marginTop='8px';button.onclick=async()=>{if(busy||loading||!live())return;const f=file.files?.[0],type=phoneVideoType(f);if(!f||!type||!f.size||f.size>PHONE_VIDEO_MAX){q('status').textContent='100MB以下のMP4またはMOVを選択してください。';return;}if(!confirm(horseNames[horse]+'へのブーケ（'+jst(r.paid_at)+'）のお礼として、'+r.supporter+'さんだけにこの動画を送りますか？'))return;busy=true;button.disabled=true;file.disabled=true;q('status').textContent='動画を準備中…';try{const ticket=await accountRequest('/api/posts',{action:'supportReserveVideo',id:r.id,size:f.size,contentType:type,managedHorse:horse});if(!ticket.uploaded){if(typeof ticket.pathname!=='string'||!ticket.pathname.startsWith('demo/private-thanks/')||typeof ticket.token!=='string')throw Error('ticket');await putVideo(ticket.pathname,f,{access:'private',token:ticket.token,contentType:type,multipart:f.size>10000000,onUploadProgress:p=>{if(live())q('status').textContent='動画を送信中… '+Math.round(p.percentage)+'%';}});}
 if(!live())return;
 if(ticket.uploaded&&!confirm('この注文には前回アップロード済みの動画があります。前回の動画を送信しますか？')){status.textContent='送信を中止しました。';return;}
 const result=await accountRequest('/api/posts',{action:'supportSendVideo',id:r.id,horse});
 if(!result.sent)throw Error('send');
 lastSent=r.supporter+'さんへのお礼動画は送信済みです。';
 busy=false;button.textContent='送信済み';file.remove();note.textContent=lastSent;
 if(live()){
  if(a.noticeTask)await a.noticeTask;
  if(!live())return;
  void refreshNotifications(a);
  d.scrollTop=0;await load();
 }
 }catch(err){
  if(live())status.textContent=err.apiCode==='video_limit'?'動画の保存上限、またはほかの担当者の作業状況を確認してください。':'送信を確認できませんでした。更新して送信状況を確認してください。';
 }finally{busy=false;if(file.isConnected){button.disabled=false;file.disabled=false;}}};const hint=document.createElement('p');hint.textContent='① 動画を選択（MP4 / MOV） → ② 送信';hint.style.cssText='font-size:12px;color:#63716a;margin:8px 0';row.append(hint,file,button);}}
 rows.append(row);}
 apply();
 if(focusOrder){
  if(orderId&&data.orders[0]?.id===orderId)revealOrder(rows.firstElementChild);
  else if(waiting)revealOrder(rows.querySelector('[data-thanks=waiting]:not([hidden])'));
  focusOrder=false;
 }
 status.textContent=lastSent||(orderId&&!data.orders.some(r=>r.id===orderId)?'該当のギフトが見つかりません。':data.orders.length?'決済完了分のみ表示 ・ 未送信は古い順':'まだ完了した応援はありません。');
 lastSent='';
 }catch(err){
  if(live()){
   if(err.message.startsWith('F403'))q('body').replaceChildren();
   status.textContent=lastSent+'支援管理を読み込めませんでした。閉じて再度お試しください。';
  }
 }finally{loading=false;}}
 d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});q('close').onclick=()=>{if(!busy)closeSupportDialog(d);};await load();
}
function resumeSupportReturn(a){
 if(window.umapiAccount!==a||a?.state!=='member')return;const u=new URL(location.href),id=u.searchParams.get('support_order');if(!id)return;
 const cancelled=u.searchParams.get('support_result')==='cancel';u.searchParams.delete('support_order');u.searchParams.delete('support_result');history.replaceState(null,'',u.href);void openSupportResult(id,cancelled);
}
async function favoritesRequest(body){const data=await accountRequest('/api/favorites',body);if(!Array.isArray(data.favorites))throw Error('favorites');return data;}
async function profileRequest(body){const data=await accountRequest('/api/profile',body);if(typeof data.profile?.bio!=='string'||typeof data.profile?.photo!=='string')throw Error('profile');return data.profile;}
const safePhoto=value=>typeof value==='string'&&value.length<=180000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
window.umapiProfilePhoto=()=>safePhoto(window.umapiAccount?.profile?.photo);
async function finishHorseGuide(a){
 if(!a.guidePending||window.umapiAccount!==a)return;
 const key='umapi.guide.done.'+a.user.id;
 try{localStorage.setItem(key,'1');}catch{}
 try{
  const result=await accountRequest('/api/posts',{action:'finishHorseGuide'});
  if(result.finished){a.guidePending=false;try{localStorage.removeItem(key);}catch{}}
 }catch{} // A local completion is retried on the next normal visit.
}
function startHorseGuide(a){
 if(a?.state!=='member'||window.umapiAccount!==a)return;
 openHorseGuide({
  account:a,accountCurrent:()=>window.umapiAccount===a,request:accountRequest,photo:postPhoto,escape:postEscape,
  reels:async()=>{
   if(!Array.isArray(a.managerMedia)||a.managerMediaError)await loadManagerMedia(a);
   if(a.managerMediaError)throw Error('media');
   return reelRows(a);
  },
  play:(video,row,mode,signal,current,status)=>{
   if(mode==='reels')video.addEventListener('playing',()=>{if(current()&&!document.hidden)behaviorRecord(a,'reel',row.id);},{once:true});
   return attachDialogVideo(video,row.id,a,signal,current,status);
  },
  save:async horseId=>{
   if(saving||window.umapiAccount!==a)throw Error('busy');
   saving=true;
   try{
    const data=await favoritesRequest({horseId,saved:true});
    if(window.umapiAccount!==a||!data.favorites.includes(horseId))throw Error('save');
    a.favorites=data.favorites;a.followedAt=data.followedAt||{};a.favoriteMessage='保存しました。';
    if(typeof render==='function')render();
   }finally{saving=false;}
  },
  finish:()=>void finishHorseGuide(a),
  home:()=>document.querySelector('#tabbar [data-arg="home"]')?.click(),
  gift:horseId=>void window.umapiOpenSupport(horseId)
 });
}
document.addEventListener('click',e=>{
 if(e.target.closest?.('[data-horse-guide]'))startHorseGuide(window.umapiAccount);
});
window.umapiToggleFavorite=async function(horseId){
 const a=window.umapiAccount;
 if(saving)return;
 if(a.state==='guest'){location.href='/account';return;}
 if(a.state!=='member'||!Array.isArray(a.favorites)){if(typeof toast==='function')toast('推し馬の情報を取得できません。再読み込みしてください。');return;}
 if(!['solaris','dorado','meisa'].includes(horseId))return;
 const desired=!a.favorites.includes(horseId);
 if(!desired&&!window.confirm('推し馬の登録を解除しますか？ 再登録すると応援日数は1日目からになります。'))return;
 saving=true;a.favoriteMessage='保存しています…';if(typeof toast==='function')toast('保存しています…');
 try{const data=await favoritesRequest({horseId,saved:desired});a.favorites=data.favorites;a.followedAt=data.followedAt||{};a.favoriteMessage='保存しました。';if(typeof toast==='function')toast(desired?'推し馬に登録しました':'推し馬の登録を解除しました');}catch{a.favoriteMessage='保存できませんでした。再読み込みして確認してください。';if(typeof toast==='function')toast('保存できませんでした。再試行してください。');}finally{saving=false;if(window.umapiAccount===a&&typeof render==='function')render();}
};
async function syncAccount(){
  try{
    const pending=window.umapiOpening;
    delete window.umapiOpening;
    const opening=await pending;
    const {authUrl,data,jwt}=opening||await window.umapiStartSession();
    if(!authUrl)throw Error('config');
    if(authBase!==authUrl)client=null;
    authBase=authUrl;
    const result=data===undefined?await (await accountClient()).getSession():{data};
    if(result.error)throw Error('session');
    const user=result.data?.user;
    let startupToken=user?.emailVerified?(isAccountToken(jwt)?Promise.resolve(jwt):obtainAccountToken(true)):null;
    let videoUntil=0,initialFeed,showGuide=false;
    const params=new URL(location.href).searchParams;
    let directLink=params.has('reel')||params.has('support_order');
    try{directLink||=!!sessionStorage.getItem('umapiSharedReel');}catch{}
    if(user?.emailVerified){
      const {leads,candidates}=homeHistory({user});
      const body={action:'legalStatus',bootstrap:true,includeHome:true,cover:{leads,candidates}};
      let legal;
      try{legal=await accountRequest('/api/posts',body,startupToken);}
      catch(e){
        if(!isAccountToken(jwt)||e.status!==401)throw e;
        startupToken=obtainAccountToken(true);
        legal=await accountRequest('/api/posts',body,startupToken);
      }
      if(typeof legal.accepted!=='boolean')throw Error('legal_status');
      if(legal.invited===false||!legal.accepted){location.replace('/account');return;}
      videoUntil=legal.videoUntil;showGuide=legal.showHorseGuide===true;
      if(Array.isArray(legal.feed?.posts))initialFeed=legal.feed;
      const survey=typeof legal.complete==='boolean'?legal:await accountRequest('/api/posts',{action:'surveyStatus'},startupToken);
      if(typeof survey.complete!=='boolean')throw Error('survey_status');
      if(!survey.complete){location.replace('/account');return;}
    }
    document.getElementById('umapi-gift-window')?.remove();
    document.getElementById('horse-guide')?.close();
    window.umapiAccount=user?.emailVerified?{state:'member',user:{name:String(user.name||''),id:String(user.id||'')}}:{state:'guest'};
    const a=window.umapiAccount;
    if(a.state==='member'&&Number.isFinite(videoUntil)&&videoUntil>Date.now()){
      videoSession={account:a,expiresAt:videoUntil,pending:null,retryAfter:0};
    }
    if(!initialFeed&&typeof render==='function')render();
    if(a.state==='member'){
      // Reuse the verified startup token for the initial feed and profile checks.
      tokenPending=startupToken;
      behaviorRecord(a,null,null,startupToken);
      startupToken.finally(()=>{if(tokenPending===startupToken)tokenPending=null;}).catch(()=>{});
      const show=()=>{if(window.umapiAccount===a&&typeof render==='function')render();};
      const feed=getPosts(undefined,true,startupToken,undefined,initialFeed).then(posts=>{
        if(window.umapiAccount!==a||Array.isArray(a.posts))return;
        installHomePage(a,posts,startupToken);
        show();
      }).catch(()=>{if(window.umapiAccount===a){a.postsError=true;show();}});
      const details=Promise.allSettled([
        favoritesRequest().then(data=>{if(!a.favorites){a.favorites=data.favorites;a.followedAt=data.followedAt||{};}}).catch(()=>{if(!a.favorites)a.favoriteMessage='推し馬を取得できませんでした。再読み込みしてください。';}),
        profileRequest().then(data=>{a.profile=data;}).catch(()=>{a.profileError=true;})
      ]).then(show);
      void refreshNotifications(a,startupToken);
      void loadManagerMedia(a,startupToken).then(()=>resumeSharedReel(a));
      resumeSupportReturn(a);
      if(showGuide&&!directLink){
        a.guidePending=true;
        let seen=false;
        try{seen=localStorage.getItem('umapi.guide.done.'+a.user.id)==='1';}catch{}
        if(seen)void finishHorseGuide(a);
        else if(!document.querySelector('dialog[open]'))startHorseGuide(a);
      }
      await Promise.allSettled([feed,details]);
      return;
    }
  }catch{window.umapiAccount={state:'error'};}
  if(typeof render==='function')render();
}
window.umapiFollowDays=function(id,now=Date.now()){
 const value=window.umapiAccount?.followedAt?.[id];
 if(!value)return null;
 const start=Date.parse(value);if(!Number.isFinite(start))return null;
 const day=t=>Math.floor((t+9*3600000)/86400000);
 return Math.max(1,day(now)-day(start)+1);
};
let lastDay=Math.floor((Date.now()+9*3600000)/86400000);
function refreshDay(){const day=Math.floor((Date.now()+9*3600000)/86400000);if(day!==lastDay){lastDay=day;if(typeof render==='function')render();}}
setInterval(refreshDay,30000);
window.addEventListener('focus',refreshDay);

window.umapiEditProfile=async function(){
 const a=window.umapiAccount;
 if(a.state!=='member'||document.getElementById('umapi-profile-dialog'))return;
 if(!a.profile){try{a.profile=await profileRequest();}catch{alert('プロフィールを取得できませんでした。再読み込みしてください。');return;}}
 const dialog=document.createElement('dialog');
 dialog.id='umapi-profile-dialog';
 dialog.style.cssText='width:min(390px,calc(100% - 32px));max-height:85dvh;overflow:auto;border:0;border-radius:20px;padding:22px;background:#fafbf8;color:#193c30;box-sizing:border-box;font:inherit;box-shadow:0 12px 50px #0005';
 dialog.innerHTML='<form style="display:grid;gap:12px"><h2 style="margin:0">プロフィールを編集</h2><div style="text-align:center"><img id="up-preview" alt="プロフィール写真" style="width:84px;height:84px;object-fit:cover;border-radius:50%;background:#e4eee8" hidden><div id="up-placeholder" style="font-size:36px">🐴</div></div><label for="up-file">プロフィール写真を選択</label><input id="up-file" type="file" accept="image/jpeg,image/png,image/webp" style="max-width:100%"><button type="button" id="up-remove" class="btn soft">写真を削除</button><label for="up-name">ニックネーム</label><input id="up-name" autocomplete="nickname" required maxlength="80" style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #a6b8ac;border-radius:8px;font:inherit"><label for="up-bio">自己紹介（150文字まで）</label><textarea id="up-bio" rows="4" maxlength="150" placeholder="好きな馬や推し活について…" style="width:100%;box-sizing:border-box;padding:12px;border:1px solid #a6b8ac;border-radius:8px;font:inherit"></textarea><p id="up-status" role="status" style="margin:0;font-size:13px"></p><button class="btn primary" type="submit">保存する</button><button class="btn soft" type="button" id="up-cancel">キャンセル</button></form>';
 document.body.append(dialog);
 const q=id=>dialog.querySelector('#up-'+id);
 const form=dialog.querySelector('form');let photo=safePhoto(a.profile.photo),busy=false,processing=false;
 const preview=()=>{q('preview').hidden=!photo;q('placeholder').hidden=!!photo;if(photo)q('preview').src=photo;else q('preview').removeAttribute('src');};
 const controls=()=>{for(const el of form.elements)el.disabled=busy||processing;};
 q('name').value=a.user.name;q('bio').value=a.profile.bio;preview();
 q('remove').onclick=()=>{photo='';q('file').value='';preview();};
 q('file').onchange=async()=>{const file=q('file').files[0];if(!file)return;processing=true;controls();q('status').textContent='写真を準備しています…';let url;try{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('image');
 url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();
 if(!img.width||!img.height)throw Error('image');
 const canvas=document.createElement('canvas');canvas.width=canvas.height=320;const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,320,320);const side=Math.min(img.width,img.height);ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,320,320);
 const next=canvas.toDataURL('image/jpeg',0.78);if(!safePhoto(next))throw Error('image');photo=next;preview();q('status').textContent='';
 }catch{q('status').textContent='JPEG・PNG・WebPの15MB以下の写真を選択してください。';}finally{if(url)URL.revokeObjectURL(url);processing=false;controls();}};
 q('cancel').onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{if(busy||processing)e.preventDefault();});
 dialog.addEventListener('close',()=>dialog.remove());
 form.onsubmit=async e=>{e.preventDefault();if(busy||processing)return;const name=q('name').value.trim(),bio=q('bio').value.trim();if(!name||name.length>80||bio.length>150){q('status').textContent='入力内容を確認してください。';return;}busy=true;controls();q('status').textContent='保存しています…';
 try{
 if(name!==a.user.name){const result=await (await accountClient()).updateUser({name});if(result.error)throw Error('name');a.user.name=name;}
 a.profile=await profileRequest({bio,photo});a.profileError=false;dialog.close();if(typeof toast==='function')toast('プロフィールを保存しました');
 }catch{q('status').textContent='一部または全部を保存できませんでした。再試行してください。';}finally{busy=false;controls();if(typeof render==='function')render();}
 };
 dialog.showModal();
};
document.addEventListener('click',e=>{if(e.target.closest?.('#umapi-edit-profile'))window.umapiEditProfile();});


let postBusy=false;
const pendingLikes=new Set(),pendingReposts=new Set();
const savingReactions=()=>pendingLikes.size>0||pendingReposts.size>0;
const postPhoto=value=>typeof value==='string'&&value.length<=350000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
async function getPosts(body,compact=false,startupToken,pin=body?.id,initialFeed){const a=window.umapiAccount;const data=initialFeed??await accountRequest('/api/posts'+(compact?'?compact=1&home=1':''),body,startupToken);if(!Array.isArray(data.posts))throw Error('posts');if(body?.action==='create'&&data.createdId!==body.id)throw Error('保存確認');if(body?.action==='edit'&&data.editedId!==body.id)throw Error('編集保存確認');if(window.umapiAccount===a){a.daily=Array.isArray(data.daily)?data.daily:[];a.videoEnabled=data.videoEnabled===true;a.managerHorses=Array.isArray(data.managerHorses)?data.managerHorses.filter(h=>Object.hasOwn(horseNames,h)):[];a.platformOwner=data.platformOwner===true;}
 if(!compact)return data.posts;
 if(!body&&!initialFeed)reuseHomePhotos(data.posts,a.posts);
 const history=homeHistory(a);
 const queue=homeQueue(data,initialFeed?.coverId||pin,history),cards=queue.take(a.seenPosts);
 queue.turn=history.turn;
 queue.candidates=data.posts.map(p=>p.id);
 // If there is only one cover, alternate it with clearly marked archive photos.
 queue.intro=!horseMedia(cards[0])||(!history.intro&&history.leads[0]===cards[0]?.id);
 homeQueues.set(cards,queue);
 return cards;
}
let seenObserver;
function observeHomePosts(root){
 seenObserver?.disconnect();
 const a=window.umapiAccount;
 if(a?.state!=='member'||!window.IntersectionObserver)return;
 const seen=a.seenPosts||=new Set();
 const observer=seenObserver=new IntersectionObserver(entries=>{
  if(document.hidden||seenObserver!==observer||a!==window.umapiAccount)return;
  for(const e of entries)if(e.target.isConnected&&e.intersectionRatio>=0.5){
   seen.add(e.target.dataset.homePost);
   if(seen.size>200)seen.delete(seen.values().next().value);
   observer.unobserve(e.target);
  }
 },{root,threshold:0.5});
 for(const post of root.querySelectorAll('[data-home-post]'))observer.observe(post);
}
const photoStyle='display:block;width:100%;max-height:420px;object-fit:contain;border-radius:12px;margin-top:10px';
function managedPostLabel(p){return Object.hasOwn(horseNames,p.managed_horse)?'<span style="display:inline-block;margin-left:6px;padding:3px 7px;border-radius:8px;background:#e2eee5;color:#245f43;font-size:11px;font-weight:700">'+horseNames[p.managed_horse]+' 管理者'+(p.activity_report?' ・ 応援活動報告':'')+'</span>':'';}
// Manager media lists carry metadata only. Fetch the private media on explicit playback.
function storyActive(p,now=Date.now()){return Number.isFinite(Date.parse(p?.story_until))&&Date.parse(p.story_until)>now;}
function managerMediaRows(a){return Array.isArray(a?.managerMedia)?a.managerMedia:[];}
function managerStoryRows(a,horse){return managerMediaRows(a).filter(p=>p.managed_horse===horse&&storyActive(p)&&(p.has_photo||p.has_video)).sort((x,y)=>Date.parse(x.story_until)-Date.parse(y.story_until));}
window.umapiHasStory=horse=>managerStoryRows(window.umapiAccount,horse).length>0;
async function loadManagerMedia(a,startupToken){
 if(a?.state!=='member'||window.umapiAccount!==a)return false;
 if(a.managerMediaPending)return a.managerMediaPending;
 const pending=(async()=>{try{
  const revision=a.reactionRevision||0;const data=await accountRequest('/api/posts?managerMedia=1',undefined,startupToken);
  if(window.umapiAccount!==a)return false;
  if(!Array.isArray(data.media))throw Error('media');
  const rows=data.media.filter(p=>/^[0-9a-f-]{36}$/i.test(p.id)&&Object.hasOwn(horseNames,p.managed_horse));
  const metadata=items=>(items||[]).map(({likes,liked,comments,...p})=>p);
  const changed=JSON.stringify(metadata(a.managerMedia))!==JSON.stringify(metadata(rows))||a.managerMediaError;
  if(revision!==(a.reactionRevision||0)||pendingLikes.size){for(const p of rows){const old=managerMediaRows(a).find(x=>x.id===p.id);if(old)for(const k of ['likes','liked','comments'])p[k]=old[k];}}
  a.managerMedia=rows;a.managerMediaError=false;for(const p of rows){for(const copy of allReactionPosts(a))if(copy.id===p.id&&copy!==p)Object.assign(copy,{likes:p.likes,liked:p.liked,comments:p.comments});}
  if(changed&&typeof render==='function')render();else for(const p of rows){paintReaction(p,'like');paintReaction(p,'comments');}
  return true;
 }catch{if(window.umapiAccount===a){a.managerMediaError=true;if(typeof render==='function')render();}return false;}})();
 a.managerMediaPending=pending;try{return await pending;}finally{if(a.managerMediaPending===pending)a.managerMediaPending=null;}
}
function refreshManagerMedia(){const a=window.umapiAccount;if(a?.state==='member'&&!document.hidden)void loadManagerMedia(a);}
window.addEventListener('focus',refreshManagerMedia);setInterval(refreshManagerMedia,60000);
// Hold the actual media element: replacing its src would discard a partial range download.
// A staged video is never played or counted as viewed. No persistent media cache.
const staged=new Map();
function releaseStream(v){
 v.pause();
 if(v.hasAttribute('src')){v.removeAttribute('src');v.load();}
}
function dropStream(id){
 const item=staged.get(id);
 if(item){clearTimeout(item.timer);staged.delete(id);releaseStream(item.video);}
}
function keepStream(a,id,v){
 v.pause();
 if(!id||v.error||window.umapiAccount!==a||document.hidden||v.getAttribute('src')!==streamVideoUrl(id)){
  releaseStream(v);return;
 }
 dropStream(id);
 while(staged.size>=2)dropStream(staged.keys().next().value);
 staged.set(id,{account:a,video:v,timer:setTimeout(()=>dropStream(id),45000)});
}
function takeStream(a,id){
 const item=staged.get(id);
 if(!item)return;
 if(item.account!==a||item.video.error||document.hidden){dropStream(id);return;}
 clearTimeout(item.timer);staged.delete(id);
 return item.video;
}
function allowWarm(){
 const c=navigator.connection;
 return !document.hidden&&!c?.saveData&&!['slow-2g','2g','3g'].includes(c?.effectiveType);
}
async function warmReel(a,row,current){
 if(!row||!allowWarm()||staged.has(row.id)||!current())return;
 try{await prepareVideoSession(a);}catch{return;}
 if(a!==window.umapiAccount||!allowWarm()||staged.has(row.id)||!current())return;
 const v=document.createElement('video');
 v.muted=true;v.playsInline=true;
 v.preload=Number(row.video_bytes)>0&&Number(row.video_bytes)<=20000000?'auto':'metadata';
 v.src=streamVideoUrl(row.id);
 keepStream(a,row.id,v);
}
function clearStaged(){for(const id of staged.keys())dropStream(id);}
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearStaged();});
window.addEventListener('pagehide',clearStaged);
function reelRows(a){
 return managerMediaRows(a).filter(p=>p.reel_at&&p.has_video).sort((x,y)=>Date.parse(y.reel_at)-Date.parse(x.reel_at));
}

window.umapiReelsView=function(){
 const a=window.umapiAccount;
 let h='<div class="sec" style="background:#fff"><h1 class="page">馬のリール</h1>';
 if(a?.state==='loading')return h+'<p>読み込み中…</p></div>';
 if(a?.state!=='member')return h+'<a class="btn primary" href="/account">ログインして見る</a></div>';
 const rows=reelRows(a);
 if(!Array.isArray(a.managerMedia)||a.managerMediaError)return h+'<p class="mute">'+(a.managerMediaError?'動画一覧を取得できませんでした。':'読み込み中…')+'</p><button type="button" id="umapi-media-refresh" class="btn soft sm">更新</button></div>';
 if(!rows.length)return h+'<p class="mute">まだ管理者のリール投稿はありません。</p><button type="button" id="umapi-media-refresh" class="btn soft sm">更新</button></div>';
 return '<style>#umapi-reel-feed{width:100%;height:100%;overflow-y:auto;overscroll-behavior-y:contain;scroll-snap-type:y mandatory;scrollbar-width:none;background:#111;color:#fff;touch-action:pan-y}#umapi-reel-feed::-webkit-scrollbar{display:none}#umapi-reel-feed .reel-slide{height:100%;min-height:0;position:relative;scroll-snap-align:start;scroll-snap-stop:always;overflow:hidden;background:#111;isolation:isolate}#umapi-reel-feed video{display:block;width:100%;height:100%;object-fit:contain;background:#111;pointer-events:none}#umapi-reel-feed .reel-poster{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#111;pointer-events:none;z-index:1}#umapi-reel-feed .reel-overlay{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;justify-content:space-between;pointer-events:none;background:linear-gradient(180deg,#0008,transparent 22%,transparent 60%,#000b)}#umapi-reel-feed button{pointer-events:auto;color:#fff;background:#0008;border:1px solid #ffffff50;border-radius:999px;padding:9px 13px;font:inherit;cursor:pointer;min-height:40px}#umapi-reel-feed .reel-caption{padding:12px 16px 20px;max-width:100%;text-shadow:0 1px 4px #000}#umapi-reel-feed .reel-text{white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:13px;margin:8px 0}#umapi-reel-feed [hidden]{display:none!important}</style><div id="umapi-reel-feed" aria-label="リール動画・上下にスワイプ" tabindex="0">'+rows.map((p,i)=>'<article class="reel-slide" data-reel-id="'+p.id+'"><img class="reel-poster" alt="" hidden><video playsinline webkit-playsinline preload="none" aria-label="'+horseNames[p.managed_horse]+'の動画"></video><div class="reel-overlay"><header style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px"><b style="font-size:19px">リール</b><button type="button" data-liked-posts style="font-size:12px">いいね履歴</button></header><div style="display:grid;place-items:center"><span data-reel-status role="status" style="background:#0009;border-radius:10px;padding:8px 12px">読み込み中…</span><button type="button" data-reel-retry hidden>再試行</button></div><div class="reel-caption"><div style="display:flex;justify-content:flex-end;margin-bottom:8px"><div class="reel-actions" style="display:grid;gap:6px;justify-items:center;pointer-events:auto">'+reelReactionButtons(p)+'</div></div><div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px"><button type="button" data-reel-toggle aria-label="再生・一時停止">一時停止</button><button type="button" data-reel-sound aria-label="音声切替">音声オフ</button></div><button type="button" data-act="horse" data-arg="'+p.managed_horse+'" style="font-weight:700">'+horseNames[p.managed_horse]+' ・ 管理者</button><p class="reel-text">'+postEscape(p.body)+'</p><small style="opacity:.85">上にスワイプで次の動画'+(i===rows.length-1?' ・ 最後の動画':'')+'</small></div></div></article>').join('')+'</div>';
};
let activeReels=null;
function mountReels(app){
 const root=app.querySelector('#umapi-reel-feed');
 const previous=activeReels;const resume=previous&&root&&previous.account===window.umapiAccount?previous.snapshot():null;
 previous?.dispose();activeReels=null;if(!root)return;
 const account=window.umapiAccount,slides=Array.from(root.querySelectorAll('[data-reel-id]')),cache=new Map();
 if(!slides.length)return;
 const rows=new Map(managerMediaRows(account).map(p=>[p.id,p])),REUSE_MS=60000;
 let player=document.createElement('video'),bindings;
 const labels=slides.map(slide=>slide.querySelector('video').getAttribute('aria-label'));
 for(const slide of slides)slide.querySelector('video').remove();
 let active=-1,disposed=false,muted=resume?.muted??false,userPaused=false,frame=0,tokenTask=null,revision=0;const failed=new Set(),fullOnly=new Set();
 const alive=()=>!disposed&&root.isConnected&&window.umapiAccount===account;
 // Keep completed data only during a render of the same account and currently visible reel list.
 for(const item of resume?.files||[]){const i=slides.findIndex(slide=>slide.dataset.reelId===item.id);if(i>=0&&Date.now()-item.loadedAt<REUSE_MS)cache.set(i,{abort:new AbortController(),url:URL.createObjectURL(item.file),file:item.file,loadedAt:item.loadedAt});}
 let restore=resume?.id?resume:null;
 const vid=()=>player;
 const posterImg=i=>slides[i]?.querySelector('.reel-poster');
 function paintPoster(i){const img=posterImg(i);if(!img)return;const p=cachedVideoPoster(account,slides[i].dataset.reelId);if(p){img.src=p;img.hidden=i===active&&player.readyState>=2&&player.getAttribute('src')===cache.get(i)?.url;}else img.hidden=true;}
 function refreshPosters(i){const indices=[i,i+1,i-1].filter(j=>j>=0&&j<slides.length);for(const j of indices)paintPoster(j);void loadVideoPosters(account,indices.map(j=>slides[j].dataset.reelId)).then(()=>{if(alive())for(const j of indices)paintPoster(j);});}
 const el=(i,k)=>slides[i]?.querySelector('[data-reel-'+k+']');
 const setStatus=(i,message,retry=false)=>{const status=el(i,'status'),button=el(i,'retry');if(status){status.textContent=message;status.hidden=!message;}if(button)button.hidden=!retry;};
 const paint=()=>{if(active<0)return;const v=vid(active);el(active,'toggle').textContent=userPaused||v.paused?'再生':'一時停止';el(active,'sound').textContent=muted?'音声オン':'音声オフ';};
 function evict(i){const entry=cache.get(i);if(!entry)return;cache.delete(i);entry.abort.abort();if(entry.url){if(player.getAttribute('src')===entry.url){player.pause();player.removeAttribute('src');player.load();}if(entry.file)URL.revokeObjectURL(entry.url);}}
 function token(){if(!tokenTask)tokenTask=(tokenPending||obtainAccountToken()).finally(()=>{tokenTask=null;});return tokenTask;}
 async function play(i){
  if(!alive()||document.hidden||active!==i||userPaused)return;
  const v=vid(i),entry=cache.get(i);if(!entry?.url)return;
  v.muted=muted;v.playsInline=true;const rev=revision;
  try{await v.play();if(revision!==rev||cache.get(i)!==entry)return;if(!alive()||active!==i||document.hidden||userPaused){v.pause();return;}setStatus(i,'');}
  catch(e){if(revision===rev&&alive()&&active===i&&cache.get(i)===entry&&!document.hidden&&!userPaused){if(entry.streaming&&e?.name==='NotSupportedError'){fallbackStream(i);return;}if(e?.name==='AbortError')return;userPaused=true;setStatus(i,muted?'再生ボタンを押してください。':'音声付き再生を開始するには、再生ボタンを押してください。');}}
  paint();
 }
 function load(i){
  if(!alive()||document.hidden||i<0||i>=slides.length)return;
  if(failed.has(i)){if(i===active)setStatus(i,'動画を読み込めませんでした。',true);return;}
  const old=cache.get(i);
  if(old){if(old.url&&active===i){if(!player.getAttribute('src'))attach(i,old);void play(i);}return;}
  const entry={abort:new AbortController(),url:'',file:null,loadedAt:0,streaming:false};cache.set(i,entry);
  const id=slides[i].dataset.reelId;
  if(!fullOnly.has(i)&&player.getAttribute('src')===streamVideoUrl(id)&&!player.error){
   entry.streaming=true;entry.loadedAt=Date.now();entry.url=streamVideoUrl(id);
   player.preload='auto';restore=null;
   if(userPaused)setStatus(i,'');else void play(i);
   void prepareVideoSession(account).catch(()=>{});
   return;
  }
  if(i===active)setStatus(i,'動画を読み込んでいます…');
  (async()=>{try{
   if(!fullOnly.has(i)){try{await prepareVideoSession(account);if(!alive()||entry.abort.signal.aborted||cache.get(i)!==entry)return;entry.streaming=true;entry.loadedAt=Date.now();entry.url=streamVideoUrl(id);if(active===i){attach(i,entry);void play(i);}return;}catch{fullOnly.add(i);}}
   const file=await fetchFullVideo(id,entry.abort.signal,token());if(!alive()||entry.abort.signal.aborted||cache.get(i)!==entry)return;
   entry.file=file;entry.loadedAt=Date.now();entry.url=URL.createObjectURL(file);
   if(active===i){attach(i,entry);void play(i);}
  }catch{if(!alive()||entry.abort.signal.aborted||cache.get(i)!==entry)return;cache.delete(i);failed.add(i);if(active===i)setStatus(i,'動画を読み込めませんでした。',true);}})();
 }
 function fallbackStream(i){if(i!==active||!cache.get(i)?.streaming)return;fullOnly.add(i);evict(i);failed.delete(i);load(i);}
 function attach(i,entry){
  const state=restore;restore=null;
  if(state?.id===slides[i].dataset.reelId&&state.time>0){const expected=entry.url;player.addEventListener('loadedmetadata',()=>{if(alive()&&active===i&&player.getAttribute('src')===expected){try{player.currentTime=Math.min(state.time,Number.isFinite(player.duration)?Math.max(0,player.duration-.1):state.time);}catch{}}},{once:true});}
  player.preload=entry.streaming?'auto':'none';player.src=entry.url;
  if(userPaused)setStatus(i,'');
 }
 function select(i){
  if(!alive()||document.hidden||i===active||i<0||i>=slides.length)return;
  const prior=active;
  revision++;bindings?.abort();
  const id=slides[i].dataset.reelId;
  const ready=takeStream(account,id);
  player.pause();player.remove();
  if(prior>=0&&cache.get(prior)?.streaming){
   cache.delete(prior);
   if(Math.abs(prior-i)===1&&player.readyState>=2&&allowWarm())keepStream(account,slides[prior].dataset.reelId,player);
   else releaseStream(player);
  }else releaseStream(player);
  for(const j of [...cache.keys()])if(j!==i||!cache.get(j).file)evict(j);
  for(const key of staged.keys())if(![slides[i-1]?.dataset.reelId,slides[i+1]?.dataset.reelId].includes(key))dropStream(key);
  active=i;
  player=ready||document.createElement('video');
  player.controls=false;player.loop=false;player.removeAttribute('style');player.removeAttribute('data-home-video');
  player.removeAttribute('poster');player.removeAttribute('data-size');
  player.removeAttribute('muted');player.setAttribute('webkit-playsinline','');
  if(ready&&restore?.id!==id&&player.currentTime>0)player.currentTime=0;
  if(prior>=0)paintPoster(prior);
  userPaused=restore?.id===id&&!!restore.paused;if(restore?.id!==id)restore=null;
  player.setAttribute('aria-label',labels[i]);slides[i].prepend(player);bindPlayer();
  setStatus(i,'動画を読み込んでいます…');refreshPosters(i);load(i);paint();
 }
 function nearest(){const y=root.scrollTop;return slides.reduce((best,slide,i)=>Math.abs(slide.offsetTop-slides[0].offsetTop-y)<Math.abs(slides[best].offsetTop-slides[0].offsetTop-y)?i:best,0);}
 function sync(){frame=0;if(alive()&&!document.hidden)select(nearest());}
 function schedule(){if(!frame)frame=requestAnimationFrame(sync);}
 function move(i){if(i<0||i>=slides.length)return;root.scrollTo({top:slides[i].offsetTop-slides[0].offsetTop,behavior:'auto'});select(i);}
 function bindPlayer(){
  bindings=new AbortController();
  const listen=(name,handler)=>player.addEventListener(name,handler,{signal:bindings.signal});
  player.muted=muted;player.playsInline=true;
  listen('loadeddata',()=>{const i=active;if(i>=0&&alive()&&player.getAttribute('src')===cache.get(i)?.url){rememberFirstFrame(account,slides[i].dataset.reelId,player);const img=posterImg(i);if(img)img.hidden=true;}});
  listen('playing',()=>{const i=active;if(i>=0&&alive()&&!document.hidden&&!userPaused&&player.getAttribute('src')===cache.get(i)?.url){behaviorRecord(account,'reel',slides[i].dataset.reelId);rememberFirstFrame(account,slides[i].dataset.reelId,player);const img=posterImg(i);if(img)img.hidden=true;setStatus(i,'');void warmReel(account,rows.get(slides[i+1]?.dataset.reelId),()=>alive()&&active===i&&!userPaused);}});
  listen('timeupdate',()=>{if(active>=0&&alive()&&!document.hidden&&!userPaused&&cache.get(active)?.streaming&&videoSession?.expiresAt<Date.now()+30000)void prepareVideoSession(account).catch(()=>{});});
  listen('ended',()=>{const i=active;if(i<0||!alive()||document.hidden||userPaused)return;player.currentTime=0;void play(i);});
  listen('play',()=>{if(active<0||document.hidden||!alive())player.pause();else{if(player.readyState>=3)setStatus(active,'');paint();}});
  listen('pause',()=>{if(active>=0)paint();});
  listen('error',()=>{const i=active;if(i>=0&&alive()&&cache.get(i)?.url&&player.error){if(cache.get(i).streaming){fallbackStream(i);return;}evict(i);setStatus(i,'この端末で動画を再生できません。',true);}});
 }
 slides.forEach((slide,i)=>{
  el(i,'toggle').onclick=()=>{if(active!==i)return;if(userPaused||player.paused){userPaused=false;if(!cache.get(i)?.url)load(i);else void play(i);}else{userPaused=true;player.pause();}paint();};
  el(i,'sound').onclick=()=>{if(active!==i)return;muted=!muted;player.muted=muted;if(!userPaused)void play(i);paint();};
  el(i,'retry').onclick=()=>{if(active!==i)return;evict(i);failed.delete(i);fullOnly.delete(i);userPaused=false;load(i);};
 });
 root.addEventListener('scroll',schedule,{passive:true});
 root.addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)&&e.target===root){e.preventDefault();move(active+(e.key==='ArrowDown'||e.key==='PageDown'?1:-1));}});
 function visibility(){if(document.hidden){for(const i of [...cache.keys()])if(!cache.get(i)?.url)evict(i);if(active>=0)vid(active).pause();}else if(alive()){const i=nearest();if(i!==active)select(i);else if(active>=0&&!userPaused)load(active);}}
 document.addEventListener('visibilitychange',visibility);
 const target=account.reelTarget||resume?.id;const index=target?slides.findIndex(s=>s.dataset.reelId===target):-1;delete account.reelTarget;
 activeReels={account,snapshot:()=>({id:slides[active]?.dataset.reelId,muted,paused:userPaused,time:player.currentTime||0,files:[...cache].filter(([i,x])=>x.file&&Date.now()-x.loadedAt<REUSE_MS).map(([i,x])=>({id:slides[i].dataset.reelId,file:x.file,loadedAt:x.loadedAt}))}),pauseForDialog(){if(active<0)return;userPaused=true;player.pause();paint();},dispose(){disposed=true;bindings?.abort();
  if(cache.get(active)?.streaming){cache.delete(active);keepStream(account,slides[active].dataset.reelId,player);}
  if(frame)cancelAnimationFrame(frame);root.removeEventListener('scroll',schedule);document.removeEventListener('visibilitychange',visibility);for(const j of [...cache.keys()])evict(j);player.pause();}};
 if(alive()){root.style.height=app.clientHeight+'px';move(Math.max(index,0));}
}
function storySequence(a,horse){
 const order=Object.keys(horseNames),start=order.indexOf(horse);
 return [...order.slice(start),...order.slice(0,start)].flatMap(h=>managerStoryRows(a,h));
}
function storySwipeDirection(dx,dy){return Math.abs(dx)>=36&&Math.abs(dx)>Math.abs(dy)*1.25?(dx<0?1:-1):0;}
window.umapiOpenStory=async function(horse,targetId){
 const a=window.umapiAccount;if(!Object.hasOwn(horseNames,horse))return;
 if(a?.state!=='member'){location.href='/account';return;}
 if(document.getElementById('umapi-story-player'))return;
 const d=document.createElement('dialog');d.id='umapi-story-player';d.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,100%);height:100dvh;max-width:100%;max-height:100dvh;overflow:hidden;background:#101714;color:#fff;border:0;border-radius:0;padding:0;box-sizing:border-box;font:inherit';
 d.innerHTML='<style>#umapi-story-player[open]{display:flex;flex-direction:column}#umapi-story-player button{font:inherit;cursor:pointer;color:#fff}#umapi-story-player button:disabled{opacity:.3;cursor:default}#umapi-story-player .st-nav{position:absolute;top:50%;transform:translateY(-50%);border:1px solid #ffffff50;border-radius:50%;background:#0008;width:44px;height:44px;display:grid;place-items:center;font-size:28px;z-index:2;touch-action:manipulation}#st-media img,#st-media video{width:100%;height:100%;max-height:100%;object-fit:contain;pointer-events:none;user-select:none;-webkit-user-drag:none}#st-media{position:absolute;inset:0;display:grid;place-items:center;overflow:hidden;pointer-events:none}#st-media .st-video-poster{position:absolute;inset:0;z-index:1;background:#080b09}#st-stage{position:relative;flex:1;min-height:0;overflow:hidden;background:#080b09;touch-action:pan-y;user-select:none;-webkit-user-select:none}#st-bars span{height:3px;background:#ffffff45;border-radius:4px;flex:1}#st-bars span[data-current]{background:#fff}#st-caption{max-height:4em;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere}#umapi-story-player [hidden]{display:none!important}</style><header style="padding: max(12px,env(safe-area-inset-top)) 14px 10px"><div id="st-bars" style="display:flex;gap:4px;margin-bottom:12px"></div><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><button type="button" id="st-horse" style="background:transparent;border:0;font-weight:700;text-decoration:underline;min-height:44px"></button><span id="st-count" style="font-size:12px;opacity:.85"></span><button type="button" id="st-close" aria-label="閉じる" style="background:transparent;border:0;font-size:28px;min-width:44px;min-height:44px">×</button></div></header><div id="st-stage" aria-label="写真・動画を左右にスワイプ"><div id="st-media"></div><button type="button" id="st-prev" class="st-nav" style="left:8px" aria-label="前のストーリー">‹</button><button type="button" id="st-next" class="st-nav" style="right:8px" aria-label="次のストーリー">›</button><div id="st-status" role="status" style="position:absolute;bottom:12px;left:58px;right:58px;text-align:center;font-size:12px;background:#0008;border-radius:8px;padding:5px;pointer-events:none"></div></div><footer style="padding:10px 14px max(14px,env(safe-area-inset-bottom))"><div id="st-caption" style="font-size:14px;margin:0 0 6px"></div><div id="st-photos" style="display:flex;justify-content:center;gap:8px"></div><div id="st-controls" hidden style="display:flex;justify-content:center;gap:10px;margin:6px 0"><button type="button" id="st-play" class="btn soft" style="color:#193c30">再生</button><button type="button" id="st-sound" class="btn soft" style="color:#193c30">音声オフ</button></div><div id="st-reactions" style="display:flex;justify-content:center;gap:20px"></div><p id="st-hint" style="font-size:12px;opacity:.9;text-align:center;margin:8px 0 2px">右にスワイプ：前へ　｜　左にスワイプ：次へ</p><button type="button" id="st-post" hidden class="btn soft sm" style="width:100%;margin-top:6px;color:#193c30">＋ ストーリーを投稿</button></footer>';
 const q=id=>d.querySelector('#st-'+id);let rows=[],index=0,revision=0,abort=null,muted=false,gesture=null,suppressClickUntil=0;
 const current=()=>d.open&&d.isConnected&&window.umapiAccount===a;
 const horseNow=()=>rows[index]?.managed_horse||horse;
 const status=message=>{q('status').textContent=message;q('status').hidden=!message;};
 function clear(){revision++;abort?.abort();abort=null;const v=q('media').querySelector('video');if(v){v.pause();v.removeAttribute('src');v.load();}q('media').replaceChildren();q('photos').replaceChildren();q('controls').hidden=true;}
 d.addEventListener('close',()=>{clear();d.remove();},{once:true});q('close').onclick=()=>d.close();
 q('horse').onclick=()=>{const h=horseNow();d.close();const b=document.createElement('button');b.dataset.act='horse';b.dataset.arg=h;document.body.append(b);b.click();b.remove();};
 q('post').onclick=()=>{const h=horseNow();d.close();openFanComposer(h,true,'story');};
 function go(step){if(!current()||index+step<0||index+step>=rows.length)return false;index+=step;void show();return true;}
 async function show(){
  clear();if(!current())return;
  const row=rows[index],rev=revision,h=horseNow(),live=()=>current()&&revision===rev&&storyActive(row);
  q('horse').textContent=horseNames[h];q('post').hidden=!a.managerHorses?.includes(h);
  q('prev').disabled=index<=0;q('next').disabled=index>=rows.length-1;q('reactions').replaceChildren();
  const group=rows.filter(p=>p.managed_horse===h),at=group.findIndex(p=>p.id===row?.id);q('bars').innerHTML=group.map((_,i)=>'<span '+(i===at?'data-current':'')+'></span>').join('');
  q('count').textContent=row?(index+1)+' / '+rows.length:'';q('hint').textContent=rows.length<=1?'公開中のストーリーはこの1件のみです':index===0?'← 左にスワイプで次へ':index===rows.length-1?'右にスワイプで前へ →':'右にスワイプ：前へ　｜　左にスワイプ：次へ';
  if(!row||!storyActive(row)){q('caption').textContent='';status(a.managerMediaError?'取得できませんでした。再度開いてください。':'公開中のストーリーはありません。');return;}
  q('reactions').innerHTML=reactionButton(row,'like','いいね',row.likes,row.liked)+reactionButton(row,'comments','コメント',row.comments);paintReaction(row,'like');q('caption').textContent=row.body||'';status('読み込み中…');
  try{
   if(row.has_video){
    abort=new AbortController();const signal=abort.signal;
    const v=document.createElement('video');v.controls=false;v.setAttribute('controlslist','nodownload');v.loop=true;v.playsInline=true;v.preload='auto';v.muted=muted;v.setAttribute('aria-label',horseNames[h]+'のストーリー動画');q('media').append(v);const poster=document.createElement('img');poster.className='st-video-poster';poster.alt='';poster.hidden=true;q('media').append(poster);let frameReady=false;const paintPoster=()=>{if(!live()||frameReady)return;const p=cachedVideoPoster(a,row.id);if(p){poster.src=p;poster.hidden=false;}};paintPoster();void loadVideoPosters(a,[row.id,rows[index+1]?.has_video?rows[index+1].id:null]).then(paintPoster);const reveal=()=>{if(!live())return;rememberFirstFrame(a,row.id,v);frameReady=true;poster.hidden=true;};v.addEventListener('loadeddata',reveal);v.addEventListener('playing',()=>{reveal();if(live()&&!document.hidden)behaviorRecord(a,'story',row.id);});q('controls').hidden=false;
    const paint=()=>{if(live()){q('play').textContent=v.paused?'再生':'一時停止';q('sound').textContent=v.muted?'音声オン':'音声オフ';}};
    q('play').onclick=()=>{if(!live())return;if(v.paused)v.play().catch(()=>status('再生できません。もう一度お試しください。'));else v.pause();paint();};
    q('sound').onclick=()=>{if(!live())return;muted=!v.muted;v.muted=muted;paint();};
    v.addEventListener('play',paint);v.addEventListener('pause',paint);paint();
    await attachDialogVideo(v,row.id,a,signal,live,message=>{if(live())status(message);},()=>!document.querySelector('dialog[open]:not(#umapi-story-player)'));
   }else{
    const data=await accountRequest('/api/posts',{action:'photos',ids:[row.id]});if(!live())return;
    const images=postPhotos(data.photos?.find(p=>p.id===row.id));if(!images.length)throw Error('photo');
    const img=document.createElement('img');img.alt=horseNames[h]+'のストーリー写真';img.addEventListener('load',()=>{if(live()&&!document.hidden)behaviorRecord(a,'story',row.id);});img.src=images[0];img.draggable=false;q('media').append(img);
    if(images.length>1)images.forEach((src,i)=>{const b=document.createElement('button');b.type='button';b.className='btn soft sm';b.style.color='#193c30';b.textContent='写真 '+(i+1);b.onclick=()=>{if(live())img.src=src;};q('photos').append(b);});status('');
   }
  }catch{if(live())status('ストーリーを読み込めませんでした。');}
 }
 q('prev').onclick=()=>{if(Date.now()>=suppressClickUntil)go(-1);};q('next').onclick=()=>{if(Date.now()>=suppressClickUntil)go(1);};
 const stage=q('stage');
 stage.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||e.target.closest('button'))return;gesture={id:e.pointerId,x:e.clientX,y:e.clientY};try{stage.setPointerCapture(e.pointerId);}catch{}});
 stage.addEventListener('pointercancel',()=>{gesture=null;});
 stage.addEventListener('pointerup',e=>{const g=gesture;gesture=null;if(!g||e.pointerId!==g.id)return;const step=storySwipeDirection(e.clientX-g.x,e.clientY-g.y);if(step){suppressClickUntil=Date.now()+350;go(step);}});
 d.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();go(e.key==='ArrowRight'?1:-1);}});
 q('prev').disabled=q('next').disabled=true;document.body.append(d);d.showModal();
 rows=storySequence(a,horse);if(!managerStoryRows(a,horse).length||(targetId&&!rows.some(p=>p.id===targetId))){await loadManagerMedia(a);if(!current())return;rows=storySequence(a,horse);}
 if(targetId){const at=rows.findIndex(p=>p.id===targetId);if(at<0){status('このストーリーは公開終了しました。');return;}index=at;}
 else if(!managerStoryRows(a,horse).length){rows=[];}
 void show();
};
document.addEventListener('click',e=>{if(e.target.closest?.('#umapi-media-refresh'))refreshManagerMedia();});
function videoButton(p,home=false){
 if(!p.has_video||!/^[0-9a-f-]{36}$/i.test(p.id))return '';
 if(!home)return '<button type="button" data-play-video="'+p.id+'" style="width:100%;min-height:96px;margin-top:10px;border-radius:12px;background:#193c30;color:#fff;font:inherit">▶ 動画を再生する</button>';
 return '<div style="margin-top:10px"><video data-home-video="'+p.id+'" data-size="'+(Number(p.video_bytes)||0)+'" aria-label="投稿動画" muted playsinline loop controls controlslist="nodownload" preload="none" style="display:block;width:100%;aspect-ratio:16/9;max-height:420px;object-fit:contain;background:#193c30;border-radius:12px"></video><small data-home-video-status class="mute" role="status" style="display:block"></small><button type="button" data-play-video="'+p.id+'" class="btn soft sm" style="margin-top:5px">動画を大きく見る</button></div>';
}
async function openPostVideo(postId){
 const a=window.umapiAccount;if(a?.state!=='member'||document.getElementById('umapi-video-player'))return;
 const d=document.createElement('dialog');d.id='umapi-video-player';
 d.style.cssText='position:fixed;inset:0;margin:auto;width:min(560px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:0;border-radius:18px;padding:16px;background:#fff;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<header style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px"><b>投稿動画</b><button type="button" aria-label="閉じる" class="btn soft">×</button></header><p role="status">動画を読み込んでいます…</p><video playsinline controls controlslist="nodownload" preload="none" style="display:none;width:100%;max-height:65dvh;background:#151515;border-radius:12px"></video>';
 const status=d.querySelector('[role=status]'),v=d.querySelector('video'),abort=new AbortController();let url='';
 const cleanup=()=>{abort.abort();v.pause();v.removeAttribute('src');v.load();if(url)URL.revokeObjectURL(url);d.remove();};
 d.querySelector('button').onclick=()=>d.close();d.addEventListener('close',cleanup,{once:true});
 document.body.append(d);d.showModal();
 v.style.display='block';await attachDialogVideo(v,postId,a,abort.signal,()=>d.open&&d.isConnected,message=>{status.textContent=message;});
}
document.addEventListener('click',e=>{const b=e.target.closest?.('[data-play-video]');if(b)void openPostVideo(b.dataset.playVideo);});
function postPhotos(p){return [p?.photo,...(Array.isArray(p?.extra_photos)?p.extra_photos:[])].slice(0,4).map(postPhoto).filter(Boolean);}
function photoGallery(p){
 const priority=window.umapiAccount?.posts?.[0]===p?'loading="eager" fetchpriority="high"':'loading="lazy"';
 const images=postPhotos(p);if(!images.length)return '';if(images.length===1)return '<img '+priority+' decoding="async" alt="投稿写真" src="'+images[0]+'" style="'+photoStyle+'">';
 return '<div style="display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;margin-top:10px;max-width:100%" aria-label="投稿写真 '+images.length+'枚・横にスクロール">'+images.map((src,i)=>'<img '+(i?'loading="lazy"':priority)+' decoding="async" alt="投稿写真 '+(i+1)+' / '+images.length+'" src="'+src+'" style="display:block;flex:0 0 100%;width:100%;max-height:420px;object-fit:contain;background:#f3f5f3;border-radius:12px;scroll-snap-align:start">').join('')+'</div><p class="mute" style="font-size:12px;margin-top:4px">全'+images.length+'枚 ・ 横にスワイプ</p>';
}
async function loadFeedPhotos(a,posts,startupToken,subset=posts){
 const pending=subset.filter(p=>p.has_photo&&(!p.photo||Number(p.photo_count)>postPhotos(p).length));
 const batches=[];
 // Multiple IDs return only the lead photo. Keep multi-photo posts separate.
 for(const p of pending){
  const last=batches[batches.length-1];
  if(Number(p.photo_count)===1&&last&&(posts!==a.posts||last[0]!==posts[0])&&last.length<3&&last.every(x=>Number(x.photo_count)===1))last.push(p);else batches.push([p]);
 }
 const current=()=>window.umapiAccount===a&&isCurrentFeed(a,posts);
 function failed(p){p.photoError=true;if(postPhoto(p.photo))return;if(posts===a.posts&&p===posts[0])showBackup(document.getElementById('app'));for(const el of document.querySelectorAll('[data-feed-photo]'))if(el.dataset.feedPhoto===p.id)el.textContent='写真を取得できませんでした。更新してください。';}
 function apply(p,row){
  if(!row||!postPhoto(row.photo))throw Error('photos');
  const photo=postPhoto(row.photo),extra=Array.isArray(row.extra_photos)?row.extra_photos.slice(0,3).map(postPhoto).filter(Boolean):[];
  if(Number(p.photo_count)>1+extra.length)throw Error('incomplete photos');
  p.photo=photo;p.extra_photos=extra;p.photoError=false;
  for(const el of document.querySelectorAll('[data-feed-photo]'))if(el.dataset.feedPhoto===p.id){el.innerHTML=photoGallery(p);el.removeAttribute('data-feed-photo');el.removeAttribute('role');el.style.cssText='min-width:0';}
 }
 async function single(p){try{const data=await accountRequest('/api/posts',{action:'photos',ids:[p.id]},startupToken);if(current())apply(p,data.photos?.find(x=>x.id===p.id));}catch{if(current())failed(p);}}
 async function worker(){while(batches.length){
  const batch=batches.shift();if(!current())return;
  if(batch.length===1){await single(batch[0]);continue;}
  let data;try{data=await accountRequest('/api/posts',{action:'photos',ids:batch.map(p=>p.id)},startupToken);}catch{}
  if(!current())return;
  for(const p of batch){if(!current())return;try{apply(p,data?.photos?.find(x=>x.id===p.id));}catch{await single(p);}}
 }}
 await Promise.all([worker(),worker()]);
}
const postEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const horseNames={solaris:'ソラリス',dorado:'ドラド',meisa:'メイサ'};
const reactionIcons={like:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',comments:'<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8z"/>',repost:'<path d="m17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3"/>'};
function reactionButton(p,kind,label,count,active=false){
 return '<button type="button" data-fan-post="'+kind+'" data-post-id="'+p.id+'" aria-label="'+label+'" '+(kind==='comments'?'':'aria-pressed="'+active+'"')+' style="display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:6px 10px;border:0;background:transparent;color:'+(active?(kind==='like'?'#d84463':'#258354'):'#63716a')+';font:inherit;cursor:pointer"><svg width="22" height="22" viewBox="0 0 24 24" fill="'+(active&&kind==='like'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+reactionIcons[kind]+'</svg><span>'+Number(count||0)+'</span></button>';
}
function reelReactionButtons(p){
 const icon=(path,fill='none')=>'<svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="'+fill+'">'+path+'</svg>';
 const reaction=(kind,label,count,active)=>'<button type="button" data-fan-post="'+kind+'" data-post-id="'+p.id+'" aria-label="'+label+'" '+(kind==='like'?'aria-pressed="'+Boolean(active)+'"':'')+' style="display:grid;justify-items:center;gap:2px;color:'+(active?'#d84463':'#fff')+';min-width:44px;padding:6px 10px">'+icon(reactionIcons[kind],active?'currentColor':'none')+'<span style="font-size:11px">'+(Number(count)||0)+'</span></button>';
 return reaction('like','いいね',p.likes,p.liked)+reaction('comments','コメント',p.comments,false)+'<button type="button" data-reel-share="'+p.id+'" aria-label="共有" style="display:grid;justify-items:center;min-width:44px;padding:6px 10px">'+icon('<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>')+'<small>共有</small></button>';
}
const validReelId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
function reelLink(id){const u=new URL('/',location.origin);u.searchParams.set('reel',id);return u.href;}
async function shareReel(id){if(!validReelId(id))return;const url=reelLink(id);try{if(navigator.share){await navigator.share({title:'うまぴのリール',url});return;}}catch(e){if(e.name==='AbortError')return;}try{await navigator.clipboard.writeText(url);if(typeof toast==='function')toast('リールのリンクをコピーしました');}catch{window.prompt('このリンクをコピーして共有できます',url);}}
async function openReelById(id){const a=window.umapiAccount;if(a?.state!=='member'||!validReelId(id))return false;try{const data=await accountRequest('/api/posts?reelId='+encodeURIComponent(id));if(window.umapiAccount!==a)return false;const p=data.media?.find(p=>p.id===id&&p.reel_at&&p.has_video&&Object.hasOwn(horseNames,p.managed_horse));if(!p)throw Error('reel');a.managerMedia=[p,...managerMediaRows(a).filter(x=>x.id!==id)];for(const copy of allReactionPosts(a))if(copy.id===p.id&&copy!==p)Object.assign(copy,{likes:p.likes,liked:p.liked,comments:p.comments});a.managerMediaError=false;a.reelTarget=id;const tab=document.querySelector('[data-act="tab"][data-arg="reels"]');if(!tab)throw Error('tab');tab.click();return true;}catch{if(typeof toast==='function')toast('このリールは現在公開されていません。');return false;}}
async function resumeSharedReel(a){if(window.umapiAccount!==a)return;let id;try{id=new URL(location.href).searchParams.get('reel')||sessionStorage.getItem('umapiSharedReel');if(!validReelId(id))return;sessionStorage.removeItem('umapiSharedReel');const url=new URL(location.href);url.searchParams.delete('reel');history.replaceState(null,'',url.href);}catch{return;}await openReelById(id);}
try{const incoming=new URL(location.href).searchParams.get('reel');if(validReelId(incoming))sessionStorage.setItem('umapiSharedReel',incoming);}catch{}
async function openLikedPosts(){
 const a=window.umapiAccount;if(a?.state!=='member'||document.getElementById('umapi-liked-posts'))return;
 activeReels?.pauseForDialog();const d=document.createElement('dialog');d.id='umapi-liked-posts';d.style.cssText='position:fixed;inset:0;margin:auto;width:min(440px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:0;border-radius:18px;padding:18px;background:white;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<header style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:18px">いいねした投稿</h2><button type="button" class="btn soft" data-close>×</button></header><p class="mute" role="status">読み込み中…</p><div data-list></div>';document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.querySelector('[data-close]').onclick=()=>d.close();d.showModal();
 const list=d.querySelector('[data-list]'),status=d.querySelector('[role=status]');let busy=false,rows=[];
 const current=()=>d.open&&window.umapiAccount===a;
 try{const data=await accountRequest('/api/posts?likedPosts=1');if(!current())return;rows=(data.posts||[]).filter(p=>validReelId(p.id));status.textContent=rows.length?'自分だけに表示されます。':'まだいいねした投稿はありません。';
 list.innerHTML=rows.map(p=>'<article data-liked-row="'+p.id+'" style="padding:12px 0;border-bottom:1px solid #e5e9e6"><b>'+postEscape(horseNames[p.managed_horse]||p.author||'うまぴユーザー')+'</b><p style="overflow-wrap:anywhere;white-space:pre-wrap;margin:6px 0">'+postEscape(p.body||(p.daily?'馬の日常':p.has_video?'動画':p.has_photo?'写真':'投稿'))+'</p><div data-liked-photo></div>'+((p.daily||p.has_photo||p.has_video||storyActive(p))?'<button type="button" class="btn primary sm" data-open="'+p.id+'">'+(p.reel_at?'リールを見る':storyActive(p)&&p.post_kind==='story'?'ストーリーを見る':p.daily?'馬を見る':p.has_video?'動画を見る':'写真を見る')+'</button> ':'')+'<button type="button" class="btn soft sm" data-unlike="'+p.id+'">いいねを取り消す</button></article>').join('');
 }catch{if(current())status.textContent='取得できませんでした。開き直してください。';}
 list.onclick=async e=>{const open=e.target.closest('[data-open]'),remove=e.target.closest('[data-unlike]');if(busy||!current()||(!open&&!remove))return;const id=open?.dataset.open||remove.dataset.unlike,p=rows.find(x=>x.id===id);if(!p)return;busy=true;const button=open||remove;button.disabled=true;
 try{if(remove){const data=await accountRequest('/api/posts',{action:'like',id,active:false,compact:true});if(data.reaction?.liked!==false)throw Error('like');if(window.umapiAccount===a){patchReaction(a,id,{liked:false,likes:data.reaction.likes});const row=findReactionPost(a,id);if(row)paintReaction(row,'like');}if(current()){remove.closest('article').remove();rows=rows.filter(x=>x.id!==id);if(!rows.length)status.textContent='まだいいねした投稿はありません。';}}
 else if(p.reel_at&&p.has_video){d.close();await openReelById(id);}
 else if(storyActive(p)&&p.post_kind==='story'){d.close();await window.umapiOpenStory(p.managed_horse,id);}
 else if(p.daily&&Object.hasOwn(horseNames,p.horse_id)){d.close();const b=document.createElement('button');b.dataset.act='horse';b.dataset.arg=p.horse_id;document.body.append(b);b.click();b.remove();}
 else if(p.has_video){d.close();await openPostVideo(id);}
 else if(p.has_photo){const data=await accountRequest('/api/posts',{action:'photos',ids:[id]});if(current()){const row=data.photos?.find(x=>x.id===id);if(!postPhotos(row).length)throw Error('photo');open.closest('article').querySelector('[data-liked-photo]').innerHTML=photoGallery(row);}}
 }catch{if(current())status.textContent='操作できませんでした。再試行してください。';}finally{busy=false;button.disabled=false;}};
}
document.addEventListener('click',e=>{const liked=e.target.closest?.('[data-liked-posts]'),share=e.target.closest?.('[data-reel-share]');if(liked)void openLikedPosts();else if(share)void shareReel(share.dataset.reelShare);});
function isCurrentFeed(a,posts){return a.posts===posts||Object.values(a.horseFeeds||{}).some(f=>f.posts===posts);}
function allReactionPosts(a){return [...(a?.posts||[]),...(a?.daily||[]),...Object.values(a?.horseFeeds||{}).flatMap(f=>f.posts||[]),...managerMediaRows(a)];}
function findReactionPost(a,id){return allReactionPosts(a).find(p=>p.id===id);}
function patchReaction(a,id,patch){
 a.reactionRevision=(a.reactionRevision||0)+1;
 for(const p of allReactionPosts(a))if(p.id===id)Object.assign(p,patch);
 homeQueues.get(a.posts)?.patchReaction(id,patch);
}
async function loadHorseFeed(a,horse){
 if(window.umapiAccount!==a||a.state!=='member'||!Object.hasOwn(horseNames,horse))return;
 const feeds=a.horseFeeds||=(Object.create(null));
 if(feeds[horse]||postBusy||savingReactions())return;
 const entry=feeds[horse]={loading:true};
 const revision=a.reactionRevision||0;
 const current=()=>window.umapiAccount===a&&a.horseFeeds===feeds&&feeds[horse]===entry;
 const show=()=>{if(current()&&document.querySelector('[data-horse-feed="'+horse+'"]')&&typeof render==='function')render();};
 try{
  const data=await accountRequest('/api/posts?compact=1&horse='+encodeURIComponent(horse));
  if(!current())return;
  if(!Array.isArray(data.posts)||data.posts.some(p=>!(p.horse_ids||[p.horse_id]).includes(horse)))throw Error('horse feed');
  if(revision!==(a.reactionRevision||0)||postBusy||savingReactions()){delete feeds[horse];if(!postBusy&&!savingReactions()&&typeof render==='function')render();return;}
  entry.posts=data.posts;entry.loading=false;show();await loadFeedPhotos(a,entry.posts);
 }catch{if(current()){entry.loading=false;entry.error=true;show();}}
}
window.umapiLoadVisibleHorseFeed=function(root){
 paintNotificationBadge();
 const horse=root.querySelector('[data-horse-feed]')?.dataset.horseFeed;
 if(horse)void loadHorseFeed(window.umapiAccount,horse);
};
function paintReaction(p,kind){
 const active=kind==='like'&&!!p.liked;
 for(const b of document.querySelectorAll('[data-fan-post][data-post-id]')){
  if(b.dataset.postId!==p.id||b.dataset.fanPost!==kind)continue;
  const count=b.querySelector('span');if(count)count.textContent=String(Number(kind==='like'?p.likes:p.comments)||0);
  if(kind==='like'){
   b.setAttribute('aria-pressed',String(active));b.setAttribute('aria-label',active?'いいねを取り消す':'いいね');
   b.style.color=active?'#d84463':b.closest?.('#umapi-reel-feed, #umapi-story-player')?'#fff':'#63716a';
   b.querySelector('svg')?.setAttribute('fill',active?'currentColor':'none');
   b.disabled=pendingLikes.has(p.id);
  }
 }
}
function setCommentCount(a,id,count){
 if(window.umapiAccount!==a||!Number.isInteger(count)||count<0)return;
 const p=findReactionPost(a,id);if(p){patchReaction(a,id,{comments:count});paintReaction(p,'comments');}
}
async function toggleFanLike(a,p){
 if(pendingLikes.has(p.id)||postBusy)return;
 const before={liked:!!p.liked,likes:Number(p.likes)||0};
 const active=!before.liked;
 pendingLikes.add(p.id);patchReaction(a,p.id,{liked:active,likes:Math.max(0,before.likes+(active?1:-1))});paintReaction(p,'like');
 try{
  const data=await accountRequest('/api/posts',{action:'like',id:p.id,active,compact:true});
  const result=data.reaction||[...(data.posts||[]),...(data.daily||[])].find(x=>x.id===p.id);
  if(!result||result.id!==p.id||typeof result.liked!=='boolean'||!Number.isInteger(result.likes)||result.likes<0)throw Error('reaction');
  if(window.umapiAccount===a){const current=findReactionPost(a,p.id);if(current)patchReaction(a,p.id,{liked:result.liked,likes:result.likes});}
 }catch{
  if(window.umapiAccount===a){const current=findReactionPost(a,p.id);if(current)patchReaction(a,p.id,before);if(typeof toast==='function')toast('いいねを保存できませんでした。更新して再試行してください。');}
 }finally{
  pendingLikes.delete(p.id);if(window.umapiAccount===a){const current=findReactionPost(a,p.id);if(current)paintReaction(current,'like');window.umapiLoadVisibleHorseFeed?.(document);}
 }
}
const dailyKeys=['ps1','ps2','ps3','pd1','pd2','pd3','pd4','pm1','pm2','pm3'];
window.umapiDailyActions=function(key){
 const i=dailyKeys.indexOf(key);if(i<0)return '';
 const id='00000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
 const a=window.umapiAccount,p=a?.daily?.find(x=>x.id===id);
 if(a?.state==='member'&&!p)return '<button type="button" class="btn soft sm" data-daily-refresh>反応を更新</button>';
 const row=p||{id,likes:0,comments:0,liked:false};
 return reactionButton(row,'like',row.liked?'いいねを取り消す':'いいね',row.likes,row.liked)+reactionButton(row,'comments','コメント',row.comments);
};
function repostLabel(p){
 if(p.reposted)return '<span style="color:#258354;font-weight:700">↻ あなたが再投稿しました</span>';
 return p.repost_author?'↻ '+memberName(p.repost_author_id,p.repost_author)+' が再投稿':'';
}
function paintRepost(p){
 for(const button of document.querySelectorAll('[data-fan-post="repost"]')){
  if(button.dataset.postId!==p.id)continue;
  const busy=pendingReposts.has(p.id);
  button.disabled=busy;
  button.setAttribute('aria-busy',String(busy));
  button.setAttribute('aria-pressed',String(!!p.reposted));
  button.setAttribute('aria-label',busy?'再投稿を保存中':p.reposted?'再投稿を取り消す':'再投稿');
  button.style.color=p.reposted?'#258354':'#63716a';
  button.querySelector('span').textContent=busy?'…':String(p.reposts||0);
  const label=button.closest('article')?.querySelector('[data-repost-label]');
  if(!label||busy)continue;
  const root=document.getElementById('app'),top=button.getBoundingClientRect().top;
  label.innerHTML=repostLabel(p);
  label.hidden=!label.textContent;
  // Preserve the tapped button's position, also on browsers without scroll anchoring.
  if(root?.contains(button)&&top>=0&&top<window.innerHeight)root.scrollTop+=button.getBoundingClientRect().top-top;
 }
}
async function toggleRepost(a,p,active){
 if(postBusy||pendingReposts.has(p.id)||window.umapiAccount!==a)return;
 if(active&&!confirm('この投稿をタイムラインで再投稿しますか？'))return;
 pendingReposts.add(p.id);paintRepost(p);
 try{
  const {reaction:r}=await accountRequest('/api/posts',{action:'repost',id:p.id,active,compact:true});
  if(window.umapiAccount!==a)return;
  if(r?.id!==p.id||r.reposted!==active||!Number.isInteger(r.reposts)||r.reposts<Number(active))throw Error('repost');
  patchReaction(a,p.id,{reposted:r.reposted,reposts:r.reposts,repost_author:r.repost_author,
   repost_author_id:r.repost_author_id,repost_at:r.repost_at});
  if(typeof toast==='function')toast(active?'再投稿しました':'再投稿を取り消しました');
 }catch{
  if(window.umapiAccount===a&&typeof toast==='function')toast('再投稿の状態を確認できませんでした。更新してご確認ください。');
 }finally{
  pendingReposts.delete(p.id);
  if(window.umapiAccount===a){paintRepost(findReactionPost(a,p.id)||p);window.umapiLoadVisibleHorseFeed?.(document);}
 }
}
function postCards(posts,horse=''){
 let h='';
 for(const p of posts){
  if(!/^[0-9a-f-]{36}$/i.test(p.id))continue;
  const photo=postPhoto(p.photo);
  const when=new Date(p.created_at);
  h+='<article '+(horse?'':'data-home-post="'+p.id+'" ')+'style="padding:14px 0;border-bottom:1px solid var(--line)"><p data-repost-label '+(p.reposted||p.repost_author?'':'hidden')+' style="color:#63716a;font-size:12px;margin:0 0 8px">'+repostLabel(p)+'</p><div class="row" style="justify-content:space-between"><div class="grow">'+memberName(p.author_id,p.author,p.mine)+managedPostLabel(p)+'<p class="mute" style="font-size:12px">'+(p.horse_ids||[p.horse_id]).filter(id=>Object.hasOwn(horseNames,id)).map(id=>'<button type="button" data-act="horse" data-arg="'+id+'" style="color:#286348;background:#eaf3ed;border:0;border-radius:12px;padding:4px 8px;margin-right:4px;font:inherit">#'+horseNames[id]+'</button>').join('')+((p.horse_ids||[p.horse_id]).some(id=>horseNames[id])?' ・ ':'')+postEscape(Number.isFinite(+when)?when.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'')+(p.edited_at?' ・ 編集済み':'')+'</p></div>'+'<button type="button" class="btn soft sm" data-fan-post="'+(p.mine?'delete':'report')+'" data-post-id="'+p.id+'">'+(p.mine?'削除':'通報')+'</button></div>'+(photo?(Number(p.photo_count||1)<=postPhotos(p).length?photoGallery(p):'<div data-feed-photo="'+p.id+'">'+photoGallery(p)+'</div>'):p.has_photo?'<div data-feed-photo="'+p.id+'" role="status" style="min-height:90px;background:#f3f5f3;border-radius:12px;margin-top:10px;display:grid;place-items:center;font-size:12px;color:#63716a">'+(p.photoError?'写真を取得できませんでした。更新してください。':'写真を読み込み中…')+'</div>':'')+videoButton(p,!horse)+'<p style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px">'+postEscape(p.body)+'</p><div style="display:flex;justify-content:space-around;margin-top:8px">'+reactionButton(p,'like',p.liked?'いいねを取り消す':'いいね',p.likes,p.liked)+reactionButton(p,'comments','コメント',p.comments)+reactionButton(p,'repost',p.reposted?'再投稿を取り消す':'再投稿',p.reposts,p.reposted)+'</div></article>';
 }
 return h;
}
const homeQueues=new WeakMap(),feedStartup=new WeakMap();
// Remember only the candidate IDs and recent covers for this member in this tab.
// Re-rendering (profile, likes, navigation) must not advance the rotation.
function homeHistory(a){
 if(a.homeHistory)return a.homeHistory;
 let saved;
 try{saved=JSON.parse(sessionStorage.getItem('umapi:covers:'+a.user.id));}catch{}
 const clean=list=>Array.isArray(list)?list.slice(0,36).filter(x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x)):[];
 return a.homeHistory={
  leads:clean(saved?.leads),
  candidates:clean(saved?.candidates),
  turn:Number.isSafeInteger(saved?.turn)&&saved.turn>=0?saved.turn:0,
  intro:saved?.intro===true
 };
}
function rememberHome(a,posts){
 const q=homeQueues.get(posts);
 if(!q||q.recorded)return;
 q.recorded=true;
 const old=homeHistory(a),id=posts[0]?.id;
 const leads=id?[id,...old.leads.filter(x=>x!==id)].slice(0,36):[];
 a.homeHistory={leads,candidates:q.candidates,turn:old.turn+1,intro:q.intro};
 try{sessionStorage.setItem('umapi:covers:'+a.user.id,JSON.stringify(a.homeHistory));}catch{}
}
const galleryKeys=['ps1','pd1','pm1','ps2','pd2','pm2','ps3'];
function galleryPhoto(turn){
 const key=galleryKeys[turn%galleryKeys.length];
 const item=S.posts.find(p=>p.id===key&&!p.live&&!p.locked);
 const horse=item&&horseNames[item.h]?item.h:'solaris';
 const src=item&&MEDIA[item.img]||MEDIA.solaris1;
 return '<button type="button" data-home-intro data-act="horse" data-arg="'+horse+'" style="display:block;position:relative;width:100%;margin:12px 0;border-radius:14px;overflow:hidden;background:#eff4ed"><img fetchpriority="high" decoding="async" src="'+postEscape(src)+'" alt="'+horseNames[horse]+'の紹介写真" style="display:block;width:100%;height:clamp(190px,34dvh,340px);object-fit:cover"><span style="position:absolute;left:12px;bottom:12px;padding:6px 12px;background:#132a21cc;border-radius:16px;color:white;font-size:13px;font-weight:700">'+horseNames[horse]+' ・ 紹介写真</span></button>';
}
window.umapiHomeGallery=function(){
 const a=window.umapiAccount,q=homeQueues.get(a.posts);
 const turn=q?.turn||0;
 const offset=turn%galleryKeys.length;
 const keys=galleryKeys.slice(offset).concat(galleryKeys.slice(0,offset));
 if(q?.intro||(a.state==='member'&&!a.posts))keys.shift();
 const order=[keys[0],keys[1],'pd3',keys[2],keys[3],'pm3',keys[4],keys[5],'pd4',keys[6]];
 const photos=order.filter(Boolean).map(id=>S.posts.find(p=>p.id===id&&!p.live&&!p.locked)).filter(Boolean);
 const end=q?'<div style="padding:20px 0;text-align:center"><button type="button" data-home-end class="btn soft sm">おすすめを更新</button><p class="mute" style="font-size:12px;margin-top:8px">ここで上に引いても更新できます</p></div>':'';
 return photos.map(post).join('')+end;
};
function installHomePage(a,posts,token){
 a.posts=posts;
 if(!token)return;
 // Share this request's verified token only for the initial burst of media reads.
 feedStartup.set(posts,token);
 setTimeout(()=>feedStartup.delete(posts),8000);
}
const photoRequests=new WeakSet();
let disposeFeed=null;
function showBackup(root){
 const a=window.umapiAccount,q=homeQueues.get(a?.posts);
 const first=root?.querySelector('[data-home-post]');
 if(!first||!q||root.querySelector('[data-home-intro]'))return;
 q.intro=true;
 first.insertAdjacentHTML('beforebegin',galleryPhoto(q.turn));
}
function mountHomeFeed(root,registerVideos){
 disposeFeed?.();disposeFeed=null;
 const a=window.umapiAccount,posts=a?.posts,queue=homeQueues.get(posts);
 const tail=root.querySelector('[data-feed-tail]');
 if(!queue||!tail)return;
 rememberHome(a,posts);
 const button=tail.querySelector('button'),message=tail.querySelector('[role=status]');
 let disposed=false,loading=false,failed=false;
 const live=()=>!disposed&&tail.isConnected&&a===window.umapiAccount&&a.posts===posts;
 const read=cursor=>accountRequest('/api/posts?compact=1&home=1&before='+encodeURIComponent(cursor));
 function readPhotos(batch){
  const pending=batch.filter(p=>p.has_photo&&(!p.photo||Number(p.photo_count)>postPhotos(p).length)&&!p.photoError&&!photoRequests.has(p));
  if(!pending.length)return;
  for(const p of pending)photoRequests.add(p);
  void loadFeedPhotos(a,posts,feedStartup.get(posts),pending).finally(()=>{for(const p of pending)photoRequests.delete(p);});
 }
 // Start the cover immediately, without waiting on the visibility observer.
 if(posts.length&&!queue.intro)readPhotos([posts[0]]);
 const photos=window.IntersectionObserver?new IntersectionObserver(entries=>{
  if(!live())return;
  const ids=new Set();
  for(const e of entries)if(e.isIntersecting){
   photos.unobserve(e.target);ids.add(e.target.dataset.feedPhoto);
  }
  readPhotos(posts.filter(p=>ids.has(p.id)));
 },{root,rootMargin:'900px 0px'}):null;
 function registerPhotos(scope){
  if(photos)for(const el of scope.querySelectorAll('[data-feed-photo]'))photos.observe(el);
  else readPhotos(posts);
 }
 const marker=window.IntersectionObserver?new IntersectionObserver(entries=>{
  if(entries.some(e=>e.isIntersecting)&&!failed)void append();
 },{root,rootMargin:'0px 0px 850px 0px'}):null;
 function paint(){
  marker?.unobserve(tail);
  button.hidden=loading||!queue.more;button.style.display=button.hidden?'none':'';
  button.textContent=failed?'もう一度読み込む':'続きを見る';
  message.textContent=failed?'続きを読み込めませんでした。':loading?'次の投稿を読み込み中…':'';
  if(!loading&&!failed&&queue.more)marker?.observe(tail);
 }
 async function append(){
  if(!live()||loading||!queue.more||document.hidden)return;
  loading=true;failed=false;paint();
  try{
   if(!queue.buffered)await queue.fetch(read);
   if(!live())return;
   const cards=queue.take(a.seenPosts);
   if(cards.length){
    const fragment=document.createElement('template');
    fragment.innerHTML=postCards(cards);
    const added=[...fragment.content.children];
    posts.push(...cards);
    tail.before(fragment.content);
    for(const article of added){
     seenObserver?.observe(article);
     registerPhotos(article);
    }
    registerVideos?.(added.flatMap(el=>[...el.querySelectorAll('video[data-home-video]')]));
   }
   // Request metadata for the following page while there are still cards to read.
   if(queue.buffered>0&&queue.buffered<=4)void queue.fetch(read).catch(()=>{});
  }catch{failed=true;}
  finally{loading=false;if(live())paint();}
 }
 // Also handle fast swipes where IntersectionObserver never observes the sentinel.
 let raf=0;
 const scroll=()=>{
  if(raf||failed||loading||!queue.more)return;
  raf=requestAnimationFrame(()=>{
   raf=0;
   if(live()&&!failed&&tail.getBoundingClientRect().top<root.getBoundingClientRect().bottom+580)void append();
  });
 };
 function mediaFailed(e){
  if(!live()||!e.target.matches('video[data-home-video],[data-home-post] img'))return;
  if(e.target.closest('[data-home-post]')===root.querySelector('[data-home-post]'))showBackup(root);
 }
 root.addEventListener('error',mediaFailed,true);
 root.addEventListener('scroll',scroll,{passive:true});
 const visible=()=>{if(!document.hidden&&live())paint();};
 document.addEventListener('visibilitychange',visible);
 // A deliberate pull at the very top requests the latest recommendations.
 const refresh=root.querySelector('#umapi-refresh-posts');
 const end=root.querySelector('[data-home-end]');
 if(end)end.onclick=()=>queue.more?append():refreshHome();
 const atEnd=()=>!queue.more&&root.scrollHeight-root.scrollTop-root.clientHeight<14;
 const original=refresh.textContent;
 function homeAgain(e){
  if(!live()||!e.target.closest?.('#tabbar [data-act="tab"][data-arg="home"].on'))return;
  e.preventDefault();e.stopPropagation();
  void refreshHome();
 }
 document.addEventListener('click',homeAgain,true);
 let start=null,armed=false,refreshing=false;
 function cancelPull(){
  start=null;armed=false;
  if(!refreshing){
   refresh.textContent=original;
   if(end)end.textContent='おすすめを更新';
  }
 }
 function beginPull(e){
  cancelPull();
  if(refreshing||postBusy||(root.scrollTop>3&&!atEnd())||e.touches.length!==1||e.target.closest('input,textarea,dialog'))return;
  start={x:e.touches[0].clientX,y:e.touches[0].clientY,bottom:atEnd()&&root.scrollTop>3};
 }
 function movePull(e){
  if(!start)return;
  if(e.touches.length!==1||(start.bottom?!atEnd():root.scrollTop>3))return cancelPull();
  const dx=Math.abs(e.touches[0].clientX-start.x),dy=(e.touches[0].clientY-start.y)*(start.bottom?-1:1);
  if(dy< -6||dx>Math.max(14,dy))return cancelPull();
  // Prepare credentials during the pull, but request no posts unless the user releases past the threshold.
  if(dy>=30&&!start.token&&allowWarm()){
   start.at=Date.now();
   start.token=requestToken().catch(()=>null);
  }
  armed=dy>=54;
  if(start.bottom&&end)end.textContent=armed?'離して更新':'↑ 引いて更新';
  else refresh.textContent=armed?'離して更新':dy>15?'↓ 引いて更新':original;
 }
 async function endPull(){
  const update=armed&&live()&&(start?.bottom?atEnd():root.scrollTop<=3);
  const token=start?.token&&Date.now()-start.at<5000?start.token:undefined;
  cancelPull();
  if(!update)return;
  refreshing=true;refresh.textContent='更新中…';
  try{await refreshHome(token);}finally{refreshing=false;if(live())cancelPull();}
 }
 const gestures={touchstart:beginPull,touchmove:movePull,touchend:endPull,touchcancel:cancelPull};
 for(const [event,handler] of Object.entries(gestures))root.addEventListener(event,handler,{passive:true});
 button.onclick=append;
 registerPhotos(root);paint();
 disposeFeed=()=>{
  disposed=true;marker?.disconnect();photos?.disconnect();
  document.removeEventListener('visibilitychange',visible);
  if(raf)cancelAnimationFrame(raf);
  root.removeEventListener('scroll',scroll);
  root.removeEventListener('error',mediaFailed,true);
  if(end)end.onclick=null;
  button.onclick=null;
  document.removeEventListener('click',homeAgain,true);
  for(const [event,handler] of Object.entries(gestures))root.removeEventListener(event,handler);
 };
}
window.umapiFanFeed=function(horse=''){
 const a=window.umapiAccount;
 horse=Object.hasOwn(horseNames,horse)?horse:'';
 const entry=horse?a.horseFeeds?.[horse]:null,posts=horse?entry?.posts:a.posts,error=horse?entry?.error:a.postsError;
 let h='<section class="sec" '+(horse?'data-horse-feed="'+horse+'"':'')+' style="padding-bottom:16px"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">'+(horse?horseNames[horse]+'のファン投稿':'みんなの投稿')+'</h3><button type="button" class="btn primary sm" id="umapi-compose-fan" data-horse="'+horse+'">＋ 投稿する</button></div>';
 if(!horse&&a.state==='loading')return window.umapiOpeningCover();
 if(a.state==='loading')return h+'<p class="mute">読み込み中…</p></section>';
 if(a.state!=='member')return h+'<p class="mute">ログインするとファンの投稿を閲覧できます。</p></section>';
 if(!horse&&a.managerHorses?.length)h+='<button type="button" class="btn primary block" data-quick-manager-post style="width:100%;margin:0 0 10px;padding:12px;font-weight:700">＋ 馬の日常を投稿する</button>';
 h+='<button type="button" class="btn soft sm" id="umapi-refresh-posts" data-horse="'+horse+'" '+(!Array.isArray(posts)&&!error?'disabled':'')+'>更新</button>';
 if(!horse&&a.managerHorses?.length)h+='<button id="umapi-awaiting" type="button" class="btn sm" hidden style="display:none;margin-left:8px;background:#fff1d6;color:#73430f"></button>';
 if(!horse&&(!Array.isArray(posts)||homeQueues.get(posts)?.intro))h+=galleryPhoto(homeQueues.get(posts)?.turn||0);
 if(!Array.isArray(posts))return h+(error?'<p class="mute" role="status">投稿を取得できませんでした。更新してください。</p>':'<p class="mute" role="status">最新の投稿を読み込み中…</p>')+'</section>';
 if(!posts.length&&horse)h+='<p class="mute" style="margin-top:10px">まだこの馬のファン投稿はありません。最初の投稿をしてみよう！</p>';
 h+=postCards(posts,horse);
 if(!horse)h+='<div data-feed-tail style="display:grid;justify-items:center;gap:6px;padding:14px 0"><span class="mute" role="status"></span><button type="button" class="btn soft sm" hidden>続きを見る</button></div>';
 return h+'</section>';
};
async function refreshHome(pullToken){
 const a=window.umapiAccount;
 if(a?.state!=='member'||postBusy)return;
 const root=document.getElementById('app');
 if(!root?.querySelector('.oshi-strip'))return;
 const button=root.querySelector('#umapi-refresh-posts');
 if(button&&!savingReactions()){button.disabled=true;button.textContent='更新中…';}
 if(await refreshPosts(undefined,pullToken)&&window.umapiAccount===a&&root.querySelector('.oshi-strip')){
  root.scrollTop=0;
  if(typeof toast==='function')toast('おすすめを更新しました');
 }
}
async function refreshPosts(body,pullToken){
 if(postBusy||savingReactions()){if(typeof toast==='function')toast('変更を保存中です。少し待ってからお試しください。');return false;}
 const a=window.umapiAccount;if(a.state!=='member')return false;
 postBusy=true;
 try{const token=body?undefined:(pullToken&&await pullToken?pullToken:requestToken());
  let posts=await getPosts(body,true,token);if(body?.action==='create'){posts=await getPosts(undefined,true,undefined,body.id);if(body.managedHorse){const saved=await accountRequest('/api/posts?managerPosts=1');if(!saved.posts?.some(p=>p.id===body.id&&p.post_kind===body.postKind&&(!body.quickStory||storyActive(p))))throw Error('保存後の取得確認');}else if(!posts.some(p=>p.id===body.id&&p.mine))throw Error('保存後の取得確認');}if(window.umapiAccount!==a)return false;
  installHomePage(a,posts,token);
  if(!body&&a.managerHorses.length)void refreshNotifications(a,token);
  a.postsError=false;a.horseFeeds=Object.create(null);
  if(typeof S!=='undefined'&&S.scroll)S.scroll['fan:home']=0;
  if(body?.action==='create'||body?.action==='delete'||body?.action==='report'){const refreshMedia=async()=>{if(a.managerMediaPending)await a.managerMediaPending;return loadManagerMedia(a);};if(body.quickStory||body.postKind&&body.postKind!=='normal')await refreshMedia();else void refreshMedia();}return true;}
 catch(e){a.postError=e.message;if(typeof toast==='function')toast('投稿を処理できませんでした。通信状況を確認してください。');return false;}
 finally{postBusy=false;if(typeof render==='function')render();}
}
function openPostPicker(horse='',managedOnly=false,initialKind=''){
 const a=window.umapiAccount;
 if(a?.state!=='member'||!a.managerHorses?.length){if(!managedOnly)openFanComposer(horse);return;}
 if(document.getElementById('umapi-post-picker')||document.getElementById('umapi-fan-compose'))return;
 const d=document.createElement('dialog');d.id='umapi-post-picker';
 d.style.cssText='position:fixed;inset:0;margin:auto;width:min(440px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:0;border-radius:18px;padding:18px;background:#fff;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<header style="display:flex;align-items:center;justify-content:space-between"><h2 style="font-size:19px;margin:0">新規投稿</h2><button type="button" class="btn soft" data-close aria-label="閉じる">×</button></header>'+(!managedOnly?'<button type="button" class="btn soft" data-fan style="width:100%;margin-top:14px">自分のアカウントで通常投稿</button>':'')+'<label style="display:block;font-weight:700;margin:18px 0 8px">担当馬として投稿</label><select aria-label="担当馬" style="width:100%;padding:10px;border:1px solid #dfe8e1;border-radius:10px;font:inherit;background:white;color:#193c30">'+a.managerHorses.filter(h=>Object.hasOwn(horseNames,h)).map(h=>'<option value="'+h+'" '+(h===horse?'selected':'')+'>'+horseNames[h]+'</option>').join('')+'</select><div style="display:grid;gap:8px;margin-top:12px">'+(initialKind==='story'?'':'<button type="button" class="btn soft" data-kind="normal" style="text-align:left;padding:12px">通常投稿<br><small>タイムラインに掲載</small></button>')+'<button type="button" class="btn soft" data-kind="story" style="text-align:left;padding:12px">ストーリー<br><small>写真・動画を24時間限定で公開</small></button>'+(initialKind==='story'?'':'<button type="button" class="btn soft" data-kind="reel" '+(a.videoEnabled?'':'disabled')+' style="text-align:left;padding:12px">リール<br><small>動画をリール欄に掲載</small></button>')+'</div>';
 const close=()=>d.close();d.addEventListener('close',()=>d.remove(),{once:true});
 d.onclick=e=>{if(e.target.closest('[data-close]')){close();return;}if(e.target.closest('[data-fan]')){close();openFanComposer(horse);return;}const b=e.target.closest('[data-kind]');if(!b||b.disabled)return;const selected=d.querySelector('select').value;if(!a.managerHorses.includes(selected))return;close();openFanComposer(selected,true,b.dataset.kind);};
 document.body.append(d);d.showModal();
}
function quickPostPrefs(a){
 try{if(a.user?.id)return JSON.parse(localStorage.getItem('umapi.quickPost.v1.'+a.user.id)||'{}')||{};}catch{}return {};
}
function openQuickManagerPost(horse=''){
 const a=window.umapiAccount;if(a?.state!=='member'||!a.managerHorses?.length)return;
 const prev=quickPostPrefs(a),grants=a.managerHorses.filter(h=>Object.hasOwn(horseNames,h));
 const selected=grants.includes(horse)?horse:grants.includes(prev.horse)?prev.horse:grants[0];
 if(selected)openFanComposer(selected,true,'quick');
}
function openFanComposer(horse='',managed=false,kind='normal'){
 const a=window.umapiAccount;
 if(a.state==='guest'){location.href='/account';return;}
 if(a.state!=='member'||document.getElementById('umapi-fan-compose'))return;
 if(managed&&!a.managerHorses?.includes(horse))return;
 if(!['normal','story','reel','quick'].includes(kind)||(!managed&&kind!=='normal'))return;
 const quick=kind==='quick',prefs=quick?quickPostPrefs(a):{};
 const canVideo=managed&&a.videoEnabled===true,maxPhotos=kind==='story'?1:4;
 const d=document.createElement('dialog');d.id='umapi-fan-compose';
 d.style.cssText='width:min(560px,calc(100% - 24px));max-height:90dvh;position:fixed;inset:0;margin:auto;overflow:auto;border:1px solid #e4e8e5;border-radius:20px;padding:0;background:#fff;color:#202522;font:inherit;box-sizing:border-box';
 d.innerHTML=`<style>
 #umapi-fan-compose form{margin:0;padding:16px;display:grid;gap:16px;box-sizing:border-box}
 #umapi-fan-compose *{box-sizing:border-box}
 #umapi-fan-compose [hidden]{display:none!important}
 #umapi-fan-compose .fp-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding-bottom:14px;border-bottom:1px solid #e5e7e6}
 #umapi-fan-compose button{cursor:pointer;font:inherit}
 #umapi-fan-compose .fp-icon{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;border:0;background:transparent;color:#57615b;padding:8px;border-radius:10px}
 #umapi-fan-compose .fp-send{justify-self:end;border:0;border-radius:12px;background:#193c30;color:white;padding:10px 13px;font-weight:700;font-size:13px;white-space:nowrap}
 #umapi-fan-compose .fp-send:disabled{opacity:.45}
 #umapi-fan-compose .fp-chip{position:relative;display:inline-flex;cursor:pointer}
 #umapi-fan-compose .fp-chip input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}
 #umapi-fan-compose .fp-chip span{display:block;border:1px solid #e5e9e6;border-radius:999px;padding:9px 12px;background:#f6f8f6;font-size:14px}
 #umapi-fan-compose .fp-chip input:checked+span{background:#e0efe5;color:#193c30;border-color:#42815e;font-weight:700}
 #umapi-fan-compose .fp-chip input:focus-visible+span{outline:2px solid #42815e}
 #umapi-fan-compose textarea{display:block;width:100%;min-height:140px;resize:vertical;border:0;background:white;padding:8px 0;outline-offset:2px;font:inherit;line-height:1.65;color:#202522}
 #umapi-fan-compose::backdrop{background:#0006}
 @media(max-width:480px){#umapi-fan-compose{width:calc(100% - 16px)!important;max-height:92dvh!important}#umapi-fan-compose form{padding:14px;gap:12px}}
 </style><form>
 <header class="fp-head"><button type="button" id="fp-cancel" aria-label="閉じる" class="fp-icon" style="justify-self:start;font-size:25px">×</button><h2 style="margin:0;font-size:17px;white-space:nowrap">${quick?'馬の日常を投稿':managed?horseNames[horse]+'・'+({normal:'通常投稿',story:'ストーリー',reel:'リール'}[kind]):'新しい投稿'}</h2><button type="submit" id="fp-send" class="fp-send">投稿する</button></header>
 ${quick?'<section><label for="fp-horse" style="font-weight:700;display:block;margin-bottom:6px">投稿する馬</label><select id="fp-horse" style="width:100%;border:1px solid #dfe8e1;border-radius:10px;padding:10px;font:inherit;color:#193c30;background:white">'+a.managerHorses.filter(h=>Object.hasOwn(horseNames,h)).map(h=>'<option value="'+h+'" '+(h===horse?'selected':'')+'>'+horseNames[h]+'</option>').join('')+'</select><div style="display:flex;gap:8px;margin-top:12px"><button type="button" id="fp-quick-photo" class="btn soft" style="flex:1;padding:12px">写真を選ぶ</button><button type="button" id="fp-quick-video" class="btn soft" style="flex:1;padding:12px">動画を選ぶ</button></div></section>':''}
 ${kind==='reel'?'<label style="display:flex;gap:8px;align-items:center;font-size:13px"><input type="checkbox" id="fp-reel-feed"> タイムラインにも掲載する</label>':kind==='story'?'<p style="margin:0;font-size:12px;color:#69736c">24時間限定・タイムラインには掲載されません。</p>':''}<div style="display:flex;gap:12px;align-items:flex-start"><div style="width:42px;height:42px;border-radius:50%;background:#eef1ef;display:grid;place-items:center;flex-shrink:0;overflow:hidden"><img id="fp-avatar" alt="" hidden style="width:100%;height:100%;object-fit:cover"><svg id="fp-avatar-placeholder" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="8" r="4"/><path d="M4 22v-2a8 8 0 0 1 16 0v2"/></svg></div><div style="flex:1;min-width:0"><b id="fp-name" style="overflow-wrap:anywhere"></b><textarea id="fp-body" aria-label="投稿本文" maxlength="500" placeholder="${quick?'ひとこと（任意）':'馬の話や今日のできごと…'}" ${quick?'style="min-height:64px"':''}></textarea></div></div>
 ${managed&&kind!=='story'?'<label style="display:flex;align-items:flex-start;gap:10px;padding:12px;border-radius:12px;background:#edf6ef;font-size:14px;line-height:1.6"><input id="fp-activity" type="checkbox" style="width:18px;height:18px;flex:none;accent-color:#286348"><span><b>応援活動報告として投稿</b>（任意）<br><small>タイムラインに公開し、この馬を応援した人に通知します。</small></span></label>':''}
 <div id="fp-photo-area" hidden><div id="fp-preview" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"></div><p id="fp-photo-count" class="mute" style="font-size:12px;margin-top:8px"></p></div>
 <div id="fp-video-area" hidden style="position:relative"><video id="fp-video-preview" controls playsinline preload="metadata" style="display:block;width:100%;max-height:260px;background:#151515;border-radius:10px"></video><button type="button" id="fp-remove-video" aria-label="動画を外す" class="fp-icon" style="position:absolute;right:4px;top:4px;background:white">×</button><p class="mute" id="fp-video-info" style="font-size:12px"></p></div><div style="display:flex;align-items:center;gap:4px"><input type="file" id="fp-file" accept="image/jpeg,image/png,image/webp" ${maxPhotos>1?'multiple':''} hidden><button type="button" id="fp-pick" ${kind==='reel'?'hidden':''} class="fp-icon" aria-label="写真を追加（最大${maxPhotos}枚）"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 3-3 6 6"/></svg></button><input type="file" id="fp-video-file" accept="video/mp4,video/quicktime,.mp4,.mov" hidden><button type="button" id="fp-pick-video" ${managed?'':'hidden'} class="fp-icon" aria-label="動画を追加" title="MP4/MOV・100MB・60秒以内"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="13" height="14" rx="2"/><path d="m16 10 5-3v10l-5-3"/></svg></button><button type="button" id="fp-hash" class="fp-icon" aria-label="ハッシュタグを入力" style="font-size:25px">#</button><span id="fp-count" style="margin-left:auto;font-size:12px;color:#69736c">0 / 500</span></div>
 ${quick?'<section style="display:flex;flex-wrap:wrap;gap:6px">'+['今日の様子🐴','放牧中！','練習頑張りました！','ご飯タイム🥕','今日も元気です！'].map(t=>'<button type="button" class="btn soft sm" data-quick-caption="'+t+'">'+t+'</button>').join('')+'</section><section style="border-top:1px solid #e5e7e6;padding-top:12px;display:grid;gap:10px"><b>掲載する場所</b><label><input id="fp-quick-feed" type="checkbox"> 通常投稿</label><label><input id="fp-quick-story" type="checkbox"> ストーリー（24時間）</label><label><input id="fp-quick-reel" type="checkbox"> リール（動画のみ）</label><small id="fp-quick-note" class="mute"></small><button type="submit" id="fp-quick-send" class="btn primary" style="width:100%;padding:13px">まとめて投稿する</button></section>':''}
 <section ${managed?'hidden':''} style="border-top:1px solid #e5e7e6;padding-top:16px"><div style="display:flex;gap:10px;align-items:center"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#57615b" stroke-width="1.8" stroke-linejoin="round"><path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="8" cy="8" r="1.5"/></svg><div><b>馬をタグ付けする</b><div style="font-size:12px;color:#69736c;margin-top:4px">任意・複数選択可能</div></div></div><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><label class="fp-chip"><input type="checkbox" name="horse" value="solaris"><span>＋ ソラリス</span></label><label class="fp-chip"><input type="checkbox" name="horse" value="dorado"><span>＋ ドラド</span></label><label class="fp-chip"><input type="checkbox" name="horse" value="meisa"><span>＋ メイサ</span></label></div></section>
 <p style="font-size:11px;color:#69736c;margin:0;line-height:1.5">ログイン済みの利用者に公開されます。許可のある写真のみ投稿し、個人情報は載せないでください。</p><p id="fp-status" role="status" style="font-size:13px;margin:0;color:#a43b32" hidden></p></form>`;
 document.body.append(d);const form=d.querySelector('form'),q=id=>d.querySelector('#fp-'+id);
 let photos=[],busy=false,processing=false,postId=crypto.randomUUID(),videoFile=null,videoUrl='',videoDuration=0,videoPoster='',uploadAttempted=false;
 let lockedQuick=null;
 const activity=q('activity'),feedOption=q(quick?'quick-feed':'reel-feed');
 if(activity)activity.onchange=()=>{
  if(activity.checked&&feedOption)feedOption.checked=true;
  controls();
 };
 const hasPhoto=()=>photos.length>0;
 if(quick){q('quick-feed').checked=prefs.feed!==false;q('quick-story').checked=prefs.story!==false;q('quick-reel').checked=prefs.reel!==false;
 q('horse').onchange=()=>{horse=q('horse').value;q('name').textContent=horseNames[horse]+'の管理者';};
 q('quick-photo').onclick=()=>q('file').click();q('quick-video').onclick=()=>q('video-file').click();
 for(const el of d.querySelectorAll('[data-quick-caption]'))el.onclick=()=>{q('body').value=el.dataset.quickCaption;controls();};
 for(const k of ['feed','story','reel'])q('quick-'+k).onchange=()=>controls();
 }
 const quickSelection=()=>({feed:q('quick-feed').checked,story:q('quick-story').checked&&(hasPhoto()||!!videoFile),reel:q('quick-reel').checked&&!!videoFile});
 const selectionKind=s=>s.reel?(s.feed?'reel_feed':'reel'):s.feed?'normal':'story';
 q('name').textContent=managed?horseNames[horse]+'の管理者':(a.user.name||'うまぴユーザー');
 const avatar=safePhoto(a.profile?.photo);if(avatar){q('avatar').src=avatar;q('avatar').hidden=false;q('avatar-placeholder').style.display='none';}
 const controls=()=>{for(const el of form.elements)el.disabled=busy||processing;q('send').disabled=busy||processing||(kind==='reel'?!videoFile:kind==='story'?(!hasPhoto()&&!videoFile):(!q('body').value.trim()&&!hasPhoto()&&!videoFile));q('count').textContent=q('body').value.length+' / 500';q('pick').disabled=busy||processing||photos.length>=maxPhotos||!!videoFile||kind==='reel';q('pick-video').disabled=busy||processing||hasPhoto()||!!videoFile||!canVideo;q('remove-video').disabled=busy||processing;q('pick-video').title=a.videoEnabled?'MP4/MOV・100MB・60秒以内':'動画ストレージの接続準備中';
 if(quick){const s=quickSelection(),n=Number(s.feed)+Number(s.story)+Number(s.reel);
 q('quick-story').disabled=busy||processing||!!lockedQuick||(!hasPhoto()&&!videoFile);q('quick-reel').disabled=busy||processing||!!lockedQuick||!videoFile;
 q('quick-feed').disabled=busy||processing||!!lockedQuick;q('horse').disabled=busy||processing||!!lockedQuick;
 q('quick-photo').disabled=q('pick').disabled||!!lockedQuick;q('quick-video').disabled=q('pick-video').disabled||!!lockedQuick;
 if(lockedQuick){q('pick').disabled=true;q('pick-video').disabled=true;q('remove-video').disabled=true;q('body').disabled=true;q('hash').disabled=true;for(const el of d.querySelectorAll('[data-quick-caption],[data-remove-photo]'))el.disabled=true;}
 q('quick-note').textContent=s.story&&photos.length>1?(s.feed?'ストーリーには1枚目の写真を掲載します。':'ストーリーのみの場合は写真を1枚にしてください。'):!hasPhoto()&&!videoFile?'写真・動画を選ぶと掲載先を選べます。':'掲載先を選んで一括投稿できます。';
 q('send').disabled=q('send').disabled||n===0||(!s.feed&&!s.reel&&photos.length>1);q('quick-send').disabled=q('send').disabled;q('quick-send').textContent=n?n+'か所にまとめて投稿する':'掲載先を選択してください';
 }
 if(activity){
  activity.disabled=busy||processing||!!lockedQuick;
  if(activity.checked&&feedOption)feedOption.disabled=true;
 }
 };
 const preview=()=>{q('photo-area').hidden=!photos.length;q('photo-count').textContent=photos.length+' / '+maxPhotos+'枚';q('preview').innerHTML=photos.map((src,i)=>'<div style="position:relative;min-width:0"><img alt="写真 '+(i+1)+'" src="'+src+'" style="width:100%;height:140px;object-fit:contain;background:#f3f5f3;border-radius:10px"><button type="button" data-remove-photo="'+i+'" aria-label="写真 '+(i+1)+'を外す" class="fp-icon" style="position:absolute;right:4px;top:4px;background:white">×</button></div>').join('');controls();};
 q('preview').onclick=e=>{const b=e.target.closest('[data-remove-photo]');if(!b||busy||processing||lockedQuick)return;photos.splice(Number(b.dataset.removePhoto),1);preview();};
 q('body').addEventListener('input',controls);
 q('pick').onclick=()=>q('file').click();
 const clearVideo=()=>{const v=q('video-preview');v.pause();v.removeAttribute('src');v.load();if(videoUrl)URL.revokeObjectURL(videoUrl);videoUrl='';videoFile=null;videoDuration=0;videoPoster='';q('video-area').hidden=true;q('video-file').value='';if(uploadAttempted){postId=crypto.randomUUID();uploadAttempted=false;}controls();};
 q('pick-video').onclick=()=>q('video-file').click();
 q('remove-video').onclick=clearVideo;
 q('video-file').onchange=async()=>{
  const file=q('video-file').files?.[0];q('video-file').value='';if(!file||hasPhoto()||!canVideo)return;
  const mediaType=phoneVideoType(file);
   if(!mediaType){q('status').textContent='MP4またはMOV形式の動画を選択してください。';return;}
   if(file.size<1||file.size>PHONE_VIDEO_MAX){q('status').textContent='動画は100MB以下です（選択した動画：'+(file.size/1000000).toFixed(1)+'MB）。';return;}
  processing=true;controls();q('status').textContent='動画を確認しています…';
  const normalized=file.type===mediaType?file:new File([file],file.name,{type:mediaType});
   const url=URL.createObjectURL(normalized),v=q('video-preview');
  try{await new Promise((resolve,reject)=>{const timer=setTimeout(()=>finish(false),10000);function finish(ok){clearTimeout(timer);v.onloadedmetadata=null;v.onerror=null;ok?resolve():reject(Error('video'));}v.onloadedmetadata=()=>finish(true);v.onerror=()=>finish(false);v.src=url;v.load();});
  if(!Number.isFinite(v.duration)||v.duration<=0||v.duration>60||!v.videoWidth)throw Error('duration');
  videoFile=normalized;videoUrl=url;videoDuration=v.duration;q('status').textContent='サムネイルを準備しています…';videoPoster=await prepareFirstFrame(v);q('video-info').textContent=videoDuration.toFixed(1)+'秒 / '+(file.size/1000000).toFixed(1)+'MB';q('video-area').hidden=false;q('status').textContent='';
  }catch{v.removeAttribute('src');v.load();URL.revokeObjectURL(url);q('status').textContent='動画を読み込めませんでした。60秒以内のMP4/MOVを選択してください。端末で再生できない形式の場合は互換性の高い形式で保存してください。';}
  finally{processing=false;controls();}
 };

 q('hash').onclick=()=>{const el=q('body');if(el.value.length>=500)return;el.setRangeText('#',el.selectionStart,el.selectionEnd,'end');el.focus();controls();};
 for(const el of form.querySelectorAll('input[name=horse]')){const update=()=>{el.nextElementSibling.textContent=(el.checked?'✓ ':'＋ ')+horseNames[el.value];};el.checked=el.value===horse;update();el.addEventListener('change',update);}
 q('status').hidden=false;preview();
 q('file').onchange=async()=>{
 const files=Array.from(q('file').files||[]);q('file').value='';if(!files.length||videoFile||kind==='reel')return;
 if(files.length+photos.length>maxPhotos){q('status').textContent='写真は1投稿につき'+maxPhotos+'枚までです。';return;}
 processing=true;controls();q('status').textContent='写真を準備しています…';const next=[];
 try{for(const file of files){let url;try{
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('image');
 url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();if(!img.width||!img.height)throw Error('image');
 const scale=Math.min(1,900/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 let data='';for(const quality of [.78,.6,.4,.25]){data=postPhoto(canvas.toDataURL('image/jpeg',quality));if(data)break;}if(!data)throw Error('image');next.push(data);
 }finally{if(url)URL.revokeObjectURL(url);}}photos.push(...next);q('status').textContent='';}
 catch{q('status').textContent='15MB以下のJPEG・PNG・WebP写真を選択してください。';}
 finally{processing=false;preview();}
 };
 q('cancel').onclick=()=>{if(!busy&&!processing)d.close();};d.addEventListener('cancel',e=>{if(busy||processing)e.preventDefault();});d.addEventListener('close',()=>{clearVideo();d.remove();});
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||processing)return;const body=q('body').value.trim();
  if((kind==='reel'&&!videoFile)||(kind==='story'&&!hasPhoto()&&!videoFile)||(!body&&!hasPhoto()&&!videoFile)){q('status').textContent='文章・写真・動画のいずれかを追加してください。';return;}
  if(window.umapiAccount!==a||managed&&!a.managerHorses?.includes(horse))return;
  const selected=quick?(lockedQuick||quickSelection()):null;
  if(quick&&(!selected.feed&&!selected.story&&!selected.reel||!selected.feed&&!selected.reel&&photos.length>1))return;
  if(quick)lockedQuick=selected;
  busy=true;controls();q('status').textContent='投稿しています…';
  try{
   if(videoFile){
    uploadAttempted=true;const ticket=await accountRequest('/api/posts',{action:'reserveVideo',id:postId,size:videoFile.size,contentType:videoFile.type,managedHorse:horse});
    if(!ticket.uploaded){
     if(typeof ticket.pathname!=='string'||typeof ticket.token!=='string')throw Error('ticket');
     await putVideo(ticket.pathname,videoFile,{access:'private',token:ticket.token,contentType:videoFile.type,multipart:videoFile.size>10000000,onUploadProgress:p=>{q('status').textContent='動画を送信中… '+Math.round(p.percentage)+'%';}});
    }
    q('status').textContent='動画投稿を保存しています…';
   }
   const ok=await refreshPosts({action:'create',id:postId,activityReport:!!activity?.checked,horseIds:managed?[horse]:Array.from(form.querySelectorAll('input[name=horse]:checked'),el=>el.value),body,photos,postKind:quick?selectionKind(selected):kind==='reel'&&q('reel-feed')?.checked?'reel_feed':kind,...(quick?{quickStory:selected.story}:{}),...(managed?{managedHorse:horse}:{}),...(videoFile?{video:true,videoPoster}:{})});
   if(ok){if(quick&&a.user?.id){try{localStorage.setItem('umapi.quickPost.v1.'+a.user.id,JSON.stringify({horse,feed:selected.feed,story:q('quick-story').checked,reel:q('quick-reel').checked}));}catch{}}d.close();if(typeof toast==='function')toast('投稿しました');}
   else q('status').textContent='保存結果を確認できませんでした。もう一度お試しください。'+(a.postError?'（'+a.postError+'）':'');
  }catch(err){const messages={video_limit:'動画の保存上限に達しました。不要な動画を削除してください。',video_expired:'アップロードの有効期限が切れました。もう一度お試しください。',video_retry:'保存枠を確保できませんでした。もう一度お試しください。',video_reservation:'動画の予約が一致しません。動画を選び直してください。',video_invalid:'動画の形式または容量を確認できませんでした。選び直してください。',video_disabled:'動画ストレージに接続できません。',manager_required:'担当馬の投稿権限を確認できません。'};if(err.apiCode==='video_expired'){postId=crypto.randomUUID();uploadAttempted=false;}q('status').textContent=messages[err.apiCode]||'動画の送信に失敗しました。通信状況を確認して再試行してください。'+(/^F\d{3}/.test(err.message)?'（'+err.message+'）':'（アップロード通信）');}
  finally{busy=false;controls();}
 };
 d.showModal();
}
async function openFanComments(postId){
 if(document.getElementById('umapi-fan-comments'))return;
 const account=window.umapiAccount;
 const d=document.createElement('dialog');d.id='umapi-fan-comments';d.dataset.postId=postId;d.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:1px solid #e5e9e6;border-radius:20px;padding:18px;background:white;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e5e9e6;padding-bottom:10px"><h2 style="margin:0;font-size:18px">コメント</h2><button type="button" id="fc-close" aria-label="閉じる" style="border:0;background:transparent;font-size:24px;min-width:44px;min-height:44px">×</button></div><div id="fc-list" style="min-height:100px;padding:12px 0"></div><form style="display:flex;gap:8px;align-items:center"><textarea id="fc-body" aria-label="コメント本文" maxlength="500" rows="2" placeholder="コメントを入力…" style="flex:1;min-width:0;border:1px solid #dce4de;border-radius:12px;padding:10px;font:inherit"></textarea><button type="submit" class="btn primary sm">送信</button></form><p id="fc-status" role="status" style="font-size:12px"></p>';
 document.body.append(d);const q=id=>d.querySelector('#fc-'+id),form=d.querySelector('form');let busy=false,commentId=crypto.randomUUID();
 const controls=()=>{for(const el of form.elements)el.disabled=busy;q('close').disabled=busy;for(const el of q('list').querySelectorAll('button'))el.disabled=busy;};
 async function load(action='comments',extra={}){
  if(busy)return false;busy=true;controls();q('status').textContent=action==='comment'?'送信中…':'読み込み中…';
  try{const data=await accountRequest('/api/posts',{action,id:postId,...extra});if(!Array.isArray(data.comments))throw Error('comments');
   q('list').innerHTML=data.comments.length?data.comments.map(c=>/^[0-9a-f-]{36}$/i.test(c.id)?'<div style="padding:12px 0;border-bottom:1px solid #eef1ee"><div style="display:flex;justify-content:space-between;gap:8px">'+memberName(c.author_id,c.author,c.mine)+'<button type="button" class="btn soft sm" data-comment="'+c.id+'" data-kind="'+(c.mine?'deleteComment':'reportComment')+'">'+(c.mine?'削除':'通報')+'</button></div><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+postEscape(c.body)+'</p></div>':'').join(''):'<p class="mute">まだコメントはありません。</p>';
   q('status').textContent='';if(Number.isInteger(data.commentCount))setCommentCount(account,postId,data.commentCount);return true;
  }catch(e){q('status').textContent='コメントを処理できませんでした。再試行してください。（'+e.message+'）';return false;}finally{busy=false;controls();}
 }
 q('close').onclick=()=>d.close();d.addEventListener('cancel',e=>{if(busy)e.preventDefault();});d.addEventListener('close',()=>d.remove());
 form.onsubmit=async e=>{
  e.preventDefault();const original=q('body').value,body=original.trim();if(!body||busy)return;
  const p=findReactionPost(account,postId),previous=Number(p?.comments)||0;
  const savedList=q('list').innerHTML;
  const pending=document.createElement('div');pending.style.cssText='padding:12px 0;border-bottom:1px solid #eef1ee;opacity:.7';
  const author=document.createElement('b');author.textContent=account.user?.name||'うまぴユーザー';
  const message=document.createElement('p');message.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere';message.textContent=body;
  const status=document.createElement('small');status.textContent='送信中…';
  pending.append(author,message,status);
  if(q('list').querySelector('.mute'))q('list').replaceChildren();
  q('list').append(pending);q('body').value='';setCommentCount(account,postId,previous+1);
  if(await load('comment',{body,commentId})){commentId=crypto.randomUUID();}
  else{q('list').innerHTML=savedList;q('body').value=original;setCommentCount(account,postId,previous);}
 };
 q('list').onclick=async e=>{const b=e.target.closest('[data-comment]');if(!b||busy)return;if(confirm(b.dataset.kind==='deleteComment'?'コメントを削除しますか？':'コメントを通報して非表示にしますか？'))await load(b.dataset.kind,{commentId:b.dataset.comment});};
 d.showModal();await load();
}
window.umapiManagerEntry=function(){
 const a=window.umapiAccount;if(a?.state!=='member')return '';const saved='<div class="sec"><button type="button" data-horse-guide class="btn soft block" style="width:100%;margin-bottom:10px">3つの質問で推し馬を探す</button><button type="button" data-gift-album class="btn primary block" style="width:100%;margin-bottom:10px">思い出アルバム・ギフト特典</button><button type="button" data-support-memories class="btn soft block" style="width:100%;margin-bottom:10px;background:#eaf2e8;color:#193c30;font-weight:700">♡ 推し馬との思い出</button><a class="btn soft block" style="display:block;width:100%;box-sizing:border-box;text-align:center;text-decoration:none;margin-bottom:8px" href="/guide">うまぴの使い方ガイド</a><button type="button" class="btn soft" style="width:100%" data-liked-posts>いいねした投稿</button><p class="mute" style="font-size:11px;line-height:1.6;margin-top:8px">テスト版ではサービス改善のため、利用日とリール・ストーリーの閲覧を日単位で記録します。<a href="/legal" style="text-decoration:underline">利用規約・プライバシーポリシー</a></p></div>'+(a.platformOwner===true?'<div class="sec"><h3>うまぴ運営者専用</h3><p class="mute" style="font-size:12px;margin:8px 0">全頭の支援・収益・利用状況</p><button type="button" class="btn primary block" id="umapi-owner-open">経営ダッシュボード</button><button type="button" class="btn soft block" style="margin-top:8px;width:100%" id="umapi-owner-members">ユーザー管理</button><button type="button" class="btn soft block" style="margin-top:8px;width:100%" id="umapi-owner-listings">掲載馬・発信者管理</button><button type="button" class="btn soft block" style="margin-top:8px;width:100%" id="umapi-owner-feedback">旧アプリ内アンケート結果</button><button type="button" class="btn soft block" style="margin-top:8px;width:100%" id="umapi-owner-monitor">モニター招待管理</button></div>':'');if(!a.managerHorses?.length)return saved;
 return saved+'<div class="sec"><h3>馬の管理</h3><p class="mute" style="margin:6px 0 10px">担当馬の日常をファンに届けましょう。</p><button type="button" class="btn primary" style="width:100%" id="umapi-manager-open">馬の管理画面</button><h3 style="margin:16px 0 6px;font-size:14px">支援・お礼動画</h3>'+a.managerHorses.filter(h=>Object.hasOwn(horseNames,h)).map(h=>'<button type="button" class="btn soft block" data-direct-support="'+h+'" style="margin-top:8px;text-align:left;padding:12px">💌 '+horseNames[h]+'｜支援管理<span data-awaiting-horse="'+h+'"></span></button>').join('')+'</div>';
};

function mountMonitorParticipants(panel,live){
 const el=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const box=el('div',undefined,'margin-top:12px;border-top:1px solid #dfe8e1;padding-top:12px');
 const toggle=el('button','テスト参加者一覧を表示');toggle.type='button';toggle.className='btn soft block';
 const details=el('div');box.append(toggle,details);panel.append(box);
 let opened=false,page=1,busy=false,generation=0;
 const date=v=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});};
 async function load(){
  if(!opened||busy||!live())return;busy=true;const request=++generation;
  details.replaceChildren(el('p','参加者情報を取得中…','font-size:12px'));
  try{
   const r=await accountRequest('/api/posts',{action:'ownerMonitorParticipants',page});
   if(!opened||!live()||generation!==request)return;
   if(r.test!==true||r.page!==page||!Array.isArray(r.entries))throw Error('participant_data');
   details.replaceChildren(el('p','運営者限定・テスト参加者の個人情報です。外部共有しないでください。','font-size:12px;color:#63716a;line-height:1.6;margin:10px 0'));
   for(const x of r.entries){
    const card=el('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:12px;margin:8px 0;overflow-wrap:anywhere');
    card.append(el('strong',x.name||'名前未登録','display:block'),el('p',x.email,'margin:4px 0;overflow-wrap:anywhere;font-size:13px'),el('small',(x.active?'利用許可中':'利用停止中')+' ・ '+(!x.registered?'アカウント未登録':!x.verified?'メール未認証':x.complete?'登録完了':'メール認証済み・登録途中'),'color:#63716a;display:block;margin-bottom:8px'));
    if(x.registered){
     const dl=el('dl',undefined,'display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:5px 8px;margin:0;font-size:12px');
     const item=(key,value)=>dl.append(el('dt',key,'color:#63716a'),el('dd',String(value),'margin:0;overflow-wrap:anywhere'));
     item('アカウント登録日時',date(x.registered_at));
     item('最終ログイン（残存セッション）',r.loginAvailable?date(x.last_login):'取得不可');
     item('最終利用日（日本時間）',x.last_active_day||'未利用');
     item('累計利用日数',x.used_days+'日');
     item('現在の推し馬数',x.horses+'頭');
     item('テストギフト決済件数',x.orders+'件');
     card.append(dl);
    }
    details.append(card);
   }
   if(!r.entries.length)details.append(el('p','対象のテスト参加者はいません。','font-size:12px'));
   details.append(el('p','利用日数・決済は招待登録以降。推し馬は現在の登録数。ログインは残存する認証セッションの作成日時のため、過去のログインすべてを保証しません。最終利用日もご確認ください。実際の請求はありません。','font-size:11px;color:#63716a;line-height:1.6'));
   const nav=el('div',undefined,'display:flex;flex-wrap:wrap;gap:8px;align-items:center');
   const btn=(label,disabled,fn)=>{const b=el('button',label);b.type='button';b.className='btn soft sm';b.disabled=disabled;b.onclick=fn;nav.append(b);};
   btn('前へ',page===1,()=>{page--;void load();});nav.append(el('small',page+'ページ'));
   btn('次へ',!r.hasMore,()=>{page++;void load();});btn('更新',false,()=>void load());details.append(nav);
  }catch(e){if(opened&&live()&&generation===request){details.replaceChildren(el('p',e.apiCode==='test_disabled'?'テスト参加者一覧は無効になっています。':'参加者情報を取得できませんでした。','font-size:12px'));const retry=el('button','再試行');retry.type='button';retry.className='btn soft sm';retry.onclick=()=>void load();details.append(retry);}}
  finally{if(generation===request)busy=false;}
 }
 toggle.onclick=()=>{opened=!opened;toggle.textContent=opened?'テスト参加者一覧を閉じる':'テスト参加者一覧を表示';if(opened){page=1;void load();}else{generation++;busy=false;details.replaceChildren();}};
}
async function mountMonitorSummary(panel){
 const account=window.umapiAccount;
 const live=()=>panel.isConnected&&window.umapiAccount===account&&account?.platformOwner===true;
 const el=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const message=el('p','モニター集計を取得中…','font-size:12px;color:#63716a');panel.append(message);
 try{
  const r=await accountRequest('/api/posts',{action:'ownerMonitorSummary'});if(!live())return;
  const m=r.summary,keys=['invited','stopped','registered','complete','used','repeated','today_active','week_active','supporters','orders','gross'];
  if(r.test!==true||!m||!keys.every(k=>Number.isSafeInteger(m[k])&&m[k]>=0)||m.complete>m.registered||m.registered>m.invited||m.repeated>m.used||m.supporters>m.registered)throw Error('monitor_summary');
  message.remove();const n=v=>v.toLocaleString('ja-JP'),pct=(a,b)=>b?Math.round(a/b*100)+'%':'—';
  const progress=el('div',undefined,'background:#f5f8f5;border:1px solid #dfe8e1;border-radius:12px;padding:12px;margin:8px 0');
  progress.append(el('small','登録完了・目標20人'),el('strong',n(m.complete)+' / 20人','display:block;font-size:24px;margin:5px 0'));
  const bar=el('progress',undefined,'width:100%;height:12px;accent-color:#408354');bar.max=20;bar.value=Math.min(m.complete,20);bar.setAttribute('aria-label','モニター登録完了進捗');progress.append(bar,el('small',m.complete>=20?'目標達成':'あと '+(20-m.complete)+' 人','display:block;color:#63716a'));panel.append(progress);
  const grid=el('div',undefined,'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0');
  const tile=(label,value,note)=>{const t=el('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:10px;min-width:0;overflow-wrap:anywhere');t.append(el('small',label,'color:#63716a'),el('strong',value,'display:block;font-size:20px;margin:4px 0'),el('small',note,'font-size:11px;color:#63716a'));grid.append(t);};
  tile('招待登録',''+n(m.invited)+'人','停止済み '+n(m.stopped)+'人を含む');
  tile('メール認証済み',n(m.registered)+'人','登録完了前を含む');
  tile('利用した人数',n(m.used)+'人','利用日を1日以上記録');
  tile('2日以上利用',n(m.repeated)+'人',pct(m.repeated,m.used)+'（利用者のうち）');
  tile('今日の利用',n(m.today_active)+'人','日本時間');
  tile('直近7日間の利用',n(m.week_active)+'人','今日を含む');
  tile('テスト支援者',n(m.supporters)+'人',pct(m.supporters,m.complete)+'（登録完了者のうち）');
  tile('テスト支援額','¥'+n(m.gross),n(m.orders)+'件・実収益ではありません');
  panel.append(grid,el('p','開発用会員は除外。モニター招待登録後の利用日・テスト決済を集計します。停止済み参加者の過去実績も含みます。利用日は日単位の記録であり、招待当日の時刻は区別できません。Googleフォームの回答は別集計です。','font-size:11px;color:#63716a;line-height:1.65'));
  if(r.participantDetails===true)mountMonitorParticipants(panel,live);
 }catch{if(live())message.textContent='モニター集計を取得できませんでした。最新情報に更新してください。';}
}
function renderOwnerDashboard(body,data,loadAudience,loadBehavior,loadTrend){
 const keys=['orders','quantity','gross','horseAmount','estimatedFee','platformGross','platformNet'];
 const valid=p=>p&&keys.every(k=>Number.isSafeInteger(p[k])&&p[k]>=0)&&p.gross===p.horseAmount+p.platformGross&&p.platformGross===p.estimatedFee+p.platformNet;
 if(data?.test!==true||data.estimate!==true||!['month','all'].every(k=>valid(data[k]?.total)&&Object.keys(horseNames).every(h=>valid(data[k]?.horses?.[h]))&&Object.keys(supportGifts).every(g=>valid(data[k]?.gifts?.[g])))||!['verified_members','month_posts','month_posters','month_supporters'].every(k=>Number.isSafeInteger(Number(data.metrics?.[k]))&&Number(data.metrics[k])>=0))throw Error('owner_data');
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const money=n=>'¥'+Number(n).toLocaleString('ja-JP'),num=n=>Number(n).toLocaleString('ja-JP');
 const grid=()=>make('div',undefined,'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0');
 const tile=(label,value,hint)=>{const e=make('div',undefined,'padding:12px;border:1px solid #dfe8e1;border-radius:12px;min-width:0;overflow-wrap:anywhere;background:#f5f8f5');e.append(make('small',label,'color:#63716a'),make('strong',value,'display:block;font-size:22px;margin:5px 0'),make('small',hint,'font-size:11px;color:#63716a'));return e;};
 const section=title=>{const e=make('section',undefined,'border-top:1px solid #dfe8e1;margin-top:16px;padding-top:12px');e.append(make('b',title,'display:block;margin-bottom:8px'));return e;};
 const line=(label,value)=>{const e=make('div',undefined,'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid #edf0ed;font-size:13px');e.append(make('span',label),make('b',value,'white-space:nowrap'));return e;};
 body.replaceChildren();body.append(make('p','運営者限定・テスト試算。馬側70％、サービス手数料30％、決済費用は仮の3.6％をうまぴが負担。実際の入金・利益・振込ではありません。','font-size:12px;line-height:1.65;color:#77613b;background:#fff4d9;padding:10px;border-radius:9px'));
 const monitor=section('テスト参加者の利用状況');body.append(monitor);void mountMonitorSummary(monitor);
 const tabs=grid(),content=make('div');const buttons={};
 function draw(period){
  for(const [k,b] of Object.entries(buttons)){b.className='btn '+(k===period?'primary':'soft');b.setAttribute('aria-pressed',String(k===period));}
  const p=data[period],t=p.total;content.replaceChildren();const top=grid();top.append(tile('支援総額',money(t.gross),num(t.orders)+'件の決済完了'),tile('うまぴ取り分（試算）',money(t.platformNet),'決済費用控除後・運営費控除前'),tile('馬側還元予定（試算）',money(t.horseAmount),'全頭合計'),tile('推定決済手数料',money(t.estimatedFee),'うまぴ負担'));content.append(top,line('サービス手数料（控除前）',money(t.platformGross)));
  const trends=section('日別・曜日別の支援実績');content.append(trends);if(typeof loadTrend==='function')loadTrend(trends);
  const horses=section('馬ごとの支援・還元額');for(const [h,v] of Object.entries(p.horses)){const card=make('div',undefined,'border:1px solid #dfe8e1;border-radius:12px;padding:10px;margin:8px 0');card.append(make('b',horseNames[h]),line('支援総額',money(v.gross)),line('馬側還元予定（試算）',money(v.horseAmount)),line('うまぴ取り分（試算）',money(v.platformNet)),make('small',num(v.orders)+'件の決済完了','color:#63716a'));horses.append(card);}content.append(horses);
  const gifts=section('ギフト別の実績');for(const [k,v] of Object.entries(p.gifts)){const g=supportGifts[k];gifts.append(line(g.icon+' '+g.name,money(v.gross)),make('small',num(v.orders)+'件 / '+num(v.quantity)+'個','display:block;color:#63716a;margin-bottom:8px'));}content.append(gifts);
  const activity=section('利用状況（今月・現在）'),stats=grid();stats.append(tile('認証済み登録者',num(data.metrics.verified_members),'現在の人数'),tile('今月の投稿者',num(data.metrics.month_posters),'投稿した会員数'),tile('今月の投稿',num(data.metrics.month_posts),'現存する投稿数'),tile('今月の支援者',num(data.metrics.month_supporters),'決済完了した人数'));activity.append(stats,make('small','投稿者数はログイン利用者数ではありません。削除済み投稿・サンプル投稿は除外。','color:#63716a;line-height:1.6'));content.append(activity);
  const behavior=section('ユーザー行動分析（固定期間）');content.append(behavior);if(typeof loadBehavior==='function')void loadBehavior(behavior);
  const audience=section('客層分析');content.append(audience);if(typeof loadAudience==='function')void loadAudience(audience,period);
  content.append(make('p','今月は日本時間の決済確認日で集計。返金、税金、実際の決済手数料、振込費用、その他運営費は未反映。精算・送金操作は未実装。','font-size:12px;color:#63716a;line-height:1.65;margin-top:12px'));
 }
 for(const [k,label] of [['month','今月'],['all','累計']]){const b=make('button',label);b.type='button';b.onclick=()=>draw(k);buttons[k]=b;tabs.append(b);}body.append(tabs,content);draw('month');
}
function renderAudience(panel,data,period){
 const dimensions={age:'年代',gender:'性別',region:'居住地域',interests:'馬との関わり',source:'認知経路'};
 if(data?.test!==true||data.period!==period||data.minGroup!==5||!Object.keys(dimensions).every(k=>Array.isArray(data.groups?.[k])))throw Error('audience_data');
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const select=make('select',undefined,'width:100%;font:inherit;font-size:16px;padding:9px;border:1px solid #ccd6cf;border-radius:10px;background:white;margin:8px 0');select.setAttribute('aria-label','分析する客層');
 for(const [key,label] of Object.entries(dimensions)){const opt=make('option',label);opt.value=key;select.append(opt);}
 const detail=make('div');detail.setAttribute('aria-live','polite');
 const num=n=>Number(n).toLocaleString('ja-JP'),money=n=>'¥'+num(n);
 function draw(){
  detail.replaceChildren();const rows=data.groups[select.value]||[];
  if(!rows.length)detail.append(make('p','表示できる集計はまだありません。','font-size:13px;color:#63716a;padding:12px 0'));
  const ageOrder=['18歳未満','18〜19歳','20代','30代','40代','50代','60代','70歳以上','未回答'];
  const sorted=[...rows].sort((a,b)=>select.value==='age'?ageOrder.indexOf(a.label)-ageOrder.indexOf(b.label):(b.gross??-1)-(a.gross??-1)||b.members-a.members);
  for(const row of sorted){
   if(typeof row.label!=='string'||!Number.isSafeInteger(row.members)||row.members<5)continue;
   const e=make('div',undefined,'border:1px solid #dfe8e1;border-radius:11px;padding:10px;margin:8px 0');
   e.append(make('b',row.label),make('p','登録者 '+num(row.members)+'人','font-size:12px;color:#63716a;margin:5px 0'));
   if(Number.isSafeInteger(row.supporters)&&row.supporters>=5&&row.supporters<=row.members&&Number.isSafeInteger(row.gross)&&row.gross>=0){
    e.append(make('strong',money(row.gross),'display:block;font-size:20px;color:#285c43;margin:5px 0'),make('small','支援者 '+num(row.supporters)+'人 ・ 支援率 '+(row.supporters/row.members*100).toFixed(1)+'％','display:block;margin:5px 0'),make('small','支援者1人あたり '+money(Math.round(row.gross/row.supporters)),'display:block;color:#63716a'));
   }else{e.append(make('small','プライバシー保護のため支援実績は非表示','display:block;color:#63716a;margin-top:5px'));}
   detail.append(e);
  }
  if(select.value==='interests')detail.append(make('small','複数回答のため、人数・支援額は重複し、合計は全体の総額と一致しません。','display:block;color:#63716a;line-height:1.6'));
 }
 select.onchange=draw;
 panel.append(make('p',(period==='month'?'今月':'累計')+'のテスト支援実績を現在の会員属性で集計。年齢は現在の年代です。登録者・支援者が少ない区分や差し引きで推測されるおそれのある支援実績は表示しません。個別回答・生年月日は表示しません。','font-size:12px;color:#63716a;line-height:1.65'),select,detail);draw();
}
function renderBehavior(panel,data){
 const a=data?.activity,p=data?.payments;
 const countKeys=['dau','wau','mau','retention_eligible','retention_returned'],payKeys=['members','supporters','repeat_supporters','first_month','month_supporters','repeat_month'];
 const validCount=n=>Number.isSafeInteger(Number(n))&&n!==null&&Number(n)>=0;
 if(data?.test!==true||!a||!p||!countKeys.every(k=>validCount(a[k]))||!payKeys.every(k=>validCount(p[k]))||!Array.isArray(data.media)||!Array.isArray(data.trend))throw Error('behavior_data');
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const fmt=n=>Number(n).toLocaleString('ja-JP'),rate=n=>n===null?'—':Number(n).toFixed(1)+'％';
 const tile=(label,value,hint)=>{const e=make('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:10px;min-width:0');e.append(make('small',label,'color:#63716a'),make('strong',value,'display:block;font-size:21px;margin:5px 0'),make('small',hint,'font-size:11px;color:#63716a;line-height:1.5'));return e;};
 const grid=()=>make('div',undefined,'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0');
 panel.append(make('p','計測開始：'+(a.tracking_start||'まだ利用記録なし')+'。認証済み会員の画面利用を日単位で記録。開始前の閲覧は復元できません。今月/累計タブとは独立した固定期間です。','font-size:12px;color:#63716a;line-height:1.65'));
 const g=grid();g.append(tile('今日の利用者数',fmt(a.dau)+'人','日本時間・本日'),tile('直近7日間の利用者数',fmt(a.wau)+'人','直近7日間の実人数'),tile('直近30日間の利用者数',fmt(a.mau)+'人','直近30日間の実人数'),tile('1週間後も利用している割合',rate(a.retention_rate),fmt(a.retention_returned)+' / '+fmt(a.retention_eligible)+'人・計測開始後の初回利用者'));panel.append(g);
 const trend=make('div',undefined,'border:1px solid #dfe8e1;border-radius:12px;padding:10px;margin:10px 0');trend.append(make('b','直近14日間の利用者数'));
 const dates=data.trend.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&validCount(r.active));const byDay=new Map(dates.map(r=>[r.day,Number(r.active)]));const max=Math.max(1,...dates.map(r=>Number(r.active)));const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
 for(let i=13;i>=0;i--){const day=new Date(Date.parse(today+'T00:00:00Z')-i*86400000).toISOString().slice(0,10),n=byDay.get(day)||0,known=a.tracking_start&&day>=a.tracking_start;const row=make('div',undefined,'display:grid;grid-template-columns:48px 1fr 35px;gap:7px;align-items:center;margin:6px 0;font-size:11px');const track=make('div',undefined,'background:#edf1ed;border-radius:5px;height:10px');const bar=make('div',undefined,'background:#548568;border-radius:5px;height:10px;width:'+(known?n/max*100:0)+'%');track.append(bar);row.append(make('span',day.slice(5)),track,make('span',known?fmt(n):'—','text-align:right'));trend.append(row);}panel.append(trend);
 const payments=grid();payments.append(tile('累計支援率',rate(p.conversion_rate),fmt(p.supporters)+' / '+fmt(p.members)+'人・認証済み会員'),tile('累計リピート率',rate(p.repeat_rate),fmt(p.repeat_supporters)+' / '+fmt(p.supporters)+'人・2回以上の支援'),tile('今月の初回支援者',fmt(p.first_month)+'人','初めて決済を完了した会員'),tile('今月のリピート支援者',fmt(p.repeat_month)+'人','今月支援し累計2回以上'));panel.append(make('b','支援につながる行動'),payments);
 panel.append(make('b','リール・ストーリーの閲覧（直近30日間）'));
 for(const [horse,label] of Object.entries(horseNames)){const box=make('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:10px;margin:8px 0');box.append(make('b',label));for(const kind of ['reel','story']){const row=data.media.find(r=>r.horse===horse&&r.kind===kind);const n=row&&validCount(row.daily_views)?row.daily_views:0,v=row&&validCount(row.viewers)?row.viewers:0;box.append(make('p',(kind==='reel'?'リール':'ストーリー')+'：'+fmt(n)+'閲覧 / '+fmt(v)+'人','font-size:13px;margin:7px 0'));}panel.append(box);}
 panel.append(make('small','閲覧は同一会員・同一投稿・同一種類・同一日につき1回。リールは再生開始、ストーリーは写真表示または動画再生開始で記録。滞在時間や総再生回数ではありません。1週間後も利用している割合は初回計測日からちょうど7日後に利用した人の割合（7日間の観測が完了した直近対象者）。通信失敗や短時間の離脱で記録されない場合があります。','display:block;font-size:11px;color:#63716a;line-height:1.65'));
}
function mountOwnerSupportTrend(panel,request,live){
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const fmt=n=>Number(n).toLocaleString('ja-JP'),money=n=>'¥'+fmt(n),dayNames=['月','火','水','木','金','土','日'];
 function select(label,options){const box=make('label',label,'display:block;font-size:12px;font-weight:600;min-width:0');const el=make('select',undefined,'width:100%;font:inherit;font-size:16px;padding:8px 5px;border:1px solid #ccd6cf;border-radius:9px;background:white;margin:5px 0');el.setAttribute('aria-label',label);for(const [v,t] of options){const o=make('option',t);o.value=v;el.append(o);}box.append(el);return [box,el];}
 const filters=make('div',undefined,'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0');
 const [periodBox,period]=select('集計期間',[['7','直近7日間'],['30','直近30日間'],['90','直近90日間']]);period.value='30';
 const [horseBox,horse]=select('馬',[['all','全頭'],...Object.entries(horseNames)]);
 const [giftBox,gift]=select('ギフト',[['all','すべて'],...Object.entries(supportGifts).map(([k,g])=>[k,g.name])]);filters.append(periodBox,horseBox,giftBox);
 const detail=make('div');detail.setAttribute('aria-live','polite');panel.append(make('p','日本時間の決済完了日で集計。未払い・キャンセルは含めません。期間は上部の今月／累計とは独立しています。','font-size:12px;color:#63716a;line-height:1.65'),filters,detail);
 let revision=0,mode='daily',metric='gross',data=null;
 const metricLabels={gross:'支援総額',horseAmount:'馬側還元額（試算）',platformNet:'うまぴ取り分（試算）',orders:'購入件数',quantity:'ギフト個数'};
 function draw(){
  if(!data)return;detail.replaceChildren();const buttons=make('div',undefined,'display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0');
  for(const [key,label] of [['daily','日別'],['weekday','曜日別']]){const b=make('button',label);b.type='button';b.className='btn '+(mode===key?'primary':'soft');b.setAttribute('aria-pressed',String(mode===key));b.onclick=()=>{mode=key;draw();};buttons.append(b);}
  const [metricBox,m]=select('表示する項目',Object.entries(metricLabels));m.value=metric;m.onchange=()=>{metric=m.value;draw();};detail.append(buttons,metricBox);
  const value=n=>metric==='orders'?fmt(n)+'件':metric==='quantity'?fmt(n)+'個':money(n);
  detail.append(make('p','期間合計：'+value(data.total[metric]),'font-size:17px;font-weight:700;margin:10px 0'));
  const rows=mode==='daily'?data.daily:data.weekdays;const max=Math.max(1,...rows.map(r=>r[metric]));
  for(const r of rows){
   const label=mode==='daily'?r.day.slice(5).replace('-','/')+'（'+dayNames[r.weekday-1]+'）'+(r.day===data.today?' 今日':''):dayNames[r.weekday-1]+'曜日';
   const card=make('div',undefined,'padding:8px 0;border-bottom:1px solid #edf0ed');
   const line=make('div',undefined,'display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:13px');line.append(make('span',label),make('b',value(r[metric]),'white-space:nowrap'));card.append(line);
   const track=make('div',undefined,'height:8px;background:#edf1ed;border-radius:4px;margin:5px 0');track.append(make('div',undefined,'height:8px;background:#548568;border-radius:4px;width:'+r[metric]/max*100+'%'));card.append(track);
   if(mode==='weekday')card.append(make('small','対象 '+r.days+'日'+(r.completeDays<r.days?'（今日を含む）':'')+' ／ 1日平均支援額 '+(r.averageGross===null?'—':money(r.averageGross)),'color:#63716a;font-size:11px'));
   detail.append(card);
  }
  detail.append(make('small','今日の金額は途中経過です。曜日別の1日平均支援額は今日を除く完了日（支援0円の日も含む）の平均です。決済費用は仮の3.6％、還元率は70％で試算。返金や運営費は未反映。','display:block;font-size:11px;color:#63716a;line-height:1.65;margin-top:10px'));
 }
 async function load(){
  const seq=++revision;data=null;detail.replaceChildren(make('p','支援実績を取得中…'));
  try{const p=period.value,h=horse.value,g=gift.value;const r=await request({action:'ownerSupportTrend',period:p,horse:h,gift:g});if(!live()||!panel.isConnected||seq!==revision)return;
   const valid=x=>Object.keys(metricLabels).every(k=>Number.isSafeInteger(x?.[k])&&x[k]>=0);
   if(r?.test!==true||r.estimate!==true||r.period!==p||r.horse!==h||r.gift!==g||!valid(r.total)||!Array.isArray(r.daily)||r.daily.length!==Number(p)||!r.daily.every(x=>valid(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x.day)&&Number.isInteger(x.weekday)&&x.weekday>=1&&x.weekday<=7)||!Array.isArray(r.weekdays)||r.weekdays.length!==7||!r.weekdays.every(x=>valid(x)&&Number.isInteger(x.weekday)&&x.weekday>=1&&x.weekday<=7&&Number.isInteger(x.days)&&Number.isInteger(x.completeDays)&&(x.averageGross===null||Number.isSafeInteger(x.averageGross))))throw Error('trend_data');
   data=r;draw();
  }catch{if(!live()||!panel.isConnected||seq!==revision)return;detail.replaceChildren(make('p','支援実績を取得できませんでした。'));const b=make('button','再試行');b.type='button';b.className='btn soft block';b.onclick=()=>void load();detail.append(b);}
 }
 for(const el of [period,horse,gift])el.onchange=()=>void load();void load();
}
function mountOwnerMembers(panel,request,live){
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const summary=make('div',undefined,'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0');
 const form=make('form',undefined,'display:grid;gap:8px;margin:12px 0');
 const search=make('input',undefined,'width:100%;box-sizing:border-box;font:inherit;padding:12px;border:1px solid #ccd6cf;border-radius:10px');search.type='search';search.placeholder='表示名・会員ID・メールアドレス';search.maxLength=100;search.setAttribute('aria-label','ユーザー検索');search.autocomplete='off';
 const filter=make('select',undefined,'font:inherit;padding:10px;border:1px solid #ccd6cf;border-radius:10px;width:100%;background:#fff');filter.setAttribute('aria-label','登録状況');for(const [v,t] of [['all','すべての会員'],['complete','初回登録完了'],['incomplete','初回登録未完了']]){const o=make('option',t);o.value=v;filter.append(o);}
 const go=make('button','検索・更新');go.type='submit';go.className='btn primary block';form.append(search,filter,go);
 const results=make('div');results.setAttribute('aria-live','polite');
 panel.append(make('p','メール認証済み会員の一覧です。表示名・会員ID・メールアドレス（完全一致）で検索できます。メールアドレス、生年月日、アンケートの回答、個別の閲覧・決済履歴は表示しません。','font-size:12px;line-height:1.7;color:#63716a'),summary,form,results);
 let revision=0,page=1,query={search:'',filter:'all'};
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 function tile(label,n){const e=make('div',undefined,'padding:10px;border:1px solid #dfe8e1;border-radius:10px');e.append(make('small',label,'font-size:11px;color:#63716a'),make('strong',n.toLocaleString('ja-JP')+'人','display:block;font-size:21px;margin:5px 0'));return e;}
 async function load(nextPage){
  const seq=++revision;results.replaceChildren(make('p','ユーザー情報を取得中…'));go.disabled=true;
  try{const data=await request({action:'ownerMembers',...query,page:nextPage});if(!live()||!panel.isConnected||seq!==revision)return;
   if(data?.test!==true||data.page!==nextPage||typeof data.hasMore!=='boolean'||!count(data.summary?.total)||!count(data.summary?.complete)||data.summary.complete>data.summary.total||!Array.isArray(data.members)||data.members.length>30||!data.members.every(m=>validMemberId(m.id)&&typeof m.name==='string'&&typeof m.complete==='boolean'&&typeof m.owner==='boolean'&&Array.isArray(m.horses)&&m.horses.every(h=>Object.hasOwn(horseNames,h))))throw Error('members_data');
   page=nextPage;summary.replaceChildren(tile('メール認証済み',data.summary.total),tile('初回登録完了',data.summary.complete));results.replaceChildren();
   if(!data.members.length)results.append(make('p','該当する会員はいません。','font-size:13px;color:#63716a;padding:10px 0'));
   for(const m of data.members){const card=make('div',undefined,'border:1px solid #dfe8e1;border-radius:11px;padding:12px;margin:8px 0;overflow-wrap:anywhere');card.append(make('b',m.name||'うまぴユーザー','font-size:15px'),make('p',m.owner?'経営者'+(m.horses.length?'・馬の管理者':''):m.horses.length?'馬の管理者':'一般ユーザー','font-size:12px;color:#286348;margin:5px 0'),make('p',m.complete?'初回登録完了':'初回登録未完了','font-size:12px;color:#63716a;margin:5px 0'));if(m.horses.length)card.append(make('p','担当馬：'+m.horses.map(h=>horseNames[h]).join('、'),'font-size:12px;margin:5px 0'));card.append(make('small','会員ID：'+m.id,'font-size:10px;color:#63716a;user-select:text'));results.append(card);}
   const nav=make('div',undefined,'display:flex;align-items:center;justify-content:space-between;gap:6px;margin:12px 0');const prev=make('button','前へ'),next=make('button','次へ');for(const b of [prev,next]){b.type='button';b.className='btn soft sm';}prev.disabled=page<=1;next.disabled=!data.hasMore||page>=10000;prev.onclick=()=>void load(page-1);next.onclick=()=>void load(page+1);nav.append(prev,make('small',page+'ページ目（最大30人）'),next);results.append(nav);
  }catch{if(!live()||!panel.isConnected||seq!==revision)return;results.replaceChildren(make('p','ユーザー情報を取得できませんでした。'));const retry=make('button','再試行');retry.type='button';retry.className='btn soft block';retry.onclick=()=>void load(nextPage);results.append(retry);}finally{if(live()&&panel.isConnected&&seq===revision)go.disabled=false;}
 }
 form.onsubmit=e=>{e.preventDefault();query={search:search.value.trim(),filter:filter.value};void load(1);};filter.onchange=()=>{query={search:search.value.trim(),filter:filter.value};void load(1);};void load(1);
}
function mountOwnerListings(panel,request,live){
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const roster=make('section'),form=make('form',undefined,'display:grid;gap:9px;border:1px solid #dfe8e1;border-radius:12px;padding:12px;margin:14px 0'),list=make('section'),status=make('p',undefined,'font-size:12px;line-height:1.6;color:#63716a');status.setAttribute('role','status');
 const heading=make('b','新しい馬の掲載準備');
 const field=(label,max,required,multiline=false)=>{const wrap=make('label',label,'display:block;font-size:13px;font-weight:600');const el=make(multiline?'textarea':'input',undefined,'display:block;width:100%;box-sizing:border-box;font:inherit;font-size:16px;border:1px solid #ccd6cf;border-radius:8px;padding:10px;margin-top:4px');el.maxLength=max;el.required=required;el.autocomplete='off';if(multiline)el.rows=3;wrap.append(el);form.append(wrap);return el;};
 form.append(heading,make('small','公開前の準備情報を保存します。ここで登録しても一般ユーザーには表示されず、発信者権限も付与されません。','color:#63716a;line-height:1.6'));
 const name=field('馬の名前',60,true),org=field('所属（牧場・馬術部など）',100,true),manager=field('担当者候補の会員ID（任意）',128,false),notes=field('準備メモ（任意）',500,false,true);
 manager.placeholder='ユーザー管理で確認した会員ID';notes.placeholder='写真・プロフィール・掲載許可の確認など';const save=make('button','下書きを保存'),cancel=make('button','編集をやめる');save.type='submit';save.className='btn primary block';cancel.type='button';cancel.className='btn soft block';cancel.hidden=true;form.append(save,cancel);
 panel.append(make('p','掲載中の馬と担当者、新しい馬の掲載準備を確認できます。実際の掲載・権限設定は運営側で別途反映します。','font-size:12px;line-height:1.7;color:#63716a'),roster,form,status,list);
 let draftId=null,busy=false;
 const current=()=>live()&&panel.isConnected;
 function reset(){draftId=null;name.value=org.value=manager.value=notes.value='';heading.textContent='新しい馬の掲載準備';cancel.hidden=true;}
 function disable(v){busy=v;for(const e of form.elements)e.disabled=v;for(const e of list.querySelectorAll('button'))e.disabled=v;}
 function card(){return make('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:10px;margin:8px 0;overflow-wrap:anywhere');}
 async function load(){
  const data=await request({action:'ownerListings'});if(!current())return;
  if(data?.test!==true||!Array.isArray(data.horses)||!Array.isArray(data.drafts)||!data.horses.every(h=>Object.hasOwn(horseNames,h.id)&&typeof h.name==='string'&&Array.isArray(h.managers)&&h.managers.every(m=>validMemberId(m.id)&&typeof m.name==='string'))||!data.drafts.every(d=>/^[0-9a-f-]{36}$/i.test(d.id)&&typeof d.horse_name==='string'&&typeof d.organization==='string'&&typeof d.notes==='string'&&(d.manager_id===null||validMemberId(d.manager_id))))throw Error('listings');
  roster.replaceChildren(make('b','掲載中の馬・担当者'));for(const h of data.horses){const c=card();c.append(make('b',h.name),make('p',h.managers.length?'担当者：'+h.managers.map(m=>m.name).join('、'):'担当者未設定','font-size:12px;color:#63716a;margin:5px 0'));roster.append(c);}
  list.replaceChildren(make('b','掲載準備中（非公開） '+data.drafts.length+'件'));if(!data.drafts.length)list.append(make('p','まだ下書きはありません。','font-size:12px;color:#63716a'));
  for(const d of data.drafts){const c=card();c.append(make('b',d.horse_name),make('p',d.organization,'font-size:13px;margin:6px 0'),make('p','担当者候補：'+(d.manager_name||(d.manager_id?'会員を再確認してください':'未設定')),'font-size:12px;color:#63716a'));if(d.notes)c.append(make('p',d.notes,'font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0'));const edit=make('button','編集'),del=make('button','削除');edit.type=del.type='button';edit.className=del.className='btn soft sm';edit.onclick=()=>{if(busy)return;draftId=d.id;name.value=d.horse_name;org.value=d.organization;manager.value=d.manager_id||'';notes.value=d.notes;heading.textContent='掲載準備を編集';cancel.hidden=false;name.focus();};del.onclick=async()=>{if(busy||!confirm('この非公開の下書きを削除しますか？'))return;disable(true);try{const r=await request({action:'ownerListingDelete',id:d.id});if(!current())return;if(r.deleted!==true||r.id!==d.id)throw Error('delete');if(draftId===d.id)reset();await load();status.textContent='下書きを削除しました。';}catch{if(current())status.textContent='削除を確認できませんでした。更新して再確認してください。';}finally{if(current())disable(false);}};const buttons=make('div',undefined,'display:flex;gap:8px;margin-top:8px');buttons.append(edit,del);c.append(buttons);list.append(c);}
 }
 async function refresh(){if(busy)return;disable(true);status.textContent='読み込み中…';try{await load();if(current())status.textContent='';}catch{if(current())status.textContent='情報を取得できませんでした。更新してください。';}finally{if(current())disable(false);}}
 const update=make('button','最新情報に更新');update.type='button';update.className='btn soft block';update.onclick=()=>void refresh();panel.append(update);
 cancel.onclick=()=>{if(!busy)reset();};
 form.onsubmit=async e=>{e.preventDefault();if(busy||!current())return;if(!name.value.trim()||!org.value.trim()){status.textContent='馬名と所属を入力してください。';return;}if(manager.value.trim()&&!validMemberId(manager.value.trim())){status.textContent='担当者候補の会員IDを確認してください。';return;}draftId??=crypto.randomUUID();const id=draftId;disable(true);status.textContent='保存中…';try{const r=await request({action:'ownerListingSave',id,horseName:name.value.trim(),organization:org.value.trim(),managerId:manager.value.trim()||null,notes:notes.value.trim()});if(!current())return;if(r.saved!==true||r.id!==id)throw Error('save');reset();await load();status.textContent='非公開の下書きを保存しました。';}catch(e){if(current())status.textContent=e.apiCode==='manager_not_found'?'メール認証済みの会員IDを入力してください。':e.apiCode==='draft_limit'?'下書きの上限（100件）に達しました。':'保存結果を確認できませんでした。更新して再確認してください。';}finally{if(current())disable(false);}};
 void refresh();
}
function openOwnerListings(){
 const a=window.umapiAccount;if(a?.state!=='member'||a.platformOwner!==true)return;
 const ui=supportDialog('掲載馬・発信者管理');if(!ui)return;const {d,q}=ui;
 mountOwnerListings(q('body'),body=>accountRequest('/api/posts',body),()=>d.open&&d.isConnected&&window.umapiAccount===a&&a.platformOwner===true);
}
const testFeedbackQuestions=[
 ['ease','うまぴは使いやすかったですか？',['とても使いにくい','やや使いにくい','普通','使いやすい','とても使いやすい']],
 ['returnIntent','正式版が公開されたら、また使いたいですか？',['使いたくない','あまり使いたくない','どちらともいえない','使いたい','ぜひ使いたい']],
 ['recommend','馬好きの友人・知人に紹介したいですか？',['紹介したくない','あまり紹介したくない','どちらともいえない','紹介したい','ぜひ紹介したい']]
];
const testFeedbackChoices=[
 ['supportIntent','実際に有料の応援ギフトが利用できる場合、支援したいと思いますか？',[['yes','支援したい'],['maybe','価格や内容によっては支援したい'],['no','支援するつもりはない'],['unknown','わからない・回答しない']]],
 ['favorite','一番魅力を感じた機能は何ですか？',[['horse','推し馬検索・プロフィール'],['feed','写真・投稿'],['media','リール・ストーリー'],['community','ファン交流'],['gift','応援ギフト'],['dm','お礼メッセージ・動画'],['other','その他'],['unknown','特になし・回答しない']]]
];
function openTestFeedback(){
 const a=window.umapiAccount;if(a?.state!=='member')return;
 const ui=supportDialog('テスト利用アンケート');if(!ui)return;const {d,q}=ui;const live=()=>d.open&&d.isConnected&&window.umapiAccount===a;
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 const done=()=>{q('body').replaceChildren(make('h3','ご協力ありがとうございます！'),make('p','アンケートは回答済みです。いただいたご意見を今後の改善に活かします。','font-size:13px;line-height:1.7'));q('status').textContent='';};
 async function load(){
  q('status').textContent='確認中…';q('body').replaceChildren();
  try{const r=await accountRequest('/api/posts',{action:'feedbackStatus'});if(!live())return;if(typeof r.complete!=='boolean')throw Error('feedback');if(r.complete){done();return;}q('status').textContent='';draw();}
  catch{if(!live())return;q('status').textContent='回答状況を確認できませんでした。';const retry=make('button','再試行');retry.type='button';retry.className='btn soft block';retry.onclick=()=>void load();q('body').append(retry);}
 }
 function draw(){
  const form=make('form',undefined,'display:grid;gap:16px;margin:10px 0');form.append(make('p','テスト利用後の感想をお聞かせください（約1〜2分）。回答は任意・1アカウント1回です。サービス改善のため運営者が集計結果と自由記述を確認します。重複防止のため会員IDと紐付けて保存しますが、結果画面に氏名・メール・会員IDは表示しません。自由記述には個人情報を書かないでください。','font-size:13px;line-height:1.7'));
  const fields={};function group(key,label,options){const fs=make('fieldset',undefined,'border:0;border-top:1px solid #dfe8e1;padding:12px 0 0;margin:0;min-width:0');fs.append(make('legend',label,'font-size:14px;font-weight:700;line-height:1.5'));fields[key]=[];for(const [value,text] of options){const l=make('label',undefined,'display:flex;gap:8px;align-items:center;padding:8px 0;font-size:14px');const input=make('input');input.type='radio';input.name='feedback-'+key;input.value=String(value);input.required=true;l.append(input,make('span',text));fs.append(l);fields[key].push(input);}form.append(fs);}
  for(const [key,label,options] of testFeedbackQuestions)group(key,label,options.map((v,i)=>[i+1,v]));
  for(const [key,label,options] of testFeedbackChoices)group(key,label,options);
  const label=make('label','良かった点・改善してほしい点（任意）','font-size:14px;font-weight:700');const comment=make('textarea',undefined,'display:block;width:100%;box-sizing:border-box;min-height:100px;margin-top:8px;border:1px solid #ccd6cf;border-radius:9px;padding:10px;font:inherit;font-size:16px');comment.maxLength=1000;comment.placeholder='自由にご意見をお聞かせください';label.append(comment);form.append(label);
  const submit=make('button','回答を送信する');submit.type='submit';submit.className='btn primary block';form.append(submit);let busy=false;
  form.onsubmit=async e=>{e.preventDefault();if(!live()||busy)return;const payload={action:'feedbackSave',comment:comment.value.trim()};for(const [k,inputs] of Object.entries(fields)){const v=inputs.find(i=>i.checked)?.value;if(!v){q('status').textContent='すべての選択式の質問に回答してください。';return;}payload[k]=['ease','returnIntent','recommend'].includes(k)?Number(v):v;}if(!confirm('回答を送信しますか？ 送信後は変更できません。'))return;busy=true;submit.disabled=true;q('status').textContent='送信中…';try{const r=await accountRequest('/api/posts',payload);if(!live())return;if(r.complete!==true)throw Error('feedback');done();}catch(e){if(!live())return;if(e.apiCode==='feedback_already_completed'){done();return;}q('status').textContent='送信できませんでした。もう一度お試しください。';}finally{busy=false;submit.disabled=false;}};
  q('body').append(form);
 }
 void load();
}
function openOwnerFeedback(){
 const a=window.umapiAccount;if(a?.state!=='member'||a.platformOwner!==true)return;
 const ui=supportDialog('テスト利用アンケート結果');if(!ui)return;const {d,q}=ui;const live=()=>d.open&&d.isConnected&&window.umapiAccount===a&&a.platformOwner===true;
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};
 let busy=false,cohort='monitor';
 async function load(page=1){
  if(busy||!live())return;busy=true;q('body').replaceChildren();q('status').textContent='集計中…';
  try{const data=await accountRequest('/api/posts',{action:'ownerFeedback',page,cohort});if(!live())return;const total=data.summary?.responses;if(data.test!==true||data.page!==page||!Number.isSafeInteger(total)||total<0||!Array.isArray(data.ratings)||!Array.isArray(data.choices)||!Array.isArray(data.comments)||!data.comments.every(c=>typeof c==='string'))throw Error('feedback');
   const body=q('body');const selector=make('select',undefined,'width:100%;font:inherit;padding:10px;border:1px solid #ccd6cf;border-radius:9px');selector.setAttribute('aria-label','集計対象');for(const [v,t] of [['monitor','モニター回答のみ'],['all','全回答（開発テスト含む）']]){const o=make('option',t);o.value=v;selector.append(o);}selector.value=cohort;selector.onchange=()=>{cohort=selector.value;void load(1);};body.append(selector);body.append(make('p','回答数 '+total.toLocaleString('ja-JP')+'件','font-size:22px;font-weight:700;margin:12px 0'),make('p','利用後の任意アンケートです。支援意向は回答者の意向であり、実際の購入率ではありません。','font-size:12px;color:#63716a;line-height:1.7'));
   function section(title){const e=make('section',undefined,'border-top:1px solid #dfe8e1;padding-top:12px;margin-top:14px');e.append(make('b',title,'font-size:14px'));body.append(e);return e;}
   function bar(parent,label,n){if(!Number.isSafeInteger(n)||n<0||n>total)throw Error('count');const line=make('div',undefined,'margin:8px 0;font-size:12px');line.append(make('div',label+'：'+n+'人（'+(total?Math.round(n/total*100):0)+'%）'));const track=make('div',undefined,'height:7px;border-radius:5px;background:#edf1ed;margin-top:4px');track.append(make('div',undefined,'height:7px;border-radius:5px;background:#548568;width:'+(total?n/total*100:0)+'%'));line.append(track);parent.append(line);}
   const kinds={ease:'ease',returnIntent:'return_intent',recommend:'recommend',supportIntent:'support_intent',favorite:'favorite'};
   for(const [key,label,opts] of testFeedbackQuestions){const k=kinds[key],sec=section(label),avg=data.summary[k];if(total&&(!Number.isFinite(avg)||avg<1||avg>5))throw Error('average');sec.append(make('p',total?'平均 '+Number(avg).toFixed(2)+' / 5':'回答なし','font-size:18px;font-weight:700;margin:7px 0'));opts.forEach((v,i)=>bar(sec,v,data.ratings.find(r=>r.kind===k&&Number(r.rating)===i+1)?.count??0));}
   for(const [key,label,opts] of testFeedbackChoices){const sec=section(label);for(const [value,text] of opts)bar(sec,text,data.choices.find(r=>r.kind===kinds[key]&&r.choice===value)?.count??0);}
   const comments=section('自由記述（個人名・会員IDは非表示）');if(!data.comments.length)comments.append(make('p','自由記述はありません。','font-size:12px;color:#63716a'));for(const c of data.comments)comments.append(make('p',c,'font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;background:#f5f8f5;border-radius:9px;padding:10px;margin:8px 0'));const nav=make('div',undefined,'display:flex;justify-content:space-between;align-items:center;gap:6px');for(const [label,next,disabled] of [['前へ',page-1,page<=1],['次へ',page+1,!data.hasMore||page>=10000]]){const b=make('button',label);b.type='button';b.className='btn soft sm';b.disabled=disabled;b.onclick=()=>void load(next);nav.append(b);}comments.append(nav,make('small',page+'ページ目（最大30件）'));
   const refresh=make('button','最新情報に更新');refresh.type='button';refresh.className='btn soft block';refresh.onclick=()=>void load(1);body.append(refresh);q('status').textContent='';
  }catch{if(!live())return;q('body').replaceChildren();q('status').textContent='結果を取得できませんでした。';const retry=make('button','再試行');retry.type='button';retry.className='btn soft block';retry.onclick=()=>void load(page);q('body').append(retry);}finally{busy=false;}
 }
 void load();
}
function openOwnerMonitor(){
 const a=window.umapiAccount;if(a?.state!=='member'||a.platformOwner!==true)return;
 const ui=supportDialog('モニター招待管理');if(!ui)return;const {d,q}=ui,live=()=>d.open&&d.isConnected&&window.umapiAccount===a;
 const make=(tag,t,css)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;if(css)e.style.cssText=css;return e;};const body=q('body'),form=make('form',undefined,'display:grid;gap:8px;margin:12px 0'),email=make('input',undefined,'width:100%;box-sizing:border-box;padding:12px;border:1px solid #ccd6cf;border-radius:10px;font:inherit;font-size:16px');email.type='email';email.required=true;email.maxLength=254;email.placeholder='招待する人のメールアドレス';email.setAttribute('aria-label','招待メールアドレス');const submit=make('button','招待を許可する');submit.type='submit';submit.className='btn primary block';form.append(email,submit);const list=make('div');body.append(make('p','招待リンクを送るだけで参加できます。メールアドレスの事前登録は不要です。リンクを転送された人も参加できるため、共有先に注意してください。','font-size:13px;line-height:1.7'));
 const linkForm=make('form',undefined,'display:grid;gap:8px;border:1px solid #dfe8e1;padding:12px;border-radius:12px;margin:12px 0');
 function numberField(label,value,max){const l=make('label',label,'font-size:13px;font-weight:600'),n=make('input',undefined,'display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid #ccd6cf;border-radius:8px;font:inherit');n.type='number';n.min='1';n.max=String(max);n.step='1';n.required=true;n.value=String(value);l.append(n);linkForm.append(l);return n;}
 linkForm.append(make('b','招待リンクを発行'));const max=numberField('参加人数の上限',20,100),days=numberField('有効期間（日）',14,30);const create=make('button','招待リンクを発行する');create.type='submit';create.className='btn primary block';linkForm.append(create);
 const issued=make('div'),links=make('div');body.append(linkForm,issued,links,make('h3','参加者一覧・個別招待','font-size:15px;margin-top:20px'),form,list);let busy=false,linkBusy=false;
 async function loadLinks(){const r=await accountRequest('/api/posts',{action:'ownerMonitorLinks'});if(!live())return;if(r.test!==true||!Array.isArray(r.links))throw Error('links');links.replaceChildren(make('b','発行済みリンク'));for(const l of r.links){if(!/^[0-9a-f-]{36}$/i.test(l.id)||!Number.isInteger(l.joined)||!Number.isInteger(l.max_members))throw Error('link');const card=make('div',undefined,'border:1px solid #dfe8e1;border-radius:10px;padding:10px;margin:8px 0');const remaining=Math.max(0,l.max_members-l.joined),open=l.active&&!l.expired;
 card.append(make('b',l.joined+' / '+l.max_members+'人'),make('p','残り参加枠 '+remaining+'人','font-size:14px;font-weight:600;color:#285c43'),make('p',(!l.active?'受付停止':l.expired?'期限切れ':remaining===0?'満員':'受付中')+' ｜ 期限 '+new Date(l.expires_at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}),'font-size:12px'));
 const track=make('div',undefined,'height:7px;border-radius:5px;background:#edf1ed;margin:8px 0;overflow:hidden');track.append(make('div',undefined,'height:100%;background:#548568;width:'+Math.min(100,l.joined/l.max_members*100)+'%'));card.append(track);
 if(l.active){
  const edit=make('details',undefined,'margin:10px 0');edit.append(make('summary','上限人数・有効期限を変更','font-size:13px;font-weight:600;cursor:pointer;color:#285c43'));const ef=make('form',undefined,'display:grid;gap:8px;margin-top:10px');
  function field(label,value,min,max){const lab=make('label',label,'font-size:12px;font-weight:600'),n=make('input',undefined,'display:block;width:100%;box-sizing:border-box;border:1px solid #ccd6cf;border-radius:8px;padding:10px;margin-top:4px;font:inherit;font-size:16px');n.type='number';n.required=true;n.min=String(min);n.max=String(max);n.step='1';n.value=String(value);lab.append(n);ef.append(lab);return n;}
  const cap=field('参加人数の上限（最大100人）',l.max_members,Math.max(1,l.joined),100),extra=field('有効期限を延長する日数（0〜30日）',0,0,30);
  ef.append(make('p','0日は期限を変更しません。延長は現在の期限から、期限切れの場合は変更時点から加算します。同じリンクを使用できます。','font-size:12px;color:#63716a;line-height:1.6'));
  const saveLink=make('button','変更を保存');saveLink.type='submit';saveLink.className='btn primary block';ef.append(saveLink);edit.append(ef);card.append(edit);
  ef.onsubmit=async e=>{e.preventDefault();if(linkBusy||!live())return;const maxMembers=Number(cap.value),extendDays=Number(extra.value);if(!Number.isInteger(maxMembers)||maxMembers<Math.max(1,l.joined)||maxMembers>100||!Number.isInteger(extendDays)||extendDays<0||extendDays>30){q('status').textContent='参加済み人数以上の上限と、0〜30日の延長日数を入力してください。';return;}linkBusy=true;saveLink.disabled=true;q('status').textContent='変更を保存中…';try{const r=await accountRequest('/api/posts',{action:'ownerMonitorLinkUpdate',id:l.id,maxMembers,extendDays});if(!live())return;if(r.saved!==true||r.id!==l.id||r.max_members!==maxMembers)throw Error('update');await loadLinks();q('status').textContent='変更しました。同じ招待リンクを引き続き利用できます。';}catch(e){if(live()){q('status').textContent=e.apiCode==='invite_update_conflict'?'受付停止済み、または参加人数が増えています。更新して再確認してください。':'変更結果を確認できませんでした。更新して再確認してください。';}}finally{linkBusy=false;saveLink.disabled=false;}};
 }
 if(open){const stop=make('button','リンク受付を停止');stop.type='button';stop.className='btn soft sm';stop.onclick=async()=>{if(linkBusy||!confirm('このリンクからの新規参加を停止しますか？ 参加済みの会員は引き続き利用できます。'))return;linkBusy=true;try{const x=await accountRequest('/api/posts',{action:'ownerMonitorLinkDisable',id:l.id});if(x.disabled!==true)throw Error('disable');if(live()){await loadLinks();q('status').textContent='リンク受付を停止しました。';}}catch{if(live())q('status').textContent='停止できませんでした。再確認してください。';}finally{linkBusy=false;}};card.append(stop);}links.append(card);}if(!r.links.length)links.append(make('p','まだリンクはありません。','font-size:12px;color:#63716a'));}
 linkForm.onsubmit=async e=>{e.preventDefault();if(linkBusy||!live())return;linkBusy=true;create.disabled=true;q('status').textContent='発行中…';try{const r=await accountRequest('/api/posts',{action:'ownerMonitorLinkCreate',maxMembers:Number(max.value),days:Number(days.value)});if(!live())return;if(r.created!==true||!/^[a-f0-9]{64}$/.test(r.token))throw Error('create');const url=new URL('/account',location.origin);url.hash='invite='+r.token;const input=make('input',undefined,'width:100%;box-sizing:border-box;padding:10px;font:inherit;border:1px solid #ccd6cf;border-radius:8px');input.readOnly=true;input.value=url.href;input.setAttribute('aria-label','招待リンク');const copy=make('button','リンクをコピー');copy.type='button';copy.className='btn primary block';copy.onclick=async()=>{try{await navigator.clipboard.writeText(input.value);if(live())q('status').textContent='リンクをコピーしました。';}catch{input.focus();input.select();if(live())q('status').textContent='表示されたリンクを手動でコピーしてください。';}};issued.replaceChildren(make('p','このリンクを今コピーしてください。安全のため再表示はできません。','font-size:12px;color:#63716a'),input,copy);await loadLinks();q('status').textContent='招待リンクを発行しました。';}catch{if(live())q('status').textContent='発行結果を確認できませんでした。発行済み一覧を確認してください。';}finally{linkBusy=false;create.disabled=false;}};
 void loadLinks().catch(()=>{if(live())q('status').textContent='リンク一覧を取得できませんでした。';});
 async function load(){const r=await accountRequest('/api/posts',{action:'ownerMonitorList'});if(!live())return;if(r.test!==true||!Array.isArray(r.entries))throw Error('invite_list');list.replaceChildren(make('b','招待一覧 '+r.entries.length+'件'));for(const entry of r.entries){if(typeof entry.email!=='string'||typeof entry.active!=='boolean')throw Error('invite_data');const card=make('div',undefined,'border:1px solid #dfe8e1;padding:12px;border-radius:10px;margin:8px 0;overflow-wrap:anywhere');card.append(make('b',entry.email),make('p',(entry.active?'利用許可中':'利用停止中')+' ・ '+(entry.registered?'メール認証済み':'未認証'),'font-size:12px;color:#63716a'));const b=make('button',entry.active?'招待を停止':'招待を再開');b.type='button';b.className='btn soft sm';b.onclick=()=>{if(confirm(entry.active?'このモニターの会員機能を停止しますか？':'このモニターの利用を再開しますか？'))void save(entry.email,!entry.active);};card.append(b);list.append(card);}if(!r.entries.length)list.append(make('p','まだ招待されていません。','font-size:12px;color:#63716a'));}
 async function save(address,active){if(busy||!live())return;busy=true;submit.disabled=true;q('status').textContent='保存中…';try{const r=await accountRequest('/api/posts',{action:'ownerMonitorSave',email:address,active});if(!live())return;if(r.saved!==true||r.active!==active)throw Error('save');email.value='';await load();q('status').textContent=active?'招待を許可しました。':'招待を停止しました。';}catch(e){if(live())q('status').textContent=e.apiCode==='development_or_missing'?'既存の開発会員はこの画面で変更できません。':'保存結果を確認できませんでした。更新して再確認してください。';}finally{busy=false;submit.disabled=false;}}
 form.onsubmit=e=>{e.preventDefault();void save(email.value.trim(),true);};const refresh=make('button','更新');refresh.type='button';refresh.className='btn soft block';refresh.onclick=()=>{if(!busy&&!linkBusy)void Promise.all([load(),loadLinks()]).catch(()=>{if(live())q('status').textContent='取得できませんでした。';});};body.append(refresh);refresh.onclick();
}
function openOwnerMembers(){
 const a=window.umapiAccount;if(a?.state!=='member'||a.platformOwner!==true)return;
 const ui=supportDialog('ユーザー管理');if(!ui)return;const {d,q}=ui;
 mountOwnerMembers(q('body'),body=>accountRequest('/api/posts',body),()=>d.open&&d.isConnected&&window.umapiAccount===a&&a.platformOwner===true);
}
async function openOwnerDashboard(){
 const a=window.umapiAccount;if(a?.state!=='member'||a.platformOwner!==true)return;
 const ui=supportDialog('うまぴ 経営ダッシュボード');if(!ui)return;const {d,q}=ui;
 const live=()=>d.open&&d.isConnected&&window.umapiAccount===a&&a.platformOwner===true;let busy=false;
 async function load(){if(!live()||busy)return;busy=true;q('body').replaceChildren();q('status').textContent='経営情報を取得中…';try{const data=await accountRequest('/api/posts',{action:'ownerDashboard'});if(!live())return;renderOwnerDashboard(q('body'),data,async(panel,period)=>{const loading=document.createElement('p');loading.textContent='客層分析を取得中…';panel.append(loading);try{const audience=await accountRequest('/api/posts',{action:'ownerAudience',period});if(!live()||!panel.isConnected)return;loading.remove();renderAudience(panel,audience,period);}catch{if(live()&&panel.isConnected)loading.textContent='客層分析を取得できませんでした。最新情報に更新してください。';}},async panel=>{const loading=document.createElement('p');loading.textContent='行動分析を取得中…';panel.append(loading);try{const behavior=await accountRequest('/api/posts',{action:'ownerBehavior'});if(!live()||!panel.isConnected)return;loading.remove();renderBehavior(panel,behavior);}catch{if(live()&&panel.isConnected)loading.textContent='行動分析を取得できませんでした。最新情報に更新してください。';}},panel=>mountOwnerSupportTrend(panel,body=>accountRequest('/api/posts',body),live));q('status').textContent='';const update=document.createElement('button');update.type='button';update.className='btn soft block';update.textContent='最新情報に更新';update.onclick=()=>void load();q('body').append(update);}catch(e){if(!live())return;q('body').replaceChildren();if(e.apiCode==='owner_required'){q('status').textContent='運営者の権限がありません。';a.platformOwner=false;if(typeof render==='function')render();}else{q('status').textContent='経営情報を取得できませんでした。';const retry=document.createElement('button');retry.type='button';retry.className='btn soft block';retry.textContent='再試行';retry.onclick=()=>void load();q('body').append(retry);}}finally{busy=false;}}
 await load();
}
function managerPublishButtons(p){
 const button=(kind,active,label)=>'<button type="button" class="btn soft sm" data-publish-kind="'+kind+'" data-publish-id="'+p.id+'" data-publish-active="'+String(!active)+'" style="margin:6px 5px 0 0">'+label+'</button>';
 return '<div>'+(p.has_video?button('reel',!!p.reel_at,p.reel_at?'リールから外す':'リールに掲載'):'')+((p.has_video||p.has_photo)?button('story',storyActive(p),storyActive(p)?'ストーリーから外す':'ストーリーに掲載（24h）'):'')+'</div>';
}
async function openManagerPanel(){
 const a=window.umapiAccount;if(a?.state!=='member'||!a.managerHorses?.length||document.getElementById('umapi-manager-panel'))return;
 const d=document.createElement('dialog');d.id='umapi-manager-panel';
 d.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 24px));max-height:85dvh;overflow:auto;border:0;border-radius:18px;padding:16px;background:white;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<header style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:14px"><h2 style="font-size:19px">馬の管理画面</h2><button type="button" class="btn soft" id="mg-close" aria-label="閉じる">×</button></header><p class="mute" style="font-size:12px;margin-bottom:10px">担当馬の写真・動画・日常を投稿できます。</p><div id="mg-horses"></div><h3 style="font-size:15px;margin-top:18px">あなたの管理者投稿</h3><p id="mg-status" role="status" style="font-size:12px;margin:8px 0">読み込み中…</p><div id="mg-posts"></div><button type="button" id="mg-refresh" class="btn soft" style="width:100%;margin-top:10px">更新</button>';
 const q=id=>d.querySelector('#mg-'+id);let busy=false;
 const current=()=>d.open&&d.isConnected&&window.umapiAccount===a;
 const close=()=>{d.close();d.remove();};
 q('close').onclick=close;d.addEventListener('close',()=>d.remove());
 async function load(){
  if(busy||!current())return;busy=true;q('refresh').disabled=true;
  try{
   const data=await accountRequest('/api/posts?managerPosts=1');
   if(!current())return;
   if(!Array.isArray(data.posts)||!Array.isArray(data.managerHorses))throw Error('manager');
   a.managerHorses=data.managerHorses.filter(h=>Object.hasOwn(horseNames,h));a.videoEnabled=data.videoEnabled===true;
   q('horses').innerHTML=a.managerHorses.map(h=>'<div style="border:1px solid #dfe8e1;border-radius:12px;padding:12px;margin-bottom:8px"><b>'+horseNames[h]+'</b><button type="button" class="btn primary" data-manager-compose="'+h+'" style="width:100%;margin-top:8px">＋ 管理者として投稿</button><button type="button" class="btn soft" data-manager-support="'+h+'" style="width:100%;margin-top:8px">支援管理・個別お礼動画<span data-awaiting-horse="'+h+'"></span></button></div>').join('');
   paintGiftQueue(a);
   q('posts').innerHTML=data.posts.filter(p=>/^[0-9a-f-]{36}$/i.test(p.id)&&a.managerHorses.includes(p.managed_horse)).map(p=>'<div style="border-bottom:1px solid #e5e9e6;padding:12px 0"><div style="display:flex;justify-content:space-between;gap:8px"><b>'+horseNames[p.managed_horse]+'</b><button type="button" class="btn soft sm" data-manager-delete="'+p.id+'">削除</button></div><p style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:5px">'+postEscape(p.body||'')+'</p><small class="mute">'+(p.has_video?'動画 ・ ':p.has_photo?'写真 ・ ':'')+postEscape(noticeDate(p.created_at))+' ・ '+({story:'ストーリー単独',reel:'リール単独',reel_feed:'リール＋通常投稿',normal:'通常投稿'}[p.post_kind]||'通常投稿')+'</small>'+videoButton(p)+managerPublishButtons(p)+'</div>').join('');
   q('status').textContent=data.posts.length?'最新'+data.posts.length+'件':'まだ管理者投稿はありません。';
  }catch{if(current()){q('status').textContent='管理情報を取得できませんでした。権限または通信状況をご確認ください。';q('horses').replaceChildren();q('posts').replaceChildren();}}
  finally{busy=false;if(current())q('refresh').disabled=false;}
 }
 q('refresh').onclick=load;
 q('horses').onclick=e=>{const support=e.target.closest('[data-manager-support]');if(support&&!busy&&a.managerHorses.includes(support.dataset.managerSupport)){close();d.remove();void openManagerSupport(support.dataset.managerSupport);return;}const b=e.target.closest('[data-manager-compose]');if(!b||busy||!a.managerHorses.includes(b.dataset.managerCompose))return;close();openQuickManagerPost(b.dataset.managerCompose);};
 q('posts').onclick=async e=>{
 const publish=e.target.closest('[data-publish-kind]');
 if(publish){
  if(busy)return;busy=true;publish.disabled=true;
  try{const data=await accountRequest('/api/posts',{action:'publishMedia',id:publish.dataset.publishId,kind:publish.dataset.publishKind,active:publish.dataset.publishActive==='true'});if(data.post?.id!==publish.dataset.publishId)throw Error('publish');if(a.managerMediaPending)await a.managerMediaPending;void loadManagerMedia(a);if(typeof toast==='function')toast(publish.dataset.publishActive==='true'?'掲載しました':'掲載を終了しました');}
  catch{if(current())q('status').textContent='掲載設定を保存できませんでした。';}
  finally{busy=false;if(current())await load();}
  return;
 }
 const b=e.target.closest('[data-manager-delete]');if(!b||busy||!confirm('この管理者投稿を削除しますか？'))return;busy=true;b.disabled=true;try{const ok=await refreshPosts({action:'delete',id:b.dataset.managerDelete});if(!ok)throw Error('delete');}catch{if(current())q('status').textContent='削除できませんでした。再試行してください。';}finally{busy=false;if(current())await load();}};
 document.body.append(d);d.showModal();void load();
}
document.addEventListener('click',e=>{if(e.target.closest?.('#umapi-owner-open'))void openOwnerDashboard();if(e.target.closest?.('#umapi-owner-members'))openOwnerMembers();if(e.target.closest?.('#umapi-owner-listings'))openOwnerListings();if(e.target.closest?.('#umapi-feedback-open'))openTestFeedback();if(e.target.closest?.('#umapi-owner-feedback'))openOwnerFeedback();if(e.target.closest?.('#umapi-owner-monitor'))openOwnerMonitor();if(e.target.closest?.('#umapi-manager-open'))void openManagerPanel();const direct=e.target.closest?.('[data-direct-support]');if(direct)void openManagerSupport(direct.dataset.directSupport);});
document.addEventListener('click',async e=>{
 const compose=e.target.closest?.('#umapi-compose-fan'),refresh=e.target.closest?.('#umapi-refresh-posts, [data-daily-refresh]');
 if(e.target.closest?.('[data-quick-manager-post]'))openQuickManagerPost();
 else if(compose)openPostPicker(compose.dataset.horse||'');
 else if(refresh){const horse=refresh.dataset.horse,a=window.umapiAccount;if(horse&&a?.state==='member'){if(postBusy||savingReactions())return;if(a.horseFeeds)delete a.horseFeeds[horse];if(typeof render==='function')render();}else if(refresh.id==='umapi-refresh-posts')await refreshHome();else await refreshPosts();}
 else{const b=e.target.closest?.('[data-fan-post]');if(!b||postBusy)return;const action=b.dataset.fanPost;const a=window.umapiAccount;if(a?.state==='guest'){location.href='/account';return;}const p=b.closest('#umapi-reel-feed, #umapi-story-player')?managerMediaRows(a).find(x=>x.id===b.dataset.postId):findReactionPost(a,b.dataset.postId);if(!p)return;if(action==='edit')return;if(action==='comments'){if(b.closest('#umapi-reel-feed'))activeReels?.pauseForDialog();b.closest('#umapi-story-player')?.querySelector('video')?.pause();await openFanComments(p.id);return;}if(action==='like'){await toggleFanLike(a,p);return;}if(action==='repost'){await toggleRepost(a,p,b.getAttribute('aria-pressed')!=='true');return;}if(!['delete','report'].includes(action))return;if(!confirm(action==='delete'?'この投稿を削除しますか？':'この投稿を通報して非表示にしますか？'))return;const ok=await refreshPosts({action,id:b.dataset.postId});if(ok&&typeof toast==='function')toast(action==='delete'?'削除しました':'通報を受け付けました');}
});

let videoObserver,disposeHomeVideos=null;
function mountHomeVideos(root){
 if(!root.querySelector('.oshi-strip'))return;
 const a=window.umapiAccount;
 if(a?.state!=='member')return;
 const first=reelRows(a)[0];
 const videos=[];
 function adopt(slot){
  const ready=takeStream(a,slot.dataset.homeVideo);
  if(!ready)return slot;
  for(const attr of slot.attributes)if(attr.name!=='preload')ready.setAttribute(attr.name,attr.value);
  ready.muted=true;ready.controls=true;ready.loop=true;
  slot.replaceWith(ready);
  return ready;
 }
 let firstSlot=null;
 let active=null,disposed=false,revision=0,near=null,measured=false,measuredAhead=false;
 const ratios=new Map(),nearby=new Set(),previewed=new WeakSet();
 const status=(v,message)=>{const el=v.parentElement?.querySelector('[data-home-video-status]');if(el)el.textContent=message;};
 const blocked=()=>document.hidden||!!document.querySelector('dialog[open]');
 const live=()=>!disposed&&window.umapiAccount===a&&!blocked();
 function prepare(v,play){
  if(!v||!live()||(!play&&!allowWarm()))return;
  const rev=revision;
  const valid=()=>live()&&v.isConnected&&(play?active===v&&rev===revision:allowWarm()&&(v===near||v===firstSlot)&&v!==active);
  void prepareVideoSession(a).then(()=>{
   if(!valid())return;
   const bytes=Number(v.dataset.size)||(v===firstSlot?Number(first?.video_bytes):0);
   // One nearby video can buffer for playback, with metadata only for large uploads.
   v.preload=play||bytes>0&&bytes<=20000000?'auto':'metadata';
   if(!v.hasAttribute('src')||v.error)v.src=streamVideoUrl(v.dataset.homeVideo);
   if(play)v.play().catch(()=>{if(valid())status(v,'再生ボタンを押してご覧ください。');});
  }).catch(()=>{if(play&&valid())status(v,'自動再生できません。下のボタンから動画をご覧ください。');});
 }
 function select(){
  if(disposed)return;
  const next=live()?videos.filter(v=>v.isConnected&&(ratios.get(v)||0)>=0.55).sort((x,y)=>ratios.get(y)-ratios.get(x))[0]||null:null;
  if(next!==active){
   active?.pause();active=next;++revision;
   if(next){
    next.muted=true;next.defaultMuted=true;next.playsInline=true;
    status(next,'動画を読み込み中…');prepare(next,true);
   }
  }
  const candidates=videos.filter(v=>v!==active&&nearby.has(v));
  const top=root.getBoundingClientRect().top;
  const origin=active?.getBoundingClientRect().top??top;
  near=allowWarm()&&live()?(candidates.find(v=>v.getBoundingClientRect().top>=origin)||candidates.at(-1)):null;
  if(measured&&measuredAhead)for(const v of videos)if(v!==active&&v!==near&&v!==firstSlot&&v.hasAttribute('src'))releaseStream(v);
  if(measured&&near&&!near.hasAttribute('src'))prepare(near,false);
  const previews=[active,near].filter(v=>v&&v.readyState<2&&!v.poster&&!previewed.has(v));
  if(previews.length&&live()){
   for(const v of previews)previewed.add(v);
   void loadVideoPosters(a,previews.map(v=>v.dataset.homeVideo),feedStartup.get(a.posts)).then(()=>{
    if(!live())return;
    for(const v of previews){
     const pic=cachedVideoPoster(a,v.dataset.homeVideo);
     if(pic&&v.readyState<2)v.poster=pic;
    }
   });
  }
  if(firstSlot&&!firstSlot.hasAttribute('src')&&firstSlot!==active&&firstSlot!==near)prepare(firstSlot,false);
  if(!firstSlot)void warmReel(a,first,()=>live()&&!firstSlot);
 }
 const onPlaying=e=>{const v=e.currentTarget;if(v!==active||!live()){v.pause();return;}status(v,'');};
 const onError=e=>{const v=e.currentTarget;if(v===active&&v.error)status(v,'再生できません。下のボタンから動画をご覧ください。');};
 const onTime=e=>{const v=e.currentTarget;if(v!==active||!live()){v.pause();return;}if(!v.paused&&videoSession?.expiresAt<Date.now()+30000)void prepareVideoSession(a).catch(()=>{});};
 if(!window.IntersectionObserver){for(const v of videos)status(v,'下のボタンから動画をご覧ください。');return;}
 const observer=new IntersectionObserver(entries=>{measured=true;for(const e of entries)ratios.set(e.target,e.isIntersecting?e.intersectionRatio:0);select();},{root,threshold:[0,0.55,0.75,1]});
 const ahead=new IntersectionObserver(entries=>{measuredAhead=true;for(const e of entries)e.isIntersecting?nearby.add(e.target):nearby.delete(e.target);select();},{root,rootMargin:'400px 0px 1300px'});
 function registerVideos(slots){
  if(disposed)return;
  for(const slot of slots){
   const v=adopt(slot);
   const pic=cachedVideoPoster(a,v.dataset.homeVideo);
   if(pic&&v.readyState<2)v.poster=pic;
   if(v.dataset.homeVideo===first?.id)firstSlot=v;
   videos.push(v);
   v.addEventListener('playing',onPlaying);v.addEventListener('error',onError);v.addEventListener('timeupdate',onTime);
   observer.observe(v);ahead.observe(v);
  }
 }
 registerVideos(root.querySelectorAll('video[data-home-video]'));
 for(const [key,item] of staged)if(key!==first?.id||item.account!==a)dropStream(key);
 // Start the first visible video before observer callbacks and lower-priority requests.
 if(videos.length&&allowWarm()&&live()&&typeof S!=='undefined'&&!S.scroll?.[S.mode+':home']){
  const v=videos[0],rect=v.getBoundingClientRect(),bounds=root.getBoundingClientRect();
  if(rect.bottom>bounds.top&&rect.top<bounds.bottom&&rect.height>0){
   near=v;prepare(v,false);
  }
 }
 if(!videos.length)select();
 const dialogs=new MutationObserver(select);
 dialogs.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 document.addEventListener('visibilitychange',select);
 disposeHomeVideos=()=>{
  disposed=true;++revision;observer.disconnect();ahead.disconnect();dialogs.disconnect();document.removeEventListener('visibilitychange',select);
  for(const v of videos){
   v.removeEventListener('playing',onPlaying);v.removeEventListener('error',onError);v.removeEventListener('timeupdate',onTime);

  }
  const toReels=root.querySelector('#umapi-reel-feed');
  const target=a.reelTarget||first?.id;
  // Another response may render the same feed before either observer runs.
  // On a refresh, keep the incoming cover ahead of the outgoing video in the two-slot pool.
  const cover=videos.find(v=>v.dataset.homeVideo===a.posts?.[0]?.id);
  const kept=new Set([cover,firstSlot,active,...videos].filter(v=>v?.hasAttribute('src')));
  let count=staged.size;
  for(const v of kept){
   if((toReels&&v.dataset.homeVideo!==target)||count>=2)releaseStream(v);
   else{keepStream(a,v.dataset.homeVideo,v);count++;}
  }
 };
 return registerVideos;
}
window.umapiObserveVideos=function(root){
 giftDecorations(root,window.umapiAccount,accountRequest);
 if(disposeHomeVideos){disposeHomeVideos();disposeHomeVideos=null;}
 mountReels(root);
 if(!root.querySelector('#umapi-reel-feed,.oshi-strip')||window.umapiAccount?.state!=='member')clearStaged();
 const registerVideos=mountHomeVideos(root);
 observeHomePosts(root);
 mountHomeFeed(root,registerVideos);
 mountSupportDM(root);
 if(videoObserver)videoObserver.disconnect();
 if(!('IntersectionObserver' in window)){root.querySelectorAll('video.scene').forEach(v=>{v.controls=true;});return;}
 videoObserver=new IntersectionObserver(entries=>{for(const entry of entries){const v=entry.target;if(entry.isIntersecting&&entry.intersectionRatio>=0.55){v.play().catch(()=>{v.controls=true;});}else v.pause();}},{root,threshold:[0,0.55,1]});
 root.querySelectorAll('video.scene').forEach(v=>videoObserver.observe(v));
};
const memberDM=createMemberDM({request:accountRequest,escape:postEscape,day:dmDate,time:dmTime,validMemberId});
if(document.querySelector('#app'))window.umapiObserveVideos(document.querySelector('#app'));

const noticeLabels={activity:'応援活動報告',follow:'フォローしました',like:'いいねしました',comment:'コメントしました',repost:'再投稿しました'};
const noticeColors={follow:'#286348',like:'#d84463',comment:'#397aa3',repost:'#258354'};
const noticeButton=()=>document.querySelector('.topbar button[aria-label="通知"]');
function pendingHorses(a){
 return (a?.managerHorses||[]).filter(h=>Object.hasOwn(horseNames,h)&&Number.isSafeInteger(a.awaiting?.[h])&&a.awaiting[h]>0);
}
function paintGiftQueue(a){
 const total=pendingHorses(a).reduce((n,h)=>n+a.awaiting[h],0);
 const button=document.getElementById('umapi-awaiting');
 if(button){
  button.hidden=!total;button.style.display=total?'inline-flex':'none';
  button.textContent='お礼動画 未送信 '+total+'件 ›';
 }
 for(const badge of document.querySelectorAll('[data-awaiting-horse]')){
  const h=badge.dataset.awaitingHorse;
  const count=a?.managerHorses?.includes(h)&&a.awaiting?.[h];
  badge.textContent=count?' ・ 未送信 '+count+'件':'';
 }
}
function validGiftNotice(g){
 return g&&Object.hasOwn(horseNames,g.horse)&&Object.hasOwn(supportGifts,g.gift_kind)&&
  /^[0-9a-f-]{36}$/i.test(g.id)&&Number.isSafeInteger(g.quantity)&&Number.isSafeInteger(g.amount)&&typeof g.waiting==='boolean';
}
function giftNotice(n){
 const g=n.gift;
 const label=g.gift_kind!=='bouquet'?'お礼は自動DM':g.waiting?'個別お礼動画 未送信':'個別お礼動画 送信済み';
 return '<button type="button" data-notice-key="'+n.event_key+'" style="width:100%;display:flex;gap:10px;align-items:flex-start;text-align:left;border:0;border-bottom:1px solid #e5e9e6;padding:14px 8px;background:'+(n.is_read?'white':'#eff7f1')+';color:#193c30;font:inherit;cursor:pointer">'+
  '<span aria-hidden="true" style="font-size:24px">'+supportGifts[g.gift_kind].icon+'</span>'+
  '<span style="min-width:0;flex:1;overflow-wrap:anywhere"><b>'+horseNames[g.horse]+'にギフトが届きました</b>'+
  '<span style="display:block;margin:5px 0;font-size:13px">'+postEscape(n.author)+'さんから '+postEscape(giftTitle(g))+'（¥'+g.amount.toLocaleString('ja-JP')+'）</span>'+
  '<strong style="font-size:12px;color:'+(g.waiting?'#905209':'#286348')+'">'+label+' ›</strong>'+
  '<small style="display:block;color:#63716a;margin-top:5px">'+postEscape(noticeDate(n.created_at))+' ・ テスト決済</small></span>'+
  (n.is_read?'':'<span aria-label="未読" style="width:8px;height:8px;flex:none;background:#d84463;border-radius:50%;margin-top:8px"></span>')+'</button>';
}
function paintNotificationBadge(){
 paintGiftQueue(window.umapiAccount);
 const b=noticeButton();if(!b)return;
 const a=window.umapiAccount;
 b.style.position='relative';b.title='通知';
 let badge=b.querySelector('[data-notice-badge]');
 if(!badge){badge=document.createElement('span');badge.dataset.noticeBadge='';badge.style.cssText='position:absolute;top:-2px;right:-3px;border:2px solid white;background:#d84463;color:white;border-radius:12px;min-width:18px;padding:1px 4px;font-size:10px;font-weight:700;line-height:14px;box-sizing:border-box;text-align:center;pointer-events:none';b.append(badge);}
 const unread=a?.state==='member'?a.noticeUnread||0:0;badge.hidden=!unread;badge.textContent=unread>99?'99+':String(unread);b.title=unread?'未読通知 '+unread+'件':'通知';b.setAttribute('aria-description',unread?'未読 '+unread+'件':'');
}
function acceptNotifications(a,data){
 if(!Array.isArray(data.notifications)||!Number.isInteger(data.unread)||data.unread<0)throw Error('notifications');
 if(window.umapiAccount!==a)return false;
 a.notices=data.notifications.filter(n=>{
  if(!/^[0-9a-f]{32}$/.test(n.event_key))return false;
  if(n.kind==='gift')return validGiftNotice(n.gift);
  return Object.hasOwn(noticeLabels,n.kind)&&(n.kind==='follow'?validMemberId(n.actor_id):/^[0-9a-f-]{36}$/i.test(n.post_id));
 });
 a.awaiting=data.awaiting||{};
 if(Number.isSafeInteger(data.dmUnread)&&data.dmUnread>=0){a.dmUnread=data.dmUnread;memberDM.badge();}
 a.noticeUnread=data.unread;paintNotificationBadge();return true;
}
async function refreshNotifications(a=window.umapiAccount,startupToken){
 if(a?.state!=='member'||window.umapiAccount!==a)return false;
 if(a.noticeTask)return a.noticeTask;
 const task=accountRequest('/api/posts?inbox=1',undefined,startupToken).then(data=>acceptNotifications(a,data)).catch(()=>false);
 a.noticeTask=task;
 try{return await task;}finally{if(a.noticeTask===task)a.noticeTask=null;}
}
async function markNotifications(a,keys){
 if(a.noticeTask)await a.noticeTask;
 if(window.umapiAccount!==a)return false;
 const task=accountRequest('/api/posts',{action:'readNotifications',keys}).then(data=>acceptNotifications(a,data)).catch(()=>false);
 a.noticeTask=task;
 try{return await task;}finally{if(a.noticeTask===task)a.noticeTask=null;}
}
function noticeDate(value){const d=new Date(value);return Number.isFinite(+d)?d.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';}
function openNotifications(){
 const a=window.umapiAccount;
 if(a?.state==='guest'){location.href='/account';return;}
 if(a?.state!=='member'){if(typeof toast==='function')toast('アカウントを確認中です。再試行してください。');return;}
 if(document.getElementById('umapi-notifications'))return;
 const d=document.createElement('dialog');d.id='umapi-notifications';d.setAttribute('aria-labelledby','un-title');
 d.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 24px));height:min(720px,85dvh);max-height:85dvh;overflow:auto;border:1px solid #e5e9e6;border-radius:20px;padding:16px;background:white;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<header style="display:flex;align-items:center;gap:10px;position:sticky;top:-16px;background:white;z-index:1;padding:8px 0;border-bottom:1px solid #e5e9e6"><button type="button" id="un-back" aria-label="通知一覧に戻る" class="btn soft sm" hidden>‹ 戻る</button><h2 id="un-title" style="flex:1;font-size:20px;margin:0">通知</h2><button type="button" id="un-close" aria-label="閉じる" style="border:0;background:transparent;font-size:26px;min-width:44px;min-height:44px">×</button></header><div id="un-toolbar" style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:12px 0;flex-wrap:wrap"><button type="button" class="btn soft sm" id="un-refresh">更新</button><button type="button" class="btn soft sm" id="un-all">表示中をすべて既読</button></div><p id="un-status" role="status" style="font-size:12px;margin:4px 0;color:#63716a"></p><div id="un-list"></div>';
 document.body.append(d);const q=id=>d.querySelector('#un-'+id);let busy=false,detail=false;
 const current=()=>d.isConnected&&d.open&&window.umapiAccount===a;
 const controls=()=>{q('refresh').disabled=busy;q('all').disabled=busy||!a.notices?.some(n=>!n.is_read);q('back').disabled=busy;for(const b of q('list').querySelectorAll('button'))b.disabled=busy;};
 const visitActor=n=>{
  if(!validMemberId(n.actor_id)){q('status').textContent='プロフィールを表示できません。通知を更新してください。';return;}
  // Close the current modal before opening another; reading a notice must not block navigation.
  d.close();d.remove();
  openMemberProfile(n.actor_id,()=>openNotifications());
  if(!n.is_read)void markNotifications(a,[n.event_key]).then(ok=>{if(!ok&&window.umapiAccount===a&&typeof toast==='function')toast('既読を保存できませんでした。通知一覧で再試行できます。');}).catch(()=>{});
 };
 const showList=()=>{
  detail=false;q('title').textContent='通知';q('back').hidden=true;q('back').style.display='none';q('toolbar').style.display='flex';
  const rows=a.notices;
  if(!Array.isArray(rows)){q('list').innerHTML='<p class="mute">通知を読み込み中…</p>';controls();return;}
  q('list').innerHTML=rows.length?rows.map(n=>{
   if(n.kind==='gift')return giftNotice(n);
   if(n.kind==='activity')return '<button type="button" data-notice-key="'+n.event_key+'" style="display:block;width:100%;text-align:left;color:#193c30;border:0;border-bottom:1px solid #e5e9e6;padding:16px 10px;font:inherit;background:'+(n.is_read?'white':'#eff7f1')+'"><b>'+postEscape(horseNames[n.excerpt]||'応援した馬')+'の応援活動報告が届きました</b><br><small>'+postEscape(noticeDate(n.created_at))+' ・ 報告を見る ›</small></button>';
   const profileName=validMemberId(n.actor_id)?'<button type="button" data-notice-actor="'+n.event_key+'" style="font:inherit;font-weight:700;color:#286348;border:0;background:transparent;text-align:left;text-decoration:underline;text-underline-offset:3px;padding:5px 0;overflow-wrap:anywhere" aria-label="'+postEscape(n.author)+'さんのプロフィール">'+postEscape(n.author)+'</button>':'<b>'+postEscape(n.author)+'</b>';
   const artwork=n.kind==='follow'?'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6m-3-3h6"/>':reactionIcons[n.kind==='comment'?'comments':n.kind];
   return '<div style="display:flex;gap:12px;align-items:flex-start;border-bottom:1px solid #e5e9e6;background:'+(n.is_read?'white':'#eff7f1')+';padding:12px 8px"><span style="flex:0 0 38px;width:38px;height:38px;border-radius:50%;background:#f4f6f4;display:grid;place-items:center;color:'+noticeColors[n.kind]+'"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+artwork+'</svg></span><div style="flex:1;min-width:0;overflow-wrap:anywhere">'+profileName+'<button type="button" data-notice-key="'+n.event_key+'" style="display:block;width:100%;text-align:left;border:0;background:transparent;color:#193c30;font:inherit;cursor:pointer;padding:4px 0">さんが'+(n.kind==='follow'?'あなたを':'あなたの投稿に')+noticeLabels[n.kind]+(n.kind==='comment'&&n.excerpt?'<span style="display:block;margin-top:5px;color:#63716a">'+postEscape(n.excerpt)+'</span>':'')+'<small style="display:block;color:#63716a;margin-top:6px">'+postEscape(noticeDate(n.created_at))+(n.kind==='follow'?' ・ プロフィールを見る':' ・ 投稿を見る')+'</small></button></div>'+(!n.is_read?'<span aria-label="未読" style="width:8px;height:8px;flex:0 0 8px;background:#d84463;border-radius:50%;margin-top:8px"></span>':'')+'</div>';
  }).join(''):'<p style="text-align:center;color:#63716a;padding:40px 10px">まだ通知はありません。</p>';
  const waiting=pendingHorses(a);
  if(waiting.length){
   const panel=document.createElement('section');
   panel.style.cssText='padding:12px;background:#fff5df;border-radius:14px;margin:10px 0';
   panel.innerHTML='<b style="font-size:14px;color:#76481c">未送信のお礼動画</b>'+waiting.map(h=>
    '<button type="button" class="btn soft block" data-waiting="'+h+'" style="margin-top:7px;text-align:left;background:white;color:#70460f">'+horseNames[h]+'　'+a.awaiting[h]+'件　送信先を見る ›</button>').join('');
   q('list').prepend(panel);
  }
  q('status').textContent='未読 '+(a.noticeUnread||0)+'件 ・ 未読優先で最大50件を表示';controls();
 };
 async function reload(){
  if(busy)return;busy=true;controls();q('status').textContent='通知を更新しています…';
  const ok=await refreshNotifications(a);if(!current())return;busy=false;showList();if(!ok){q('status').textContent='通知を取得できませんでした。更新してください。';if(!Array.isArray(a.notices))q('list').textContent='';}
 }
 q('close').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());
 q('back').onclick=()=>{if(!busy)showList();};
 q('refresh').onclick=reload;
 q('all').onclick=async()=>{if(busy)return;const keys=(a.notices||[]).filter(n=>!n.is_read).map(n=>n.event_key);if(!keys.length)return;busy=true;controls();const ok=await markNotifications(a,keys);if(!current())return;busy=false;showList();if(!ok)q('status').textContent='既読を保存できませんでした。再試行してください。';};
 q('list').onclick=async e=>{
  if(busy||!current())return;
  const waiting=e.target.closest('[data-waiting]');
  if(waiting){
   const horse=waiting.dataset.waiting;
   if(!a.managerHorses?.includes(horse))return;
   d.close();d.remove();void openManagerSupport(horse,{waiting:true});return;
  }
  const actor=e.target.closest('[data-notice-actor]');
  if(actor){const n=a.notices?.find(x=>x.event_key===actor.dataset.noticeActor);if(n)visitActor(n);return;}
  const comment=e.target.closest('[data-notice-comments]');if(comment){const id=comment.dataset.noticeComments;d.close();await openFanComments(id);return;}
  const b=e.target.closest('[data-notice-key]');if(!b||detail)return;
  const n=a.notices?.find(x=>x.event_key===b.dataset.noticeKey);if(!n)return;
  if(n.kind==='gift'){
   if(!a.managerHorses?.includes(n.gift.horse)){q('status').textContent='担当馬の情報を確認してください。';return;}
   d.close();d.remove();
   void openManagerSupport(n.gift.horse,{orderId:n.gift.id});
   if(!n.is_read)void markNotifications(a,[n.event_key]);
   return;
  }
  if(n.kind==='follow'){visitActor(n);return;}
  busy=true;controls();q('status').textContent='投稿を読み込み中…';
  try{
   const data=await accountRequest('/api/posts?notificationPost='+encodeURIComponent(n.post_id));
   if(!current())return;
   const p=data.post;if(!p||p.id!==n.post_id)throw Error('post');
   let marked=true;if(!n.is_read)marked=await markNotifications(a,[n.event_key]);
   if(!current())return;
   detail=true;q('title').textContent='投稿';q('back').hidden=false;q('back').style.display='inline-flex';q('toolbar').style.display='none';
   const photo=postPhoto(p.photo);
   q('list').innerHTML='<article style="padding:16px 0">'+memberName(p.author_id||'me',p.author,p.mine!==false)+managedPostLabel(p)+'<p class="mute" style="font-size:12px">'+postEscape(noticeDate(p.created_at))+(p.edited_at?' ・ 編集済み':'')+'</p>'+(photo?photoGallery(p):'')+videoButton(p)+'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+postEscape(p.body)+'</p><button type="button" class="btn soft" data-notice-comments="'+p.id+'">コメントを見る</button></article>';
   q('status').textContent=marked?'': '既読を保存できませんでした。通知一覧から再試行してください。';
  }catch(err){if(current()){q('status').textContent=String(err.message).startsWith('F404')?'投稿は削除されたか、表示できません。更新してください。':'投稿を取得できませんでした。再試行してください。';}}
  finally{busy=false;if(current())controls();}
 };
 d.showModal();showList();void reload();
}
document.addEventListener('click',e=>{if(e.target.closest?.('.topbar button[aria-label="通知"],#umapi-awaiting'))openNotifications();});
function refreshVisibleNotifications(){
 if(!document.hidden&&document.querySelector('#tabbar [data-arg="dm"],[data-awaiting-horse],.topbar button[aria-label="通知"]')&&
    !document.querySelector('#umapi-notifications,#umapi-member-chat,[data-member-inbox]'))void refreshNotifications();
}
window.addEventListener('focus',refreshVisibleNotifications);
document.addEventListener('visibilitychange',refreshVisibleNotifications);
setInterval(refreshVisibleNotifications,60000);

function validMemberId(id){return typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);}
function memberName(id,name,mine=false){
 const label=postEscape(name||'うまぴユーザー');
 return validMemberId(id)?'<button type="button" data-member-profile="'+(mine?'me':id)+'" style="padding:4px 0;border:0;background:transparent;color:#286348;font:inherit;font-weight:700;text-align:left;overflow-wrap:anywhere;cursor:pointer;text-decoration:underline;text-underline-offset:3px">'+label+'</button>':'<b style="overflow-wrap:anywhere">'+label+'</b>';
}
function openMemberProfile(target,returnToPrevious=null){
 const a=window.umapiAccount;
 if(a?.state==='guest'){location.href='/account';return;}
 if(a?.state!=='member'||!validMemberId(target)||document.getElementById('umapi-member-profile'))return;
 const d=document.createElement('dialog');d.id='umapi-member-profile';d.setAttribute('aria-labelledby','mp-title');
 d.style.cssText='position:fixed;inset:0;margin:auto;width:min(480px,calc(100% - 24px));height:fit-content;max-height:85dvh;overflow:auto;border:1px solid #e5e9e6;border-radius:20px;padding:18px;background:white;color:#193c30;box-sizing:border-box;font:inherit';
 d.innerHTML='<style>#umapi-member-profile [hidden]{display:none!important}#umapi-member-profile::backdrop{background:#0006}</style><header style="display:flex;align-items:center;gap:8px;border-bottom:1px solid #e5e9e6;padding-bottom:10px"><button type="button" class="btn soft sm" id="mp-back" hidden>‹ 戻る</button><h2 id="mp-title" style="font-size:18px;flex:1;margin:0">プロフィール</h2><button type="button" id="mp-close" aria-label="閉じる" style="border:0;background:transparent;font-size:26px;min-width:44px;min-height:44px">×</button></header><div id="mp-content" style="padding:16px 0"></div><p id="mp-status" role="status" style="font-size:13px;color:#63716a"></p><button type="button" class="btn soft sm" id="mp-retry" hidden>再試行</button>';
 document.body.append(d);const q=id=>d.querySelector('#mp-'+id);
 let busy=false,member=null,view={target,list:''},stack=[];
 const current=()=>d.open&&d.isConnected&&window.umapiAccount===a;
 const controls=()=>{q('back').hidden=!stack.length&&!returnToPrevious;q('back').style.display=q('back').hidden?'none':'inline-flex';q('back').disabled=busy&&!!stack.length;q('retry').disabled=busy;for(const b of q('content').querySelectorAll('button'))b.disabled=busy;};
 function draw(data){
  const p=data.member;
  if(!p||!validMemberId(p.id)||typeof p.name!=='string'||typeof p.following!=='boolean'||typeof p.mine!=='boolean'||!Number.isInteger(p.followers)||!Number.isInteger(p.following_count))throw Error('profile');
  member=p;
  q('title').textContent=view.list==='followers'?'フォロワー':view.list==='following'?'フォロー中':'プロフィール';
  if(view.list){
   if(!Array.isArray(data.connections))throw Error('connections');
   q('content').innerHTML='<p class="mute">'+postEscape(p.name)+'さん ・ 最大50人</p>'+(data.connections.length?data.connections.filter(x=>validMemberId(x.id)).map(x=>'<div style="padding:12px 0;border-bottom:1px solid #e5e9e6"><button type="button" data-mp-user="'+x.id+'" style="width:100%;text-align:left;border:0;background:transparent;color:#286348;font:inherit;font-weight:700;overflow-wrap:anywhere">'+postEscape(x.name)+'　›</button></div>').join(''):'<p class="mute">まだいません。</p>');
  }else{
   q('content').innerHTML='<div style="display:flex;align-items:center;gap:14px;margin-bottom:20px"><div style="flex:0 0 58px;height:58px;border-radius:50%;background:#eaf3ed;color:#286348;display:grid;place-items:center;font-size:24px;font-weight:700">'+postEscape(Array.from(p.name||'馬')[0])+'</div><div style="min-width:0;overflow-wrap:anywhere;font-size:20px;font-weight:700">'+postEscape(p.name)+'</div></div><div style="display:flex;gap:8px;margin-bottom:16px"><button type="button" class="btn soft" data-mp-list="following" style="flex:1">'+p.following_count+' フォロー中</button><button type="button" class="btn soft" data-mp-list="followers" style="flex:1">'+p.followers+' フォロワー</button></div>'+(p.mine?'<p class="mute">あなたのプロフィールです。</p>':'<button type="button" data-mp-follow class="btn '+(p.following?'soft':'primary')+'" aria-pressed="'+p.following+'" style="width:100%;min-height:44px">'+(p.following?'フォロー中（解除）':'フォローする')+'</button>');
   if(!p.mine&&p.following&&p.follows_me){
    const message=document.createElement('button');message.type='button';message.dataset.mpMessage='';
    message.className='btn primary block';message.style.cssText='width:100%;margin-top:10px;min-height:44px';message.textContent='メッセージを送る';
    q('content').append(message);
   }else if(!p.mine){
    const hint=document.createElement('p');hint.className='mute';hint.style.cssText='margin-top:10px;font-size:12px';
    hint.textContent=p.follows_me?'フォローを返すとDMで話せます。':'相互フォローになるとDMで話せます。';
    q('content').append(hint);
   }
  }
 }
 async function load(body){
  if(busy||!current())return;
  busy=true;q('retry').hidden=true;controls();q('status').textContent=body?'保存中…':'読み込み中…';
  try{
   const data=await accountRequest('/api/posts?memberProfile='+encodeURIComponent(view.target)+(view.list?'&connections='+view.list:''),body);
   if(!current())return;
   if(view.target!=='me'&&data.member?.id!==view.target)throw Error('identity');
   draw(data);q('status').textContent='';
   if(body){void memberDM.refresh();void refreshNotifications(a);}
  }catch{
   if(current()){q('status').textContent=body?'保存結果を確認できませんでした。再試行して現在の状態を確認してください。':'プロフィールを取得できませんでした。再試行してください。';q('content').replaceChildren();q('retry').hidden=false;}
  }finally{busy=false;if(current())controls();}
 }
 q('close').onclick=()=>d.close();d.addEventListener('close',()=>d.remove());
 q('retry').onclick=()=>load();
 q('back').onclick=()=>{if(stack.length){if(!busy){view=stack.pop();q('content').replaceChildren();void load();}}else if(returnToPrevious){d.close();d.remove();returnToPrevious();}};
 q('content').onclick=e=>{
  if(busy||!member||!current())return;
  const list=e.target.closest('[data-mp-list]'),person=e.target.closest('[data-mp-user]'),follow=e.target.closest('[data-mp-follow]');
  if(list||person){stack.push(view);view=list?{target:member.id,list:list.dataset.mpList}:{target:person.dataset.mpUser,list:''};q('content').replaceChildren();void load();}
  else if(e.target.closest('[data-mp-message]')&&member.following&&member.follows_me){
   d.close();d.remove();memberDM.open(a,member.id);
  }
  else if(follow&&!member.mine)void load({action:'followUser',target:member.id,active:!member.following,viewer:a.user.id});
 };
 d.showModal();void load();
}
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-member-profile]');if(!b||b.disabled)return;
 const parent=b.closest('dialog');
 if(parent?.id==='umapi-fan-comments'){
  const postId=parent.dataset.postId;
  parent.close();parent.remove();openMemberProfile(b.dataset.memberProfile,()=>openFanComments(postId));return;
 }
 if(parent?.id==='umapi-notifications'){
  parent.close();parent.remove();openMemberProfile(b.dataset.memberProfile,()=>openNotifications());return;
 }
 openMemberProfile(b.dataset.memberProfile);
});

syncAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)syncAccount();});
