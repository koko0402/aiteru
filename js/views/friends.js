import { h, icon, toast, shareOrCopy, busy } from '../lib/dom.js';
import { S, people, nameOf, findProfile, sendRequest, acceptFriend, removeFriendship } from '../store.js';
import { dot, swatch } from './shared.js';
import { openPerson, openGroup, openNewGroup, inviteBase } from './sheets.js';

let query = '';
let found = undefined; // undefined: not searched, null: none, object: profile

export function renderFriends(main, rerender) {
  const me = S.me;
  if (!me) { main.append(h('div.empty', h('p', '読みこみ中…'))); return; }
  const link = `${inviteBase()}#/add/${me.handle}`;

  const search = h('form.search', {
    onsubmit: async (e) => {
      e.preventDefault();
      const q = query.trim().replace(/^@/, '').toLowerCase();
      if (!q) return;
      found = await findProfile(q).catch(() => null);
      render();
    },
  },
    h('span.at', '@'),
    h('input', {
      id: 'friend-search', type: 'search', value: query, placeholder: '友だちのID', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false',
      inputmode: 'latin', 'aria-label': '友だちのIDで探す',
      oninput: (e) => { query = e.target.value; if (found !== undefined) { found = undefined; render(); } },
    }),
    h('button.btn.small.primary', { type: 'submit' }, '探す'));

  const result = found === undefined ? null : found === null
    ? h('p.muted.result', `@${query.replace(/^@/, '')} は見つかりませんでした。`)
    : foundCard(found);

  const box = h('div.list-page');
  const render = () => rerender();

  box.append(
    h('section.me-card', { '--c': me.color },
      h('i.big-dot'),
      h('div.grow', h('p.me-name', me.name), h('p.handle', '@' + me.handle)),
      h('button.btn.small', { type: 'button', onclick: () => shareOrCopy({ title: 'あいてる？', text: `「あいてる？」で予定を見せあおう。ID: @${me.handle}`, url: link }) }, icon('share', 16), 'IDを送る')),
    h('section.blk', h('h2.sec', 'IDで追加'), search, result));

  if (S.incoming.length) {
    box.append(h('section.blk.incoming',
      h('h2.sec', '届いた申請', h('span.count', String(S.incoming.length))),
      h('ul.rows', S.incoming.map(({ id }) => h('li.row',
        dot(id), h('span.grow', h('b', nameOf(id)), h('small.handle', '@' + (S.profiles.get(id)?.handle || ''))),
        h('button.btn.small.primary', { type: 'button', onclick: (e) => { busy(e.currentTarget, true); acceptFriend(id).then(() => toast('友だちになりました')).catch((er) => toast(er.message)); } }, '承認'),
        h('button.icon-btn.small', { type: 'button', 'aria-label': '断る', onclick: () => removeFriendship(id).catch((er) => toast(er.message)) }, icon('x', 18)))))));
  }

  const friends = people().filter((id) => S.friends.includes(id));
  box.append(h('section.blk',
    h('h2.sec', '友だち', h('span.count', String(friends.length))),
    friends.length
      ? h('ul.rows', friends.map((id) => h('li', h('button.row', { type: 'button', onclick: () => openPerson(id) },
        dot(id), h('span.grow', h('b', nameOf(id)), h('small.handle', '@' + (S.profiles.get(id)?.handle || ''))), icon('right', 18)))))
      : h('p.muted', 'まだいません。上の「IDを送る」で招待リンクを送るのがいちばん早いです。')));

  if (S.outgoing.length) {
    box.append(h('section.blk',
      h('h2.sec', '申請中'),
      h('ul.rows', S.outgoing.map(({ id }) => h('li.row',
        dot(id), h('span.grow', h('b', nameOf(id)), h('small.handle', '承認待ち')),
        h('button.btn.small.ghost', { type: 'button', onclick: () => removeFriendship(id).then(() => toast('取り消しました')).catch((er) => toast(er.message)) }, '取り消す'))))));
  }

  box.append(h('section.blk',
    h('div.sec-row', h('h2.sec', 'グループ', h('span.count', String(S.groups.length))),
      h('button.btn.small', { type: 'button', onclick: openNewGroup }, icon('plus', 16), '作る')),
    S.groups.length
      ? h('ul.rows', S.groups.map((g) => h('li', h('button.row', { type: 'button', onclick: () => openGroup(g.id) },
        swatch(g.color), h('span.grow', h('b', g.name), h('small.handle', `${g.members.length}人`)), icon('right', 18)))))
      : h('p.muted', 'クラスや部活などで作っておくと、まとめて共有・まとめて空き確認ができます。')));

  main.append(box);
}

function foundCard(p) {
  if (p.id === S.user.id) return h('p.muted.result', 'それはあなたのIDです。');
  const isFriend = S.friends.includes(p.id);
  const incoming = S.incoming.some((x) => x.id === p.id);
  const outgoing = S.outgoing.some((x) => x.id === p.id);
  const btn = h('button.btn.small.primary', { type: 'button', onclick: async () => {
    busy(btn, true);
    try {
      const r = incoming ? (await acceptFriend(p.id), 'accepted') : await sendRequest(p.handle);
      toast(r === 'accepted' ? `${p.name}さんと友だちになりました` : '申請を送りました');
    } catch (e) { toast(e.message); busy(btn, false); }
  } }, incoming ? '承認' : '申請');
  return h('div.row.result', { '--c': p.color },
    h('i.dot', { '--c': p.color }), h('span.grow', h('b', p.name), h('small.handle', '@' + p.handle)),
    isFriend ? h('small.muted', '友だち') : outgoing ? h('small.muted', '申請済み') : btn);
}
