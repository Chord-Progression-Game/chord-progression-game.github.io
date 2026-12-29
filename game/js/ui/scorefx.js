// 点が動いた理由を、動かした駒の位置に、出す（2026-12-01 夜。ご指摘:「点数に納得感が欲しい」。
//   知らない間にゲームが進んでいる・何で点が取れたのか、そして下がったのかが、体験の中で分からない、への答えの1つ）。
//   ・駒を置く・外す・置きかえる・動かすと、その駒の頭の上に、「+点数 理由」の札が出る（差の大きい順に、3行まで。残りは「ほか N 件」）。技が決まったとき・なくなったとき・コンボ・種類ボーナス・ジャッジ・「？」の減点が、同じ形で出る
//   ・出し方（差の計算）は core/scorediff.js。ここは、画面に重ねるだけ。点そのものは、変えない
//   ・札は、3.8秒で、ゆっくり消える。新しい札が出たら、前の札は消える（2026-12-28 から、いつも1枚。前の札は「いまの盤」の点ではなくなっていて、2枚あると、どちらが本当か分からない）
//   ・札を、クリック・タップすると、すぐに消える（2026-12-01 夜のご指摘）。札の下の盤には、さわらない（さわったのは、札だけ）。札のないところは、これまでどおり、盤をさわれる（#score-fx の層は、pointer-events: none。札だけが auto）
//   ・スマホ（compact）: 札は、小さく（css）・2行まで・盤の絵にかけない場所（盤の上・下・横の、あいている所）を、さがして出す。盤の絵と重なったら、そのぶん、選ばれにくい（2026-12-01 夜のご指摘: 盤が見えない・操作しづらい）
//   ・パソコン（2026-12-28）: 駒・ヒントの札・技の札・左右の欄に、できるだけかけない場所を、駒の近くから探す（_placeWide）。以前は、駒の上か下の2か所だけだったので、となりの駒やヒントの札に重なっていた。盤がいっぱいで、あいている所がないときは、札のほうを小さくする（短い名前・行を減らす。_fitWide）
//   ・クリックして理由を読むのは、右の「技」の欄の行（これまでどおり）。ここは、「いま、何で動いたか」を、その場で見せる
import { h } from './dom.js';
import { pickLines, changeText, shortTitle } from '../core/scorediff.js';
import { settleText } from './phrases.js';
import { nameParts } from './richtext.js';

const signed = (n) => (n < 0 ? `−${-n}` : n > 0 ? `+${n}` : '±0');
const ANCHOR_Y = 1.85;        // 札を置く高さ（駒の板からの高さ。人型の頭より上）
const HEAD_Y = 1.55;          // 盤の絵の、いちばん上（人型の頭）の高さ
const TOUCH = 2;               // 札どうしが、この px より近いとき（重なっている・ふれそう）は、重なっているとみなす（offsetWidth の丸めと、ふちの線のぶん）
const GAP = 6;                 // 盤の絵と、札の間のすきま（px）
const HALF = 0.67;             // 駒の板の、半分の大きさ（盤の単位）
const FAR = 46;                // 札が、駒から、この px より離れたら、「N番」を付ける（パソコン）
const W_AVOID = 4, W_OWN = 4, W_PIECE = 3, W_GHOST = 1, W_EMPTY = 0.08;       // かくすものの重さ（パソコン）。空いているマスには、かぶせてもよいが、ほかに所があれば、よける（次の駒を選んだら、盤にかかっている札は引っこむ: makeWay）
const SMALL = [[2, 2000], [1, 4500]];       // 小さい札: [行の数, 小さくするぶんの不利]。ふつうの札より、これだけよくなるときだけ、小さくする

export class ScoreFx {
  // layer: 札を入れる DOM / scene: 3D の画面（slotToScreen で、駒の画面の位置を知る）/ minTop: 札を置いてよい、いちばん上（画面の上の部品の下）を返す関数
  // avoid: 札を、かぶせたくない場所（技のスタンプ・3D の技の名前の枠など）の四角 [左, 上, 右, 下] の一覧を返す関数
  // maxBottom: 札を置いてよい、いちばん下（下の駒のトレイの上）を返す関数
  // dropOverlapped: 新しい札と重なる、前の札は、消す（つづけて置いたとき、となりの駒の札どうしが、重なって読めなくならないように。最新の操作の理由を、優先する）
  // occupied: 駒が置いてあるマスの番号の一覧を返す関数（パソコンの、置き場所を決めるときに使う）
  // maxLines: 札に出す行数（数、または、そのつど数を返す関数。スマホは、画面の向きで変わる）/ compact: スマホの小さい札のとき true を返す関数（盤の絵にかけない場所を探す）
  constructor({ layer, scene, ms = 3800, maxCards = 3, maxLines = 3, minTop = () => 0, maxBottom = () => window.innerHeight, avoid = () => [], dropOverlapped = true, compact = () => false, occupied = () => [] } = {}) {
    this.layer = layer; this.scene = scene; this.ms = ms; this.maxCards = maxCards; this.maxLines = maxLines; this.minTop = minTop; this.maxBottom = maxBottom; this.avoid = avoid; this.dropOverlapped = dropOverlapped; this.compact = compact; this.occupied = occupied;
    this.cards = [];
  }

  _line(it, short) {
    const note = changeText(it);
    return h('div', { class: `fx-line ${it.points < 0 ? 'neg' : 'pos'}${it.kind === 'trick' || it.kind === 'odd' ? ' main' : ''}`, style: it.color ? { '--c': it.color } : null },
      h('span', { class: 'pt' }, signed(it.points)),
      h('span', { class: 'nm' }, ...nameParts(it.kind === 'trick' && it.source && short ? shortTitle(it.source) : it.label)),          // 小さい札（スマホ・盤がいっぱいのとき）は、短い名前で（「ツーファイブワン」）
      note ? h('small', { class: 'nt' }, note) : null);
  }

  // 札を作る（画面には、まだ入れない）。short: 短い名前で
  _build(delta, slot, maxLines, short) {
    const { lines, rest } = pickLines(delta, maxLines);
    const card = h('div', { class: `fx-card ${delta.total < 0 ? 'neg' : delta.total > 0 ? 'pos' : 'zero'}`, dataset: { slot: String(slot) }, title: 'クリック・タップで消す' });
    for (const it of lines) card.append(this._line(it, short));
    if (rest) card.append(h('div', { class: `fx-line rest ${rest.points < 0 ? 'neg' : 'pos'}` }, h('span', { class: 'pt' }, signed(rest.points)), h('span', { class: 'nm' }, `ほか ${rest.count} 件`)));
    const count = lines.length + (rest ? 1 : 0), floor = delta.items.find((x) => x.floor);          // floor: いま0点で止まっている（減点のほうが大きい）
    if (count >= 2 || floor) card.append(h('div', { class: 'fx-total' }, floor ? h('small', {}, floor.label) : null, h('span', {}, '合計'), h('b', {}, signed(delta.total))));
    return card;
  }

  // delta: scoreDelta の結果 / slot: 動かした駒の位置（0〜7）。札を出したら、その DOM を返す（出さないときは null）
  show(delta, slot) {
    if (!this.layer || !delta || !delta.items || !delta.items.length || slot === null || slot === undefined || slot < 0) return null;
    const maxLines = typeof this.maxLines === 'function' ? this.maxLines() : this.maxLines;
    // 同じ駒の、前の札は、置きかえる。多すぎるときは、古いものから消す
    for (const c of [...this.cards]) if (c.el.dataset.slot === String(slot)) this._drop(c);
    while (this.cards.length >= this.maxCards) this._drop(this.cards[0]);
    let card, box;                                                              // box: 置いた場所の四角 { l, t, r, b }（アニメーションで動く見た目ではなく、レイアウトの四角で、重なりを決める）
    if (this.compact()) { card = this._build(delta, slot, maxLines, true); this.layer.append(card); box = this._place(card, slot); }
    else ({ card, box } = this._fitWide(delta, slot, maxLines));
    if (this.dropOverlapped) {
      for (const c of [...this.cards]) {
        const b = c.box;
        if (Math.min(box.r, b.r) - Math.max(box.l, b.l) > -TOUCH && Math.min(box.b, b.b) - Math.max(box.t, b.t) > -TOUCH) this._drop(c);
      }
    }
    const entry = { el: card, box, t1: setTimeout(() => card.classList.add('out'), this.ms), t2: setTimeout(() => this._drop(entry), this.ms + 600) };
    this.cards.push(entry);
    this._bindDismiss(card, entry);
    return card;
  }

  // クリック・タップで、すぐに消す。押した瞬間に、見えなくする（'gone'）。そのあとの、ボタンを離す・click は、札が受ける（下の盤に、とどかない）。
  //   札を、押した瞬間に DOM から外すと、離した指の先が盤になり、盤をさわったことになりかねない。そこで、見えなくするだけにして、指を離したあと（click・pointerup・pointercancel）に、外す。
  //   マウスは、見えなくなった札には、離したときの知らせが届かないので、押してから 0.15秒で、外す（短いクリックなら、その前に、離している）
  //   2026-12-03: 出たばかりの札（0.35秒以内）に、札を押していない指の「離す・click」が届いたときは、消さない（盤をタップして置いた指の click が、
  //   そのタップで出た札に当たることがある = ゴーストクリック。技の札〔hud.js の STAMP_CLICK_GUARD_MS〕と同じ問題）
  _bindDismiss(card, entry) {
    const kill = () => this._drop(entry);
    const born = performance.now();
    const fresh = () => !card.classList.contains('gone') && performance.now() - born < 350;
    card.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      card.classList.add('gone');
      clearTimeout(entry.t3); entry.t3 = setTimeout(kill, 150);
    });
    card.addEventListener('pointerup', (e) => { e.stopPropagation(); if (!fresh()) setTimeout(kill, 80); });
    card.addEventListener('pointercancel', () => { if (!fresh()) setTimeout(kill, 80); });
    card.addEventListener('click', (e) => { e.stopPropagation(); if (!fresh()) kill(); });
    card.addEventListener('dblclick', (e) => e.stopPropagation());
    card.addEventListener('contextmenu', (e) => { e.preventDefault(); kill(); });
  }

  // 盤の絵（8つの駒の板と、人型の頭）が、画面で占める四角 { l, t, r, b }。スマホで、札を、これにかけないために使う
  _boardRect() {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const add = (p) => { l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); };
    for (let s = 0; s < 8; s++) {
      for (const dx of [-HALF, HALF]) for (const dz of [-HALF, HALF]) add(this.scene.slotToScreen(s, 0.05, dz, dx));
      add(this.scene.slotToScreen(s, HEAD_Y));
    }
    return { l, t, r, b };
  }

  // 1つのマスの駒（板と人型）が、画面で占める四角 [左, 上, 右, 下]。head = false なら、板だけ
  _slotRect(s, head = true) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    const add = (p) => { l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); };
    for (const dx of [-HALF, HALF]) for (const dz of [-HALF, HALF]) add(this.scene.slotToScreen(s, 0.05, dz, dx));
    if (head) add(this.scene.slotToScreen(s, HEAD_Y));
    return [l, t, r, b];
  }

  // パソコン: 駒の近くから、じゃまにならない場所を探す。画面のあいている所を、こまかく（横 24px・縦 12px きざみ）調べて、「かくすもの」と「駒からの遠さ」の合計が、いちばん小さい所に置く。
  //   かくすものの重さ: 上の W_…（avoid の5つ目に数があれば、それ。技の帯・左右の欄は、重い）。遠さ: すきま 1px = 30・横のずれ 1px = 2
  //   駒から離れて出たときは、どの駒の札か（「3番」）を、つける（class dock）
  //   盤がいっぱいで、どこに置いても、駒や技の帯をかくすときは、小さい札（SMALL）でも調べて、いちばんよいものにする（2026-12-28。以前は、8番に置くと、置いたばかりの8番が、札の下にかくれていた）
  _fitWide(delta, slot, maxLines) {
    let best = null;
    for (const [n, handicap] of [[maxLines, 0], ...SMALL]) {
      if (best && best.c <= handicap) break;                                    // これより小さくしても、よくならない
      const card = this._build(delta, slot, n, handicap > 0);
      if (handicap) card.classList.add('small');
      this.layer.append(card);
      const p = this._placeWide(card, slot), c = p.c + handicap;
      if (best && c >= best.c) { card.remove(); continue; }
      if (best) best.card.remove();
      best = { card, box: p.box, c };
    }
    return best;
  }
  _placeWide(card, slot) {
    const vw = window.innerWidth, vh = window.innerHeight;
    settleText();
    card.dataset.tag = `${slot + 1}番`; card.classList.add('dock');
    const hDock = card.offsetHeight; card.classList.remove('dock');
    const w = card.offsetWidth, h0 = card.offsetHeight;
    const top0 = this.minTop(), bottom0 = Math.min(vh - 8, this.maxBottom() - 6);
    const own = this._slotRect(slot), has = new Set(this.occupied()), busy = [];
    for (const b of this.avoid() || []) busy.push([b[0] - 6, b[1] - 6, b[2] + 6, b[3] + 6, b[4] || W_AVOID]);              // 技の札などから、6px はなす
    for (let s = 0; s < 8; s++) busy.push(has.has(s) || s === slot ? [...this._slotRect(s), s === slot ? W_OWN : W_PIECE] : [...this._slotRect(s, false), W_EMPTY]);
    if (this.scene.ghostRects) for (const g of this.scene.ghostRects()) busy.push([...g, W_GHOST]);
    const cost = (x, y, hgt) => {
      let c = 0;
      for (const b of busy) { const ox = Math.min(x + w, b[2]) - Math.max(x, b[0]), oy = Math.min(y + hgt, b[3]) - Math.max(y, b[1]); if (ox > 0 && oy > 0) c += ox * oy * b[4]; }
      const gx = Math.max(0, own[0] - (x + w), x - own[2]), gy = Math.max(0, own[1] - (y + hgt), y - own[3]);
      return { c: c + Math.hypot(gx, gy) * 30 + Math.abs(x + w / 2 - (own[0] + own[2]) / 2) * 2, gap: Math.hypot(gx, gy) };
    };
    const cx = (own[0] + own[2]) / 2 - w / 2, xMin = 8, xMax = vw - w - 8;
    let best = null;
    const tryAt = (x0, y0) => {
      const x = Math.max(xMin, Math.min(xMax, x0));
      for (const hgt of [h0, hDock]) {
        const y = Math.max(top0, Math.min(bottom0 - hgt, y0)), k = cost(x, y, hgt), far = k.gap > FAR;
        if (far !== (hgt === hDock)) continue;                                  // 離れて出るときは、「N番」の行のぶん、高い札で調べる
        if (!best || k.c < best.c) best = { x, y, c: k.c, far, hgt };
      }
    };
    tryAt(cx, own[1] - h0 - 6); tryAt(cx, own[3] + 6);
    for (let y = top0; y <= bottom0 - h0; y += 12) for (let x = cx - Math.ceil((cx - xMin) / 24) * 24; x <= xMax + 23; x += 24) tryAt(x, y);
    if (!best) best = { x: Math.max(xMin, Math.min(xMax, cx)), y: Math.max(top0, own[3] + 6), c: Infinity, far: false, hgt: h0 };
    if (best.far) card.classList.add('dock');
    const x = Math.round(best.x), y = Math.round(best.y);
    card.style.left = `${x}px`; card.style.top = `${y}px`;
    return { box: { l: x, t: y, r: x + w, b: y + best.hgt }, c: best.c };
  }

  // スマホの、札の置き場所を、候補から選ぶ。
  //   駒の頭の上・駒の手前の2つに、盤の絵の、下・上・左・右の「あいている所」を足す。盤の絵と重なるほど、選ばれにくい（3倍）。重なりがなければ、駒に近いものを選ぶ。
  //     盤から離れた場所に出たときは、札の左上に、どの駒の札か（「3番」）を、つける（class dock）
  _place(card, slot) {
    const vw = window.innerWidth, vh = window.innerHeight;
    settleText();
    card.dataset.tag = `${slot + 1}番`; card.classList.add('dock'); const hDock = card.offsetHeight; card.classList.remove('dock');      // 「N番」の行が付いたときの高さ
    const w = card.offsetWidth, h0 = card.offsetHeight;
    const top0 = this.minTop(), bottom0 = Math.min(vh - 8, this.maxBottom() - 4);
    const up = this.scene.slotToScreen(slot, ANCHOR_Y), down = this.scene.slotToScreen(slot, 0.05, 0.78);       // 手前の候補は、駒の板の、手前の縁（半分の奥行き 0.67）より下。置いたばかりの駒の、コード名にかけない
    const px = (up.x + down.x) / 2, py = (up.y + down.y) / 2;
    const clamp = (x, y, hh) => ({ x: Math.max(8, Math.min(vw - w - 8, x)), y: Math.max(top0, Math.min(bottom0 - hh, y)) });
    // 1つの候補。yOf(hh) = 札の高さが hh のときの、上の端。盤から離れて出るときは、「N番」の行のぶん、高い札で調べる
    const cand = (x, yOf, o) => {
      const c = { ...clamp(x, yOf(h0), h0), ...o, hh: h0, tag: false };
      const far = Math.hypot(c.x + w / 2 - px, c.y + h0 / 2 - py) >= 1.6 * Math.max(w, h0);
      return o.dock && far ? { ...clamp(x, yOf(hDock), hDock), ...o, hh: hDock, tag: true } : c;
    };
    const board = this._boardRect(), bx = up.x - w / 2, side = (hh) => (up.y + down.y) / 2 - hh / 2;
    const cands = [
      cand(bx, (hh) => up.y - hh - 4, { pen: 0, dock: false, below: false }),
      cand(down.x - w / 2, () => down.y + 4, { pen: 30, dock: false, below: true }),
      cand(bx, () => board.b + GAP, { pen: 40, dock: true, below: true }),                       // 盤の下
      cand(bx, (hh) => board.t - hh - GAP, { pen: 40, dock: true, below: false }),               // 盤の上
      cand(board.l - w - GAP, side, { pen: 40, dock: true, below: false }),                      // 盤の左
      cand(board.r + GAP, side, { pen: 40, dock: true, below: false }),                          // 盤の右
    ];
    const area = (c, boxes) => boxes.reduce((s, b) => {
      const ox = Math.min(c.x + w, b[2]) - Math.max(c.x, b[0]), oy = Math.min(c.y + c.hh, b[3]) - Math.max(c.y, b[1]);
      return s + (ox > 0 && oy > 0 ? ox * oy : 0);
    }, 0);
    const boxes = this.avoid() || [];
    const boardBox = [[board.l, board.t, board.r, board.b]], ghosts = this.scene.ghostRects ? this.scene.ghostRects() : [];       // ghosts: ヒントの候補の札。できるだけ、隠さない
    const score = (c) => area(c, boxes) * 3 + c.pen + area(c, boardBox) * 3 + area(c, ghosts) + Math.hypot(c.x + w / 2 - px, c.y + c.hh / 2 - py) * 4;
    let best = cands[0], bestScore = Infinity;
    for (const c of cands) { const sc = score(c); if (sc < bestScore) { best = c; bestScore = sc; } }
    if (best.below) card.classList.add('below');
    if (best.tag) card.classList.add('dock');                                    // 盤から離れて出たとき（盤の絵にかけない、あいている所）は、どの駒の札かを、つける。駒の真上・真下に出たときは、いらない
    const x = Math.round(best.x), y = Math.round(best.y);
    card.style.left = `${x}px`; card.style.top = `${y}px`;
    return { l: x, t: y, r: x + w, b: y + best.hh };
  }

  _drop(entry) {
    if (!entry) return;
    clearTimeout(entry.t1); clearTimeout(entry.t2); clearTimeout(entry.t3);
    entry.el.remove();
    const i = this.cards.indexOf(entry);
    if (i >= 0) this.cards.splice(i, 1);
  }

  // 次の駒を選んだ・持ち上げたとき（ui/input.js の onPlacing）: 盤のマスにかかっている札は、引っこめる（2026-12-28）。
  //   札の上を押しても・札の上で駒を離しても、盤には届かないので、駒が置けない（「押したのに置けない」になる）。盤にかかっていない札は、そのまま残す
  makeWay() {
    if (!this.cards.length) return;
    const plates = [0, 1, 2, 3, 4, 5, 6, 7].map((s) => this._slotRect(s, false));
    for (const c of [...this.cards]) {
      const b = c.box;
      if (!plates.some((q) => Math.min(b.r, q[2]) > Math.max(b.l, q[0]) && Math.min(b.b, q[3]) > Math.max(b.t, q[1]))) continue;
      clearTimeout(c.t1); clearTimeout(c.t2); clearTimeout(c.t3);
      this.cards.splice(this.cards.indexOf(c), 1);
      c.el.style.transitionDuration = '0.15s'; c.el.classList.add('out');          // 'out' は、さわれない（下の盤に、すぐ届く）
      setTimeout(() => c.el.remove(), 170);
    }
  }

  clear() { for (const c of [...this.cards]) this._drop(c); }
}
