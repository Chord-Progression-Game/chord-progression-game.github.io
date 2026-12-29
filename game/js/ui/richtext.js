// 文の中の用語を、青い下線のボタン（.gl-term。中身は、押せる文字 = span role=button）にする（2026-12-01 夜のご指定: ニコニコ大百科のように、専門用語は下線つきの青字。タップすると、簡単な説明）。
//   用語の見つけ方・説明の中身は game/glossary.js。タップしたときのポップアップは ui/glossarypop.js
//   seen: すでに青くした用語の id の集合（seenSet() で作る）。同じ画面（1枚のスライド・1枚のカード・1つの窓）の中では、最初の1回だけ青くする
import { h } from './dom.js';
import { splitRich } from '../game/glossary.js';

// 青くする回数。true = 全部の出現 / false = 1つの画面の中で、最初の1回だけ。ここを変えるだけで、全画面に効く
//   2026-12-02 は「全部の出現（この塩梅は、変更になるかもしれない）」→ 2026-12-29 のご指摘（下線の量・目立ちやすさ・情報量）で、最初の1回だけに。
//   （1枚に最大 20か所が青く、同じ「半音」が 1枚に 6回以上、下線つきで出ていた）
export const LINK_ALL = false;
export const seenSet = () => (LINK_ALL ? null : new Set());

// 途中で行が変わると読みまちがえる、短い並び（C＝ド・全・全・半・…・1〜8番）。「C メジャースケール」「半音4つ」（用語の前後）は、下の richNodes の中で、1つにまとめる
//   番号の並び（1・4・5・3・6・7番目・（Ⅱ・Ⅲ・Ⅵ））も、途中で折らない（2026-12-30）
//   とじかっこ・音の名前のすぐ後の「は・が・も・と…」も、前と離さない（「…（A → E）／もルートが」「『音程』／といいます」のように、助詞が行の頭に来ていた。2026-12-28）
const KEEP = /([0-9](?:・[0-9]){1,6}(?:番目|度)?(?: ?[はがをにでとのも](?![ぁ-ん]))?|（[Ⅰ-Ⅶ]m?(?:・[Ⅰ-Ⅶ]m?){1,6}）[はがをにでとのも]?|[A-G]＝[ァ-ヶー]+|(?:[Ⅰ-Ⅶ]|[A-G][♯♭]?)m7?-5|[♭♯]?[Ⅰ-Ⅶ] = [A-G][♭♯]?|[A-G][♯♭]?(?: → [A-G][♯♭]?){1,3}(?![A-Za-z0-9♯♭])|「?[全半](?:・?[全半]){3,}(?:」(?:(?!のような)[ぁ-ん]{1,5})?)?|[0-9]+[〜～][0-9]+[番度つ枚]?|(?:[A-G] ){2,7}[A-G](?![A-Za-z0-9♯♭])|（[^（）]{1,10}など）[ぁ-ん]{0,2}|（(?:[A-G][♯♭]?・){2,7}[A-G][♯♭]?）[ぁ-ん]{0,3}|となりどうし|ひとまとまり|前のめり|Mキー|丸の内サディスティック|「はぐらかし」|[）」』][ぁ-ん]{1,5}|(?:(?:[♭♯]?[Ⅰ-Ⅶ]|[A-G])[♭♯]?(?:sus47?|dim7?|M7|m7|m|7)?|CDE|ハニホ) (?:とも|から|まで|など|は|が|を|に|で|と|の|も|へ)|という|はさむ|イチ・ロク・ニー・ゴー|(?:半音|全音|[1-9]つ)ずつ|サブドミナントマイナー|[1-8]番か[1-8]番|チャーリー・パーカー|[A-G][♯♭]?(?:mM7|M7|m7|m|7)(?:・[A-G][♯♭]?(?:mM7|M7|m7|m|7)){1,3}(?![A-Za-z0-9♯♭]))/;
export const plainNodes = (s) => s.split(KEEP).map((x, i) => (!x ? null : i % 2 ? h('span', { class: 'nb' }, x) : document.createTextNode(x))).filter(Boolean);

// 文 → DOM の部品の並び。『…』の中の用語は、『』も、うすい字で、そのまま出す。seen: 渡すと、その集合に入っている用語は、青くしない（最初の1回だけにするとき）。渡さなければ、LINK_ALL に従う
export function richNodes(text, seen = seenSet()) {
  const nodes = [], tks = splitRich(text, seen).map((t) => ({ ...t }));
  for (let i = 0; i < tks.length; i++) {
    const tk = tks[i], nx = tks[i + 1];
    if (tk.type === 'text') {
      const m = nx && nx.type !== 'text' && !nx.bracket ? /(?:^|[^A-Za-z♯♭])([A-G][♯♭]? )$/.exec(tk.text) : null;          // 「C メジャースケール」の「C 」は、後ろの用語といっしょに
      if (m) nx.head = m[1];
      nodes.push(...plainNodes(m ? tk.text.slice(0, -m[1].length) : tk.text));
      continue;
    }
    // <button> ではなく、ふつうの文字（<span role="button">）にする: <button> は、まわりの文字とは別の「かたまり」になり、行の終わりで「（ループ」「）。」のように、かっこ・句点だけが次の行へ離れた（禁則が働かない）
    const btn = h('span', { role: 'button', tabindex: '0', class: tk.text.length > 14 ? 'gl-term long' : 'gl-term', 'data-gl': tk.id, 'aria-haspopup': 'dialog', title: 'タップで用語の説明' }, tk.text);
    if (tk.bracket) {
      const p = nx && nx.type === 'text' ? /^[ぁ-ん]{1,5}/.exec(nx.text) : null, close = h('span', { class: 'gl-br' }, '』');          // 「『音程』と」の「と」は、とじかっこといっしょに
      if (p) nx.text = nx.text.slice(p[0].length);
      nodes.push(h('span', { class: 'gl-br' }, '『'), btn, p ? h('span', { class: 'nb' }, close, p[0]) : close); continue;
    }
    const n = nx && nx.type === 'text' ? /^[0-9]+つ/.exec(nx.text) || (/[）」]$/.test(tk.text) && tk.text.length <= 14 ? /^[ぁ-ん]{1,5}/.exec(nx.text) : null) : null;          // 「半音4つ」の「4つ」・「構成音（コードトーン）に」の「に」は、前の用語といっしょに
    if (n) nx.text = nx.text.slice(n[0].length);
    nodes.push(tk.head || n ? h('span', { class: 'nb' }, tk.head || null, btn, n ? n[0] : null) : btn);
  }
  return nodes;
}

// 要素に、用語つきの文を入れる（もとの中身は、消す）。戻り値: その要素
export function richInto(el, text, seen = seenSet()) {
  while (el.firstChild) el.removeChild(el.firstChild);
  el.append(...richNodes(text, seen));
  return el;
}

// <p> など、用語つきの文の要素を作る
// 「ドミナントモーション（ツーファイブワン）」のような長い名前: 折り返すとき、最後の「（…）」をひとかたまりで次の行へ送る（文字は、そのまま。点の理由の札・技の一覧）
export const nameParts = (label) => { const m = /^(.*?)(（[^（）]+）)$/.exec(label || ''); return m && m[1] ? [m[1], h('span', { class: 'nm-var' }, m[2])] : [label || '']; };

export function richEl(tag, attrs, text, seen = seenSet()) { return h(tag, attrs, ...richNodes(text, seen)); }
