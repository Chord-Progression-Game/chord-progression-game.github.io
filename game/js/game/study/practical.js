// 調査モードの実技課題「メロディにコードをつける」。画面（DOM）には触れない。
//   ・既存のメロディのステージ（m01・m02）を、調査用の形にする: 使える駒は、全員、基本の駒だけ（学習の範囲に合わせて、2つのメロディで、そろえる）・
//     技の判定・点・理由・ヒント・説明は、出さない（学ぶ内容が書いてあるため。点や正解が出ると、学習になってしまう）
//   ・採点は、ゲームの点（技・ジャッジ）ではなく、「和音が、メロディの音と、ぶつかっている場所の数」（0〜8。少ないほど、よく合っている）。運まかせでも、相性（%）は 52〜78% になる（docs/study_drafts/practical_task_notes.md）。場所の数のほうが、成長を言いやすい
//   ・2つのメロディは、テンポも、そろえる（遅いほうが易しい、という差を、なくす）
import { judgeMelody } from '../../core/melody.js';
import { practicalSummary } from './scoring.js';

export const PRACTICAL_PIECES = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅴ7', '→'];
export const PRACTICAL_BPM = 92;
export const PRACTICAL_TITLE = '課題のメロディ';
export const PRACTICAL_GOAL = 'メロディに合う和音を、1〜8番に置こう';

// 既存のメロディのステージ → 調査用のステージ
export function practicalStage(base) {
  return {
    ...base, id: `sp-${base.id}`, no: 0, title: PRACTICAL_TITLE, sub: '', bpm: PRACTICAL_BPM, pieces: PRACTICAL_PIECES.slice(),
    noTricks: true, blind: true, intro: [], outro: [], tips: [], goalText: PRACTICAL_GOAL, doneText: '', doneLabel: 'できた！ つぎへ', baseId: base.id,
  };
}

// 盤（駒の ID の配列）を、メロディに対して採点する。8つ全部に和音が置かれていないときは null
export function judgePractical(board, stage, table) {
  if (!board || board.length !== 8 || board.some((x) => x === null || x === undefined)) return null;
  const res = judgeMelody(board, stage.melody, table);
  const names = board.map((id) => { const c = table.byId(id); return c ? c.name : `#${id}`; });
  return { board: names, ...practicalSummary(res) };
}
