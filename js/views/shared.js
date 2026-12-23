import { h, icon } from '../lib/dom.js';
import { addDays, holidayName } from '../lib/dates.js';
import { S, prefs, savePrefs, people, visiblePeople, nameOf, colorOf } from '../store.js';

export const dot = (id, cls = '') => h('i.dot' + (cls ? '.' + cls : ''), { '--c': colorOf(id), 'aria-hidden': 'true' });
export const swatch = (color) => h('i.swatch', { '--c': color, 'aria-hidden': 'true' });

// Row of chips that decides whose plans are drawn.
export function filterBar() {
  const all = people();
  const vis = new Set(visiblePeople());
  const bar = h('div.filter', { role: 'toolbar', 'aria-label': '表示する人' });
  if (all.length <= 1 && !S.groups.length) {
    bar.append(h('a.chip.hint', { href: '#/friends' }, icon('plus', 16), '友だちを追加すると、ここに並びます'));
    return bar;
  }
  const everyone = !prefs.group && prefs.hidden.length === 0;
  bar.append(h('button.chip' + (everyone ? '.on' : ''), {
    type: 'button',
    'aria-pressed': String(everyone),
    onclick: () => { prefs.group = null; prefs.hidden = []; savePrefs(); },
  }, '全員'));
  for (const g of S.groups) {
    const on = prefs.group === g.id;
    bar.append(h('button.chip.group' + (on ? '.on' : ''), {
      type: 'button',
      'aria-pressed': String(on),
      onclick: () => { prefs.group = on ? null : g.id; savePrefs(); },
    }, swatch(g.color), g.name));
  }
  bar.append(h('span.chip-sep', { 'aria-hidden': 'true' }));
  for (const id of all) {
    const on = vis.has(id);
    const chip = h('button.chip.person' + (on ? '' : '.off'), {
      type: 'button',
      'aria-pressed': String(on),
      title: '長押しでこの人だけ',
    }, dot(id), nameOf(id));
    let timer = null, held = false;
    chip.addEventListener('pointerdown', () => {
      held = false;
      timer = setTimeout(() => {
        held = true;
        prefs.group = null;
        prefs.hidden = all.filter((x) => x !== id);
        savePrefs();
      }, 480);
    });
    const cancel = () => clearTimeout(timer);
    chip.addEventListener('pointerup', cancel);
    chip.addEventListener('pointerleave', cancel);
    chip.addEventListener('contextmenu', (e) => e.preventDefault());
    chip.addEventListener('click', () => {
      if (held) return;
      if (prefs.group) {
        prefs.hidden = all.filter((x) => !vis.has(x));
        prefs.group = null;
      }
      prefs.hidden = on ? [...prefs.hidden, id] : prefs.hidden.filter((x) => x !== id);
      savePrefs();
    });
    bar.append(chip);
  }
  return bar;
}

// 塗りつぶした帯の上の文字色。明るい色のときだけ黒くする
export function inkOn(hex) {
  const l = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2] + 0.05) < 3 ? '#1e1f23' : '#fff';
}

// 祝日も予定と同じ帯で出す
export const HOLIDAY = '#1e7f4c';
export function holidayOccs(from, to) {
  const out = [];
  for (let d = from; d < to; d = addDays(d, 1)) {
    const name = holidayName(d);
    if (name) out.push({ ev: { id: name, owner: null, title: name, allDay: true, holiday: true }, start: d, end: addDays(d, 1) });
  }
  return out;
}
export const paint = (ev) => {
  const c = ev.holiday ? HOLIDAY : colorOf(ev.owner);
  return { '--c': c, '--on': inkOn(c) };
};

export function titleOf(ev) {
  return ev.title ?? '予定あり';
}

export function emptyNote(text, action) {
  return h('div.empty', h('p', text), action);
}
