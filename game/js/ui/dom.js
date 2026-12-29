// DOM を作る、ごく小さな道具。
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }   // CSS 変数（--c など）も使えるように
    }
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}
export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

// 窓（root = 画面いっぱいの暗い所）の外側を押したら fn を呼ぶ（閉じる）。中で押してから外で離したとき（名前の文字を選ぶ・駒を外へ出す・四角で囲む）は呼ばない。
//   ブラウザは、押した所と離した所が違うと、両方を含む部品（= root）に click を出すので、click の場所だけを見ると、閉じてしまう（2026-12-30）
export function onBackdrop(root, fn) {
  let outside = false;
  root.addEventListener('pointerdown', (e) => { outside = e.target === root; }, true);
  root.addEventListener('click', (e) => { if (e.target === root && (outside || e.detail === 0)) fn(); });          // detail 0 = プログラムからの click
}
