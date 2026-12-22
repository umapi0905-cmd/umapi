const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname,'public');
fs.mkdirSync(out,{recursive:true});
let original = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');

function replaceOnce(from,to){
 if(original.split(from).length!==2)throw new Error('Favorites anchor not unique: '+from.slice(0,70));
 original=original.replace(from,()=>to);
}
replaceOnce("oshi:['solaris','dorado','meisa']", "oshi:[]");
replaceOnce("function isOshi(hid){ return S.user.oshi.includes(hid); }", "function isOshi(hid){ const a=window.umapiAccount; return a?.state==='member' && Array.isArray(a.favorites) && a.favorites.includes(hid); }");
const legacyStart=original.indexOf("    case 'oshi': {");
const legacyEnd=original.indexOf("    case 'gift':",legacyStart);
if(legacyStart<0||legacyEnd<0||!original.slice(legacyStart,legacyEnd).includes('S.user.oshi.splice'))throw Error('Favorites action anchor missing');
original=original.slice(0,legacyStart)+"    case 'oshi': { if(window.umapiToggleFavorite) window.umapiToggleFavorite(arg); else toast('アカウントを確認しています…'); return; }\n"+original.slice(legacyEnd);
const auto="if (!isOshi(h.id)) S.user.oshi.push(h.id);";
if(original.split(auto).length!==3)throw Error('Unexpected automatic favorite actions');
original=original.split(auto).join('/* demo support does not change saved favorites */');

replaceOnce("${S.posts.slice(0,2).map(post).join('')}", "${window.umapiFanFeed?.() || ''}<div class=\"sec\"><h3>馬の日常（サンプル）</h3></div>${S.posts.slice(0,2).map(post).join('')}");
// Reuse real fan posts in the horse profile and community. Do not show fake community counts or joins.
replaceOnce('  <div class="sec" style="padding-bottom:24px"><h3>最近の投稿</h3></div>', '  <div class="sec" style="padding-bottom:0"><button type="button" class="btn soft block" data-act="communityForHorse" data-arg="\${h.id}">\${esc(h.name)}のファンコミュニティを見る</button></div>\n  \${window.umapiFanFeed?.(h.id) || \'<p class="mute">読み込み中…</p>\'}\n  <div class="sec" style="padding-bottom:24px"><h3>馬の日常（サンプル）</h3></div>'.replaceAll('\\$','$'));
const communityStart=original.indexOf('function viewCommunity(){');
const communityEnd=original.indexOf('function viewDM(){',communityStart);
if(communityStart<0||communityEnd<0||!original.slice(communityStart,communityEnd).includes('communityCompose'))throw Error('Community anchor missing');
original=original.slice(0,communityStart)+[
 'function viewCommunity(){',
 ' const hid=S.communityHorse||window.umapiAccount?.favorites?.[0]||"solaris", h=H(hid);',
 ' return \x60<div class="community-top"><div><span class="eyebrow">UMAPI COMMUNITY</span><h1 class="page">ファンコミュニティ</h1></div></div>',
 ' <p class="lead">同じ馬を推している仲間と、好きなところを語り合おう。</p>',
 ' <div class="community-horse-strip">\${S.horses.map(x=>\x60<button class="community-horse \${x.id===hid?"active":""}" data-act="communityHorse" data-arg="\${x.id}">\${avatar(x,"",34)}<span>\${esc(x.name)}</span></button>\x60).join("")}</div>',
 ' <section class="community-cover"><div class="community-cover-head">\${avatar(h,"",48)}<div class="grow"><b>\${esc(h.name)} ファンコミュニティ</b><small>ログイン済み会員向け</small></div><button class="btn soft sm" data-act="horse" data-arg="\${hid}">プロフィール</button></div><p>大好きな\${esc(h.name)}について、みんなで話そう。</p></section>',
 ' \${window.umapiFanFeed?.(hid)||"<p class=\\"mute\\">読み込み中…</p>"}\x60;',
 '}',
 ''
].join('\n').replaceAll('\\$','$')+original.slice(communityEnd);
replaceOnce("    case 'horse': S.horseId = arg;", "    case 'communityForHorse': S.communityHorse=arg; S.tab='community'; S.horseId=null; S.founderId=null; S.mode='fan'; S.modal=null; S.scroll['fan:community']=0; break;\n    case 'horse': S.horseId = arg;");
const marker = 'function viewMe(){';
if(original.split(marker).length !== 2) throw new Error('My page anchor not unique');
const replacement = `function viewMe(){
  const a=window.umapiAccount;
  if(!a || a.state==='loading') return '<h1 class="page">マイページ</h1><div class="sec"><p role="status">アカウントを確認しています…</p></div>';
  if(a.state==='error') return '<h1 class="page">マイページ</h1><div class="sec"><p>アカウント情報を取得できませんでした。</p><a class="btn primary" href="/account">アカウントを確認</a></div>';
  if(a.state!=='member') return '<h1 class="page">マイページ</h1><div class="sec"><h3>推し馬との毎日を、もっと楽しく。</h3><p class="mute" style="margin:12px 0">アカウントを作成して、推し馬を見つけよう。</p><a class="btn primary" style="display:block;text-align:center;text-decoration:none" href="/account">ログイン・新規登録</a><a class="btn soft block" style="display:block;text-align:center;margin-top:10px;text-decoration:none" href="/guide">使い方ガイド</a></div>';
  const u=a.user;
  return '<h1 class="page">マイページ</h1><div class="me"><div class="av" style="overflow:hidden">'+(window.umapiProfilePhoto?.()?'<img alt="プロフィール写真" src="'+window.umapiProfilePhoto()+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%">':esc(Array.from(u.name||"馬")[0]))+'</div><div style="min-width:0;overflow-wrap:anywhere"><b>'+esc(u.name||"うまぴユーザー")+'</b><small>メール認証済み</small></div></div><div class="sec" style="padding-top:0"><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(a.profile?.bio||"")+'</p><button type="button" id="umapi-edit-profile" class="btn soft" style="width:100%">プロフィールを編集</button><button type="button" data-member-profile="me" class="btn soft" style="width:100%;margin-top:8px">フォロー・フォロワーを見る</button></div>'+(window.umapiManagerEntry?.()||'')+'<div class="sec"><h3>推し馬</h3>'+(Array.isArray(a.favorites)?'<p class="mute">あなたの推し馬 '+a.favorites.length+'頭</p>'+(a.favorites.length?'':'<p class="mute">まだ推し馬がいません。</p>')+a.favorites.map(id=>{const h=H(id);return h?'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0"><button class="row grow" data-act="horse" data-arg="'+id+'">'+avatar(h,'',40)+'<b>'+esc(h.name)+'</b></button><button type="button" class="btn soft" data-act="oshi" data-arg="'+id+'" aria-pressed="true" aria-label="推し馬の登録を解除">♥ '+(window.umapiFollowDays?.(id)==null?'応援中':'推して'+window.umapiFollowDays(id)+'日目')+'</button></div>':'';}).join(''):'<p class="mute">推し馬の保存情報を取得できませんでした。</p>')+'<p class="mute" role="status">'+esc(a.favoriteMessage||'')+'</p><button class="btn soft" data-act="tab" data-arg="discover">推し馬をさがす</button></div><div class="sec"><h3>支援履歴</h3><p class="mute">実際の支援履歴は決済機能の導入後に表示されます。</p></div><div class="sec"><h3>アカウント設定</h3><a class="btn soft" style="display:block;text-align:center;text-decoration:none" href="/account">アカウント情報・ログアウト</a></div><div class="sec"><p class="mute" style="font-size:12px">デモ版：ホームのみんなの投稿は保存されます。馬の日常のいいね・コメントも保存されます。その他の支援・交流は試用データです。</p></div>';
}
function viewMeLegacy(){`;
original=original.replace(marker,replacement);

// Replace the old local-only gift mutation with the sandbox Checkout flow.
replaceOnce("case 'gift': S.modal = {t:'gift', h:arg, sel:'carrot'}; break;", "case 'gift': S.modal=null; render(); if(window.umapiOpenSupport)void window.umapiOpenSupport(arg); else toast('準備中です…'); return;");
const giftStart=original.indexOf("    case 'sendGift': {");
const giftEnd=original.indexOf("    case 'subscribe':",giftStart);
if(giftStart<0||giftEnd<0||!original.slice(giftStart,giftEnd).includes('S.user.total += g.price'))throw Error('Legacy gift anchor missing');
original=original.slice(0,giftStart)+"    case 'sendGift': S.modal=null; render(); if(window.umapiOpenSupport)void window.umapiOpenSupport(arg); return;\n"+original.slice(giftEnd);
replaceOnce('<p class="mute">実際の支援履歴は決済機能の導入後に表示されます。</p>', '<p class="mute">テスト決済のみ。実際の支援金は発生しません。</p><button type="button" class="btn soft block" id="umapi-support-history">テスト支援履歴を見る</button>');
replaceOnce("その他の支援・交流は試用データです。","にんじん支援はテスト決済のみ。その他の支援・交流は試用データです。");

// Real support inbox replaces the legacy sample DM view in demo.
replaceOnce("function viewDM(){", "function viewDM(){ return window.umapiSupportDMView?.() || '<p class=\"mute\">読み込み中…</p>'; }\nfunction viewDMLegacy(){");
// Route the existing story strip and Reels tab to authenticated manager media.
replaceOnce("const live = S.posts.some(p=>p.h===h.id && p.live);", "const live = !!window.umapiHasStory?.(h.id);");
replaceOnce("function viewReels(){", "function viewReels(){\n  if(window.umapiReelsView)return window.umapiReelsView();\n  return '<div class=\"sec\"><p>読み込み中…</p></div>';\n}\nfunction viewReelsLegacy(){");
replaceOnce("    case 'story': S.modal = {t:'story',h:arg,i:0}; break;", "    case 'story': if(window.umapiOpenStory)void window.umapiOpenStory(arg); return;");
// Externalize embedded media at build time; original source remains intact.
const crypto=require('node:crypto');
const generated=path.join(out,'embedded');
fs.mkdirSync(generated,{recursive:true});
original=original.replace(/data:(image|video)\/(jpeg|png|webp|mp4|webm);base64,([A-Za-z0-9+/=]+)/g,(_,kind,ext,b64)=>{
 const bytes=Buffer.from(b64,'base64');
 const name=crypto.createHash('sha256').update(bytes).digest('hex').slice(0,20)+'.'+(ext==='jpeg'?'jpg':ext);
 fs.writeFileSync(path.join(generated,name),bytes);
 return '/embedded/'+name;
});
replaceOnce("      <button class=\"act ${liked?'liked':''}\" data-act=\"like\" data-arg=\"${p.id}\">${liked?I.heartF:I.heart}<span class=\"num\">${(S.likeCounts[p.id]||0).toLocaleString()}</span></button>\n      <button class=\"act\">${I.comment}<span>${p.id==='p3'?'48':p.id==='p1'?'96':'12'}</span></button>\n","      ${window.umapiDailyActions?.(p.id) || '<span class=\"mute\">反応を読み込み中…</span>'}\n");
original=original.replaceAll('<img class="scene" src=','<img class="scene" loading="lazy" decoding="async" src=');
original=original.replace('<video class="scene" autoplay muted loop playsinline','<video class="scene" preload="none" muted loop playsinline');
replaceOnce("  app.scrollTop = S.scroll[key] || 0;", "  window.umapiObserveVideos?.(app);\n  window.umapiLoadVisibleHorseFeed?.(app);\n  app.scrollTop = S.scroll[key] || 0;");
replaceOnce("    root.innerHTML=body; return;", "    root.innerHTML=body; root.querySelectorAll('video.scene').forEach(v=>{v.play().catch(()=>{v.controls=true;});}); return;");

function monitorViews(original){
 function replaceOnce(from,to){if(original.split(from).length!==2)throw Error("monitor anchor "+from.slice(0,70));original=original.replace(from,()=>to);}
 function editView(name,next,edit){
  const start=original.indexOf('function '+name+'('),end=original.indexOf('function '+next+'(',start+1);if(start<0||end<=start)throw Error('Monitor view not found: '+name);let view=original.slice(start,end);
  const replace=(from,to)=>{if(view.split(from).length!==2)throw Error(name+' anchor '+from.slice(0,70));view=view.replace(from,()=>to);};
  const cut=(from,to,replacement='')=>{const i=view.indexOf(from),j=view.indexOf(to,i+from.length);if(i<0||j<=i)throw Error(name+' cut '+from.slice(0,70));view=view.slice(0,i)+replacement+view.slice(j);};
  edit(replace,cut);original=original.slice(0,start)+view+original.slice(end);
 }
 replaceOnce('</style>','\n/* Monitor: hide presentation controls and simulated status bar. */\n.panel,.statusbar{display:none!important}body{grid-template-columns:1fr!important}\n</style>');
 editView('viewHome','viewReels',(r,c)=>{
  r('data-act="story" data-arg="${h.id}"','data-act="${live?\'story\':\'horse\'}" data-arg="${h.id}"');
  c('  ${window.umapiFanFeed?.()','  <div class="empty">',`  \${window.umapiFanFeed?.() || window.umapiOpeningCover()}
  \${!window.umapiAccount || window.umapiAccount.state==='loading' ? '' :
   '<div class="sec"><h3>馬の紹介写真・動画</h3><p class="mute" style="font-size:12px">過去の写真や動画も楽しもう。</p></div>'+window.umapiHomeGallery()}
`);
  r('今日の投稿はここまで。<br>推し馬を増やすと、タイムラインが賑やかになります。','気になる馬を見つけたら、プロフィールを見てみよう。');
 });
 editView('viewDiscover','viewCommunity',(r,c)=>{
  r('名前・性格・毛色から、あなたの「好き」にぴったりの馬を発見。</p>', '名前・性格・毛色から、あなたの「好き」にぴったりの馬を発見。</p>${window.umapiAccount?.state==="member" ? \'<div style="padding:0 16px 14px"><button class="btn primary block" style="width:100%" type="button" data-horse-guide>3つの質問で推し馬を探す</button></div>\' : ""}');
  r("const fs=['すべて','現役競走馬','馬術馬','引退馬','産駒','乗馬'];","const fs=['すべて',...new Set(S.horses.map(h=>h.type).filter(Boolean))];");
  r("const popularTags=[...PERSONALITY_TAGS,...COAT_TAGS,...S.horses.flatMap(h=>(HORSE_TAG_DEFAULTS[h.id]?.features||[]))];","const popularTags=[...new Set(S.horses.flatMap(h=>{const t=HORSE_TAG_DEFAULTS[h.id]||{};return [...(t.personality||[]),...(t.features||[]),t.coat].filter(Boolean);} ))];");
  r('<small class="num">サポーター ${h.supporters.toLocaleString()}人</small>','');
  c('  <div class="sec"><h3>経営者ルーム','`;\n}', '');
 });
 editView('viewHorse','viewFounder',(r,c)=>{
  c('  <div class="stats">','  <p class="lead" style="padding-top:4px">');
  c('  <div class="race-data-note">','  <div class="divider"></div>','  <div class="cta"><button class="btn brown" data-act="gift" data-arg="${h.id}">${I.carrot}ギフトを贈る</button><button class="btn ${isOshi(h.id)?\'soft\':\'primary\'}" data-act="oshi" data-arg="${h.id}" aria-pressed="${isOshi(h.id)}">${isOshi(h.id)?I.heartF+\'推し馬に登録済み\':I.heart+\'推し馬に登録\'}</button></div><button type="button" class="btn soft block" style="width:100%;margin:8px 0" data-support-usage="${h.id}">支援金の使い道を見る ›</button>\n');
  c('  <div class="sec"><h3>今月の支援','  <div class="sec"><h3>ストーリー');
  r('<h3>ストーリー</h3>','<h3>馬の歩み</h3>');
  c('  ${h.ped?','  <div class="sec" style="padding-bottom:0">');
  r('<h3>馬の日常（サンプル）</h3>','<h3>馬の紹介写真・動画</h3><p class="mute" style="font-size:12px">過去の紹介素材です。</p>');
  r('const posts = S.posts.filter(p=>p.h===h.id);','const posts = S.posts.filter(p=>p.h===h.id&&!p.locked&&!p.live);');
 });
 editView('post','viewHorse',(r,c)=>r('${esc(h.club)}・${p.when}','${esc(h.club)}・紹介素材'));
 replaceOnce('<div class="sec"><p class="mute" style="font-size:12px">デモ版：ホームのみんなの投稿は保存されます。馬の日常のいいね・コメントも保存されます。にんじん支援はテスト決済のみ。その他の支援・交流は試用データです。</p></div>','<div class="sec"><p class="mute" style="font-size:12px">モニターテスト版・実際の請求や送金は行いません。</p></div>');
 return original;
}
original=monitorViews(original);
// Keep the public cover in one slot until the account and posts are ready.
replaceOnce('background:url(${MEDIA[h.photo]}) center/cover',
 'background:url(${size<=64 && ["solaris1","dorado1","meisa1"].includes(h.photo)?"/media/gift-previews/"+h.id+"_1.webp":MEDIA[h.photo]}) center/cover');
replaceOnce('render(); fit();',`window.umapiOpeningCover=()=>'<section class="sec" data-opening-cover><div class="row" style="justify-content:space-between;margin-bottom:10px;min-height:34px"><h3 style="margin:0">みんなの投稿</h3><span class="mute" role="status" style="font-size:12px">読み込み中…</span></div><button type="button" data-act="horse" data-arg="solaris" style="display:block;position:relative;width:100%;margin:12px 0;border-radius:14px;overflow:hidden"><img src="/media/gift-previews/solaris_2.webp" fetchpriority="high" alt="ソラリスの紹介写真" style="display:block;width:100%;height:clamp(190px,34dvh,340px);object-fit:cover"><span style="position:absolute;left:12px;bottom:12px;padding:6px 12px;background:#193c30dd;border-radius:16px;color:#fff;font-size:12px">ソラリス・紹介写真</span></button></section>';
render(); fit();`);

// Only the public URL already exposed by /api/auth-config. Never inline credentials.
let publicAuth=null;
try{
 const url=new URL(process.env.NEON_AUTH_URL);
 if(url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash)publicAuth=url.href;
}catch{}

// Preload static helpers with the entry, but defer the much larger account SDK.
const {metafile}=require('esbuild').buildSync({
 entryPoints:['app-account.mjs'],outdir:'public',entryNames:'[name].bundle',chunkNames:'chunks/[name]-[hash]',
 bundle:true,minify:true,format:'esm',platform:'browser',splitting:true,metafile:true
});
const imports=metafile.outputs['public/app-account.bundle.js'].imports;
const helpers=imports.filter(i=>i.kind==='import-statement'&&!i.external)
 .map(i=>'<link rel="modulepreload" href="/'+path.relative('public',i.path)+'">').join('\n');
const end='</body>';
if(original.split(end).length!==2)throw new Error('Body anchor not unique');
const accountVersion=/^[a-f0-9]{40}$/i.test(process.env.VERCEL_GIT_COMMIT_SHA||'')?'?v='+process.env.VERCEL_GIT_COMMIT_SHA.slice(0,12):'';
// Start downloading the home module, public cover and public auth configuration while parsing the page.
replaceOnce('<meta charset="utf-8">',`<meta charset="utf-8">
<link rel="modulepreload" href="/app-account.bundle.js${accountVersion}">
${helpers}
<link rel="preload" as="image" href="/media/gift-previews/solaris_2.webp" fetchpriority="high">
<script>
window.umapiStartSession=async function(base){
 let authUrl=base;
 if(!authUrl){
  const r=await fetch('/api/auth-config',{cache:'no-store'});
  if(!r.ok)throw Error('config');
  authUrl=(await r.json()).authUrl;
 }
 // The SDK handles callback URLs, including token exchange.
 if(location.search)return {authUrl};
 try{
  const r=await fetch(authUrl.replace(/\\/$/,'')+'/get-session',{credentials:'include',cache:'no-store'});
  if(r.ok){
   const data=await r.json();
   if(data===null||data?.user?.id&&data.session?.userId===data.user.id)return {authUrl,data,jwt:r.headers.get('set-auth-jwt')};
  }
 }catch{}
 return {authUrl};
};
window.umapiOpening=window.umapiStartSession(${JSON.stringify(publicAuth).replaceAll('<','\\u003c')}).catch(()=>null);
</script>`);
original=original.replace(end,'<script type="module" src="/app-account.bundle.js'+accountVersion+'"></script>'+end);
fs.writeFileSync(path.join(out,'index.html'),original);
const accountHtml=fs.readFileSync(path.join(__dirname,'account.html'),'utf8').replace('/auth.bundle.js','/auth.bundle.js'+accountVersion).replace('デモ版｜投稿・支援履歴の保存は準備中です。','デモ版｜実際の決済・送金は行いません。');
fs.writeFileSync(path.join(out,'account.html'),accountHtml);
fs.copyFileSync(path.join(__dirname,'legal.html'),path.join(out,'legal.html'));
fs.copyFileSync(path.join(__dirname,'gift-stage.html'),path.join(out,'gift-stage.html'));
fs.copyFileSync(path.join(__dirname,'guide.html'),path.join(out,'guide.html'));
fs.copyFileSync(path.join(__dirname,'umapi-data-source-cleanup.html'),path.join(out,'umapi-data-source-cleanup.html'));
fs.cpSync(path.join(__dirname,'media'),path.join(out,'media'),{recursive:true});
