// 振動（スマホの手ごたえ）。駒を置く・技が決まる・「？」が出る・クリアするとき、短く震える。
//   （2026-12-01 夜。ゼミの指摘①「コマを動かすとスマホが振動」。docs/roadmap.md の 6）
//   ・使える仕組みは `navigator.vibrate`（Android の Chrome など）だけ。iPhone（Safari）には、この仕組みがない。そのときは、何も起きず、設定の行も出さない
//   ・iPhone の実験（非公式）: URL に ?haptics=ios を付けたときだけ、<input type="checkbox" switch> を切りかえて、触覚を出す方法をためす（makeIosTicker）。本物の iPhone では、まだ、確かめていない
//   ・画面を1回も押していないと、ブラウザ（Chrome）が震えを止める。そのときも、何も起きず、エラーにもならない（vibrate が false を返す）
//   ・震え方は、学ぶ内容を運ぶものだけ（飾りにしない）: 駒を置く = 軽い「コツ」/ 技が決まる = 「着地」（弱 → 強）/ 初めての技 = 着地 + 余韻 / 「？」= にぶい2回 / クリア = 3回
//   ・どの操作で震えるか（プレイヤーが、指で操作したときだけ。プリセット・デモ・実機の盤・ステージの始まりでは、震えない）は、呼ぶ側（app.js）が決める。ここは、震わせる部品だけ
//   ・長さ（ミリ秒）は、仮の値。端末によって、とても短い震え（10ミリ秒より下）は、感じにくい。実機（Android）では、まだ、確かめていない

// iPhone（Safari 17.4 以降）の実験（非公式）。<input type="checkbox" switch> を切りかえると、触覚が出る、という話（規格にない動き。Safari が、あとで変えるかもしれない）。
//   ・2026-12-01 夜: ユーザーの iPhone で、前の版（見えない場所の、スイッチを、いつでも、label.click()）は、震えなかった。調べた（docs/haptics.md）:
//     ① WebKit は、2025-01-03（288403@main）に、「画面を押した操作（user activation）のないときの、スイッチの触覚」を、止めた（バグ 285120）
//     ② ios-haptics・rapidtoolset などの、第三者の記述では、「iOS 17.4〜26.4 で動く。26.5 で、Apple が塞いだ」（Apple の資料では、確認できていない）。「本物のスイッチを、指で、直接さわる」触覚は、まだ動く、とも書いてある
//     → 新しい iOS では、この方法は、効かない見込みが高い。それでも、①には合わせる: 震わせる指示は、ためておいて、次に、指を離した・押した操作（pointerup・touchend・click・keydown）の中で、まとめて出す（「画面を押した操作の中」に、入れる）
//   ・見えない場所に、スイッチを1つ置いて、<label> を押して切りかえる。iPhone は、震える長さを決められない。震え方（震える・休む・震える…）の、「震える」ところの始まりごとに、1回、切りかえる
//   ・本物の iPhone では、確かめられない（震えたら、教えてほしい）。どの方法が効くかを、1分で調べる確認ページ: game/haptics-test.html
//   win: 画面を押した操作を聞く相手（ふつうは window。テストでは、にせものを渡す）。戻り値: 震わせる指示を受けつけたら true。tick.stats() = { pending: ためている数, clicks: 切りかえた回数 }
export function makeIosTicker(doc = document, setTimer = (f, ms) => setTimeout(f, ms), win = typeof window !== 'undefined' ? window : null) {
  const label = doc.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0.01;pointer-events:none;z-index:-1';
  const input = doc.createElement('input');
  input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1;
  label.append(input); doc.body.append(label);
  let inGesture = false, clicks = 0;
  const pending = [];
  const click = () => { clicks++; label.click(); };
  const fire = (pattern) => {                                       // 震える・休む・震える…: 「震える」ところの始まりごとに、1回
    let at = 0;
    pattern.forEach((ms, i) => {
      if (i % 2 === 0) { if (at === 0) click(); else setTimer(click, at); }
      at += ms;
    });
  };
  // 指を離した・押した操作（本物の操作だけ。プログラムが出した、label.click() の click は、数えない）: ためておいた震えを、ここで出す
  const enter = (e) => {
    if (e && e.isTrusted === false) return;
    inGesture = true;
    while (pending.length) fire(pending.shift());
    setTimer(() => { inGesture = false; }, 0);
  };
  if (win && typeof win.addEventListener === 'function') for (const ev of ['pointerup', 'touchend', 'click', 'keydown']) win.addEventListener(ev, enter, { capture: true, passive: true });
  const tick = (pattern) => {
    if (!pattern.some((_, i) => i % 2 === 0)) return false;
    if (inGesture) fire(pattern);
    else { pending.push(pattern); while (pending.length > 4) pending.shift(); }       // 指の操作の外で呼ばれた: 次の操作まで、ためておく（4つまで）
    return true;
  };
  tick.stats = () => ({ pending: pending.length, clicks });
  tick.input = input;
  return tick;
}

// 震え方。[震える, 休む, 震える, …]（ミリ秒）
export const PATTERNS = Object.freeze({
  place: Object.freeze([12]),                              // 駒を置いた
  remove: Object.freeze([10]),                             // 駒をはずした
  warn: Object.freeze([38, 56, 38]),                       // 「？」（小節の頭のドミナント）: にぶい2回
  trick: Object.freeze([12, 36, 34]),                      // 技が決まった: 「コツ」（踏み切り）→「ぐっ」（着地）
  first: Object.freeze([12, 36, 34, 60, 22]),              // 初めて決まった技（図鑑に載る）: 着地のあとに、余韻
  clear: Object.freeze([16, 44, 16, 44, 70]),              // ステージクリア: 3回
  test: Object.freeze([24]),                               // 設定で「振動する」にしたとき、1回、震わせて、確かめる
});

// 強さ（直前の、強い震えを、弱い震えで、上書きしない。たとえば、技が決まった直後の「駒を置いた」の震え）
const RANK = Object.freeze({ place: 1, remove: 1, test: 1, warn: 2, trick: 3, first: 4, clear: 5 });

const total = (p) => p.reduce((s, x) => s + x, 0);

export class Haptics {
  // nav: navigator（テストでは、にせものを渡す）/ touch: 指で遊ぶ端末か（関数）/ enabled: 設定（保存した値）/ now: 時刻（ミリ秒）/ ios: iPhone の実験（makeIosTicker の戻り値。なければ null）
  constructor({ nav = typeof navigator !== 'undefined' ? navigator : null, touch = () => true, enabled = true, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), ios = null } = {}) {
    this.nav = nav; this.touch = touch; this.now = now; this.ios = typeof ios === 'function' ? ios : null;
    this._enabled = enabled !== false;
    this.last = null;                                       // { name, until }: 直前の震え
    this.count = 0;                                         // 震わせた回数（確認用）
  }

  _hasVibrate() { return !!this.nav && typeof this.nav.vibrate === 'function'; }

  // どの仕組みで震わせるか: 'vibrate'（navigator.vibrate）/ 'ios'（iPhone の実験）/ null（使えない）。呼ぶたびに、調べる（あとから、にせものを差しこんでも、効くように）
  get mode() {
    try {
      if (!this.touch()) return null;                          // 指で遊ぶ端末でないとき（パソコン）は、使えない
      if (this._hasVibrate()) return 'vibrate';
      return this.ios ? 'ios' : null;
    } catch (e) { return null; }
  }

  // この端末で、振動が使えるか
  get supported() { return this.mode !== null; }

  get enabled() { return this._enabled; }

  setEnabled(on) {
    this._enabled = !!on;
    if (!this._enabled) this.cancel();
  }

  // 震わせる。戻り値: 震わせる指示を、ブラウザに出して、受けつけられたとき true
  play(name) {
    const p = PATTERNS[name];
    if (!p || !this._enabled || !this.supported) return false;
    const t = this.now();
    if (this.last && t < this.last.until && RANK[name] < RANK[this.last.name]) return false;     // 直前の、強い震えの途中は、弱い震えで、上書きしない
    let ok = false;
    try { ok = this._hasVibrate() ? !!this.nav.vibrate(p) : !!this.ios(p); } catch (e) { ok = false; }       // ブラウザが、止めることもある（画面を押す前など）。エラーにはしない。vibrate がなければ、iPhone の実験
    if (ok) { this.last = { name, until: t + total(p) }; this.count++; }
    return ok;
  }

  // いま震えているのを、止める
  cancel() {
    this.last = null;
    try { if (this._hasVibrate()) this.nav.vibrate(0); } catch (e) { /* 何もしない（iPhone の実験は、止められない） */ }
  }
}
