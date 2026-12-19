// 調査モードの採点・まとめ。画面（DOM）には触れない（ブラウザの外でも動く）。
//   ・知識テスト: 正解 = 1点 / まちがい・「わからない」 = 0点。分野（章）ごとの点も出す
//   ・伸び: 規格化ゲイン g = (事後 − 事前) ÷ (満点 − 事前)。事前が満点なら、g は出さない（素点の差を見る）。個人の成長カードは、素点を主に出す
//   ・実技（メロディにコードをつける）: 和音が、メロディの音と、ぶつかっている場所の数（0〜8。少ないほど、よく合っている）。ゲームの点（技・ジャッジ）は、使わない
//   ・級: 事後（と事前）のテストの点から出す。しきい値は、パイロットの点数を見て決めて固定する（それまでの仮の値）
import { setItems, midItems, BANK_VERSION, RANGE } from './items.js';
import { musicalTraining, susScore, groupOf, experienceAxis, theoryAxis, PRE_THRESHOLD } from './survey.js';

export const CHAPTER_NAMES = { c1: '音名と音程', c2: 'スケール', c3: '色々なスケール', c4: 'ダイアトニックコード', c5: '4和音', cfn: 'コードの働き', c6: 'コード進行', t01: 'Ⅴ-Ⅰ終止', t04: 'ツーファイブワン' };

// responses: { 問題の id: { choice, correct, ms } }。items: 出した問題
export function scoreResponses(responses, items) {
  const r = responses || {};
  const byChapter = {};
  let correct = 0, dontKnow = 0, answered = 0;
  for (const it of items) {
    const a = r[it.id];
    const ch = (byChapter[it.ch] = byChapter[it.ch] || { correct: 0, total: 0 });
    ch.total++;
    if (!a) continue;
    answered++;
    if (a.choice === null || a.choice === undefined) dontKnow++;
    if (a.correct) { correct++; ch.correct++; }
  }
  return { total: items.length, correct, wrong: answered - correct - dontKnow, dontKnow, answered, byChapter };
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

// 実技: core/melody.js の judgeMelody の結果 → { clash, mixed, good, perfect, missing, match, verdicts }
//   clash = 「×（ぶつかっている）」の場所の数 / mixed = 「△」 / good = 「○」 / perfect = 「◎」（コードの音・テンションで合っている）
export function practicalSummary(res) {
  const steps = (res && res.steps) || [];
  const noted = steps.filter((s) => s.hasNotes);
  const count = (...vs) => noted.filter((s) => vs.includes(s.verdict)).length;
  return { clash: count('bad'), mixed: count('mixed'), good: count('good'), perfect: count('perfect', 'color'), missing: count('missing'), match: res ? res.match : 0, verdicts: steps.map((s) => s.verdict), notedSteps: noted.length };
}

const minutesOf = (log, phases) => Math.round((log || []).filter((x) => phases.includes(x.phase) && x.t1).reduce((s, x) => s + (x.t1 - x.t0), 0) / 600) / 100;          // 分（小数 2けた）

// 参加者 1人ぶんの、まとめ。state = flow.js の状態
export function summarize(state) {
  const forms = state.order.forms;
  const preItems = setItems(forms[0]), postItems = setItems(forms[1]), mid = midItems();
  const pre = scoreResponses(state.answers.pre, preItems), post = scoreResponses(state.answers.post, postItems), midS = scoreResponses(state.answers.mid, mid);
  const have = (s) => s.answered > 0;
  const gain = have(pre) && have(post) ? normalizedGain(pre.correct, post.correct, pre.total) : null;
  const bg = (state.surveys && state.surveys.bg) || {};
  const prac = state.practical || {};
  const mt = musicalTraining(bg);
  const preC = have(pre) ? pre.correct : null;
  const chapters = Object.keys({ ...pre.byChapter, ...post.byChapter });
  return {
    pid: state.pid, mode: state.mode, bank: BANK_VERSION, range: RANGE, forms: { pre: forms[0], post: forms[1] }, melodies: { pre: state.order.melodies[0], post: state.order.melodies[1] },
    pre, mid: midS, post, diff: have(pre) && have(post) ? post.correct - pre.correct : null, gain,
    byChapter: chapters.map((ch) => ({ ch, name: CHAPTER_NAMES[ch] || ch, pre: pre.byChapter[ch] || { correct: 0, total: 0 }, post: post.byChapter[ch] || { correct: 0, total: 0 } })),
    level: { pre: have(pre) ? levelOf(pre.correct, pre.total) : null, post: have(post) ? levelOf(post.correct, post.total) : null },
    practical: { pre: prac.pre || null, post: prac.post || null, delta: prac.pre && prac.post ? prac.pre.clash - prac.post.clash : null },
    mt: mt.total, mtParts: mt.parts, experience: experienceAxis(bg), theory: theoryAxis(bg, preC), group: groupOf(bg, preC), preThreshold: PRE_THRESHOLD,
    self: { pre: (state.surveys && state.surveys.selfpre) || null, post: (state.surveys && state.surveys.selfpost) || null },
    sus: susScore((state.surveys && state.surveys.post) || {}),
    minutes: { theory: minutesOf(state.phaseLog, ['learn_theory']), tutorial: minutesOf(state.phaseLog, ['learn_tutorial']), total: minutesOf(state.phaseLog, state.phaseLog.map((x) => x.phase)) },
  };
}
