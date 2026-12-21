// Private conversation UI. Keep message bodies and drafts out of persistent browser storage.
export function createMemberDM({request,escape,day,time,validMemberId}){
 const account=()=>window.umapiAccount;
 const api=(a,action,args={})=>request('/api/posts',{action,viewer:a.user.id,...args});
 let list=null,chat=null;
 function badge(){
  const count=account()?.dmUnread||0;
  for(const el of document.querySelectorAll('#tabbar [data-arg="dm"],[data-dm-section="friends"]')){
   let dot=el.querySelector('[data-dm-unread]');
   if(!count){dot?.remove();continue;}
   if(!dot){
    el.style.position='relative';dot=document.createElement('span');dot.dataset.dmUnread='';
    dot.style.cssText='position:absolute;top:1px;right:3px;min-width:17px;padding:1px 4px;line-height:15px;font-size:10px;border-radius:12px;color:white;background:#cc3556;pointer-events:none';
    el.append(dot);
   }
   dot.textContent=count>99?'99+':String(count);
   dot.setAttribute('aria-label','未読DM '+count+'件');
  }
 }
 function clearList(){list?.abort();list=null;}
 function mount(a,root){
  clearList();
  const session=list=new AbortController(),signal=session.signal;
  const live=()=>root.isConnected&&!signal.aborted&&account()===a;
  let peers=[],loading=false;
  root.innerHTML='<div style="padding:0 20px 10px"><p class="mute" style="font-size:12px">お互いにフォローしている人と話せます。</p><input type="search" aria-label="友だちを検索" placeholder="友だちの名前で検索" style="margin-top:12px;background:#f2f5f2;font:inherit;font-size:16px;border:0;border-radius:12px;width:100%;box-sizing:border-box;padding:12px"></div><div role="status" style="text-align:center;font-size:13px;color:var(--mute);padding:8px">読み込み中…</div><div data-friends></div>';
  const box=root.querySelector('input'),rows=root.querySelector('[data-friends]'),status=root.querySelector('[role=status]');
  function draw(){
   const term=box.value.trim().toLowerCase();
   const items=peers.filter(p=>p.name.toLowerCase().includes(term));
   status.textContent=items.length?'':term?'一致する友だちがいません。':'投稿の名前をタップして、気になる人をフォローしてみよう。';
   status.style.display=items.length?'none':'block';
   rows.innerHTML=items.map(p=>{
    const date=p.created_at?(day(p.created_at)===day(Date.now())?time(p.created_at):day(p.created_at).split('年').pop()):'';
    return '<button type="button" data-dm-peer="'+p.id+'" style="display:flex;align-items:center;text-align:left;width:100%;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line)">'+
     '<span style="background:#e6f1e9;color:#246348;display:grid;place-items:center;border-radius:50%;width:46px;height:46px;font-size:19px;font-weight:700;flex:none">'+escape(Array.from(p.name)[0]||'馬')+'</span>'+
     '<span style="min-width:0;flex:1"><span style="display:flex;align-items:center;gap:6px"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-size:15px">'+escape(p.name)+'</b><small style="color:var(--mute)">'+escape(date)+'</small></span>'+
     '<span style="display:flex;align-items:center;gap:5px;margin-top:4px"><span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:13px;color:'+(p.unread?'#193c30':'var(--mute)')+'">'+escape(p.preview?(p.mine?'あなた: ':'')+p.preview:'メッセージを送る')+'</span>'+
     (p.unread?'<b style="border-radius:14px;padding:3px 7px;color:white;background:#246348;font-size:11px">'+p.unread+'</b>':'')+'</span></span></button>';
   }).join('');
  }
  async function refresh(){
   if(!live()||loading||document.hidden||chat)return;
   loading=true;
   try{
    const data=await api(a,'dmList');
    if(!live()||chat)return;
    peers=data.peers.filter(p=>validMemberId(p.id)&&typeof p.name==='string'&&Number.isSafeInteger(p.unread));
    a.dmUnread=peers.reduce((n,p)=>n+p.unread,0);badge();draw();
   }catch{
    if(live()){peers=[];rows.replaceChildren();status.style.display='block';status.textContent='読み込めませんでした。更新を押してください。';}
   }finally{loading=false;}
  }
  box.oninput=draw;
  rows.onclick=e=>{
   const target=e.target.closest('[data-dm-peer]')?.dataset.dmPeer;
   if(live()&&peers.some(p=>p.id===target))open(a,target);
  };
  const timer=setInterval(refresh,30000);
  signal.addEventListener('abort',()=>clearInterval(timer));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();},{signal});
  session.refresh=refresh;
  void refresh();
 }
 function open(a,peer){
  if(chat||a!==account()||a.state!=='member'||!validMemberId(peer)||peer===a.user.id)return;
  const d=document.createElement('dialog');
  d.id='umapi-member-chat';d.setAttribute('aria-labelledby','chat-person');
  d.style.cssText='position:fixed;inset:0;margin:auto;border:0;padding:0;border-radius:20px;width:min(460px,calc(100% - 16px));max-width:none;max-height:none;height:min(760px,94dvh);background:#f5f8f5;color:#193c30;font:inherit';
  d.innerHTML=`<style>#umapi-member-chat::backdrop{background:#10281f66}#umapi-member-chat [hidden]{display:none!important}#umapi-member-chat button:disabled{opacity:.5}</style>
   <div style="height:100%;display:flex;flex-direction:column">
    <header style="background:white;padding:10px 14px;border-bottom:1px solid #dee9df;display:flex;gap:10px;align-items:center">
     <button type="button" data-close aria-label="会話を閉じる" class="btn soft sm" style="min-height:40px">‹ 戻る</button>
     <div style="min-width:0;flex:1"><b id="chat-person" style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">メッセージ</b><small style="color:#587463">相互フォロー</small></div>
     <button type="button" data-reload class="btn soft sm">更新</button>
    </header>
    <div data-log style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:12px;overflow-anchor:none">
     <button class="btn soft sm" type="button" data-older hidden style="display:block;margin:4px auto 12px">以前のメッセージ</button>
     <div data-lines role="log" aria-label="会話"></div>
    </div>
    <div role="status" style="font-size:12px;padding:6px 14px;color:#7c4e18">読み込み中…</div>
    <form style="background:white;padding:10px 12px;border-top:1px solid #dee9df">
     <div style="display:flex;align-items:center;gap:9px"><textarea rows="2" aria-label="メッセージ" placeholder="メッセージを入力" style="flex:1;min-width:0;resize:none;border-radius:16px;background:#f2f5f2;font:inherit;font-size:16px;padding:10px;border:1px solid #dee9df"></textarea>
      <button type="submit" class="btn primary" disabled style="min-height:44px">送信</button></div>
     <div style="display:flex;gap:6px;justify-content:space-between;margin-top:7px;font-size:11px;color:#5c7166"><span>DMは保存されます。個人情報は送らないでください。</span><span data-length>0/500</span></div>
     <button type="button" data-stop style="font-size:12px;color:#7d5037;padding:8px 0">フォローを解除してDMを停止</button>
    </form>
   </div>`;
  const q=s=>d.querySelector(s),log=q('[data-log]'),lines=q('[data-lines]'),form=q('form'),input=q('textarea'),send=q('[type=submit]'),status=q('[role=status]'),older=q('[data-older]');
  const ctl=new AbortController(),signal=ctl.signal;
  let messages=[],ready=false,loading=false,sending=false,again=false,more=false,stopped=false,retry=null,ackBusy=false,sendError='';
  const live=()=>!signal.aborted&&a===account()&&d.open;
  function close(){
   if(signal.aborted)return;
   ctl.abort();clearInterval(timer);observer?.disconnect();d.close();d.remove();chat=null;void list?.refresh();
  }
  function disable(){
   stopped=true;ready=false;messages=[];lines.replaceChildren();input.value='';form.hidden=true;older.hidden=true;
   q('[data-reload]').hidden=true;status.textContent='相互フォローのときだけDMを利用できます。';
  }
  function failure(e){
   if(!live())return;
   if(/^F40[13]/.test(e.message)){disable();return;}
   status.textContent='更新できませんでした。通信を確認してもう一度お試しください。';
  }
  function controls(){
   const length=Array.from(input.value).length;
   q('[data-length]').textContent=length+'/500';
   send.disabled=!ready||sending||!input.value.trim()||length>500;
   q('[data-stop]').disabled=!ready||sending;
   older.disabled=loading;older.hidden=!more||stopped;
  }
  const seen=new Set();
  function scanVisible(){
   if(document.hidden||!live())return;
   const bounds=log.getBoundingClientRect();
   for(const el of lines.querySelectorAll('[data-unread-id]')){
    const r=el.getBoundingClientRect();
    if(r.top<bounds.bottom&&r.bottom>bounds.top)seen.add(el.dataset.unreadId);
   }
   void mark();
  }
  async function mark(){
   if(!live()||stopped||ackBusy||document.hidden||!seen.size)return;
   const ids=[...seen].slice(0,40);ackBusy=true;
   try{
    const r=await api(a,'dmRead',{peer,ids});
    if(!live()||stopped)return;
    ids.forEach(id=>seen.delete(id));
    for(const el of lines.querySelectorAll('[data-unread-id]'))if(ids.includes(el.dataset.unreadId))delete el.dataset.unreadId;
    for(const m of messages)if(ids.includes(m.id))m.unread=false;
    a.dmUnread=Math.max(0,(a.dmUnread||0)-r.marked);badge();
   }catch(e){failure(e);return;}finally{ackBusy=false;}
   if(seen.size)void mark();
  }
  const observer=window.IntersectionObserver?new IntersectionObserver(entries=>{
   for(const entry of entries)if(!document.hidden&&entry.isIntersecting&&entry.target.isConnected&&entry.target.dataset.unreadId){
    seen.add(entry.target.dataset.unreadId);observer.unobserve(entry.target);
   }
   void mark();
  },{root:log}):null;
  function draw(){
   observer?.disconnect();
   let date='';
   lines.innerHTML=messages.map(m=>{
    const label=day(m.created_at),divider=date===label?'':'<div style="text-align:center;font-size:11px;color:#66786c;margin:10px 0">'+escape(label)+'</div>';
    date=label;
    return divider+'<div style="display:flex;align-items:flex-end;gap:6px;margin-bottom:10px;flex-direction:'+(m.mine?'row-reverse':'row')+'">'+
     '<div '+(m.unread?'data-unread-id="'+m.id+'" ':'')+'style="max-width:78%;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.6;font-size:15px;box-sizing:border-box;padding:10px 13px;border-radius:'+
     (m.mine?'18px 18px 4px 18px;background:#216047;color:white':'18px 18px 18px 4px;background:white;border:1px solid #dee9df')+'">'+escape(m.body)+'</div>'+
     '<small style="color:#64786a;font-size:10px">'+escape(time(m.created_at))+'</small></div>';
   }).join('')||'<p style="margin:35px auto;color:#61766b;text-align:center;font-size:13px;line-height:1.8">推し馬の話から始めてみよう。<br>フォローを解除すると履歴は非表示になり、<br>再び相互フォローになると戻ります。</p>';
   for(const el of lines.querySelectorAll('[data-unread-id]')){
    observer?.observe(el);
   }
   void mark();
  }
  async function load(earlier=false){
   if(!live()||stopped||document.hidden)return;
   if(loading){again=true;return;}
   loading=true;controls();
   try{
    const r=await api(a,'dmThread',{peer,...(earlier?{before:messages[0].id}:{})});
    if(!live()||stopped)return;
    const oldHeight=log.scrollHeight,oldTop=log.scrollTop,atEnd=oldHeight-log.clientHeight-oldTop<75;
    const page=r.messages,prev=messages.at(-1)?.id;
    q('#chat-person').textContent=r.name;
    const overlap=page.findIndex(m=>m.id===prev);
    const changed=!ready||earlier||page.at(-1)?.id!==prev;
    if(earlier){messages=[...page,...messages];more=r.more;}
    else if(overlap>=0)messages.push(...page.slice(overlap+1));
    else{messages=page;more=r.more;}
    ready=true;controls();
    if(changed){
     draw();
     if(earlier)log.scrollTop=oldTop+log.scrollHeight-oldHeight;
     else if(atEnd||!prev||overlap<0)log.scrollTop=log.scrollHeight;
    }
    if(!sending)status.textContent=sendError;
    if(!observer&&!document.hidden)scanVisible();
   }catch(e){failure(e);}
   finally{loading=false;if(live()){controls();if(again){again=false;void load();}}}
  }
  form.onsubmit=async e=>{
   e.preventDefault();if(!live()||sending||send.disabled||stopped)return;
   const text=input.value.trim();
   if(retry?.text!==text)retry={text,nonce:crypto.randomUUID()};
   sending=true;controls();status.textContent='送信中…';
   try{
    const result=await api(a,'dmSend',{peer,...retry});
    if(!result.sent)throw Error('send');
    if(!live()||stopped)return;
    if(input.value.trim()===text)input.value='';
    retry=null;sendError='';log.scrollTop=log.scrollHeight;
    status.textContent='送信しました';void load();
   }catch(err){
    if(live()&&!stopped){
     sendError=err.apiCode==='dm_limit'?'送信が続いています。少し待って再送してください。':'送信を確認できませんでした。もう一度送信できます。';
     if(/^F40[13]/.test(err.message))disable();else status.textContent=sendError;
    }
   }finally{sending=false;if(live())controls();}
  };
  input.oninput=()=>{sendError='';status.textContent='';controls();};
  q('[data-stop]').onclick=async()=>{
   if(sending||!live()||!confirm('フォローを解除しますか？ お互いのDM一覧から会話が消え、再び相互フォローになると履歴が戻ります。'))return;
   sending=true;controls();
   try{
    const r=await request('/api/posts',{action:'followUser',target:peer,active:false,viewer:a.user.id});
    if(!live())return;
    if(r.member?.following!==false)throw Error('unfollow');
    close();
   }catch(e){failure(e);}finally{sending=false;if(live())controls();}
  };
  q('[data-close]').onclick=close;d.addEventListener('close',close);
  q('[data-reload]').onclick=()=>load();older.onclick=()=>load(true);
  // Mobile keyboards can shrink the visual viewport without resizing the layout viewport.
  const viewport=window.visualViewport;
  function fit(){
   if(!viewport||!live()||viewport.scale!==1)return;
   const height=Math.min(760,Math.floor(viewport.height*.94));
   d.style.inset=(viewport.offsetTop+(viewport.height-height)/2)+'px 0 auto';
   d.style.height=height+'px';
  }
  viewport?.addEventListener('resize',fit,{signal});
  viewport?.addEventListener('scroll',fit,{signal});
  const timer=setInterval(()=>{if(!document.hidden&&live()&&!sending){void load();void mark();}},10000);
  if(!observer)log.addEventListener('scroll',scanVisible,{passive:true,signal});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){void load();scanVisible();}},{signal});
  window.addEventListener('pagehide',close,{signal});
  chat={close,account:a};document.body.append(d);d.showModal();fit();void load();
 }
 function sync(){
  if(chat&&chat.account!==account())chat.close();
  queueMicrotask(badge);
 }
 return {open,mount,clearList,sync,badge,refresh:()=>list?.refresh()};
}
