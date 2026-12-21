import purposes from './lib/support-purpose.cjs';

function element(tag, text, css) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (css) node.style.cssText = css;
  if (tag === 'button') node.type = 'button';
  return node;
}

const muted = 'font-size:12px;color:#52695b;line-height:1.65;margin:6px 0';
const box = 'font-size:13px;line-height:1.65;background:#f2f7f3;border-radius:14px;padding:12px;margin:10px 0';
const summary = 'font-weight:700;color:#21553f;cursor:pointer;padding:3px 0';
const yen = amount => '¥' + amount.toLocaleString('ja-JP');

export function giftEstimate(amount) {
  const total = Number(amount);
  const panel = element('div', '', box);
  if (!Number.isSafeInteger(total) || total <= 0) { panel.hidden = true; return panel; }
  const {horse, service} = purposes.estimate(total);
  const row = (name, value) => {
    const line = element('div', '', 'display:flex;gap:6px;justify-content:space-between;flex-wrap:wrap');
    line.append(element('span', name), element('b', yen(value)));
    return line;
  };
  const bar = element('div', '', 'height:6px;border-radius:6px;margin:8px 0;background:linear-gradient(to right,#28724f ' + purposes.horseRate + '%,#d6ba86 0)');
  panel.append(row('牧場への還元予定額（' + purposes.horseRate + '％）', horse), bar,
    row('サービス手数料（' + purposes.serviceFeeRate + '％）', service));
  return panel;
}

export function usagePanel({horse, name, request, media, edit=false, open=false}) {
  const account = window.umapiAccount;
  const root = element('details', '', box);
  const title = element('summary', edit ? '支援金の使い道を設定' : '支援金の使い道と応援活動報告', summary);
  const content = element('div');
  const live = () => root.isConnected && account === window.umapiAccount;
  root.append(title, content);
  root.open = open;
  let loading = false, loaded = false;

  function editor(categories) {
    const group = element('div', '', 'display:grid;gap:4px;margin:8px 0');
    const save = element('button', '使い道を保存');
    save.className = 'btn primary block';
    const status = element('div', '', muted);
    status.setAttribute('role','status');
    const checks = Object.entries(purposes.labels).map(([key,label]) => {
      const line = element('label', '', 'display:flex;align-items:center;gap:9px;padding:8px;background:white;border-radius:8px;cursor:pointer');
      const input = element('input', '', 'accent-color:#286348;width:18px;height:18px;margin:0');
      input.type = 'checkbox';
      input.value = key;
      input.checked = categories.includes(key);
      input.onchange = () => { status.textContent = ''; };
      line.append(input, label);
      group.append(line);
      return input;
    });
    function update(values) {
      title.textContent = '支援金の使い道を設定 ・ ' + (values.length ? values.length + '項目' : '未登録');
    }
    update(categories);
    save.onclick = async () => {
      if (!live() || save.disabled) return;
      const selected = checks.filter(x => x.checked).map(x => x.value);
      for (const node of [save,...checks]) node.disabled = true;
      status.textContent = '保存中…';
      try {
        const result = await request('/api/posts',{action:'supportUsageSave',horse,categories:selected});
        if (!live()) return;
        if (!purposes.validCategories(result.categories)) throw Error('categories');
        update(result.categories);
        status.textContent = selected.length ? '保存しました。変更があるときだけ更新してください。' : '未登録に戻しました。';
      } catch {
        if (live()) status.textContent = '保存できませんでした。もう一度お試しください。';
      } finally {
        for (const node of [save,...checks]) node.disabled = false;
      }
    };
    content.append(element('p', name+'のために使う予定の項目を選んでください。複数選べます。'),
      element('p', '初回に保存すれば、毎月の入力や領収書の提出は不要です。すべて外して保存すると「未登録」に戻ります。',muted),
      group,save,status,element('p','近況を伝えたいときは、普段の投稿で「応援活動報告」を選べます。',muted));
  }

  function reportEntry(report) {
    const item = element('article','','padding:10px 0;border-top:1px solid #dbe6df;overflow-wrap:anywhere');
    item.append(element('small',new Date(report.created_at).toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo'}),muted),
      element('div',report.body,'white-space:pre-wrap'));
    if (report.has_video) {
      const play = element('button','▶ 動画を再生する');
      play.className = 'btn soft sm';
      play.dataset.playVideo = report.id;
      item.append(play);
    }
    if (report.has_photo) {
      const view = element('button','写真を見る');
      view.className = 'btn soft sm';
      view.onclick = async () => {
        if (!live()) return;
        view.disabled = true;
        try {
          const {post} = await request('/api/posts?notificationPost='+encodeURIComponent(report.id));
          if (!live()) return;
          if (!post?.activity_report || post.id!==report.id || post.managed_horse!==horse) throw Error('report');
          const gallery = element('div');
          gallery.innerHTML = media(post);
          view.replaceWith(gallery);
        } catch {
          view.textContent = '読み込めませんでした。再試行';
          view.disabled = false;
        }
      };
      item.append(view);
    }
    return item;
  }

  async function load() {
    if (!live() || loading || loaded) return;
    loading = true;
    content.textContent = '読み込み中…';
    try {
      const {categories,reports} = await request('/api/posts',{action:'supportUsage',horse});
      if (!live()) return;
      if (!purposes.validCategories(categories) || !Array.isArray(reports)) throw Error('usage');
      content.replaceChildren();
      if (edit) {
        editor(categories);
        if (!categories.length && !root.open) root.open = true;
      } else {
        const chips = element('div','','display:flex;flex-wrap:wrap;gap:6px;margin:10px 0');
        for (const key of categories) chips.append(element('span',purposes.labels[key],'background:#deede2;color:#245437;border-radius:10px;padding:4px 8px'));
        content.append(chips,element('p',categories.length?'牧場が現在登録している活用予定です。実際の支出額や内訳は含みません。':'使い道は未登録です。',muted),
          element('h4','最近の応援活動報告','margin:14px 0 6px'));
        if (!reports.length) content.append(element('p','まだ活動報告はありません。',muted));
        for (const report of reports) content.append(reportEntry(report));
      }
      loaded = true;
    } catch {
      const retry = element('button','再読み込み');
      retry.className = 'btn soft sm';
      retry.onclick = load;
      content.replaceChildren('読み込めませんでした。',retry);
    } finally { loading = false; }
  }
  root.ontoggle = () => { if (root.open) void load(); };
  if (edit || open) queueMicrotask(load);
  return root;
}
