// 調査モードの採点・まとめ。画面（DOM）には触れない（ブラウザの外でも動く）。
//   ・知識テスト: 正解 = 1点 / まちがい・「わからない」・出さなかった問題 = 0点。難しさのレベルごとの点も出す
//   ・伸び: 規格化ゲイン g = (事後 − 事前) ÷ (満点 − 事前)。事前が満点なら、g は出さない（素点の差を見る）。個人の成長カードは、素点を主に出す
//   ・実技（メロディにコードをつける）: メロディに「合った場所」の数（0〜8。◎ か ○ の場所）と、「コード進行の得点」（ゲームの採点）の2つ。足し合わせない。数えかたは game/study/practical.js（metric = 'judge-v1'。ゲームの採点と同じ決まり）
//       この数えかたは、ゆるい（運まかせでも平均 5.9 / 8 合う）。厳しく見たいときは、記録に残る held（長くのばす音が、コードの音に入っている場所の数。運まかせで平均 3.4）を使う。画面には出さない
//   ・実技（コード進行を作る）: ゲームの採点（技・ジャッジ）の得点。game/study/build.js
//   ・自由につくる時間: 記録だけ（得点の最高・置いた回数・見つけた技の数）。伸びの測定には使わない
//   ・級: 事後（と事前）のテストの点から出す。しきい値は、パイロットの点数を見て決めて固定する（それまでの仮の値）
import { setItems, midItems, BANK_VERSION, RANGE, LEVELS } from './items.js';
import { musicalTraining, groupOf, experienceAxis, theoryAxis, PRE_THRESHOLD } from './survey.js';

// responses: { 問題の id: { choice, correct, ms } }。items: 出した問題の並び（出さなかった問題も、入れる）
//   byLevel[レベル] = { correct, total, marks: ['ok' | 'ng' | 'dk' | 'skip', …] }（ok = 正解 / ng = まちがい / dk = わからない / skip = 出さなかった）
export function scoreResponses(responses, items) {
  const r = responses || {};
  const byLevel = {};
  let correct = 0, dontKnow = 0, answered = 0;
  for (const it of items) {
    const a = r[it.id];
    const lv = (byLevel[it.lv] = byLevel[it.lv] || { correct: 0, total: 0, marks: [] });
    lv.total++;
    if (!a) { lv.marks.push('skip'); continue; }
    answered++;
    const dk = a.choice === null || a.choice === undefined;
    if (dk) dontKnow++;
    if (a.correct) { correct++; lv.correct++; lv.marks.push('ok'); } else lv.marks.push(dk ? 'dk' : 'ng');
  }
  return { total: items.length, correct, wrong: answered - correct - dontKnow, dontKnow, answered, notReached: items.length - answered, byLevel };
}

// レベルごとの一覧（結果の画面の、分野ごとの表）
export function skillMap(score) {
  return LEVELS.map((L) => { const v = score.byLevel[L.no] || { correct: 0, total: 0, marks: [] }; return { no: L.no, name: L.name, short: L.short, taught: L.taught, correct: v.correct, total: v.total, marks: v.marks }; });
}

export function normalizedGain(pre, post, max) {
  if (!Number.isFinite(pre) || !Number.isFinite(post) || !(max > 0) || pre >= max) return null;
  return (post - pre) / (max - pre);
}

// 級（6級 → 1級）。12問のテストの点を、そのままの割りふり（0〜2 = 6級 / 3〜4 = 5級 / 5〜6 = 4級 / 7〜8 = 3級 / 9〜10 = 2級 / 11〜12 = 1級）。問題の数がちがうときは、12問に直す
export const LEVEL_TABLE = [6, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1];
export function levelOf(correct, total = 12) {
  if (!Number.isFinite(correct) || !(total > 0)) return null;
  const k = Math.max(0, Math.min(12, Math.round((correct / total) * 12)));
  return LEVEL_TABLE[k];
}
export const levelName = (g) => (g ? `${g}級` : '—');
// 級のひとこと（結果の画面）
export const GRADE_TEXT = {
  6: 'ここから音楽理論を学び始めるところです。',
  5: '音の名前や音程の基本が分かっています。',
  4: '音程やスケールが分かってきています。',
  3: 'スケールとダイアトニックコードまで分かっています。',
  2: 'コードのつながり（進行）まで分かっています。',
  1: 'コード進行をほかのキーでも考えられます。',
};
export const GRADE_BEST = 1;                                    // いちばん上（最高）の級。ピラミッドの頂点

// （2026-12-12〜22 の実技の数えかた。ゲームの採点 judgeMelody の結果から数える。いまは使わない。前の版の記録を読み直すテスト用に残してある）
// 実技: core/melody.js の judgeMelody の結果 → { clash, mixed, good, perfect, missing, fit, fitOf, match, verdicts }
//   clash = 「×（ぶつかっている）」の場所の数 / mixed = 「△」 / good = 「○」 / perfect = 「◎」（コードの音・テンションで合っている）
//   fit = 合った場所（◎ か ○）の数 / fitOf = メロディの音がある場所の数（ふつう 8）
export function practicalSummary(res) {
  const steps = (res && res.steps) || [];
  const noted = steps.filter((s) => s.hasNotes);
  const count = (...vs) => noted.filter((s) => vs.includes(s.verdict)).length;
  const perfect = count('perfect', 'color'), good = count('good');
  return { clash: count('bad'), mixed: count('mixed'), good, perfect, missing: count('missing'), fit: perfect + good, fitOf: noted.length, match: res ? res.match : 0, verdicts: steps.map((s) => s.verdict), notedSteps: noted.length };
}
// 保存してある実技の記録から、合った場所の数（前の版の記録には fit がないので、◎ + ○ から）
export const fitOf = (rec) => (rec ? (typeof rec.fit === 'number' ? rec.fit : (rec.perfect || 0) + (rec.good || 0)) : null);

const minutesOf = (log, phases) => Math.round((log || []).filter((x) => phases.includes(x.phase) && x.t1).reduce((s, x) => s + (x.t1 - x.t0), 0) / 600) / 100;          // 分（小数 2けた）

// 参加者 1人ぶんの、まとめ。state = flow.js の状態
export function summarize(state) {
  const forms = state.order.forms;
  const preItems = setItems(forms[0]), postItems = setItems(forms[1]), mid = midItems();
  const pre = scoreResponses(state.answers.pre, preItems), post = scoreResponses(state.answers.post, postItems), midS = scoreResponses(state.answers.mid, mid);
  const have = (s) => s.answered > 0;
  const gain = have(pre) && have(post) ? normalizedGain(pre.correct, post.correct, pre.total) : null;
  const sv = state.surveys || {};
  const bg = sv.bg || {};
  const prac = state.practical || {};
  const mt = musicalTraining(bg);
  const preC = have(pre) ? pre.correct : null;
  const preMap = skillMap(pre), postMap = skillMap(post);
  const f = (rec) => (rec ? { fit: fitOf(rec), score: typeof rec.score === 'number' ? rec.score : null, of: typeof rec.fitOf === 'number' ? rec.fitOf : (rec.notedSteps || 8), natural: typeof rec.natural === 'number' ? rec.natural : null, naturalOf: typeof rec.naturalOf === 'number' ? rec.naturalOf : null } : null);
  const bd = state.build || {};
  const bscore = (r) => (r && typeof r.score === 'number' ? r.score : null);
  const self = (o) => (o && (o.S1 !== undefined || o.S2 !== undefined) ? { S1: o.S1, S2: o.S2 } : null);
  return {
    pid: state.pid, mode: state.mode, bank: BANK_VERSION, range: RANGE, forms: { pre: forms[0], post: forms[1] }, melodies: { pre: state.order.melodies[0], post: state.order.melodies[1] },
    pre, mid: midS, post, diff: have(pre) && have(post) ? post.correct - pre.correct : null, gain,
    byLevel: LEVELS.map((L, k) => ({ no: L.no, name: L.name, short: L.short, taught: L.taught, pre: preMap[k], post: postMap[k] })),
    level: { pre: have(pre) ? levelOf(pre.correct, pre.total) : null, post: have(post) ? levelOf(post.correct, post.total) : null },
    practical: { pre: prac.pre || null, post: prac.post || null, fitPre: f(prac.pre), fitPost: f(prac.post), delta: prac.pre && prac.post ? fitOf(prac.post) - fitOf(prac.pre) : null },
    build: { pre: bd.pre || null, post: bd.post || null, scorePre: bscore(bd.pre), scorePost: bscore(bd.post), delta: bscore(bd.pre) !== null && bscore(bd.post) !== null ? bscore(bd.post) - bscore(bd.pre) : null },
    compose: state.compose || null,
    mt: mt.total, mtParts: mt.parts, experience: experienceAxis(bg), theory: theoryAxis(bg, preC), group: groupOf(bg, preC), preThreshold: PRE_THRESHOLD,
    self: { pre: self(bg), post: self(sv.selfpost) },
    tests: { pre: state.tests && state.tests.pre ? state.tests.pre : null, post: state.tests && state.tests.post ? state.tests.post : null },
    minutes: { theory: minutesOf(state.phaseLog, ['learn_theory']), tutorial: minutesOf(state.phaseLog, ['learn_tutorial']), compose: minutesOf(state.phaseLog, ['free_compose']), total: minutesOf(state.phaseLog, state.phaseLog.map((x) => x.phase)) },
  };
}
