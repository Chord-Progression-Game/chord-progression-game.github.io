// チュートリアルのスライドの、図（イラスト）を作る部品。HTML と CSS だけで描く（画像ファイルなし）。見た目は、使い方の画面（howto.css）と同じ。
//   図の種類（kind）:
//     board  … 盤の一部（8つの場所）。駒・空き・置いてほしい場所（ghost）・かっこ（braces）・目印（flags）・「？」の札（badge）を、重ねて見せる
//     story  … 駒の人型が、気持ちを言う・矢印でつながる、小さな場面。家（Ⅰ）の絵・矢印の強さ（strong / weak / dash / no）・ひとこと（say）
//     scale  … ドレミの音と、ローマ数字（度数）の対応。使う度数に印
//     keys   … 鍵盤の一部。印をつけた鍵盤の間（半音など）を見せる
//     notes  … コードの構成音を、積んで見せる。2つのコードで共通の音に印（裏コードなど）
//     tray   … 下の駒の列（駒の名前の一覧。コードの名前も出せる）
//   どの図も、駒の働きの色（トニック = 黄・サブドミナント = 青・ドミナント = 赤）は、ゲームの駒と同じ。人型の絵は、ゲームの駒の上の人型と同じ姿勢（ctx.icons。なければ、省略）
//   ctx: { table（駒の表。名前 → 働き・姿勢）, icons（姿勢 → 小さな絵の URL）, poseFor（駒 → 姿勢の名前）, play（MIDI の音の配列 → 鳴らす。なければ、鳴らさない）}
//   2026-12-03（被験者の記録・指摘）: 下の駒の列の図は、ゲームの駒と同じ見た目（働きの色の帯・人型の絵・ローマ数字・アルファベット）にした（以前は、色つきの四角だけで「駒の画像ではなく分かりにくい」）。
//     ドレミ・鍵盤の図は、タップすると、その音が鳴る（初心者の記録で、図の音をくり返しタップしていた）
import { h } from './dom.js';
import { pieceEl } from './piece.js';

const FN = (chord) => (chord && chord.fn) || 'T';
const chordOf = (ctx, name) => (ctx.table && ctx.table.byName ? ctx.table.byName(name) : null);

// 駒。3D の駒の絵（盤の駒と同じ見た目。ui/piece.js）+ 板の上の文字。大きい字 = 度数の名前・その下の小さな字 = コードの名前（sub で指定。ctx.showSymbol なら、駒の表の記号）
//   2026-12-04 のご指定: 色の四角ではなく、3D の駒の絵に。駒の表にない名前・絵が作れないとき（WebGL なし）は、働きの色の四角
//   pose: 人型の姿勢を決めて描く（場面の「考える人」など）
export function chip(ctx, name, { sub = null, dim = false, cls = '', pose = null } = {}) {
  const c = chordOf(ctx, name);
  const fn = name === '→' ? 'R' : FN(c);
  const symbol = sub !== null ? sub : (ctx.showSymbol && c && c.symbol ? c.symbol : null);
  if (c) return pieceEl(c, { name, symbol: symbol || '', dim, pose, cls: `sl-chip${name.length >= 5 ? ' long' : ''}${cls ? ` ${cls}` : ''}` });
  return h('span', { class: `sl-chip ${fn}${dim ? ' dim' : ''}${name.length >= 5 ? ' long' : ''}${cls ? ` ${cls}` : ''}`, dataset: { chord: name } }, h('b', {}, name), symbol ? h('small', {}, symbol) : null);
}

// ゲームの下の駒と同じ見た目の駒（働きの色の帯・人型の絵・ローマ数字・アルファベット）。symbol: アルファベット（コードの名前）も出す
export function pieceCard(ctx, name, { symbol = false } = {}) {
  const c = chordOf(ctx, name);
  const fn = name === '→' ? 'R' : FN(c);
  const p = c && ctx.poseFor ? ctx.poseFor(c) : null;
  const url = p && ctx.icons ? ctx.icons[p] : null;
  return h('span', { class: `sl-pcard ${fn}`, dataset: { chord: name, pose: p || '' } },
    h('span', { class: 'ic' }, url ? h('img', { src: url, alt: '', draggable: 'false' }) : null),
    h('b', { class: name.length >= 5 ? 'long' : '' }, name),
    symbol && c && c.symbol ? h('small', {}, c.symbol) : null);
}

// 人型の小さな絵（その駒の姿勢）。絵がないときは null
function figure(ctx, name, pose = null) {
  const c = chordOf(ctx, name);
  const p = pose || (c && ctx.poseFor ? ctx.poseFor(c) : null);
  const url = p && ctx.icons ? ctx.icons[p] : null;
  return url ? h('img', { class: 'sl-fig', src: url, alt: '', dataset: { pose: p }, draggable: 'false' }) : null;
}

// ---------------------------------------------------------------- 盤
//   cells: { 場所(1〜8): 駒の名前 } / ghost: { 場所: 駒の名前 }（うすく。置いてほしい場所）/ cols: 4 か 8 / run: 演奏の光 / numbers: 場所の番号を出すか
//   braces: [[はじまり, 長さ, 文字, 種類('trick' = 黄 / 'weak' = 灰 / 'bad' = 赤)]] … 盤の下のかっこ / flags: { 場所: 文字 } … 盤の上の旗 / badge: { 場所: 文字 } … 駒の上の札（「？ −100」など）
//   loop: true で、「8番のあとは 1番へ」の矢印 / mark: [場所] … 縁取り（目立たせたい場所）/ x: [場所] … ×印（置いてはいけない）
function board(spec, ctx) {
  const cols = spec.cols || 8, cells = spec.cells || {}, ghost = spec.ghost || {}, flags = spec.flags || {}, badge = spec.badge || {};
  const mark = new Set(spec.mark || []), xs = new Set(spec.x || []);
  const grid = h('div', { class: `sl-board${spec.run ? ' run' : ''}`, style: { '--cols': cols } },
    ...Array.from({ length: cols }, (_, k) => {
      const n = k + 1, name = cells[n], gh = ghost[n];
      const kids = [];
      if (spec.numbers !== false) kids.push(h('i', {}, String(n)));
      if (name) kids.push(name === '→' ? chip(ctx, '→', { cls: 'on-board' }) : chip(ctx, name, { cls: 'on-board' }));
      else if (gh) kids.push(chip(ctx, gh, { dim: true, cls: 'on-board' }));
      if (flags[n]) kids.push(h('em', { class: `sl-flag${n === 1 ? ' at-l' : n === cols ? ' at-r' : ''}` }, flags[n]));        // はしの旗は、はみ出さないように、そろえる
      if (badge[n]) kids.push(h('em', { class: 'sl-badge' }, badge[n]));
      if (xs.has(n)) kids.push(h('em', { class: 'sl-x' }, '×'));
      return h('div', { class: `sl-cell${name ? ' has' : gh ? ' ghost' : ' empty'}${mark.has(n) ? ' mark' : ''}${flags[n] ? ' flagged' : ''}`, style: { '--i': k }, dataset: { slot: String(n) } }, ...kids);
    }),
    ...(spec.braces || []).map(([from, span, text, kind = 'trick']) => h('div', { class: `sl-brace ${kind}`, style: { '--from': from, '--span': span } }, h('span', {}, text))));
  const wrap = h('div', { class: 'sl-boardwrap' }, grid);
  if (spec.loop) wrap.append(h('div', { class: 'sl-loop' }, h('span', {}, typeof spec.loop === 'string' ? spec.loop : '8番の後は1番へ（ループ）')));
  return wrap;
}

// ---------------------------------------------------------------- 場面
//   items: { c: 駒の名前, say: ひとこと, sub: 駒の下の小さな文字, pose: 姿勢（省略 = 駒の姿勢）, dim: うすく, note: 駒の下の音名 }
//          { arrow: 'strong'|'weak'|'dash'|'no', text: 矢印の上の文字 }  /  { house: 'Ⅰ', text: 文字 }  /  { text: 文字 }（ただの文字）/ { gap: true }（改行）
function story(spec, ctx0) {
  const ctx = spec.symbols ? { ...ctx0, showSymbol: true } : ctx0;                  // symbols: true なら、駒の下に、コードの名前（C・Am など）も出す
  const root = h('div', { class: `sl-story${spec.stairs ? ' stairs' : ''}` });
  (spec.items || []).forEach((it, i) => {
    if (it.arrow) {
      root.append(h('div', { class: `sl-arrow ${it.arrow}` }, it.text ? h('small', {}, ...String(it.text).split(/(（[^）]*）)/).filter(Boolean).map((s) => (s[0] === '（' ? h('span', { class: 'nb' }, s) : s))) : null, h('span', { class: 'sl-line' }, h('i', {}))));
    } else if (it.house) {
      root.append(h('div', { class: 'sl-actor home' }, it.say ? h('div', { class: 'sl-say' }, it.say) : null, houseIcon(it.dim), chip(ctx, it.house, { cls: 'solo' }), it.text ? h('small', { class: 'sl-cap' }, it.text) : null));
    } else if (it.c) {
      const up = spec.stairs ? { style: { '--lift': `${(it.step ?? i / 2) * 1.15}rem` } } : {};
      root.append(h('div', { class: `sl-actor${it.dim ? ' dim' : ''}`, ...up },
        it.say ? h('div', { class: 'sl-say' }, it.say) : null,
        ...actorPiece(ctx, it),
        it.note ? h('small', { class: 'sl-cap' }, it.note) : null));
    } else if (it.gap) {
      root.append(h('div', { class: 'sl-break' }));
    } else if (it.text) {
      root.append(h('div', { class: 'sl-word' }, it.text));
    }
  });
  return root;
}

// 場面の役者: 3D の駒の絵（人型も、その姿勢で、駒の上に）。絵が作れないとき（色の四角）は、これまでどおり、人型の小さな絵 + 四角
function actorPiece(ctx, it) {
  const pc = chip(ctx, it.c, { sub: it.sub, dim: false, pose: it.pose || null, cls: 'actor' });
  if (pc.classList.contains('pz') && !pc.classList.contains('flat')) return [pc];
  return [figure(ctx, it.c, it.pose), pc];
}

function houseIcon(dim) {
  const svg = '<svg viewBox="0 0 64 56" width="64" height="56" aria-hidden="true"><path d="M6 28 L32 6 L58 28" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/><path d="M13 26 V50 H51 V26" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/><rect x="27" y="34" width="10" height="16" fill="currentColor"/></svg>';
  const el = h('span', { class: `sl-house${dim ? ' dim' : ''}`, 'aria-hidden': 'true' });
  el.innerHTML = svg;
  return el;
}

// ---------------------------------------------------------------- ドレミと度数
//   hi: 印をつける度数（1〜7）/ solfa: 音名をドレミで（ふだんは英語 C D E…）
const DEGREES = [['ド', 'Ⅰ'], ['レ', 'Ⅱ'], ['ミ', 'Ⅲ'], ['ファ', 'Ⅳ'], ['ソ', 'Ⅴ'], ['ラ', 'Ⅵ'], ['シ', 'Ⅶ']];
const DEGREE_SEMI = [0, 2, 4, 5, 7, 9, 11];
const LETTERS7 = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];                    // 音名は英語（キーが C のとき。2026-12-05: このゲームは CDE で書く）。solfa: true なら、ドレミ
function scale(spec, ctx = {}) {
  const hi = new Set(spec.hi || []);
  const tap = typeof ctx.play === 'function';
  return h('div', { class: `sl-scale${tap ? ' tap' : ''}` },
    ...DEGREES.map(([solfa, roman], k) => { const nm = spec.solfa ? solfa : LETTERS7[k]; return h(tap ? 'button' : 'div', { type: tap ? 'button' : null, class: `sl-deg${hi.has(k + 1) ? ' on' : ''}`, dataset: { deg: String(k + 1) }, title: tap ? `${nm}（${roman}）を鳴らす` : null, onclick: tap ? () => ctx.play([60 + DEGREE_SEMI[k]]) : null }, h('b', {}, roman), h('span', {}, nm)); }),
    h('div', { class: 'sl-scale-cap' }, spec.caption || (tap ? '押すとその音が鳴ります' : '')));
}

// ---------------------------------------------------------------- 鍵盤（1オクターブ + ド）
//   hi: 印をつける音（ドからの半音。0〜12）/ labels: 白鍵の下に、音名を出す / arrow: 印をつけた2つの鍵盤を、矢印でつなぐ（hi の順）
const WHITE = [0, 2, 4, 5, 7, 9, 11, 12], BLACK = [[1, 0.65], [3, 1.65], [6, 3.65], [8, 4.65], [10, 5.65]];
const SOLFA = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B', 12: 'C' };          // 白鍵の下の音名（英語。2026-12-05）
function keys(spec, ctx = {}) {
  const hi = spec.hi || [];
  const order = (pc) => hi.indexOf(pc);
  const tap = typeof ctx.play === 'function';
  const mk = (pc, black, left) => h('div', { class: `sl-key${black ? ' black' : ''}${hi.includes(pc) ? ' on' : ''}${tap ? ' tap' : ''}`, style: black ? { '--x': left } : null, dataset: { pc: String(pc) }, onclick: tap ? () => ctx.play([60 + pc]) : null },
    hi.includes(pc) && spec.order !== false ? h('em', {}, String(order(pc) + 1)) : null, !black && spec.labels !== false ? h('span', {}, SOLFA[pc] || '') : null);
  return h('div', { class: 'sl-keys' },
    h('div', { class: 'sl-keyrow' }, ...WHITE.map((pc) => mk(pc, false)), ...BLACK.map(([pc, x]) => mk(pc, true, x))),
    spec.caption ? h('div', { class: 'sl-keycap' }, spec.caption) : null);
}

// ---------------------------------------------------------------- コードの構成音
//   cols: [{ name: 'G7', title: 'Ⅴ7', notes: ['ソ','シ','レ','ファ'] }] … 同じ音名が、2つ以上の列にあれば、印をつける（共通の音）
function notes(spec) {
  const count = new Map();
  for (const c of spec.cols || []) for (const n of c.notes) count.set(n, (count.get(n) || 0) + 1);
  return h('div', { class: 'sl-notes' },
    ...(spec.cols || []).map((c) => h('div', { class: 'sl-ncol' }, h('b', {}, c.title || ''), c.name ? h('small', {}, c.name) : null,
      ...[...c.notes].reverse().map((n) => h('span', { class: `sl-note${count.get(n) > 1 ? ' shared' : ''}${c.hi && c.hi.includes(n) ? ' hot' : ''}` }, n)))),
    spec.caption ? h('div', { class: 'sl-ncap' }, spec.caption) : null);
}

// ---------------------------------------------------------------- 下の駒の列
//   names: 駒の名前の一覧 / symbols: コードの名前（C・Am など）も出す / label: 左の見出し（false で出さない）/ caption: 下の説明
function tray(spec, ctx) {
  return h('div', { class: 'sl-trayart' },
    h('div', { class: 'sl-tray' }, spec.label === false ? null : h('small', {}, spec.label || '下の駒'), ...(spec.names || []).map((n) => pieceCard(ctx, n, { symbol: !!spec.symbols }))),
    spec.caption ? h('div', { class: 'sl-traycap' }, ...String(spec.caption).split(' ／ ').map((s, i, a) => h('span', { class: 'ph' }, s, i < a.length - 1 ? h('span', { class: 'sep' }, ' ／') : null))) : null);
}

const BUILDERS = { board, story, scale, keys, notes, tray };
export const ART_KINDS = Object.keys(BUILDERS);

// 図の中の駒を押すと、そのコードが鳴る（ctx.playChord があるとき）。2026-12-30: 押せそうな見本は、押したら反応するようにする（1人目の観察）
//   「→」は、ゲームと同じで、前のマスのコードを鳴らす。押した駒は、少しのあいだ、持ち上がる
export function pressable(root, ctx) {
  if (typeof ctx.playChord !== 'function') return root;
  root.classList.add('can-press');
  root.addEventListener('click', (e) => {
    const el = e.target.closest ? e.target.closest('[data-chord]') : null;
    if (!el || !root.contains(el)) return;
    let name = el.dataset.chord;
    if (name === '→') {
      let cell = el.closest('.sl-cell, .ht-cell');
      while (cell && name === '→') { cell = cell.previousElementSibling; const p = cell && cell.querySelector('[data-chord]'); name = p ? p.dataset.chord : cell ? '' : '→'; }
      if (!name || name === '→') return;
    }
    if (ctx.playChord(name) === false) return;
    clearTimeout(el._press); el.classList.add('pressed'); el._press = setTimeout(() => el.classList.remove('pressed'), 260);
  });
  return root;
}

// 図（1つか、複数）を作る。spec は、オブジェクトか、その配列
export function buildArt(spec, ctx = {}) {
  const list = Array.isArray(spec) ? spec : [spec];
  const root = h('div', { class: 'sl-art' });
  for (const s of list) {
    const f = BUILDERS[s && s.kind];
    if (f) root.append(f(s, ctx));
  }
  return pressable(root, ctx);
}

// 図に出てくる駒の名前の一覧（テスト用）
export function chordNamesIn(spec) {
  const out = [];
  for (const s of Array.isArray(spec) ? spec : [spec]) {
    if (!s) continue;
    if (s.kind === 'board') { for (const v of Object.values(s.cells || {})) out.push(v); for (const v of Object.values(s.ghost || {})) out.push(v); }
    if (s.kind === 'story') for (const it of s.items || []) { if (it.c) out.push(it.c); if (it.house) out.push(it.house); }
    if (s.kind === 'tray') for (const n of s.names || []) out.push(n);
  }
  return out;
}
