import { h, fill, icon, toast, sheetsOpen } from './lib/dom.js';
import { S, boot, subscribe, whenNotice } from './store.js';
import { noticeText } from './views/notices.js';
import { renderAuth } from './views/auth.js';
import { renderMonth, showMonthOf } from './views/month.js';
import { renderFree } from './views/free.js';
import { renderFriends } from './views/friends.js';
import { renderSettings } from './views/settings.js';
import { openEditor } from './views/editor.js';
import { openAddFriend, openJoin, openDay } from './views/sheets.js';
import { fromYmd } from './lib/dates.js';

const TABS = [
  { key: 'cal', label: 'カレンダー', icon: 'cal' },
  { key: 'free', label: '空き', icon: 'free' },
  { key: 'add' },
  { key: 'friends', label: '友だち', icon: 'friends' },
  { key: 'me', label: '設定', icon: 'settings' },
];
const VIEWS = { cal: renderMonth, free: renderFree, friends: renderFriends, me: renderSettings };
const TITLES = { friends: '友だち', me: '設定' };

const root = document.getElementById('app');
let tab = 'cal';
let shell = null;

function parseHash() {
  const [, a = 'cal', b = ''] = location.hash.split('/');
  return { a, b };
}

function route() {
  const { a, b } = parseHash();
  if (!S.user) {
    if (a === 'add' || a === 'join') sessionStorage.setItem('aiteru-pending', location.hash);
    return;
  }
  if (a === 'add' && b) { history.replaceState(null, '', '#/friends'); tab = 'friends'; openAddFriend(b); }
  else if (a === 'join' && b) { history.replaceState(null, '', '#/friends'); tab = 'friends'; openJoin(b); }
  else if (a === 'day' && /^\d{4}-\d{2}-\d{2}$/.test(b || '')) {
    history.replaceState(null, '', '#/cal'); tab = 'cal';
    const d = fromYmd(b); showMonthOf(d); setTimeout(() => openDay(d), 60);
  }
  else if (a === 'new') { history.replaceState(null, '', '#/cal'); tab = 'cal'; setTimeout(() => openEditor({}), 60); }
  else tab = VIEWS[a] ? a : 'cal';
  draw();
}

function buildShell() {
  const main = h('main#view.view');
  const nav = h('nav.tabs', { 'aria-label': 'メニュー' });
  const banner = h('div#banner');
  shell = { main, nav, banner, el: h('div.shell', banner, main, nav) };
  fill(root, shell.el);
}

function drawNav() {
  shell.nav.replaceChildren(...TABS.map((t) => {
    if (t.key === 'add') {
      return h('button.tab-add', { type: 'button', 'aria-label': '予定を追加', onclick: () => openEditor({}) }, icon('plus', 26));
    }
    const badge = t.key === 'friends' && S.incoming.length ? h('i.badge', String(S.incoming.length)) : null;
    return h('a.tab' + (tab === t.key ? '.on' : ''), { href: `#/${t.key}`, 'aria-current': tab === t.key ? 'page' : null },
      h('span.tab-ic', icon(t.icon, 23), badge), h('span.tab-lbl', t.label));
  }));
}

function drawBanner() {
  const msgs = [];
  if (S.offline) msgs.push(h('div.banner.offline', icon('wifiOff', 16), 'オフラインです。前に読みこんだ予定を表示しています。'));
  fill(shell.banner, ...msgs);
}

function draw() {
  if (!S.ready) return;
  if (!S.user) { shell = null; renderAuth(root); return; }
  if (!shell) buildShell();
  // keep what the person is typing and where they scrolled
  const active = document.activeElement;
  const keep = active && active.id && shell.main.contains(active)
    ? { id: active.id, value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;
  const scroll = shell.main.scrollTop;
  const sameTab = shell.main.dataset.tab === tab;
  shell.main.replaceChildren();
  shell.main.dataset.tab = tab;
  shell.el.dataset.tab = tab;
  if (TITLES[tab]) shell.main.append(h('header.view-head', h('h1.view-title.plain', TITLES[tab])));
  VIEWS[tab](shell.main, draw);
  if (sameTab) shell.main.scrollTop = scroll;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) {
      el.value = keep.value;
      el.focus({ preventScroll: true });
      try { el.setSelectionRange(keep.start, keep.end); } catch { /* not a text field */ }
    }
  }
  drawNav();
  drawBanner();
}

// シートを開いている間は、かぶらないようにベルの数字だけにする
whenNotice((n) => { if (!sheetsOpen()) toast(noticeText(n)); });

let lastUser = null;
subscribe(() => {
  if (S.user?.id !== lastUser) {
    lastUser = S.user?.id ?? null;
    if (S.user) {
      const pending = sessionStorage.getItem('aiteru-pending');
      if (pending) { sessionStorage.removeItem('aiteru-pending'); history.replaceState(null, '', pending); }
      route();
      return;
    }
  }
  draw();
});

window.addEventListener('hashchange', route);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  draw();
});
window.addEventListener('appinstalled', () => { window.__installPrompt = null; toast('ホーム画面に追加しました'); draw(); });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

route(); // remembers an invite link opened before logging in
boot();
