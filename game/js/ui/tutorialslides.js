// チュートリアルの説明（スライド）。ステージが始まると、1枚ずつ、絵つきで出る。「▶」で、つぎへ。最後の1枚で「はじめる」。
//   「ガイド」を押すと、いつでも、もういちど見られる（2026-12-01 夜のご指定。説明を段階的に: 読み飛ばしや、文字の多さを防ぐ）
//   ・1枚 = 絵（ui/slideart.js）+ 短い文。中身は、game/tutorial_slides.js
//   ・◀ ▶・矢印キー・点で進む。Esc・「とじる」・暗いところを押すと、閉じる
//   ・画面の部品だけ。開く・閉じるときの状態は、呼ぶ側（app.js）が決める（使い方の画面と同じやり方）
import { h, clear } from './dom.js';
import { buildArt } from './slideart.js';
import { richNodes } from './richtext.js';
import { slidesFor, SLIDES_LAST_NOTE } from '../game/tutorial_slides.js';
import { GLOSSARY, noteOf } from '../game/glossary.js';

// ※の1行: 用語集の id なら、その用語の、ひとこと説明。そうでなければ、その文のまま
export const noteText = (n) => `※ ${GLOSSARY[n] ? noteOf(n) : n}`;

export class TutorialSlides {
  // root: 入れ物 / getContext: 図に渡す { table, icons, poseFor } を返す関数 / canOpen: 開いてよいとき true / onOpen・onClose: 開いた・閉じたときの知らせ
  // onListen: 「▶ お手本を聴く」を押したとき（stage を渡す）。なければ、ボタンを出さない
  constructor({ root, getContext = () => ({}), canOpen = () => true, onOpen = () => {}, onClose = () => {}, onListen = null, decks = null }) {
    Object.assign(this, { root, getContext, canOpen, onOpen, onClose, onListen });
    this.decks = decks;                                       // テスト用: ステージの id → スライドの配列。なければ、tutorial_slides.js
    this.isOpen = false;
    this.stage = null;
    this.index = 0;
    this.openedAuto = false;
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });          // 外側（暗いところ）を押しても、閉じる
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const onButton = e.target && /^(BUTTON|INPUT|A|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'Escape') { this.close(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { this.next(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { this.go(this.index - 1); e.preventDefault(); }
      else if ((e.key === 'Enter' || e.key === ' ') && !onButton) { this.next(); e.preventDefault(); }        // ボタンに、焦点があるときは、ボタンの働きにまかせる（二重に進まない）
    });
  }

  slidesOf(stage) { return (this.decks ? this.decks[stage && stage.id] : slidesFor(stage && stage.id)) || []; }
  hasSlides(stage) { return this.slidesOf(stage).length > 0; }
  get count() { return this.stage ? this.slidesOf(this.stage).length : 0; }

  // stage: ステージ / index: 何枚目から（0〜）/ auto: ステージの始まりに、自動で開いたとき true
  open(stage, { index = 0, auto = false } = {}) {
    if (!stage || !this.hasSlides(stage)) return false;
    if (this.isOpen) { this.stage = stage; this.go(index); return true; }
    if (!this.canOpen()) return false;                       // ほかの画面（メニュー・編集画面・結果など）が開いているときは、開かない
    this.isOpen = true;
    this.stage = stage;
    this.openedAuto = !!auto;
    this.index = Math.max(0, Math.min(this.count - 1, index));
    this.root.classList.remove('hidden');
    this.render();
    this.onOpen(stage);
    return true;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden');
    clear(this.root);
    const stage = this.stage;
    this.onClose(stage);
  }

  next() { if (this.index >= this.count - 1) this.close(); else this.go(this.index + 1); }

  go(i) {
    const n = Math.max(0, Math.min(this.count - 1, i));
    if (n === this.index && this.root.firstChild) return;
    this.index = n;
    this.render();
  }

  render() {
    const stage = this.stage, deck = this.slidesOf(stage), s = deck[this.index], last = this.index === deck.length - 1;
    const kicker = stage.no === null || stage.no === undefined ? 'GUIDE' : `STAGE ${String(stage.no).padStart(2, '0')}`;
    const card = h('div', { class: 'card sl-card', role: 'dialog', 'aria-label': 'チュートリアルの説明', dataset: { stage: stage.id, slide: String(this.index + 1) }, style: { '--c': stage.color || '' } },
      h('div', { class: 'sl-head' },
        h('b', {}, kicker), h('h3', {}, stage.title), h('span', { class: 'sl-count' }, `${this.index + 1} / ${deck.length}`),
        h('button', { class: 'chip', id: 'sl-close', onclick: () => this.close() }, '✕ とじる')),
      h('div', { class: 'sl-body' },
        buildArt(s.art, this.getContext()),
        h('p', { class: 'sl-text' }, ...richNodes(s.text)),                                   // 用語は、青い下線（タップで説明）。全部の出現（richtext.js の LINK_ALL。2026-12-02 のご回答）
        s.notes && s.notes.length ? h('ul', { class: 'sl-notes-ref' }, ...s.notes.map((n) => h('li', {}, noteText(n)))) : null,       // ※ 新しい用語の、ひとこと説明
        last ? h('p', { class: 'sl-lastnote' }, ...richNodes(SLIDES_LAST_NOTE)) : null),
      h('div', { class: 'sl-foot' },
        h('button', { class: 'chip', id: 'sl-prev', disabled: this.index === 0, onclick: () => this.go(this.index - 1), 'aria-label': 'まえの説明' }, '◀'),
        h('div', { class: 'sl-dots' }, ...deck.map((q, k) => h('button', { class: `sl-dot${k === this.index ? ' on' : ''}${k < this.index ? ' past' : ''}`, 'aria-label': `${k + 1}枚目`, onclick: () => this.go(k) }))),
        this.onListen && stage.solution && stage.solution.length ? h('button', { class: 'chip listen', id: 'sl-listen', title: 'このステージのお手本を、先に聴いてみよう', onclick: () => this.onListen(stage) }, h('b', {}, '▶'), ' お手本を聴く') : null,
        h('button', { class: 'chip primary', id: 'sl-next', onclick: () => this.next() }, last ? '▶ はじめる' : 'つぎへ ▶')));
    clear(this.root).append(card);
    const nx = card.querySelector('#sl-next');
    if (nx) { try { nx.focus({ preventScroll: true }); } catch (e) { /* 何もしない */ } }          // キーボードで、Enter・スペースでも進める
    const body = card.querySelector('.sl-body'); if (body) body.scrollTop = 0;
  }
}
