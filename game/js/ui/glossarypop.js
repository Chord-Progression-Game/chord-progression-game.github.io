// 用語の説明のポップアップ（2026-12-01 夜のご指定: 青い下線の用語をタップすると、簡単な説明。画面のどこかをタップすると消える）。
//   ・青い下線の用語（.gl-term）を押すと、その用語の近くに、説明の札を出す。札のうしろは、画面いっぱいの、すきとおった膜（#gl-layer）。膜のどこを押しても、閉じる
//   ・閉じるときの押しは、膜が受けとめる（うしろの画面の、ボタンは、押されない）。キーを押しても、閉じる
//   ・用語の中身は game/glossary.js。ここは、出す・閉じる・置き場所だけ
import { h, clear } from './dom.js';
import { GLOSSARY } from '../game/glossary.js';
import { plainNodes } from './richtext.js';
import { settleText } from './phrases.js';

const GHOST_MS = 250;          // 開いてから、これより早い click は、閉じる押しとして数えない（2026-12-28: スマホの理論の基礎で、用語を押すと、開いた瞬間に閉じていた）

export class GlossaryPop {
  constructor({ root, doc = document, win = window } = {}) {
    this.root = root;
    this.doc = doc; this.win = win;
    this.isOpen = false;
    this.id = null;
    this.openedAt = 0;
    doc.addEventListener('click', (e) => {                              // 用語を押した: 説明を出す（ほかの画面の、押したときの働きは、起こさない）
      const b = e.target && e.target.closest ? e.target.closest('.gl-term') : null;
      if (!b || this.isOpen) return;
      e.preventDefault(); e.stopPropagation();
      this.show(b.getAttribute('data-gl'), b);
    }, true);
    const eat = (e) => { e.preventDefault(); e.stopPropagation(); };
    root.addEventListener('click', (e) => { eat(e); if (this.win.performance.now() - this.openedAt > GHOST_MS) this.hide(); });                // 膜のどこを押しても、閉じる。開いた直後の click は、開いた押しの続き（指の押しは、離したあとに click が届く）なので、閉じない
    root.addEventListener('contextmenu', (e) => { eat(e); this.hide(); });
    root.addEventListener('pointerdown', (e) => { e.stopPropagation(); });          // 押した瞬間は、うしろへ届かせない（閉じるのは、離したとき = click）
    win.addEventListener('keydown', (e) => {                                          // 用語にフォーカスがあるとき: Enter・スペースで、説明を出す（<span role=button> なので、自分で受ける）
      if (this.isOpen || (e.key !== 'Enter' && e.key !== ' ')) return;
      const b = e.target && e.target.closest ? e.target.closest('.gl-term') : null;
      if (!b) return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.show(b.getAttribute('data-gl'), b);
    }, true);
    win.addEventListener('keydown', (e) => {                                          // 開いているあいだは、どのキーでも、閉じる（キーは、うしろの画面へ渡さない）
      if (!this.isOpen || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      e.preventDefault(); e.stopImmediatePropagation(); this.hide();
    }, true);
    win.addEventListener('resize', () => { if (this.isOpen) this.hide(); });
  }

  // id: 用語の id / anchor: 押した用語の要素（この近くに出す）。戻り値: 出せたら true
  show(id, anchor = null) {
    const g = GLOSSARY[id];
    if (!g) return false;
    clear(this.root);
    const pop = h('div', { class: 'gl-pop', role: 'dialog', 'aria-label': `${g.term}の説明`, dataset: { gl: id } },
      h('b', { class: 'gl-name' }, g.term, g.read ? h('small', {}, `（${g.read}）`) : null),
      h('p', { class: 'gl-short' }, ...plainNodes((g.course && this.doc.body.dataset.overlay === 'theory') ? g.course : g.short)),          // 「音楽理論の基礎」の中では、まだ習っていないこと（コード・度数・働き）を出さない説明（course）を使う
      g.example ? h('p', { class: 'gl-ex' }, g.example) : null,
      h('span', { class: 'gl-close' }, 'どこかをタップで閉じる'));
    this.root.append(pop);
    this.root.classList.remove('hidden');
    this.isOpen = true; this.id = id; this.openedAt = this.win.performance.now();
    this.doc.body.classList.add('gl-open');
    this._place(pop, anchor);
    return true;
  }

  hide() {
    if (!this.isOpen) return;
    this.isOpen = false; this.id = null;
    this.root.classList.add('hidden');
    clear(this.root);
    this.doc.body.classList.remove('gl-open');
  }

  // 押した用語の、すぐ下に（入りきらなければ、上に・まん中に）。画面の外には、はみ出さない
  _place(pop, anchor) {
    const W = this.win.innerWidth, H = this.win.innerHeight, M = 8;
    settleText();
    const r = pop.getBoundingClientRect();
    let left = (W - r.width) / 2, top = (H - r.height) / 2;
    if (anchor && anchor.getBoundingClientRect) {
      const a = anchor.getBoundingClientRect();
      left = a.left + a.width / 2 - r.width / 2;
      top = a.bottom + 10;
      if (top + r.height > H - M) top = a.top - r.height - 10;                       // 下に入らなければ、上に
      if (top < M) top = Math.max(M, (H - r.height) / 2);                              // 上にも入らなければ、まん中に
    }
    left = Math.max(M, Math.min(W - r.width - M, left));
    top = Math.max(M, Math.min(H - r.height - M, top));
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }
}
