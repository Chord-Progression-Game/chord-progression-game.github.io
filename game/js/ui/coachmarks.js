// 機能の案内（コーチマーク）。2026-12-04 のご指定:「アイビスペイントの簡易チュートリアルのように、初回起動時に、アイコンに吹き出しで説明を書く。説明のときだけ、アイコン以外は暗くする」。
//   ・1つずつ、ボタン（や盤）のまわりだけを明るく残して、ほかを暗くし、吹き出しで説明する
//   ・画面のどこを押しても「つぎへ」（いちばん最後は、おわり）。「スキップ」で、すぐおわる。Esc でも、おわる
//   ・案内のあいだは、うしろの画面はさわれない（押しても、案内が進むだけ）
//   ・見えていないもの（スマホで隠れているボタンなど）は、とばす
//   ・どの案内を見たかは、呼ぶ側（app.js）が覚える（save.tours）
//   step: { target: CSS セレクタ | 要素を返す関数 | { left, top, width, height } を返す関数, title, text, pad（明るく残す、まわりの余白 px）}
import { h, clear } from './dom.js';
import { settleText } from './phrases.js';

const MARGIN = 10;             // 吹き出しと、画面のはしの間
const GAP = 14;                // 明るい所と、吹き出しの間（矢印のぶん）

// inView: 画面の中に見えているときだけ（false = 画面の外でも、あれば）
export function rectOf(target, inView = true) {
  let t = target;
  if (typeof t === 'function') t = t();
  if (!t) return null;
  if (typeof t === 'string') t = document.querySelector(t);
  if (!t) return null;
  if (t.getBoundingClientRect) {
    if (t.closest && t.closest('.hidden')) return null;
    const cs = getComputedStyle(t);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = t.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return null;
    if (inView && (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight)) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  if (Number.isFinite(t.left) && t.width > 2 && t.height > 2) return t;
  return null;
}

export class CoachMarks {
  constructor({ root, onStart = () => {}, onEnd = () => {}, onEvent = () => {} }) {
    Object.assign(this, { root, onStart, onEnd, onEvent });
    this.steps = [];
    this.index = 0;
    this.id = null;
    this.isOpen = false;
    root.addEventListener('click', (e) => {
      if (!this.isOpen) return;
      e.preventDefault(); e.stopPropagation();
      if (e.target.closest && e.target.closest('[data-cm="skip"]')) { this.end('skip'); return; }
      if (e.target.closest && e.target.closest('[data-cm="prev"]')) { this.go(this.index - 1, -1); return; }
      this.next();
    });
    for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'contextmenu', 'dblclick', 'wheel']) {
      root.addEventListener(type, (e) => { if (this.isOpen) e.stopPropagation(); }, { passive: type !== 'contextmenu' });          // うしろの画面に、届かせない
    }
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.end('skip'); }
      else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); this.next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); this.go(this.index - 1, -1); }
    }, true);
    window.addEventListener('resize', () => { if (this.isOpen) this.render(); });
  }

  // 案内を始める。見えるものが1つもなければ、始めない（false）
  start(id, steps) {
    if (this.isOpen) this.end('replaced');
    this.id = id;
    this.steps = steps.slice();
    this.index = -1;
    if (!this.steps.some((s) => rectOf(s.target, false))) { this.id = null; return false; }
    this.isOpen = true;
    this.root.classList.remove('hidden');
    document.body.classList.add('coach-on');
    this.onStart(id);
    this.onEvent('tour', { id, a: 'start', n: steps.length });
    this.go(0, 1);
    return true;
  }
  next() { if (this.isOpen) this.go(this.index + 1, 1); }
  // i 番目へ。見えないものは、dir の向きに、とばす
  go(i, dir = 1) {
    let k = i;
    while (k >= 0 && k < this.steps.length && !this._reveal(this.steps[k])) k += dir;
    if (k < 0) return;
    if (k >= this.steps.length) { this.end('done'); return; }
    this.index = k;
    this.onEvent('tour', { id: this.id, a: 'step', i: k });
    this.render();
  }
  end(why = 'done') {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden');
    document.body.classList.remove('coach-on');
    clear(this.root);
    const id = this.id;
    this.onEvent('tour', { id, a: why, i: this.index });
    this.id = null;
    this.onEnd(id, why);
  }

  // 画面の外（スマホの、横になぞる上のバーの中など）にあるボタンは、見えるところまで動かしてから、見えるか調べる
  _reveal(s) {
    if (rectOf(s.target)) return true;
    const el = typeof s.target === 'string' ? document.querySelector(s.target) : null;
    if (!el || !rectOf(s.target, false) || !el.scrollIntoView) return false;
    try { el.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { return false; }
    return !!rectOf(s.target);
  }
  // 何番目か（あるものだけを数える。画面の外でも、動かせば見えるものは数える）
  _count() {
    const vis = this.steps.map((s) => !!rectOf(s.target, false));
    return { n: vis.filter(Boolean).length, k: vis.slice(0, this.index + 1).filter(Boolean).length };
  }

  render() {
    const s = this.steps[this.index];
    const r = rectOf(s.target);
    if (!r) { this.go(this.index + 1, 1); return; }
    const pad = s.pad ?? 6;
    const spot = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
    const { n, k } = this._count();
    const last = k >= n;
    const bubble = h('div', { class: 'cm-bubble', role: 'dialog', 'aria-label': s.title || '機能の案内' },
      h('div', { class: 'cm-top' }, h('b', { class: 'cm-title' }, s.title || ''), h('span', { class: 'cm-count' }, `${k} / ${n}`)),
      h('p', { class: 'cm-text' }, s.text || ''),                    // 青い下線の用語は、つけない（押すと、案内が進むので）
      h('div', { class: 'cm-btns' },
        h('button', { type: 'button', class: 'chip subtle', dataset: { cm: 'skip' } }, last ? '' : 'スキップ'),
        k > 1 ? h('button', { type: 'button', class: 'chip', dataset: { cm: 'prev' }, 'aria-label': 'まえへ' }, '◀') : null,
        h('button', { type: 'button', class: 'chip primary', dataset: { cm: 'next' } }, last ? '終わり ✓' : '次へ ▶')),
      k === 1 && !last ? h('small', { class: 'cm-hint' }, 'どこを押しても次へ進みます') : null);          // 進め方は、最初の1枚だけに書く（2026-12-29）
    if (last) { const sk = bubble.querySelector('[data-cm="skip"]'); if (sk) sk.remove(); }
    const spotEl = h('div', { class: 'cm-spot', style: { left: `${spot.left}px`, top: `${spot.top}px`, width: `${spot.width}px`, height: `${spot.height}px` } });
    clear(this.root).append(spotEl, bubble);
    // 吹き出しの位置: 下 → 上 → 右 → 左 の順に、入るところ
    settleText();
    const bw = Math.min(bubble.offsetWidth || 300, innerWidth - MARGIN * 2), bh = bubble.offsetHeight || 140;
    const below = spot.top + spot.height + GAP, above = spot.top - GAP - bh;
    let place, x, y;
    if (below + bh <= innerHeight - MARGIN) { place = 'below'; y = below; }
    else if (above >= MARGIN) { place = 'above'; y = above; }
    else if (spot.left + spot.width + GAP + bw <= innerWidth - MARGIN) { place = 'right'; x = spot.left + spot.width + GAP; y = spot.top + spot.height / 2 - bh / 2; }
    else if (spot.left - GAP - bw >= MARGIN) { place = 'left'; x = spot.left - GAP - bw; y = spot.top + spot.height / 2 - bh / 2; }
    else { place = 'inside'; y = Math.max(MARGIN, innerHeight - bh - MARGIN); }
    if (place === 'below' || place === 'above' || place === 'inside') x = spot.left + spot.width / 2 - bw / 2;
    x = Math.max(MARGIN, Math.min(innerWidth - bw - MARGIN, x));
    y = Math.max(MARGIN, Math.min(innerHeight - bh - MARGIN, y));
    bubble.style.left = `${x}px`; bubble.style.top = `${y}px`; bubble.style.width = `${bw}px`;
    bubble.dataset.place = place;
    const ax = Math.max(16, Math.min(bw - 16, spot.left + spot.width / 2 - x));                     // 矢印（明るい所を指す）
    const ay = Math.max(16, Math.min(bh - 16, spot.top + spot.height / 2 - y));
    bubble.style.setProperty('--ax', `${ax}px`); bubble.style.setProperty('--ay', `${ay}px`);
    const nx = bubble.querySelector('[data-cm="next"]');
    if (nx) { try { nx.focus({ preventScroll: true }); } catch (e) { /* 何もしない */ } }
  }
}
