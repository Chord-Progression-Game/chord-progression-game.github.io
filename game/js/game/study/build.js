// 調査モードの実技課題「コード進行をつくる」（2026-12-23。ご指摘「メロディにコードをつけるのは、理論というより音感のテスト。理論の演習として、実際にコード進行を作るテストも入れたい」）。
//   画面（DOM）には触れない。盤（8つの場所）に、駒を並べて、4つの条件を満たす進行を作る。条件は、ぜんぶ、ルール（和音のルートと種類）で、機械が判定する。
//   ・4つの条件は、「音楽理論の基礎 第4章」と「チュートリアル」で学ぶ内容そのもの（ダイアトニックコード・Ⅴ → Ⅰの解決・強進行）。
//       ① 8番を、いちばん落ち着く和音（Ⅰ・ⅠM7）で終える
//       ② 「そわそわ」した和音（Ⅴ・Ⅴ7）のあとに、「ほっ」と安心する和音（Ⅰ・ⅠM7）が来るところを入れる（Ⅴ-Ⅰ終止）
//       ③ 「ぐいぐい前へ引っぱられる」動き（強進行 = ルートが完全5度下がる）を、続けて 2回入れる（ツーファイブワンなど）
//       ④ キーの音だけでできた和音（ダイアトニックコード）だけを使う
//   ・文には、「Ⅴ-Ⅰ終止」「ツーファイブワン」など、構成が分かる名前は、出さない（名前を見ただけで、置けてしまうため）。チュートリアルの言葉（そわそわ・ほっ・ぐいぐい）で書く
//   ・事前と事後で、同じ課題（条件）。答えが 1つではない（何通りもある）ので、答えを覚えても、有利にならない。事前のあとには、できた条件の ✓・× だけを見せて、答えの一例は見せない（事後と同じ課題のため）
//   ・使える駒は 14個: ダイアトニックコード 10個 + キーの外の和音 4個（Ⅱ7・Ⅲ7・Ⅵ7・Ⅳm7）。④ を満たすには、キーの外の和音を、見分けて、避ける必要がある
//   ・点は、4点満点（条件ごとに 1点）。8つ全部に置かなくても、「むずかしいので、この課題を終わる」で、そこまでの盤を採点する（④ は、8つ置いたときだけ）
import { kindOf } from '../../core/continuation.js';
import { resolveChordAtStep } from '../../core/voicing.js';

export const BUILD_PIECES = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅴ7', 'ⅠM7', 'ⅣM7', 'Ⅱm7', 'Ⅲ7', 'Ⅵ7', 'Ⅱ7', 'Ⅳm7'];
export const BUILD_BPM = 90;
export const BUILD_TITLE = 'コード進行をつくる';
export const BUILD_GOAL = '4つの条件を満たす進行を1〜8番に作ろう（分からなければ勘でだいじょうぶ）';
export const BUILD_NOTE = '駒を並べて聴きながら作ります。点や正解は出ません。';
export const BUILD_MARKS = ['①', '②', '③', '④'];

// 条件（画面に出す文・結果の画面の短い呼び名）
export const BUILD_CONDS = [
  { id: 'end', text: '最後の8番は、いちばん落ち着く和音で終える', short: '最後を落ち着く和音で終える' },
  { id: 'resolve', text: '「そわそわ」した和音のあとに「ほっ」と安心する和音が来る所を、1か所入れる', short: '「そわそわ」→「ほっ」の解決' },
  { id: 'strong2', text: '「ぐいぐい前へ引っぱられる」動き（強進行）を続けて2回入れる', short: '強進行を続けて2回' },
  { id: 'diatonic', text: 'キーの音だけでできた和音（ダイアトニックコード）だけを使う', short: 'ダイアトニックコードだけ' },
];

// 答えの一例（事後の結果の画面にだけ出す）。ほかにも、たくさんある
export const BUILD_EXAMPLE = ['Ⅰ', 'Ⅵm', 'Ⅱm7', 'Ⅴ7', 'ⅠM7', 'ⅣM7', 'Ⅴ7', 'ⅠM7'];

export function buildStage() {
  return {
    id: 'sb-build', no: 0, mode: 'build', title: BUILD_TITLE, sub: '', color: '#e2be54', bpm: BUILD_BPM, pieces: BUILD_PIECES.slice(), drumId: 0, backingId: 1,
    goal: null, solution: [], goalText: BUILD_GOAL, doneText: '', doneLabel: 'できた！ つぎへ', intro: [], outro: [], tips: [],
    noTricks: true, blind: true, build: true, conds: BUILD_CONDS.map((c) => ({ ...c })), note: BUILD_NOTE,
  };
}

// ---- 条件の判定（和音のオブジェクト = core/chords.js の和音 { rootPc, type, name, … }）----
const isTonic = (c) => !!c && !c.isRepeat && c.rootPc === 0 && (c.type === 'maj' || c.type === 'maj7');                     // Ⅰ・ⅠM7
const isDom = (c) => !!c && !c.isRepeat && c.rootPc === 7 && (c.type === 'maj' || c.type === 'dom7');                       // Ⅴ・Ⅴ7
const strong = (a, b) => !!a && !!b && !a.isRepeat && !b.isRepeat && (((b.rootPc - a.rootPc) % 12) + 12) % 12 === 5;         // ルートが完全5度下がる（= 完全4度上がる）

// 盤（駒の ID の配列。空きは null）→ 実際に鳴る和音の列（「→」は、前の和音）
export function effectiveChords(board, table) {
  return board.map((_, k) => { const id = resolveChordAtStep(board, k, table); return id === null || id === undefined ? null : table.byId(id); });
}

export function judgeBuild(board, table) {
  const chords = effectiveChords(board, table);
  const placed = board.filter((x) => x !== null && x !== undefined).length;
  const c = chords;
  const end = isTonic(c[7]);
  let resolve = false, strong2 = false;
  for (let i = 0; i + 1 < c.length; i++) if (isDom(c[i]) && isTonic(c[i + 1])) resolve = true;
  for (let i = 0; i + 2 < c.length; i++) if (strong(c[i], c[i + 1]) && strong(c[i + 1], c[i + 2])) strong2 = true;
  const diatonic = placed === 8 && c.every((x) => x && kindOf(x) === 'dia');
  const ok = [end, resolve, strong2, diatonic];
  const names = board.map((id) => { if (id === null || id === undefined) return ''; const ch = table.byId(id); return ch ? ch.name : `#${id}`; });
  return { board: names, placed, conds: ok.map((v) => (v ? 1 : 0)), score: ok.filter(Boolean).length, of: ok.length };
}
