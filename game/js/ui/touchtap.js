// 指ごとの「押した」を、click に直す（2026-12-23 のご指摘: 音楽理論の基礎で、鍵盤を順にはやく押すと、「前と同じ鍵盤」と数えられた。「3番目（E♭）を もとにもどす」などのボタンでも）。
//   原因: ブラウザの click は、「1本の指だけの、タップ」にだけ出る。前の指がまだ触れているうちに、次の指でさわると、
//         次の押しの click が出ない（Chrome）・前の押しの click だけが出る（疑い。iPhone）。ピアノのように、指を重ねて押す使いかたで起きる。
//   直し: touch / pen の押しは、指ごとに（pointerId）、押した場所とはなした場所を見て、ほとんど動いていなければ、その場で click を出す。
//         そのあとに本物の click が来たら、同じボタンのぶんは、無視する（二重にしない）。マウスは、これまでどおり（click のまま）。
//   スクロールを始めた・大きく動かした指は、押しにしない（pointercancel・移動 10px 超）。
const MOVE_LIMIT = 10;                       // これより動いた指は、押しではない（px）
const SUPPRESS_MS = 700;                     // 自分で click を出したあと、同じボタンの本物の click を、無視する時間

export function installTouchTaps(root, { skip = null } = {}) {
  const downs = new Map();                   // pointerId → { el, x, y }
  const recent = new Map();                  // 自分で click を出したボタン → その時刻（本物の click が、前に押したボタンへ、あとから届いても、二重にしない）
  let lastAt = 0, lastX = -999, lastY = -999;
  const buttonOf = (e) => {
    const t = e.target && e.target.closest ? e.target.closest('button, [role="button"]') : null;
    if (!t || !root.contains(t) || t.disabled || t.getAttribute('aria-disabled') === 'true') return null;
    if (skip && t.closest(skip)) return null;
    return t;
  };
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const t = buttonOf(e);
    if (t) downs.set(e.pointerId, { el: t, x: e.clientX, y: e.clientY }); else downs.delete(e.pointerId);
  }, true);
  root.addEventListener('pointerup', (e) => {
    const d = downs.get(e.pointerId); downs.delete(e.pointerId);
    if (!d || e.pointerType === 'mouse') return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVE_LIMIT) return;
    if (d.el.disabled) return;
    lastAt = performance.now(); lastX = e.clientX; lastY = e.clientY;
    recent.set(d.el, lastAt);
    d.el.click();
  }, true);
  root.addEventListener('pointercancel', (e) => { downs.delete(e.pointerId); }, true);
  root.addEventListener('click', (e) => {                              // 本物の click: 指の押しは、もう click にしてある
    if (!e.isTrusted || !recent.size) return;
    const now = performance.now();
    for (const [el, at] of recent) if (now - at > SUPPRESS_MS) recent.delete(el);
    if (!recent.size) return;
    const t = e.target && e.target.closest ? e.target.closest('button, [role="button"]') : null;
    const near = Math.hypot(e.clientX - lastX, e.clientY - lastY) < 24;          // 押した場所のすぐ近く（押したボタンが、描きなおされて、別のボタンに入れかわっていても、二重にしない）
    if ((t && recent.has(t)) || near) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
}
