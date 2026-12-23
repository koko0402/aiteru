import { h, icon, toast, ask, copyText, busy, openSheet, sheetHead, pwField } from '../lib/dom.js';
import { S, prefs, savePrefs, updateProfile, signOut, changePassword, deleteAccount, feedToken, resetFeedToken, feedUrl, inApp } from '../store.js';
import { palette } from './sheets.js';
import { noticeSettings, openHistory } from './notices.js';

let nameDraft = null;
let token = null;
let tokenLoading = false;

export function renderSettings(main, rerender) {
  const me = S.me;
  if (!me) { main.append(h('div.empty', h('p', '読みこみ中…'))); return; }
  if (!token && !tokenLoading) {
    tokenLoading = true;
    feedToken().then((t) => { token = t; rerender(); }).catch(() => {}).finally(() => (tokenLoading = false));
  }
  const nameIn = h('input.field', {
    id: 'my-name', type: 'text', maxlength: 20, value: nameDraft ?? me.name, 'aria-label': '名前',
    oninput: (e) => (nameDraft = e.target.value),
  });
  const saveName = async () => {
    const v = (nameDraft ?? '').trim();
    if (!v || v === me.name) return;
    try { await updateProfile({ name: v }); nameDraft = null; toast('名前を変えました'); } catch (e) { toast(e.message); }
  };
  nameIn.addEventListener('change', saveName);

  const install = window.__installPrompt;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const android = /android/i.test(navigator.userAgent);
  const url = token ? feedUrl(token) : '';

  main.append(h('div.list-page',
    h('section.blk',
      h('h2.sec', 'プロフィール'),
      h('label.lbl', { for: 'my-name' }, '名前（友だちに見える名前）'),
      h('div.row-2', nameIn, h('button.btn.small', { type: 'button', onclick: saveName }, '保存')),
      h('p.lbl', 'ID'),
      h('p.handle.big', '@' + me.handle),
      h('p.lbl', 'じぶんの色'),
      palette(me.color, (hex) => updateProfile({ color: hex }).catch((e) => toast(e.message)), { label: 'じぶんの色' })),

    h('section.blk',
      h('h2.sec', '表示'),
      h('div.set-row', h('span.grow', '週のはじまり'),
        h('div.seg.compact', { role: 'radiogroup', 'aria-label': '週のはじまり' },
          [[0, '日曜'], [1, '月曜']].map(([v, l]) => h('button' + (prefs.weekStart === v ? '.on' : ''), {
            type: 'button', role: 'radio', 'aria-checked': String(prefs.weekStart === v), onclick: () => { prefs.weekStart = v; savePrefs(); },
          }, l))))),

    noticeSettings(),

    !inApp && android ? h('section.blk',
      h('h2.sec', 'Androidアプリ'),
      h('p.muted', 'アプリにすると、ホーム画面に予定のウィジェットを置けます。ダウンロードしたファイルを開いてインストールしてください（はじめてのときは「この提供元のアプリを許可」が出ます）。'),
      h('a.btn.primary', { href: 'https://github.com/koko0402/aiteru/releases/latest/download/timo.apk' }, icon('install', 18), 'アプリをダウンロード')) : null,

    inApp ? h('section.blk',
      h('h2.sec', 'アプリの更新'),
      h('p.muted', 'アイコンの下の名前が「あいてる？」なら、前のアプリです。ダウンロードして上から入れると「TIMO」になります。予定は消えません。'),
      h('a.btn.primary', { href: 'https://github.com/koko0402/aiteru/releases/latest/download/timo.apk' }, icon('install', 18), '新しいアプリをダウンロード')) : null,

    inApp ? h('section.blk',
      h('h2.sec', 'ウィジェット'),
      h('p.muted', 'ホーム画面の空いているところを長押し → 「ウィジェット」 → 「TIMO」で、今日からの予定を置けます。友だちの予定も出ます。'))
    : standalone ? null : h('section.blk',
      h('h2.sec', 'ホーム画面に置く'),
      install
        ? [h('p.muted', 'アプリのように一発で開けます。長押しで「予定を追加」もすぐ出せます。'),
          h('button.btn.primary', { type: 'button', onclick: async () => { install.prompt(); await install.userChoice; window.__installPrompt = null; rerender(); } }, icon('install', 18), 'ホーム画面に追加')]
        : ios
          ? h('p.muted', 'Safariの下の共有ボタン → 「ホーム画面に追加」で、アプリのように開けます。')
          : h('p.muted', 'ブラウザのメニュー → 「ホーム画面に追加」または「アプリをインストール」で、アプリのように開けます。')),

    h('section.blk',
      h('h2.sec', 'スマホのカレンダーとウィジェットに出す'),
      h('p.muted', '自分の予定と、共有された予定を、スマホのカレンダーアプリに読みこませます。カレンダーのウィジェットにも出ます。このURLは自分専用です。人に送らないでください。'),
      token
        ? [
          h('div.link-box', h('code', url), h('button.icon-btn', { type: 'button', 'aria-label': 'コピー', onclick: () => copyText(url).then(() => toast('コピーしました')) }, icon('copy', 20))),
          h('div.row-2',
            h('a.btn.primary', { href: url.replace(/^https:/, 'webcal:') }, 'iPhoneのカレンダーに追加'),
            h('button.btn', { type: 'button', onclick: () => openFeedHelp(url) }, 'Androidでの追加方法')),
          h('button.btn.small.ghost', { type: 'button', onclick: async () => {
            if (await ask({ title: 'URLを作り直しますか？', body: '今のURLで読みこんでいるカレンダーは更新されなくなります。', ok: '作り直す' })) {
              token = await resetFeedToken().catch((e) => { toast(e.message); return token; });
              rerender();
            }
          } }, 'URLを作り直す')]
        : h('p.muted', '読みこみ中…')),

    h('section.blk',
      h('h2.sec', 'アカウント'),
      h('button.row', { type: 'button', onclick: openHistory }, h('span.grow', '自分の予定の履歴'), icon('right', 18)),
      h('button.row', { type: 'button', onclick: openPassword }, h('span.grow', 'パスワードを変える'), icon('right', 18)),
      h('button.row', { type: 'button', onclick: async () => {
        if (await ask({ title: 'ログアウトしますか？', body: `もう一度使うときは ID @${me.handle} とパスワードでログインします。`, ok: 'ログアウト' })) signOut();
      } }, h('span.grow', 'ログアウト'), icon('right', 18)),
      h('button.row.danger-text', { type: 'button', onclick: async () => {
        if (await ask({ title: 'アカウントを削除しますか？', body: '予定・友だち・自分が作ったグループがすべて消え、元に戻せません。', ok: '削除する', danger: true })) {
          deleteAccount().catch((e) => toast(e.message));
        }
      } }, h('span.grow', 'アカウントを削除'))),
    h('p.foot.center', 'TIMO')));
}

function openFeedHelp(url) {
  openSheet((api) => [
    sheetHead('Androidで追加する', api),
    h('div.sheet-body.help',
      h('ol',
        h('li', '上のURLをコピーします。'),
        h('li', 'パソコンかスマホのブラウザで Googleカレンダー（calendar.google.com）を開きます。アプリからは追加できません。'),
        h('li', '「他のカレンダー」の ＋ →「URLで追加」に貼りつけて「カレンダーを追加」。'),
        h('li', 'スマホの Googleカレンダーアプリとそのウィジェットに出るようになります。')),
      h('p.muted', 'Googleカレンダーの更新は数時間おきです。今の予定はこのアプリで見るのが確実です。'),
      h('button.btn.primary.wide', { type: 'button', onclick: () => copyText(url).then(() => toast('コピーしました')) }, icon('copy', 18), 'URLをコピー')),
  ], { label: 'Androidでの追加方法' });
}

function openPassword() {
  openSheet((api) => {
    const pw = h('input.field', { type: 'password', minlength: 6, maxlength: 72, autocomplete: 'new-password', placeholder: '新しいパスワード（6文字以上）', 'aria-label': '新しいパスワード' });
    const btn = h('button.btn.primary.wide', { type: 'submit' }, '変える');
    return [sheetHead('パスワードを変える', api), h('form.sheet-body', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (pw.value.length < 6) { toast('6文字以上にしてください'); return; }
        busy(btn, true);
        try { await changePassword(pw.value); toast('変えました'); api.close(); } catch (er) { toast(er.message); busy(btn, false); }
      },
    }, pwField(pw), btn)];
  }, { cls: 'small', label: 'パスワードを変える' });
}
