// 調査モードの実技課題「メロディにコードをつける」。画面（DOM）には触れない。
//   2026-12-23: ご指摘「新しく書いたメロディは微妙。前のほうがまし。音名を表示するのは、音感の要素が減って、良い」→ メロディは、前の m01・m02（メロディのステージ）に戻した。帯の音の名前の表示（showNames）は、残した
//   ・既存のメロディのステージ（m01・m02）を、調査用の形にする: 使える駒は、全員、基本の駒だけ（学習の範囲に合わせて、2つのメロディで、そろえる）・
//     技の判定・点・理由・ヒント・説明は、出さない（学ぶ内容が書いてあるため。点や正解が出ると、学習になってしまう）
//   ・採点は、ゲームの点（技・ジャッジ）ではなく、「メロディに合った場所の数」（0〜8。◎ か ○ の場所。多いほど、よく合っている）。ぶつかる（×）・△の数も、記録する。
//     運まかせでも、相性（%）は 52〜78% になる（docs/study_drafts/practical_task_notes.md）。場所の数のほうが、成長を言いやすい。2026-12-22: 見出しを「ぶつかる場所」から「合った場所」に変えた（数える中身は、同じ。8 − ぶつかる − △）
//   ・2つのメロディは、テンポも、そろえる（遅いほうが易しい、という差を、なくす）
import { judgeMelody } from '../../core/melody.js';
import { MELODY_STAGES } from '../melodies.js';
import { practicalSummary } from './scoring.js';

export const PRACTICAL_PIECES = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅴ7', '→'];
export const PRACTICAL_BPM = 92;
export const PRACTICAL_TITLE = '課題のメロディ';
export const PRACTICAL_GOAL = '音の名前を見て、メロディに合う駒を1〜8番に置こう（分からなければ勘で大丈夫）';
export const METRIC_VERSION = 'judge-v1';          // 数えかたの版（記録に残す）。ゲームの採点（core/melody.js の judgeMelody）で、◎・○・△・× を数える

// 既存のメロディのステージ（id か、ステージそのもの）→ 調査用のステージ
export function practicalStage(baseOrId) {
  const base = typeof baseOrId === 'string' ? MELODY_STAGES.find((s) => s.id === baseOrId) : baseOrId;
  if (!base) throw new Error(`知らない課題のメロディ: ${baseOrId}`);
  return {
    ...base, id: `sp-${base.id}`, no: 0, title: PRACTICAL_TITLE, sub: '', bpm: PRACTICAL_BPM, pieces: PRACTICAL_PIECES.slice(),
    noTricks: true, blind: true, showNames: true, intro: [], outro: [], tips: [], goalText: PRACTICAL_GOAL, doneText: '', doneLabel: 'できた！ つぎへ', baseId: base.id,
  };
}

// 盤（駒の ID の配列）を、メロディに対して採点する。8つ全部に和音が置かれていないときは null
export function judgePractical(board, stage, table) {
  if (!board || board.length !== 8 || board.some((x) => x === null || x === undefined)) return null;
  const res = judgeMelody(board, stage.melody, table);
  const names = board.map((id) => { const c = table.byId(id); return c ? c.name : `#${id}`; });
  return { board: names, metric: METRIC_VERSION, ...practicalSummary(res) };
}
