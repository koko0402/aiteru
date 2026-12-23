import { h, fill, busy, pwField } from '../lib/dom.js';
import { COLORS } from '../config.js';
import { signIn, signUp } from '../store.js';
import { palette } from './sheets.js';

let mode = 'login';
let color = COLORS[Math.floor(Math.random() * COLORS.length)].hex;

export function renderAuth(root) {
  const err = h('p.form-err', { role: 'alert' });
  const handle = h('input.field', {
    id: 'auth-id', type: 'text', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false',
    inputmode: 'latin', placeholder: mode === 'login' ? 'ID' : '半角英小文字・数字・_（3〜16文字）', maxlength: 16,
  });
  const pw = h('input.field', {
    id: 'auth-pw', type: 'password', required: true, minlength: 6, maxlength: 72,
    autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: mode === 'login' ? 'パスワード' : '6文字以上',
  });
  const name = h('input.field', { id: 'auth-name', type: 'text', maxlength: 20, placeholder: '友だちに見える名前', autocomplete: 'nickname' });
  const pal = h('div');
  const drawPal = () => pal.replaceChildren(palette(color, (c) => { color = c; drawPal(); }));
  drawPal();
  const submit = h('button.btn.primary.wide', { type: 'submit' }, mode === 'login' ? 'ログイン' : 'はじめる');

  const form = h('form.auth-form', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      const id = handle.value.trim().toLowerCase().replace(/^@/, '');
      if (mode === 'signup') {
        if (!/^[a-z0-9_]{3,16}$/.test(id)) { err.textContent = 'IDは半角の英小文字・数字・_ で3〜16文字です'; handle.focus(); return; }
        if (!name.value.trim()) { err.textContent = '名前を入れてください'; name.focus(); return; }
      }
      busy(submit, true, mode === 'login' ? 'ログイン中…' : '作成中…');
      try {
        if (mode === 'login') await signIn(id, pw.value);
        else await signUp({ handle: id, password: pw.value, name: name.value.trim(), color });
      } catch (er) {
        err.textContent = er.message;
        busy(submit, false);
      }
    },
  },
    mode === 'signup' ? [h('label.lbl', { for: 'auth-name' }, '名前'), name] : null,
    h('label.lbl', { for: 'auth-id' }, 'ID'), handle,
    h('label.lbl', { for: 'auth-pw' }, 'パスワード'), pwField(pw),
    mode === 'signup' ? [h('p.lbl', 'じぶんの色'), pal, h('p.muted.small', 'IDは友だち追加に使います。あとから変えられません。パスワードを忘れると戻せないので、控えておいてください。')] : null,
    err, submit);

  fill(root, h('main.auth',
    h('div.auth-top',
      h('h1.logo', 'TIMO'),
      h('p.tagline', '友だちと、予定を見せあうカレンダー')),
    h('div.auth-card',
      h('div.seg', { role: 'tablist' },
        h('button' + (mode === 'login' ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(mode === 'login'), onclick: () => { mode = 'login'; renderAuth(root); } }, 'ログイン'),
        h('button' + (mode === 'signup' ? '.on' : ''), { type: 'button', role: 'tab', 'aria-selected': String(mode === 'signup'), onclick: () => { mode = 'signup'; renderAuth(root); } }, 'はじめて')),
      form)));
  setTimeout(() => (mode === 'signup' ? name : handle).focus(), 50);
}
