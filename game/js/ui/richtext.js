// 文の中の用語を、青い下線のボタン（.gl-term。中身は、押せる文字 = span role=button）にする（2026-12-01 夜のご指定: ニコニコ大百科のように、専門用語は下線つきの青字。タップすると、簡単な説明）。
//   用語の見つけ方・説明の中身は game/glossary.js。タップしたときのポップアップは ui/glossarypop.js
//   seen: すでに青くした用語の id の集合。同じ文・同じスライドの中では、最初の1回だけ青くする（呼ぶ側が、スライドごとに new Set() を作る）
import { h } from './dom.js';
import { splitRich } from '../game/glossary.js';

// 青くする回数（2026-12-02 のご回答: 最初の1回だけでなく、全部の出現を青く。「この塩梅は、変更になるかもしれない」）。
//   true = 全部の出現 / false = 1つの文（1枚のスライドなど）の中で、最初の1回だけ。ここを変えるだけで、全画面に効く
export const LINK_ALL = true;

// 文 → DOM の部品の並び。『…』の中の用語は、『』も、うすい字で、そのまま出す。seen: 渡すと、その集合に入っている用語は、青くしない（最初の1回だけにするとき）。渡さなければ、LINK_ALL に従う
export function richNodes(text, seen = LINK_ALL ? null : new Set()) {
  const nodes = [];
  for (const tk of splitRich(text, seen)) {
    if (tk.type === 'text') { nodes.push(document.createTextNode(tk.text)); continue; }
    // <button> ではなく、ふつうの文字（<span role="button">）にする: <button> は、まわりの文字とは別の「かたまり」になり、行の終わりで「（ループ」「）。」のように、かっこ・句点だけが次の行へ離れた（禁則が働かない）
    const btn = h('span', { role: 'button', tabindex: '0', class: 'gl-term', 'data-gl': tk.id, 'aria-haspopup': 'dialog', title: 'タップで、用語の説明' }, tk.text);
    if (tk.bracket) nodes.push(h('span', { class: 'gl-br' }, '『'), btn, h('span', { class: 'gl-br' }, '』'));
    else nodes.push(btn);
  }
  return nodes;
}

// 要素に、用語つきの文を入れる（もとの中身は、消す）。戻り値: その要素
export function richInto(el, text, seen = LINK_ALL ? null : new Set()) {
  while (el.firstChild) el.removeChild(el.firstChild);
  el.append(...richNodes(text, seen));
  return el;
}

// <p> など、用語つきの文の要素を作る
export function richEl(tag, attrs, text, seen = LINK_ALL ? null : new Set()) { return h(tag, attrs, ...richNodes(text, seen)); }
