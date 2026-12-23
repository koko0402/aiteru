import { h, icon, PEN_RING } from '../lib/dom.js';
import { WD, addDays, day0, sameDay, monthWeeks, holidayName, dayKind, lastDay, daysBetween, hm } from '../lib/dates.js';
import { S, prefs, savePrefs, visiblePeople, occurrencesIn, ensureRange, colorOf } from '../store.js';
import { filterBar, titleOf } from './shared.js';
import { openDay } from './sheets.js';
import { proposalOccs, proposalStrip } from './proposals.js';
import { bell } from './notices.js';
import { renderTimeline, timelineTitle } from './timeline.js';

const HEAD = 23;   // room for the date number
const LANE = 18;   // one row of plans
const now0 = new Date();
let cur = { y: now0.getFullYear(), m: now0.getMonth() };
let curDay = day0(now0); // 週・日表示で見ている日
let laneCap = Math.max(2, Math.floor(((window.innerHeight - 230) / 6 - HEAD) / LANE));
let wide = window.innerWidth > 720;
let slide = '';
let ro = null;

export function goMonth(delta) {
  const d = new Date(cur.y, cur.m + delta, 1);
  cur = { y: d.getFullYear(), m: d.getMonth() };
  slide = delta > 0 ? 'from-right' : delta < 0 ? 'from-left' : '';
}
export function showMonthOf(d) {
  cur = { y: d.getFullYear(), m: d.getMonth() };
  curDay = day0(d);
  slide = '';
}
export function goToday() {
  const t = new Date();
  slide = t.getFullYear() * 12 + t.getMonth() > cur.y * 12 + cur.m ? 'from-right' : t.getFullYear() * 12 + t.getMonth() < cur.y * 12 + cur.m ? 'from-left' : '';
  cur = { y: t.getFullYear(), m: t.getMonth() };
}
export const shownMonth = () => ({ ...cur });

const VIEWS = [['month', '月'], ['week', '週'], ['day', '日']];
function setView(v) {
  if (v !== 'month' && prefs.calView === 'month') {
    const t = new Date();
    curDay = cur.y === t.getFullYear() && cur.m === t.getMonth() ? day0(t) : new Date(cur.y, cur.m, 1);
  } else if (v === 'month') { cur = { y: curDay.getFullYear(), m: curDay.getMonth() }; slide = ''; }
  prefs.calView = v;
  savePrefs();
}
function bar() {
  return h('div.cal-bar',
    h('div.seg.compact.view-seg', { role: 'radiogroup', 'aria-label': '表示の切りかえ' }, VIEWS.map(([v, l]) => h('button' + (prefs.calView === v ? '.on' : ''), {
      type: 'button', role: 'radio', 'aria-checked': String(prefs.calView === v), onclick: () => setView(v),
    }, l))), filterBar());
}

function renderSpan(main, rerender) {
  const step = prefs.calView === 'day' ? 1 : 7;
  const move = (n) => { curDay = addDays(curDay, n * step); rerender(); };
  const [year, big, rest] = timelineTitle(curDay);
  const unit = step === 1 ? '日' : '週';
  main.append(h('header.view-head.cal-head',
    h('h1.month-title', { 'aria-live': 'polite' }, h('span.year', year), h('span.mon', h('b', big), rest)),
    h('div.head-actions', bell(),
      h('button.btn.small.ghost', { type: 'button', onclick: () => { curDay = day0(new Date()); rerender(); } }, '今日'),
      h('button.icon-btn', { type: 'button', 'aria-label': `前の${unit}`, onclick: () => move(-1) }, icon('left')),
      h('button.icon-btn', { type: 'button', 'aria-label': `次の${unit}`, onclick: () => move(1) }, icon('right')))),
  bar());
  const strip = proposalStrip();
  if (strip) main.append(strip);
  renderTimeline(main, curDay, move);
}

export function renderMonth(main, rerender) {
  if (prefs.calView !== 'month') { ro?.disconnect(); renderSpan(main, rerender); return; }
  const today = new Date();
  const weeks = monthWeeks(cur.y, cur.m, prefs.weekStart);
  const from = weeks[0][0];
  const to = addDays(weeks[weeks.length - 1][6], 1);
  ensureRange(addDays(from, -35), addDays(to, 42));
  const owners = new Set(visiblePeople());
  const occ = [...occurrencesIn(from, to, owners), ...proposalOccs(from, to)];
  const isThisMonth = cur.y === today.getFullYear() && cur.m === today.getMonth();

  const head = h('header.view-head.cal-head',
    h('h1.month-title', { 'aria-live': 'polite' },
      h('span.year', `${cur.y}`),
      h('span.mon', h('b', `${cur.m + 1}`), '月')),
    h('div.head-actions', bell(),
      h('button.btn.small.ghost' + (isThisMonth ? '.muted' : ''), { type: 'button', onclick: () => { goToday(); rerender(); } }, '今日'),
      h('button.icon-btn', { type: 'button', 'aria-label': '前の月', onclick: () => { goMonth(-1); rerender(); } }, icon('left')),
      h('button.icon-btn', { type: 'button', 'aria-label': '次の月', onclick: () => { goMonth(1); rerender(); } }, icon('right'))));

  const weekdays = h('div.weekdays', { 'aria-hidden': 'true' },
    Array.from({ length: 7 }, (_, i) => {
      const wd = (prefs.weekStart + i) % 7;
      return h('span' + (wd === 0 ? '.sun' : wd === 6 ? '.sat' : ''), WD[wd]);
    }));

  const grid = h('div.weeks' + (wide ? '.wide' : '') + (slide ? '.' + slide : ''), { style: { '--rows': weeks.length } });
  slide = '';
  for (const week of weeks) grid.append(renderWeek(week, occ, today));

  // swipe left/right to change month
  let sx = 0, sy = 0, st = 0;
  grid.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now(); }, { passive: true });
  grid.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && Date.now() - st < 600) {
      goMonth(dx < 0 ? 1 : -1);
      rerender();
    }
  }, { passive: true });

  ro?.disconnect();
  ro = new ResizeObserver(() => {
    const rowH = grid.clientHeight / weeks.length;
    const cap = Math.max(1, Math.floor((rowH - HEAD - 3) / LANE));
    const w = grid.clientWidth / 7 > 96;
    if (cap !== laneCap || w !== wide) { laneCap = cap; wide = w; rerender(); }
  });
  ro.observe(grid);

  main.append(...[head, bar(), proposalStrip(), weekdays, grid].filter(Boolean));
}

function renderWeek(week, occ, today) {
  const ws = week[0], we = addDays(ws, 7);
  const row = h('div.week');
  for (const d of week) {
    const hol = holidayName(d);
    const isToday = sameDay(d, today);
    row.append(h('button.day' + (dayKind(d) ? '.' + dayKind(d) : '') + (d.getMonth() !== cur.m ? '.out' : '') + (isToday ? '.today' : '') + (d < day0(today) ? '.past' : ''), {
      type: 'button',
      'aria-label': `${d.getMonth() + 1}月${d.getDate()}日 ${WD[d.getDay()]}曜日${hol ? ' ' + hol : ''}`,
      onclick: () => openDay(d),
    },
      h('span.num', isToday ? h('i.ring', { html: PEN_RING }) : null, String(d.getDate())),
      hol ? h('span.hol', hol) : null));
  }

  // lay plans out in lanes; a multi-day plan is one bar across its days
  const segs = [];
  for (const o of occ) {
    if (!(o.start < we && (o.end > ws || (o.end - o.start === 0 && o.start >= ws)))) continue;
    const s = Math.max(0, daysBetween(ws, o.start));
    const e = Math.min(6, daysBetween(ws, lastDay(o)));
    if (e < s) continue;
    segs.push({ o, s, e, span: o.ev.allDay || e > s, cutL: o.start < ws, cutR: lastDay(o) >= we });
  }
  segs.sort((a, b) => a.s - b.s || (b.e - b.s) - (a.e - a.s) || (b.span - a.span) || (a.o.start - b.o.start));
  const lanes = [];
  const perDay = Array(7).fill(0);
  for (const g of segs) {
    for (let i = g.s; i <= g.e; i++) perDay[i]++;
    let lane = 0;
    while (lanes[lane] && lanes[lane].some((x) => !(x.e < g.s || x.s > g.e))) lane++;
    (lanes[lane] ||= []).push(g);
    g.lane = lane;
  }
  const room = perDay.map((n) => (n > laneCap ? laneCap - 1 : laneCap));
  // a bar that is cut on one day frees the last lane on all its days for the "+n" mark
  for (let changed = true; changed;) {
    changed = false;
    for (const g of segs) {
      let minRoom = laneCap;
      for (let i = g.s; i <= g.e; i++) minRoom = Math.min(minRoom, room[i]);
      if (g.lane < minRoom) continue;
      for (let i = g.s; i <= g.e; i++) if (room[i] === laneCap) { room[i] = laneCap - 1; changed = true; }
    }
  }
  const hidden = Array(7).fill(0);
  const layer = h('div.bars', { 'aria-hidden': 'true' });
  for (const g of segs) {
    let fits = true;
    for (let i = g.s; i <= g.e; i++) if (g.lane >= room[i]) fits = false;
    if (!fits) { for (let i = g.s; i <= g.e; i++) hidden[i]++; continue; }
    const ev = g.o.ev;
    const bar = h('div.bar' + (g.span ? '.span' : '.timed') + (ev.title == null ? '.busy' : '') + (ev.tentative ? '.tent' : '') + (ev.proposal ? '.prop' : '') + (g.cutL ? '.cut-l' : '') + (g.cutR ? '.cut-r' : ''), {
      '--c': colorOf(ev.owner),
      '--s': g.s, '--w': g.e - g.s + 1, '--lane': g.lane,
    },
      !g.span ? h('i.pip') : null,
      wide && !g.span ? h('span.t', hm(g.o.start)) : null,
      h('span.label', titleOf(ev)));
    layer.append(bar);
  }
  hidden.forEach((n, i) => {
    if (n > 0) layer.append(h('div.more', { '--s': i, '--lane': laneCap - 1 }, `+${n}`));
  });
  row.append(layer);
  return row;
}
