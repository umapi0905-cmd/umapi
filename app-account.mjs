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
    if(window.umapiAccount.state==='member'){try{window.umapiAccount.posts=await getPosts();}catch{window.umapiAccount.postsError=true;}}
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


let postBusy=false;
const postPhoto=value=>typeof value==='string'&&value.length<=350000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:'';
async function getPosts(body){const data=await accountRequest('/api/posts',body);if(!Array.isArray(data.posts))throw Error('posts');if(body?.action==='create'&&data.createdId!==body.id)throw Error('保存確認');return data.posts;}
const postEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const horseNames={solaris:'ソラリス',dorado:'ドラド',meisa:'メイサ'};
window.umapiFanFeed=function(){
 const a=window.umapiAccount;
 let h='<section class="sec" style="padding-bottom:16px"><div class="row" style="justify-content:space-between;margin-bottom:10px"><h3 style="margin:0">みんなの投稿</h3><button type="button" class="btn primary sm" id="umapi-compose-fan">＋ 投稿する</button></div>';
 if(a.state==='loading')return h+'<p class="mute">読み込み中…</p></section>';
 if(a.state!=='member')return h+'<p class="mute">ログインするとファンの投稿を閲覧できます。</p></section>';
 h+='<button type="button" class="btn soft sm" id="umapi-refresh-posts">更新</button>';
 if(!Array.isArray(a.posts))return h+'<p class="mute" role="status">投稿を取得できませんでした。更新してください。</p></section>';
 if(!a.posts.length)h+='<p class="mute" style="margin-top:10px">まだ投稿がありません。馬の話や日常を自由に投稿しよう！</p>';
 for(const p of a.posts){
  if(!/^[0-9a-f-]{36}$/i.test(p.id))continue;
  const photo=postPhoto(p.photo);
  const when=new Date(p.created_at);
  h+='<article style="padding:14px 0;border-bottom:1px solid var(--line)"><div class="row" style="justify-content:space-between"><div class="grow"><b style="overflow-wrap:anywhere">'+postEscape(p.author)+'</b><p class="mute" style="font-size:12px">'+postEscape((p.horse_ids||[p.horse_id]).map(id=>horseNames[id]).filter(Boolean).join('・'))+((p.horse_ids||[p.horse_id]).some(id=>horseNames[id])?' ・ ':'')+postEscape(Number.isFinite(+when)?when.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'')+'</p></div><button type="button" class="btn soft sm" data-fan-post="'+(p.mine?'delete':'report')+'" data-post-id="'+p.id+'">'+(p.mine?'削除':'通報')+'</button></div>'+(photo?'<img loading="lazy" alt="投稿写真" src="'+photo+'" style="width:100%;max-height:420px;object-fit:contain;border-radius:12px;margin-top:10px">':'')+'<p style="white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px">'+postEscape(p.body)+'</p></article>';
 }
 return h+'</section>';
};
async function refreshPosts(body){
 if(postBusy)return false;
 const a=window.umapiAccount;if(a.state!=='member')return false;
 postBusy=true;
 try{let posts=await getPosts(body);if(body?.action==='create'){posts=await getPosts();if(!posts.some(p=>p.id===body.id&&p.mine))throw Error('保存後の取得確認');}if(window.umapiAccount!==a)return false;a.posts=posts;return true;}
 catch(e){a.postError=e.message;if(typeof toast==='function')toast('投稿を処理できませんでした。通信状況を確認してください。');return false;}
 finally{postBusy=false;if(typeof render==='function')render();}
}
function openFanComposer(){
 const a=window.umapiAccount;
 if(a.state==='guest'){location.href='/account';return;}
 if(a.state!=='member'||document.getElementById('umapi-fan-compose'))return;
 const d=document.createElement('dialog');d.id='umapi-fan-compose';
 d.style.cssText='width:min(390px,calc(100% - 32px));max-height:85dvh;position:fixed;inset:0;margin:auto;overflow:auto;border:0;border-radius:20px;padding:20px;background:#fafbf8;color:#193c30;font:inherit;box-sizing:border-box';
 d.innerHTML='<form style="display:grid;gap:12px"><h2>新しい投稿</h2><p style="font-size:13px">投稿はログイン済みの他の利用者に表示されます。許可のある写真のみ投稿してください。個人情報は載せないでください。</p><fieldset style="border:1px solid #a6b8ac;border-radius:8px;padding:10px;display:grid;gap:8px"><legend>馬をタグ付け（任意）</legend><small>タグなしでも投稿できます。複数選択可。</small><label><input type="checkbox" name="horse" value="solaris"> ソラリス</label><label><input type="checkbox" name="horse" value="dorado"> ドラド</label><label><input type="checkbox" name="horse" value="meisa"> メイサ</label></fieldset><label for="fp-body">本文（500文字まで）</label><textarea id="fp-body" rows="4" maxlength="500" placeholder="馬の話や今日のできごと…" style="padding:10px;border:1px solid #a6b8ac;border-radius:8px"></textarea><label for="fp-file">写真（任意）</label><input type="file" id="fp-file" accept="image/jpeg,image/png,image/webp" style="max-width:100%"><img id="fp-preview" alt="投稿写真のプレビュー" style="width:100%;max-height:250px;object-fit:contain" hidden><button type="button" id="fp-remove" class="btn soft">写真を外す</button><p id="fp-status" role="status" style="font-size:13px"></p><button type="submit" class="btn primary">投稿する</button><button type="button" id="fp-cancel" class="btn soft">キャンセル</button></form>';
 document.body.append(d);const form=d.querySelector('form'),q=id=>d.querySelector('#fp-'+id);
 let photo='',busy=false,processing=false,postId=crypto.randomUUID();
 const controls=()=>{for(const el of form.elements)el.disabled=busy||processing;};
 const preview=()=>{q('preview').hidden=!photo;if(photo)q('preview').src=photo;else q('preview').removeAttribute('src');};
 q('remove').onclick=()=>{photo='';q('file').value='';preview();};
 q('file').onchange=async()=>{const file=q('file').files[0];if(!file)return;processing=true;controls();q('status').textContent='写真を準備しています…';let url;
 try{if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15000000)throw Error('image');url=URL.createObjectURL(file);const img=new Image();img.src=url;await img.decode();if(!img.width||!img.height)throw Error('image');const scale=Math.min(1,900/Math.max(img.width,img.height));const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);let next='';for(const quality of [.78,.6,.4,.25]){next=postPhoto(canvas.toDataURL('image/jpeg',quality));if(next)break;}if(!next)throw Error('image');photo=next;preview();q('status').textContent='';}catch{q('status').textContent='15MB以下のJPEG・PNG・WebP写真を選択してください。';}finally{if(url)URL.revokeObjectURL(url);processing=false;controls();}};
 q('cancel').onclick=()=>d.close();d.addEventListener('cancel',e=>{if(busy||processing)e.preventDefault();});d.addEventListener('close',()=>d.remove());
 form.onsubmit=async e=>{e.preventDefault();if(busy||processing)return;const body=q('body').value.trim();if(!body&&!photo){q('status').textContent='文章または写真を追加してください。';return;}busy=true;controls();q('status').textContent='投稿しています…';const ok=await refreshPosts({action:'create',id:postId,horseIds:Array.from(form.querySelectorAll('input[name=horse]:checked'),el=>el.value),body,photo});busy=false;controls();if(ok){d.close();if(typeof toast==='function')toast('投稿しました');}else q('status').textContent='投稿結果を確認できませんでした。もう一度お試しください。'+(a.postError?'（'+a.postError+'）':'');};
 d.showModal();
}
document.addEventListener('click',async e=>{
 if(e.target.closest?.('#umapi-compose-fan'))openFanComposer();
 else if(e.target.closest?.('#umapi-refresh-posts'))await refreshPosts();
 else{const b=e.target.closest?.('[data-fan-post]');if(!b||postBusy)return;const action=b.dataset.fanPost;if(!['delete','report'].includes(action))return;if(!confirm(action==='delete'?'この投稿を削除しますか？':'この投稿を通報して非表示にしますか？'))return;const ok=await refreshPosts({action,id:b.dataset.postId});if(ok&&typeof toast==='function')toast(action==='delete'?'削除しました':'通報を受け付けました');}
});

syncAccount();
window.addEventListener('pageshow',event=>{if(event.persisted)syncAccount();});
