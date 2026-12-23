import { h, fill, icon, openSheet, sheetHead, ask, toast, shareOrCopy, copyText, busy } from '../lib/dom.js';
import { WD, addDays, day0, longDate, holidayName, dayKind, timeLabel, mdw, fromYmd } from '../lib/dates.js';
import { COLORS } from '../config.js';
import {
  S, prefs, savePrefs, subscribe, people, visiblePeople, occurrencesIn, nameOf, colorOf,
  removeFriendship, acceptFriend, sendRequest, findProfile, createGroup, previewGroup, joinGroup,
  rsvpOf, updateGroup, resetGroupCode, leaveGroup, deleteGroup, ensureRange,
} from '../store.js';
import { dot, swatch, titleOf } from './shared.js';
import { openEditor } from './editor.js';
import { dayProposals, openProposer } from './proposals.js';
import { talkBox } from './talk.js';

export const inviteBase = () => location.origin + location.pathname;

// ── one day ──
export function openDay(d) {
  d = day0(d);
  openSheet((api) => {
    const body = h('div.sheet-body.day-body');
    const draw = () => fill(body, ...dayContent(d));
    draw();
    api.onclose = subscribe(draw);
    const hol = holidayName(d);
    return [
      sheetHead(
        h('span.day-title' + (dayKind(d) ? '.' + dayKind(d) : ''),
          `${longDate(d)}`, h('small', `${WD[d.getDay()]}曜日`), hol ? h('em', hol) : null),
        api,
        h('button.btn.small.primary', { type: 'button', onclick: () => openEditor({ date: d }) }, icon('plus', 16), '追加')),
      body,
    ];
  }, { label: `${longDate(d)}の予定` });
}

function dayContent(d) {
  const ids = visiblePeople();
  const me = S.user.id;
  // 「参加」と返事した友だちの予定は、自分のところにも出す
  const occ = occurrencesIn(d, addDays(d, 1));
  const props = dayProposals(d);
  const out = [...props];
  let any = false;
  const none = [];
  for (const id of ids) {
    const list = occ.filter((o) => o.ev.owner === id || (id === me && rsvpOf(o, me) === 'yes'));
    if (!list.length) { none.push(id); continue; }
    any = true;
    out.push(h('section.person-day',
      h('h3', dot(id), nameOf(id)),
      h('ul.ev-list', list.map((o) => h('li', eventRow(o, d))))));
  }
  if (!any) {
    out.push(h('p.day-empty', ids.length > 1 ? 'この日はだれも予定を入れていません。' : 'この日の予定はありません。'));
  } else if (none.length) {
    out.push(h('p.day-free', h('b', '予定なし'), none.map((id) => h('span.who', dot(id), nameOf(id)))));
  }
  if ((S.friends.length || S.groups.length) && d >= day0(new Date())) out.push(h('button.btn.wide.day-ask', { type: 'button', onclick: () => openProposer({ date: d }) }, 'この日に提案する'));
  if (ids.length < people().length) out.push(h('p.foot', '上の表示切りかえで選んだ人だけを出しています。'));
  return out;
}

export const openOcc = (o) => (o.ev.mine ? openEditor({ ev: o.ev, occDate: o.start }) : openEventDetail(o));

function eventRow(o, onDay) {
  const ev = o.ev;
  return h('button.ev-row' + (ev.title == null ? '.busy' : '') + (ev.tentative ? '.tent' : ''), {
    type: 'button', '--c': colorOf(ev.owner),
    onclick: () => openOcc(o),
  },
    h('span.ev-time', timeLabel(o, onDay)),
    h('span.ev-main',
      h('span.ev-title', ev.tentative ? h('em.tag.kari', '仮') : null, titleOf(ev)),
      ev.mine ? h('span.ev-share', shareSummary(ev)) : (ev.place ? h('span.ev-share', ev.place) : null)),
    ev.repeatWeeks ? icon('repeat', 16, 'meta') : null,
    ev.mine && !ev.showDetails ? icon('eyeOff', 16, 'meta') : null);
}

export function shareSummary(ev) {
  const parts = [];
  if (ev.shareFriends) parts.push('友だち全員');
  for (const g of ev.groups) { const gr = S.groups.find((x) => x.id === g); if (gr) parts.push(gr.name); }
  if (ev.users.length && !ev.shareFriends) parts.push(ev.users.length <= 2 ? ev.users.map(nameOf).join('・') : `${ev.users.length}人`);
  if (!parts.length) return '自分だけ';
  return parts.join('・') + (ev.showDetails ? '' : '（予定ありだけ）');
}

// ── someone else's plan ──
export function openEventDetail(o) {
  const ev = o.ev;
  const talk = ev.showDetails ? talkBox(o) : null;
  openSheet((api) => { api.onclose = () => talk?.stop(); return [
    sheetHead('', api),
    h('div.sheet-body.detail', { '--c': colorOf(ev.owner) },
      h('p.owner', dot(ev.owner), `${nameOf(ev.owner)} の予定`),
      h('h2.detail-title' + (ev.title == null ? '.busy' : ''), titleOf(ev)),
      ev.tentative ? h('p.detail-line', h('em.tag.kari', '仮'), 'まだ確定していない予定です') : null,
      ev.title == null ? h('p.muted', '内容は共有されていません。時間だけ見えています。') : null,
      h('p.detail-line', icon('clock', 18), `${mdw(o.start)} ${timeLabel(o)}`),
      ev.repeatWeeks ? h('p.detail-line', icon('repeat', 18), repeatText(ev)) : null,
      ev.place ? h('p.detail-line', icon('pin', 18), ev.place) : null,
      ev.memo ? h('p.detail-memo', ev.memo) : null,
      talk?.el),
  ]; }, { label: '予定の詳細' });
}

export function repeatText(ev) {
  const base = ev.repeatWeeks === 1 ? '毎週' : `${ev.repeatWeeks}週ごと`;
  return ev.repeatUntil ? `${base}（${mdw(fromYmd(ev.repeatUntil))}まで）` : base;
}

// ── color picker ──
export function palette(selected, onPick, { label = '色' } = {}) {
  return h('div.palette', { role: 'radiogroup', 'aria-label': label },
    COLORS.map((c) => h('button.pal' + (c.hex === selected ? '.on' : ''), {
      type: 'button', role: 'radio', 'aria-checked': String(c.hex === selected), '--c': c.hex, title: c.name,
      onclick: () => onPick(c.hex),
    }, h('i'), h('span', c.name))));
}

// ── a friend ──
export function openPerson(id) {
  const from = day0(new Date()), to = addDays(from, 30);
  ensureRange(from, to);
  openSheet((api) => {
    const body = h('div.sheet-body');
    const draw = () => {
      const p = S.profiles.get(id);
      if (!p) { api.close(); return; }
      const isFriend = S.friends.includes(id);
      const outgoing = S.outgoing.some((x) => x.id === id);
      const incoming = S.incoming.some((x) => x.id === id);
      const upcoming = occurrencesIn(from, to, new Set([id])).slice(0, 8);
      fill(body, 
        h('div.person-card', { '--c': colorOf(id) },
          h('i.big-dot'), h('div', h('h2', p.name), h('p.handle', '@' + p.handle))),
        h('h3.sec', '表示の色', h('small', '自分の画面だけで変わります')),
        palette(colorOf(id), (hex) => {
          if (hex === p.color) delete prefs.colors[id]; else prefs.colors[id] = hex;
          savePrefs();
        }),
        isFriend || upcoming.length ? h('h3.sec', 'これから30日の予定') : null,
        isFriend || upcoming.length
          ? (upcoming.length
            ? h('ul.ev-list', upcoming.map((o) => h('li', h('button.ev-row' + (o.ev.title == null ? '.busy' : ''), {
              type: 'button', '--c': colorOf(id), onclick: () => openEventDetail(o),
            }, h('span.ev-time', mdw(o.start)), h('span.ev-main', h('span.ev-title', titleOf(o.ev)), h('span.ev-share', timeLabel(o)))))))
            : h('p.muted', '共有されている予定はまだありません。'))
          : null,
        h('div.danger-zone',
          isFriend ? h('button.btn.ghost.danger-text', { type: 'button', onclick: async () => {
            if (await ask({ title: `${p.name}さんと友だちをやめますか？`, body: 'おたがいの「友だち」あての予定が見えなくなります。グループで共有している予定はそのままです。', ok: 'やめる', cancel: 'もどる', danger: true })) {
              await removeFriendship(id).catch((e) => toast(e.message));
              api.close();
            }
          } }, '友だちをやめる') : null,
          incoming ? h('button.btn.primary', { type: 'button', onclick: () => acceptFriend(id).then(() => toast('友だちになりました')).catch((e) => toast(e.message)) }, '申請を承認') : null,
          outgoing ? h('button.btn.ghost', { type: 'button', onclick: () => removeFriendship(id).then(() => toast('申請を取り消しました')).catch((e) => toast(e.message)) }, '申請を取り消す') : null));
    };
    draw();
    api.onclose = subscribe(draw);
    return [sheetHead('', api), body];
  }, { label: 'プロフィール' });
}

// ── groups ──
export function openNewGroup() {
  let color = COLORS[(S.groups.length * 3 + 3) % COLORS.length].hex;
  openSheet((api) => {
    const name = h('input.field', { type: 'text', maxlength: 24, placeholder: '例: 2年3組、サッカー部', 'aria-label': 'グループ名', autocomplete: 'off' });
    const pal = h('div');
    const drawPal = () => pal.replaceChildren(palette(color, (c) => { color = c; drawPal(); }));
    drawPal();
    const save = h('button.btn.primary.wide', { type: 'submit' }, '作成して招待する');
    const form = h('form.sheet-body', {
      onsubmit: async (e) => {
        e.preventDefault();
        if (!name.value.trim()) { name.focus(); return; }
        busy(save, true, '作成中…');
        try {
          const id = await createGroup(name.value.trim(), color);
          await api.close();
          openGroup(id);
        } catch (err) { toast(err.message); busy(save, false); }
      },
    },
      h('label.lbl', 'グループ名'), name,
      h('label.lbl', '色'), pal,
      h('p.muted', '作ったあと、招待リンクを送って参加してもらいます。'),
      save);
    setTimeout(() => name.focus(), 250);
    return [sheetHead('グループを作る', api), form];
  }, { label: 'グループを作る' });
}

export function openGroup(gid) {
  openSheet((api) => {
    const body = h('div.sheet-body');
    let nameDraft = null;
    const draw = () => {
      const g = S.groups.find((x) => x.id === gid);
      if (!g) { api.close(); return; }
      const owner = g.owner === S.user.id;
      const link = `${inviteBase()}#/join/${g.invite_code}`;
      const nameIn = owner ? h('input.field', { id: 'group-name', type: 'text', maxlength: 24, value: nameDraft ?? g.name, 'aria-label': 'グループ名', oninput: (e) => (nameDraft = e.target.value) }) : null;
      fill(body, 
        h('div.group-card', { '--c': g.color },
          h('i.big-swatch'),
          owner ? h('div.grow', nameIn) : h('h2', g.name),
          owner ? h('button.btn.small.ghost', { type: 'button', onclick: async () => {
            const v = (nameDraft ?? g.name).trim();
            if (!v || v === g.name) return;
            await updateGroup(g.id, { name: v }).then(() => { nameDraft = null; toast('名前を変えました'); }).catch((e) => toast(e.message));
          } }, '保存') : null),
        owner ? palette(g.color, (hex) => updateGroup(g.id, { color: hex }).catch((e) => toast(e.message))) : null,
        h('button.btn.wide', { type: 'button', onclick: async () => {
          prefs.group = g.id; savePrefs();
          await api.close();
          location.hash = '#/free';
        } }, icon('free', 18), 'このグループの空きを見る'),
        h('h3.sec', '招待リンク', h('small', 'リンクを開いた人が参加できます')),
        h('div.link-box', h('code', link),
          h('button.icon-btn', { type: 'button', 'aria-label': 'コピー', onclick: () => copyText(link).then(() => toast('コピーしました')) }, icon('copy', 20))),
        h('div.row-2',
          h('button.btn.primary', { type: 'button', onclick: () => shareOrCopy({ title: g.name, text: `「${g.name}」の予定を「TIMO」で共有しよう`, url: link }) }, icon('share', 18), 'リンクを送る'),
          owner ? h('button.btn.ghost', { type: 'button', onclick: async () => {
            if (await ask({ title: '招待リンクを作り直しますか？', body: '今のリンクは使えなくなります。参加済みの人はそのままです。', ok: '作り直す' })) {
              resetGroupCode(g.id).then(() => toast('新しいリンクにしました')).catch((e) => toast(e.message));
            }
          } }, '作り直す') : null),
        h('h3.sec', `メンバー ${g.members.length}人`),
        h('ul.member-list', g.members.map((id) => h('li',
          dot(id),
          h('span.grow', nameOf(id), id === g.owner ? h('small.badge', '作成者') : null),
          S.profiles.get(id) ? h('small.handle', '@' + S.profiles.get(id).handle) : null,
          owner && id !== S.user.id ? h('button.icon-btn.small', { type: 'button', 'aria-label': `${nameOf(id)}を外す`, onclick: async () => {
            if (await ask({ title: `${nameOf(id)}さんをグループから外しますか？`, ok: '外す', danger: true })) leaveGroup(g.id, id).catch((e) => toast(e.message));
          } }, icon('x', 18)) : null))),
        h('div.danger-zone',
          owner
            ? h('button.btn.ghost.danger-text', { type: 'button', onclick: async () => {
              if (await ask({ title: `「${g.name}」を削除しますか？`, body: 'メンバー全員のグループがなくなり、このグループあての共有も消えます。予定そのものは残ります。', ok: '削除', danger: true })) {
                await deleteGroup(g.id).then(() => toast('削除しました')).catch((e) => toast(e.message));
              }
            } }, 'グループを削除')
            : h('button.btn.ghost.danger-text', { type: 'button', onclick: async () => {
              if (await ask({ title: `「${g.name}」を抜けますか？`, body: 'このグループあての予定が見えなくなります。', ok: '抜ける', danger: true })) {
                await leaveGroup(g.id).then(() => toast('抜けました')).catch((e) => toast(e.message));
              }
            } }, 'グループを抜ける')));
    };
    draw();
    api.onclose = subscribe(draw);
    return [sheetHead('グループ', api), body];
  }, { label: 'グループ' });
}

// ── links that friends send ──
export async function openAddFriend(handle) {
  handle = decodeURIComponent(handle).replace(/^@/, '').toLowerCase();
  const p = await findProfile(handle).catch(() => null);
  openSheet((api) => {
    if (!p) return [sheetHead('', api), h('div.sheet-body', h('p', `@${handle} というIDは見つかりませんでした。`))];
    if (p.id === S.user.id) return [sheetHead('', api), h('div.sheet-body', h('p', 'これはあなたの招待リンクです。友だちに送ってください。'))];
    const isFriend = S.friends.includes(p.id);
    const incoming = S.incoming.some((x) => x.id === p.id);
    const outgoing = S.outgoing.some((x) => x.id === p.id);
    const btn = h('button.btn.primary.wide', { type: 'button', onclick: async () => {
      busy(btn, true, '送信中…');
      try {
        const r = incoming ? (await acceptFriend(p.id), 'accepted') : await sendRequest(p.handle);
        toast(r === 'accepted' ? `${p.name}さんと友だちになりました` : '申請を送りました');
        api.close();
      } catch (e) { toast(e.message); busy(btn, false); }
    } }, incoming ? '申請を承認する' : '友だち申請を送る');
    return [sheetHead('', api), h('div.sheet-body',
      h('div.person-card', { '--c': p.color }, h('i.big-dot'), h('div', h('h2', p.name), h('p.handle', '@' + p.handle))),
      isFriend ? h('p', 'もう友だちです。') : outgoing ? h('p', '申請済みです。相手が承認すると友だちになります。') : btn)];
  }, { label: '友だち追加' });
}

export async function openJoin(code) {
  const g = await previewGroup(code).catch(() => null);
  openSheet((api) => {
    if (!g) return [sheetHead('', api), h('div.sheet-body', h('p', 'この招待リンクは使えません。作り直されたかもしれません。'))];
    const btn = h('button.btn.primary.wide', { type: 'button', onclick: async () => {
      busy(btn, true, '参加中…');
      try {
        const id = await joinGroup(code);
        toast(`「${g.name}」に参加しました`);
        await api.close();
        openGroup(id);
      } catch (e) { toast(e.message); busy(btn, false); }
    } }, '参加する');
    return [sheetHead('', api), h('div.sheet-body',
      h('div.group-card', { '--c': g.color }, h('i.big-swatch'), h('div', h('h2', g.name), h('p.muted', `${g.owner_name}さんのグループ・${g.members}人`))),
      g.joined
        ? h('button.btn.wide', { type: 'button', onclick: async () => { await api.close(); openGroup(g.id); } }, '参加済みです。開く')
        : [h('p.muted', '参加すると、メンバーがこのグループに共有した予定が見えるようになります。'), btn])];
  }, { label: 'グループに参加' });
}
