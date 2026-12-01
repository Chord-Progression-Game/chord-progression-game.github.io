// 文の中の用語を、青い下線のボタン（.gl-term）にする（2026-12-01 夜のご指定: ニコニコ大百科のように、専門用語は下線つきの青字。タップすると、簡単な説明）。
//   用語の見つけ方・説明の中身は game/glossary.js。タップしたときのポップアップは ui/glossarypop.js
//   seen: すでに青くした用語の id の集合。同じ文・同じスライドの中では、最初の1回だけ青くする（呼ぶ側が、スライドごとに new Set() を作る）
import { h } from './dom.js';
import { splitRich } from '../game/glossary.js';

// 文 → DOM の部品の並び。『…』の中の用語は、『』も、うすい字で、そのまま出す
export function richNodes(text, seen = new Set()) {
  const nodes = [];
  for (const tk of splitRich(text, seen)) {
    if (tk.type === 'text') { nodes.push(document.createTextNode(tk.text)); continue; }
    const btn = h('button', { type: 'button', class: 'gl-term', 'data-gl': tk.id, 'aria-haspopup': 'dialog', title: 'タップで、用語の説明' }, tk.text);
    if (tk.bracket) nodes.push(h('span', { class: 'gl-br' }, '『'), btn, h('span', { class: 'gl-br' }, '』'));
    else nodes.push(btn);
  }
  return nodes;
}

// 要素に、用語つきの文を入れる（もとの中身は、消す）。戻り値: その要素
export function richInto(el, text, seen = new Set()) {
  while (el.firstChild) el.removeChild(el.firstChild);
  el.append(...richNodes(text, seen));
  return el;
}

// <p> など、用語つきの文の要素を作る
export function richEl(tag, attrs, text, seen = new Set()) { return h(tag, attrs, ...richNodes(text, seen)); }
