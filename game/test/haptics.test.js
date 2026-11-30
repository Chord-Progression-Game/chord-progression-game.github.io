// 振動（ui/haptics.js）のテスト。2026-12-01 夜。にせの navigator.vibrate で、呼び出しの中身を確かめる（実機の Android では、まだ、確かめていない）。
//   ・使えない端末（iPhone = vibrate がない・パソコン = 指で遊ぶ端末ではない）では、何も起きず、エラーにもならない
//   ・設定を OFF にすると、震えない（いま震えているのも止める）
//   ・ブラウザが止めた（vibrate が false）・例外を出したときも、エラーにしない
//   ・強い震えの途中に、弱い震えで、上書きしない
//   ・震え方の表は、ブラウザの決まり（長さ・回数）の中におさまっている
import { Haptics, PATTERNS, makeIosTicker } from '../js/ui/haptics.js';

export async function run(t) {
  // にせの navigator: vibrate の引数を記録する。ret = 戻り値（false = ブラウザが止めた）
  const fake = (ret = true) => { const calls = []; return { calls, vibrate(p) { calls.push(Array.isArray(p) ? [...p] : p); return ret; } }; };
  let clock = 1000;
  const mk = (nav, extra = {}) => new Haptics({ nav, touch: () => true, now: () => clock, ...extra });

  // ============ 震え方の表 ============
  const names = Object.keys(PATTERNS);
  t.eq('震え方は 7つ（駒を置く・はずす・「？」・技・初めての技・クリア・確かめ）', names.sort(), ['clear', 'first', 'place', 'remove', 'test', 'trick', 'warn']);
  for (const n of names) {
    const p = PATTERNS[n];
    t.ok(`${n}: 正の整数の列（ミリ秒）`, Array.isArray(p) && p.length >= 1 && p.every((x) => Number.isInteger(x) && x > 0));
    t.ok(`${n}: 1つが 120ミリ秒以内・全体が 300ミリ秒以内・長さ 10 以内（ブラウザの決まりより、ずっと短い。手ごたえは、短く）`, p.every((x) => x <= 120) && p.reduce((s, x) => s + x, 0) <= 300 && p.length <= 10);
    t.ok(`${n}: 表は、書きかえられない（凍結）`, Object.isFrozen(p));
  }
  t.ok('表そのものも、書きかえられない', Object.isFrozen(PATTERNS));
  t.ok('震える長さは、「コツ」より「着地」のほうが強い（技の2つ目の震え > 駒を置く）', PATTERNS.trick[2] > PATTERNS.place[0]);
  t.ok('初めての技は、技より長い（余韻がある）', PATTERNS.first.reduce((s, x) => s + x, 0) > PATTERNS.trick.reduce((s, x) => s + x, 0));
  t.ok('「？」は、技とちがう形（にぶく、2回）', PATTERNS.warn.length === 3 && PATTERNS.warn[0] === PATTERNS.warn[2] && PATTERNS.warn[0] > PATTERNS.trick[0]);

  // ============ 使えるか ============
  {
    const a = mk(fake());
    t.ok('vibrate があり、指で遊ぶ端末なら、使える', a.supported === true);
    t.eq('駒を置く: vibrate([12]) が呼ばれる・true', [a.play('place'), a.nav.calls], [true, [[12]]]);
    t.eq('数えている: 1回', a.count, 1);
  }
  {
    const iphone = mk({});                                                        // iPhone（Safari）: navigator.vibrate がない
    t.eq('iPhone（vibrate なし）: 使えない・震えない・エラーにもならない', [iphone.supported, iphone.play('trick'), iphone.count], [false, false, 0]);
    const pc = mk(fake(), { touch: () => false });                                // パソコンの Chrome: vibrate はあるが、指で遊ぶ端末ではない（ふるえる装置がない）
    t.eq('パソコン（指で遊ぶ端末でない）: 使えない・vibrate は呼ばれない', [pc.supported, pc.play('trick'), pc.nav.calls], [false, false, []]);
    const nul = new Haptics({ nav: null, touch: () => true });
    t.eq('navigator がない（古い環境）: 使えない・エラーにならない', [nul.supported, nul.play('place'), nul.cancel()], [false, false, undefined]);
    const boom = mk(fake(), { touch: () => { throw new Error('x'); } });
    t.eq('端末の判定が例外を出しても、使えない扱い', [boom.supported, boom.play('place')], [false, false]);
  }
  {
    const lazy = {};                                                              // あとから vibrate が差しこまれても、効く（呼ぶたびに調べる）
    const h = mk(lazy);
    t.ok('はじめは、使えない', h.supported === false);
    lazy.vibrate = fake().vibrate;
    t.ok('vibrate が足されたら、使える', h.supported === true);
  }

  // ============ 設定（ON / OFF） ============
  {
    const h = mk(fake());
    h.setEnabled(false);
    t.eq('OFF: 震えない', [h.enabled, h.play('trick')], [false, false]);
    t.eq('OFF にしたとき、いま震えているのを、止める（vibrate(0)）', h.nav.calls, [0]);
    h.setEnabled(true);
    t.eq('ON にもどす: 震える', [h.enabled, h.play('place')], [true, true]);
    const off = mk(fake(), { enabled: false });
    t.eq('はじめから OFF（保存した設定）: 震えない', [off.enabled, off.play('place'), off.nav.calls], [false, false, []]);
    t.ok('enabled を渡さなければ、ON', mk(fake(), { enabled: undefined }).enabled === true);
  }

  // ============ ブラウザが止めた・例外 ============
  {
    const blocked = mk(fake(false));                                              // 画面をまだ押していない: Chrome は、false を返して、震えない
    t.eq('ブラウザが止めた（false）: 震えていない扱い・数えない・次の震えの邪魔をしない', [blocked.play('trick'), blocked.count, blocked.last], [false, 0, null]);
    const thrower = mk({ vibrate() { throw new Error('NotAllowed'); } });
    t.eq('vibrate が例外: エラーにしない', [thrower.play('place'), thrower.count], [false, 0]);
    const noisy = mk({ vibrate() { throw new Error('NotAllowed'); } });
    noisy.cancel();
    t.ok('cancel も、例外をにがす', true);
  }

  // ============ 強い震えの途中は、弱い震えで上書きしない ============
  {
    clock = 5000;
    const h = mk(fake());
    t.eq('技が決まった: 震える', h.play('trick'), true);
    clock += 30;                                                                  // 技の震え（82ミリ秒）の途中
    t.eq('その途中の「駒を置いた」（弱い）は、上書きしない', [h.play('place'), h.nav.calls.length], [false, 1]);
    t.eq('その途中の「初めての技」（強い）は、上書きする', [h.play('first'), h.nav.calls.length], [true, 2]);
    clock += 40;
    t.eq('強い震えの途中の「技」（弱い）は、上書きしない', [h.play('trick'), h.nav.calls.length], [false, 2]);
    clock += 400;                                                                 // 全部終わったあと
    t.eq('終わったあとなら、弱い震えも、出る', [h.play('place'), h.nav.calls.length], [true, 3]);
    t.eq('同じ強さなら、置きかわる', [h.play('remove'), h.nav.calls.length], [true, 4]);
    t.eq('「？」（2）は、駒を置いた（1）より強い', [h.play('warn'), h.play('place')], [true, false]);
    clock += 400;
    t.eq('クリアは、いちばん強い', [h.play('trick'), h.play('clear'), h.play('first')], [true, true, false]);
  }

  // ============ iPhone の実験（?haptics=ios。非公式。本物の iPhone では、まだ、確かめていない） ============
  {
    const calls = [];
    const ios = (p) => { calls.push(p); return true; };
    const h = new Haptics({ nav: {}, touch: () => true, ios, now: () => clock });
    t.eq('iPhone の実験: vibrate がなくても、ios があれば、使える（mode = ios）', [h.supported, h.mode], [true, 'ios']);
    t.eq('iPhone の実験: 技の震え方が、ios に渡る', [h.play('trick'), calls], [true, [[12, 36, 34]]]);
    const both = new Haptics({ nav: fake(), touch: () => true, ios });
    t.eq('vibrate があれば、そちらを使う（ios は、使わない）', [both.mode, both.play('place'), calls.length], ['vibrate', true, 1]);
    const pc = new Haptics({ nav: {}, touch: () => false, ios });
    t.eq('パソコン（指で遊ぶ端末でない）は、ios があっても、使えない', [pc.supported, pc.mode, pc.play('place')], [false, null, false]);
    const none = new Haptics({ nav: {}, touch: () => true });
    t.eq('ios を渡さなければ、iPhone は、使えない（これまでどおり）', [none.supported, none.mode], [false, null]);
    const bad = new Haptics({ nav: {}, touch: () => true, ios: 'not a function' });
    t.eq('ios が関数でなければ、無視する', [bad.supported], [false]);
    const thrower = new Haptics({ nav: {}, touch: () => true, ios: () => { throw new Error('x'); } });
    t.eq('ios が例外を出しても、エラーにしない', [thrower.play('place'), thrower.count], [false, 0]);
    h.cancel();
    t.ok('iPhone の実験の cancel: 何も起こさず、エラーにもならない', true);
    t.eq('vibrate の mode は、vibrate', [mk(fake()).mode, mk({}).mode], ['vibrate', null]);
  }
  // ============ makeIosTicker（見えないスイッチ） ============
  {
    const sel = 'label[aria-hidden="true"] input[switch]';
    const before = document.querySelectorAll(sel).length;
    const timers = [];
    const tick = makeIosTicker(document, (f, ms) => timers.push([f, ms]));
    const inputs = [...document.querySelectorAll(sel)];
    t.eq('見えないスイッチ（<input type=checkbox switch>）が、1つ足される', inputs.length - before, 1);
    const input = inputs[inputs.length - 1];
    let n = 0;
    input.addEventListener('change', () => n++);
    t.ok('スイッチは、画面の外・小さく・見えない・押せない・フォーカスされない', (() => { const l = input.parentElement, st = l.style; return st.position === 'fixed' && st.opacity === '0' && st.pointerEvents === 'none' && input.tabIndex === -1 && l.getAttribute('aria-hidden') === 'true'; })());
    t.eq('置いた（12）: すぐ1回、切りかわる・あとの予約はない', [tick(PATTERNS.place), n, timers.length], [true, 1, 0]);
    t.ok('切りかわるたびに、チェックが、入れかわる', input.checked === true);
    n = 0; timers.length = 0;
    t.eq('技（12・休み36・34）: すぐ1回 + 48ミリ秒後に1回（予約）', [tick(PATTERNS.trick), n, timers.map((x) => x[1])], [true, 1, [48]]);
    timers.forEach(([f]) => f());
    t.eq('予約を実行すると、もう1回、切りかわる（合計2回）', n, 2);
    n = 0; timers.length = 0;
    t.eq('初めての技（3回の震え）: すぐ1回 + 48・142ミリ秒後に予約', [tick(PATTERNS.first), n, timers.map((x) => x[1])], [true, 1, [48, 142]]);
    t.eq('空の震え方: false', tick([]), false);
  }

  // ============ 知らない名前・止める ============
  {
    const h = mk(fake());
    t.eq('知らない名前: 震えない', [h.play('nothing'), h.play(undefined), h.nav.calls.length], [false, false, 0]);
    h.play('trick');
    h.cancel();
    t.eq('cancel: vibrate(0)・直前の震えを忘れる（そのあとの弱い震えは出る）', [h.nav.calls[1], h.last, h.play('place')], [0, null, true]);
  }
}
