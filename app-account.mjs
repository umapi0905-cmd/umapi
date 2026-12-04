import { createAuthClient } from '@neondatabase/auth';
window.umapiAccount={state:'loading'};
let client, authBase, saving=false;
async function favoritesRequest(body){
 const session=await client.getSession();
 if(session.error||!session.data?.user?.emailVerified)throw Error('F01');
 const reply=await fetch(authBase.replace(/\/$/,'')+'/token',{credentials:'include',cache:'no-store'});
 if(!reply.ok)throw Error('F02');
 const token=(await reply.json()).token;
 if(typeof token!=='string'||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('F03');
 const response=await fetch('/api/favorites',{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!response.ok){const info=await response.json().catch(()=>({}));const stage=['database','session','table','write','read','header','identity'].includes(info.stage)?info.stage:'';const code=typeof info.code==='string'&&/^[A-Z0-9]{5}$/.test(info.code)?info.code:'';throw Error('F'+response.status+(stage?' / '+stage:'')+(code?' / '+code:''));}
 const data=await response.json();if(!Array.isArray(data.favorites))throw Error('favorites');return data;
}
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
    const response=await fetch('/api/auth-config',{cache:'no-store'});
    if(!response.ok) throw new Error('config');
    const {authUrl}=await response.json();
    authBase=authUrl;
    const auth=client=createAuthClient(authUrl);
    const result=await auth.getSession();
    if(result.error) throw new Error('session');
    const user=result.data?.user;
    window.umapiAccount=user?.emailVerified?{state:'member',user:{name:String(user.name||'')}}:{state:'guest'};
    if(window.umapiAccount.state==='member'){try{const data=await favoritesRequest();window.umapiAccount.favorites=data.favorites;window.umapiAccount.followedAt=data.followedAt||{};}catch(e){window.umapiAccount.favoriteMessage='推し馬を取得できませんでした。再読み込みしてください。（'+(/^F(?:0[123]|[0-9]{3})(?: \/ [a-z]+)?(?: \/ [A-Z0-9]{5})?$/.test(e.message)?e.message:'F00')+'）';}}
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
syncAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)syncAccount();});
