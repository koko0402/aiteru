import { h, icon } from '../lib/dom.js';
import { WD, addDays, day0, sameDay, startOfWeek, dayKind, covers, hm, holidayName } from '../lib/dates.js';
import { prefs, visiblePeople, occurrencesIn, ensureRange, nameOf } from '../store.js';
import { dot, titleOf, holidayOccs, paint } from './shared.js';
import { proposalOccs, openProposal } from './proposals.js';
import { openDay, openOcc } from './sheets.js';
import { openEditor } from './editor.js';

const HOUR = 46;
let top = 8 * HOUR - 10;

// 今年のあいだは年を出さない
export const yearLabel = (y) => (y === new Date().getFullYear() ? null : h('small', `${y}年`));

export function timelineTitle(cur) {
  if (prefs.calView === 'day') return [yearLabel(cur.getFullYear()), `${cur.getMonth() + 1}月${cur.getDate()}日`, h('small', `(${WD[cur.getDay()]})`)];
  const a = startOfWeek(cur, prefs.weekStart), b = addDays(a, 6);
  return [yearLabel(b.getFullYear()), a.getMonth() === b.getMonth() ? `${a.getMonth() + 1}月` : `${a.getMonth() + 1}月 – ${b.getMonth() + 1}月`, null];
}

export function renderTimeline(main, cur, move) {
  const dayView = prefs.calView === 'day';
  const first = dayView ? day0(cur) : startOfWeek(cur, prefs.weekStart);
  const last = addDays(first, dayView ? 1 : 7);
  const now = new Date();
  ensureRange(addDays(first, -14), addDays(last, 14));
  const ids = visiblePeople();
  const occ = [...holidayOccs(first, last), ...occurrencesIn(first, last, new Set(ids)), ...proposalOccs(first, last)];
  const cols = dayView ? ids.map((id) => ({ d: first, id })) : Array.from({ length: 7 }, (_, i) => ({ d: addDays(first, i) }));
  const inCol = (o, c) => covers(o, c.d) && (!c.id || o.ev.owner === c.id || (o.ev.holiday && c.id === ids[0]));
  const isLong = (o) => o.ev.allDay || o.end - o.start >= 864e5;
  const cls = (o) => (o.ev.title == null ? '.busy' : '') + (o.ev.tentative ? '.tent' : '') + (o.ev.proposal ? '.prop' : '');
  const open = (o) => (o.ev.holiday ? openDay(o.start) : o.ev.proposal ? openProposal(o.ev.proposal.id) : openOcc(o));
  if (!cols.length) { main.append(h('div.empty', h('p', '表示する人がいません。上で人を選んでください。'))); return; }

  const head = h('div.tl-head', h('span'), cols.map((c) => (dayView
    ? h('span.tl-h', h('span.who', dot(c.id), nameOf(c.id)))
    : h('button.tl-h' + (dayKind(c.d) ? '.' + dayKind(c.d) : '') + (sameDay(c.d, now) ? '.today' : ''), {
      type: 'button', 'aria-label': `${c.d.getMonth() + 1}月${c.d.getDate()}日 ${holidayName(c.d)}`, onclick: () => openDay(c.d),
    }, h('small', WD[c.d.getDay()]), h('b', String(c.d.getDate()))))));
  const long = occ.filter(isLong);
  const allday = long.length ? h('div.tl-all', h('span', '終日'), cols.map((c) => h('div', long.filter((o) => inCol(o, c)).map((o) =>
    h('button.tl-chip' + cls(o), { type: 'button', ...paint(o.ev), onclick: () => open(o) }, titleOf(o.ev)))))) : null;

  const grid = h('div.tl-grid', { style: { height: `${24 * HOUR}px` } },
    h('div.tl-hours', Array.from({ length: 23 }, (_, i) => h('span', { style: { top: `${(i + 1) * HOUR}px` } }, `${i + 1}:00`))),
    cols.map((c) => {
      const box = h('div.tl-col' + (sameDay(c.d, now) ? '.today' : ''), { onclick: (e) => {
        if (e.target !== box) return;
        openEditor({ date: c.d, hour: Math.min(23, Math.floor((e.clientY - box.getBoundingClientRect().top) / HOUR)) });
      } });
      const base = +c.d;
      const items = occ.filter((o) => !isLong(o) && inCol(o, c)).map((o) => {
        const a = Math.max(0, (o.start - base) / 36e5), b = Math.min(24, (o.end - base) / 36e5);
        return { o, a, b: Math.max(b, a + 0.5) };
      }).sort((x, y) => x.a - y.a || y.b - x.b);
      // 重なる予定は横に並べる
      let group = [], end = -1;
      const flush = () => { const n = Math.max(0, ...group.map((g) => g.lane + 1)); group.forEach((g) => (g.n = n)); group = []; };
      for (const it of items) {
        if (it.a >= end) { flush(); end = -1; }
        it.lane = 0;
        while (group.some((g) => g.lane === it.lane && g.b > it.a)) it.lane++;
        group.push(it); end = Math.max(end, it.b);
      }
      flush();
      for (const it of items) {
        box.append(h('button.tl-ev' + cls(it.o) + (!dayView && it.n > 1 ? '.thin' : ''), {
          type: 'button', ...paint(it.o.ev), 'aria-label': `${nameOf(it.o.ev.owner)} ${hm(it.o.start)} ${titleOf(it.o.ev)}`, onclick: () => open(it.o),
          style: { top: `${it.a * HOUR}px`, height: `${Math.max(20, (it.b - it.a) * HOUR - 2)}px`, left: `${it.lane / it.n * 100}%`, width: `calc(${100 / it.n}% - 2px)` },
        }, h('b', titleOf(it.o.ev)), h('small', hm(it.o.start))));
      }
      if (sameDay(c.d, now)) box.append(h('i.tl-now', { style: { top: `${(now.getHours() + now.getMinutes() / 60) * HOUR}px` } }));
      return box;
    }));
  const scroll = h('div.tl-scroll', head, allday, grid);
  const wrap = h('div.tl' + (dayView ? '.by-person' : ''), { '--n': cols.length }, scroll);
  scroll.addEventListener('scroll', () => { top = scroll.scrollTop; }, { passive: true });
  let sx = 0, sy = 0, sl = 0;
  scroll.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; sl = scroll.scrollLeft; }, { passive: true });
  scroll.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.8 && scroll.scrollLeft === sl) move(dx < 0 ? 1 : -1);
  }, { passive: true });
  main.append(wrap);
  scroll.scrollTop = top;
}
