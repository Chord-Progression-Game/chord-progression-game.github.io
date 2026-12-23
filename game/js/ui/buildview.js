// 「コード進行を作る」課題（調査モード）の帯。画面の上の真ん中（メロディの帯と同じ場所・同じ入れ物 #melody-roll）に、題・置いた数・ボタンだけを出す（2026-12-23: 条件をやめて、フリープレイのように自由に作る形にした。画面の情報量を減らし、盤を大きく）。
//   ・点・正解・条件を満たしたかは、出さない（調査の課題。結果の画面で見せる）。置いた駒の数（n / 8）と、「できた！ つぎへ」・「むずかしいので この課題を終わる」だけ
//   ・「むずかしいので この課題を終わる」は、2回押すと、そこまでの盤で終わる（押しまちがえ防止。3.5秒で、もとにもどる）
//   画面の部品だけ。条件の判定は game/study/build.js
import { h, clear } from './dom.js';

export class BuildView {
  constructor({ root, onDone = () => {}, onGiveUp = () => {} }) {
    this.root = root; this.onDone = onDone; this.onGiveUp = onGiveUp;
    this.stage = null; this.count = null; this.doneBtn = null; this.giveBtn = null; this._timer = null;
  }

  show(stage) {
    this.stage = stage;
    const root = clear(this.root);
    this.count = h('span', { class: 'bv-count', id: 'bv-count', 'aria-live': 'polite' }, '0 / 8');
    this.doneBtn = h('button', { class: 'chip primary', id: 'btn-build-done', type: 'button', disabled: true, onclick: () => this.onDone() }, stage.doneLabel || 'できた！ つぎへ');
    this.giveBtn = h('button', { class: 'chip quiet', id: 'btn-build-stop', type: 'button', onclick: () => this._give() }, '難しいので この課題を終わる');
    const head = h('div', { class: 'mr-head bv-head' }, h('b', { class: 'mr-label' }, '課題'), h('span', { class: 'mr-title' }, stage.title), this.count, this.giveBtn, this.doneBtn);
    root.append(head, h('p', { class: 'bv-note' }, stage.note || ''));
    root.classList.add('bv');
    root.classList.remove('hidden');
  }

  hide() {
    clearTimeout(this._timer);
    this.root.classList.remove('bv');
    if (this.stage) { this.root.classList.add('hidden'); clear(this.root); }
    this.stage = null; this.count = null; this.doneBtn = null; this.giveBtn = null;
  }
  get visible() { return !!this.stage && !this.root.classList.contains('hidden'); }

  // 置いた駒の数（0〜8）。8つそろったら、「できた！ つぎへ」が押せる
  setCount(n) {
    if (!this.count) return;
    this.count.textContent = `${n} / 8`;
    this.count.classList.toggle('full', n >= 8);
    if (this.doneBtn) this.doneBtn.disabled = n < 8;
  }

  _give() {
    const b = this.giveBtn; if (!b) return;
    if (b.dataset.armed === '1') { clearTimeout(this._timer); b.dataset.armed = '0'; b.classList.remove('armed'); b.textContent = '難しいので この課題を終わる'; this.onGiveUp(); return; }
    b.dataset.armed = '1'; b.classList.add('armed'); b.textContent = 'もう一度押すと この課題を終わります';
    this._timer = setTimeout(() => { if (!this.giveBtn) return; b.dataset.armed = '0'; b.classList.remove('armed'); b.textContent = '難しいので この課題を終わる'; }, 3500);
  }
}
