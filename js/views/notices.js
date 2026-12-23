import { h, fill, icon, openSheet, sheetHead, toast } from '../lib/dom.js';
import { mdw, fromYmd, day0, timeLabel } from '../lib/dates.js';
import { S, subscribe, nameOf, unreadCount, readNotices, setMuted, eventLog, ensureRange } from '../store.js';
import { dot } from './shared.js';
import { openProposal } from './proposals.js';
import { openGroup, openDay } from './sheets.js';

export const CATS = [
  ['proposal', '提案と、その返事'], ['event', '友だちの予定の追加・変更・削除'], ['rsvp', '参加・不参加の返事'],
  ['comment', 'コメント'], ['group', 'グループへの参加'], ['friend', '友だち申請'],
];
export const WHAT = { time: '日時', title: 'タイトル', place: '場所', memo: 'メモ' };
const RS = { yes: '参加', maybe: '未定', no: '不参加' };

export function noticeText(n) {
  const w = S.profiles.has(n.actor) ? nameOf(n.actor) : S.proposals.flatMap((p) => p.members).find((m) => m.id === n.actor)?.name || 'メンバー';
  const d = n.data, t = d.title ? `「${d.title}」` : '予定';
  const when = d.start ? mdw(new Date(d.start)) : '';
  switch (n.kind) {
    case 'proposal': return `${w}さんから ${when}${d.count > 1 ? ` など${d.count}つの日` : ''} に「${d.title}」の提案がきています`;
    case 'vote': return `${w}さんが「${d.title}」に返事しました`;
    case 'decided': return `「${d.title}」が ${when} に決まりました`;
    case 'cancelled': return `${w}さんが「${d.title}」の提案を取り消しました`;
    case 'event_added': return `${w}さんが ${when} の${d.tentative ? '仮の予定' : '予定'}${d.title ? t : ''}を共有しました`;
    case 'event_changed': {
      const what = d.what || [];
      if (what.includes('fixed')) return `${w}さんの ${when} の${t}が確定しました`;
      if (what.includes('tentative')) return `${w}さんの ${when} の${t}が仮になりました`;
      return `${w}さんが ${when} の${t}の${what.map((x) => WHAT[x]).filter(Boolean).join('・')}を変えました`;
    }
    case 'event_deleted': return `${w}さんが ${when} の${t}を削除しました`;
    case 'rsvp': return `${w}さんが ${mdw(fromYmd(d.day))} の${t}に「${RS[d.status]}」と返事しました`;
    case 'comment': return `${w}さん（${t}）：${d.body}`;
    case 'group_joined': return `${w}さんが「${d.group}」に参加しました`;
    case 'friend_request': return `${w}さんから友だち申請がきています`;
    case 'friend_accepted': return `${w}さんと友だちになりました`;
    default: return '';
  }
}

function ago(s) {
  const m = Math.floor((Date.now() - new Date(s)) / 6e4);
  return m < 1 ? 'いま' : m < 60 ? `${m}分前` : m < 1440 ? `${Math.floor(m / 60)}時間前` : mdw(new Date(s));
}

async function go(n, api) {
  if (n.proposal_id && S.proposals.some((p) => p.id === n.proposal_id)) return openProposal(n.proposal_id);
  if (n.cat === 'group' && S.groups.some((g) => g.id === n.group_id)) return openGroup(n.group_id);
  if (n.cat === 'friend') { await api.close(); location.hash = '#/friends'; return; }
  const d = n.data.day ? fromYmd(n.data.day) : n.data.start ? day0(new Date(n.data.start)) : null;
  if (d) { ensureRange(d, new Date(+d + 864e5)); openDay(d); }
}

export function bell() {
  const n = unreadCount();
  return h('button.icon-btn.bell', { type: 'button', 'aria-label': n ? `お知らせ ${n}件` : 'お知らせ', onclick: openNotices },
    icon('bell'), n ? h('i.badge', n > 99 ? '99' : String(n)) : null);
}

export function openNotices() {
  const fresh = new Set(S.notices.filter((n) => !n.read_at).map((n) => n.id));
  openSheet((api) => {
    const body = h('div.sheet-body');
    const draw = () => fill(body, S.notices.length
      ? h('ul.rows', S.notices.map((n) => h('li', h('button.row.notice' + (fresh.has(n.id) ? '.new' : ''), { type: 'button', onclick: () => go(n, api) },
        dot(n.actor), h('span.grow', h('span', noticeText(n)), h('small.handle', ago(n.created_at)))))))
      : h('p.day-empty', 'お知らせはありません。'));
    draw();
    api.onclose = subscribe(draw);
    readNotices().catch(() => {});
    return [sheetHead('お知らせ', api), body];
  }, { cls: 'tall', label: 'お知らせ' });
}

export function noticeSettings() {
  return h('section.blk', h('h2.sec', 'お知らせ', h('small', 'アプリの中のベルに届きます')),
    CATS.map(([k, label]) => {
      const on = !S.muted.includes(k);
      return h('button.row.switch-row', { type: 'button', role: 'switch', 'aria-checked': String(on), onclick: () => setMuted(k, on).catch((e) => toast(e.message)) },
        h('span.grow', label), h('i.switch' + (on ? '.on' : '')));
    }));
}

const LOG = { added: '追加', changed: '変更', deleted: '削除' };
export function logRows(list, showTitle) {
  return h('ul.log', list.map((l) => h('li',
    h('small', `${mdw(new Date(l.at))} ${new Date(l.at).toTimeString().slice(0, 5)}`),
    h('span', h('b', LOG[l.kind]), showTitle ? ` ${l.title}` : '',
      l.what.length ? `（${l.what.map((x) => WHAT[x] || (x === 'fixed' ? '確定に' : '仮に')).join('・')}）` : '',
      l.start_at ? h('small', `${mdw(new Date(l.start_at))} ${timeLabel({ ev: { allDay: l.all_day }, start: new Date(l.start_at), end: new Date(l.end_at) }, new Date(l.start_at))}`) : null))));
}
export function openHistory() {
  openSheet((api) => {
    const body = h('div.sheet-body', h('p.muted', '読みこみ中…'));
    eventLog().then((l) => fill(body, l.length ? logRows(l, true) : h('p.day-empty', '履歴はまだありません。'))).catch((e) => fill(body, h('p.muted', e.message)));
    return [sheetHead('自分の予定の履歴', api), body];
  }, { label: '自分の予定の履歴' });
}
