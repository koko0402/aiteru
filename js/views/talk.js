import { h, fill, icon, toast, ask } from '../lib/dom.js';
import { ymd, mdw, hhmm } from '../lib/dates.js';
import { S, onTalk, eventTalk, setRsvp, addComment, deleteComment, eventLog } from '../store.js';
import { logRows } from './notices.js';

const RS = [['yes', '参加'], ['maybe', '未定'], ['no', '不参加']];

// 予定ごとの「参加の返事」と「コメント」。閉じるときに stop() を呼ぶ
export function talkBox(o) {
  const ev = o.ev, day = ymd(o.start);
  const rs = h('div'), cs = h('div');
  let reply = null, data = null, alive = true;
  const input = h('input.field', { type: 'text', maxlength: 500, placeholder: 'コメント', 'aria-label': 'コメント', autocomplete: 'off', enterkeyhint: 'send' });
  const target = h('div');
  const send = async () => {
    const t = input.value.trim();
    if (!t || input.disabled) return;
    input.disabled = true;
    try { await addComment(ev.id, t, reply?.id); input.value = ''; setReply(null); await load(); }
    catch (e) { toast(e.message); }
    input.disabled = false;
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!e.isComposing) send(); } });
  const setReply = (c) => {
    reply = c;
    fill(target, c ? h('p.reply-to', `${c.name}さんに返信`, h('button.icon-btn.small', { type: 'button', 'aria-label': '返信をやめる', onclick: () => setReply(null) }, icon('x', 16))) : null);
    if (c) input.focus();
  };
  const name = (x) => (x.id === S.user.id || x.user === S.user.id ? 'じぶん' : x.name);
  const draw = () => {
    if (!data) return;
    const mine = data.people.find((p) => p.id === S.user.id)?.status;
    fill(rs, ev.askRsvp ? [
      h('h3.sec', '参加の返事', ev.repeatWeeks ? h('small', `${mdw(o.start)} の分`) : null),
      ev.mine ? null : h('div.seg', { role: 'radiogroup', 'aria-label': '参加の返事' }, RS.map(([k, l]) => h('button' + (mine === k ? '.on' : ''), {
        type: 'button', role: 'radio', 'aria-checked': String(mine === k),
        onclick: async () => { try { await setRsvp(ev.id, day, k); await load(); } catch (e) { toast(e.message); } },
      }, l))),
      h('dl.rsvps', [...RS, [null, 'まだ']].map(([k, l]) => {
        const who = data.people.filter((p) => p.status === k);
        return who.length ? h('div', h('dt', `${l} ${who.length}`), h('dd', who.map((p) => h('span.who', h('i.dot', { '--c': p.color }), name(p))))) : null;
      }))] : null);
    const byId = new Map(data.comments.map((c) => [c.id, c]));
    fill(cs, h('h3.sec', 'コメント', data.comments.length ? h('span.count', String(data.comments.length)) : null),
      h('ul.comments', data.comments.map((c) => h('li', { '--c': c.color },
        h('p.c-head', h('i.dot', { '--c': c.color }), h('b', name(c)), h('small', `${mdw(new Date(c.at))} ${hhmm(new Date(c.at))}`)),
        c.reply && byId.has(c.reply) ? h('p.c-quote', `${name(byId.get(c.reply))}：${byId.get(c.reply).body}`) : null,
        h('p.c-body', c.body),
        h('p.c-act', h('button', { type: 'button', onclick: () => setReply(c) }, '返信'),
          c.user === S.user.id || ev.mine ? h('button', { type: 'button', onclick: async () => {
            if (await ask({ title: 'このコメントを削除しますか？', ok: '削除', danger: true })) deleteComment(c.id).then(load).catch((e) => toast(e.message));
          } }, '削除') : null)))));
  };
  const load = async () => {
    try { const d = await eventTalk(ev.id, day); if (alive && d) { data = d; draw(); } }
    catch (e) { if (alive && !data) fill(cs, h('p.muted', e.message)); }
  };
  load();
  const off = onTalk(load);
  return {
    el: h('div.talk', h('section.blk', rs), h('section.blk', cs, target,
      h('div.c-new', input, h('button.btn.small', { type: 'button', onclick: send }, '送る')))),
    stop() { alive = false; off(); },
  };
}

export function historyBox(id) {
  const list = h('div');
  let loaded = false;
  return h('details.history', { ontoggle: (e) => {
    if (!e.currentTarget.open || loaded) return;
    loaded = true;
    eventLog(id).then((l) => fill(list, l.length ? logRows(l, false) : h('p.muted', '変更はまだありません。'))).catch((er) => fill(list, h('p.muted', er.message)));
  } }, h('summary', '変更の履歴'), list);
}
