import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { SUPABASE_URL, SUPABASE_KEY, LOGIN_DOMAIN } from './config.js';
import { ymd, expand } from './lib/dates.js';

const AUTH_KEY = 'aiteru-auth';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY },
});

export const S = {
  ready: false,
  user: null,
  me: null,
  profiles: new Map(),
  friends: [],
  incoming: [],
  outgoing: [],
  groups: [],
  raw: [],
  events: new Map(),
  proposals: [],
  notices: [],
  muted: [],
  loaded: null,
  offline: false,
  syncing: false,
};

// ── local preferences ──
const PREF_KEY = 'aiteru-prefs';
export const prefs = Object.assign(
  { weekStart: 0, hidden: [], group: null, lastShare: null, colors: {}, installHint: true, calView: 'month' },
  safeJSON(localStorage.getItem(PREF_KEY)),
);
export function savePrefs() { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); emit(); }
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }

// ── change notification ──
const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
let queued = false;
export function emit() {
  if (queued) return;
  queued = true;
  queueMicrotask(() => { queued = false; subs.forEach((f) => f()); });
}

// ── people ──
export const nameOf = (id) => (id === S.user?.id ? 'じぶん' : S.profiles.get(id)?.name || '?');
export const colorOf = (id) => prefs.colors[id] || S.profiles.get(id)?.color || '#5f6b73';
const byName = (a, b) => nameOf(a).localeCompare(nameOf(b), 'ja');

export function people() {
  if (!S.user) return [];
  const me = S.user.id;
  const friends = [...S.friends].sort(byName);
  const others = new Set();
  for (const g of S.groups) for (const m of g.members) if (m !== me && !S.friends.includes(m)) others.add(m);
  return [me, ...friends, ...[...others].sort(byName)];
}

export function visiblePeople() {
  const all = people();
  if (prefs.group) {
    const g = S.groups.find((x) => x.id === prefs.group);
    if (g) return all.filter((id) => g.members.includes(id));
  }
  return all.filter((id) => !prefs.hidden.includes(id));
}

// ── auth ──
const emailOf = (handle) => `${handle.trim().toLowerCase()}@${LOGIN_DOMAIN}`;

export async function signIn(handle, password) {
  const { error } = await sb.auth.signInWithPassword({ email: emailOf(handle), password });
  if (error) {
    if (/invalid/i.test(error.message)) throw new Error('IDかパスワードがちがいます');
    throw new Error('つながりませんでした。電波を確認してください');
  }
}

export async function signUp({ handle, password, name, color }) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ handle, password, name, color }),
    });
  } catch {
    throw new Error('つながりませんでした。電波を確認してください');
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error({
      taken: 'そのIDはもう使われています',
      handle: 'IDは半角の英小文字・数字・_ で3〜16文字です',
      password: 'パスワードは6文字以上にしてください',
      name: '名前を入れてください',
    }[j.error] || '登録できませんでした。少し待ってもう一度どうぞ');
  }
  await signIn(handle, password);
}

export async function signOut() {
  // この端末だけ。ほかの端末のログインはそのまま
  await sb.auth.signOut({ scope: 'local' });
}

export async function changePassword(pw) {
  const { error } = await sb.auth.updateUser({ password: pw });
  if (error) throw new Error(/different|same/i.test(error.message) ? '今と同じパスワードです' : '変更できませんでした');
}

export async function deleteAccount() {
  const { error } = await sb.rpc('delete_my_account');
  if (error) throw new Error('削除できませんでした');
  localStorage.removeItem(cacheKey());
  await sb.auth.signOut();
}

// ── session lifecycle ──
let channel = null;
export async function boot() {
  // 保存してあるログインですぐ開く。期限の更新は裏で行い、電波が悪くてもログイン画面には戻さない
  const user = storedUser();
  if (user) startSession(user);
  S.ready = true;
  emit();
  sb.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null;
    if (!uid && storedUser()) return; // 更新に失敗しただけで、ログインは残っている
    if (uid === (S.user?.id ?? null)) {
      if (uid && event === 'TOKEN_REFRESHED' && S.offline) setTimeout(refreshAll, 0);
      return;
    }
    setTimeout(() => (uid ? startSession(session.user) : endSession()), 0);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && S.user) refreshAll();
  });
  window.addEventListener('online', () => S.user && refreshAll());
}

function storedUser() {
  const s = safeJSON(localStorage.getItem(AUTH_KEY));
  return s.refresh_token && s.user?.id ? s.user : null;
}
// ログインの更新に失敗したまま読むと「予定が空」に見えるので、そのときは読まない
async function online() {
  const { data } = await sb.auth.getSession();
  if (!data.session) throw new Error('network: no session');
}

async function startSession(user) {
  S.user = user;
  restoreCache();
  emit();
  if (!/Firefox/.test(navigator.userAgent)) navigator.storage?.persist?.().catch(() => {}); // 端末に消されにくくする
  try { await refreshSocial(); } catch (e) { markOffline(e); }
  if (S.user?.id !== user.id) return;
  listen();
  nativeLink();
}

function endSession() {
  try { NATIVE?.clear(); } catch {}
  channel?.unsubscribe();
  channel = null;
  Object.assign(S, { user: null, me: null, profiles: new Map(), friends: [], incoming: [], outgoing: [], groups: [], raw: [], events: new Map(), proposals: [], notices: [], muted: [], loaded: null });
  lastNotice = null;
  emit();
}

function listen() {
  channel?.unsubscribe();
  let t1, t2, t3, t4;
  const ev = () => { clearTimeout(t1); t1 = setTimeout(() => refreshEvents().catch(markOffline), 250); };
  const so = () => { clearTimeout(t2); t2 = setTimeout(() => refreshSocial().catch(markOffline), 250); };
  const pr = () => { clearTimeout(t3); t3 = setTimeout(() => refreshProposals().catch(markOffline), 250); };
  const no = () => { clearTimeout(t4); t4 = setTimeout(() => refreshNotices().catch(markOffline), 250); };
  const talk = () => { talkSubs.forEach((f) => f()); };
  channel = sb.channel('aiteru-' + S.user.id)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'events' }, ev)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, so)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members' }, so)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, so)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'proposals' }, pr)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, no)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'event_rsvps' }, () => { ev(); talk(); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'event_comments' }, talk)
    .subscribe();
}

export async function refreshAll() {
  try { await refreshSocial(); } catch (e) { markOffline(e); }
}

function markOffline(e) {
  console.warn(e);
  if (!navigator.onLine || /fetch|network/i.test(String(e?.message || e))) { S.offline = true; emit(); }
}

// ── friends & groups ──
export async function refreshSocial() {
  await online();
  const [p, f, g, m] = await Promise.all([
    sb.from('profiles').select('id,handle,name,color'),
    sb.from('friendships').select('requester,addressee,status,created_at'),
    sb.from('groups').select('id,name,color,owner,invite_code,created_at').order('created_at'),
    sb.from('group_members').select('group_id,user_id,joined_at'),
  ]);
  for (const r of [p, f, g, m]) if (r.error) throw r.error;
  if (!S.user) return;
  const me = S.user.id;
  S.profiles = new Map(p.data.map((x) => [x.id, x]));
  S.me = S.profiles.get(me) || S.me;
  S.friends = f.data.filter((x) => x.status === 'accepted').map((x) => (x.requester === me ? x.addressee : x.requester));
  S.incoming = f.data.filter((x) => x.status === 'pending' && x.addressee === me).map((x) => ({ id: x.requester, at: x.created_at }));
  S.outgoing = f.data.filter((x) => x.status === 'pending' && x.requester === me).map((x) => ({ id: x.addressee, at: x.created_at }));
  S.groups = g.data.map((gr) => ({
    ...gr,
    members: m.data.filter((x) => x.group_id === gr.id).sort((a, b) => a.joined_at.localeCompare(b.joined_at)).map((x) => x.user_id),
  }));
  if (prefs.group && !S.groups.some((x) => x.id === prefs.group)) prefs.group = null;
  S.offline = false;
  saveCache();
  emit();
  await Promise.all([refreshEvents(), refreshProposals(), refreshNotices()]);
}

export async function findProfile(handle) {
  const { data, error } = await sb.rpc('find_profile', { p_handle: handle.replace(/^@/, '') });
  if (error) throw new Error('探せませんでした');
  return data?.[0] || null;
}

export async function sendRequest(handle) {
  const { data, error } = await sb.rpc('send_friend_request', { p_handle: handle.replace(/^@/, '') });
  if (error) throw new Error('送れませんでした');
  await refreshSocial();
  return data; // sent | pending | accepted | already | self | not_found
}
export async function acceptFriend(id) {
  const { error } = await sb.rpc('accept_friend', { p_requester: id });
  if (error) throw new Error('承認できませんでした');
  await refreshSocial();
}
export async function removeFriendship(otherId) {
  const me = S.user.id;
  const { error } = await sb.from('friendships').delete()
    .or(`and(requester.eq.${me},addressee.eq.${otherId}),and(requester.eq.${otherId},addressee.eq.${me})`);
  if (error) throw new Error('できませんでした');
  await refreshSocial();
}

export async function createGroup(name, color) {
  const { data, error } = await sb.rpc('create_group', { p_name: name, p_color: color });
  if (error) throw new Error('作れませんでした');
  await refreshSocial();
  return data;
}
export async function previewGroup(code) {
  const { data, error } = await sb.rpc('group_preview', { p_code: code });
  if (error) throw new Error('読みこめませんでした');
  return data?.[0] || null;
}
export async function joinGroup(code) {
  const { data, error } = await sb.rpc('join_group', { p_code: code });
  if (error) throw new Error(/full/.test(error.message) ? 'このグループは満員です' : '参加できませんでした');
  await refreshSocial();
  return data;
}
export async function updateGroup(id, fields) {
  const { error } = await sb.from('groups').update(fields).eq('id', id);
  if (error) throw new Error('保存できませんでした');
  await refreshSocial();
}
export async function resetGroupCode(id) {
  const { error } = await sb.rpc('reset_group_code', { p_group: id });
  if (error) throw new Error('できませんでした');
  await refreshSocial();
}
export async function leaveGroup(id, userId = S.user.id) {
  const { error } = await sb.from('group_members').delete().eq('group_id', id).eq('user_id', userId);
  if (error) throw new Error('できませんでした');
  if (prefs.group === id && userId === S.user.id) { prefs.group = null; savePrefs(); }
  await refreshSocial();
}
export async function deleteGroup(id) {
  const { error } = await sb.from('groups').delete().eq('id', id);
  if (error) throw new Error('削除できませんでした');
  if (prefs.group === id) { prefs.group = null; savePrefs(); }
  await refreshSocial();
}

export async function updateProfile(fields) {
  const { error } = await sb.from('profiles').update(fields).eq('id', S.user.id);
  if (error) throw new Error('保存できませんでした');
  await refreshSocial();
}

export async function feedToken() {
  const { data, error } = await sb.from('feed_tokens').select('token').maybeSingle();
  if (error) throw new Error('読みこめませんでした');
  return data?.token;
}
export async function resetFeedToken() {
  const { data, error } = await sb.rpc('reset_feed_token');
  if (error) throw new Error('できませんでした');
  if (NATIVE && data) try { NATIVE.setFeed(feedUrl(data)); } catch {}
  return data;
}
export const feedUrl = (token) => `${SUPABASE_URL}/functions/v1/feed?t=${token}`;

// ── Android アプリ（WebView）との橋渡し：ウィジェットに読みこみ用URLを渡す ──
const NATIVE = window.AiteruNative;
export const inApp = !!NATIVE;
let nativeT;
function nativePoke() {
  if (!NATIVE) return;
  clearTimeout(nativeT);
  nativeT = setTimeout(() => { try { NATIVE.refresh(); } catch {} }, 1500);
}
async function nativeLink() {
  if (!NATIVE) return;
  try { const t = await feedToken(); if (t) NATIVE.setFeed(feedUrl(t)); } catch {}
}

// ── events ──
const SEL = 'id,owner,start_at,end_at,all_day,show_details,share_friends,repeat_weeks,repeat_until,exdates,created_at,updated_at,tentative,ask_rsvp,'
  + 'details:event_details(title,memo,place),shares:event_shares(user_id,group_id),rsvps:event_rsvps(user_id,day,status)';

function toEvent(r) {
  return {
    id: r.id,
    owner: r.owner,
    mine: r.owner === S.user?.id,
    start: new Date(r.start_at),
    end: new Date(r.end_at),
    allDay: r.all_day,
    showDetails: r.show_details,
    shareFriends: r.share_friends,
    repeatWeeks: r.repeat_weeks,
    repeatUntil: r.repeat_until,
    exdates: r.exdates || [],
    title: r.details?.title ?? null,
    memo: r.details?.memo ?? '',
    place: r.details?.place ?? '',
    users: (r.shares || []).filter((s) => s.user_id).map((s) => s.user_id),
    groups: (r.shares || []).filter((s) => s.group_id).map((s) => s.group_id),
    tentative: !!r.tentative,
    askRsvp: !!r.ask_rsvp,
    rsvps: r.rsvps || [],
    createdAt: new Date(r.created_at),
  };
}

export function ensureRange(from, to) {
  if (!S.user) return Promise.resolve();
  if (S.loaded && from >= S.loaded.from && to <= S.loaded.to) return Promise.resolve();
  S.loaded = S.loaded
    ? { from: new Date(Math.min(from, S.loaded.from)), to: new Date(Math.max(to, S.loaded.to)) }
    : { from, to };
  return refreshEvents().catch(markOffline);
}

let inflight = null, again = false;
export function refreshEvents() {
  if (!S.loaded || !S.user) return Promise.resolve();
  if (inflight) { again = true; return inflight; }
  inflight = (async () => {
    S.syncing = true;
    try {
      do {
        again = false;
        await online();
        const { from, to } = S.loaded;
        const { data, error } = await sb.from('events').select(SEL)
          .lt('start_at', to.toISOString())
          .or(`end_at.gt.${from.toISOString()},and(repeat_weeks.gt.0,or(repeat_until.is.null,repeat_until.gte.${ymd(from)}))`)
          .order('start_at');
        if (error) throw error;
        S.raw = data;
        S.events = new Map(data.map((r) => [r.id, toEvent(r)]));
        S.offline = false;
      } while (again);
      saveCache();
      nativePoke();
    } finally {
      S.syncing = false;
      inflight = null;
      emit();
    }
  })();
  return inflight;
}

export function occurrencesIn(from, to, owners) {
  const out = [];
  for (const ev of S.events.values()) {
    if (owners && !owners.has(ev.owner)) continue;
    out.push(...expand(ev, from, to));
  }
  const order = new Map(people().map((id, i) => [id, i]));
  return out.sort((a, b) =>
    (b.ev.allDay - a.ev.allDay) || (a.start - b.start) || ((order.get(a.ev.owner) ?? 99) - (order.get(b.ev.owner) ?? 99)));
}

export async function saveEvent(p) {
  const { data, error } = await sb.rpc('save_event', { p });
  if (error) { console.warn(error); throw new Error('保存できませんでした'); }
  await refreshEvents();
  return data;
}
export async function deleteEvent(id) {
  const { error } = await sb.from('events').delete().eq('id', id);
  if (error) throw new Error('削除できませんでした');
  S.events.delete(id);
  emit();
  refreshEvents().catch(markOffline);
}
export async function skipDay(ev, day) {
  const { error } = await sb.rpc('trim_repeat', { p_event: ev.id, p_day: day, p_mode: 'one' });
  if (error) throw new Error('削除できませんでした');
  await refreshEvents();
}
export async function endRepeatBefore(ev, day) {
  const { error } = await sb.rpc('trim_repeat', { p_event: ev.id, p_day: day, p_mode: 'after' });
  if (error) throw new Error('削除できませんでした');
  await refreshEvents();
}

// その日の予定に、その人が関わっているか（自分の予定か、「参加」と返事したもの）
export const rsvpOf = (o, id) => o.ev.rsvps.find((r) => r.user_id === id && r.day === ymd(o.start))?.status || null;
export const involved = (o, id) => o.ev.owner === id || rsvpOf(o, id) === 'yes';

// ── 提案 ──
export async function refreshProposals() {
  if (!S.user) return;
  await online();
  const { data, error } = await sb.rpc('my_proposals');
  if (error) throw error;
  if (!S.user) return;
  S.proposals = data || [];
  saveCache();
  emit();
}
const isFuture = (o) => new Date(o.end) > new Date();
export const unanswered = (p) => p.status === 'open' && p.owner !== S.user?.id && p.options.some((o) => isFuture(o) && o.votes[S.user.id] == null);
export const allAnswered = (p) => p.status === 'open' && p.members.every((m) => p.options.every((o) => o.votes[m.id] != null));

async function call(fn, args, msg, after) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) { console.warn(error); throw new Error(msg); }
  await after?.();
  return data;
}
export const createProposal = (p) => call('create_proposal', { p }, '送れませんでした', refreshProposals);
export const voteProposal = (id, votes) => call('vote_proposal', { p_id: id, p_votes: votes }, '返事を送れませんでした', refreshProposals);
export const cancelProposal = (id) => call('cancel_proposal', { p_id: id }, '取り消せませんでした', refreshProposals);
export const decideProposal = (id, option) => call('decide_proposal', { p_id: id, p_option: option }, '決定できませんでした', () => Promise.all([refreshProposals(), refreshEvents()]));

// ── 参加の返事とコメント ──
const talkSubs = new Set();
export const onTalk = (fn) => { talkSubs.add(fn); return () => talkSubs.delete(fn); };
export const eventTalk = (id, day) => call('event_talk', { p_event: id, p_day: day }, '読みこめませんでした');
export const setRsvp = (id, day, status) => call('set_rsvp', { p_event: id, p_day: day, p_status: status }, '返事を送れませんでした', refreshEvents);
export const addComment = (id, body, reply) => call('add_comment', { p_event: id, p_body: body, p_reply: reply ?? null }, '送れませんでした');
export async function deleteComment(id) {
  const { error } = await sb.from('event_comments').delete().eq('id', id);
  if (error) throw new Error('削除できませんでした');
}
export async function eventLog(eventId) {
  let q = sb.from('event_log').select('*').order('at', { ascending: false }).limit(eventId ? 20 : 60);
  if (eventId) q = q.eq('event_id', eventId);
  const { data, error } = await q;
  if (error) throw new Error('読みこめませんでした');
  return data;
}

// ── お知らせ ──
let lastNotice = null;
let onNewNotice = null;
export const whenNotice = (fn) => { onNewNotice = fn; };
export async function refreshNotices() {
  if (!S.user) return;
  await online();
  const [n, m] = await Promise.all([
    sb.from('notices').select('*').order('id', { ascending: false }).limit(60),
    sb.from('notice_prefs').select('muted').maybeSingle(),
  ]);
  if (n.error) throw n.error;
  if (!S.user) return;
  S.notices = n.data;
  if (!m.error) S.muted = m.data?.muted || [];
  const top = n.data[0]?.id ?? 0;
  if (lastNotice !== null && top > lastNotice && !n.data[0].read_at) onNewNotice?.(n.data[0]);
  lastNotice = top;
  saveCache();
  emit();
}
export const unreadCount = () => S.notices.filter((n) => !n.read_at).length;
export async function readNotices() {
  const top = S.notices[0]?.id;
  if (!top || !unreadCount()) return;
  const at = new Date().toISOString();
  S.notices = S.notices.map((n) => (n.read_at ? n : { ...n, read_at: at }));
  emit();
  await sb.from('notices').update({ read_at: at }).is('read_at', null).lte('id', top);
}
export async function setMuted(cat, off) {
  const muted = off ? [...new Set([...S.muted, cat])] : S.muted.filter((x) => x !== cat);
  const { error } = await sb.from('notice_prefs').upsert({ user_id: S.user.id, muted });
  if (error) throw new Error('保存できませんでした');
  S.muted = muted;
  emit();
}

// ── cache for instant start and offline viewing ──
function cacheKey() { return 'aiteru-cache-' + (S.user?.id || ''); }
function saveCache() {
  if (!S.user) return;
  try {
    localStorage.setItem(cacheKey(), JSON.stringify({
      v: 1,
      profiles: [...S.profiles.values()],
      friends: S.friends, incoming: S.incoming, outgoing: S.outgoing, groups: S.groups,
      raw: S.raw, proposals: S.proposals, notices: S.notices,
      loaded: S.loaded && { from: +S.loaded.from, to: +S.loaded.to },
    }));
  } catch { /* storage full: the app still works online */ }
}
function restoreCache() {
  const c = safeJSON(localStorage.getItem(cacheKey()));
  if (c.v !== 1) return;
  S.profiles = new Map((c.profiles || []).map((x) => [x.id, x]));
  S.me = S.profiles.get(S.user.id) || null;
  Object.assign(S, { friends: c.friends || [], incoming: c.incoming || [], outgoing: c.outgoing || [], groups: c.groups || [], proposals: c.proposals || [], notices: c.notices || [] });
  S.raw = c.raw || [];
  S.events = new Map(S.raw.map((r) => [r.id, toEvent(r)]));
  if (c.loaded) S.loaded = { from: new Date(c.loaded.from), to: new Date(c.loaded.to) };
}
