const fs = require('node:fs');
const path = require('node:path');
const out = path.join(__dirname,'public');
fs.mkdirSync(out,{recursive:true});
let original = fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
const marker = 'function viewMe(){';
if(original.split(marker).length !== 2) throw new Error('My page anchor not unique');
const replacement = `function viewMe(){
  const a=window.umapiAccount;
  if(!a || a.state==='loading') return '<h1 class="page">マイページ</h1><div class="sec"><p role="status">アカウントを確認しています…</p></div>';
  if(a.state==='error') return '<h1 class="page">マイページ</h1><div class="sec"><p>アカウント情報を取得できませんでした。</p><a class="btn primary" href="/account">アカウントを確認</a></div>';
  if(a.state!=='member') return '<h1 class="page">マイページ</h1><div class="sec"><h3>推し馬との毎日を、もっと楽しく。</h3><p class="mute" style="margin:12px 0">アカウントを作成して、推し馬を見つけよう。</p><a class="btn primary" style="display:block;text-align:center;text-decoration:none" href="/account">ログイン・新規登録</a></div>';
  const u=a.user;
  return '<h1 class="page">マイページ</h1><div class="me"><div class="av">'+esc(Array.from(u.name||"馬")[0])+'</div><div><b>'+esc(u.name||"うまぴユーザー")+'</b><small>メール認証済み</small></div></div><div class="sec"><h3>推し馬</h3>'+(Array.isArray(a.favorites)?'<p class="mute">登録済み '+a.favorites.length+'頭</p>'+[['solaris','ソラリス'],['dorado','ドラド'],['meisa','メイサ']].map(([id,name])=>'<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:10px 0"><b>'+name+'</b><button type="button" class="btn soft" aria-pressed="'+a.favorites.includes(id)+'" onclick="window.umapiToggleFavorite(&quot;'+id+'&quot;)">'+(a.favorites.includes(id)?'♥ 登録済み':'♡ 推し馬に登録')+'</button></div>').join(''):'<p class="mute">推し馬の保存情報を取得できませんでした。</p>')+'<p class="mute" role="status">'+esc(a.favoriteMessage||'')+'</p><button class="btn soft" data-act="tab" data-arg="discover">推し馬をさがす</button></div><div class="sec"><h3>支援履歴</h3><p class="mute">実際の支援履歴は決済機能の導入後に表示されます。</p></div><div class="sec"><h3>アカウント設定</h3><a class="btn soft" style="display:block;text-align:center;text-decoration:none" href="/account">アカウント情報・ログアウト</a></div><div class="sec"><p class="mute" style="font-size:12px">デモ版：ほかの画面の支援・投稿・いいねは試用データであり、アカウントには保存されません。</p></div>';
}
function viewMeLegacy(){`;
original=original.replace(marker,replacement);
const end='</body>';
if(original.split(end).length!==2)throw new Error('Body anchor not unique');
original=original.replace(end,'<script type="module" src="/app-account.bundle.js"></script>'+end);
fs.writeFileSync(path.join(out,'index.html'),original);
for(const file of ['account.html','umapi-data-source-cleanup.html']) fs.copyFileSync(path.join(__dirname,file),path.join(out,file));
fs.cpSync(path.join(__dirname,'media'),path.join(out,'media'),{recursive:true});
