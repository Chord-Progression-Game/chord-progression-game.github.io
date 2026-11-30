// 点が動いた理由を、動かした駒の位置に、出す（2026-12-01 夜。ご指摘:「点数に納得感が欲しい」。
//   知らない間にゲームが進んでいる・何で点が取れたのか、そして下がったのかが、体験の中で分からない、への答えの1つ）。
//   ・駒を置く・外す・置きかえる・動かすと、その駒の頭の上に、「+点数 理由」の札が出る（差の大きい順に、3行まで。残りは「ほか N 件」）。技が決まったとき・なくなったとき・コンボ・種類ボーナス・ジャッジ・「？」の減点が、同じ形で出る
//   ・出し方（差の計算）は core/scorediff.js。ここは、画面に重ねるだけ。点そのものは、変えない
//   ・札は、操作の邪魔をしない（pointer-events: none）。3.8秒で、ゆっくり消える。同じ駒の札は、置きかわる。3枚まで
//   ・クリックして理由を読むのは、右の「技」の欄の行（これまでどおり）。ここは、「いま、何で動いたか」を、その場で見せる
import { h } from './dom.js';
import { pickLines, changeText } from '../core/scorediff.js';

const signed = (n) => (n < 0 ? `−${-n}` : n > 0 ? `+${n}` : '±0');
// 技の名前「ドミナントモーション（ツーファイブワン）」は、長いので、折り返すとき、かっこの途中で切らず、「（…）」を、ひとかたまりで、次の行へ送る（文字は、そのまま）
const nameParts = (label) => { const m = /^(.*?)(（[^（）]+）)$/.exec(label || ''); return m && m[1] ? [m[1], h('span', { class: 'nm-var' }, m[2])] : [label || '']; };
const ANCHOR_Y = 1.85;        // 札を置く高さ（駒の板からの高さ。人型の頭より上）
const TOUCH = 2;               // 札どうしが、この px より近いとき（重なっている・ふれそう）は、重なっているとみなす（offsetWidth の丸めと、ふちの線のぶん）

export class ScoreFx {
  // layer: 札を入れる DOM / scene: 3D の画面（slotToScreen で、駒の画面の位置を知る）/ minTop: 札を置いてよい、いちばん上（画面の上の部品の下）を返す関数
  // avoid: 札を、かぶせたくない場所（技のスタンプ・3D の技の名前の枠など）の四角 [左, 上, 右, 下] の一覧を返す関数
  // maxBottom: 札を置いてよい、いちばん下（下の駒のトレイの上）を返す関数
  // dropOverlapped: 新しい札と重なる、前の札は、消す（つづけて置いたとき、となりの駒の札どうしが、重なって読めなくならないように。最新の操作の理由を、優先する）
  constructor({ layer, scene, ms = 3800, maxCards = 3, maxLines = 3, minTop = () => 0, maxBottom = () => window.innerHeight, avoid = () => [], dropOverlapped = true } = {}) {
    this.layer = layer; this.scene = scene; this.ms = ms; this.maxCards = maxCards; this.maxLines = maxLines; this.minTop = minTop; this.maxBottom = maxBottom; this.avoid = avoid; this.dropOverlapped = dropOverlapped;
    this.cards = [];
  }

  _line(it) {
    const note = changeText(it);
    return h('div', { class: `fx-line ${it.points < 0 ? 'neg' : 'pos'}${it.kind === 'trick' || it.kind === 'odd' ? ' main' : ''}`, style: it.color ? { '--c': it.color } : null },
      h('span', { class: 'pt' }, signed(it.points)),
      h('span', { class: 'nm' }, ...nameParts(it.label)),
      note ? h('small', { class: 'nt' }, note) : null);
  }

  // delta: scoreDelta の結果 / slot: 動かした駒の位置（0〜7）。札を出したら、その DOM を返す（出さないときは null）
  show(delta, slot) {
    if (!this.layer || !delta || !delta.items || !delta.items.length || slot === null || slot === undefined || slot < 0) return null;
    const { lines, rest } = pickLines(delta, this.maxLines);
    const card = h('div', { class: `fx-card ${delta.total < 0 ? 'neg' : delta.total > 0 ? 'pos' : 'zero'}`, dataset: { slot: String(slot) } });
    for (const it of lines) card.append(this._line(it));
    if (rest) card.append(h('div', { class: `fx-line rest ${rest.points < 0 ? 'neg' : 'pos'}` }, h('span', { class: 'pt' }, signed(rest.points)), h('span', { class: 'nm' }, `ほか ${rest.count} 件`)));
    const count = lines.length + (rest ? 1 : 0);
    if (count >= 2) card.append(h('div', { class: 'fx-total' }, h('span', {}, '合計'), h('b', {}, signed(delta.total))));
    // 同じ駒の、前の札は、置きかえる。多すぎるときは、古いものから消す
    for (const c of [...this.cards]) if (c.el.dataset.slot === String(slot)) this._drop(c);
    while (this.cards.length >= this.maxCards) this._drop(this.cards[0]);
    this.layer.append(card);
    const box = this._place(card, slot);                                      // 置いた場所の四角 { l, t, r, b }（アニメーションで動く見た目ではなく、レイアウトの四角で、重なりを決める）
    if (this.dropOverlapped) {
      for (const c of [...this.cards]) {
        const b = c.box;
        if (Math.min(box.r, b.r) - Math.max(box.l, b.l) > -TOUCH && Math.min(box.b, b.b) - Math.max(box.t, b.t) > -TOUCH) this._drop(c);
      }
    }
    const entry = { el: card, box, t1: setTimeout(() => card.classList.add('out'), this.ms), t2: setTimeout(() => this._drop(entry), this.ms + 600) };
    this.cards.push(entry);
    return card;
  }

  // 札の置き場所を、2つの候補（駒の頭の上・駒の手前）から選ぶ。かぶせたくない場所（技のスタンプ・3D の技の名前の枠。avoid）との重なりが少ないほう。
  //   同じくらいなら、頭の上。上の段の駒は、頭の上に、技の名前の枠・スタンプがあるので、手前（下）になることが多い。左右は、画面からはみ出さない
  _place(card, slot) {
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = card.offsetWidth, hgt = card.offsetHeight;
    const top0 = this.minTop(), bottom0 = Math.min(vh - 8, this.maxBottom() - 4);
    const clamp = (x, y) => ({ x: Math.max(8, Math.min(vw - w - 8, x)), y: Math.max(top0, Math.min(bottom0 - hgt, y)) });
    const up = this.scene.slotToScreen(slot, ANCHOR_Y), down = this.scene.slotToScreen(slot, 0.05, 0.78);       // 手前の候補は、駒の板の、手前の縁（半分の奥行き 0.67）より下。置いたばかりの駒の、コード名にかけない
    const cands = [
      { ...clamp(up.x - w / 2, up.y - hgt - 4), pen: 0, below: false },
      { ...clamp(down.x - w / 2, down.y + 4), pen: 30, below: true },
    ];
    const boxes = this.avoid() || [];
    const overlap = (c) => boxes.reduce((s, b) => {
      const ox = Math.min(c.x + w, b[2]) - Math.max(c.x, b[0]), oy = Math.min(c.y + hgt, b[3]) - Math.max(c.y, b[1]);
      return s + (ox > 0 && oy > 0 ? ox * oy : 0);
    }, 0);
    let best = cands[0], bestScore = Infinity;
    for (const c of cands) { const sc = overlap(c) + c.pen; if (sc < bestScore) { best = c; bestScore = sc; } }
    if (best.below) card.classList.add('below');
    const x = Math.round(best.x), y = Math.round(best.y);
    card.style.left = `${x}px`; card.style.top = `${y}px`;
    return { l: x, t: y, r: x + w, b: y + hgt };
  }

  _drop(entry) {
    if (!entry) return;
    clearTimeout(entry.t1); clearTimeout(entry.t2);
    entry.el.remove();
    const i = this.cards.indexOf(entry);
    if (i >= 0) this.cards.splice(i, 1);
  }

  clear() { for (const c of [...this.cards]) this._drop(c); }
}
