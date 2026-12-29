// 鍵盤の部品（HTML と CSS だけ）。「音楽理論の基礎」の図（ui/theorywidgets.js）と、調査の知識テスト（ui/studyscreens.js。音が鳴るだけで、名前は出さない）で使う。見た目は css/theory.css の .tk
import { h, clear } from './dom.js';
import { parseNote, midiOf, nameOf, namesOfKey, isBlack } from '../core/theory.js';

export const M = (s) => (typeof s === 'number' ? s : midiOf(parseNote(s)));
const nm = (n) => nameOf(n, 'letter');            // 音名（英語）

// ================================================================ 鍵盤
//   from・to: 両はしの白鍵（'C4' か MIDI）/ labels: 白鍵の下の文字（'letter' | 'solfa' | 'iroha' | 'none'）/ blackNames: 黒鍵に、2つの名前（C♯ / D♭）
//   onKey(midi): 押したとき（音は、呼ぶ側で鳴らす）/ off(midi): true なら、押せない（うすく）
//   quiet: 音の名前を、どこにも出さない（知識テストの鍵盤。読み上げの名前も「鍵盤」だけ。答えが分かってしまうため）
export function makeKeyboard({ from, to, labels = 'letter', blackNames = false, onKey = null, off = null, quiet = false }) {
  const lo = M(from), hi = M(to);
  const whites = [];
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  const n = whites.length;
  const pos = new Map();                          // MIDI → { c: まん中の位置（白鍵いくつぶん）, black }
  const els = new Map();
  const keys = h('div', { class: 'tk-keys' });
  const top = h('div', { class: 'tk-top' });
  const tags = h('div', { class: 'tk-tags' });
  const brow = blackNames ? h('div', { class: 'tk-brow' }) : null;          // 黒鍵の2つの名前の段（かっこの段 top とは別。kb.clear で消さない）
  const root = h('div', { class: 'tk', style: { '--n': n } }, brow, top, keys, tags);
  let sys = labels;
  const textOf = (m) => {
    const ns = namesOfKey(m);
    if (sys === 'none') return '';
    if (ns.length === 1) return nameOf(ns[0], sys);
    return '';                                    // 黒鍵の名前は、鍵盤の上の段に出す（blackNames。黒鍵の中は、せまくて、スマホで読めない）
  };
  const mk = (m, black, x) => {
    const dis = off && off(m);
    const el = h('button', { type: 'button', class: `tk-key${black ? ' black' : ''}${dis ? ' off' : ''}`, style: black ? { '--x': x } : null, dataset: { midi: String(m) },
      'aria-label': quiet ? '鍵盤' : namesOfKey(m).map(nm).join('・'), tabindex: dis ? '-1' : null,
      onclick: () => { if (!el.classList.contains('off') && onKey) onKey(m); } },
    h('em', { class: 'mk' }), h('span', { class: 'lb' }, textOf(m)));
    els.set(m, el);
    return el;
  };
  whites.forEach((m, i) => { pos.set(m, { c: i + 0.5, black: false }); keys.append(mk(m, false)); });
  for (let m = lo + 1; m < hi; m++) {
    if (!isBlack(m)) continue;
    const i = whites.indexOf(m - 1);
    if (i < 0 || i >= n - 1) continue;
    pos.set(m, { c: i + 0.95, black: true });
    keys.append(mk(m, true, i + 0.65));
    if (brow) brow.append(h('span', { class: 'tk-bname', style: { '--c': i + 0.95 } }, namesOfKey(m).map((x) => nameOf(x, sys === 'none' ? 'letter' : sys)).join('\n')));
  }
  if (blackNames) root.classList.add('bnames');
  const kb = {
    el: root, lo, hi, n, has: (m) => els.has(m), keyEl: (m) => els.get(m),
    center: (m) => (pos.get(m) || { c: 0 }).c,
    mark(m, cls = 'on', badge = null) { const el = els.get(m); if (!el) return; el.classList.add(...String(cls).split(' ').filter(Boolean)); if (badge !== null) el.querySelector('.mk').textContent = badge; },          // badge: null なら、印の文字は、そのまま
    unmark(m) { const el = els.get(m); if (!el) return; el.classList.remove('on', 'r1', 'r3', 'r5', 'r7', 'mid', 'sel', 'done', 'low', 'mel', 'short'); el.querySelector('.mk').textContent = ''; },
    clear() { for (const m of els.keys()) kb.unmark(m); clear(tags); clear(top); },
    flash(m, cls = 'hit', ms = 380) { const el = els.get(m); if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); },
    setLabels(next) { sys = next; for (const [m, el] of els) el.querySelector('.lb').textContent = textOf(m); },
    setLabel(m, text) { const el = els.get(m); if (el) el.querySelector('.lb').textContent = text; },
    // 2つの鍵盤のあいだの札（全・半 など）。list: [{ a, b, text, cls }]
    tags(list) { clear(tags); for (const t of list) tags.append(h('span', { class: `tk-tag ${t.cls || ''}`, style: { '--c': (kb.center(t.a) + kb.center(t.b)) / 2 } }, t.text)); },
    // 鍵盤の上の、かっこ（音程など）
    brace(a, b, text, cls = '') { clear(top); if (a === null || b === null) return; const ca = kb.center(a), cb = kb.center(b); top.append(h('span', { class: `tk-brace ${cls}${ca === cb ? ' same' : ''}`, style: { '--a': Math.min(ca, cb), '--w': Math.abs(cb - ca) } }, h('b', {}, text))); },
  };
  return kb;
}
