import {horses,questions,recommend,matchingMedia} from './horse-match.mjs';

const css=`
#horse-guide{position:fixed;inset:0;margin:auto;width:min(448px,calc(100vw - 20px));max-width:none;border:0;border-radius:26px;padding:0;font:inherit;background:#fdfcf7;color:#173c30;box-shadow:0 20px 60px #112b2540;max-height:94dvh;overflow:hidden}
#horse-guide::backdrop{background:#142f2ac2}
#horse-guide *{box-sizing:border-box}
#horse-guide .hg-shell{display:flex;flex-direction:column;max-height:94dvh;padding:0 20px}
#horse-guide header,#horse-guide .hg-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
#horse-guide header{min-height:58px;flex:none}
#horse-guide button{cursor:pointer;color:inherit;font:inherit;font-size:14px;font-weight:650;border:0;background:none;line-height:1.5;padding:10px 4px}
#horse-guide button:focus-visible{outline:3px solid #ba873d;outline-offset:-3px}
#horse-guide button:disabled{cursor:wait;opacity:.6}
#horse-guide button:active{opacity:.77}
#horse-guide header button,#horse-guide .hg-skip{font-size:13px;color:#526d60}
#horse-guide .hg-mark{font-size:12px;font-weight:750;letter-spacing:.08em}
#horse-guide .hg-page{overflow:auto;overscroll-behavior:contain;min-height:0;padding:4px 1px 16px;scrollbar-width:thin}
#horse-guide h2{font-size:clamp(19px,5.6vw,24px);line-height:1.4;margin:8px 0;letter-spacing:-.025em;outline:none}
#horse-guide p{font-size:14px;line-height:1.7;margin:6px 0;overflow-wrap:anywhere}
#horse-guide small{display:block;color:#596e62;font-size:12px;line-height:1.65}
#horse-guide .hg-progress{display:flex;gap:5px;margin-bottom:22px}
#horse-guide .hg-progress i{height:4px;flex:1;background:#dfe8df;border-radius:8px}
#horse-guide .hg-progress .hg-done{background:#347152}
#horse-guide .hg-kicker{color:#8d5c21;font-size:12px;font-weight:750;letter-spacing:.06em}
#horse-guide .hg-answers{display:grid;gap:10px;margin:22px 0 8px}
#horse-guide .hg-choice{display:flex;gap:13px;align-items:center;border-radius:17px;border:1px solid #dae3d9;background:white;text-align:left;font-size:15px;min-height:70px;padding:12px}
#horse-guide .hg-choice:after{content:'›';color:#56806d;margin-left:auto;font-size:22px}
#horse-guide button[aria-pressed=true]{background:#e8f1e8;border-color:#397355}
#horse-guide .hg-index{display:grid;place-items:center;flex:none;width:40px;height:40px;border-radius:50%;background:#eef3e9;font:italic 21px Georgia;color:#386449}
#horse-guide img{display:block;max-width:100%;object-fit:cover}
#horse-guide .hg-portrait{height:clamp(72px,13dvh,112px);width:34%;border-radius:12px;flex:none}
#horse-guide .hg-skip{width:100%;min-height:43px;text-decoration:underline;text-underline-offset:4px}
#horse-guide .hg-tabs{display:flex;gap:6px;margin:12px 0}
#horse-guide .hg-tabs button{flex:1;min-width:0;border:1px solid #d9e3db;border-radius:14px;background:#fff;padding:7px 1px;font-size:13px}
#horse-guide .hg-tabs button[aria-pressed=true]{border-color:#295d44;background:#e6f0e6}
#horse-guide .hg-tabs img{width:40px;height:40px;border-radius:50%;margin:0 auto 3px}
#horse-guide .hg-player{display:flex;align-items:center;justify-content:center;background:#142921;border-radius:15px;overflow:hidden}
#horse-guide .hg-player :is(video,img){display:block;width:100%;height:clamp(178px,33dvh,310px);object-fit:contain}
#horse-guide .hg-player .hg-extra{object-fit:cover;object-position:center 38%}
#horse-guide .hg-caption{white-space:pre-wrap;font-size:13px}
#horse-guide .hg-sub{padding:7px 12px;background:#e9efe6;border-radius:20px;font-size:13px;min-height:38px}
#horse-guide .hg-sub[aria-pressed=true]{background:#255e46;color:white}
#horse-guide .hg-actions{padding:12px 0 14px;border-top:1px solid #dce5db;flex:none}
#horse-guide .hg-main{background:#215c43;color:#fff;border-radius:15px;min-height:48px;font-size:15px;width:100%;padding:12px}
#horse-guide .hg-feature{margin:8px auto 20px;border-radius:50%;width:126px;height:126px}
#horse-guide .hg-note{background:#eef3e9;padding:13px 14px;border-radius:15px;margin-top:15px}
#horse-guide .hg-note p{font-size:13px}
#horse-guide .hg-status{font-size:13px;color:#924416;margin:6px 0}
#horse-guide .hg-status:empty{display:none}
#horse-guide .hg-nav{display:flex;align-items:center;gap:4px}
#horse-guide .hg-nav button{font-size:20px;width:34px;height:40px;padding:0}
@media(max-width:365px){#horse-guide .hg-shell{padding:0 12px}#horse-guide .hg-choice{padding:8px;gap:8px;font-size:14px}#horse-guide .hg-sub{padding:6px 9px}}
`;
const portrait=(h,cls='')=>`<img class="${cls}" src="/media/${h.id}_${h.photo}.jpg" alt="${h.name}" style="object-position:${h.position}">`;

export function openHorseGuide({account,request,play,reels,save,finish,home,gift,escape,photo,accountCurrent}) {
  if(document.getElementById('horse-guide') || !accountCurrent())return;
  const dialog=document.createElement('dialog');
  dialog.id='horse-guide';
  dialog.setAttribute('aria-labelledby','hg-title');
  dialog.innerHTML=`<style>${css}</style><div class="hg-shell">
    <header><button data-go="back">‹ 戻る</button><span class="hg-mark">推し馬さがし</span><button data-go="exit">あとで探す</button></header>
    <div class="hg-page"></div><div class="hg-actions" hidden></div></div>`;
  document.body.append(dialog);
  const find=s=>dialog.querySelector(s);
  const page=find('.hg-page'),footer=find('.hg-actions'),back=find('[data-go=back]'),exit=find('[data-go=exit]');
  const answers={},cache=new Map();
  let step=0,ranked=[],selected,media,mode,index=0,busy=false,revision=0,controller,finished=false;
  const live=()=>dialog.open && dialog.isConnected && accountCurrent();
  const complete=()=>{if(!finished && accountCurrent()){finished=true;finish();}};
  function stop(){revision++;controller?.abort();controller=null;}
  function close(){stop();dialog.close();dialog.remove();}
  dialog.oncancel=e=>{e.preventDefault();if(!busy){complete();close();}};
  dialog.onclose=()=>{stop();dialog.remove();};
  function paint(html,actions=''){
    stop();
    back.style.visibility=step?'visible':'hidden';
    exit.textContent=step>3?'閉じる':'あとで探す';
    page.innerHTML=html;
    footer.hidden=!actions;
    footer.innerHTML=actions?'<div class="hg-status" role="status"></div>'+actions:'';
    page.scrollTop=0;
    find('h2')?.focus({preventScroll:true});
  }
  function ask(){
    const q=questions[step];
    const options=horses.map((h,i)=>{
      const icon=q.key==='face'?portrait(h,'hg-portrait'):q.key==='coat'?
        `<span class="hg-index" style="background:${h.color}"></span>`:`<span class="hg-index">${'ABC'[i]}</span>`;
      return `<button class="hg-choice" data-answer="${h.id}" aria-pressed="${answers[q.key]===h.id}">${icon}<span>${h[q.key]}${q.key==='coat'?' <small>'+h.hint+'</small>':''}</span></button>`;
    }).join('');
    paint(`<div class="hg-progress">${questions.map((_,i)=>'<i class="'+(i<=step?'hg-done':'')+'"></i>').join('')}</div>
      <div class="hg-kicker">質問 ${step+1} / 3</div><h2 id="hg-title" tabindex="-1">${q.title}</h2>
      <p>${['3つの質問で、あなたに合いそうな馬を紹介します。','気になる子の写真をタップしてね。','直感で選んでみてね。'][step]}</p>
      <div class="hg-answers">${options}</div><button class="hg-skip" data-answer="">こだわらない</button>
      <small style="text-align:center">回答は保存されません。マイページから何度でも試せます。</small>`);
  }
  async function candidates(h){
    selected=h;
    const saved=account.favorites?.includes(h.id);
    const tabs=ranked.map(x=>`<button data-horse-choice="${x.id}" aria-pressed="${h.id===x.id}">${portrait(x)}${x.name}</button>`).join('');
    const reason=h.matches.length?h.matches.join('・')+'が好みにぴったり':'この子のことも知ってみよう';
    paint(`<div class="hg-kicker">${ranked[0].score?'あなたへのおすすめ順':'気になる子を選んでね'}</div>
      <div class="hg-tabs" role="group" aria-label="おすすめの馬を切り替える">${tabs}</div><h2 id="hg-title" tabindex="-1">${h.name} <span class="hg-kicker">${reason}</span></h2>
      <p>${h.coat}・${h.nature}。${h.story}</p>
      <div id="hg-media"><small role="status">リールと投稿を読み込み中…</small></div>`,
      `<button class="hg-main" data-go="save">${saved?'登録済みの'+h.name+'で進む':'♡ '+h.name+'を推し馬に登録'}</button>`);
    const token=revision;
    if(!cache.has(h.id)){
      cache.set(h.id,Promise.allSettled([reels(),request('/api/posts?compact=1&horse='+h.id)]));
    }
    const [clips,feed]=await cache.get(h.id);
    if(!live()||token!==revision)return;
    const rows=feed.value?.posts;
    media=matchingMedia(h.id,clips.value||[],Array.isArray(rows)?rows:[]);
    media.failed=clips.status==='rejected'||!Array.isArray(rows);
    mode=media.reels.length?'reels':'posts';
    index=0;
    showMedia();
  }
  async function showMedia(){
    stop();
    const token=revision;
    const active=()=>live() && token===revision;
    const root=find('#hg-media'),list=media[mode],row=list[index];
    const tabs=[['reels','リール'],['posts','投稿']].map(([key,label])=>
      `<button class="hg-sub" data-kind="${key}" aria-pressed="${key===mode}">${label}</button>`).join('');
    const nav=list.length>1?`<div class="hg-nav"><button data-go="prev" aria-label="前を見る">‹</button><small>${index+1} / ${list.length}</small><button data-go="next" aria-label="次を見る">›</button></div>`:'';
    root.innerHTML=`<div class="hg-row" style="margin:10px 0"><div style="display:flex;gap:5px">${tabs}</div>${nav}</div>
      <div class="hg-player"></div><small class="hg-message" role="status"></small>
      ${row?`<p class="hg-caption">${escape(row.body)}</p><small>${escape(row.author||selected.name)} ・ ${new Date(row.reel_at||row.created_at).toLocaleDateString('ja-JP')}</small>`:''}
      ${media.failed?'<small>一部のデータを取得できませんでした。</small><button class="hg-sub" data-go="retry">再読み込み</button>':''}`;
    const player=find('.hg-player'),message=find('.hg-message');
    if(!row){
      player.innerHTML=`<img class="hg-extra" alt="${selected.name}の紹介写真" src="/media/${selected.id}_${selected.extra}.jpg">`;
      message.textContent=media.failed?'紹介写真':(mode==='posts'?'投稿':'リール')+'はまだありません。紹介写真を表示しています。';
    }else if(row.has_video){
      const video=document.createElement('video');
      video.playsInline=true;video.controls=true;video.loop=true;video.muted=true;video.setAttribute('controlslist','nodownload');
      video.setAttribute('aria-label',selected.name+'の動画');
      player.append(video);
      controller=new AbortController();
      message.textContent='動画を読み込み中…';
      await play(video,row,mode,controller.signal,active,text=>{if(active())message.textContent=text;});
    }else if(row.has_photo){
      message.textContent='写真を読み込み中…';
      try{
        const {photos}=await request('/api/posts',{action:'photos',ids:[row.id]});
        if(!active())return;
        const data=photos.find(x=>x.id===row.id);
        const images=[data?.photo,...(data?.extra_photos||[])].map(photo).filter(Boolean);
        if(!images.length)throw Error('photo');
        player.style.overflowX='auto';player.style.justifyContent='flex-start';player.style.scrollSnapType='x mandatory';
        for(const [i,src] of images.entries()){
          const img=new Image();img.alt=selected.name+'の投稿写真 '+(i+1);img.src=src;
          img.style.cssText='flex:0 0 100%;scroll-snap-align:start';player.append(img);
        }
        message.textContent=images.length>1?'横にスワイプして全'+images.length+'枚を見る':'';
      }catch{if(active())message.innerHTML='写真を取得できませんでした。<button data-go="retry">再試行</button>';}
    }
  }
  function registered(){
    step=4;
    paint(`<div style="text-align:center">${portrait(selected,'hg-feature')}
      <div class="hg-kicker">♡ 推し馬に登録済み</div>
      <h2 id="hg-title" tabindex="-1">${selected.name}の毎日を見よう</h2>
      <p>ホームで近況をチェックしたり、投稿にいいねやコメントをしたりしてみよう。</p></div>
      <div class="hg-note"><b>ギフトでの応援は自由です</b>
      <p>見守るだけでも大歓迎。興味があれば、贈り方だけ見てみよう。</p>
      <button data-go="how">ギフトの贈り方を見る ›</button></div>`,
      '<button class="hg-main" data-go="home">ホームへ</button>');
  }
  function instructions(){
    step=5;
    paint(`<div class="hg-kicker">応援ギフト ・ 任意</div>
      <h2 id="hg-title" tabindex="-1">ギフトの贈り方</h2>
      <div class="hg-note"><b>1　馬のプロフィールを開く</b><p>「支援金の使い道を見る」で牧場の活用予定を確認できます。</p></div>
      <div class="hg-note"><b>2　「ギフトを贈る」をタップ</b><p>好きなギフトを選び、金額と牧場への還元予定額を確認します。</p></div>
      <div class="hg-note"><b>3　贈りたいときだけ確定する</b><p>画面を開くだけでは確定しません。今はテスト版で、実際の請求や送金はありません。</p></div>
      <button class="hg-skip" data-go="gift">${selected.name}のギフト画面を見てみる ›</button>`,
      '<button class="hg-main" data-go="home">ホームへ</button>');
  }
  async function register(){
    const target=selected;
    if(!account.favorites?.includes(target.id)){
      busy=true;
      const buttons=[...dialog.querySelectorAll('button')];
      buttons.forEach(b=>b.disabled=true);
      const status=find('.hg-status');
      status.textContent='登録しています…';
      try{
        await save(target.id);
        if(!live())return;
        if(!account.favorites?.includes(target.id))throw Error('not saved');
      }catch{
        if(live())status.textContent='登録を確認できませんでした。もう一度お試しください。';
        return;
      }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
    }
    complete();registered();
  }
  dialog.onclick=e=>{
    const button=e.target.closest('button');
    if(!button||!live()||busy)return;
    const {go,answer,horseChoice,kind}=button.dataset;
    if(go==='exit'){complete();close();return;}
    if(go==='back'){
      if(step===5)registered();
      else if(step===4){step=3;void candidates(selected);}
      else if(step){step--;ask();}
    }else if(answer!==undefined && step<3){
      answers[questions[step].key]=answer;
      if(++step===3){ranked=recommend(answers);void candidates(ranked[0]);}
      else ask();
    }else if(horseChoice){
      void candidates(ranked.find(x=>x.id===horseChoice));
    }else if(kind){
      mode=kind;index=0;void showMedia();
    }else if(go==='retry'){
      cache.delete(selected.id);void candidates(selected);
    }else if(go==='next'||go==='prev'){
      const n=media[mode].length;
      index=(index+(go==='next'?1:-1)+n)%n;
      void showMedia();
    }else if(go==='save')void register();
    else if(go==='how')instructions();
    else if(go==='home'){close();home();}
    else if(go==='gift'){close();gift(selected.id);}
  };
  dialog.showModal();
  ask();
  // Warm only the three portraits, and only when someone opens the guide.
  for(const h of horses){
    const image=new Image();
    image.fetchPriority='low';
    image.src='/media/'+h.id+'_'+h.photo+'.jpg';
  }
}
