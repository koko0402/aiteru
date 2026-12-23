import { h, icon } from '../lib/dom.js';
import { WD, addDays, day0, sameDay, startOfWeek, dayKind, mdw, SLOTS, slotBusy, covers } from '../lib/dates.js';
import { S, prefs, visiblePeople, occurrencesIn, ensureRange, nameOf, colorOf, involved } from '../store.js';
import { filterBar, dot } from './shared.js';
import { openDay } from './sheets.js';
import { proposalList, openProposer } from './proposals.js';

let wk = null;
const LOOKAHEAD = 56;

export function renderFree(main, rerender) {
  const today = day0(new Date());
  wk ||= startOfWeek(today, prefs.weekStart);
  if (wk.getDay() !== prefs.weekStart) wk = startOfWeek(wk, prefs.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(wk, i));
  const end = addDays(wk, 7);
  const searchFrom = wk > today ? wk : today;
  ensureRange(wk < today ? wk : today, addDays(searchFrom, LOOKAHEAD));

  const ids = visiblePeople();
  const occ = occurrencesIn(wk, end);
  const thisWeek = sameDay(wk, startOfWeek(today, prefs.weekStart));
  const last = days[6];
  const range = wk.getMonth() === last.getMonth()
    ? `${wk.getMonth() + 1}月${wk.getDate()}日 – ${last.getDate()}日`
    : `${wk.getMonth() + 1}月${wk.getDate()}日 – ${last.getMonth() + 1}月${last.getDate()}日`;

  const head = h('header.view-head',
    h('h1.view-title', h('span.kicker', 'みんなの空き'), h('span.range', range)),
    h('div.head-actions',
      h('button.btn.small.ghost' + (thisWeek ? '.muted' : ''), { type: 'button', onclick: () => { wk = null; rerender(); } }, '今週'),
      h('button.icon-btn', { type: 'button', 'aria-label': '前の週', onclick: () => { wk = addDays(wk, -7); rerender(); } }, icon('left')),
      h('button.icon-btn', { type: 'button', 'aria-label': '次の週', onclick: () => { wk = addDays(wk, 7); rerender(); } }, icon('right'))));

  const body = h('div.free-body');
  main.append(head, filterBar(), body);

  if (!ids.length) {
    body.append(h('div.empty', h('p', '表示する人がいません。上で人を選んでください。')));
    return;
  }

  // grid: people × days, each cell shows 朝・昼・夜
  const grid = h('div.fgrid', { role: 'table', 'aria-label': '空き状況' });
  grid.append(h('div.fcorner', { role: 'columnheader' }, h('span.legend', SLOTS.map((s) => h('b', s.label)))));
  for (const d of days) {
    grid.append(h('div.fday' + (dayKind(d) ? '.' + dayKind(d) : '') + (sameDay(d, today) ? '.today' : ''), { role: 'columnheader' },
      h('b', String(d.getDate())), h('small', WD[d.getDay()])));
  }
  for (const id of ids) {
    grid.append(h('div.fname', { role: 'rowheader' }, dot(id), h('span', nameOf(id))));
    for (const d of days) {
      const mine = occ.filter((o) => involved(o, id) && covers(o, d));
      const firm = mine.filter((o) => !o.ev.tentative);
      const sure = SLOTS.map((s) => firm.some((o) => slotBusy(o, d, s)));
      const busy = SLOTS.map((s) => mine.some((o) => slotBusy(o, d, s)));
      const label = `${nameOf(id)} ${d.getMonth() + 1}/${d.getDate()} ` + SLOTS.map((s, i) => `${s.label}${busy[i] ? '予定あり' : '空き'}`).join('、');
      grid.append(h('button.fcell' + (sameDay(d, today) ? '.today' : '') + (d < today ? '.past' : ''), {
        type: 'button', role: 'cell', 'aria-label': label, '--c': colorOf(id), onclick: () => openDay(d),
      }, SLOTS.map((s, i) => h('i.slot' + (busy[i] ? '.busy' : '') + (busy[i] && !sure[i] ? '.tent' : '')))));
    }
  }
  if (ids.length > 1) {
    grid.append(h('div.fname.all', { role: 'rowheader' }, h('span', '全員')));
    for (const d of days) {
      const ok = freeSlots(d, ids, occ);
      grid.append(h('button.fcell.all' + (sameDay(d, today) ? '.today' : '') + (d < today ? '.past' : ''), {
        type: 'button', role: 'cell', onclick: () => openDay(d),
        'aria-label': `${d.getMonth() + 1}/${d.getDate()} 全員が空いている: ${ok.some(Boolean) ? SLOTS.filter((_, i) => ok[i]).map((s) => s.label).join('・') : 'なし'}`,
      }, SLOTS.map((s, i) => h('i.slot' + (ok[i] ? '.ok' : '')))));
    }
  }
  body.append(h('div.fgrid-wrap', { style: { '--cols': 7 } }, grid));

  if (S.friends.length || S.groups.length) body.append(proposalList());

  // the answer people actually want: when is everyone free next?
  if (ids.length > 1) {
    const hits = freeDays(ids, searchFrom, 6);
    const who = prefs.group ? (S.groups.find((g) => g.id === prefs.group)?.name || '') : `${ids.length}人`;
    body.append(h('section.next-free',
      h('h2', `${who}がそろって空いている日`),
      hits.length
        ? h('ul', hits.map(({ d, ok }) => h('li.free-li',
          h('button.btn.small', { type: 'button', onclick: () => openProposer({ date: d, group: prefs.group, slot: ok[2] ? 'ev' : ok[1] ? 'pm' : 'am' }) }, '提案'),
          h('button.free-row', { type: 'button', onclick: () => openDay(d) },
            h('span.fdate' + (dayKind(d) ? '.' + dayKind(d) : ''), mdw(d)),
            h('span.fslots', ok.every(Boolean) ? h('b', '1日中') : SLOTS.filter((_, k) => ok[k]).map((s) => h('b', s.label))),
            icon('right', 18)))))
        : h('p.muted', `この先${LOOKAHEAD / 7}週間、全員が空いている時間はありません。`),
      h('p.foot', '共有されている予定だけで判定しています。朝 5–12時 / 昼 12–17時 / 夜 17–24時')));
  } else if (!S.friends.length) {
    body.append(h('div.empty',
      h('p', '友だちを追加すると、だれがいつ空いているかが並んで見えます。'),
      h('a.btn.primary', { href: '#/friends' }, '友だちを追加')));
  }
}

// 全員が空いている日を、近い順に
export function freeDays(ids, from, max) {
  const ahead = occurrencesIn(from, addDays(from, LOOKAHEAD));
  const now = new Date();
  const hits = [];
  for (let i = 0; i < LOOKAHEAD && hits.length < max; i++) {
    const d = addDays(from, i);
    const ok = freeSlots(d, ids, ahead).map((v, k) => v && !(sameDay(d, now) && now.getHours() >= SLOTS[k].to - 1));
    if (ok.some(Boolean)) hits.push({ d, ok });
  }
  return hits;
}

function freeSlots(d, ids, occ) {
  const todays = occ.filter((o) => covers(o, d));
  return SLOTS.map((s) => ids.every((id) => !todays.some((o) => involved(o, id) && slotBusy(o, d, s))));
}
