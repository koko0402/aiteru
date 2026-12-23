// Small DOM helpers. h('button.primary', { onclick }, 'text')
export function h(sel, props, ...kids) {
  if (props == null || typeof props !== 'object' || props instanceof Node || Array.isArray(props)) {
    kids.unshift(props);
    props = {};
  }
  const [tag, ...classes] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else if (k.startsWith('--')) el.style.setProperty(k, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  return el;
}
function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

const P = {
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  free: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><path d="M14 17l2.2 2.2L20.5 15"/>',
  friends: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19.5c.6-3.3 2.8-5.2 5.5-5.2s4.9 1.9 5.5 5.2"/><circle cx="16.8" cy="9.3" r="2.5"/><path d="M15.8 14.3c2.3-.2 4.1 1.3 4.7 4.2"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  down: '<path d="M6 9.5l6 6 6-6"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  share: '<path d="M12 14.5V4M8 7.5l4-3.8 4 3.8"/><path d="M5.5 11.5v7a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-7"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  repeat: '<path d="M4.5 11V9.5a3 3 0 0 1 3-3H18M15 3.5l3 3-3 3M19.5 13v1.5a3 3 0 0 1-3 3H6M9 20.5l-3-3 3-3"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  pin: '<path d="M12 20.5s-6-5.8-6-10.4a6 6 0 0 1 12 0c0 4.6-6 10.4-6 10.4z"/><circle cx="12" cy="10" r="2.2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  memo: '<path d="M6 4h12v16H6z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M19.5 19.5l-4-4"/>',
  eye: '<path d="M2.8 12S6.2 6 12 6s9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 6.1C11 6 11.5 6 12 6c5.8 0 9.2 6 9.2 6a15 15 0 0 1-2.6 3.3M6.6 6.7A15.5 15.5 0 0 0 2.8 12S6.2 18 12 18c1.6 0 3-.4 4.2-1"/><path d="M9.9 10a2.6 2.6 0 0 0 3.9 3.5"/>',
  link: '<path d="M10.5 13.5a3.8 3.8 0 0 0 5.4 0l2.8-2.8a3.8 3.8 0 0 0-5.4-5.4l-.9.9M13.5 10.5a3.8 3.8 0 0 0-5.4 0l-2.8 2.8a3.8 3.8 0 0 0 5.4 5.4l.9-.9"/>',
  install: '<path d="M12 4v10.5M7.5 10l4.5 4.5 4.5-4.5M5 19.5h14"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6"/>',
  bell: '<path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5l1.5-1.5zM10 20.5h4"/>',
  more: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  wifiOff: '<path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 4-2.3M12.5 10.1A10 10 0 0 1 19 13M2 9.5a15 15 0 0 1 4.3-2.6M10.5 6.1A15 15 0 0 1 22 9.5"/><circle cx="12" cy="19.5" r=".9"/>',
};

export function icon(name, size = 22, cls = '') {
  const s = h('span.ic' + (cls ? '.' + cls : ''), { 'aria-hidden': 'true' });
  s.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
  return s;
}

// A pen circle drawn around today's date: slightly uneven on purpose
export const PEN_RING = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M23.2 6.1C30.6 7.4 35 13 34.3 20.3c-.8 7.9-7.6 13.6-15.4 12.9C11.3 32.5 5.7 26.4 6.4 18.9 7 11.8 12.8 6.3 20 6.2c2.6 0 4.9.6 6.9 1.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/></svg>';

// ── bottom sheets, closed by the Android back button too ──
const stack = [];
let closingByHistory = false;
// 再読み込み前の履歴に残ったシートと混ざらないよう、読み込みごとに印をつける
const SID = Math.random().toString(36).slice(2);
const depthOf = (st) => (st?.sid === SID ? st.sheet : 0);
if (history.state?.sheet) history.replaceState(null, '');
window.addEventListener('popstate', () => {
  const depth = depthOf(history.state);
  closingByHistory = true;
  while (stack.length > depth) stack[stack.length - 1].dismiss();
  closingByHistory = false;
});

export function openSheet(build, { cls = '', label = '' } = {}) {
  const root = document.getElementById('sheets');
  const back = h('div.sheet-back');
  const panel = h('section.sheet' + (cls ? '.' + cls : ''), { role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
  const wrap = h('div.sheet-wrap', back, panel);
  let done = false;
  let resolveClosed;
  const closed = new Promise((r) => (resolveClosed = r));
  const entry = {
    panel,
    closed,
    dismiss() {
      if (done) return;
      done = true;
      stack.splice(stack.indexOf(entry), 1);
      wrap.classList.remove('in');
      wrap.classList.add('out');
      setTimeout(() => { wrap.remove(); resolveClosed(); }, 200);
      document.body.classList.toggle('sheet-open', stack.length > 0);
      api.onclose?.();
    },
  };
  const api = {
    panel,
    closed,
    onclose: null,
    close() {
      if (done) return closed;
      if (!closingByHistory && depthOf(history.state)) history.back();
      else entry.dismiss();
      return closed;
    },
  };
  stack.push(entry);
  history.pushState({ sheet: stack.length, sid: SID }, '');
  back.addEventListener('click', () => api.close());
  panel.append(...[].concat(build(api)).filter(Boolean));
  root.append(wrap);
  document.body.classList.add('sheet-open');
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('in')));
  return api;
}

export const sheetsOpen = () => stack.length;
export function closeAllSheets() {
  if (!stack.length) return Promise.resolve();
  const last = stack[0].closed;
  if (depthOf(history.state)) history.go(-depthOf(history.state));
  else while (stack.length) stack[stack.length - 1].dismiss();
  return last;
}

export function sheetHead(title, api, extra) {
  return h('header.sheet-head',
    h('button.icon-btn', { type: 'button', 'aria-label': '閉じる', onclick: () => api.close() }, icon('x')),
    h('h2', title),
    extra || h('span.sp'));
}

export function ask({ title, body = '', ok = 'OK', cancel = 'やめる', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const s = openSheet((api) => [
      h('div.ask',
        h('h2', title),
        body && h('p', body),
        h('div.ask-row',
          h('button.btn.ghost', { type: 'button', onclick: () => api.close() }, cancel),
          h('button.btn' + (danger ? '.danger' : '.primary'), { type: 'button', onclick: () => { answer = true; api.close(); } }, ok))),
    ], { cls: 'small', label: title });
    s.closed.then(() => resolve(answer));
  });
}

let toastTimer;
export function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export async function shareOrCopy({ title, text, url }) {
  if (window.AiteruNative?.share) {
    try { window.AiteruNative.share(title || '', [text, url].filter(Boolean).join('\n')); return 'shared'; } catch {}
  }
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  await copyText(url || text);
  toast('コピーしました');
  return 'copied';
}

export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); }
  catch {
    const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, t);
    document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove();
  }
}

// パスワード欄に「表示／非表示」をつける
export function pwField(input) {
  const btn = h('button.pw-eye', { type: 'button', onclick: () => set(input.type === 'password') });
  const set = (show) => {
    const { selectionStart: a, selectionEnd: b } = input;
    const typing = document.activeElement === input;
    input.type = show ? 'text' : 'password';
    fill(btn, icon(show ? 'eyeOff' : 'eye', 18), show ? '非表示' : '表示');
    btn.setAttribute('aria-label', show ? 'パスワードを非表示にする' : 'パスワードを表示する');
    if (typing) { input.focus(); input.setSelectionRange(a, b); }
  };
  // 押してもキーボードが閉じないように
  btn.addEventListener('pointerdown', (e) => e.preventDefault());
  input.setAttribute('autocapitalize', 'none');
  input.setAttribute('spellcheck', 'false');
  set(false);
  return h('div.pw', input, btn);
}

export function busy(btn, on, label) {
  if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; if (label) btn.textContent = label; }
  else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
}

// replaceChildren は null を "null" という文字にしてしまうので、こちらを使う
export function fill(el, ...kids) {
  el.replaceChildren();
  append(el, kids);
  return el;
}
