// 「コード進行を作る」課題（調査モード）の帯。画面の上の真ん中（メロディの帯と同じ場所・同じ入れ物 #melody-roll）に、題・置いた数・ボタンだけを出す（2026-12-23: 条件をやめて、フリープレイのように自由に作る形にした。画面の情報量を減らし、盤を大きく）。
//   ・点・正解・条件を満たしたかは、出さない（調査の課題。結果の画面で見せる）。置いた駒の数（n / 8）と、「できた！ つぎへ」・「むずかしいので この課題を終わる」だけ
//   ・「むずかしいので この課題を終わる」は、2回押すと、そこまでの盤で終わる（押しまちがえ防止。3.5秒で、もとにもどる）
//   画面の部品だけ。条件の判定は game/study/build.js
//   2026-12-31: 操作の練習の「できた！ 次へ」は、手順が残っているあいだも押せる。押すと、何が残っているかが出て、その手順の札が光る（8つ全部に置いてから押して、何が足りないのか分からずに止まっていた）
//   2026-12-23 の 5回目: 調査の「操作の練習」（stage.ops）も、同じ帯に出す。置いた駒の数のかわりに、3つの手順の札（置く 0 / 3・動かす・外す）と、いまの手順の説明（数えるのは game/study/ops.js。ここは、見せるだけ）
import { h, clear } from './dom.js';
import { setTimeText } from './melodyview.js';
import { OPS_TEXT } from '../game/study/texts.js';
import { OPS_ORDER } from '../game/study/ops.js';

const BUILD_GIVE = { label: '難しいので この課題を終わる', confirm: 'もう一度押すと この課題を終わります' };
const OPS_GIVE = { label: OPS_TEXT.give, confirm: OPS_TEXT.giveConfirm };

export class BuildView {
  constructor({ root, onDone = () => {}, onGiveUp = () => {} }) {
    this.root = root; this.onDone = onDone; this.onGiveUp = onGiveUp;
    this.stage = null; this.count = null; this.doneBtn = null; this.giveBtn = null; this._timer = null;
    this.stepEls = null; this.note = null; this._give_ = BUILD_GIVE; this.timeEl = null; this._snap = null;
  }

  show(stage) {
    this.stage = stage;
    const root = clear(this.root);
    root.classList.remove('bv-ops');
    this.stepEls = null; this.note = null;
    if (stage.ops) { this._showOps(stage, root); return; }
    this._give_ = BUILD_GIVE;
    this.count = h('span', { class: 'bv-count', id: 'bv-count', 'aria-live': 'polite' }, '0 / 8');
    this.doneBtn = h('button', { class: 'chip primary', id: 'btn-build-done', type: 'button', disabled: true, onclick: () => this.onDone() }, stage.doneLabel || 'できた！ 次へ');
    this.giveBtn = h('button', { class: 'chip quiet', id: 'btn-build-stop', type: 'button', onclick: () => this._give() }, BUILD_GIVE.label);
    const head = h('div', { class: 'mr-head bv-head' }, h('b', { class: 'mr-label' }, '課題'), h('span', { class: 'mr-title' }, stage.title), this.count, this.timeEl = h('span', { class: 'mr-time', id: 'mr-time' }), this.giveBtn, this.doneBtn);
    root.append(head, h('p', { class: 'bv-note' }, stage.note || ''));
    root.classList.add('bv');
    root.classList.remove('hidden');
  }

  // 操作の練習: 3つの手順の札と、いまの手順の説明
  _showOps(stage, root) {
    this._give_ = OPS_GIVE;
    this.stepEls = {};
    const steps = OPS_ORDER.map((id) => {
      const t = OPS_TEXT.steps[id];
      const num = h('em', { class: 'bv-n' }, '');
      const li = h('li', { class: 'bv-step', dataset: { step: id } }, h('i', { class: 'bv-mk', 'aria-hidden': 'true' }), h('span', { class: 'bv-lb' }, t.label), num);
      this.stepEls[id] = { li, num };
      return li;
    });
    this._snap = null;
    this.doneBtn = h('button', { class: 'chip primary locked', id: 'btn-build-done', type: 'button', 'aria-disabled': 'true', onclick: () => (this._snap && this._snap.done ? this.onDone() : this._opsRest()) }, stage.doneLabel || 'できた！ 次へ');
    this.giveBtn = h('button', { class: 'chip quiet', id: 'btn-build-stop', type: 'button', onclick: () => this._give() }, OPS_GIVE.label);
    this.note = h('p', { class: 'bv-note', id: 'bv-note', 'aria-live': 'polite' }, '');
    const head = h('div', { class: 'mr-head bv-head' }, h('b', { class: 'mr-label' }, OPS_TEXT.label), h('span', { class: 'mr-title' }, stage.title), this.giveBtn, this.doneBtn);
    root.append(head, h('ol', { class: 'bv-steps', 'aria-label': '練習の手順' }, ...steps), this.note);
    root.classList.add('bv', 'bv-ops');
    root.classList.remove('hidden');
  }

  // 練習の進み具合（ops.js の OpsTracker の snapshot）。手順の札・いまの手順の説明・「できた！ つぎへ」が押せるか
  setOps(snap) {
    if (!this.stepEls || !snap) return;
    this._snap = snap;
    for (const s of snap.steps) {
      const el = this.stepEls[s.id];
      if (!el) continue;
      el.li.classList.toggle('done', !!s.done);
      el.li.classList.toggle('now', snap.current === s.id);
      if (snap.current === s.id) el.li.setAttribute('aria-current', 'step'); else el.li.removeAttribute('aria-current');
      el.num.textContent = s.need > 1 ? `${s.have} / ${s.need}` : '';
    }
    if (this.note) { this.note.textContent = snap.done ? OPS_TEXT.allDone : OPS_TEXT.steps[snap.current].how; this.note.classList.toggle('ok', !!snap.done); }
    if (this.doneBtn) { this.doneBtn.classList.toggle('locked', !snap.done); this.doneBtn.setAttribute('aria-disabled', snap.done ? 'false' : 'true'); }
  }
  // 手順が残っているのに「できた！ 次へ」を押した: 残っている手順を文で出して、その札を光らせる
  _opsRest() {
    const s = this._snap; if (!s || !this.note) return;
    const left = s.steps.filter((x) => !x.done);
    this.note.textContent = `${OPS_TEXT.rest(left.map((x) => OPS_TEXT.steps[x.id].label))}${OPS_TEXT.steps[s.current].how}`;
    for (const id of Object.keys(this.stepEls)) this.stepEls[id].li.classList.remove('nudge');
    left.forEach((x) => { const li = this.stepEls[x.id].li; void li.offsetWidth; li.classList.add('nudge'); });
  }

  // 残り時間（調査の課題の時間制限）
  setTime(text, low = false) { setTimeText(this.timeEl, text, low); }

  hide() {
    this.timeEl = null;
    clearTimeout(this._timer);
    this.root.classList.remove('bv', 'bv-ops');
    if (this.stage) { this.root.classList.add('hidden'); clear(this.root); }
    this.stage = null; this.count = null; this.doneBtn = null; this.giveBtn = null; this.stepEls = null; this.note = null; this._snap = null;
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
    const G = this._give_ || BUILD_GIVE;
    if (b.dataset.armed === '1') { clearTimeout(this._timer); b.dataset.armed = '0'; b.classList.remove('armed'); b.textContent = G.label; this.onGiveUp(); return; }
    b.dataset.armed = '1'; b.classList.add('armed'); b.textContent = G.confirm;
    this._timer = setTimeout(() => { if (!this.giveBtn) return; b.dataset.armed = '0'; b.classList.remove('armed'); b.textContent = G.label; }, 3500);
  }
}
