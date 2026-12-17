export const WD = ['日', '月', '火', '水', '木', '金', '土'];
const DAY = 864e5;

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const daysBetween = (a, b) => Math.round((day0(b) - day0(a)) / DAY);
export const startOfWeek = (d, weekStart) => addDays(day0(d), -((d.getDay() - weekStart + 7) % 7));
export const hm = (d) => `${d.getHours()}:${pad(d.getMinutes())}`;
export const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const mdw = (d) => `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
export const longDate = (d) => `${d.getMonth() + 1}月${d.getDate()}日`;
export const at = (dateStr, timeStr) => { const d = fromYmd(dateStr); const [h, m] = timeStr.split(':').map(Number); d.setHours(h, m, 0, 0); return d; };

export function monthWeeks(y, m, weekStart) {
  let s = startOfWeek(new Date(y, m, 1), weekStart);
  const weeks = [];
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(s, i)));
    s = addDays(s, 7);
  } while (s.getMonth() === m);
  return weeks;
}

// ── Japanese public holidays (rules in force since 2020) ──
const holidayCache = new Map();
export function holidaysOf(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const map = new Map();
  const set = (m, d, name) => map.set(ymd(new Date(year, m - 1, d)), name);
  const monday = (m, n) => { const first = new Date(year, m - 1, 1).getDay(); return 1 + ((8 - first) % 7) + (n - 1) * 7; };
  const k = year - 1980;
  set(1, 1, '元日');
  set(1, monday(1, 2), '成人の日');
  set(2, 11, '建国記念の日');
  set(2, 23, '天皇誕生日');
  set(3, Math.floor(20.8431 + 0.242194 * k - Math.floor(k / 4)), '春分の日');
  set(4, 29, '昭和の日');
  set(5, 3, '憲法記念日');
  set(5, 4, 'みどりの日');
  set(5, 5, 'こどもの日');
  set(7, monday(7, 3), '海の日');
  set(8, 11, '山の日');
  set(9, monday(9, 3), '敬老の日');
  set(9, Math.floor(23.2488 + 0.242194 * k - Math.floor(k / 4)), '秋分の日');
  set(10, monday(10, 2), 'スポーツの日');
  set(11, 3, '文化の日');
  set(11, 23, '勤労感謝の日');
  // 国民の休日: a weekday squeezed between two holidays
  for (const key of [...map.keys()]) {
    const d = fromYmd(key), mid = addDays(d, 1), after = addDays(d, 2);
    if (!map.has(ymd(mid)) && map.has(ymd(after)) && mid.getDay() !== 0) map.set(ymd(mid), '国民の休日');
  }
  // 振替休日: a holiday on Sunday moves to the next non-holiday
  for (const key of [...map.keys()]) {
    const d = fromYmd(key);
    if (d.getDay() !== 0) continue;
    let n = addDays(d, 1);
    while (map.has(ymd(n))) n = addDays(n, 1);
    map.set(ymd(n), '振替休日');
  }
  holidayCache.set(year, map);
  return map;
}
export const holidayName = (d) => holidaysOf(d.getFullYear()).get(ymd(d)) || '';
export const dayKind = (d) => (d.getDay() === 0 || holidayName(d) ? 'sun' : d.getDay() === 6 ? 'sat' : '');

// ── repeating events → concrete occurrences ──
export function expand(ev, from, to) {
  const out = [];
  const dur = ev.end - ev.start;
  const push = (s) => {
    const e = new Date(s.getTime() + dur);
    if (s < to && (e > from || (dur === 0 && s >= from))) out.push({ ev, start: s, end: e, key: `${ev.id}@${ymd(s)}` });
  };
  if (!ev.repeatWeeks) { push(ev.start); return out; }
  const step = 7 * ev.repeatWeeks;
  const until = ev.repeatUntil ? addDays(fromYmd(ev.repeatUntil), 1) : null;
  let k = Math.max(0, Math.floor((from - ev.start - dur) / (step * DAY)));
  for (let guard = 0; guard < 600; guard++, k++) {
    const s = addDays(ev.start, k * step);
    if (s >= to || (until && s >= until)) break;
    if (!ev.exdates.includes(ymd(s))) push(s);
  }
  return out;
}

export const lastDay = (o) => day0(o.end > o.start ? new Date(o.end - 1) : o.start);

export function covers(o, d) {
  const a = day0(d), b = addDays(a, 1);
  return o.start < b && (o.end > a || (o.end - o.start === 0 && o.start >= a));
}

// Three blocks of a day, as people talk about free time
export const SLOTS = [
  { key: 'am', label: '朝', from: 5, to: 12 },
  { key: 'pm', label: '昼', from: 12, to: 17 },
  { key: 'ev', label: '夜', from: 17, to: 24 },
];

export function slotBusy(o, d, slot) {
  if (o.ev.allDay) return covers(o, d);
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate(), slot.from);
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), slot.to);
  return o.start < b && (o.end > a || (o.end - o.start === 0 && o.start >= a));
}

export function timeLabel(o, onDay) {
  if (o.ev.allDay) {
    const last = lastDay(o);
    return onDay || sameDay(o.start, last) ? '終日' : `終日 〜${mdw(last)}`;
  }
  if (o.end - o.start === 0) return hm(o.start);
  const endsAtMidnight = o.end.getHours() === 0 && o.end.getMinutes() === 0;
  const lastD = lastDay(o);
  const endText = endsAtMidnight ? '24:00' : hm(o.end);
  if (sameDay(o.start, lastD)) return `${hm(o.start)} – ${endText}`;
  if (!onDay) return `${hm(o.start)} – ${mdw(lastD)} ${endText}`;
  if (sameDay(onDay, o.start)) return `${hm(o.start)} –`;
  if (sameDay(onDay, lastD)) return `– ${endText}`;
  return '終日';
}

// "18時 カラオケ", "18:00-21:00 部活", "カラオケ 18-21時", "午後7時から" → times + the rest of the title
export function parseTimeInTitle(text) {
  const T = '(\\d{1,2})(?:[:：](\\d{2})|時(?!間)(?:(\\d{1,2})分|(半))?)';
  const SEP = '\\s*(?:-|~|〜|～|ー|−|–|から)\\s*';
  const OPEN = '(?:\\s*(?:〜|~|～|から))?';
  const hmOf = (h, m, m2, half) => {
    const H = Number(h), M = m != null ? Number(m) : m2 != null ? Number(m2) : half ? 30 : 0;
    return H <= 24 && M < 60 ? [H, M] : null;
  };
  const patterns = [
    // 18-21時
    [new RegExp(`(?<![\\d/:：])(\\d{1,2})${SEP}${T}(?:まで)?`), (m) => [hmOf(m[1]), hmOf(m[2], m[3], m[4], m[5])]],
    // 18時, 18:00, 18時〜21時, 18:00-21:00, 19時半から
    [new RegExp(`${T}(?:${SEP}${T}(?:まで)?)?${OPEN}`), (m) => [hmOf(m[1], m[2], m[3], m[4]), m[5] != null ? hmOf(m[5], m[6], m[7], m[8]) : null]],
    // 17-22 (bare numbers, only when it clearly reads as hours)
    [/(?<![\d/:：])(\d{1,2})\s*[-~〜～]\s*(\d{1,2})(?![\d/:：時年月日組])/, (m) => {
      const a = Number(m[1]), b = Number(m[2]);
      return a >= 5 && b <= 24 && b > a ? [[a, 0], [b, 0]] : [null, null];
    }],
  ];
  for (const [re, read] of patterns) {
    const m = text.match(re);
    if (!m) continue;
    let [s, e] = read(m);
    if (!s) continue;
    let before = text.slice(0, m.index);
    const pm = /(午後|夜)\s*$/.exec(before);
    if (pm) {
      if (s[0] < 12) s = [s[0] + 12, s[1]];
      if (e && e[0] < 12) e = [e[0] + 12, e[1]];
      before = before.slice(0, pm.index);
    } else {
      before = before.replace(/(午前)\s*$/, '');
    }
    if (e && (e[0] * 60 + e[1]) <= (s[0] * 60 + s[1]) && e[0] < 12 && s[0] >= 12) e = [e[0] + 12, e[1]];
    const fmt = (x) => `${pad(x[0] % 24)}:${pad(x[1])}`;
    const rest = (before + ' ' + text.slice(m.index + m[0].length))
      .replace(/\s+/g, ' ').replace(/^[\s、,。]+|[\s、,。]+$/g, '').replace(/^(から|〜)\s*/, '');
    return { start: fmt(s), end: e ? fmt(e) : null, rest };
  }
  return null;
}
