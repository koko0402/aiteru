import { h, fill, icon, openSheet, sheetHead, ask, toast, busy } from '../lib/dom.js';
import { ymd, fromYmd, addDays, day0, hhmm, at, mdw, sameDay, timeLabel, SLOTS } from '../lib/dates.js';
import { S, subscribe, people, nameOf, colorOf, occurrencesIn, involved, ensureRange, unanswered, allAnswered, createProposal, voteProposal, cancelProposal, decideProposal } from '../store.js';
import { dot, swatch } from './shared.js';
import { pickerField } from './editor.js';
import { freeDays } from './free.js';

const MARK = ['×', '△', '○'];
const WORD = ['行けない', 'たぶん', '行ける'];
const asOcc = (p, o) => ({
  ev: { id: p.id, owner: p.owner, title: p.title, allDay: o.allDay, rsvps: [], proposal: p, option: o },
  start: new Date(o.start), end: new Date(o.end),
});
export const memberName = (p, id) => (id === S.user.id ? 'じぶん' : p.members.find((m) => m.id === id)?.name || nameOf(id));

// カレンダーに候補日として重ねる
export function proposalOccs(from, to) {
  return S.proposals.filter((p) => p.status === 'open')
    .flatMap((p) => p.options.map((o) => asOcc(p, o))).filter((o) => o.start < to && o.end >= from);
}

// カレンダーの上に出す1行
export function proposalStrip() {
  const wait = S.proposals.filter(unanswered);
  const done = S.proposals.filter((p) => p.owner === S.user?.id && allAnswered(p));
  const rows = [
    ...wait.map((p) => {
      const first = new Date(p.options[0].start);
      return [p, `${memberName(p, p.owner)}さんから ${mdw(first)}${p.options.length > 1 ? ` など${p.options.length}つの日` : ''} に提案がきています`, '返事する'];
    }),
    ...done.map((p) => [p, `「${p.title}」の返事がそろいました`, '決める']),
  ];
  if (!rows.length) return null;
  const [p, text, act] = rows[0];
  return h('button.strip', { type: 'button', '--c': colorOf(p.owner), onclick: () => openProposal(p.id) },
    h('span.grow', text, rows.length > 1 ? h('small', `ほか${rows.length - 1}件`) : null), h('b', act));
}

export function proposalList() {
  const act = S.proposals.filter((p) => p.status === 'open');
  const past = S.proposals.filter((p) => p.status !== 'open');
  return h('section.blk.props',
    h('div.sec-row', h('h2.sec', '提案', h('span.count', String(act.length))),
      h('button.btn.small', { type: 'button', onclick: () => openProposer() }, icon('plus', 16), '提案する')),
    act.length + past.length
      ? h('ul.rows', [...act, ...past].map((p) => h('li', h('button.row' + (p.status === 'open' ? '' : '.done'), { type: 'button', onclick: () => openProposal(p.id) },
        dot(p.owner), h('span.grow', h('b', p.title), h('small.handle', statusLine(p))), icon('right', 18)))))
      : h('p.muted', '行きたい日をいくつか出して、友だちに○△×で答えてもらえます。'));
}

function statusLine(p) {
  if (p.status === 'cancelled') return '取り消されました';
  if (p.status === 'decided') { const o = p.options.find((x) => x.id === p.decided); return o ? `${mdw(new Date(o.start))} に決まりました` : '決まりました'; }
  if (unanswered(p)) return `${memberName(p, p.owner)}さんから・まだ返事していません`;
  const n = p.members.filter((m) => p.options.every((o) => o.votes[m.id] != null)).length;
  return `${p.members.length}人中${n}人が返事ずみ`;
}

// その日の提案（日の一覧に出す）
export function dayProposals(d) {
  const next = addDays(d, 1);
  return S.proposals.filter((p) => p.status === 'open').flatMap((p) => p.options
    .filter((o) => new Date(o.start) < next && (new Date(o.end) > d || sameDay(new Date(o.start), d)))
    .map((o) => h('section.day-prop', { '--c': colorOf(p.owner) },
      h('button.day-prop-t', { type: 'button', onclick: () => openProposal(p.id) },
        h('small', p.owner === S.user.id ? '自分が提案中' : `${memberName(p, p.owner)}さんからの提案`),
        h('b', p.title), h('span', timeLabel(asOcc(p, o), d)), icon('right', 18)),
      voteButtons(p, o))));
}

function voteButtons(p, o) {
  const mine = o.votes[S.user.id];
  return h('div.votes', { role: 'group', 'aria-label': `${mdw(new Date(o.start))}の返事` }, [2, 1, 0].map((v) =>
    h('button.vote.v' + v + (mine === v ? '.on' : ''), {
      type: 'button', 'aria-pressed': String(mine === v), 'aria-label': WORD[v],
      onclick: async (e) => {
        const box = e.currentTarget.parentElement;
        const before = o.votes[S.user.id];
        box.querySelectorAll('button').forEach((b) => { b.disabled = true; b.classList.toggle('on', b === e.currentTarget); });
        o.votes[S.user.id] = v;
        try { await voteProposal(p.id, { [o.id]: v }); }
        catch (er) {
          if (before == null) delete o.votes[S.user.id]; else o.votes[S.user.id] = before;
          toast(er.message);
          box.replaceWith(voteButtons(p, o));
        }
      },
    }, MARK[v], h('small', WORD[v]))));
}

export function openProposal(id) {
  openSheet((api) => {
    const body = h('div.sheet-body');
    const draw = () => {
      const p = S.proposals.find((x) => x.id === id);
      if (!p) { fill(body, h('p.muted', 'この提案はもう見られません。')); return; }
      const mine = p.owner === S.user.id;
      const open = p.status === 'open';
      const count = (o, v) => Object.values(o.votes).filter((x) => x === v).length;
      const score = (o) => count(o, 2) * 100 - count(o, 0) * 10 + count(o, 1);
      const answered = p.options.some((o) => Object.keys(o.votes).length > 1);
      const best = answered ? Math.max(...p.options.map(score)) : null;
      ensureRange(day0(new Date(p.options[0].start)), addDays(new Date(p.options.at(-1).end), 1));
      const waiting = p.members.filter((m) => p.options.some((o) => o.votes[m.id] == null));
      fill(body,
        h('p.owner', dot(p.owner), mine ? '自分の提案' : `${memberName(p, p.owner)}さんからの提案`),
        h('h2.detail-title', { '--c': colorOf(p.owner) }, p.title),
        p.place ? h('p.detail-line', icon('pin', 18), p.place) : null,
        p.memo ? h('p.detail-memo', p.memo) : null,
        open ? null : h('p.prop-state', statusLine(p)),
        h('ul.opts', p.options.map((o) => {
          const occ = asOcc(p, o);
          const all = p.members.every((m) => o.votes[m.id] === 2);
          const clash = open && !(o.votes[S.user.id] === 0)
            ? occurrencesIn(occ.start, new Date(Math.max(+occ.end, +occ.start + 1))).filter((x) => involved(x, S.user.id)) : [];
          return h('li.opt' + (p.decided === o.id ? '.chosen' : ''),
            h('div.opt-head', h('b', mdw(occ.start)), h('span', timeLabel(occ)),
              all ? h('em.tag.ok', '全員○') : open && best !== null && score(o) === best ? h('em.tag', 'いちばん集まる') : null),
            clash.length ? h('p.clash', `自分の予定：${clash.map((x) => `${x.ev.title ?? '予定あり'} ${timeLabel(x, occ.start)}`).join('、')}`) : null,
            open ? voteButtons(p, o) : null,
            h('p.voters', [2, 1, 0].map((v) => {
              const who = p.members.filter((m) => o.votes[m.id] === v);
              return who.length ? h('span', h('b', MARK[v]), who.map((m) => memberName(p, m.id)).join('、')) : null;
            })),
            mine && open && occ.end > new Date() ? h('button.btn.small' + (all ? '.primary' : ''), { type: 'button', onclick: async (e) => {
              const btn = e.currentTarget;
              if (!await ask({ title: `${mdw(occ.start)} ${timeLabel(occ)} に決めますか？`, body: waiting.length ? `まだ返事のない人が${waiting.length}人います。決めると、全員のカレンダーに予定が入ります。` : '決めると、全員のカレンダーに予定が入ります。', ok: '決める' })) return;
              busy(btn, true, '登録中…');
              try { await decideProposal(p.id, o.id); toast('予定に入れました'); api.close(); } catch (er) { toast(er.message); busy(btn, false); }
            } }, 'この日に決める') : null);
        })),
        open && waiting.length ? h('p.muted', `返事待ち：${waiting.map((m) => memberName(p, m.id)).join('、')}`) : null,
        mine && open ? h('div.danger-zone', h('button.btn.ghost.danger-text', { type: 'button', onclick: async () => {
          if (await ask({ title: 'この提案を取り消しますか？', body: '友だちにも取り消したことが伝わります。', ok: '取り消す', cancel: 'もどる', danger: true })) {
            await cancelProposal(p.id).then(() => { toast('取り消しました'); api.close(); }).catch((e) => toast(e.message));
          }
        } }, '提案を取り消す')) : null);
    };
    draw();
    api.onclose = subscribe(draw);
    return [sheetHead('', api), body];
  }, { label: '提案' });
}

export function openProposer({ date = null, title = '', group = null, slot = null } = {}) {
  const friends = people().filter((id) => S.friends.includes(id));
  if (!friends.length && !S.groups.length) { toast('先に友だちを追加してください'); return; }
  const TIMES = { am: ['09:00', '12:00'], pm: ['13:00', '17:00'], ev: ['18:00', '21:00'] };
  const mk = (d, k = 'ev') => ({ d: ymd(d), st: TIMES[k][0], et: TIMES[k][1], allDay: false });
  const f = { users: new Set(), group, opts: date ? [mk(date, slot || 'ev')] : [] };
  openSheet((api) => {
    const titleIn = h('input.title-in', { type: 'text', maxlength: 60, value: title, placeholder: 'なにをする？', 'aria-label': 'なにをする？', autocomplete: 'off' });
    const placeIn = h('input.field', { type: 'text', maxlength: 60, placeholder: '場所', 'aria-label': '場所' });
    const memoIn = h('textarea.field', { rows: 2, maxlength: 500, placeholder: 'メモ', 'aria-label': 'メモ' });
    const who = h('div.share-box'), optBox = h('div'), hint = h('div');
    const err = h('p.form-err', { role: 'alert' });
    const send = h('button.btn.primary.grow', { type: 'submit' }, '提案を送る');
    const targets = () => (f.group ? S.groups.find((g) => g.id === f.group)?.members || [] : [S.user.id, ...f.users]);

    const drawWho = () => {
      fill(who, h('h3.sec', 'だれに送る？'),
        S.groups.length ? h('div.chips', h('span.chips-lbl', 'グループ'), S.groups.map((g) => h('button.chip' + (f.group === g.id ? '.on' : ''), {
          type: 'button', 'aria-pressed': String(f.group === g.id), onclick: () => { f.group = f.group === g.id ? null : g.id; f.users.clear(); drawWho(); },
        }, swatch(g.color), g.name))) : null,
        friends.length ? h('div.chips', h('span.chips-lbl', '友だち'), friends.map((id) => h('button.chip' + (f.users.has(id) ? '.on' : ''), {
          type: 'button', 'aria-pressed': String(f.users.has(id)), onclick: () => { f.group = null; f.users.has(id) ? f.users.delete(id) : f.users.add(id); drawWho(); },
        }, dot(id), nameOf(id)))) : null);
      drawHint();
    };
    const drawHint = () => {
      const ids = targets();
      if (ids.length < 2) { fill(hint); return; }
      const hits = freeDays(ids, day0(new Date()), 6);
      fill(hint, hits.length ? h('div.chips.free-hint', h('span.chips-lbl', '全員が空いていそうな日（押すと候補に入ります）'), hits.map(({ d, ok }) => {
        const wk = d.getDay() === 0 || d.getDay() === 6;
        const i = wk && ok[1] ? 1 : ok[2] ? 2 : ok.indexOf(true);
        return h('button.chip', { type: 'button', onclick: () => {
          const n = mk(d, SLOTS[i].key);
          if (f.opts.length < 10 && !f.opts.some((x) => x.d === n.d && x.st === n.st)) f.opts.push(n);
          drawOpts();
        } }, mdw(d), h('small', SLOTS[i].label));
      })) : null);
    };
    const drawOpts = () => fill(optBox,
      h('h3.sec', '候補の日', h('small', '10個まで')),
      f.opts.map((o, i) => h('div.opt-edit',
        pickerField('date', o.d, (v) => { o.d = v; drawOpts(); }, `候補${i + 1}の日`),
        o.allDay ? null : [pickerField('time', o.st, (v) => { o.st = v; drawOpts(); }, '開始時刻'), pickerField('time', o.et, (v) => { o.et = v; drawOpts(); }, '終了時刻')],
        h('button.chip' + (o.allDay ? '.on' : ''), { type: 'button', 'aria-pressed': String(o.allDay), onclick: () => { o.allDay = !o.allDay; drawOpts(); } }, '終日'),
        h('button.icon-btn.small', { type: 'button', 'aria-label': 'この候補を消す', onclick: () => { f.opts.splice(i, 1); drawOpts(); } }, icon('x', 18)))),
      f.opts.length < 10 ? h('button.btn.small', { type: 'button', onclick: () => {
        const last = f.opts.at(-1);
        f.opts.push(last ? { ...last, d: ymd(addDays(fromYmd(last.d), 1)) } : mk(addDays(day0(new Date()), 1)));
        drawOpts();
      } }, icon('plus', 16), '日を増やす') : null);

    drawWho(); drawOpts();
    const form = h('form.sheet-body.editor', { onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      const t = titleIn.value.trim();
      if (!t) { err.textContent = 'なにをするか入れてください'; titleIn.focus(); return; }
      if (targets().length < 2) { err.textContent = '送る相手を選んでください'; return; }
      if (!f.opts.length) { err.textContent = '候補の日を1つ以上入れてください'; return; }
      const options = f.opts.map((o) => {
        const s = o.allDay ? fromYmd(o.d) : at(o.d, o.st);
        let en = o.allDay ? addDays(s, 1) : at(o.d, o.et);
        if (en < s) en = addDays(en, 1);
        return { start_at: s.toISOString(), end_at: en.toISOString(), all_day: o.allDay, end: en };
      });
      if (options.some((o) => o.end <= new Date())) { err.textContent = '過ぎた日が候補に入っています'; return; }
      if (new Set(options.map((o) => o.start_at + o.end_at)).size < options.length) { err.textContent = '同じ候補が2つあります'; return; }
      busy(send, true, '送信中…');
      try {
        await createProposal({ title: t, place: placeIn.value, memo: memoIn.value, group_id: f.group, users: [...f.users], options: options.map(({ end, ...o }) => o) });
        toast('提案を送りました');
        api.close();
      } catch (er) { err.textContent = er.message; busy(send, false); }
    } },
      titleIn, h('section.blk', who), h('section.blk', optBox, hint), h('section.blk.more-fields', placeIn, memoIn), err,
      h('div.sheet-foot', send));
    if (!title) setTimeout(() => titleIn.focus(), 260);
    return [sheetHead('友だちに提案', api), form];
  }, { cls: 'tall', label: '友だちに提案' });
}
