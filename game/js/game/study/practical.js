// 調査モードの実技課題「メロディにコードをつける」。画面（DOM）には触れない。
//   2026-12-23: ご指摘「新しく書いたメロディは微妙。前のほうがまし。音名を表示するのは、音感の要素が減って、良い」→ メロディは、前の m01・m02（メロディのステージ）に戻した。帯の音の名前の表示（showNames）は、残した
//   2026-12-29: ご指摘「事後テストのメロディが変。進行感がなく、適切なコードをつけると固有進行になるようにしたい」→ m02 をやめて、調査だけのメロディ sm3 に替えた（下の STUDY_MELODIES）。
//     原因: m02 は、テンション（9th・13th）を味わうステージの曲。強い拍にコードの外の音が多く、3和音の駒だけの課題には向かなかった
//   ・2つのメロディ（m01・sm3）を、調査用の形にする: 使える駒は、全員、基本の駒だけ（学習の範囲に合わせて、2つのメロディで、そろえる）・
//     技の判定・点・理由・ヒント・説明は、出さない（学ぶ内容が書いてあるため。点や正解が出ると、学習になってしまう）
//   ・見るのは2つ（2026-12-29 の3回目。ご提案「同じコードだけで作っても意味を成さないように、メロディにぶつかっていないかと、並べたコード進行の採点の、2つを合わせて評価する」）。足して1つの点にはせず、並べて出す（どちらが伸びたかが見える・重みを勝手に決めない）:
//     ①「メロディに合った場所の数」（0〜8。◎ か ○ の場所。多いほど、よく合っている）。ぶつかる（×）・△の数も、記録する
//     ②「コード進行の得点」（score。並べた順番を、ゲームの採点で数えたもの）。同じコードだけなら 0点・運まかせで平均 約310点（m01 306・sm3 308）・長い音を含むコードから選ぶと平均 約520点（542・501）・お手本は 1113 と 1006点。課題の前の案内にも、この2つを見ると書いてある（事前と事後で同じ条件）
//     運まかせでも、相性（%）は 52〜78% になる（docs/study_drafts/practical_task_notes.md）。場所の数のほうが、成長を言いやすい。2026-12-22: 見出しを「ぶつかる場所」から「合った場所」に変えた（数える中身は、同じ。8 − ぶつかる − △）
//   ・「合った場所」は、ゆるい（テンションも合うと数えるので、運まかせで平均 5.9 / 8・全部 Ⅱm でも 8 / 8）。2026-12-29: 記録と分析のために、もう1つの数え方 held も残す（画面には出さない）:
//     長くのばす音（1拍以上）が、そのコードの音に入っている場所の数。学習の「メロディに合うコード」（理論の基礎 c4-10）で習う見方と同じ（運まかせで平均 3.4 / 8・全部 Ⅱm なら 3 / 8〔m01〕と 1 / 8〔sm3〕・お手本は 8 / 8）
//   ・2つのメロディは、テンポも、そろえる（遅いほうが易しい、という差を、なくす）
import { judgeMelody } from '../../core/melody.js';
import { analyze } from '../../core/tricks.js';
import { MELODY_STAGES, makeStage } from '../melodies.js';
import { practicalSummary } from './scoring.js';
import { techNames } from './build.js';

export const PRACTICAL_PIECES = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅴ7', '→'];
export const PRACTICAL_BPM = 92;
export const PRACTICAL_TITLE = 'メロディにコードをつける';
export const PRACTICAL_GOAL = 'メロディに合うコード進行を1〜8番に作ろう（分からなければ勘で大丈夫）';
export const METRIC_VERSION = 'judge-v1';          // 数えかたの版（記録に残す）。ゲームの採点（core/melody.js の judgeMelody）で、◎・○・△・× を数える

// 調査だけの課題のメロディ（ふだんの「メロディーにコードをつける」の一覧には、出さない）
//   sm3: 先に進行を決めて、それに乗るメロディを書いた。Ⅳ Ⅴ Ⅲm Ⅵm ｜ Ⅱm Ⅴ Ⅰ Ⅰ = 王道進行（t07）→ ツーファイブワン（t04）で、Ⅰ に着いて終わる。どちらも、学習で通る技
//     ・長い音・拍の頭の音は、全部、そのコードの音（A C ／ B・G ／ E G B ／ C・A ／ D F A ／ G B D ／ C ／ C）。間の短い音だけ、となりの音へつなぐ
//     ・2小節ずつの問いと答え: 1〜2小節目は、上がって下りる形をくり返して C で止まる・3小節目は、一番低い D から一番高い D まで上がって、B → C で終わる
//     ・自然なつけ方なら、どれかの固有進行になる: 5番を Ⅳ にすると Ⅴ-Ⅰ終止、3番を Ⅵm にすると Ⅳ-Ⅴ-Ⅵ進行（t06）
//     ・m01 と、難しさをそろえた（study.test.js が確かめる）: 長さの種類・音の数（20 と 19）・音域・運まかせで合う場所の数（どちらも 5.9）・運まかせの held（どちらも 3.4）
export const STUDY_MELODIES = [makeStage({
  id: 'sm3', no: 0, title: PRACTICAL_TITLE, sub: '', color: '#66a0dc', bpm: PRACTICAL_BPM, pieces: PRACTICAL_PIECES,
  text: 'A5:4 C6:4 | B5:4 A5:2 G5:2 | E5:4 G5:2 B5:2 | C6:6 A5:2 | D5:4 F5:2 A5:2 | G5:4 B5:2 D6:2 | C6:6 B5:2 | C6:8',
  answer: ['Ⅳ', 'Ⅴ', 'Ⅲm', 'Ⅵm', 'Ⅱm', 'Ⅴ', 'Ⅰ', 'Ⅰ'], intro: [], outro: [], tips: [],
})];
const findMelody = (id) => STUDY_MELODIES.find((s) => s.id === id) || MELODY_STAGES.find((s) => s.id === id);

// メロディのステージ（id か、ステージそのもの）→ 調査用のステージ
export function practicalStage(baseOrId) {
  const base = typeof baseOrId === 'string' ? findMelody(baseOrId) : baseOrId;
  if (!base) throw new Error(`知らない課題のメロディ: ${baseOrId}`);
  return {
    ...base, id: `sp-${base.id}`, no: 0, title: PRACTICAL_TITLE, bandTitle: '課題のメロディ', sub: '', bpm: PRACTICAL_BPM, pieces: PRACTICAL_PIECES.slice(),
    noTricks: true, blind: true, showNames: true, intro: [], outro: [], tips: [], goalText: PRACTICAL_GOAL, doneText: '', doneLabel: 'できた！ 次へ', baseId: base.id,
  };
}

// 長くのばす音（1拍 = 4マス以上）が、そのコードの音に入っている場所の数（0〜8）。記録と分析だけに使う
export function heldCount(res) {
  return res.steps.filter((s) => { const long = s.items.filter((i) => i.len >= 4); return long.length > 0 && long.every((i) => i.cat === 'chord'); }).length;
}

// 盤（駒の ID の配列）を、メロディに対して採点する。8つ全部に和音が置かれていないときは null（partial: 時間が来たとき。空きの場所は「合った場所」に数えない）
export function judgePractical(board, stage, table, { partial = false } = {}) {
  const empty = (x) => x === null || x === undefined;
  if (!board || board.length !== 8 || (!partial && board.some(empty))) return null;
  const res = judgeMelody(board, stage.melody, table);
  const names = board.map((id) => { if (empty(id)) return ''; const c = table.byId(id); return c ? c.name : `#${id}`; });
  const prog = analyze(board, table);                              // コード進行としての技と点。点は、課題のすぐあとの画面にも出す。技の名前は、最後の結果の画面だけ（知識テストの答えの名前が見えてしまうため）
  return { board: names, placed: board.filter((x) => !empty(x)).length, metric: METRIC_VERSION, ...practicalSummary(res), held: heldCount(res), techs: techNames(prog), score: Math.max(0, Math.round(prog.score.total)) };
}
