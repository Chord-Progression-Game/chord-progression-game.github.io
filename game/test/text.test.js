// 文の見せ方の決まり（2026-12-29 のご指摘: 不自然な改行・情報量・下線の量）のうち、画面に出さずに確かめられる分。画面での見え方は tools/host_tests/test_round44_ui.py
//   ① 言葉の途中で折らない（ui/phrases.js。Safari には、文節で折る機能がないので、折ってよい場所を自分で計算する）
//   ② 用語の青い下線は、1つの画面で最初の1回だけ（game/glossary.js の splitRich・ui/richtext.js の seenSet）
//   ③ 説明は、要点だけ（ui/sentences.js の gist・withoutPlace・ui/hud.js の whyShort）。長い名前の「（…）」は、ひとかたまり（richtext.js の nameParts）
import { phrasePlan, strip, applyPhrases, MARK } from '../js/ui/phrases.js';
import { Parser, model } from '../vendor/budoux/budoux-ja.js';
import { splitRich, GLOSSARY } from '../js/game/glossary.js';
import { LINK_ALL, seenSet, richNodes, nameParts } from '../js/ui/richtext.js';
import { splitSentences, gist, withoutPlace } from '../js/ui/sentences.js';
import { whyShort } from '../js/ui/hud.js';
import { TRICKS } from '../js/core/tricks.js';
import { CHAPTERS } from '../js/game/theory_course.js';
import { TUTORIAL_SLIDES, SLIDES_LAST_NOTE } from '../js/game/tutorial_slides.js';
import { STAGES } from '../js/game/stages.js';
import { MELODY_STAGES as MELODIES } from '../js/game/melodies.js';
import { TRIAL_STAGES as TRIALS } from '../js/game/trials.js';
import * as STUDY from '../js/game/study/texts.js';

const parser = new Parser(model);
const JA = /[ぁ-んァ-ヶ一-龥]/;
// 文 → 折ってよい所で分けた、まとまりの並び（つなげると、もとの文。空白は、前のまとまりの終わりに付く）
export function piecesOf(text) {
  const { cut, hard } = phrasePlan(text, parser.parseBoundaries(text)), out = []; let a = 0;
  for (let i = 1; i < text.length; i++) if (cut[i] || (text[i - 1] === ' ' && !hard[i - 1])) { out.push(text.slice(a, i)); a = i; }
  out.push(text.slice(a));
  return out;
}
// オブジェクトの中の、日本語の文字列を全部
function strings(x, out = [], seen = new Set()) {
  if (typeof x === 'string') { if (JA.test(x)) out.push(x); return out; }
  if (!x || typeof x !== 'object' || seen.has(x)) return out;
  seen.add(x);
  for (const v of Object.values(x)) strings(v, out, seen);
  return out;
}

export async function run(t) {
  // ============ ① 折ってよい所 ============
  const show = (s) => piecesOf(s).join('｜');
  const EX = [                                                                                     // 「｜」= 折ってよい所。ご指摘の写真の題と、いまの画面の文から
    ['全音と半音', '全音と｜半音'],                                                                       // 「全音／と半音」にならない
    ['ピアノのとなりの鍵盤どうしの距離を『半音』、半音2つ分を『全音』といいます。', 'ピアノのとなりの｜鍵盤どうしの｜距離を｜『半音』、｜半音2つ分を｜『全音』といいます。'],
    ['駒を置いて、聴いてみよう。', '駒を｜置いて、｜聴いてみよう。'],                                                 // 「置い／て」にならない
    ['下のアルファベットが「コードの名前」です。', '下のアルファベットが｜「コードの名前」です。'],                     // 「アル／ファベット」にならない
    ['ルートが完全5度下がる（＝完全4度上がる）動きが『強進行』です。', 'ルートが｜完全5度下がる｜（＝完全4度上がる）｜動きが｜『強進行』です。'],
    ['C メジャースケールの3番目（E）から始めます。', 'C メジャースケールの｜3番目（E）から｜始めます。'],
    ['Ⅴ のコードは、Ⅰ へ進みたがります。', 'Ⅴ の｜コードは、｜Ⅰ へ｜進みたがります。'],                               // 助詞の後ろがカタカナでも、「Ⅴ／のコード」にならない
    ['1〜8番に置いてください。', '1〜8番に｜置いてください。'],
    ['覚えるのは「1・4・5 はメジャー」だけです。', '覚えるのは｜「1・4・5 は｜メジャー」だけです。'],                                                                     // 番号の並び「1・4・／5」にならない（2026-12-30）
    ['2・3・6番目（Ⅱ・Ⅲ・Ⅵ）はマイナーコード。', '2・3・6番目｜（Ⅱ・Ⅲ・Ⅵ）は｜マイナーコード。'],
    ['メジャーを 6番目の音（上の主音から2つ下）から始めると、マイナーになる。', 'メジャーを 6番目の音｜（上の主音から2つ下）から｜始めると、｜マイナーになる。'],   // 1文字の「音」を、かっこのほうに付けない
    ['Ⅰ の代わりに Ⅵm、Ⅳ の代わりに Ⅱm が使えます。', 'Ⅰ の代わりに Ⅵm、｜Ⅳ の代わりに ｜Ⅱm が｜使えます。'],
    ['タイトルの「使い方」か、上のバーの「？」から見られます。', 'タイトルの｜「使い方」か、｜上のバーの｜「？」から｜見られます。'],
    ['8番から1番へのつながり（ループのつなぎ目）も、技になります。', '8番から｜1番への｜つながり｜（ループのつなぎ目）も、｜技になります。'],
    ['参加者番号です。控えておいてください。終わったら「調査を終わる」を押してください。', '参加者番号です。｜控えておいてください。｜終わったら｜「調査を終わる」を｜押してください。'],   // 「控えて／おいて」「調査を／終わる」にならない
    ['点や正解は終わってから出ます。このページは閉じて構いません。', '点や｜正解は｜終わってから出ます。｜このページは｜閉じて構いません。'],                            // 最後の行に「出ます。」だけを残さない
    ['文の中の＿＿に入るものを選ぶ質問もあります。', '文の中の｜＿＿に｜入るものを｜選ぶ｜質問もあります。'],
    ['もう一度押すと、もとにもどります。', 'もう一度｜押すと、｜もとにもどります。'],
    ['事前テスト 2/3 ・ 最大12問 ・ 約3分', '事前テスト ｜2/3 ・ ｜最大12問 ・ ｜約3分'],                                // 「・」は、行の頭に来ない
  ];
  for (const [a, b] of EX) t.eq(`折ってよい所: ${a.slice(0, 18)}`, show(a), b);

  // 参加者・遊ぶ人に見せる文、全部で: 決まりを破る所がない
  const all = [...new Set([...strings(CHAPTERS), ...strings(TUTORIAL_SLIDES), SLIDES_LAST_NOTE, ...strings(STAGES), ...strings(MELODIES), ...strings(TRIALS), ...strings(GLOSSARY), ...strings(STUDY), ...strings(TRICKS)])];
  const bad = { join: [], head: [], tail: [], one: [], word: [], num: [], long: [] };
  const width = (y) => [...y].reduce((q, c) => q + (/[\x20-\x7e]/.test(c) ? 0.55 : 1), 0);
  for (const s of all) {
    const p = piecesOf(s);
    if (p.join('') !== s) bad.join.push(s);
    p.forEach((x, i) => {
      const y = x.trim(); if (!y) return;
      const pair = p.slice(Math.max(0, i - 1), i + 1).join('｜');
      if (i > 0 && /^[、。，．）」』】・：；！？…‥ー〜％ぁぃぅぇぉっゃゅょァィゥェォッャュョ＝→]/.test(y)) bad.head.push(pair);
      if (i < p.length - 1 && /[（「『【#＃]$/.test(y)) bad.tail.push(x);
      if (i > 0 && y.length === 1 && /[ぁ-ん]/.test(y)) bad.one.push(pair);
      if (i > 0) {
        const a = p[i - 1].slice(-1), b = x[0];
        if ((/[ァ-ヶー]/.test(a) && /[ァ-ヶー]/.test(b)) || (/[0-9A-Za-z♯♭]/.test(a) && /[0-9A-Za-z♯♭]/.test(b))) bad.word.push(pair);
        if (/[0-9０-９]/.test(a) && b !== '（') bad.num.push(pair);
      }
      if (width(y) > 18) bad.long.push(y);
    });
  }
  t.ok(`見せる文の数（点検した数）: ${all.length}`, all.length > 900);
  t.log(`点検した文: ${all.length}`);
  const none = (k, what) => t.eq(`${what}（${all.length}個の文で）`, [...new Set(bad[k])].slice(0, 6), []);
  none('join', '目印を入れても、文字は変わらない');
  none('head', '行の頭に来ない記号（、。）」・→ など）の前で、折らない');
  none('tail', '始めかっこの後ろで、折らない');
  none('one', 'ひらがな1文字（は・が・の…）だけが、行の頭に来ない');
  none('word', 'カタカナの言葉・英数字の途中で、折らない');
  none('num', '数字と、その後ろの単位（5度・3つ・25分）は、離さない');
  none('long', '折れないまとまりは、18字まで（狭い欄でも、文字の途中で切れない）');
  // ① の続き: iPhone の Safari 27.0〜27.2 は「記号の直後なら、どこでも折ってよい」と扱う（2026-12-29 のご指摘「（／上の C から」「『「』だけが行の終わりに残る」）。
  //   文字の部品（Text）の最後の文字の後ろは、折る所に数えられない → 折らない記号の直後で、部品が分かれているか。見せる文の全部で調べる
  {
    const box = document.createElement('div'); box.style.cssText = 'position:absolute;left:-9999px;top:0;width:300px'; document.body.append(box);
    const rich = document.createElement('style'); rich.textContent = '.t27 .nb, .t27 .gl-term { white-space: nowrap }'; document.head.append(rich); box.className = 't27';
    const CUT = '\u200b';
    const broken = (el) => { const out = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) { if (/nowrap/.test(getComputedStyle(n.parentElement).whiteSpace)) continue; for (let i = 1; i < n.data.length; i++) if (MARK.test(n.data[i - 1]) && n.data[i] !== CUT) out.push(strip(n.data.slice(Math.max(0, i - 6), i)) + '／' + strip(n.data.slice(i, i + 6))); } return out; };
    const plain = all.map((s) => { const p = document.createElement('p'); p.textContent = s; box.append(p); return p; });
    const mixed = all.map((s) => { const p = document.createElement('p'); p.append(...richNodes(s)); box.append(p); return p; });
    const before = plain.concat(mixed).reduce((n, p) => n + broken(p).length, 0);
    await applyPhrases(box);
    t.eq(`記号の直後で勝手に折れる所がない（${all.length}個の文を、そのままと、用語の部品つきで）`, [...new Set(plain.concat(mixed).flatMap(broken))].slice(0, 8), []);
    t.ok('調べ方が空振りでない: 目印を入れる前は、1000 か所以上あった', before > 1000, String(before));
    t.eq('部品を分けても、文字は変わらない', plain.concat(mixed).filter((p, k) => strip(p.textContent) !== strip(all[k % all.length])).map((p) => p.textContent).slice(0, 3), []);
    const ex = document.createElement('p'); ex.textContent = 'C メジャースケールを、6番目の音（上の C から2つ下の A）から始めてみましょう。'; box.append(ex); await applyPhrases(ex);
    t.eq('ご指摘の写真の文: 「（」の直後で部品が分かれる・「音」と「（上の」の間は折ってよい', [ex.childNodes.length > 1, [...ex.childNodes].some((n) => n.data.endsWith('（')), /音\u200b（$/.test([...ex.childNodes].find((n) => n.data.endsWith('（')).data)], [true, true, true]);
    ex.firstChild.data = '駒を置いて、聴いてみよう。'; while (ex.childNodes.length > 1) ex.lastChild.remove();
    await applyPhrases(ex); t.eq('文が書きかわっても、もとの部品が残らない', strip(ex.textContent), '駒を置いて、聴いてみよう。');
    box.remove(); rich.remove();
  }
  t.eq('目印を外すと、もとの文', strip('全音と\u200b半音\ufeff、\u00a0C'), '全音と半音、 C');

  // ============ ② 用語の青い下線は、1つの画面で最初の1回だけ ============
  t.eq('青くするのは、最初の1回だけ（LINK_ALL = false）', [LINK_ALL, seenSet() instanceof Set], [false, true]);
  const seen = seenSet(), ids = (s) => splitRich(s, seen).filter((x) => x.type === 'term').map((x) => x.text);
  t.eq('同じ画面の、1つ目の文と2つ目の文: 半音は、最初だけ青い', [ids('半音2つ分を『全音』といいます。半音は、一番小さい距離です。'), ids('半音と全音を聴き比べよう。')], [['半音', '全音'], []]);
  const seen2 = seenSet(), ids2 = (s) => splitRich(s, seen2).filter((x) => x.type === 'term').map((x) => x.text);
  t.eq('書き方の違う言葉（長3度 と 短3度）は、それぞれ1回ずつ青い', ids2('『長3度』は半音4つ、『短3度』は半音3つです。長3度のほうが広い。').filter((x) => /3度/.test(x)), ['長3度', '短3度']);
  t.eq('青くしない2回目も、文字はそのまま', richNodes('半音と半音').map((n) => n.textContent).join(''), '半音と半音');

  // ============ ③ 説明は、要点だけ ============
  const place = /(?:決まります|使います)[）。\s]*$/;
  t.eq('gist: 置き場所の文は外す・先頭の文は必ず入る', gist('Ⅳ→Ⅴ→Ⅵ。階段をのぼるように上がっていく進行。1番か5番から並べると決まります。'), 'Ⅳ→Ⅴ→Ⅵ。階段をのぼるように上がっていく進行。');
  t.eq('withoutPlace: 置き場所の文だけ外す（ほかは全部残す）', withoutPlace('A です。B です。盤の、どの位置でも決まります。'), 'A です。B です。');
  const long = [], placed = [], same = [];
  for (const [kind, k] of Object.entries(TRICKS)) {
    const w = whyShort({ kind, reason: k.explain, color: '#fff' });
    if (w.length > 100) long.push(`${kind} ${w.length}`);
    if (splitSentences(w).some((x) => place.test(x))) placed.push(kind);
    if (!w || (k.short ? w !== k.short : !k.explain.startsWith(splitSentences(k.explain)[0]))) same.push(kind);
  }
  t.eq('右の「理由」の文: 27の技とも、100字まで', long, []);
  t.eq('右の「理由」の文: 「1番か5番から並べると決まります」は、書かない（くわしい説明の「いつ決まる？」にある）', placed, []);
  t.eq('右の「理由」の文: 説明の先頭か、短い文（short）', same, []);
  t.ok('ループのつなぎ目の技: 「ループして…」の文は、残す', /ループ/.test(whyShort({ kind: 'dominant_motion', seam: true, reason: `${TRICKS.dominant_motion.explain} 8番から1番へ、ループして決まりました。` })));
  t.ok('冒頭の「？」: 短い文があれば、それを出す', whyShort({ kind: 'head_v', warn: true, short: '短い', reason: '長い' }) === '短い');
  const parts = nameParts('ドミナントモーション（ツーファイブワン）');
  t.eq('長い技の名前: 最後の「（…）」は、ひとかたまり（文字は、そのまま）', [parts.length, parts[1].className, parts.map((x) => x.textContent || x).join('')], [2, 'nm-var', 'ドミナントモーション（ツーファイブワン）']);
  t.eq('「（…）」がない名前は、そのまま', nameParts('王道進行'), ['王道進行']);
}
