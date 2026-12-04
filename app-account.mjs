import { createAuthClient } from '@neondatabase/auth';
window.umapiAccount={state:'loading'};
let client, authBase, saving=false;
async function accountRequest(path,body){
 const session=await client.getSession();
 if(session.error||!session.data?.user?.emailVerified)throw Error('F01');
 const reply=await fetch(authBase.replace(/\/$/,'')+'/token',{credentials:'include',cache:'no-store'});
 if(!reply.ok)throw Error('F02');
 const token=(await reply.json()).token;
 if(typeof token!=='string'||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('F03');
 const response=await fetch(path,{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 if(!response.ok){const info=await response.json().catch(()=>({}));const stage=['database','session','table','write','read','header','identity'].includes(info.stage)?info.stage:'';const code=typeof info.code==='string'&&/^[A-Z0-9]{5}$/.test(info.code)?info.code:'';throw Error('F'+response.status+(stage?' / '+stage:'')+(code?' / '+code:''));}
 return response.json();
}
async function favoritesRequest(body){const data=await accountRequest('/api/favorites',body);if(!Array.isArray(data.favorites))throw Error('favorites');return data;}
async function profileRequest(body){const data=await accountRequest('/api/profile',body);if(typeof data.profile?.bio!=='string'||typeof data.profile?.photo!=='string')throw Error('profile');return data.profile;}
const safePhoto=value=>typeof value==='string'&&value.length<=180000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
window.umapiProfilePhoto=()=>safePhoto(window.umapiAccount?.profile?.photo);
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
    if(window.umapiAccount.state==='member'){try{window.umapiAccount.profile=await profileRequest();}catch{window.umapiAccount.profileError=true;}}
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
 if(name!==a.user.name){const result=await client.updateUser({name});if(result.error)throw Error('name');a.user.name=name;}
 a.profile=await profileRequest({bio,photo});a.profileError=false;dialog.close();if(typeof toast==='function')toast('プロフィールを保存しました');
 }catch{q('status').textContent='一部または全部を保存できませんでした。再試行してください。';}finally{busy=false;controls();if(typeof render==='function')render();}
 };
 dialog.showModal();
};
document.addEventListener('click',e=>{if(e.target.closest?.('#umapi-edit-profile'))window.umapiEditProfile();});

syncAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)syncAccount();});
