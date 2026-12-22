// V5 is isolated from the feed's global CSS and navigation. Authentication,
// order verification, and navigation stay in the account module.
// Keep private history in memory for this signed-in account only. Different
// entry points share the same in-flight request, including a slow first read.
const ledgers=new WeakMap();
export function forgetGiftRows(a){ledgers.delete(a)}
export function giftRows(a,request){
 const current=ledgers.get(a);
 if(current&&current.until>Date.now())return current.promise;
 const item={until:Infinity};
 item.promise=request('/api/posts',{action:'supportAlbum'}).then(data=>{
  if(a!==window.umapiAccount||data.test!==true||!Array.isArray(data.orders))throw Error('album');
  item.until=Date.now()+30000;
  return data.orders;
 }).catch(e=>{if(ledgers.get(a)===item)ledgers.delete(a);throw e});
 ledgers.set(a,item);
 return item.promise;
}
// Orders arrive sorted by paid_at and id. Keep the detailed milestone query
// on the server, but reuse the album for the ordinary memories summary.
export function memorySummary(rows){
 const horses=new Map();
 for(const row of rows){
  const h=row.horse;
  if(!horses.has(h))horses.set(h,{horse:h,first_paid:row.paid_at});
  Object.assign(horses.get(h),{support_count:row.ordinal,support_amount:row.total,last_paid:row.paid_at});
 }
 return {horses:[...horses.values()],recent:rows.slice(-20).reverse()};
}
let stageRequest;
const stagePath='/gift-stage'+new URL(import.meta.url).search;
function stageSource(){
 // Only the static, versioned application document is loaded into srcdoc.
 return stageRequest??=fetch(stagePath,{mode:'same-origin',redirect:'error',priority:'low'}).then(async r=>{
  if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw Error('stage');
  const html=await r.text();
  if(!html.includes('window.mountGifts='))throw Error('stage');
  return html;
 }).catch(e=>{stageRequest=null;throw e});
}
const keyFor=a=>'umapi.gift.v5.'+a.user.id;
function preference(a,name,value){
 const key=keyFor(a)+'.'+name;
 try{
  if(value===undefined)return localStorage.getItem(key)||'';
  if(value)localStorage.setItem(key,value);else localStorage.removeItem(key);
  return true;
 }catch{return false}
}
export function giftDecorations(root,a,request){
 if(a?.state!=='member')return;
 const me=root.querySelector('.me'),avatar=me?.querySelector('.av');
 if(!avatar||me.dataset.decorated){
  if(root.querySelector('.hero [data-act="gift"],.cta [data-act="gift"]'))void stageSource().catch(()=>{});
  return;
 }
 void stageSource().catch(()=>{});
 void giftRows(a,request).catch(()=>{});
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
 modal.style.cssText='position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(460px,100vw);max-width:100vw;height:min(920px,100dvh);max-height:100dvh;padding:0;border:0;border-radius:0;overflow:hidden;background:#fcfcfa;color:#1b3a2d';
 // Keep the current profile visible across a fast transition. Only show a
 // loading state when opening takes longer than a tap.
 const screen=document.querySelector('.screen');
 if(screen&&matchMedia('(min-width:601px)').matches){
  const bounds=screen.getBoundingClientRect();
  if(bounds.width>=320&&bounds.height>=550){
   modal.style.width=bounds.width+'px';modal.style.height=bounds.height+'px';modal.style.borderRadius='38px';
  }
 }
 modal.dataset.pending='';
 iframe.title='にんじんギフトと思い出アルバム';
 iframe.style.cssText='width:100%;height:100%;display:block;border:0';
 modal.innerHTML='<style>#umapi-gift-window::backdrop{background:#102d27bb}#umapi-gift-window[data-pending],#umapi-gift-window[data-pending]::backdrop{opacity:0}</style><div style="position:absolute;inset:0;display:grid;align-content:center;justify-items:center;gap:18px;padding:22px;text-align:center;background:#fcfcfa"><p role="status"></p><button class="btn soft" type="button">閉じる</button></div>';
 const overlay=modal.querySelector('div');
 const reveal=()=>{delete modal.dataset.pending};
 const wait=setTimeout(reveal,210);
 overlay.querySelector('p').textContent=options.album?'思い出アルバムを開いています…':'ギフトを開いています…';
 let busy=false,changed=false;
 const live=()=>modal.open&&modal.isConnected&&a===window.umapiAccount;
 function close(){
  if(busy)return;
  clearTimeout(wait);modal.close();modal.remove();
  if(changed&&window.umapiAccount===a&&typeof render==='function')render();
 }
 modal.oncancel=e=>{e.preventDefault();close()};
 overlay.querySelector('button').onclick=close;
 const ready=new Promise((resolve,reject)=>{
  stageSource().then(html=>{
   if(!live())return resolve();
   iframe.onload=()=>typeof iframe.contentWindow.mountGifts==='function'?resolve():reject(Error('stage'));
   iframe.onerror=reject;
   iframe.srcdoc=html;
   modal.prepend(iframe);
  }).catch(reject);
 });
 document.body.append(modal);modal.showModal();
 const album=async()=>{
  const rows=await giftRows(a,request);
  if(!live())throw Error('closed');
  return rows;
 };
 const connection={
  key:keyFor(a),close,estimate,usage,album,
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
    delete a.dmOrders;forgetGiftRows(a);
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
  // The chooser can be used without waiting for previous orders.
  if(!options.album)void giftRows(a,request).catch(()=>{});
  const [rows]=await Promise.all([options.album?album():null,ready]);
  if(!live())return;
  if(options.album&&!options.horse)options.horse=rows.filter(r=>r.gift_version===5).at(-1)?.horse||'solaris';
  iframe.contentWindow.mountGifts(connection,rows,options);
  overlay.remove();iframe.focus();
 }catch{
  if(live())overlay.querySelector('p').textContent='ギフトを読み込めませんでした。閉じてからもう一度お試しください。';
 }finally{clearTimeout(wait);reveal()}
}
