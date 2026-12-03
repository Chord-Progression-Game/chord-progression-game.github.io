// 「音楽理論の基礎」の、さわって学ぶ図（鍵盤・クイズ・スケールの組み立て・コードの聴きくらべ・コード進行）。HTML と CSS だけ（画像なし）。2026-12-04。
//   ・図の種類（kind）と、中身の書き方は、game/theory_course.js。音の計算は core/theory.js（画面に触れない）
//   ・どの図も、タップ（クリック）で音が鳴る。課題のある図は、やりとげると ctx.task() で受けとった done() を呼ぶ（カードの ✓）
//   ctx: { play(MIDI の列, { duration, arpeggio }) → 鳴らせたか / seq(手順の列) → 全体の秒数（手順 = { notes, dur, onStart }）/ stopSeq() /
//          task() → done 関数 / rich(文) → 用語に青い下線をつけた部品の列 / log(種類, 中身)（遊びの記録）/ table（駒の表。働きの色）}
import { h, clear } from './dom.js';
import {
  parseNote, midiOf, nameOf, namesOfKey, whiteNote, isBlack, interval, stepWord, stepChar, buildScale, stepsOf, PATTERNS,
  lowerDegrees, rotate, diatonicChord, describeChord, thirdWord, fifthWord, seventhWord, voiceForPlay, diatonicByName,
  ROMAN, SOLFA, LETTERS, IROHA, LETTER_PC, NAME_SYSTEMS, note,
} from '../core/theory.js';

const M = (s) => (typeof s === 'number' ? s : midiOf(parseNote(s)));
const N = (s) => (typeof s === 'string' ? parseNote(s) : s);
const solfa = (n) => nameOf(n, 'solfa');
const letter = (n) => nameOf(n, 'letter');
const STEP_S = 0.42;                               // スケールを鳴らすとき、1音の長さ（秒）
const CHORD_S = 1.2;                               // コード進行を鳴らすとき、1つのコードの長さ（秒。BPM100 の 2拍）

// ================================================================ 鍵盤
//   from・to: 両はしの白鍵（'C4' か MIDI）/ labels: 白鍵の下の文字（'solfa' | 'letter' | 'iroha' | 'none'）/ blackNames: 黒鍵に、2つの名前（ド♯ / レ♭）
//   onKey(midi): 押したとき（音は、呼ぶ側で鳴らす）/ off(midi): true なら、押せない（うすく）
export function makeKeyboard({ from, to, labels = 'solfa', blackNames = false, onKey = null, off = null }) {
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
      'aria-label': namesOfKey(m).map((q) => solfa(q)).join('・'), tabindex: dis ? '-1' : null,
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
    if (brow) brow.append(h('span', { class: 'tk-bname', style: { '--c': i + 0.95 } }, namesOfKey(m).map((x) => nameOf(x, sys)).join('\n')));
  }
  if (blackNames) root.classList.add('bnames');
  const kb = {
    el: root, lo, hi, n, has: (m) => els.has(m), keyEl: (m) => els.get(m),
    center: (m) => (pos.get(m) || { c: 0 }).c,
    mark(m, cls = 'on', badge = null) { const el = els.get(m); if (!el) return; el.classList.add(...String(cls).split(' ').filter(Boolean)); if (badge !== null) el.querySelector('.mk').textContent = badge; },          // badge: null なら、印の文字は、そのまま
    unmark(m) { const el = els.get(m); if (!el) return; el.classList.remove('on', 'r1', 'r3', 'r5', 'r7', 'mid', 'sel', 'done', 'low'); el.querySelector('.mk').textContent = ''; },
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

const readout = () => h('div', { class: 'tk-read', 'aria-live': 'polite' });
const setRead = (el, ctx, text, cls = '') => { el.className = `tk-read${cls ? ` ${cls}` : ''}`; clear(el).append(...ctx.rich(text)); };
const btn = (label, onclick, cls = '') => h('button', { type: 'button', class: `chip th-btn ${cls}`, onclick }, label);
const playBtn = (label, onclick, cls = '') => btn(h('span', {}, h('b', {}, '▶ '), label), onclick, `play ${cls}`);
const doneMark = (el) => { el.classList.add('is-done'); };

// 白鍵・黒鍵の名前（3つの言い方）。黒鍵は「ファ♯ ＝ ソ♭」
function keyNames(m) {
  const ns = namesOfKey(m);
  return NAME_SYSTEMS.map((s) => ns.map((x) => nameOf(x, s.id)).join(' ＝ ')).join(' ／ ');
}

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
const namesRow = (notes, sys = 'solfa', cls = '') => h('div', { class: `tk-names ${cls}` }, ...notes.map((x) => h('span', {}, nameOf(x, sys))));

// ================================================================ 図の種類
// ---- keys: 鍵盤を、さわってみる。targets があれば、「○○ を押してみよう」の課題 ----
function keys(spec, ctx) {
  const read = readout();
  const targets = (spec.targets || []).map((t) => ({ m: M(t.key), prompt: t.prompt }));
  const done = targets.length ? ctx.task() : null;
  let ti = 0;
  const prompt = h('p', { class: 'th-prompt' });
  const showPrompt = () => { if (!targets.length) return; if (ti < targets.length) { prompt.className = 'th-prompt'; clear(prompt).append('▶ ', ...ctx.rich(targets[ti].prompt)); } else { prompt.className = 'th-prompt ok'; prompt.textContent = '✓ できました'; } };
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: spec.labels || 'solfa', blackNames: !!spec.blackNames, onKey: (m) => {
    ctx.play([m], { duration: 0.9 }); kb.flash(m);
    if (spec.readout !== false) setRead(read, ctx, keyNames(m));
    if (ti < targets.length) {
      if (m === targets[ti].m) { kb.mark(m, 'on done', '✓'); ctx.log('key', { m, ok: 1 }); ti++; showPrompt(); if (ti === targets.length) done(); }
      else { kb.flash(m, 'ng', 500); ctx.log('key', { m, ok: 0 }); setRead(read, ctx, `それは「${namesOfKey(m).map(solfa).join(' ＝ ')}」の鍵盤です。もう一度さがしてみよう`, 'ng'); }
    }
  } });
  showPrompt();
  if (spec.readout !== false) setRead(read, ctx, spec.caption || (spec.blackNames ? '黒鍵の名前は、鍵盤の上に書いてあります' : '鍵盤をタップすると、音が鳴ります'));
  return h('div', { class: 'tw tw-keys' }, targets.length ? prompt : null, kb.el, read);
}

// ---- names: 音名の3つの言い方。言い方を切りかえ・表の列を押すと、その音 ----
function names(spec, ctx) {
  const lo = M(spec.from || 'C4'), hi = M(spec.to || 'B4');
  const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
  let cur = 'solfa';
  const cols = new Map();
  const pick = (m) => { ctx.play([m], { duration: 0.9 }); kb.flash(m); for (const [k, els] of cols) els.forEach((e) => e.classList.toggle('on', k === m)); kb.clear(); kb.mark(m, 'on'); };
  const kb = makeKeyboard({ from: lo, to: hi, labels: cur, onKey: (m) => { if (!isBlack(m)) pick(m); else { ctx.play([m], { duration: 0.9 }); kb.flash(m); } } });
  const toggles = h('div', { class: 'th-seg', role: 'group', 'aria-label': '音名の言い方' }, ...NAME_SYSTEMS.map((s) => h('button', { type: 'button', class: `chip${s.id === cur ? ' on' : ''}`, dataset: { sys: s.id }, onclick: (e) => {
    cur = s.id; kb.setLabels(cur); toggles.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.sys === cur)); ctx.log('names', { sys: cur });
  } }, s.label)));
  const table = h('div', { class: 'th-ntable', style: { '--cols': whites.length } },
    ...NAME_SYSTEMS.map((s) => [h('b', { class: 'rh' }, h('span', {}, s.label), h('small', {}, s.lang)), ...whites.map((m) => {
      const el = h('button', { type: 'button', class: 'nc', onclick: () => pick(m) }, nameOf(whiteNote(m), s.id));
      if (!cols.has(m)) cols.set(m, []); cols.get(m).push(el); return el;
    })]).flat());
  return h('div', { class: 'tw tw-names' }, toggles, kb.el, table);
}

// ---- interval: 2つの鍵盤を押して、音程を見る（plain = 距離だけ / degree = 度 / step = 全音・半音）----
function intervalWidget(spec, ctx) {
  const mode = spec.mode || 'degree';
  const read = readout();
  let a = null, b = null;
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'solfa', off: mode === 'degree' ? (m) => isBlack(m) : null, onKey: (m) => {
    ctx.play([m], { duration: 0.8 }); kb.flash(m);
    if (a === null || b !== null) { a = m; b = null; show(); return; }
    b = m; show(true);
  } });
  const show = (sound = false) => {
    kb.clear();
    if (a === null) return;
    if (b === null) { kb.mark(a, 'on sel', '1'); setRead(read, ctx, `${solfa(namesOfKey(a)[0])} を選びました。もう1つ、鍵盤を押してみよう`); return; }
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const an = whiteNote(lo) || namesOfKey(lo)[0], bn = whiteNote(hi) || namesOfKey(hi)[1] || namesOfKey(hi)[0];
    const semis = hi - lo;
    if (mode === 'plain') {
      kb.mark(lo, 'on', ''); kb.mark(hi, 'on', '');
      kb.brace(lo, hi, lo === hi ? '同じ音' : '音程');
      setRead(read, ctx, lo === hi ? `${solfa(an)} と ${solfa(bn)}: 同じ高さの音です` : `${solfa(an)} と ${solfa(bn)} の『音程』（2つの音の距離）`);
    } else if (mode === 'degree') {
      const iv = interval(an, bn);
      for (let m = lo, k = 1; m <= hi; m++) if (!isBlack(m)) kb.mark(m, m === lo || m === hi ? 'on' : 'mid', String(k++));
      kb.brace(lo, hi, `${iv.deg}度`);
      setRead(read, ctx, iv.deg === 1 ? `${solfa(an)} → ${solfa(bn)} ＝ 1度（同じ音。0度とは言いません）` : `${solfa(an)} → ${solfa(bn)} ＝ ${iv.deg}度（${iv.steps}つ離れている + 1）`);
    } else {
      kb.mark(lo, 'on', ''); kb.mark(hi, 'on', '');
      if (semis === 2) kb.mark(lo + 1, 'mid', '');
      const w = stepWord(semis);
      kb.brace(lo, hi, w || (semis === 0 ? '同じ音' : `半音${semis}つ`));
      const nm = (m, alt) => (whiteNote(m) ? solfa(whiteNote(m)) : namesOfKey(m).map(solfa).join('（＝ ') + '）');
      setRead(read, ctx, semis === 0 ? `${nm(lo)}: 同じ鍵盤です`
        : semis === 1 ? `${nm(lo)} → ${nm(hi)} ＝ 半音（となりあう鍵盤）`
          : semis === 2 ? `${nm(lo)} → ${nm(hi)} ＝ 全音（半音2つ。あいだに鍵盤が1つ）`
            : `${nm(lo)} → ${nm(hi)} ＝ 半音${semis}つ`);
    }
    if (sound) ctx.seq([{ notes: [lo], dur: 0.5 }, { notes: [hi], dur: 0.5 }, { notes: [lo, hi], dur: 1.0 }]);
    ctx.log('interval', { mode, lo, hi });
  };
  if (spec.preset) { a = M(spec.preset[0]); b = M(spec.preset[1]); show(false); }
  else setRead(read, ctx, '鍵盤を2つ押してみよう');
  return h('div', { class: 'tw tw-interval' }, kb.el, read);
}

// ---- quiz: やってみよう（選ぶ問題）。全部正解で ✓ ----
function quiz(spec, ctx) {
  const done = ctx.task();
  const items = spec.items || [];
  let i = 0;
  const root = h('div', { class: 'tw tq' });
  const render = () => {
    const it = items[i];
    const fb = h('div', { class: 'tq-fb', 'aria-live': 'polite' });
    const opts = h('div', { class: 'tq-opts' });
    it.options.forEach((o, k) => opts.append(h('button', { type: 'button', class: 'tq-opt', dataset: { k: String(k) }, onclick: (e) => choose(k, e.currentTarget, opts, fb) }, o)));
    clear(root).append(h('div', { class: 'tq-head' }, h('b', {}, 'やってみよう'), h('span', {}, `${i + 1} / ${items.length}`)), h('p', { class: 'tq-q' }, ...ctx.rich(it.q)), opts, fb);
  };
  const choose = (k, el, opts, fb) => {
    const it = items[i];
    if (opts.dataset.lock) return;
    if (k === it.answer) {
      opts.dataset.lock = '1';
      opts.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      el.classList.add('ok');
      fb.className = 'tq-fb ok'; clear(fb).append(h('p', {}, '✓ ', ...ctx.rich(it.ok || 'せいかい！')));
      ctx.log('quiz', { i, k, ok: 1 });
      if (i + 1 < items.length) fb.append(btn('つぎの問題 ▶', () => { i++; render(); }, 'primary tq-next'));
      else { root.classList.add('is-done'); fb.append(h('p', { class: 'tq-all' }, `✓ ${items.length > 1 ? `${items.length}問とも、` : ''}できました`)); done(); }
    } else {
      el.classList.add('ng'); el.disabled = true;
      fb.className = 'tq-fb ng'; clear(fb).append(h('p', {}, ...ctx.rich(it.ng || 'もう一度、考えてみよう')));
      ctx.log('quiz', { i, k, ok: 0 });
    }
  };
  render();
  return root;
}

// ---- scale: スケールを鍵盤に出して、聴く（scales が2つなら、聴きくらべ）----
function scaleWidget(spec, ctx) {
  const list = spec.scales.map((s) => ({ ...s, notes: buildScale(N(s.tonic), PATTERNS[s.pattern] || s.pattern) }));
  const done = spec.listen ? ctx.task() : null;
  const heard = new Set();
  let cur = 0;
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const show = () => {
    const s = list[cur];
    showScale(kb, s.notes);
    clear(info).append(h('b', {}, s.label), h('span', { class: 'pat' }, `インターバル: ${stepsOf(s.notes).map(stepChar).join('・')}`), namesRow(s.notes));
    bar.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const bar = h('div', { class: 'th-row' }, ...list.map((s, k) => playBtn(s.label, () => {
    cur = k; show(); ctx.log('scale', { k });
    playScale(ctx, kb, s.notes, () => { heard.add(k); if (done && heard.size === list.length) { done(); doneMark(bar); } });
  })));
  show();
  return h('div', { class: 'tw tw-scale' }, bar, kb.el, info);
}

// ---- stairs: スケールを、階段の絵で（段の高さ = 半音の数）----
function stairs(spec, ctx) {
  const done = ctx.task();
  const notes = buildScale(N(spec.tonic), PATTERNS[spec.pattern] || spec.pattern);
  const base = midiOf(notes[0]);
  const steps = notes.map((x, i) => {
    const up = midiOf(x) - base;
    const s = i > 0 ? midiOf(x) - midiOf(notes[i - 1]) : 0;
    return h('div', { class: 'st-step', style: { '--h': up, '--i': i }, dataset: { i: String(i) } },
      i > 0 ? h('em', { class: `st-rise ${s === 1 ? 'half' : 'whole'}` }, stepChar(s)) : null,
      h('b', {}, solfa(x)), h('small', {}, letter(x)));
  });
  const stair = h('div', { class: 'st-stairs' }, ...steps);
  const play = playBtn(spec.label || 'スケール', () => {
    ctx.seq(notes.map((x, i) => ({ notes: [midiOf(x)], dur: i === notes.length - 1 ? STEP_S * 2 : STEP_S, onStart: () => { steps.forEach((e, k) => e.classList.toggle('hit', k === i)); } })), { onEnd: () => { steps.forEach((e) => e.classList.remove('hit')); done(); doneMark(play); } });
    ctx.log('stairs', {});
  });
  return h('div', { class: 'tw tw-stairs' }, h('div', { class: 'th-row' }, play, h('span', { class: 'th-pat' }, stepsOf(notes).map(stepChar).join('・'))), stair,
    h('p', { class: 'th-cap' }, '段の高さ = 半音の数。全音の段は、半音の段の2倍の高さです'));
}

// ---- build: スケールを、1音ずつ組み立てる（全音・半音の順に、次の鍵盤を押す）----
function build(spec, ctx) {
  const done = ctx.task();
  const pat = PATTERNS[spec.pattern] || spec.pattern;
  const notes = buildScale(N(spec.tonic), pat);
  let k = 1;                                                   // 次に押す音の番号（0 = 始まりの音は、もう置いてある）
  const read = readout();
  const chips = h('div', { class: 'tb-pat' }, ...pat.map((s, i) => h('span', { class: 'tb-chip', dataset: { i: String(i) } }, stepChar(s))));
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'solfa', onKey: (m) => {
    ctx.play([m], { duration: 0.7 });
    if (k >= notes.length) { kb.flash(m); return; }
    const want = midiOf(notes[k]), prev = midiOf(notes[k - 1]);
    if (m === want) {
      kb.mark(m, 'on', String(k + 1)); kb.flash(m, 'ok', 500);
      ctx.log('build', { k, ok: 1 });
      k++; sync();
      if (k === notes.length) {
        playScale(ctx, kb, notes);
        setRead(read, ctx, spec.done || `✓ できました。${letter(notes[0])} から始まる、${spec.pattern === 'minor' ? 'ナチュラルマイナースケール' : 'メジャースケール'}です`, 'ok');
        root.classList.add('is-done'); done();
      }
      return;
    }
    kb.flash(m, 'ng', 500);
    ctx.log('build', { k, m, ok: 0 });
    const d = m - prev, need = want - prev;
    setRead(read, ctx, d <= 0 ? '前の音より、右（高い方）の鍵盤を押してね' : `そこは、前の音から半音${d}つ上です。次は ${need === 1 ? '半音（となりの鍵盤）' : '全音（半音2つ。あいだに鍵盤を1つ）'} 上`, 'ng');
  } });
  const sync = () => {
    chips.querySelectorAll('.tb-chip').forEach((c, i) => { c.classList.toggle('past', i < k - 1); c.classList.toggle('now', i === k - 1); });
    if (k < notes.length) setRead(read, ctx, `${k + 1}つ目: ${solfa(notes[k - 1])} から ${pat[k - 1] === 1 ? '半音（となりの鍵盤）' : '全音（半音2つ）'} 上の鍵盤を押そう`);
  };
  const reset = () => { k = 1; kb.clear(); kb.mark(midiOf(notes[0]), 'on', '1'); sync(); root.classList.remove('is-done'); };
  const root = h('div', { class: 'tw tw-build' }, h('div', { class: 'th-row' }, chips, btn('やりなおす', () => { ctx.log('build', { reset: 1 }); reset(); }, 'subtle')), kb.el, read);
  reset();
  return root;
}

// ---- startnote: 始める音を変えて、メジャースケールを作る（♯・♭ が入る）----
function startnote(spec, ctx) {
  const done = ctx.task();
  const tried = new Set();
  const need = spec.need || 3;
  const area = h('div', { class: 'tw-sn-area' });
  const count = h('span', { class: 'th-count' });
  const pickers = h('div', { class: 'th-row wrap' });
  const pick = (t) => {
    const tonic = N(t), notes = buildScale(tonic, PATTERNS.major);
    const lo = midiOf(tonic), hi = midiOf(notes[7]);
    let from = lo; while (isBlack(from)) from--; from -= 1; while (isBlack(from)) from--;
    let to = hi; while (isBlack(to)) to++; to += 1; while (isBlack(to)) to++;
    const kb = makeKeyboard({ from, to, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
    showScale(kb, notes);
    const acc = notes.slice(0, 7).filter((x) => x.a !== 0);
    clear(area).append(kb.el,
      h('div', { class: 'tw-scaleinfo' }, h('b', {}, `${letter(tonic)} メジャースケール`), namesRow(notes),
        h('span', { class: 'pat' }, acc.length ? `♯・♭ のつく音: ${acc.map(solfa).join('・')}` : '♯・♭ のつく音: なし（白鍵だけ）')));
    playScale(ctx, kb, notes);
    tried.add(t);
    pickers.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    pickers.querySelectorAll('button').forEach((b) => { if (tried.has(b.dataset.t)) b.classList.add('tried'); });
    count.textContent = tried.size >= need ? '✓ できました' : `${tried.size} / ${need}`;
    if (tried.size === need) { done(); doneMark(root); }
    ctx.log('startnote', { t });
  };
  for (const t of spec.tonics) { const n0 = N(t); pickers.append(h('button', { type: 'button', class: 'chip', dataset: { t }, onclick: () => pick(t) }, `${solfa(n0)}（${letter(n0)}）`)); }
  const root = h('div', { class: 'tw tw-startnote' }, h('div', { class: 'th-row' }, h('b', { class: 'th-lab' }, '始める音:'), count), pickers, area);
  clear(area).append(h('p', { class: 'th-cap' }, '始める音を選ぶと、メジャースケールが鳴ります'));
  return root;
}

// ---- movable: 移動ドと固定ド（同じ G メジャースケールを、2通りに呼ぶ）----
function movable(spec, ctx) {
  const done = ctx.task();
  const notes = buildScale(N(spec.tonic), PATTERNS.major);
  const lo = midiOf(notes[0]) - 2, hi = midiOf(notes[7]) + 2;
  const kb = makeKeyboard({ from: isBlack(lo) ? lo - 1 : lo, to: isBlack(hi) ? hi + 1 : hi, labels: 'none', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  showScale(kb, notes);
  const cells = notes.map((x, i) => [h('span', { class: 'mv-c' }, solfa(x)), h('span', { class: 'mv-c' }, SOLFA[i % 7])]);
  const table = h('div', { class: 'mv-table' },
    h('b', { class: 'mv-h' }, '固定ド'), ...cells.map((c) => c[0]),
    h('b', { class: 'mv-h mv' }, '移動ド'), ...cells.map((c) => c[1]));
  const play = playBtn(`${letter(notes[0])} メジャースケール`, () => {
    ctx.seq(notes.map((x, i) => ({ notes: [midiOf(x)], dur: i === 7 ? STEP_S * 2 : STEP_S, onStart: () => { kb.flash(midiOf(x), 'hit', STEP_S * 1000); cells.forEach((c, k) => c.forEach((e) => e.classList.toggle('hit', k === i))); } })),
      { onEnd: () => { cells.forEach((c) => c.forEach((e) => e.classList.remove('hit'))); done(); doneMark(play); } });
    ctx.log('movable', {});
  });
  return h('div', { class: 'tw tw-movable' }, h('div', { class: 'th-row' }, play), kb.el, table);
}

// ---- lower: メジャースケールの 3・6・7番目を半音下げる → ナチュラルマイナー（同主調）----
function lower(spec, ctx) {
  const done = ctx.task();
  const major = buildScale(N(spec.tonic), PATTERNS.major);
  const down = new Set();
  const kb = makeKeyboard({ from: midiOf(major[0]), to: midiOf(major[7]), labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const cur = () => lowerDegrees(major, [...down]);
  const show = () => {
    const notes = cur();
    showScale(kb, notes);
    for (const d of down) kb.mark(midiOf(notes[d - 1]), 'low');                // 半音下げた音（印の番号は、そのまま）
    const all = down.size === 3;
    clear(info).append(h('b', {}, all ? `${letter(major[0])} マイナースケール（ナチュラルマイナー）` : down.size ? `${letter(major[0])} メジャースケール（${[...down].sort().join('・')}番目を半音下げた）` : `${letter(major[0])} メジャースケール`),
      h('span', { class: 'pat' }, `インターバル: ${stepsOf(notes).map(stepChar).join('・')}`), namesRow(notes));
  };
  const toggles = h('div', { class: 'th-row wrap' }, ...[3, 6, 7].map((d) => h('button', { type: 'button', class: 'chip', dataset: { d: String(d) }, onclick: (e) => {
    if (down.has(d)) down.delete(d); else down.add(d);
    e.currentTarget.classList.toggle('on', down.has(d));
    e.currentTarget.textContent = `${d}番目（${solfa(major[d - 1])}）を ${down.has(d) ? 'もとにもどす' : '半音下げる'}`;
    show(); ctx.log('lower', { d, on: down.has(d) ? 1 : 0 });
    const m = midiOf(cur()[d - 1]); ctx.play([m], { duration: 0.6 }); kb.flash(m);
    if (down.size === 3) { playScale(ctx, kb, cur()); done(); doneMark(toggles); }
  } }, `${d}番目（${solfa(major[d - 1])}）を 半音下げる`)));
  const play = playBtn('いまのスケール', () => { playScale(ctx, kb, cur()); ctx.log('lower', { play: 1 }); });
  show();
  return h('div', { class: 'tw tw-lower' }, toggles, h('div', { class: 'th-row' }, play), kb.el, info);
}

// ---- relative: メジャースケールを 6番目から始める → 平行調のマイナー ----
function relative(spec, ctx) {
  const done = ctx.task();
  const major = buildScale(N(spec.tonic), PATTERNS.major);
  const minor = rotate(major, 6);
  const heard = new Set();
  let cur = 0;
  const kb = makeKeyboard({ from: midiOf(major[0]), to: midiOf(minor[7]), labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tw-scaleinfo' });
  const forms = [{ label: `${letter(major[0])} メジャー（${solfa(major[0])}から）`, notes: major }, { label: `${letter(minor[0])} マイナー（${solfa(minor[0])}から）`, notes: minor }];
  const show = () => {
    const f = forms[cur];
    showScale(kb, f.notes);
    clear(info).append(h('b', {}, f.label), h('span', { class: 'pat' }, `インターバル: ${stepsOf(f.notes).map(stepChar).join('・')}`), namesRow(f.notes));
    bar.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const bar = h('div', { class: 'th-row wrap' }, ...forms.map((f, k) => playBtn(f.label, () => {
    cur = k; show(); ctx.log('relative', { k });
    playScale(ctx, kb, f.notes, () => { heard.add(k); if (heard.size === 2) { done(); doneMark(bar); } });
  })));
  show();
  return h('div', { class: 'tw tw-relative' }, bar, kb.el, info);
}

// ---- コードの表示（共通）: 鍵盤に、ルート・3度・5度・7度の印。下に、半音の数 ----
const ROLE = ['R', '3', '5', '7'], ROLE_CLS = ['r1', 'r3', 'r5', 'r7'];
function markChord(kb, notes) {
  kb.clear();
  notes.forEach((x, i) => kb.mark(midiOf(x), `on ${ROLE_CLS[i]}`, ROLE[i]));
}
function countLines(notes, focus = null) {
  const d = describeChord(notes);
  const r = solfa(notes[0]);
  const rows = [['third', `${r} → ${solfa(notes[1])}: 半音${d.third}つ（${thirdWord(d.third)}）`, d.third === 4 ? 'メジャー' : d.third === 3 ? 'マイナー' : ''],
    ['fifth', `${r} → ${solfa(notes[2])}: 半音${d.fifth}つ（${fifthWord(d.fifth)}）`, '']];
  if (notes.length >= 4) rows.push(['seventh', `${r} → ${solfa(notes[3])}: 半音${d.seventh}（${seventhWord(d.seventh)}）`, d.seventh === 11 ? 'M7' : d.seventh === 10 ? '7' : '']);
  return h('ul', { class: 'tc-count' }, ...rows.map(([k, t, tag]) => h('li', { class: `${k}${focus === k ? ' focus' : ''}` }, h('i', { class: `dot ${k}` }), t, tag ? h('em', {}, tag) : null)));
}
const chordPlayNotes = (notes) => voiceForPlay(notes);

// ---- chord: 1つ・いくつかのコードを、聴きくらべる（ルート・3度・5度・7度の印と、半音の数）----
function chordWidget(spec, ctx) {
  const list = spec.chords.map((c) => ({ ...c, notes: c.notes.map(N) }));
  const done = spec.listen ? ctx.task() : null;
  const heard = new Set();
  let cur = 0;
  const kb = makeKeyboard({ from: spec.from, to: spec.to, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const show = () => {
    const c = list[cur], d = describeChord(c.notes);
    markChord(kb, c.notes);
    clear(info).append(h('b', { class: 'tc-name' }, c.label || d.symbol), h('span', { class: 'tc-notes' }, c.notes.map(solfa).join('・')), countLines(c.notes, spec.count));
    bar.querySelectorAll('button.play').forEach((b, k) => b.classList.toggle('on', k === cur));
  };
  const hear = (k, arp = false) => {
    cur = k; show();
    ctx.play(chordPlayNotes(list[k].notes), { duration: 1.6, arpeggio: arp });
    list[k].notes.forEach((x, i) => setTimeout(() => kb.flash(midiOf(x), 'hit', 500), arp ? i * 160 : 0));
    heard.add(k); ctx.log('chord', { k, arp: arp ? 1 : 0 });
    if (done && heard.size === list.length) { done(); doneMark(bar); }
  };
  const bar = h('div', { class: 'th-row wrap' }, ...list.map((c, k) => playBtn(c.label || describeChord(c.notes).symbol, () => hear(k))),
    btn('ばらして聴く', () => hear(cur, true), 'subtle'));
  show();
  return h('div', { class: 'tw tw-chord' }, bar, kb.el, info);
}

// ---- chords: ダイアトニックコード（Ⅰ〜Ⅶ のボタン）。size = 3 か 4。全部押すと ✓ ----
function chords(spec, ctx) {
  const done = ctx.task();
  const size = spec.size || 3;
  const tonic = N(spec.tonic || 'C4');
  const seen = new Set();
  const kb = makeKeyboard({ from: midiOf(tonic), to: size === 4 ? midiOf(tonic) + 21 : midiOf(tonic) + 17, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const pick = (deg) => {
    const notes = diatonicChord(tonic, deg, size), d = describeChord(notes, deg);
    markChord(kb, notes);
    clear(info).append(h('b', { class: 'tc-name' }, `${d.roman}（${d.symbol}）`), h('span', { class: 'tc-notes' }, notes.map(solfa).join('・')), countLines(notes));
    ctx.play(chordPlayNotes(notes), { duration: 1.6 });
    notes.forEach((x) => kb.flash(midiOf(x), 'hit', 500));
    seen.add(deg);
    pads.querySelectorAll('button').forEach((b) => { const k = Number(b.dataset.deg); b.classList.toggle('on', k === deg); b.classList.toggle('tried', seen.has(k)); });
    count.textContent = seen.size >= 7 ? '✓ 7つとも聴きました' : `${seen.size} / 7`;
    if (seen.size === 7) { done(); doneMark(pads); }
    ctx.log('chords', { size, deg });
  };
  const pads = h('div', { class: 'tc-pads' }, ...ROMAN.map((r, i) => h('button', { type: 'button', class: 'chip tc-pad', dataset: { deg: String(i + 1) }, onclick: () => pick(i + 1) }, h('b', {}, r), h('small', {}, solfa(buildScale(tonic)[i])))));
  const count = h('span', { class: 'th-count' }, '0 / 7');
  clear(info).append(h('p', { class: 'th-cap' }, 'Ⅰ〜Ⅶ を押すと、その音の上に重ねたコードが鳴ります'));
  return h('div', { class: 'tw tw-chords' }, h('div', { class: 'th-row' }, h('b', { class: 'th-lab' }, `${size === 4 ? '4和音' : '3和音'}:`), count), pads, kb.el, info);
}

// ---- third: 3度を半音下げる（メジャー ↔ マイナー）----
function third(spec, ctx) {
  const done = ctx.task();
  const root = N(spec.root || 'C4');
  const major = diatonicChord(root, 1, 3);
  const minor = [major[0], note(major[1].l, major[1].a - 1, major[1].o), major[2]];
  let low = false;
  const heard = new Set();
  const kb = makeKeyboard({ from: midiOf(root), to: midiOf(root) + 12, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const cur = () => (low ? minor : major);
  const show = () => {
    const notes = cur(), d = describeChord(notes);
    markChord(kb, notes);
    clear(info).append(h('b', { class: 'tc-name' }, `${d.symbol}（${d.quality === 'minor' ? 'マイナーコード' : 'メジャーコード'}）`), h('span', { class: 'tc-notes' }, notes.map(solfa).join('・')), countLines(notes, 'third'));
    tg.textContent = low ? '3度を もとにもどす（半音上げる）' : `3度（${solfa(major[1])}）を 半音下げる`;
  };
  const hear = () => {
    const notes = cur();
    ctx.play(chordPlayNotes(notes), { duration: 1.6 }); notes.forEach((x) => kb.flash(midiOf(x), 'hit', 500));
    heard.add(low ? 'm' : 'M');
    if (heard.size === 2) { done(); doneMark(wrap); }
  };
  const tg = h('button', { type: 'button', class: 'chip primary-ish', onclick: () => { low = !low; show(); hear(); ctx.log('third', { low: low ? 1 : 0 }); } });
  const play = playBtn('いまのコード', () => { hear(); ctx.log('third', { play: 1 }); });
  const wrap = h('div', { class: 'th-row wrap' }, play, tg);
  show();
  return h('div', { class: 'tw tw-third' }, wrap, kb.el, info);
}

// ---- grid7: 3度（長・短）と 7度（長・短）の組み合わせ 4つ ----
function grid7(spec, ctx) {
  const done = ctx.task();
  const root = N(spec.root || 'C4');
  const r = midiOf(root);
  const kb = makeKeyboard({ from: r, to: r + 12, labels: 'solfa', onKey: (m) => { ctx.play([m], { duration: 0.8 }); kb.flash(m); } });
  const info = h('div', { class: 'tc-info' });
  const heard = new Set();
  // ルートから、音名を steps 個すすめた音で、半音 semis 上になるもの（♯・♭ は、ここで決まる）
  const above = (steps, semis) => { const L = root.l + steps, l = L % 7, o = root.o + Math.floor(L / 7); return note(l, r + semis - (12 * (o + 1) + LETTER_PC[l]), o); };
  const make = (t3, t7) => [root, above(2, t3), above(4, 7), above(6, t7)];
  const cells = [];
  const grid = h('div', { class: 'g7' },
    h('span', { class: 'g7-c' }), h('b', { class: 'g7-h' }, '7度: 半音11', h('small', {}, '長7度')), h('b', { class: 'g7-h' }, '7度: 半音10', h('small', {}, '短7度')),
    ...[[4, '3度: 半音4', '長3度'], [3, '3度: 半音3', '短3度']].map(([t3, a, b]) => [h('b', { class: 'g7-h row' }, a, h('small', {}, b)), ...[11, 10].map((t7) => {
      const notes = make(t3, t7), d = describeChord(notes);
      const el = h('button', { type: 'button', class: 'chip g7-cell', dataset: { name: d.symbol }, onclick: () => {
        markChord(kb, notes);
        clear(info).append(h('b', { class: 'tc-name' }, d.symbol), h('span', { class: 'tc-notes' }, notes.map(solfa).join('・')), countLines(notes));
        ctx.play(chordPlayNotes(notes), { duration: 1.6 }); notes.forEach((x) => kb.flash(midiOf(x), 'hit', 500));
        cells.forEach((c) => c.classList.toggle('on', c === el)); el.classList.add('tried');
        heard.add(d.symbol); ctx.log('grid7', { name: d.symbol });
        if (heard.size === 4) { done(); doneMark(grid); }
      } }, h('b', {}, d.symbol), h('small', {}, notes.map(solfa).join('・')));
      cells.push(el); return el;
    })]).flat());
  clear(info).append(h('p', { class: 'th-cap' }, '4つのマスを押して、聴きくらべよう'));
  return h('div', { class: 'tw tw-grid7' }, grid, kb.el, info);
}

// ---- chordlist: ダイアトニックコードの一覧（押すと鳴る）----
function chordlist(spec, ctx) {
  const names = spec.size === 4 ? ['ⅠM7', 'Ⅱm7', 'Ⅲm7', 'ⅣM7', 'Ⅴ7', 'Ⅵm7', 'Ⅶm7(♭5)'] : ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅶm(♭5)'];
  return h('div', { class: 'tw tw-clist' }, ...names.map((n) => {
    const c = diatonicByName(n);
    const el = h('button', { type: 'button', class: `tl-chip ${c.quality}`, onclick: () => { ctx.play(chordPlayNotes(c.notes), { duration: 1.4 }); el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); ctx.log('clist', { n }); } },
      h('b', {}, n), h('small', {}, c.symbol), h('span', {}, c.notes.map(solfa).join('・')));
    return el;
  }));
}

// ---- コード進行（prog・compose で共通）: 度数の名前 → 働きの色（このゲームの駒と同じ）----
const FN = { 'Ⅰ': 'T', 'Ⅱm': 'SD', 'Ⅲm': 'T', 'Ⅳ': 'SD', 'Ⅴ': 'D', 'Ⅵm': 'T', 'Ⅶm(♭5)': 'D', '→': 'R' };
const progChip = (name, extra = '') => {
  const c = name === '→' ? null : diatonicByName(name);
  return h('span', { class: `tp-chip ${FN[name] || 'T'}${extra}`, dataset: { chord: name } }, h('b', {}, name), c ? h('small', {}, c.symbol) : null);
};
// 盤のマス（'→' = 前のコードをのばす）を、鳴らす手順にする。のばしたぶん、前のコードの音を長く（dur）。光は、1マスずつ進める（next）
function progSteps(cells, light) {
  return cells.map((name, i) => {
    if (name === '→' || !name) return { notes: [], dur: 0, next: CHORD_S, onStart: () => light(i) };
    let span = 1;
    while (i + span < cells.length && (cells[i + span] === '→' || !cells[i + span])) span++;
    const c = diatonicByName(name);
    return { notes: c ? chordPlayNotes(c.notes) : [], dur: CHORD_S * span * 0.97, next: CHORD_S, onStart: () => light(i) };
  });
}

// ---- prog: コード進行を聴く（いくつかを、聴きくらべ）----
function prog(spec, ctx) {
  const done = ctx.task();
  const heard = new Set();
  const rows = spec.items.map((it, k) => {
    const cells = it.cells.map((n) => progChip(n));
    const light = (ci) => cells.forEach((c, j) => c.classList.toggle('hit', j === ci));
    const play = playBtn(it.label, () => {
      ctx.seq(progSteps(it.cells, light), { onEnd: () => { light(-1); heard.add(k); row.classList.add('tried'); if (heard.size === spec.items.length) { done(); doneMark(wrap); } } });
      ctx.log('prog', { k });
    });
    const row = h('div', { class: 'tp-row', dataset: { k: String(k) } }, h('div', { class: 'tp-head' }, play, it.note ? h('span', { class: 'tp-note' }, it.note) : null), h('div', { class: 'tp-cells', style: { '--cols': it.cells.length } }, ...cells));
    return row;
  });
  const wrap = h('div', { class: 'tw tw-prog' }, ...rows);
  return wrap;
}

// ---- compose: 自分でコード進行を作る（4つのマス + コードの一覧）----
function compose(spec, ctx) {
  const done = ctx.task();
  const size = spec.size || 4;
  const cells = Array(size).fill(null);
  const msg = readout();
  const slots = h('div', { class: 'tp-cells compose', style: { '--cols': size } });
  const render = () => {
    clear(slots).append(...cells.map((n, i) => (n ? h('button', { type: 'button', class: 'tp-slot has', dataset: { i: String(i) }, title: '押すと外せます', onclick: () => { cells[i] = null; render(); ctx.log('compose', { rm: i }); } }, progChip(n))
      : h('div', { class: 'tp-slot empty', dataset: { i: String(i) } }, h('i', {}, String(i + 1))))));
  };
  const light = (ci) => slots.querySelectorAll('.tp-slot').forEach((c, j) => c.classList.toggle('hit', j === ci));
  const palette = h('div', { class: 'tp-palette' }, ...(spec.palette || []).map((n) => h('button', { type: 'button', class: 'tp-pick', onclick: () => {
    const i = cells.indexOf(null);
    if (i < 0) { setRead(msg, ctx, '空いている場所がありません。入れたコードを押すと、外せます', 'ng'); return; }
    if (n === '→' && i === 0) { setRead(msg, ctx, '「→」は、前のコードをのばす駒です。1番目には置けません', 'ng'); return; }
    cells[i] = n; render(); ctx.log('compose', { put: n, i });
    if (n !== '→') { const c = diatonicByName(n); ctx.play(chordPlayNotes(c.notes), { duration: 1.0 }); }
    setRead(msg, ctx, cells.includes(null) ? 'つづけて、コードを選ぼう' : '4つそろいました。「▶ 聴く」で聴いてみよう');
  } }, progChip(n))));
  const play = playBtn('聴く', () => {
    if (!cells.some((n) => n && n !== '→')) { setRead(msg, ctx, 'まず、下のコードを押して、入れてみよう', 'ng'); return; }
    const full = !cells.includes(null);
    ctx.seq(progSteps(cells, light), { onEnd: () => { light(-1); if (full) { done(); doneMark(wrap); setRead(msg, ctx, '✓ できました。順番を入れかえて、もう一度聴いてみるのもおすすめです', 'ok'); } } });
    ctx.log('compose', { play: cells.join(',') });
  });
  const clearBtn = btn('全部はずす', () => { cells.fill(null); render(); ctx.log('compose', { clear: 1 }); }, 'subtle');
  render();
  setRead(msg, ctx, 'コードを押すと、1番から順に入ります');
  const wrap = h('div', { class: 'tw tw-compose' }, slots, h('div', { class: 'th-row' }, play, clearBtn), palette, msg);
  return wrap;
}

const BUILDERS = { keys, names, interval: intervalWidget, quiz, scale: scaleWidget, stairs, build, startnote, movable, lower, relative, chord: chordWidget, chords, third, grid7, chordlist, prog, compose };
export const WIDGET_KINDS = Object.keys(BUILDERS);

// 図（1つか、配列）を作る
export function buildWidgets(spec, ctx) {
  const list = Array.isArray(spec) ? spec : spec ? [spec] : [];
  const root = h('div', { class: 'th-art' });
  for (const s of list) {
    const f = BUILDERS[s && s.kind];
    if (f) root.append(f(s, ctx));
  }
  return root;
}
