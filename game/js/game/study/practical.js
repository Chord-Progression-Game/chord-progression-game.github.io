// 調査モードの実技課題「メロディにコードをつける」。画面（DOM）には触れない。
//   2026-12-23 作りなおし（ご指摘: 「理論というより音感のテスト」「メロディが分かりづらい」「メロディだけに忠実だと、微妙なコード進行になる」）
//   ・メロディは、この調査のために書いた 2曲（SM1・SM2）。以前に使っていた「メロディのステージ」（m01・m02）は、和音の音を順にたどる形（アルペジオ）で、メロディとして分かりにくかった
//       2曲とも、同じ長さ・同じリズムの骨組み（1ステップ目から順に: 4分+8分+8分 / 2分音符 / 4分+8分+8分 / 2分音符 / 4分+8分+8分 / 4分+4分 / 4分+8分+8分 / 2分音符）・同じ音域（E5〜D6）・同じ作りかた（長い音が、和音の構成音）
//       作りかた: 目標の進行（SM1 = Ⅰ Ⅵm Ⅳ Ⅴ Ⅰ Ⅳ Ⅴ Ⅰ / SM2 = Ⅵm Ⅳ Ⅰ Ⅴ Ⅵm Ⅳ Ⅴ7 Ⅰ）から、乱数で候補を作り、「構成音で数える採点」と「つながりの自然さ」で選んだ（機械で全部の組み合わせを調べた）。
//       「全部合う盤」のうち、つながりが自然な盤は、半分ほど（7か所中 6か所以上が自然）。目標の進行は、どちらも、ぜんぶ合って、7か所ぜんぶ自然
//   ・音の名前（英語）を、帯の音の棒に出す（stage.showNames）。メロディの音と、和音の構成音を、見くらべて選べる（音感だけに頼らない。音楽理論の基礎 第4章の内容）
//   ・ドラムは、なし（メロディと和音を、はっきり聴くため）・テンポ 84（以前は 92）
//   ・採点は 2つ（点・ヒント・説明・色分けは、出さない。学ぶ内容が書いてあるため）
//       合った場所（0〜8）= メロディの音が、和音の構成音になっている場所。◎ = そのステップの音が、ぜんぶ構成音 / ○ = 長い・強い音が、ぜんぶ構成音（短い音は、外れてよい）/ × = それ以外
//           ゲームの採点（core/melody.js の judgeMelody）は、テンション・経過音を広く認めるので、でたらめに置いても、8か所中 6.7か所が「合う」になる（差がつかない）。構成音で数えると、でたらめで 約3か所・メロディを見て選べば 8か所
//       つながり = となりの和音への動きが、「よくある流れ」以上（core/continuation.js の level が 2 以上）の場所の数。同じ和音のままは、数えない（変わり目だけ）
import { parseMelody, stepSegments, classifyNote, NUM_STEPS } from '../../core/melody.js';
import { resolveChordAtStep } from '../../core/voicing.js';
import { continuationGrade } from '../../core/continuation.js';

export const PRACTICAL_PIECES = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅴ7', '→'];
export const PRACTICAL_BPM = 84;
export const PRACTICAL_TITLE = '課題のメロディ';
export const PRACTICAL_GOAL = '音の名前を見て、メロディに合う駒を1〜8番に置こう（分からなければ勘でだいじょうぶ）';
export const METRIC_VERSION = 'tones-v2';                          // 数えかたの版（記録に残す。前の版の記録とは、数が比べられない）

// 実技のメロディ。answer = 目標の進行（お手本の一例。これだけが正解ではない）
export const PRACTICAL_SOURCES = {
  sm1: { id: 'sm1', text: 'E5:4 E5:2 F5:2 | A5:8 | A5:4 F5:2 G5:2 | B5:8 | C6:4 C6:2 D6:2 | C6:4 A5:4 | B5:4 D6:2 B5:2 | C6:8', answer: ['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅰ'] },
  sm2: { id: 'sm2', text: 'C6:4 A5:2 G5:2 | F5:8 | E5:4 E5:2 G5:2 | B5:8 | A5:4 C6:2 C6:2 | A5:4 A5:4 | D6:4 B5:2 G5:2 | C6:8', answer: ['Ⅵm', 'Ⅳ', 'Ⅰ', 'Ⅴ', 'Ⅵm', 'Ⅳ', 'Ⅴ7', 'Ⅰ'] },
};
export const PRACTICAL_IDS = Object.keys(PRACTICAL_SOURCES);

// 調査用のステージ（ゲームの「メロディのステージ」と同じ形）
export function practicalStage(id) {
  const src = PRACTICAL_SOURCES[id];
  if (!src) throw new Error(`知らない課題のメロディ: ${id}`);
  const { notes, slots } = parseMelody(src.text);
  return {
    id: `sp-${id}`, no: 0, mode: 'melody', title: PRACTICAL_TITLE, sub: '', color: '#e2be54', bpm: PRACTICAL_BPM, pieces: PRACTICAL_PIECES.slice(), drumId: 0, backingId: 1,
    goal: null, solution: [], goalText: PRACTICAL_GOAL, doneText: '', doneLabel: 'できた！ つぎへ',
    melody: { id: src.id, notes, slots, text: src.text }, answer: src.answer.slice(), intro: [], outro: [], tips: [],
    noTricks: true, blind: true, showNames: true, baseId: id,
  };
}

// 1つのステップの採点（構成音で数える）。segs = stepSegments の、そのステップの音の一覧 / chord = 和音。2 = ◎ / 1 = ○ / 0 = ×（メロディの音がないステップは null）
export function gradeStep(segs, chord) {
  if (!segs || !segs.length || !chord) return null;
  const tone = (s) => classifyNote(chord, s.pc).cat === 'chord';
  if (segs.every(tone)) return 2;
  if (segs.filter((s) => !s.ornament).every(tone)) return 1;
  return 0;
}
const VERDICT = { 2: 'perfect', 1: 'good', 0: 'bad' };

// となりの和音への動きが、「よくある流れ」以上か。戻り値: 長さ 7 の配列（true = 自然 / false = そうでもない / null = 同じ和音のまま・和音がない）
export function naturalLinks(chords) {
  const out = [];
  for (let k = 0; k + 1 < chords.length; k++) {
    const a = chords[k], b = chords[k + 1];
    if (!a || !b || a === b || a.id === b.id) { out.push(null); continue; }
    const g = continuationGrade(a, b, { prevPrev: k > 0 ? chords[k - 1] : null, phraseEnd: (k + 1) % 4 === 3, phraseThird: (k + 1) % 4 === 2 });
    out.push(!!g && g.level >= 2);
  }
  return out;
}

// 盤（駒の ID の配列）を採点する。8つ全部に和音が置かれていないときは null
export function judgePractical(board, stage, table) {
  if (!board || board.length !== NUM_STEPS || board.some((x) => x === null || x === undefined)) return null;
  const segs = stepSegments(stage.melody);
  const chords = board.map((_, k) => { const id = resolveChordAtStep(board, k, table); return id === null || id === undefined ? null : table.byId(id); });
  const grades = segs.map((sg, k) => gradeStep(sg, chords[k]));
  const noted = grades.filter((g) => g !== null);
  const count = (v) => noted.filter((g) => g === v).length;
  const links = naturalLinks(chords);
  const names = board.map((id) => { const c = table.byId(id); return c ? c.name : `#${id}`; });
  const changes = links.filter((x) => x !== null).length;
  return {
    board: names, metric: METRIC_VERSION,
    perfect: count(2), good: count(1), clash: count(0), mixed: 0, missing: 0, fit: count(2) + count(1), fitOf: noted.length, notedSteps: noted.length,
    verdicts: grades.map((g) => (g === null ? 'rest' : VERDICT[g])),
    natural: links.filter((x) => x === true).length, naturalOf: changes, links: links.map((x) => (x === null ? -1 : x ? 1 : 0)),
  };
}
