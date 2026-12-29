// メロディの帯（「メロディにコードをつける」ステージ）。画面の上に、流れているメロディを、8つのステップに分けて見せる。
//   ・1つ1つの音（棒）の色 = いまの和音に対しての聞こえ方（緑 = コードの音 / 水色 = テンション / 赤 = アヴォイド / 黄 = 不安定 / 灰 = 経過音）。和音がまだないステップは、白っぽい
//   ・ステップごとに、置いてある和音・そのステップの点・評価の記号（◎ ○ △ ×）。いまの再生位置の線も動く
//   ・ステップの列をクリックすると、その理由が出る（onPick）
//   ・帯を押す・左右になぞると、演奏の位置がそこへ動く（シークバーと同じ。seek。2026-12-30 のご指摘: 1周待たずに、聴きたい所へ戻りたい）
//   ・調査の課題では、残り時間を出す（setTime）
//   画面の部品だけ。メロディの判定は core/melody.js、盤の状態は game.js。呼ばれた内容を描くだけ。
import { h, clear } from './dom.js';
import { stepSegments, VERDICT, KIND_TEXT, SLOTS_PER_STEP, NUM_STEPS } from '../core/melody.js';

// 音の棒の色の凡例（ガイドの欄にも出す）
export const legendEl = (h2) => h2('div', { class: 'mr-legend' }, ...['chord', 'tension', 'passing', 'unstable', 'avoid'].map((k) => h2('span', { class: `lg-k k-${k}` }, KIND_TEXT[k])));

// 音の名前（英語）。調査の実技の帯で使う（理論コースと同じ書き方）
const LETTER = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FN_VAR = { T: 'var(--T)', SD: 'var(--SD)', D: 'var(--D)', X: 'var(--X)', R: 'var(--R)' };
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
const MOVE_PX = 1.5, DRAG_PX = 6;            // これより小さい動きは、数えない（ui/seekbar.js と同じ）/ これより動かしたら、クリック（理由を出す）にしない

// 残り時間の文字（調査の2つの課題の帯で使う。ui/buildview.js も）
export function setTimeText(el, text, low) {
  if (!el) return;
  if (el.textContent !== text) el.textContent = text;
  el.classList.toggle('low', !!low);
}

export class MelodyView {
  // seek: { begin() → つかめたら true, move(pos), end(pos) }（pos は、周回の何マス目か）
  constructor({ root, table, onPick = () => {}, onDone = () => {}, seek = null }) {
    this.root = root;
    this.table = table;
    this.onPick = onPick;
    this.stage = null;
    this.cols = [];
    this.segs = [];
    this.playhead = null;
    this.last = null;
    this.doneBtn = null;
    this.onDone = onDone;
    this.seek = seek; this._scrub = null; this._moved = false; this.timeEl = null;
  }

  // メロディを、帯に並べる（ステージが始まるとき）
  show(stage) {
    this.stage = stage;
    this.blind = !!stage.blind;                                // 調査の実技: 和音に合うか・ぶつかるかの色・記号・点は、出さない（答えが分かってしまうため）。置いた和音の名前だけ
    const mel = stage.melody;
    const root = clear(this.root);
    const lo = Math.min(...mel.notes.map((n) => n[2])) - 1, hi = Math.max(...mel.notes.map((n) => n[2])) + 1;
    const rows = hi - lo + 1;
    this.title = h('span', { class: 'mr-title' }, stage.bandTitle || stage.title);          // 調査の課題は、題（メロディにコードをつける）が、もう上のバーに出ている → 帯の見出しは「課題のメロディ」
    this.match = h('b', { class: 'mr-match' }, '0%');
    this.total = h('b', { class: 'mr-total' }, '+0');
    this.doneBtn = h('button', { class: 'chip primary', id: 'btn-melody-done', onclick: () => this.onDone() }, stage.doneLabel || 'できた！ 採点する');
    const head = h('div', { class: 'mr-head' },
      h('b', { class: 'mr-label' }, 'メロディ'), this.title,
      this.blind && stage.goalText ? h('span', { class: 'mr-goal' }, ...String(stage.goalText).split(/(\d+〜\d+番)/).map((x, i) => (i % 2 ? h('span', { class: 'nb' }, x) : x))) : null,             // 調査の課題: 目標の文（スマホの縦持ちだけ。ほかは、上のバーに出ている）
      this.blind ? h('span', { class: 'mr-hint' }, '帯を押すとそこから聴けます') : null,
      this.timeEl = this.blind ? h('span', { class: 'mr-time', id: 'mr-time' }) : null,
      h('span', { class: 'mr-stat' }, '相性 ', this.match, h('i', {}, '／ メロディの点 '), this.total),
      this.doneBtn);
    this.grid = h('div', { class: 'mr-grid', title: '押した所から聴けます。左右に動かすと、巻き戻し・早送りができます', style: { '--rows': rows } });
    this.grid.addEventListener('pointerdown', (e) => this._down(e));
    this.grid.addEventListener('pointermove', (e) => this._move(e));
    this.grid.addEventListener('pointerup', (e) => { if (this._scrub && e.pointerId === this._scrub.id) this._release(this._pos(e)); });
    this.grid.addEventListener('pointercancel', () => this.cancelSeek());
    this.grid.addEventListener('lostpointercapture', () => this.cancelSeek());
    this.grid.addEventListener('contextmenu', (e) => e.preventDefault());
    this.grid.addEventListener('click', (e) => {                              // つかんだ指を離すと、click は帯ぜんたいに届くので、場所から列を決める
      if (this._moved) { this._moved = false; return; }
      const col = e.target.closest && e.target.closest('.mr-col');
      this.onPick(col ? Number(col.dataset.step) : Math.min(NUM_STEPS - 1, Math.floor(this._pos(e) / SLOTS_PER_STEP)));
    });
    this.cols = [];
    this.segs = [];
    const all = stepSegments(mel);
    for (let k = 0; k < NUM_STEPS; k++) {
      const notes = h('div', { class: 'mr-notes' });
      for (const s of all[k]) {
        const el = h('div', { class: 'mn k-none', title: `${s.name}（${KIND_TEXT.none}）`, style: { '--x': `${(s.from / SLOTS_PER_STEP) * 100}%`, '--w': `${(s.len / SLOTS_PER_STEP) * 100}%`, '--r': String(s.midi - lo) } });
        if (!s.attack) el.classList.add('held');
        notes.append(el);
        this.segs.push({ el, step: k, index: s.index, seg: s });
      }
      // 調査の実技: 音の名前（英語。C D E…）を、棒の下に出す（メロディの音と和音の構成音を、見くらべて選べる）
      const names = stage.showNames ? h('div', { class: 'mr-names' }, ...all[k].map((s) => h('span', { class: `mr-nm${s.attack ? '' : ' held'}`, style: { '--x': `${(s.from / SLOTS_PER_STEP) * 100}%`, '--w': `${(s.len / SLOTS_PER_STEP) * 100}%` } }, s.attack ? LETTER[s.midi % 12] : ''))) : null;
      const chord = h('div', { class: 'mr-chord' }, '—');
      const pts = h('div', { class: 'mr-pts' }, '');
      const mark = h('div', { class: 'mr-mark' }, '');
      notes.append(h('span', { class: 'mr-no' }, String(k + 1)));
      const col = h('div', { class: 'mr-col v-missing', dataset: { step: String(k) } },
        notes, names, chord, h('div', { class: 'mr-foot' }, mark, pts));
      this.cols.push({ col, notes, chord, pts, mark });
      this.grid.append(col);
    }
    this.playhead = h('div', { class: 'mr-playhead' });
    this.grid.append(this.playhead);
    this._step = -1; this.last = null;
    root.append(head, this.grid);
    root.classList.remove('hidden');
  }

  hide() { this.cancelSeek(); this.root.classList.add('hidden'); this.stage = null; this.timeEl = null; }

  // ---- 帯を押す・なぞる = 演奏の位置を動かす
  get scrubbing() { return !!this._scrub; }
  _pos(e) {
    const r = this.grid.getBoundingClientRect();
    return Math.max(0, Math.min(1, r.width > 0 ? (e.clientX - r.left) / r.width : 0)) * NUM_STEPS * SLOTS_PER_STEP;
  }
  _down(e) {
    this._moved = false;
    if (!this.seek || this._scrub || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (!this.seek.begin()) return;                                            // 音が、まだ始まっていない など
    this._scrub = { id: e.pointerId, x: e.clientX, x0: e.clientX, pos: this._pos(e) };
    try { this.grid.setPointerCapture(e.pointerId); } catch (err) { /* 何もしない */ }
    this.grid.classList.add('is-scrubbing');
    this.seek.move(this._scrub.pos);
  }
  _move(e) {
    const s = this._scrub;
    if (!s || e.pointerId !== s.id || Math.abs(e.clientX - s.x) < MOVE_PX) return;
    if (Math.abs(e.clientX - s.x0) > DRAG_PX) this._moved = true;
    s.x = e.clientX; s.pos = this._pos(e);
    this.seek.move(s.pos);
  }
  _release(pos) {
    const s = this._scrub; if (!s) return;
    this._scrub = null;
    this.grid.classList.remove('is-scrubbing');
    try { if (this.grid.hasPointerCapture(s.id)) this.grid.releasePointerCapture(s.id); } catch (err) { /* 何もしない */ }
    this.seek.end(pos);
  }
  // 画面が切りかわるときなど: つかんでいたら、その場所ではなす
  cancelSeek() { if (this._scrub) this._release(this._scrub.pos); }

  // 調査の課題の残り時間（text = 「残り 4:32」/ low = 残りわずか）
  setTime(text, low = false) { setTimeText(this.timeEl, text, low); }
  get visible() { return !this.root.classList.contains('hidden'); }

  // 盤が変わったとき: result = analysis.melody（core/melody.js の judgeMelody の結果）
  update(result) {
    if (!result || !this.stage) return;
    if (this.blind) {                                          // 置いた和音の名前だけ（色・記号・点・音の棒の色は、更新しない）
      result.steps.forEach((st, k) => {
        const c = this.cols[k], chord = st.chord ? this.table.byName(st.chord) : null;
        c.chord.textContent = chord ? chord.name : (st.hasNotes ? '？' : '');
        c.chord.dataset.fn = chord ? chord.fn : '';
        if (chord) c.chord.style.setProperty('--c', FN_VAR[chord.fn] || 'var(--line-2)'); else c.chord.style.removeProperty('--c');
        c.chord.classList.toggle('empty', !chord);
        c.col.title = chord ? `${k + 1}番（${chord.name}）` : '';
      });
      return;
    }
    const pct = Math.round(result.match * 100);
    this.match.textContent = `${pct}%`;
    this.total.textContent = signed(result.total);
    this.match.parentElement.classList.toggle('good', pct >= 80);
    result.steps.forEach((st, k) => {
      const c = this.cols[k];
      const v = VERDICT[st.verdict] || VERDICT.rest;
      c.col.className = `mr-col v-${st.verdict}${this.last && this.last.steps[k] && this.last.steps[k].verdict !== st.verdict ? ' flash' : ''}`;
      const chord = st.chord ? this.table.byName(st.chord) : null;
      c.chord.textContent = chord ? chord.name : (st.hasNotes ? '？' : '');
      c.chord.dataset.fn = chord ? chord.fn : '';
      if (chord) c.chord.style.setProperty('--c', FN_VAR[chord.fn] || 'var(--line-2)'); else c.chord.style.removeProperty('--c');
      c.chord.classList.toggle('empty', !chord);
      c.mark.textContent = v.mark;
      c.pts.textContent = st.hasNotes && chord ? `${signed(st.points)}${st.bonus ? ` ＋${st.bonus}` : ''}` : '';
      c.col.title = st.hasNotes ? `${k + 1}番${chord ? `（${chord.name}）` : ''}: ${v.text}` : v.text;
    });
    for (const s of this.segs) {
      const it = result.steps[s.step].items.find((x) => x.index === s.index);
      const kind = it ? it.kind : 'none';
      s.el.className = `mn k-${kind}${s.seg.attack ? '' : ' held'}`;
      s.el.title = it && it.text ? it.text : `${s.seg.name}（${KIND_TEXT.none}）`;
    }
    // 変わった列を、ちょっと光らせる（次の更新で、もとにもどる）
    clearTimeout(this._flashTimer);
    this._flashTimer = setTimeout(() => this.cols.forEach((c) => c.col.classList.remove('flash')), 700);
    this.last = result;
  }

  // 再生位置（0〜1。1周のうち、どこか）。null で消す
  setPlayhead(fraction) {
    if (!this.playhead) return;
    if (fraction === null || fraction === undefined) { this.playhead.style.opacity = '0'; return; }
    this.playhead.style.opacity = '1';
    this.playhead.style.left = `${fraction * 100}%`;
    const step = Math.min(NUM_STEPS - 1, Math.floor(fraction * NUM_STEPS));
    if (step !== this._step) { this._step = step; this.cols.forEach((c, i) => c.col.classList.toggle('now', i === step)); }
  }

  // 「採点する」ボタンを、いま押せるか（和音が1つでもあるとき）
  setDoneEnabled(on) { if (this.doneBtn) this.doneBtn.disabled = !on; }
}

