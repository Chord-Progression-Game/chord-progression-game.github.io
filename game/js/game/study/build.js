// 調査の課題「コード進行を作る」（2026-12-23 の、2回目の作りなおし）。画面（DOM）には触れない。
//   ご指摘: 「条件に沿わせるのも微妙。フリープレイのように自由にコード進行を作らせて、得点を出すほうが良さそう」「コード駒のチョイスも謎。ダイアトニックコードの 4和音は、最低でも全て入れる」
//   ・盤は 8つの場所。駒は、フリープレイと同じ（全部のコード。ダイアトニックコードの 4和音も、全て入る）。
//   ・置いている最中は、点・技・ヒント・説明を出さない（事前の課題が、学びにならないように）。終わってから、ゲームの採点（技・ジャッジ。ふだんの得点）で、得点と見つけた技を出す
//   ・順番: 基礎の演習（理論の基礎）と途中のテストのあと・チュートリアルの前（事前）/ 事後のテストの、いちばん最後（事後）。事前と事後で、同じ課題
//       答えが 1つではない（何通りもある）ので、答えを覚えても、有利にならない
//   ・得点 = analyze() の合計（0 点以上）。見つけた技 = 名前のついた技の種類（重ねて数える強進行・弱進行などは、数えない）。8つ全部に置かなくても、「難しいので この課題を終わる」で、そこまでの盤を採点する
import { analyze, TRICKS } from '../../core/tricks.js';
import { shortTitle } from '../../core/scorediff.js';

export const BUILD_BPM = 100;
export const BUILD_TITLE = 'コード進行を作る';
export const BUILD_GOAL = '自由にコード進行を作って、得点を高くしよう（得点は終わってから出ます）';
export const BUILD_NOTE = '1〜8番に並べます。置いている最中は、点や技は出ません。';

export function buildStage() {
  return {
    id: 'sb-build', no: 0, mode: 'build', title: BUILD_TITLE, sub: '', color: '#e2be54', bpm: BUILD_BPM, pieces: null, drumId: 2, backingId: 1,
    goal: null, solution: [], goalText: BUILD_GOAL, doneText: '', doneLabel: 'できた！ 次へ', intro: [], outro: [], tips: [],
    noTricks: true, blind: true, build: true, note: BUILD_NOTE,
  };
}

// 見つけた技の名前（重ねて数えた技・同じ名前は、除く）。チュートリアル・盤の上の札と同じ呼び名で出す（2026-12-29: 「王道進行」と習ったのに、結果には「Ⅳ-Ⅴ-Ⅲ-Ⅵ進行」と出ていた。ツーファイブワンも、「ドミナントモーション」とだけ出ていた）
export function techNames(res) {
  const out = [];
  for (const ins of res.instances) { if (ins.overlay || !TRICKS[ins.kind]) continue; const n = shortTitle(ins); if (!out.includes(n)) out.push(n); }
  return out;
}

// 盤（駒の ID の配列。空きは null）→ 採点。table = 駒の表 / slotsPerBar = ゲームの盤と同じ値（game.slotsPerBar）
export function judgeBuild(board, table, { slotsPerBar = 2 } = {}) {
  const names = board.map((id) => { if (id === null || id === undefined) return ''; const ch = table.byId(id); return ch ? ch.name : `#${id}`; });
  const placed = board.filter((x) => x !== null && x !== undefined).length;
  const res = analyze(board, table, { slotsPerBar });
  return { board: names, placed, score: Math.max(0, Math.round(res.score.total)), kinds: res.score.kinds, techs: techNames(res) };
}
