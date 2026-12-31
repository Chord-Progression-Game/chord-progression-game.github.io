// 「音楽理論の基礎」の、さわって学ぶ図（鍵盤・クイズ・スケールの組み立て・コードの聴きくらべ・コード進行）。HTML と CSS（と駒の絵）。2026-12-04。
//   ・図の種類（kind）と、中身の書き方は、game/theory_course.js。音の計算は core/theory.js（画面に触れない）
//   ・どの図も、タップ（クリック）で音が鳴る。押した鍵盤の音は、いつも、そのまま鳴らす（あとから別の音で消さない。2026-12-04 のご指摘）
//   ・音名は、英語（C D E …）で書く（第1章の「音名の3つの言い方」から先。2026-12-04 のご指定）。ドレミを使うのは、第1章のはじめと、移動ド・固定ドだけ
//   ・課題: ctx.task(種類) で done() を受けとり、やりとげたら呼ぶ（カードの ✓）。種類 'do' = やってみる課題（クイズ・組み立て など）/
//     'listen' = 聴いてみる（▶ を押したら、できた）。同じ1枚に 'do' があるときは、'listen' は数えない（theory_course.js の taskCount と同じ決まり）
//   残り（2026-12-31 のご指摘: 次へ進めないとき、何がまだ終わっていないのかを示す）: ctx.task(種類, left) の left() = まだ終わっていないことの列 [{ s: 下の欄の短い文, l: 「次へ」を押したときの一覧の文, els: 押すボタン }]。
//     答えが分かってしまうもの（マイナーになる3つ・クイズの選択肢 など）は、els に入れない（図ぜんたいが光る）。押すたびに数え直す（ctx.sync）
//   ctx: { play(MIDI の列, { duration }) → 鳴らせたか / seq(手順の列) → 全体の秒数（手順 = { notes, dur, next, onStart }）/ stopSeq() /
//          task(種類) → done 関数 / rich(文) → 用語に青い下線をつけた部品の列 / log(種類, 中身)（遊びの記録）/ table（駒の表。駒の絵）}
import { h, clear } from './dom.js';
import {
  parseNote, midiOf, nameOf, namesOfKey, whiteNote, isBlack, stepWord, stepChar, buildScale, PATTERNS,
  lowerDegrees, rotate, diatonicChord, describeChord, thirdWord, fifthWord, seventhWord, voiceForPlay, diatonicByName,
  ROMAN, SOLFA, LETTERS, DIATONIC_TRIADS, DIATONIC_SEVENTHS, LETTER_PC, NAME_SYSTEMS, note, describeKeys, intervalTable, intervalLabel, isPerfectDegree, namesBySemis, noteAbove,
  QUALITY_NAME, FUNCTION_OF, readingOf,
} from '../core/theory.js';
import { pieceEl } from './piece.js';
import { M, makeKeyboard } from './keyboard.js';

export { makeKeyboard };

const N = (s) => (typeof s === 'string' ? parseNote(s) : s);
const solfa = (n) => nameOf(n, 'solfa');
const nm = (n) => nameOf(n, 'letter');            // 音名（英語）
// 自動の演奏（スケール・コード・音程の「聴いてみよう」）の速さ。1 = 2026-12-06 まで。2026-12-07 のご指定: ほんの少しだけ速く（約 15%）
export const TEMPO = 1.15;
const sec = (s) => s / TEMPO;
const STEP_S = sec(0.42);                          // スケールを鳴らすとき、1音の長さ（秒）
const CHORD_S = sec(1.2);                          // コード進行を鳴らすとき、1つのマスの長さ（秒。BPM100 の 2拍 → 約 BPM115）
const ARP_S = sec(0.32);                           // 「ばらして聴く」の、音と音の間（秒）

// 鍵盤の音の名前（英語）。黒鍵は「C♯（＝ D♭）」
export function keyName(m) {
  const ns = namesOfKey(m);
  return ns.length === 1 ? nm(ns[0]) : `${nm(ns[0])}（＝ ${nm(ns[1])}）`;
}
// 3つの言い方（第1章のはじめだけ）。黒鍵は「ド♯ ＝ レ♭」
function keyNamesAll(m) {
  const ns = namesOfKey(m);
  return NAME_SYSTEMS.map((s) => ns.map((x) => nameOf(x, s.id)).join(' ＝ ')).join(' ／ ');
}

// ---- 押す場所の案内（2026-12-30。最初のパイロットのご指摘: 表のマスやボタンを押せることに、説明がないと気づかなかった）----
//   pressLine: 図のいちばん上の1行「▼ ○○を押すと、△△」（鍵盤は、1枚のいちばん上に留まるので「▲」）。何を押すと何が起きるかを、いつも書く
//   cue: 押してほしいものの、黄色い枠。'first' = 最初の1つだけ（どれか1つを押したら、消える）/ 'each' = 全部（押したものから、消える。3つ全部を押す図など）
const pressLine = (text, up = false) => h('p', { class: 'th-press' }, h('i', { 'aria-hidden': 'true' }, up ? '▲' : '▼'), h('span', {}, text));
function cue(els, mode = 'first') {
  const list = [...els], marked = mode === 'each' ? list : list.slice(0, 1);
  marked.forEach((e) => e.classList.add('th-cue'));
  list.forEach((e) => e.addEventListener('click', () => { (mode === 'each' ? [e] : marked).forEach((x) => x.classList.remove('th-cue')); }));
}
// 残っていること（ctx.task の left）。s = 下の欄の短い文 / l = 一覧の文（なければ s と同じ）/ els = 押すボタン（黄色い枠をつける）
const todo = (s, l = null, els = []) => [{ s, l: l || s, els }];
// 「▶」や駒などのボタンを、あと n 個押す図の残り（まだ押していないものに枠）
const restPress = (what, els) => { const n = els.length; return n ? todo(n > 1 ? `${what}を${n}つ押す` : `${what}を押す`, null, els) : []; };
const readout = () => h('div', { class: 'tk-read', 'aria-live': 'polite' });
const setRead = (el, ctx, text, cls = '') => { el.className = `tk-read${cls ? ` ${cls}` : ''}`; clear(el).append(...ctx.rich(text)); };
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `chip th-btn ${cls}`, onclick }, label);
const playBtn = (label, onclick, cls = '') => btn(h('span', {}, h('b', {}, '▶ '), label), onclick, `play ${cls}`);
const doneMark = (el) => { el.classList.add('is-done'); };
const show = (el, on) => { el.style.display = on ? '' : 'none'; };
// 結果の欄が、見えるところの外（下）に出たら、少しだけ動かして見せる（スマホで、答えのあとの文・「つぎの問題」が、画面の外に隠れないように）
const seeBelow = (el) => { try { if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 何もしない */ } };
// 「聴いた: 1 / 3」の数（いくつかを聴きくらべる図。どこまでで「できた」かを見せる）。done が null（数えない1枚）なら、出さない
//   全部聴くと、緑になる。文の長さは変わらないので、折り返しも、となりの文との間も変わらない（枠が縦に伸びない。2026-12-07 のご指摘）
function counter(total, done) {
  const el = h('span', { class: 'th-count th-heard' }, `聴いた: 0 / ${total}`);
  const set = (n) => { el.textContent = `聴いた: ${n} / ${total}`; el.classList.toggle('ok', n >= total); };
  return { el: done && done.counted !== false && total > 1 ? el : null, set };
}
// 「3 / 7」の数。終わっても長さを変えない（文に替えると、となりの1行の折り返しが変わって、下の図が動いた。できたことは、下の欄に出る）
const setCount = (el, n, total) => { el.textContent = `${Math.min(n, total)} / ${total}`; el.classList.toggle('ok', n >= total); };

// スケールの音を、鍵盤に、番号つきで出して、となりどうしの距離（全・半）の札をつける
function showScale(kb, notes, { numbers = true, cls = 'on' } = {}) {
  kb.clear();
  notes.forEach((x, i) => kb.mark(midiOf(x), cls, numbers ? String(i + 1) : ''));
  kb.tags(notes.slice(1).map((x, i) => { const s = midiOf(x) - midiOf(notes[i]); return { a: midiOf(notes[i]), b: midiOf(x), text: stepChar(s), cls: s === 1 ? 'half' : 'whole' }; }));
}
// スケールを、下から順に鳴らす（鍵盤を光らせる）
function playScale(ctx, kb, notes, onEnd = null) {
  return ctx.seq(notes.map((x, i) => ({ notes: [midiOf(x)], dur: i === notes.length - 1 ? STEP_S * 2 : STEP_S, onStart: () => kb.flash(midiOf(x), 'hit', STEP_S * 1000) })), { onEnd });
}
const namesRow = (notes, cls = '') => h('div', { class: `tk-names ${cls}` }, ...notes.map((x) => h('span', x.a ? { class: 'acc' } : {}, nm(x))));          // ♯・♭ のつく音は、色を変える

// コードを鳴らす。鍵盤に出している音と、同じ高さ・同じ音だけ（2026-12-04 のご指摘: 以前は、1オクターブ下のベースを足していた）。
//   arp: ばらして（下の音から1つずつ）→ 最後に、全部を同時に（2026-12-05 のご指定）/ kb: 鳴らす音の鍵盤を光らせる（なければ null）
function hearChord(ctx, kb, notes, arp = false) {
  const ms = notes.map((x) => (typeof x === 'number' ? x : midiOf(x)));
  if (!arp) {
    ctx.stopSeq();
    ctx.play(ms, { duration: 1.6 });
    if (kb) ms.forEach((m) => kb.flash(m, 'hit', 500));
    return;
  }
  ctx.seq([...ms.map((m, i) => ({ notes: [m], dur: sec(0.62), next: i === ms.length - 1 ? ARP_S + sec(0.42) : ARP_S, onStart: () => { if (kb) kb.flash(m, 'hit', 420); } })),
    { notes: ms, dur: 1.6, onStart: () => { if (kb) ms.forEach((m) => kb.flash(m, 'hit', 900)); } }]);
}

// コースのコードの名前 → 駒の表のコード（駒の絵に使う）。ゲームに駒がない形（Ⅶm(♭5) の3和音）は、同じルートの駒（Ⅶm7-5）を写して、名前だけ変える
const GAME_NAME = { 'Ⅶm7(♭5)': 'Ⅶm7-5' };
const FN = { 'Ⅰ': 'T', 'Ⅱm': 'SD', 'Ⅲm': 'T', 'Ⅳ': 'SD', 'Ⅴ': 'D', 'Ⅵm': 'T', 'Ⅶm(♭5)': 'D', '→': 'R' };
export function courseChord(table, name) {
  const g = table && table.byName ? table.byName(GAME_NAME[name] || name) : null;
  if (g) return g;
  const d = diatonicByName(name);
  const base = name === 'Ⅶm(♭5)' && table && table.byName ? table.byName('Ⅶm7-5') : null;
  return {
    name, symbol: d ? d.symbol : '', fn: base ? base.fn : FN[name] || 'T', color: null, shape: null, isRepeat: name === '→',
    type: base ? base.type : d && d.quality === 'minor' ? 'min' : 'maj', rootPc: base ? base.rootPc : d ? midiOf(d.notes[0]) % 12 : 0, semitones: base ? base.semitones : [],
  };
}
// 駒（コースの名前で）。data-chord は、コースの名前のまま（Ⅶm7(♭5) の駒は、ゲームの名前 Ⅶm7-5 で見せる）
function coursePiece(ctx, name, cls = '') {
  const el = pieceEl(courseChord(ctx.table, name), { cls });
  el.dataset.chord = name;
  return el;
}

// ================================================================ 図の種類
// ---- keys: 鍵盤を、さわってみる。targets があれば、「○○ を押してみよう」の課題 ----
//   labels: 白鍵の文字（省くと英語）/ readNames: 'all' なら、押した音の名前を3つの言い方で（第1章のはじめ）
function keys(spec, ctx) {
  const read = readout();
  const targets = (spec.targets || []).map((t) => ({ m: M(t.key), prompt: t.prompt }));
  const done = targets.length ? ctx.task('do', () => (ti < targets.length ? todo(`${targets.slice(ti).map((t) => t.prompt.split(' の鍵盤')[0]).join('・')} の鍵盤を押す`) : [])) : null;
  const nameOfKey = spec.readNames === 'all' ? keyNamesAll : keyName;
  let ti = 0;
  const prompt = h('p', { class: 'th-prompt' });
  const showPrompt = () => { if (!targets.length) return; if (ti < targets.length) { prompt.className = 'th-prompt'; clear(prompt).append('▶ ', ...ctx.rich(targets[ti].prompt)); } else { prompt.className = 'th-prompt ok'; prompt.textContent = '✓ できました'; } };
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: spec.labels || 'letter', blackNames: !!spec.blackNames, onKey: (m) => {
    ctx.play([m], { duration: 0.9 }); kb.flash(m);
    if (spec.readout !== false) setRead(read, ctx, nameOfKey(m));
    if (ti < targets.length) {
      if (m === targets[ti].m) { kb.mark(m, 'on done', '✓'); ctx.log('key', { m, ok: 1 }); ti++; showPrompt(); if (ti === targets.length) done(); }
      else { kb.flash(m, 'ng', 500); ctx.log('key', { m, ok: 0 }); setRead(read, ctx, `それは「${keyName(m)}」の鍵盤です。もう一度探してみよう`, 'ng'); }
    }
  } });
  showPrompt();
  if (spec.readout !== false && targets.length) setRead(read, ctx, '黒鍵の名前は、鍵盤の上に書いてあります');
  return h('div', { class: 'tw tw-keys' }, targets.length ? prompt : pressLine(spec.caption || '鍵盤を押すと、音が鳴ります', true), kb.el, read);
}

// ---- names: 音名の3つの言い方。言い方を切りかえ・表の列を押すと、その音 ----
function names(spec, ctx) {
  const lo = M(spec.from || 'C4'), hi = M(spec.to || 'B4');
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  let cur = spec.sys || 'letter';
  const cols = new Map();
  const pick = (m) => { ctx.play([m], { duration: 0.9 }); kb.flash(m); for (const [k, els] of cols) els.forEach((e) => e.classList.toggle('on', k === m)); kb.clear(); kb.mark(m, 'on'); };
  const kb = makeKeyboard({ from: lo, to: hi, labels: cur, onKey: (m) => { if (!isBlack(m)) pick(m); else { ctx.play([m], { duration: 0.9 }); kb.flash(m); } } });
  const toggles = h('div', { class: 'th-seg', role: 'group', 'aria-label': '音名の言い方' }, ...NAME_SYSTEMS.map((s) => h('button', { type: 'button', class: `chip${s.id === cur ? ' on' : ''}`, dataset: { sys: s.id }, onclick: () => {
    cur = s.id; kb.setLabels(cur); toggles.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.sys === cur)); ctx.log('names', { sys: cur });
  } }, s.label)));
  const table = h('div', { class: 'th-ntable', style: { '--cols': whites.length } },
    ...NAME_SYSTEMS.map((s) => [h('b', { class: 'rh' }, h('span', {}, s.label), h('small', {}, s.lang)), ...whites.map((m) => {
      const el = h('button', { type: 'button', class: 'nc', onclick: () => pick(m) }, nameOf(whiteNote(m), s.id));
      if (!cols.has(m)) cols.set(m, []); cols.get(m).push(el); return el;
    })]).flat());
  return h('div', { class: 'tw tw-names' }, pressLine('ボタンを押すと、言い方が変わります。表のマスを押すと、音が鳴ります'), toggles, kb.el, table);
}

// ---- interval: 2つの鍵盤を押して、音程を見る（plain = 距離だけ / degree = 度と名前 / step = 全音・半音）----
//   押した鍵盤は、そのまま鳴る（2つ目も）。2つの音をもう一度聴くのは、「▶ 2つの音を聴く」
//   degree（2026-12-07 のご指定）: 黒鍵も押せる。度 + 長・短・完全・増・減 の名前（core/theory.js の describeKeys）。結果の欄は、いつも同じ行数（枠が動かない）
function qualityHint(deg, q) {
  const per = isPerfectDegree(deg);
  if (q === 'perf') return deg === 1 ? '同じ音どうしは、0度ではなく 1度' : `${deg}度に、長・短はありません`;          // 「1種類だけ」とは言わない（4度・5度には、増・減もある）
  if (q === 'maj') return `${deg}度の広いほう（短${deg}度より半音1つ広い）`;
  if (q === 'min') return `${deg}度の狭いほう（長${deg}度より半音1つ狭い）`;
  if (q === 'aug') return `${per ? '完全' : '長'}${deg}度より半音1つ広い`;
  if (q === 'dim') return `${per ? '完全' : '短'}${deg}度より半音1つ狭い`;
  return '';
}
function degreePanel() {
  const l1 = h('div', { class: 'iv-l1' }), l2 = h('div', { class: 'iv-l2' }), l3 = h('div', { class: 'iv-l3' }), l4 = h('div', { class: 'iv-l4' });
  const el = h('div', { class: 'iv-panel', 'aria-live': 'polite' }, l1, l2, l3, l4);
  const set = ({ one = '', two = '', three = '', four = '', cls = '' }) => { el.className = `iv-panel${cls ? ` ${cls}` : ''}`; l1.textContent = one; l2.textContent = two; l3.textContent = three; l4.textContent = four; };
  return { el, set };
}
function intervalWidget(spec, ctx) {
  const mode = spec.mode || 'degree';
  const read = mode === 'degree' ? null : readout();
  const panel = mode === 'degree' ? degreePanel() : null;
  let a = null, b = null;
  const pair = () => (a === null || b === null ? null : [Math.min(a, b), Math.max(a, b)]);
  const replay = playBtn('2つの音を聴く', () => {
    const p = pair(); if (!p) return;
    const [lo, hi] = p;
    ctx.seq([{ notes: [lo], dur: sec(0.6), onStart: () => kb.flash(lo, 'hit', 520) }, { notes: [hi], dur: sec(0.6), onStart: () => kb.flash(hi, 'hit', 520) },
      { notes: lo === hi ? [lo] : [lo, hi], dur: 1.2, onStart: () => { kb.flash(lo, 'hit', 900); kb.flash(hi, 'hit', 900); } }]);
    ctx.log('interval', { replay: 1 });
  }, 'subtle');
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'letter', onKey: (m) => {
    ctx.play([m], { duration: 0.9 }); kb.flash(m);
    if (a === null || b !== null) { a = m; b = null; } else b = m;
    render();
    const p = pair();
    if (p && p[0] !== p[1]) {                      // 2つ目を押したら、押した音のあとに、2つを同時に（2026-12-05 のご指定。押した音は止めない = keep）
      ctx.seq([{ notes: [], dur: 0, next: sec(0.8) }, { notes: p, dur: 1.3, onStart: () => p.forEach((x) => kb.flash(x, 'hit', 800)) }], { keep: true });
    }
  } });
  const renderDegree = (lo, hi) => {
    const d = describeKeys(lo, hi);
    if (d.main.length === 1) {
      const c = d.main[0];
      // 度の数え方: 音名を、1つずつ数える（C → E♭ は C・D・E♭ の3つめ）。鍵盤の番号も、同じ数え方
      const letters = Array.from({ length: c.deg }, (_, i) => (i === 0 ? nm(c.an) : i === c.deg - 1 ? nm(c.bn) : LETTERS[(c.an.l + i) % 7]));
      letters.forEach((_, i) => {
        const m = i === 0 ? lo : i === c.deg - 1 ? hi : midiOf(note((c.an.l + i) % 7, 0, c.an.o + Math.floor((c.an.l + i) / 7)));
        kb.mark(m, i === 0 || i === c.deg - 1 ? 'on' : 'mid', String(i + 1));
      });
      kb.brace(lo, hi, c.name);
      const o = d.others[0];
      panel.set({ one: `${nm(c.an)} → ${nm(c.bn)} ＝ ${c.name}`, two: qualityHint(c.deg, c.quality),
        three: c.deg === 1 ? '離れている数 0 + 1 ／ 半音0' : `${letters.join('・')} の${c.deg}つめ ／ 半音${d.semis}つ`,
        four: o ? `同じ高さでも、${nm(o.an)} → ${nm(o.bn)} と書くと ${o.name} になります` : '', cls: 'has' });
    } else {                                       // 半音6つ（三全音）: 増4度とも 減5度とも読める
      kb.mark(lo, 'on', ''); kb.mark(hi, 'on', '');
      kb.brace(lo, hi, d.main.map((x) => x.name).join('／'));
      panel.set({ one: `${keyName(lo)} → ${keyName(hi)} ＝ ${d.main.map((x) => x.name).join(' ／ ')}`, two: '半音6つ（全音3つぶん）。『三全音』といいます',
        three: '', four: `${d.main[0].name}は ♯ で書いたとき・${d.main[1].name}は ♭ で書いたとき。同じ高さです`, cls: 'has' });
    }
  };
  const render = () => {
    kb.clear();
    replay.disabled = !pair();
    if (a === null) return;
    if (b === null) {
      kb.mark(a, 'on sel', '1');
      if (panel) panel.set({ one: `${keyName(a)} を選びました。もう1つ、鍵盤を押してみよう` }); else setRead(read, ctx, `${keyName(a)} を選びました。もう1つ、鍵盤を押してみよう`);
      return;
    }
    const [lo, hi] = pair();
    const semis = hi - lo;
    if (mode === 'degree') renderDegree(lo, hi);
    else if (mode === 'plain') {
      kb.mark(lo, 'on', ''); kb.mark(hi, 'on', '');
      kb.brace(lo, hi, lo === hi ? '同じ音' : '音程');
      setRead(read, ctx, lo === hi ? `${keyName(lo)} と ${keyName(hi)}: 同じ高さの音です` : `${keyName(lo)} と ${keyName(hi)} の『音程』（2つの音の距離）`);
    } else {
      kb.mark(lo, 'on', ''); kb.mark(hi, 'on', '');
      if (semis === 2) kb.mark(lo + 1, 'mid', '');
      const w = stepWord(semis);
      kb.brace(lo, hi, w || (semis === 0 ? '同じ音' : `半音${semis}つ`));
      setRead(read, ctx, semis === 0 ? `${keyName(lo)}: 同じ鍵盤です`
        : semis === 1 ? `${keyName(lo)} → ${keyName(hi)} ＝ 半音（となりあう鍵盤）`
          : semis === 2 ? `${keyName(lo)} → ${keyName(hi)} ＝ 全音（半音2つ。間に鍵盤が1つ）`
            : `${keyName(lo)} → ${keyName(hi)} ＝ 半音${semis}つ`);
    }
    ctx.log('interval', { mode, lo, hi });
  };
  if (spec.preset) { a = M(spec.preset[0]); b = M(spec.preset[1]); render(); }
  else { if (panel) panel.set({ one: '' }); replay.disabled = true; }
  const line = { plain: '鍵盤を2つ押すと、2つの音の音程が鳴ります', step: '鍵盤を2つ押すと、全音か半音かが出ます', degree: '鍵盤を2つ押すと、何度かが出ます（黒鍵も押せます）' }[mode];
  return h('div', { class: `tw tw-interval ${mode}` }, pressLine(line, true), kb.el, panel ? panel.el : read, h('div', { class: 'th-row' }, replay));
}

// ---- quiz: やってみよう（選ぶ問題）。全部正解で ✓ ----
//   場所とり（2026-12-07 のご指摘: 答えると枠が伸びる・問題が進むと枠が縮む）: 全部の問題の「問い・選び・答え」を、同じ場所に重ねて置く（ghost。見えない）。
//   いちばん大きいぶんの高さが、いつもとれるので、問題を進めても・答えても、枠が動かない。ghost は、文字だけ（押せない・読み上げない）
//   kb があると、鍵盤つきの問題（メロディに合うコードを選ぶ。2026-12-29）: 問題のメロディの音（it.mel）を鍵盤に「♪」で出し、選んだコード（it.chords）の音も出して、いっしょに鳴らす。it.short = 短く通りすぎる音（小さい ♪・短く鳴らす・コードと同時には鳴らさない）
function quiz(spec, ctx) {
  const items = spec.items || [];
  const done = ctx.task('do', () => { const n = items.length - i - (opts.dataset.lock ? 1 : 0); return n > 0 ? todo(`クイズ${n}問`, `クイズに答える（あと${n}問）`) : []; });
  let i = 0;
  const root = h('div', { class: 'tw tq' });
  const ngs = (it) => (Array.isArray(it.ng) ? it.ng.filter(Boolean) : [it.ng || 'もう一度、考えてみよう']);          // まちがえたときの文。選んだ答えごとに変えるときは、並び（正しい答えの場所は null）
  const kb = spec.kb ? makeKeyboard({ from: spec.kb.from, to: spec.kb.to, onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } }) : null;
  const isShort = (it, x) => (it.short || []).includes(x);
  const markMel = (it) => it.mel.forEach((x) => kb.mark(M(x), isShort(it, x) ? 'mel short' : 'mel', '♪'));
  // メロディを鳴らす。chord（MIDI の列）があれば、メロディのあとに、コードとメロディをいっしょに鳴らす
  const playMel = (it, chord = null) => {
    const long = it.mel.filter((x) => !isShort(it, x)).map(M), pass = it.mel.filter((x) => isShort(it, x)).map(M);
    const tail = pass.map((m) => ({ notes: [m], dur: sec(0.3), next: sec(0.3), onStart: () => kb.flash(m, 'hit', 300) }));          // 短い音は、長い音の後に、短く
    const all = chord ? [...new Set([...chord, ...long])].sort((a, b) => a - b) : null;
    ctx.seq([...long.map((m) => ({ notes: [m], dur: sec(pass.length ? 1.2 : 0.75), next: sec(pass.length ? 1.2 : 0.6), onStart: () => kb.flash(m, 'hit', pass.length ? 1000 : 420) })), ...tail,
      ...(all ? [{ notes: all, dur: sec(1.9), next: pass.length ? sec(1.2) : undefined, onStart: () => all.forEach((m) => kb.flash(m, 'hit', 700)) }, ...tail] : [])]);
  };
  const stack = (live, ghosts) => h('div', { class: 'tq-stack' }, live, ...ghosts);
  // 場所とりの文も、本物と同じ部品（途中で行が変わらない並び .nb）で作る。ふつうの文字だけにすると、折り返しが本物とちがって、答えたとき1行ふえた（2026-12-28）。用語は、押せない・同じ幅の文字（.gl-ghost）に
  const plain = (text) => { const b = h('span', {}, ...ctx.rich(text)); b.querySelectorAll('.gl-term').forEach((e) => e.replaceWith(h('span', { class: 'gl-ghost' }, e.textContent))); return [...b.childNodes]; };
  const gQ = items.map((it) => h('p', { class: 'tq-qg', 'aria-hidden': 'true' }, ...plain(it.q)));
  const gO = items.map((it) => h('div', { class: 'tq-og', 'aria-hidden': 'true' }, ...it.options.map((o) => h('span', { class: 'tq-oo' }, o))));
  const gF = items.flatMap((it) => [
    h('div', { class: 'tq-fg', 'aria-hidden': 'true' }, h('p', {}, '✓ ', ...plain(it.ok || 'せいかい！')), h('span', { class: 'tq-btn-g' }, '次の問題 ▶')),
    ...ngs(it).map((x) => h('div', { class: 'tq-fg', 'aria-hidden': 'true' }, h('p', {}, ...plain(x))))]);
  const count = h('span', {}, '');
  const qLive = h('p', { class: 'tq-q' }), opts = h('div', { class: 'tq-opts' }), fb = h('div', { class: 'tq-fb idle', 'aria-live': 'polite' });
  const render = () => {
    const it = items[i];
    count.textContent = `${i + 1} / ${items.length}`;
    clear(qLive).append(...ctx.rich(it.q));
    delete opts.dataset.lock;
    clear(opts);
    it.options.forEach((o, k) => opts.append(h('button', { type: 'button', class: 'tq-opt', dataset: { k: String(k) }, onclick: (e) => choose(k, e.currentTarget) }, o)));
    fb.className = 'tq-fb idle';
    clear(fb).append(h('p', { class: 'tq-hint' }, '答えを押してください'));                       // 答えを選ぶ前も、同じ場所に文を出す
    if (kb) { kb.clear(); markMel(it); }
  };
  const choose = (k, el) => {
    const it = items[i];
    if (opts.dataset.lock) return;
    if (kb) { const notes = diatonicByName(it.chords[k]).notes; markChord(kb, notes); markMel(it); playMel(it, notes.map(midiOf)); }
    if (k === it.answer) {
      opts.dataset.lock = '1';
      opts.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      el.classList.add('ok');
      fb.className = 'tq-fb ok'; clear(fb).append(h('p', {}, '✓ ', ...ctx.rich(it.ok || 'せいかい！')));
      ctx.log('quiz', { i, k, ok: 1 });
      if (i + 1 < items.length) fb.append(btn('次の問題 ▶', () => { i++; render(); }, 'primary tq-next'));
      else { root.classList.add('is-done'); fb.append(h('p', { class: 'tq-all' }, `✓ ${items.length > 1 ? `${items.length}問とも、` : ''}できました`)); done(); }
    } else {
      el.classList.add('ng'); el.disabled = true;
      fb.className = 'tq-fb ng'; clear(fb).append(h('p', {}, ...ctx.rich(Array.isArray(it.ng) ? it.ng[k] : ngs(it)[0])));
      ctx.log('quiz', { i, k, ok: 0 });
    }
    seeBelow(fb);
  };
  root.append(h('div', { class: 'tq-head' }, h('b', {}, 'クイズ'), count, kb ? playBtn('メロディを聴く', () => { ctx.log('fitmel', { i }); playMel(items[i]); }, 'tq-mel') : null), ...(kb ? [kb.el] : []), stack(qLive, gQ), stack(opts, gO), stack(fb, gF));
  render();
  return root;
}

// ---- scale: スケールを鍵盤に出して、聴く（scales が2つなら、聴きくらべ）。listen: ▶ を全部押したら ✓ ----
function scaleWidget(spec, ctx) {
  const list = spec.scales.map((s) => ({ ...s, notes: buildScale(N(s.tonic), PATTERNS[s.pattern] || s.pattern) }));
  const heard = new Set();
  const done = spec.listen ? ctx.task('listen', () => restPress('▶ のボタン', [...bar.querySelectorAll('button')].filter((b, k) => !heard.has(k)))) : null;
  let cur = 0;
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const render = () => {
    const s = list[cur];
    showScale(kb, s.notes);
    clear(info).append(namesRow(s.notes));                                  // どのスケールか = 光っているボタン・全音と半音の並び = 鍵盤の下の札。ここには、音の名前だけ（2026-12-29: 同じことを何度も書かない）
    bar.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const cnt = counter(list.length, done);
  const bar = h('div', { class: 'th-row wrap' }, ...list.map((s, k) => playBtn(s.label, (e) => {
    cur = k; render(); ctx.log('scale', { k });
    heard.add(k); e.currentTarget.classList.add('tried'); cnt.set(heard.size);
    if (done && heard.size === list.length) { done(); doneMark(bar); }
    playScale(ctx, kb, s.notes);
  })), cnt.el);
  render();
  if (spec.listen) cue(bar.querySelectorAll('button'), 'each');
  return h('div', { class: 'tw tw-scale' }, pressLine(list.length > 1 ? 'ボタンを押すと、スケールが鳴ります。2つを聴き比べよう' : 'ボタンを押すと、スケールが鳴ります'), bar, kb.el, info);
}

// ---- stairs: スケールを、階段の絵で（段の高さ = 半音の数）----
function stairs(spec, ctx) {
  const done = ctx.task('listen', () => restPress('▶ のボタン', [play]));
  const notes = buildScale(N(spec.tonic), PATTERNS[spec.pattern] || spec.pattern);
  const base = midiOf(notes[0]);
  const steps = notes.map((x, i) => {
    const up = midiOf(x) - base;
    const s = i > 0 ? midiOf(x) - midiOf(notes[i - 1]) : 0;
    return h('div', { class: `st-step${i > 0 ? (s === 1 ? ' half' : ' whole') : ''}`, style: { '--h': up, '--i': i, '--d': s }, dataset: { i: String(i) } },
      i > 0 ? h('em', { class: `st-rise ${s === 1 ? 'half' : 'whole'}` }, stepChar(s)) : null,
      h('b', {}, nm(x)), h('small', {}, `${i + 1}`));
  });
  const stair = h('div', { class: 'st-stairs' }, ...steps);
  const play = playBtn(spec.label || 'スケール', () => {
    done(); doneMark(play);
    ctx.seq(notes.map((x, i) => ({ notes: [midiOf(x)], dur: i === notes.length - 1 ? STEP_S * 2 : STEP_S, onStart: () => { steps.forEach((e, k) => e.classList.toggle('hit', k === i)); } })), { onEnd: () => { steps.forEach((e) => e.classList.remove('hit')); } });
    ctx.log('stairs', {});
  });
  cue([play]);
  return h('div', { class: 'tw tw-stairs' }, pressLine('ボタンを押すと、階段の下から順に音が鳴ります'), h('div', { class: 'th-row' }, play), stair,
    h('p', { class: 'th-cap' }, '全音の段は、半音の段の2倍の高さです'));
}

// ---- build: スケールを、1音ずつ組み立てる。始まりの音から押して、全音・半音の順に、次の鍵盤を押す ----
//   2026-12-04 のご指摘: 始まりの音（C メジャーなら C）から押す・最後に押した音も、そのまま鳴らす（完成の音で上書きしない）
function build(spec, ctx) {
  const done = ctx.task('do', () => (k < notes.length ? todo(`鍵盤を順に押す（あと${notes.length - k}つ）`) : []));
  const pat = PATTERNS[spec.pattern] || spec.pattern;
  const notes = buildScale(N(spec.tonic), pat);
  const kind = spec.pattern === 'minor' ? 'ナチュラルマイナースケール' : 'メジャースケール';
  let k = 0;                                                   // 次に押す音の番号（0 = 始まりの音）
  const read = readout();
  const chips = h('div', { class: 'tb-pat' }, ...pat.map((s, i) => h('span', { class: 'tb-chip', dataset: { i: String(i) } }, stepChar(s))));
  const listen = playBtn('できたスケールを聴く', () => { playScale(ctx, kb, notes); ctx.log('build', { listen: 1 }); }, 'subtle tb-listen');
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'letter', onKey: (m) => {
    ctx.play([m], { duration: 0.8 });
    if (k >= notes.length) { kb.flash(m); return; }
    const want = midiOf(notes[k]);
    if (m === want) {
      kb.mark(m, 'on', String(k + 1)); kb.flash(m, 'ok', 500);
      ctx.log('build', { k, ok: 1 });
      k++; sync();
      if (k === notes.length) {
        const msg = spec.done || `できました。${nm(notes[0])} から始まる、${kind}です`;
        setRead(read, ctx, msg.startsWith('✓') ? msg : `✓ ${msg}`, 'ok');
        listen.style.visibility = 'visible';
        root.classList.add('is-done'); done();
      }
      return;
    }
    kb.flash(m, 'ng', 500);
    ctx.log('build', { k, m, ok: 0 });
    if (k === 0) { setRead(read, ctx, `始まりの音は ${nm(notes[0])} です。${nm(notes[0])} の鍵盤を探してみよう`, 'ng'); return; }
    const prev = midiOf(notes[k - 1]);
    const d = m - prev, need = want - prev;
    setRead(read, ctx, d <= 0 ? '前の音より、右（高い方）の鍵盤を押してね' : `そこは、${keyName(prev)} から半音${d}つ上です。次は ${need === 1 ? '半音（となりの鍵盤）' : '全音（半音2つ。間に鍵盤を1つ）'} 上`, 'ng');
  } });
  const sync = () => {
    chips.querySelectorAll('.tb-chip').forEach((c, i) => { c.classList.toggle('past', i < k - 1 || k >= notes.length); c.classList.toggle('now', k > 0 && k < notes.length && i === k - 1); });
    if (k === 0) setRead(read, ctx, `1つ目: 始まりの音 ${nm(notes[0])} の鍵盤を押そう`);
    else if (k < notes.length) setRead(read, ctx, `${k + 1}つ目: ${nm(notes[k - 1])} から ${pat[k - 1] === 1 ? '半音（となりの鍵盤）' : '全音（半音2つ）'} 上の鍵盤を押そう`);
  };
  const reset = () => { k = 0; kb.clear(); sync(); listen.style.visibility = 'hidden'; root.classList.remove('is-done'); };          // 場所はとっておく（できたとき、枠が伸びない）
  const root = h('div', { class: 'tw tw-build' }, h('div', { class: 'th-row' }, chips, btn('やり直す', () => { ctx.log('build', { reset: 1 }); ctx.stopSeq(); reset(); }, 'subtle')), kb.el, read, h('div', { class: 'th-row' }, listen));
  reset();
  return root;
}

// ---- startnote: 始める音を変えて、メジャースケールを作る（♯・♭ が入る）----
//   結果の欄は、はじめから同じ高さをとる（最初に選んだとき、枠が大きく伸びない。2026-12-07 のご指摘）
function startnote(spec, ctx) {
  const tried = new Set();
  const need = spec.need || 3;
  const done = ctx.task('do', () => (tried.size < need ? todo(`始める音をあと${need - tried.size}つ押す`, null, [...pickers.querySelectorAll('button')].filter((b) => !tried.has(b.dataset.t))) : []));
  const count = h('span', { class: 'th-count' }, `0 / ${need}`);
  const pickers = h('div', { class: 'th-row wrap' });
  // 始まりの音 t から、鍵盤と説明を作る（音は鳴らさない）
  const areaFor = (t) => {
    const tonic = N(t), notes = buildScale(tonic, PATTERNS.major);
    const lo = midiOf(tonic), hi = midiOf(notes[7]);
    let from = lo; while (isBlack(from)) from--; from -= 1; while (isBlack(from)) from--;
    let to = hi; while (isBlack(to)) to++; to += 1; while (isBlack(to)) to++;
    const kb = makeKeyboard({ from, to, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
    showScale(kb, notes);
    const info = h('div', { class: 'tw-scaleinfo' }, h('b', {}, `${nm(tonic)} メジャースケール`), namesRow(notes));
    return { kb, notes, nodes: [kb.el, info] };
  };
  const ph = h('p', { class: 'th-cap tc-ph' }, `${need}つの音で試してみよう`);
  const ghost = h('div', { class: 'sn-ghost', 'aria-hidden': 'true' }, ...areaFor(spec.tonics[0]).nodes);        // 場所だけとっておく（押すまで、見えない）
  const area = h('div', { class: 'tw-sn-area stack' }, ph, ghost);
  const pick = (t) => {
    const a = areaFor(t);
    area.className = 'tw-sn-area';
    clear(area).append(...a.nodes);
    playScale(ctx, a.kb, a.notes);
    tried.add(t);
    pickers.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.t === t); if (tried.has(b.dataset.t)) b.classList.add('tried'); });
    setCount(count, tried.size, need);
    if (tried.size >= need) { done(); doneMark(root); }
    ctx.log('startnote', { note: t });           // t は記録の時刻の欄なので使わない
  };
  for (const t of spec.tonics) pickers.append(h('button', { type: 'button', class: 'chip', dataset: { t }, onclick: () => pick(t) }, nm(N(t))));
  cue(pickers.querySelectorAll('button'));
  const root = h('div', { class: 'tw tw-startnote' }, h('div', { class: 'th-row' }, pressLine('始める音を押すと、そこからのメジャースケールが鳴ります'), count), pickers, area);
  return root;
}

// ---- movable: 移動ドと固定ド（同じ G メジャースケールを、2通りに呼ぶ）。ここは、ドレミで呼ぶことそのものが中身 ----
function movable(spec, ctx) {
  const done = ctx.task('listen', () => restPress('▶ のボタン', [play]));
  const notes = buildScale(N(spec.tonic), PATTERNS.major);
  const lo = midiOf(notes[0]) - 2, hi = midiOf(notes[7]) + 2;
  const kb = makeKeyboard({ from: isBlack(lo) ? lo - 1 : lo, to: isBlack(hi) ? hi + 1 : hi, labels: 'none', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  showScale(kb, notes);
  const cells = notes.map((x, i) => [h('span', { class: 'mv-c nm' }, nm(x)), h('span', { class: 'mv-c' }, solfa(x)), h('span', { class: 'mv-c' }, SOLFA[i % 7])]);
  const table = h('div', { class: 'mv-table three' },
    h('b', { class: 'mv-h nm' }, '音名'), ...cells.map((c) => c[0]),
    h('b', { class: 'mv-h' }, '固定ド'), ...cells.map((c) => c[1]),
    h('b', { class: 'mv-h mv' }, '移動ド'), ...cells.map((c) => c[2]));
  const play = playBtn(`${nm(notes[0])} メジャースケール`, () => {
    done(); doneMark(play);
    ctx.seq(notes.map((x, i) => ({ notes: [midiOf(x)], dur: i === 7 ? STEP_S * 2 : STEP_S, onStart: () => { kb.flash(midiOf(x), 'hit', STEP_S * 1000); cells.forEach((c, k) => c.forEach((e) => e.classList.toggle('hit', k === i))); } })),
      { onEnd: () => { cells.forEach((c) => c.forEach((e) => e.classList.remove('hit'))); } });
    ctx.log('movable', {});
  });
  cue([play]);
  return h('div', { class: 'tw tw-movable' }, pressLine('ボタンを押すと、スケールが鳴って、下の表の呼び方が順に光ります'), h('div', { class: 'th-row' }, play), kb.el, table);
}

// ---- lower: メジャースケールの 3・6・7番目を半音下げる → ナチュラルマイナー（同主調）----
function lower(spec, ctx) {
  const done = ctx.task('do', () => (down.size < 3 ? todo(`「半音下げる」をあと${3 - down.size}つ押す`, null, [...toggles.querySelectorAll('button')].filter((b) => !down.has(Number(b.dataset.d)))) : []));
  const major = buildScale(N(spec.tonic), PATTERNS.major);
  const down = new Set();
  const kb = makeKeyboard({ from: midiOf(major[0]), to: midiOf(major[7]), labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const cur = () => lowerDegrees(major, [...down]);
  const render = () => {
    const notes = cur();
    showScale(kb, notes);
    for (const d of down) kb.mark(midiOf(notes[d - 1]), 'low');                // 半音下げた音（印の番号は、そのまま）
    clear(info).append(namesRow(notes));
  };
  const label = (d) => (down.has(d) ? `${nm(cur()[d - 1])} を元に戻す` : `${nm(major[d - 1])} を半音下げる`);
  const toggles = h('div', { class: 'th-row wrap' }, ...[3, 6, 7].map((d) => h('button', { type: 'button', class: 'chip', dataset: { d: String(d) }, onclick: (e) => {
    if (down.has(d)) down.delete(d); else down.add(d);
    e.currentTarget.classList.toggle('on', down.has(d));
    e.currentTarget.textContent = label(d);
    render(); ctx.log('lower', { d, on: down.has(d) ? 1 : 0 });
    const m = midiOf(cur()[d - 1]); ctx.play([m], { duration: 0.6 }); kb.flash(m);
    if (down.size === 3) { done(); doneMark(toggles); setRead(msg, ctx, `✓ ${nm(major[0])} マイナースケールになりました。「▶ 今のスケール」で聴いてみよう`, 'ok'); }
    else setRead(msg, ctx, down.size ? `${nm(major[d - 1])} が ${nm(cur()[d - 1])} になりました。あと${3 - down.size}つ` : '');
  } }, label(d))));
  const msg = readout();
  const play = playBtn('今のスケール', () => { playScale(ctx, kb, cur()); ctx.log('lower', { play: 1 }); });
  render();
  cue(toggles.querySelectorAll('button'), 'each');
  const low3 = [3, 6, 7].map((d) => nm(major[d - 1])).join('・');
  return h('div', { class: 'tw tw-lower' }, pressLine(`3つのボタンを押すと、${low3} が半音ずつ下がります`), toggles, h('div', { class: 'th-row' }, play), kb.el, info, msg);
}

// ---- relative: メジャースケールを 6番目から始める → 平行調のマイナー ----
function relative(spec, ctx) {
  const done = ctx.task('listen', () => restPress('▶ のボタン', [...bar.querySelectorAll('button')].filter((b, k) => !heard.has(k))));
  const major = buildScale(N(spec.tonic), PATTERNS.major);
  const minor = rotate(major, 6);
  const heard = new Set();
  let cur = 0;
  const kb = makeKeyboard({ from: midiOf(major[0]), to: midiOf(minor[7]), labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const forms = [{ label: `${nm(major[0])} メジャー（${nm(major[0])} から）`, notes: major }, { label: `${nm(minor[0])} マイナー（${nm(minor[0])} から）`, notes: minor }];
  const render = () => {
    const f = forms[cur];
    showScale(kb, f.notes);
    clear(info).append(namesRow(f.notes));
    bar.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const cnt = counter(2, done);
  const bar = h('div', { class: 'th-row wrap' }, ...forms.map((f, k) => playBtn(f.label, (e) => {
    cur = k; render(); ctx.log('relative', { k });
    heard.add(k); e.currentTarget.classList.add('tried'); cnt.set(heard.size);
    if (heard.size === 2) { done(); doneMark(bar); }
    playScale(ctx, kb, f.notes);
  })), cnt.el);
  render();
  cue(bar.querySelectorAll('button'), 'each');
  return h('div', { class: 'tw tw-relative' }, pressLine('2つのボタンを押して、聴き比べよう'), bar, kb.el, info);
}

// ---- コードの表示（共通）: 鍵盤に、ルート・3度・5度・7度の印。下に、半音の数 ----
const ROLE = ['R', '3', '5', '7'], ROLE_CLS = ['r1', 'r3', 'r5', 'r7'];
function markChord(kb, notes) {
  kb.clear();
  notes.forEach((x, i) => kb.mark(midiOf(x), `on ${ROLE_CLS[i]}`, ROLE[i]));
}
//   show: 出す行（'third'・'fifth'・'seventh' の配列）。2026-12-29: その1枚で習う行だけを出す（まだ習っていない 5度・7度の数まで、いつも並んでいた）
function countLines(notes, focus = null, show = null) {
  const d = describeChord(notes);
  const r = nm(notes[0]);
  const rows = [['third', `${r} → ${nm(notes[1])}: 半音${d.third}つ（${thirdWord(d.third)}）`, d.third === 4 ? 'メジャー' : d.third === 3 ? 'マイナー' : ''],
    ['fifth', `${r} → ${nm(notes[2])}: 半音${d.fifth}つ（${fifthWord(d.fifth)}）`, '']];
  if (notes.length >= 4) rows.push(['seventh', `${r} → ${nm(notes[3])}: 半音${d.seventh}（${seventhWord(d.seventh)}）`, d.seventh === 11 ? 'M7' : d.seventh === 10 ? '7' : '']);
  const list = show ? rows.filter((x) => show.includes(x[0])) : rows;
  return h('ul', { class: 'tc-count', style: { '--lines': list.length } }, ...list.map(([k, t, tag]) => h('li', { class: `${k}${focus === k ? ' focus' : ''}` }, h('i', { class: `dot ${k}` }), t, tag ? h('em', {}, tag) : null)));
}
const notesText = (notes) => notes.map(nm).join('・');
// コードの名前と、音の名前を、1行で（「Dm　D・F・A」）
const chordLine = (name, notes) => h('div', { class: 'tc-line' }, h('b', { class: 'tc-name' }, name), h('span', { class: 'tc-notes' }, notesText(notes)));

// ---- chord: 1つ・いくつかのコードを、聴きくらべる（ルート・3度・5度・7度の印と、半音の数）----
function chordWidget(spec, ctx) {
  const list = spec.chords.map((c) => ({ ...c, notes: c.notes.map(N) }));
  const done = spec.listen ? ctx.task('listen', () => restPress('▶ のボタン', btns.filter((b, k) => !heard.has(k)))) : null;
  const heard = new Set();
  let cur = 0;
  const show = spec.count ? (Array.isArray(spec.show) ? spec.show : [spec.count]) : null;          // 半音の数の行（count の行だけ。show で、ほかの行も）
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const render = () => {
    const c = list[cur], d = describeChord(c.notes);
    markChord(kb, c.notes);
    clear(info).append(chordLine(c.label || d.symbol, c.notes), ...(show ? [countLines(c.notes, show.length > 1 ? spec.count : null, show)] : []));
    btns.forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const hear = (k, arp = false) => {
    cur = k; render();
    hearChord(ctx, kb, list[k].notes, arp);
    heard.add(k); btns[k].classList.add('tried'); cnt.set(heard.size); ctx.log('chord', { k, arp: arp ? 1 : 0 });
    if (done && heard.size === list.length) { done(); doneMark(bar); }
  };
  const cnt = counter(list.length, done);
  const btns = list.map((c, k) => playBtn(c.label || describeChord(c.notes).symbol, () => hear(k)));
  const bar = h('div', { class: 'th-row wrap' }, ...btns, btn('ばらして聴く', () => hear(cur, true), 'subtle th-arp'), cnt.el);
  render();
  if (spec.listen) cue(btns, 'each');
  return h('div', { class: 'tw tw-chord' }, pressLine(list.length > 1 ? 'ボタンを押すと、コードが鳴ります。聴き比べよう' : 'ボタンを押すと、3つの音が同時に鳴ります'), bar, kb.el, info);
}

// スケールの音を「1つ飛ばし」で重ねる様子（C・(D)・E・(F)・G）。とばす音は、うすく
function skipRow(scale, deg, size) {
  const n = size * 2 - 1;
  return h('div', { class: 'tc-skip', role: 'img', 'aria-label': `${Array.from({ length: size }, (_, i) => nm(scale[(deg - 1 + i * 2) % 7])).join('・')}` },
    ...Array.from({ length: n }, (_, i) => h('span', { class: i % 2 ? 'sk' : 'pk' }, nm(scale[(deg - 1 + i) % 7]))));
}

// ---- chords: ダイアトニックコード（Ⅰ〜Ⅶ のボタン）。size = 3 か 4。押すと、その駒も出る。全部押すと ✓ ----
//   説明の欄は、押す前から同じ高さをとる（押すと、駒・名前・音・半音の数が出る）。中央にそろえる（2026-12-07 のご指摘: 左寄り・押すたびにガタガタ・枠が伸びる）
function chords(spec, ctx) {
  const done = ctx.task('listen', () => {
    const els = [...pads.querySelectorAll('button')].filter((b) => !seen.has(Number(b.dataset.deg)));
    const names = els.map((b) => ROMAN[Number(b.dataset.deg) - 1]).join('・');          // 残りが少ないときは、どれが残っているかを名前で
    return !els.length ? [] : todo(els.length > 3 ? `Ⅰ〜Ⅶ を全部押す（あと${els.length}つ）` : `${names} を押す`, `まだ押していない ${names} を押す`, els);
  });
  const size = spec.size || 3;
  const tonic = N(spec.tonic || 'C4');
  const scale = buildScale(tonic);
  const seen = new Set();
  let cur = null;
  const kb = makeKeyboard({ from: midiOf(tonic), to: size === 4 ? midiOf(tonic) + 21 : midiOf(tonic) + 17, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const body = h('div', { class: 'tc-body' });
  const tall = h('div', { class: 'tc-body tc-ghost', 'aria-hidden': 'true' });          // 場所とり: 読み方がいちばん長い Ⅶ の高さ（Ⅶ を押したとき、欄が伸びない）
  const ph = h('p', { class: 'th-cap tc-ph' }, '');
  const info = h('div', { class: 'tc-info with-pz stack' }, ph, body, tall);
  const fill = (deg, into = body) => {
    const notes = diatonicChord(tonic, deg, size), d = describeChord(notes, deg);
    clear(into).append(h('div', { class: 'tc-pzname' }, coursePiece(ctx, d.roman), h('b', { class: 'tc-name' }, `${d.roman}（${d.symbol}）`)),         // 駒は、コードの名前の真上（2026-12-05 のご指定）
      h('span', { class: 'tc-say' }, `読み方: ${readingOf(d.roman)}（${readingOf(d.symbol)}）`), skipRow(scale, deg, size));
    return notes;
  };
  fill(1); fill(7, tall);                                      // 場所だけとっておく（押すまで、見えない）
  const pick = (deg, arp = false) => {
    cur = deg;
    const notes = fill(deg);
    markChord(kb, notes);
    info.classList.add('live');
    hearChord(ctx, kb, notes, arp);
    seen.add(deg);
    pads.querySelectorAll('button').forEach((b) => { const k = Number(b.dataset.deg); b.classList.toggle('on', k === deg); b.classList.toggle('tried', seen.has(k)); });
    setCount(count, seen.size, 7);
    arpBtn.disabled = false;
    if (seen.size === 7) { done(); doneMark(pads); }
    ctx.log('chords', { size, deg, arp: arp ? 1 : 0 });
  };
  const pads = h('div', { class: 'tc-pads' }, ...ROMAN.map((r, i) => h('button', { type: 'button', class: 'chip tc-pad', dataset: { deg: String(i + 1) }, onclick: () => pick(i + 1) }, h('b', {}, r), h('small', {}, nm(scale[i])))));
  const count = h('span', { class: 'th-count' }, '0 / 7');
  const arpBtn = btn('ばらして聴く', () => { if (cur) pick(cur, true); }, 'subtle th-arp');
  arpBtn.disabled = true;
  cue(pads.querySelectorAll('button'));
  return h('div', { class: 'tw tw-chords' }, h('div', { class: 'th-row' }, pressLine(`Ⅰ〜Ⅶ を押すと、その音から重ねた${size === 4 ? '4和音' : 'コード'}が鳴ります`), count), pads, kb.el, info, h('div', { class: 'th-row' }, arpBtn));
}

// ---- keychords: ほかのキーのダイアトニックコード（2026-12-29）。上の段 = C メジャーキー（見本）・下の段 = 選んだキー。
//   度数（ローマ数字）と、メジャー・マイナーの並びは同じで、コードの名前だけが変わる。キーを選ぶと、Ⅰ → Ⅳ → Ⅴ → Ⅰ が鳴る・コードを押すと、その音が鳴る
//   keys: 選べるキー / need: 選ぶキーの数（これで「できた」）
function keychords(spec, ctx) {
  const need = spec.need || 2;
  const tried = new Set();
  const done = ctx.task('do', () => {
    const els = [...pickers.querySelectorAll('button')].filter((b) => !tried.has(b.dataset.t)), n = need - tried.size;
    return n <= 0 ? [] : todo(`キーをあと${n}つ押す`, `${els.map((b) => b.textContent).join('・')} のうち${n}つを押す`, els);
  });
  const chordsIn = (t) => ROMAN.map((_, i) => {
    let notes = diatonicChord(N(t), i + 1, 3);
    if (midiOf(notes[0]) > 71) notes = notes.map((x) => note(x.l, x.a, x.o - 1));          // 鍵盤（C4〜G5）に収まる高さに
    return { notes, ...describeChord(notes, i + 1) };
  });
  const label = (s) => [h('span', {}, s.replace('(♭5)', '')), h('small', {}, /\(♭5\)/.test(s) ? '(♭5)' : '')];
  const kb = makeKeyboard({ from: 'C4', to: 'G5', labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const read = readout();
  const rowOf = (t) => {
    const list = chordsIn(t);
    const pads = list.map((c, i) => h('button', { type: 'button', class: 'chip kc-pad', dataset: { deg: String(i + 1) }, 'aria-label': `${nm(N(t))} メジャーキーの ${c.roman}: ${c.symbol}`, onclick: () => press(t, c, i) }, ...label(c.symbol)));
    return { list, pads };
  };
  const light = (el, ms) => { el.classList.add('on'); setTimeout(() => el.classList.remove('on'), ms); };
  const press = (t, c, i) => {
    markChord(kb, c.notes);
    hearChord(ctx, kb, c.notes);
    root.querySelectorAll('.kc-pad.sel').forEach((b) => b.classList.remove('sel'));
    root.querySelectorAll(`.kc-row[data-key="${t}"] .kc-pad`)[i].classList.add('sel');
    setRead(read, ctx, `${nm(N(t))} メジャーキーの ${c.roman} = ${c.symbol}（${notesText(c.notes)}）`);
    ctx.log('keychord', { tonic: nm(N(t)), deg: i + 1 });
  };
  const base = rowOf('C4');
  const rowLabel = h('b', { class: 'kc-lab' }, '選んだキー');
  const row = h('div', { class: 'kc-row', dataset: { key: '' } }, ...base.list.map(() => h('span', { class: 'chip kc-pad empty', 'aria-hidden': 'true' }, h('span', {}, '–'), h('small', {}, ''))));
  const count = h('span', { class: 'th-count' }, `0 / ${need}`);
  const pickers = h('div', { class: 'kc-keys' });
  const pick = (t) => {
    const r = rowOf(t);
    rowLabel.textContent = `${nm(N(t))} メジャーキー`;
    row.dataset.key = t;
    clear(row).append(...r.pads);
    root.querySelectorAll('.kc-pad.sel').forEach((b) => b.classList.remove('sel'));
    kb.clear(); setRead(read, ctx, 'コードの名前を押すと、音が鳴ります');
    ctx.seq([1, 4, 5, 1].map((deg, k) => ({ notes: voiceForPlay(r.list[deg - 1].notes), dur: k === 3 ? sec(1.5) : sec(0.7), next: sec(0.72), onStart: () => light(r.pads[deg - 1], sec(0.62) * 1000) })));
    tried.add(t);
    pickers.querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.t === t); if (tried.has(b.dataset.t)) b.classList.add('tried'); });
    setCount(count, tried.size, need);
    if (tried.size >= need) { done(); doneMark(root); }
    seeBelow(read);          // スマホ: 出てきたコードの名前が、下にかくれないように
    ctx.log('keychords', { tonic: nm(N(t)) });
  };
  for (const t of spec.keys) pickers.append(h('button', { type: 'button', class: 'chip', dataset: { t }, onclick: () => pick(t) }, nm(N(t))));
  const root = h('div', { class: 'tw tw-keychords' }, h('div', { class: 'th-row kc-top' }, pressLine('G・D・F を押すと、そのキーのコードの名前が出ます'), pickers, count), kb.el,
    h('div', { class: 'kc-head', 'aria-hidden': 'true' }, ...base.list.map((c) => h('span', {}, ...label(c.roman)))),
    h('b', { class: 'kc-lab' }, 'C メジャーキー'), h('div', { class: 'kc-row base', dataset: { key: 'C4' } }, ...base.pads),
    rowLabel, row, read);
  cue(pickers.querySelectorAll('button'));
  setRead(read, ctx, 'コードの名前を押すと、音が鳴ります');
  return root;
}

// ---- third: 3度を半音下げる（メジャー ↔ マイナー）----
function third(spec, ctx) {
  const done = ctx.task('listen', () => (heard.has('m') ? [] : todo('「3度を半音下げる」を押す', null, [tg])));
  const root = N(spec.root || 'C4');
  const major = diatonicChord(root, 1, 3);
  const minor = [major[0], note(major[1].l, major[1].a - 1, major[1].o), major[2]];
  let low = false;
  const heard = new Set();
  const kb = makeKeyboard({ from: midiOf(root), to: midiOf(root) + 12, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const cur = () => (low ? minor : major);
  const render = () => {
    const notes = cur(), d = describeChord(notes);
    markChord(kb, notes);
    clear(info).append(chordLine(d.symbol, notes), countLines(notes, null, ['third']));
    tg.classList.toggle('low', low);
  };
  const hear = (arp = false) => {
    const notes = cur();
    hearChord(ctx, kb, notes, arp);
    heard.add(low ? 'm' : 'M');
    if (heard.has('m')) { done(); doneMark(wrap); }                  // 3度を下げて、マイナーコードを聴いたら、できた（もとの C とくらべるのは、「▶ いまのコード」で）
  };
  const tg = h('button', { type: 'button', class: 'chip primary-ish swap', onclick: () => { low = !low; render(); hear(); ctx.log('third', { low: low ? 1 : 0 }); } },         // 2つの文を重ねる（長いほうの幅をとる。切りかえても、折り返しが変わらない）
    h('span', { class: 'sw sw-a' }, `3度（${nm(major[1])}）を 半音下げる`), h('span', { class: 'sw sw-b' }, `3度（${nm(minor[1])}）を 半音上げる`));
  const play = playBtn('今のコード', () => { hear(); ctx.log('third', { play: 1 }); });
  const wrap = h('div', { class: 'th-row wrap' }, play, tg, btn('ばらして聴く', () => { hear(true); ctx.log('third', { arp: 1 }); }, 'subtle th-arp'));
  render();
  cue([tg]);
  return h('div', { class: 'tw tw-third' }, pressLine(`「3度（${nm(major[1])}）を 半音下げる」を押すと、メジャーがマイナーに変わります`), wrap, kb.el, info);
}

// ---- grid7: 3度（長・短）と 7度（長・短）の組み合わせ 4つ ----
function grid7(spec, ctx) {
  const done = ctx.task('listen', () => restPress('マス', cells.filter((c) => !heard.has(c.dataset.name))));
  const root = N(spec.root || 'C4');
  const r = midiOf(root);
  const kb = makeKeyboard({ from: r, to: r + 12, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const body = h('div', { class: 'tc-body' }), tall = h('div', { class: 'tc-body tc-ghost', 'aria-hidden': 'true' });
  const ph = h('p', { class: 'th-cap tc-ph' }, '');
  const info = h('div', { class: 'tc-info stack' }, ph, body, tall);
  const heard = new Set();
  let curNotes = null;
  // ルートから、音名を steps 個すすめた音で、半音 semis 上になるもの（♯・♭ は、ここで決まる）
  const above = (steps, semis) => { const L = root.l + steps, l = L % 7, o = root.o + Math.floor(L / 7); return note(l, r + semis - (12 * (o + 1) + LETTER_PC[l]), o); };
  const make = (t3, t7) => [root, above(2, t3), above(4, 7), above(6, t7)];
  const fillInfo = (notes, d, into = body) => clear(into).append(chordLine(d.symbol, notes), h('span', { class: 'tc-say' }, `読み方: ${readingOf(d.symbol)}`));
  { const n0 = make(4, 11), n1 = make(3, 11); fillInfo(n0, describeChord(n0)); fillInfo(n1, describeChord(n1), tall); }              // 場所だけとっておく（押すまで、見えない）。いちばん長い読み方 = CmM7
  const cells = [];
  const grid = h('div', { class: 'g7' },
    h('span', { class: 'g7-c' }), h('b', { class: 'g7-h' }, '7度: 半音11', h('small', {}, '長7度')), h('b', { class: 'g7-h' }, '7度: 半音10', h('small', {}, '短7度')),
    ...[[4, '3度: 半音4', '長3度'], [3, '3度: 半音3', '短3度']].map(([t3, a, b]) => [h('b', { class: 'g7-h row' }, a, h('small', {}, b)), ...[11, 10].map((t7) => {
      const notes = make(t3, t7), d = describeChord(notes);
      const el = h('button', { type: 'button', class: 'chip g7-cell', dataset: { name: d.symbol }, onclick: () => {
        curNotes = notes;
        markChord(kb, notes);
        fillInfo(notes, d); info.classList.add('live');
        hearChord(ctx, kb, notes);
        cells.forEach((c) => c.classList.toggle('on', c === el)); el.classList.add('tried');
        arpBtn.disabled = false;
        heard.add(d.symbol); cnt.set(heard.size); ctx.log('grid7', { name: d.symbol });
        if (heard.size === 4) { done(); doneMark(grid); }
      } }, h('b', {}, d.symbol));
      cells.push(el); return el;
    })]).flat());
  const arpBtn = btn('ばらして聴く', () => { if (curNotes) { hearChord(ctx, kb, curNotes, true); ctx.log('grid7', { arp: 1 }); } }, 'subtle th-arp');
  arpBtn.disabled = true;
  const cnt = counter(4, done);
  cue(cells);
  return h('div', { class: 'tw tw-grid7' }, pressLine('4つのマスを押して、聴き比べよう'), grid, h('div', { class: 'th-row' }, arpBtn, cnt.el), kb.el, info);
}

// メジャーコード・マイナーコード・そのどちらでもない（Ⅶm(♭5)。3度は短3度でも、5度が完全5度でない）
const kindOf = (c) => (c.fifth !== 7 ? 'special' : c.quality);

// ---- chordlist: ダイアトニックコードの一覧（駒の絵。押すと鳴る）----
function chordlist(spec, ctx) {
  const names = spec.size === 4 ? DIATONIC_SEVENTHS : DIATONIC_TRIADS;
  const say = h('p', { class: 'cl-say', 'aria-live': 'polite' }), tall = h('p', { class: 'cl-say cl-room', 'aria-hidden': 'true' });
  const four = spec.size === 4;
  const show = (n, into = say) => {
    const c = diatonicByName(n);
    clear(into).append(h('b', {}, `${n}（${c.symbol}）`), h('span', {}, `読み方: ${readingOf(n)}（${readingOf(c.symbol)}）`));
    if (!four) into.append(h('small', {}, { major: 'メジャーコード', minor: 'マイナーコード' }[kindOf(c)] || '特別な形'));
  };
  const chips = names.map((n) => {
    const c = diatonicByName(n);
    const el = h('button', { type: 'button', class: `tl-chip ${c.quality}`, dataset: { chord: n }, 'aria-label': `${n}（${c.symbol}）`, onclick: () => {
      hearChord(ctx, null, c.notes);
      show(n); say.classList.add('live');
      el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 700);
      ctx.log('clist', { n });
    } }, coursePiece(ctx, n, 'tl-pz'), spec.size !== 4 ? h('em', { class: kindOf(c) }, { major: 'メジャー', minor: 'マイナー' }[kindOf(c)] || '特別') : null, h('span', {}, notesText(c.notes)));
    return el;
  });
  cue(chips);
  show(four ? 'Ⅶm7(♭5)' : 'Ⅶm(♭5)', tall);                    // いちばん長い文の高さを、いつもとっておく（どの駒を押しても、枠が動かない）
  return h('div', { class: 'tw tw-clistbox' }, pressLine('駒を押すと、コードが鳴って読み方が出ます'), h('div', { class: 'tw-clist' }, ...chips), h('div', { class: 'cl-saybox' }, say, tall));
}

// ---- majmin: 7つのうち、メジャーコードになる3つ → マイナーコードになる3つ、を押して覚える（2026-12-30 のご指摘: ダイアトニックコードを覚えるのに苦戦していた。「1・4・5 はメジャー」と率直に）----
function majmin(spec, ctx) {
  // 3つのメジャーを押したあとに、マイナーの3つが残っていることに気づかず、「次へ」が押せないまま止まった（2人目の観察。2026-12-31）。まだの組を、両方とも一覧に出す。どれが答えかは、示さない
  const done = ctx.task('do', () => groups.slice(step).map((g, k) => { const n = k === 0 ? left() : 3; return { s: `${g.name}を${n}つ押す`, l: `${g.name}になるものを押す（あと${n}つ）`, els: [] }; }));
  const list = DIATONIC_TRIADS.map((n) => { const c = diatonicByName(n); return { ...c, quality: kindOf(c) }; });
  const groups = [{ q: 'major', name: 'メジャーコード', say: 'メジャー' }, { q: 'minor', name: 'マイナーコード', say: 'マイナー' }];
  const found = new Set();
  let step = 0;
  const line = pressLine('');
  const read = readout();
  const pads = list.map((c, i) => h('button', { type: 'button', class: 'chip mm-pad', dataset: { deg: String(i + 1) }, 'aria-label': `${i + 1}番目 ${ROMAN[i]}`, onclick: () => press(i) },
    h('small', {}, `${i + 1}番目`), h('b', {}, ROMAN[i]), h('em', {}, '')));
  const left = () => list.filter((c, i) => c.quality === groups[step].q && !found.has(i)).length;
  const sync = () => {
    const g = groups[step];
    line.lastChild.textContent = g ? `${g.name}になる3つを押そう（あと${left()}つ）` : '全部押せました';
  };
  const press = (i) => {
    const c = list[i], g = groups[step];
    hearChord(ctx, null, c.notes);
    if (!g || found.has(i)) return;
    const ok = c.quality === g.q;
    ctx.log('majmin', { deg: i + 1, step, ok: ok ? 1 : 0 });
    if (!ok) {
      pads[i].classList.remove('ng'); void pads[i].offsetWidth; pads[i].classList.add('ng');
      setRead(read, ctx, i === 6 ? 'Ⅶ だけは特別な形です（メジャーでもマイナーでもありません）' : `${ROMAN[i]} は${groups[1 - step].name}です`, 'ng');
      return;
    }
    found.add(i); pads[i].classList.add(g.q); pads[i].querySelector('em').textContent = g.say;
    setRead(read, ctx, `${ROMAN[i]} は${g.name}（${c.symbol}）`, 'ok');
    if (left() === 0) {
      step++;
      if (step === 1) setRead(read, ctx, '「1・4・5 はメジャー」と覚えましょう', 'ok');
      else { pads[6].classList.add('special'); pads[6].querySelector('em').textContent = 'm(♭5)'; setRead(read, ctx, '残りの 2・3・6 はマイナー。Ⅶ だけが特別です', 'ok'); root.classList.add('is-done'); done(); }
    }
    sync();
  };
  const root = h('div', { class: 'tw tw-majmin' }, line, h('div', { class: 'mm-pads' }, ...pads), read);
  sync();
  return root;
}

// ---- tryui: この画面の使い方（第1章の最初の1枚）。青い下線の言葉・鍵盤やマス・「◀ 戻る」を、実際に押してみる（2026-12-30 のご指摘: どれも、説明されるまで気づかなかった）----
function tryui(spec, ctx) {
  const done = ctx.task('do', () => [
    { s: '青い下線の「音名」を押す', els: [term.querySelector('.gl-term')] }, { s: 'ド・ミ・ソ のどれかを押す', els: [cells[0]] }, { s: '左下の「◀ 戻る」を押す', els: [document.getElementById('th-prev')] },
  ].filter((x, i) => !state[i]).map((x) => ({ ...x, l: x.s, els: x.els.filter(Boolean) })));
  const state = [false, false, false];
  const read = readout();
  const cells = ['C4', 'E4', 'G4'].map((k) => h('button', { type: 'button', class: 'iv-cell', dataset: { key: k }, onclick: () => { ctx.play([M(k)], { duration: 0.9 }); mark(1); } }, h('b', {}, solfa(N(k)))));
  const term = h('p', { class: 'tu-try' }, ...ctx.rich('『音名』'));
  const rows = [
    ['青い下線の言葉を押すと、説明が出ます', term],
    ['鍵盤やマス、ボタンを押すと、音が鳴ります', h('div', { class: 'tu-try tu-cells' }, ...cells)],
    ['「◀ 戻る」を押すと、前の1枚に戻れます', h('p', { class: 'tu-try tu-back' }, '左下の「◀ 戻る」を押してみよう')],
  ].map(([text, el], i) => h('li', { class: 'tu-row', dataset: { i: String(i) } }, h('i', { class: 'tu-no', 'aria-hidden': 'true' }, String(i + 1)), h('div', { class: 'tu-main' }, h('p', { class: 'tu-text' }, text), el)));
  const cur = () => state.indexOf(false);
  const sync = () => {
    const k = cur();
    rows.forEach((r, i) => { r.classList.toggle('done', state[i]); r.classList.toggle('now', i === k); r.querySelector('.tu-no').textContent = state[i] ? '✓' : String(i + 1); });
    cells[0].classList.toggle('th-cue', k === 1);
    const t = term.querySelector('.gl-term'); if (t) t.classList.toggle('th-cue', k === 0);
    if (ctx.cueBack) ctx.cueBack(k === 2);
  };
  const mark = (i) => {
    if (state[i]) return;
    state[i] = true; ctx.log('tryui', { i }); sync();
    if (ctx.sync) ctx.sync();                                  // 用語の説明が開いた印（body の class）で進むので、クリックを待たずに、残りを数え直す
    if (cur() < 0) { setRead(read, ctx, '✓ 準備ができました。「次へ」で始めましょう', 'ok'); root.classList.add('is-done'); done(); }
  };
  const root = h('div', { class: 'tw tw-tryui' }, h('ol', { class: 'tu-list' }, ...rows), read);
  // 用語の説明は、画面全体の部品（glossarypop.js）が開く。開いたことは、body の印（gl-open）で分かる
  const mo = new MutationObserver(() => { if (!root.isConnected) { mo.disconnect(); return; } if (document.body.classList.contains('gl-open')) { mark(0); mo.disconnect(); } });
  mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  if (ctx.onBack) ctx.onBack(() => mark(2));
  sync();
  return root;
}

// ---- コード進行（prog・compose で共通）: 駒の絵（このゲームの駒と同じ）----
// 盤のマスを、鳴らす手順にする。1マス = 1つのコード。「→」は、前と同じコードを、もう一度鳴らす（ゲームと同じ。2026-12-04 のご指摘）。空きは、休み（空きのあとの「→」も休み）
//   進行の音の高さは、ゲームの盤と同じ（ルート C3〜B3 + 1オクターブ下のベース。core/theory.js の voiceForPlay）
export function progSteps(cells, light = () => {}) {
  let prev = null;
  return cells.map((name, i) => {
    const c = name && name !== '→' ? diatonicByName(name) : null;
    if (c) prev = c;
    else if (!name) prev = null;                   // 空きのあとの「→」は、休みを繰り返す（ゲームの resolveChordAtStep と同じ）
    const use = c || (name === '→' ? prev : null);
    return { notes: use ? voiceForPlay(use.notes) : [], dur: CHORD_S * 0.94, next: CHORD_S, onStart: () => light(i) };
  });
}

// ---- prog: コード進行を聴く（いくつかを、聴きくらべ）----
function prog(spec, ctx) {
  const done = ctx.task('listen', () => restPress('▶ のボタン', rows.filter((r, k) => !heard.has(k)).map((r) => r.querySelector('button'))));
  const heard = new Set();
  const cnt = counter(spec.items.length, done);
  const rows = spec.items.map((it, k) => {
    const cells = it.cells.map((n) => coursePiece(ctx, n, 'tp-chip'));
    const light = (ci) => cells.forEach((c, j) => c.classList.toggle('hit', j === ci));
    // fn: 駒の下に、働き（T・SD・D）の札（コードの働きの章）。「→」は、札なし
    const cols = spec.fn ? cells.map((c, ci) => h('div', { class: 'tp-col' }, c, h('small', { class: `tp-fn ${FUNCTION_OF[it.cells[ci]] || 'none'}` }, FUNCTION_OF[it.cells[ci]] || ''))) : cells;
    const play = playBtn(it.label, () => {
      heard.add(k); row.classList.add('tried'); cnt.set(heard.size);
      if (heard.size === spec.items.length) { done(); doneMark(wrap); }
      ctx.seq(progSteps(it.cells, light), { onEnd: () => light(-1) });
      ctx.log('prog', { k });
    });
    const row = h('div', { class: 'tp-row', dataset: { k: String(k) } }, h('div', { class: 'tp-head' }, play, it.note ? h('span', { class: 'tp-note' }, it.note) : null), h('div', { class: `tp-cells${spec.fn ? ' withfn' : ''}`, style: { '--cols': it.cells.length } }, ...cols));
    return row;
  });
  cue(rows.map((r) => r.querySelector('button')));
  const wrap = h('div', { class: 'tw tw-prog' }, cnt.el ? h('div', { class: 'th-row' }, cnt.el) : null, ...rows);
  return wrap;
}

// ---- compose: 自分でコード進行を作る（4つのマス + 駒の一覧）----
//   置き方（2026-12-07 のご指定: 本番の盤と同じように、ドラッグでも駒を運べる）:
//     ・下の駒を、上のマスへ ドラッグして置く（マスの駒が入れかわる）/ 下の駒を押す → 1番から順に入る
//     ・マスの駒を ドラッグして、別のマスへ動かす（先に駒があれば、入れかえ）/ マスの外へ ドラッグして、はずす / 押しても、はずせる
//   指でもマウスでも同じ（ポインターイベント）。ドラッグの途中は、駒の絵がついてくる（指のときは、指より少し上）
function compose(spec, ctx) {
  const done = ctx.task('do', () => { const n = cells.filter((x) => !x).length; return n ? todo(`駒をあと${n}つ置いて「▶ 聴く」を押す`) : todo('「▶ 聴く」を押す', null, [play]); });
  const size = spec.size || 4;
  const cells = Array(size).fill(null);
  const msg = readout();
  const slots = h('div', { class: 'tp-cells compose', style: { '--cols': size } });
  let quiet = 0;                                   // ドラッグを終えた直後（この時刻まで。ブラウザが、すぐあとに出す click を、数えない）は、押した扱いにしない
  const rest = '下の駒を上のマスへドラッグしよう（押すと1番から順に入ります）';
  const chordOf = (i) => (cells[i] === '→' ? diatonicByName([...cells.slice(0, i)].reverse().find((x) => x && x !== '→')) : diatonicByName(cells[i]));
  const hear = (i) => { const c = cells[i] ? chordOf(i) : null; if (c) { ctx.stopSeq(); ctx.play(voiceForPlay(c.notes), { duration: 1.0 }); } };
  const afterPut = () => setRead(msg, ctx, cells.includes(null) ? '続けて、駒を選ぼう' : '4つそろいました。「▶ 聴く」で聴いてみよう');
  const bad0 = () => setRead(msg, ctx, '「→」は前と同じコードを鳴らす駒です。1番目には、ほかのコードを入れましょう', 'ng');
  // 下の駒を、i 番目のマスに入れる（先の駒は、おきかわる）
  const putAt = (i, n, how) => {
    if (n === '→' && i === 0) { bad0(); return false; }
    cells[i] = n; render(); ctx.log('compose', { put: n, i, how }); hear(i); afterPut();
    return true;
  };
  const removeAt = (i, how) => { ctx.stopSeq(); cells[i] = null; render(); ctx.log('compose', { rm: i, how }); setRead(msg, ctx, rest); };
  const moveTo = (from, to) => {
    if (from === to) return;
    const next = cells.slice();
    [next[from], next[to]] = [next[to], next[from]];           // 空いていれば、移るだけ・駒があれば、入れかわる
    if (next[0] === '→') { bad0(); render(); return; }          // 「→」が1番目になる動きは、取り消す
    cells.splice(0, cells.length, ...next);
    render(); ctx.log('compose', { move: from, to }); hear(to);
  };
  // ---- ドラッグ ----
  const slotAt = (x, y) => { const e = document.elementFromPoint(x, y); const s = e && e.closest ? e.closest('.tp-slot') : null; return s && slots.contains(s) ? Number(s.dataset.i) : -1; };
  const begin = (e, name, from) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId, touch = e.pointerType === 'touch';
    let moving = false, ghost = null, over = -1;
    const lift = touch ? -38 : 0;                    // 指のとき: 駒の絵を、指より上に出す（指で隠れないように）
    const at = (ev) => [ev.clientX, ev.clientY + lift];
    const mark = (k) => { if (k === over) return; over = k; slots.querySelectorAll('.tp-slot').forEach((s, j) => s.classList.toggle('drop', j === k)); };
    const end = () => {
      document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', cancel);
      if (ghost) ghost.remove();
      slots.querySelectorAll('.tp-slot').forEach((s) => s.classList.remove('drop', 'lifted'));
      document.body.classList.remove('tp-dragging');
    };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!moving) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < (touch ? 8 : 5)) return;
        moving = true;
        ghost = coursePiece(ctx, name, 'tp-ghost'); document.body.append(ghost);
        document.body.classList.add('tp-dragging');
        if (from !== null) { const s = slots.querySelectorAll('.tp-slot')[from]; if (s) s.classList.add('lifted'); }
        ctx.stopSeq();
      }
      const [gx, gy] = at(ev);
      ghost.style.transform = `translate(${gx}px, ${gy}px) translate(-50%, -62%)`;
      mark(slotAt(gx, gy));
      if (ev.cancelable) ev.preventDefault();
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      const [gx, gy] = at(ev), target = moving ? slotAt(gx, gy) : -1;
      end();
      if (!moving) return;                           // 動かさずに離した = 押しただけ（このあと、ふつうの click が来る）
      quiet = performance.now() + 150;
      if (from === null) { if (target >= 0) putAt(target, name, 'drag'); }
      else if (target < 0) removeAt(from, 'drag');
      else moveTo(from, target);
    };
    const cancel = (ev) => { if (ev.pointerId === id) end(); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', cancel);
  };
  const render = () => {
    clear(slots).append(...cells.map((n, i) => (n ? h('button', { type: 'button', class: 'tp-slot has', dataset: { i: String(i) }, title: 'ドラッグで動かせます・押すと外せます',
      onpointerdown: (e) => begin(e, n, i), onclick: () => { if (performance.now() < quiet) return; removeAt(i, 'tap'); } }, coursePiece(ctx, n, 'tp-chip'))
      : h('div', { class: 'tp-slot empty', dataset: { i: String(i) } }, h('i', {}, String(i + 1))))));
    if (ctx.sync) ctx.sync();                                      // ドラッグで置いたときは、クリックが来ない。ここで、残りを数え直す
  };
  const light = (ci) => slots.querySelectorAll('.tp-slot').forEach((c, j) => c.classList.toggle('hit', j === ci));
  const palette = h('div', { class: 'tp-palette' }, ...(spec.palette || []).map((n) => h('button', { type: 'button', class: 'tp-pick', dataset: { chord: n }, 'aria-label': `${n} を入れる`,
    onpointerdown: (e) => begin(e, n, null),
    onclick: () => {
      if (performance.now() < quiet) return;
      const i = cells.indexOf(null);
      if (i < 0) { setRead(msg, ctx, '空いている場所がありません。入れた駒を押すと、外せます', 'ng'); return; }
      putAt(i, n, 'tap');
    } }, coursePiece(ctx, n, 'tp-chip'))));
  const play = playBtn('聴く', () => {
    if (!cells.some((n) => n && n !== '→')) { setRead(msg, ctx, 'まず、下の駒を入れてみよう', 'ng'); return; }
    const full = !cells.includes(null);
    if (full) { done(); doneMark(wrap); setRead(msg, ctx, '✓ できました。順番を入れ替えて、もう一度聴いてみるのもおすすめです', 'ok'); }
    ctx.seq(progSteps(cells, light), { onEnd: () => light(-1) });
    ctx.log('compose', { play: cells.join(',') });
  });
  const clearBtn = btn('全部外す', () => { ctx.stopSeq(); cells.fill(null); render(); ctx.log('compose', { clear: 1 }); setRead(msg, ctx, rest); }, 'subtle');
  render();
  setRead(msg, ctx, rest);
  const wrap = h('div', { class: 'tw tw-compose' }, slots, msg, h('div', { class: 'th-row' }, play, clearBtn), palette);          // いまの様子の文は、マスのすぐ下（以前はいちばん下で、スマホでは見えなかった。2026-12-30）
  return wrap;
}

// ---- ivtable: 音程の表（度 × 減・短・完全・長・増）。マスを押すと、C から、その音程を聴く（2026-12-07 のご指定: 長・短・完全・増・減の、正確な名前と意味）----
//   cols: 'basic'（短・完全・長）か 'all'（減・短・完全・長・増）か、種類の配列（例: ['dim', 'perf', 'aug']）。rows: 出す度の一覧（なければ 1〜8度）。
//   増・減の列があるときは、同じ高さ（半音の数が同じ）の別の名前を、点線でしめす（C → F♯ = 増4度 と C → G♭ = 減5度 は、同じ高さ）
//   focus: 名前の一覧。あれば、それ以外のマスは、うすい名前だけ（押せない）。2026-12-07 のご指定: 増・減は、減5度（増4度）だけ、くわしく。ほかの度数の増・減は、「ある」ことだけを、うすく見せる
//   more: 表の下の、ひとこと（うすい字）
//   alias: 表にない、同じ高さの別の名前（増5度 = 短6度。表は 4度・5度だけなので、6度の行がない）を、文で出す（2026-12-08 のご指定: 増5度も、くわしく）。増・減のマスだけ。「長・短・完全」になる名前だけ
const IV_COLS = { basic: ['min', 'perf', 'maj'], all: ['dim', 'min', 'perf', 'maj', 'aug'] };
function ivtableWidget(spec, ctx) {
  const done = ctx.task('listen', () => (tried.size < need ? todo(`マスをあと${need - tried.size}つ押す`, null, cells.filter((x) => !tried.has(x.c.name)).map((x) => x.el)) : []));
  const root = N(spec.root || 'C4'), r = midiOf(root);
  const qs = Array.isArray(spec.cols) ? spec.cols : IV_COLS[spec.cols] || IV_COLS.basic;
  const all = qs.includes('dim') || qs.includes('aug');
  const rowsWanted = spec.rows || [1, 2, 3, 4, 5, 6, 7, 8];
  const focus = spec.focus ? new Set(spec.focus) : null;
  const rowsData = intervalTable(root, 8).filter((row) => rowsWanted.includes(row.deg));
  const isCell = (row, c) => qs.includes(c.quality) && !(row.deg === 8 && c.quality !== 'perf');
  const activeCount = rowsData.reduce((n, row) => n + row.cells.filter((c) => isCell(row, c) && (!focus || focus.has(c.name))).length, 0);
  const need = Math.max(1, Math.min(spec.need || 6, activeCount));
  const tried = new Set();
  const kb = makeKeyboard({ from: r, to: r + 12, labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  kb.el.classList.add('tk-compact');                       // 低い鍵盤（音程の表の下）。.mini は、ほかの場所の別の部品の名前なので、使わない
  const l1 = h('div', { class: 'iv-l1' }), l2 = h('div', { class: 'iv-l2' }), l3 = h('div', { class: 'iv-l3' });
  const read = h('div', { class: `iv-panel ivt${all ? '' : ' two'}`, 'aria-live': 'polite' }, l1, l2, l3);          // two: 結果は2行（同じ高さの別の名前の行がない）
  const cnt = counter(need, done);
  const cells = [];
  const cellOf = (c) => {
    const el = h('button', { type: 'button', class: `iv-cell ${c.quality}`, dataset: { name: c.name, semis: String(c.semis) }, onclick: () => pick(c) }, h('b', {}, c.name), h('small', {}, `半音${c.semis}`));
    cells.push({ c, el });
    return el;
  };
  const pairs = spec.cols === 'basic' && !spec.rows;
  const cellAt = (deg, q) => cellOf(rowsData.find((x) => x.deg === deg).cells.find((x) => x.quality === q));
  const grid = pairs ? h('div', { class: 'iv-grid pairs', style: { '--cols': 3 } },
    ...['perf', 'min', 'maj'].map((q) => h('b', { class: `iv-h ${q}` }, QUALITY_NAME[q])),
    ...[[1, 2], [4, 3], [5, 6], [8, 7]].flatMap(([p, d]) => [cellAt(p, 'perf'), cellAt(d, 'min'), cellAt(d, 'maj')]))
  : h('div', { class: `iv-grid${all ? ' all' : ''}`, style: { '--cols': qs.length } },
    h('span', { class: 'iv-h' }), ...qs.map((q) => h('b', { class: `iv-h ${q}` }, QUALITY_NAME[q])),
    ...rowsData.flatMap((row) => [h('b', { class: 'iv-deg' }, `${row.deg}度`), ...qs.map((q) => {
      const c = row.cells.find((x) => x.quality === q);
      if (!c || (row.deg === 8 && q !== 'perf')) return h('span', { class: 'iv-empty' });
      if (focus && !focus.has(c.name)) return h('span', { class: `iv-cell faint ${q}`, dataset: { name: c.name } }, h('b', {}, c.name));          // うすい名前だけ（あることを見せる。押せない）
      return cellOf(c);
    })]));
  const pick = (c) => {
    const hi = r + c.semis;
    kb.clear(); kb.mark(r, 'on', ''); kb.mark(hi, 'on', '');
    const twins = cells.filter((x) => x.c.semis === c.semis && x.c.name !== c.name);
    const outside = spec.alias && (c.quality === 'aug' || c.quality === 'dim')
      ? namesBySemis(c.semis).filter((n) => (n.quality === 'perf' || n.quality === 'maj' || n.quality === 'min') && n.name !== c.name && !cells.some((x) => x.c.name === n.name))
        .map((n) => ({ name: n.name, upper: noteAbove(root, n.deg, c.semis) }))
      : [];
    cells.forEach((x) => { x.el.classList.toggle('on', x.c.name === c.name); x.el.classList.toggle('twin', all && twins.includes(x)); });
    const me = cells.find((x) => x.c.name === c.name);
    if (me) me.el.classList.add('tried');
    tried.add(c.name); cnt.set(Math.min(tried.size, need));
    l1.textContent = `${nm(root)} → ${nm(c.upper)} ＝ ${c.name}（半音${c.semis}つ）`;
    l2.textContent = qualityHint(c.deg, c.quality);
    const same = [...twins.map((x) => ({ name: x.c.name, upper: x.c.upper })), ...outside];
    l3.textContent = all && same.length ? `同じ高さの別の名前: ${same.map((x) => `${nm(root)} → ${nm(x.upper)} ＝ ${x.name}`).join(' ／ ')}` : '';
    ctx.seq([{ notes: [r], dur: sec(0.6), onStart: () => kb.flash(r, 'hit', 520) }, { notes: [hi], dur: sec(0.6), onStart: () => kb.flash(hi, 'hit', 520) },
      { notes: [r, hi], dur: 1.2, onStart: () => { kb.flash(r, 'hit', 900); kb.flash(hi, 'hit', 900); } }]);
    ctx.log('ivtable', { name: c.name });
    seeBelow(read);
    if (tried.size >= need) { done(); doneMark(root_el); }
  };
  cue(cells.map((x) => x.el));
  const root_el = h('div', { class: `tw tw-ivtable${all ? ' all' : ''}` }, h('div', { class: 'th-row' }, pressLine(`マスを押すと、${nm(root)} からその音程が鳴ります`), cnt.el), grid, spec.more ? h('p', { class: 'iv-more' }, spec.more) : null, kb.el, read);
  return root_el;
}

// ---- コードの働き（機能）の図 ----
//   役割の説明は、ご指定の言葉（2026-12-07 の2回目）: トニック = 安定・落ち着く・解決感 / サブドミナント = 半安定・浮遊感・次への広がり / ドミナント = 不安定・緊張・トニックへの引力
export const FN_INFO = Object.freeze({
  T: { name: 'トニック', words: Object.freeze(['安定', '落ち着く', '解決感']) },
  SD: { name: 'サブドミナント', words: Object.freeze(['半安定', '浮遊感', '次への広がり']) },
  D: { name: 'ドミナント', words: Object.freeze(['不安定', '緊張', 'トニックへの引力']) },
});
// fnintro: 3つの働きを、駒（色つき）で見て、聴く（Ⅰ・Ⅳ・Ⅴ）
function fnintro(spec, ctx) {
  const done = ctx.task('listen', () => restPress('駒', cols.filter((c) => !heard.has(c.dataset.chord))));
  const names = spec.items;
  const heard = new Set();
  const cnt = counter(names.length, done);
  const cols = names.map((name) => {
    const fn = FUNCTION_OF[name], info = FN_INFO[fn];
    const el = h('button', { type: 'button', class: `fn-col ${fn}`, dataset: { fn, chord: name }, 'aria-label': `${info.name}（${name}）を聴く`, onclick: () => {
      cols.forEach((c) => c.classList.toggle('on', c === el));
      ctx.play(voiceForPlay(diatonicByName(name).notes), { duration: 1.8 });
      heard.add(name); el.classList.add('tried'); cnt.set(heard.size); ctx.log('fnintro', { name });
      if (heard.size === names.length) { done(); doneMark(wrap); }
    } }, h('b', { class: 'fn-name' }, info.name), coursePiece(ctx, name, 'fn-pz'), h('span', { class: 'fn-words' }, ...info.words.map((w) => h('i', {}, ...w.split('の').flatMap((part, k, a) => { const s = k < a.length - 1 ? `${part}の` : part; return k ? [document.createElement('wbr'), s] : [s]; })))), h('small', { class: 'fn-play' }, '▶ 聴く'));
    return el;
  });
  cue(cols);
  const wrap = h('div', { class: 'tw tw-fnintro' }, h('div', { class: 'th-row' }, pressLine('3つを押して、聴き比べよう'), cnt.el), h('div', { class: 'fn-cols' }, ...cols));
  return wrap;
}

// resolve: ドミナント（G7）は、トニック（C）へ「解決」したがる。三全音（B と F）が、半音ずつ動いて、おさまる
function resolveWidget(spec, ctx) {
  const done = ctx.task('listen', () => restPress('▶ のボタン', [heard.has('g7') ? null : only, heard.has('c') ? null : both].filter(Boolean)));
  const G7 = ['G4', 'B4', 'D5', 'F5'].map((x) => midiOf(N(x))), C = [60, 67, 72, 76];          // G7 と、C（C4・G4・C5・E5: G はそのまま・B → C・F → E）
  const heard = new Set();
  const kb = makeKeyboard({ from: 'C4', to: 'F5', labels: 'letter', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const l1 = h('div', { class: 'iv-l1' }), l2 = h('div', { class: 'iv-l2' });
  const read = h('div', { class: 'iv-panel ivt two', 'aria-live': 'polite' }, l1, l2);
  const lines = (a, b = '') => { l1.textContent = a; l2.textContent = b; };
  const showG7 = () => { kb.clear(); G7.forEach((m, i) => kb.mark(m, `on ${ROLE_CLS[i]}`, ROLE[i])); kb.brace(G7[1], G7[3], '三全音（半音6つ）'); };
  const showC = () => { kb.clear(); kb.mark(C[0], 'on r1', 'R'); kb.mark(C[1], 'on r5', '5'); kb.mark(C[2], 'on r1', 'R'); kb.mark(C[3], 'on r3', '3'); kb.tags([{ a: 71, b: 72, text: '半↑', cls: 'half' }, { a: 77, b: 76, text: '半↓', cls: 'half' }]); };
  const mark = (k, btn) => { heard.add(k); btn.classList.add('tried'); if (heard.size === 2) { done(); doneMark(wrap); } };
  const only = playBtn('G7 だけ', (e) => {
    showG7(); ctx.play(G7, { duration: 2.6 }); mark('g7', e.currentTarget); ctx.log('resolve', { k: 'g7' });
    lines('G7: 不安定・緊張・トニックへの引力', 'B と F は、半音6つ離れた『三全音』。不安定さのもとです');
  });
  const both = playBtn('G7 → C（解決）', (e) => {
    mark('c', e.currentTarget); ctx.log('resolve', { k: 'c' });
    ctx.seq([{ notes: G7, dur: sec(1.5), next: sec(1.6), onStart: () => { showG7(); lines('G7: 不安定・緊張・トニックへの引力', 'B と F は、半音6つ離れた『三全音』。不安定さのもとです'); } },
      { notes: C, dur: 2.4, onStart: () => { showC(); lines('G7 → C: 安定・落ち着く・解決感', '不安定な B と F が、半音動いて C と E におさまります'); } }]);
  });
  cue([only, both], 'each');
  const wrap = h('div', { class: 'tw tw-resolve' }, pressLine('2つのボタンを順に押して、聴き比べよう'), h('div', { class: 'th-row wrap' }, only, both), kb.el, read);
  lines('');
  return wrap;
}

// fnmap: 7つのコードを、働きごとに分けて、並べる（駒を押すと、聴ける）
function fnmap(spec, ctx) {
  const done = ctx.task('listen', () => restPress('駒', picks.filter((p) => !heard.has(p.dataset.chord))));
  const groups = spec.groups || [['T', ['Ⅰ', 'Ⅲm', 'Ⅵm']], ['SD', ['Ⅳ', 'Ⅱm']], ['D', ['Ⅴ', 'Ⅶm(♭5)']]];
  const total = groups.reduce((s, g) => s + g[1].length, 0);
  const heard = new Set();
  const cnt = counter(total, done);
  const picks = [];
  const bands = groups.map(([fn, names]) => h('div', { class: `fm-band ${fn}` },
    h('div', { class: 'fm-lab' }, h('b', {}, FN_INFO[fn].name), h('small', {}, FN_INFO[fn].words.join('・'))),
    h('div', { class: 'fm-pieces' }, ...names.map((name) => {
      const el = h('button', { type: 'button', class: 'fm-pick', dataset: { chord: name }, 'aria-label': `${name}（${FN_INFO[fn].name}）を聴く`, onclick: () => {
        picks.forEach((p) => p.classList.toggle('on', p === el));
        ctx.play(voiceForPlay(diatonicByName(name).notes), { duration: 1.6 });
        heard.add(name); el.classList.add('tried'); cnt.set(heard.size); ctx.log('fnmap', { name });
        if (heard.size === total) { done(); doneMark(wrap); }
      } }, coursePiece(ctx, name, 'fm-pz'));
      picks.push(el);
      return el;
    }))));
  cue(picks);
  const wrap = h('div', { class: 'tw tw-fnmap' }, h('div', { class: 'th-row' }, pressLine('駒を押すと、コードが鳴ります'), cnt.el), ...bands);
  return wrap;
}

// 押した結果が出る欄。スマホで画面の下に隠れていたら、見える所まで少し動かす（2026-12-30: 「駒を押すと、コードが鳴って読み方が出ます」と書いてあるのに、読み方が下に隠れていた）
const RESULT_OF = { 'tw-chords': '.tc-info', 'tw-clistbox': '.cl-saybox', 'tw-startnote': '.tw-sn-area', 'tw-scale': '.tw-scaleinfo', 'tw-relative': '.tw-scaleinfo', 'tw-lower': '.tk-read', 'tw-chord': '.tc-info', 'tw-third': '.tc-info', 'tw-grid7': '.tc-info', 'tw-resolve': '.iv-panel' };
function showResult(root) {
  const cls = [...root.classList].find((c) => RESULT_OF[c]);
  if (cls) root.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('button')) requestAnimationFrame(() => { if (root.isConnected) seeBelow(root.querySelector(RESULT_OF[cls])); }); });
  return root;
}
const BUILDERS = { tryui, majmin, keys, names, interval: intervalWidget, ivtable: ivtableWidget, quiz, scale: scaleWidget, stairs, build, startnote, movable, lower, relative, chord: chordWidget, chords, keychords, third, grid7, chordlist, prog, compose, fnintro, resolve: resolveWidget, fnmap };
export const WIDGET_KINDS = Object.keys(BUILDERS);

// 図（1つか、配列）を作る
export function buildWidgets(spec, ctx) {
  const list = Array.isArray(spec) ? spec : spec ? [spec] : [];
  const root = h('div', { class: 'th-art' });
  for (const s of list) {
    const f = BUILDERS[s && s.kind];
    if (f) root.append(showResult(f(s, ctx)));
  }
  return root;
}
