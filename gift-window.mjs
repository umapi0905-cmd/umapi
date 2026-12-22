// V5 is isolated from the feed's global CSS and navigation. Authentication,
// order verification, and navigation stay in the account module.
const keyFor=a=>'umapi.gift.v5.'+a.user.id;
function preference(a,name,value){
 const key=keyFor(a)+'.'+name;
 try{
  if(value===undefined)return localStorage.getItem(key)||'';
  if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);
  return true;
 }catch{return false}
}
export function giftDecorations(root,a){
 if(a?.state!=='member')return;
 const me=root.querySelector('.me'),avatar=me?.querySelector('.av');
 if(!avatar||me.dataset.decorated)return;
 me.dataset.decorated='1';
 const cover=preference(a,'cover'),frame=preference(a,'frame');
 if(cover&&cover.startsWith('data:image/jpeg;base64,')){
  const photo=document.createElement('img');
  photo.src=cover;photo.alt='思い出アルバムで選んだ色紙';
  photo.style.cssText='width:100%;height:100%;object-fit:cover;object-position:center 38%;display:block';
  const banner=document.createElement('button');
  banner.type='button';banner.dataset.giftAlbum='';
  banner.setAttribute('aria-label','色紙を見る・思い出アルバムを開く');
  banner.style.cssText='display:block;width:calc(100% - 36px);margin:0 auto;border-radius:18px 18px 0 0;overflow:hidden;aspect-ratio:2.1;padding:0;background:#efe2bd';
  banner.append(photo);me.before(banner);
 }
 if(frame&&frame.startsWith('data:image/svg+xml,')){
  const rim=document.createElement('img');
  rim.src=frame;rim.alt='推し活フレーム';
  rim.style.cssText='position:absolute;inset:-22%;height:144%;width:144%;pointer-events:none';
  avatar.style.overflow='visible';avatar.style.position='relative';
  avatar.append(rim);
 }
}
export async function showGifts(a,options,{request,usage,estimate,result,history,dm}){
 if(!a || a!==window.umapiAccount || document.getElementById('umapi-gift-window'))return;
 const modal=document.createElement('dialog'),iframe=document.createElement('iframe');
 modal.id='umapi-gift-window';
 modal.setAttribute('aria-label','応援ギフト');
 modal.style.cssText='position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(460px,100vw);max-width:100vw;height:min(920px,100dvh);max-height:100dvh;padding:0;border:0;border-radius:16px;overflow:hidden;background:#fffdf9;color:#154838';
 iframe.title='にんじんギフトと思い出アルバム';
 iframe.style.cssText='width:100%;height:100%;display:block;border:0';
 modal.innerHTML='<style>#umapi-gift-window::backdrop{background:#102d27bb}</style><div style="position:absolute;inset:0;display:grid;align-content:center;justify-items:center;gap:18px;padding:22px;text-align:center;background:#fffdf9"><p role="status">思い出を読み込んでいます…</p><button class="btn soft" type="button">閉じる</button></div>';
 const overlay=modal.querySelector('div');
 let busy=false,changed=false;
 const live=()=>modal.open&&modal.isConnected&&a===window.umapiAccount;
 function close(){
  if(busy)return;
  modal.close();modal.remove();
  if(changed&&window.umapiAccount===a&&typeof render==='function')render();
 }
 modal.oncancel=e=>{e.preventDefault();close()};
 overlay.querySelector('button').onclick=close;
 const ready=new Promise((resolve,reject)=>{
  iframe.onload=()=>typeof iframe.contentWindow.mountGifts==='function'?resolve():reject(Error('stage'));
  iframe.onerror=reject;
 });
 iframe.src='/gift-stage'+new URL(import.meta.url).search;
 modal.prepend(iframe);
 document.body.append(modal);modal.showModal();
 const album=async()=>{
  const data=await request('/api/posts',{action:'supportAlbum'});
  if(!live()||data.test!==true||!Array.isArray(data.orders))throw Error('album');
  return data.orders;
 };
 const connection={
  key:keyFor(a),close,estimate,usage,
  status:horse=>request('/api/posts',{action:'supportStatus',horse}),
  async send(payload){
   if(!live()||busy)throw Error('closed');
   busy=true;
   try{
    const r=await request('/api/posts',payload);
    if(!live()||r.test!==true||r.orderId!==payload.id||r.verify!==true)throw Error('order');
    const verified=await request('/api/posts',{action:'supportVerify',id:payload.id});
    if(!live()||verified.test!==true||verified.horse!==payload.horse||verified.gift_kind!==payload.gift)throw Error('verify');
    if(verified.status!=='paid')return {paid:false};
    delete a.dmOrders;
    return {paid:true,rows:await album()};
   }finally{busy=false}
  },
  result(id){if(live()){close();result(id)}},
  history(){if(live()){close();history()}},
  dm(horse){if(live()){close();dm(horse)}},
  cover(image){if(live()){preference(a,'cover',image);changed=true}},
  frame(level,defs,shape){
   if(!live())return;
   const svg=shape.replace(/<svg[^>]*>/,tag=>tag+defs.slice(defs.indexOf('<defs>'),defs.indexOf('</defs>')+7));
   preference(a,'frame',level?'data:image/svg+xml,'+encodeURIComponent(svg):'');
   changed=true;
  }
 };
 try{
  const [rows]=await Promise.all([album(),ready]);
  if(!live())return;
  if(options.album&&!options.horse)options.horse=rows.filter(r=>r.gift_version===5).at(-1)?.horse||'solaris';
  iframe.contentWindow.mountGifts(connection,rows,options);
  overlay.remove();iframe.focus();
 }catch{
  if(live())overlay.querySelector('p').textContent='ギフトを読み込めませんでした。閉じてからもう一度お試しください。';
 }
}
