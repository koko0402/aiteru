import { h, fill, icon, openSheet, sheetHead, ask, toast, busy } from '../lib/dom.js';
import { WD, ymd, fromYmd, addDays, day0, sameDay, hhmm, at, parseTimeInTitle, pad } from '../lib/dates.js';
import { S, prefs, savePrefs, saveEvent, deleteEvent, skipDay, endRepeatBefore, nameOf, colorOf, people } from '../store.js';
import { dot, swatch } from './shared.js';
import { openProposer } from './proposals.js';
import { talkBox, historyBox } from './talk.js';

const PRESETS = [
  { label: '朝', st: '09:00', et: '12:00' },
  { label: '昼', st: '12:00', et: '17:00' },
  { label: '夜', st: '18:00', et: '21:00' },
];

const dateText = (s) => { const d = fromYmd(s); return `${d.getMonth() + 1}月${d.getDate()}日(${WD[d.getDay()]})`; };
const minutes = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
const plusMinutes = (t, n) => { let m = (minutes(t) + n) % 1440; if (m < 0) m += 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

function blank(date, hour) {
  const now = new Date();
  const d = day0(date || now);
  let st = '10:00';
  if (sameDay(d, now)) st = `${pad(Math.min(23, now.getHours() + 1))}:00`;
  if (hour != null) st = `${pad(hour)}:00`;
  const et = st === '23:00' ? '23:59' : plusMinutes(st, 60);
  const share = prefs.lastShare || { friends: true, users: [], groups: [], details: true };
  return {
    id: null, title: '', sd: ymd(d), st, ed: ymd(d), et, allDay: false, repeat: 0, until: '',
    shareFriends: !!share.friends && S.friends.length > 0,
    users: new Set((share.users || []).filter((id) => S.friends.includes(id))),
    groups: new Set((share.groups || []).filter((id) => S.groups.some((g) => g.id === id))),
    details: share.details !== false, place: '', memo: '', tentative: false, ask: false,
  };
}

function fromEvent(ev) {
  const f = {
    id: ev.id, title: ev.title || '', allDay: ev.allDay, repeat: ev.repeatWeeks, until: ev.repeatUntil || '',
    shareFriends: ev.shareFriends, users: new Set(ev.users), groups: new Set(ev.groups),
    details: ev.showDetails, place: ev.place, memo: ev.memo, tentative: ev.tentative, ask: ev.askRsvp,
  };
  if (ev.allDay) {
    Object.assign(f, { sd: ymd(ev.start), ed: ymd(addDays(ev.end, -1) < ev.start ? ev.start : addDays(ev.end, -1)), st: '10:00', et: '11:00' });
  } else {
    Object.assign(f, { sd: ymd(ev.start), st: hhmm(ev.start), ed: ymd(ev.end), et: hhmm(ev.end) });
  }
  return f;
}

// A date or time that looks like text but opens the phone's own picker
export function pickerField(type, value, onChange, label) {
  const shown = h('span.pick-text', type === 'date' ? dateText(value) : value);
  const input = h('input.pick-input', { type, value, 'aria-label': label, required: type === 'date' });
  input.addEventListener('change', () => { if (input.value) onChange(input.value); });
  input.addEventListener('click', () => { try { input.showPicker?.(); } catch { /* not supported */ } });
  return h('label.pick.' + type, shown, input);
}

export function openEditor({ ev = null, date = null, occDate = null, hour = null } = {}) {
  const f = ev ? fromEvent(ev) : blank(date, hour);
  let touchedTime = !!ev || hour != null;
  const talk = ev && ev.showDetails && (ev.shareFriends || ev.users.length || ev.groups.length)
    ? talkBox({ ev, start: occDate || ev.start, end: ev.end }) : null;
  let parsed = null;

  openSheet((api) => {
    api.onclose = () => talk?.stop();
    const titleIn = h('input.title-in', {
      type: 'text', maxlength: 60, value: f.title, enterkeyhint: 'done',
      placeholder: 'なにをする？（例: 18時 カラオケ）', 'aria-label': 'タイトル', autocomplete: 'off',
    });
    const readHint = h('p.read-hint', { 'aria-live': 'polite' });
    const when = h('div.when');
    const repeatBox = h('div.repeat-box');
    const shareBox = h('div.share-box');
    const placeIn = h('input.field', { type: 'text', maxlength: 60, value: f.place, placeholder: '場所', 'aria-label': '場所' });
    const memoIn = h('textarea.field', { rows: 2, maxlength: 500, placeholder: 'メモ', 'aria-label': 'メモ' }, f.memo);
    const saveBtn = h('button.btn.primary.grow', { type: 'submit' }, ev ? '保存' : '追加');
    const err = h('p.form-err', { role: 'alert' });

    titleIn.addEventListener('input', () => {
      f.title = titleIn.value;
      parsed = parseTimeInTitle(f.title);
      if (parsed && !touchedTime) {
        f.allDay = false;
        f.st = parsed.start;
        f.et = parsed.end || plusMinutes(parsed.start, 60);
        if (minutes(f.et) <= minutes(f.st) && !parsed.end) f.et = '23:59';
        drawWhen();
      }
      readHint.textContent = parsed && !touchedTime
        ? `時間を読み取りました: ${parsed.start}${parsed.end ? ' – ' + parsed.end : ' から'}（タイトルは「${parsed.rest || '予定'}」になります）`
        : '';
    });

    function drawWhen() {
      const overnight = !f.allDay && f.ed === f.sd && minutes(f.et) < minutes(f.st);
      fill(when, 
        h('div.preset-row', { role: 'group', 'aria-label': '時間帯' },
          h('button.chip' + (f.allDay ? '.on' : ''), { type: 'button', 'aria-pressed': String(f.allDay), onclick: () => { f.allDay = !f.allDay; touchedTime = true; drawWhen(); } }, '終日'),
          PRESETS.map((p) => {
            const on = !f.allDay && f.st === p.st && f.et === p.et;
            return h('button.chip' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), onclick: () => {
              Object.assign(f, { allDay: false, st: p.st, et: p.et, ed: f.sd }); touchedTime = true; drawWhen();
            } }, p.label, h('small', `${Number(p.st.slice(0, 2))}–${Number(p.et.slice(0, 2))}`));
          })),
        h('div.when-row',
          h('span.when-lbl', '開始'),
          pickerField('date', f.sd, (v) => {
            const shift = Math.round((fromYmd(v) - fromYmd(f.sd)) / 864e5);
            f.sd = v; f.ed = ymd(addDays(fromYmd(f.ed), shift));
            if (f.repeat && f.until && f.until < f.sd) f.until = '';
            drawWhen(); drawRepeat();
          }, '開始日'),
          f.allDay ? null : pickerField('time', f.st, (v) => {
            let dur = minutes(f.et) - minutes(f.st) + 1440 * Math.round((fromYmd(f.ed) - fromYmd(f.sd)) / 864e5);
            if (dur < 0) dur += 1440;
            f.st = v;
            const end = at(f.sd, v); end.setMinutes(end.getMinutes() + dur);
            f.ed = ymd(end); f.et = hhmm(end);
            touchedTime = true; readHint.textContent = ''; drawWhen();
          }, '開始時刻')),
        h('div.when-row',
          h('span.when-lbl', '終了'),
          pickerField('date', f.ed, (v) => { f.ed = v < f.sd ? f.sd : v; drawWhen(); }, '終了日'),
          f.allDay ? null : pickerField('time', f.et, (v) => { f.et = v; touchedTime = true; readHint.textContent = ''; drawWhen(); }, '終了時刻'),
          overnight ? h('small.tag', '翌日') : null));
    }

    const kariBox = h('div');
    function drawKari() {
      fill(kariBox, h('div.seg', { role: 'radiogroup', 'aria-label': '確定か仮か' }, [[false, '確定'], [true, '仮']].map(([v, l]) => h('button' + (f.tentative === v ? '.on' : ''), {
        type: 'button', role: 'radio', 'aria-checked': String(f.tentative === v), onclick: () => { f.tentative = v; drawKari(); },
      }, l))), f.tentative ? h('p.muted.small', '点線で表示され、友だちにも仮だと伝わります。') : null);
    }

    function drawRepeat() {
      const opts = [[0, 'なし'], [1, '毎週'], [2, '隔週']];
      fill(repeatBox, 
        h('div.seg', { role: 'radiogroup', 'aria-label': 'くり返し' },
          opts.map(([v, l]) => h('button' + (f.repeat === v ? '.on' : ''), {
            type: 'button', role: 'radio', 'aria-checked': String(f.repeat === v), onclick: () => { f.repeat = v; drawRepeat(); },
          }, l))),
        f.repeat ? h('div.until',
          h('span.when-lbl', 'いつまで'),
          f.until
            ? [pickerField('date', f.until, (v) => { f.until = v < f.sd ? f.sd : v; drawRepeat(); }, '終わりの日'),
              h('button.icon-btn.small', { type: 'button', 'aria-label': '終わりの日を消す', onclick: () => { f.until = ''; drawRepeat(); } }, icon('x', 18))]
            : h('button.chip', { type: 'button', onclick: () => { f.until = ymd(addDays(fromYmd(f.sd), 7 * 12)); drawRepeat(); } }, 'ずっと', h('small', '終わりを決める'))) : null,
        f.repeat && ev ? h('p.muted.small', 'くり返しの予定は、まとめて変更されます。') : null);
    }

    function audience() {
      const ids = new Set();
      if (f.shareFriends) S.friends.forEach((x) => ids.add(x));
      f.users.forEach((x) => ids.add(x));
      for (const g of S.groups) if (f.groups.has(g.id)) g.members.forEach((x) => ids.add(x));
      ids.delete(S.user.id);
      return ids;
    }

    function drawShare() {
      const n = audience().size;
      const friends = people().filter((id) => S.friends.includes(id));
      const onlyMe = !f.users.size && !f.groups.size && (!f.shareFriends || !friends.length);
      fill(shareBox, 
        h('div.sec-row', h('h3.sec', 'だれに見せる？'), h('span.audience', onlyMe ? '自分だけ' : `${n}人に見える`)),
        h('div.chips', { role: 'group', 'aria-label': '共有先' },
          h('button.chip' + (onlyMe ? '.on' : ''), { type: 'button', 'aria-pressed': String(onlyMe), onclick: () => {
            f.shareFriends = false; f.users.clear(); f.groups.clear(); drawShare();
          } }, icon('lock', 15), '自分だけ'),
          friends.length ? h('button.chip' + (f.shareFriends ? '.on' : ''), { type: 'button', 'aria-pressed': String(f.shareFriends), onclick: () => {
            f.shareFriends = !f.shareFriends; drawShare();
          } }, '友だち全員', h('small', String(friends.length))) : null),
        S.groups.length ? h('div.chips', { role: 'group', 'aria-label': 'グループ' },
          h('span.chips-lbl', 'グループ'),
          S.groups.map((g) => {
            const on = f.groups.has(g.id);
            return h('button.chip' + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), onclick: () => {
              on ? f.groups.delete(g.id) : f.groups.add(g.id); drawShare();
            } }, swatch(g.color), g.name);
          })) : null,
        friends.length ? h('div.chips', { role: 'group', 'aria-label': '友だち' },
          h('span.chips-lbl', '友だち'),
          friends.map((id) => {
            const on = f.shareFriends || f.users.has(id);
            return h('button.chip' + (on ? '.on' : '') + (f.shareFriends ? '.implied' : ''), {
              type: 'button', 'aria-pressed': String(on), disabled: f.shareFriends,
              onclick: () => { f.users.has(id) ? f.users.delete(id) : f.users.add(id); drawShare(); },
            }, dot(id), nameOf(id));
          })) : null,
        !friends.length && !S.groups.length ? h('p.muted.small', '友だちを追加すると、ここで共有先を選べます。') : null,
        onlyMe ? null : h('div.seg.details', { role: 'radiogroup', 'aria-label': '見せかた' },
          h('button' + (f.details ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(f.details), onclick: () => { f.details = true; drawShare(); } }, icon('eye', 16), '内容も見せる'),
          h('button' + (!f.details ? '.on' : ''), { type: 'button', role: 'radio', 'aria-checked': String(!f.details), onclick: () => { f.details = false; drawShare(); } }, icon('eyeOff', 16), '「予定あり」だけ')),
        onlyMe || !f.details ? null : h('button.row.switch-row', { type: 'button', role: 'switch', 'aria-checked': String(f.ask), onclick: () => { f.ask = !f.ask; drawShare(); } },
          h('span.grow', '参加・不参加を聞く', h('small.handle', '返事は、この予定が見える人みんなに見えます')), h('i.switch' + (f.ask ? '.on' : ''))));
    }

    drawWhen(); drawKari(); drawRepeat(); drawShare();

    async function onSave(e) {
      e.preventDefault();
      err.textContent = '';
      let title = f.title.trim();
      if (parsed && !touchedTime && parsed.rest) title = parsed.rest;
      if (!title) { err.textContent = 'タイトルを入れてください'; titleIn.focus(); return; }
      let start, end;
      if (f.allDay) {
        start = fromYmd(f.sd);
        end = addDays(fromYmd(f.ed < f.sd ? f.sd : f.ed), 1);
      } else {
        start = at(f.sd, f.st);
        end = at(f.ed, f.et);
        if (end < start && f.ed === f.sd) end = addDays(end, 1);
        if (end < start) { err.textContent = '終了が開始より前になっています'; return; }
      }
      busy(saveBtn, true, '保存中…');
      try {
        await saveEvent({
          id: f.id, title, start_at: start.toISOString(), end_at: end.toISOString(), all_day: f.allDay,
          tentative: f.tentative, ask_rsvp: f.ask && f.details && audience().size > 0,
          show_details: f.details, share_friends: f.shareFriends,
          repeat_weeks: f.repeat, repeat_until: f.repeat && f.until ? f.until : null,
          share_users: f.shareFriends ? [] : [...f.users], share_groups: [...f.groups],
          place: placeIn.value.trim(), memo: memoIn.value.trim(),
        });
        prefs.lastShare = { friends: f.shareFriends, users: [...f.users], groups: [...f.groups], details: f.details };
        savePrefs();
        toast(ev ? '保存しました' : '追加しました');
        api.close();
      } catch (e2) {
        err.textContent = e2.message;
        busy(saveBtn, false);
      }
    }

    async function onDelete() {
      if (ev.repeatWeeks && occDate) {
        const day = ymd(occDate);
        const choice = await chooseRepeatDelete(occDate);
        if (!choice) return;
        try {
          if (choice === 'one') await skipDay(ev, day);
          else if (choice === 'after' && day > ymd(ev.start)) await endRepeatBefore(ev, day);
          else await deleteEvent(ev.id);
          toast('削除しました');
          api.close();
        } catch (e2) { toast(e2.message); }
        return;
      }
      if (await ask({ title: `「${ev.title}」を削除しますか？`, body: '共有している人の画面からも消えます。', ok: '削除', danger: true })) {
        try { await deleteEvent(ev.id); toast('削除しました'); api.close(); } catch (e2) { toast(e2.message); }
      }
    }

    const form = h('form.sheet-body.editor', { onsubmit: onSave },
      h('div.owner-line', { '--c': colorOf(S.user.id) }, dot(S.user.id), ev ? '自分の予定' : '新しい予定',
        !ev && (S.friends.length || S.groups.length) ? h('button.btn.small.to-prop', { type: 'button', onclick: async () => { const t = f.title.trim(); await api.close(); openProposer({ title: t, date: fromYmd(f.sd) }); } }, '友だちに提案') : null),
      titleIn, readHint,
      h('section.blk', when),
      h('section.blk', kariBox),
      h('section.blk', h('h3.sec', icon('repeat', 16), 'くり返し'), repeatBox),
      h('section.blk', shareBox),
      h('section.blk.more-fields', placeIn, memoIn),
      talk?.el, ev ? historyBox(ev.id) : null,
      err,
      h('div.sheet-foot',
        ev ? h('button.icon-btn.danger-text', { type: 'button', 'aria-label': '削除', onclick: onDelete }, icon('trash')) : null,
        saveBtn));

    if (!ev) setTimeout(() => titleIn.focus(), 260);
    return [sheetHead(ev ? '予定を編集' : '予定を追加', api), form];
  }, { cls: 'tall', label: ev ? '予定を編集' : '予定を追加' });
}

function chooseRepeatDelete(occDate) {
  return new Promise((resolve) => {
    let pick = null;
    const s = openSheet((api) => {
      const b = (key, text) => h('button.btn.wide' + (key === 'all' ? '.danger' : '.ghost'), { type: 'button', onclick: () => { pick = key; api.close(); } }, text);
      return [h('div.ask',
        h('h2', 'くり返しの予定を削除'),
        h('div.ask-col',
          b('one', `${occDate.getMonth() + 1}/${occDate.getDate()} だけ削除`),
          b('after', `${occDate.getMonth() + 1}/${occDate.getDate()} 以降を削除`),
          b('all', 'すべて削除'),
          h('button.btn.wide.link', { type: 'button', onclick: () => api.close() }, 'やめる')))];
    }, { cls: 'small', label: '削除の範囲' });
    s.closed.then(() => resolve(pick));
  });
}
