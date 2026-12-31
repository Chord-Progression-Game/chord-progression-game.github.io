// 調査モードの流れ（段階の順番・参加者番号・問題の順番の入れかえ・途中の保存）。画面（DOM）には触れない。
//   URL: ?study=pilot（パターン A: 観察つきの少人数。自由に遊ぶ時間・観察メモあり）/ ?study=main（パターン B: 前後テスト本番。結果に級を出す）。&k=合言葉 を付けると、記録が自動で届く。&pid=… で、参加者番号を決める
//   段階（2026-12-29 から、全部の段階の始まりに、画面いっぱいの「扉」が出る。texts.js の PHASE_TEXT）: intro（説明・同意）→ bg（背景 + 学ぶ前の自信）→ pre_ops（操作の練習。2026-12-23 の 5回目に足した。技・点は出さない）→ pre_prac（メロディにコードをつける）→ pre_test（知識テスト。答え合わせは、これで出す）→ learn_theory → mid → pre_build（コード進行をつくる）→ learn_tutorial → free_compose（自由につくる。4分）→ selfpost（学んだあとの自信）→ post_prac → post_test → post_build → post_survey → result → free（任意）→ end
//   （2026-12-23 の 5回目: ご決定「コード進行を作る課題の位置は、Cの案」→ 事前テストの前に「操作の練習」（pre_ops）を足した。段階が 1つ増えただけで、保存の形は変えていない（古い保存も、そのまま続きから再開できる。FLOW_VERSION は、4 のまま））
//   （2026-12-23: 事前の順番を、課題 → テストに変えた。事前のテストの答え合わせを見せる（ご了承）ので、そのあとの課題に、影響が出ないように、テストを最後に。自由につくる時間を足した）
//   （2026-12-22: selfpre を bg の 2ページ目に統合・selfpost を、事後の結果を見る前（学習のあと）に移した。テスト・実技のあとには、そのたびに結果の画面が出る。controller.js）
//   順番の入れかえ（半分の人は、A → B・半分は、B → A。メロディも）: 参加者番号の数字で決める（偶数 = A 形が先・奇数 = B 形が先。メロディは、番号を 2で割った数の偶奇）
import { hash32 } from './items.js';

export const STORE_KEY = 'chordlines.study.flow';
export const FLOW_VERSION = 7;                                // 7 = 2026-12-30（最初のパイロットのあとの直し。課題に時間の上限・テストに音の鳴る鍵盤・学習の説明を書き直した）/ 6 = 2026-12-29 の 3回目（知識テストの選択肢を直した）/ 5 = 2026-12-29（知識テストの問題と、事後のメロディを替えた）。順番は同じ。前の版の保存は、使わない

export const PHASES = ['intro', 'bg', 'pre_ops', 'pre_prac', 'pre_test', 'learn_theory', 'mid', 'pre_build', 'learn_tutorial', 'free_compose', 'selfpost', 'post_prac', 'post_test', 'post_build', 'post_survey', 'result', 'free', 'end'];
// 上の進み具合。いつも左から右へだけ進む（2026-12-29: 前は、基礎の後の「コード進行を作る」で「学習」から「事前テスト」へ戻っていて、いまどこにいるのか分からなかった）
export const STEP_LABELS = ['はじめに', '事前テスト', '学習', '事前テスト', '学習', '事後テスト', '終わり'];
const STEP_OF = { intro: 0, bg: 0, pre_ops: 0, pre_prac: 1, pre_test: 1, learn_theory: 2, mid: 2, pre_build: 3, learn_tutorial: 4, free_compose: 4, selfpost: 4, post_prac: 5, post_test: 5, post_build: 5, post_survey: 6, result: 6, free: 6, end: 6 };
export const stepOf = (phase) => (phase in STEP_OF ? STEP_OF[phase] : 0);
// 段階の種類（2026-12-29 のご指摘「これはテストなのかチュートリアルなのか分からなかった」）。test = 白い紙の画面 / learn（学習）・practice（練習）・ask（質問）= 黒い画面。見出しの札・始まりの扉の言葉も、これで変わる
const KIND_OF = { bg: 'ask', pre_ops: 'practice', pre_prac: 'test', pre_test: 'test', learn_theory: 'learn', mid: 'learn', pre_build: 'test', learn_tutorial: 'learn', free_compose: 'learn', selfpost: 'ask', post_prac: 'test', post_test: 'test', post_build: 'test', post_survey: 'ask', free: 'free' };
export const kindOf = (phase) => KIND_OF[phase] || '';

// 学習で通すチュートリアルのステージ（ゲームの並びの、はじめの 8つ。順番どおり）。2026-12-22: 4 → 8（ご指摘「どんなコード進行があるのか、初心者は全く分からないので、t07 までの 8ステージくらいはやってよい」）
export const TUTORIAL_IDS = ['t00', 't01', 't02', 't04', 't05', 't06', 't03', 't07'];
// 学習で通す理論の章
export const THEORY_CHAPTERS = ['c1', 'c2', 'c3', 'c4'];
// 実技のメロディ（m01 = game/melodies.js のメロディのステージ / sm3 = game/study/practical.js。合うコードを置くと、王道進行 → ツーファイブワンになる）。
//   2026-12-29: m02 は、テンションを覚えるためのメロディで、3和音の駒だけのこの課題には合っていなかった（ご指摘「進行感の無い、ふわふわしたメロディ」）。sm3 に替えた。運まかせで合う数は、m01 とそろえてある（docs/study_mode_spec.md の 14章）
export const PRACTICAL_MELODIES = ['m01', 'sm3'];
// 自由につくる時間（学習の3つめ）: 4分。終わりのボタンは、残り3分（始めて1分）から押せる（2026-12-29 のご指定。前は 1分30秒から）
export const COMPOSE_MS = 4 * 60 * 1000;
export const COMPOSE_MIN_MS = 60 * 1000;
// 2つの課題（メロディにコードをつける・コード進行を作る）の時間の上限。事前と事後で同じ（2026-12-30 のご指摘: 凝り性の人は、知識がない状態でも、何十分も使ってしまう）。
//   10分 = 同じ日の夕方のご決定（はじめは 5分。最初の参加者がかけた時間より短く、よく考える人ほど途中で切れて、伸びが小さく出るおそれがあった）。10分なら、上限がなかった最初の参加者の記録とも、同じ条件で並べられる
export const TASK_MS = 10 * 60 * 1000;
export const TASK_WARN_MS = 60 * 1000;                       // 残りがこれだけになったら、知らせる
// この版の名前。記録（study_start）と、集計の表（rev）に残す。r1 = 最初の参加者の版（名前の記録なし）/ r2 = 上限 5分（参加者なし）/ r3 = 上限 10分 / r4 = 2人目のあとの直し（理論の基礎の2枚を通さない・静かな場所の確認・まだ終わっていないことの表示）
export const STUDY_REV = 'r4-2026-12-31';

export function modeOf(search) {
  const v = new URLSearchParams(search).get('study');
  if (v === 'pilot' || v === 'A' || v === 'a') return 'pilot';
  if (v === 'main' || v === 'B' || v === 'b') return 'main';
  return null;
}

// 参加者番号: URL の &pid= があれば、それ（英数字・_・- の 12文字まで）。なければ P + 3けたの順番の番号（P101 から。recorder.js の claimSeat）。つながらないときは P + 4けたの、ばらばらの番号
export const SEAT_FROM = 101, SEAT_TO = 999;
export const seatPid = (n) => `P${n}`;
export function newPid(rand = Math.random) { return `P${1000 + Math.floor(rand() * 9000)}`; }
export const cleanPid = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);

// 順番の入れかえ。番号の数字が取れれば、それ。なければ、文字から決める
export function assign(pid) {
  const m = String(pid).match(/(\d+)\D*$/);
  const n = m ? parseInt(m[1], 10) : hash32(String(pid));
  return { forms: n % 2 === 0 ? ['A', 'B'] : ['B', 'A'], melodies: Math.floor(n / 2) % 2 === 0 ? [PRACTICAL_MELODIES[0], PRACTICAL_MELODIES[1]] : [PRACTICAL_MELODIES[1], PRACTICAL_MELODIES[0]] };
}

export function newState({ mode, pid, now = Date.now(), dev = false }) {
  return {
    v: FLOW_VERSION, mode, pid, dev: !!dev, order: assign(pid), startedAt: now, finishedAt: null,
    consent: null, phase: 'intro', phaseLog: [], tutorialIndex: 0,
    surveys: {}, answers: { pre: {}, mid: {}, post: {} }, tests: {}, practical: {}, build: {}, ops: null, compose: null, result: null,
  };
}

export function nextPhase(phase) { const i = PHASES.indexOf(phase); return i >= 0 && i + 1 < PHASES.length ? PHASES[i + 1] : null; }

// 段階に入る（前の段階の終わりの時刻を入れて、新しい段階を足す）
export function enterPhase(state, phase, now = Date.now()) {
  const last = state.phaseLog[state.phaseLog.length - 1];
  if (last && !last.t1) last.t1 = now;
  state.phase = phase;
  state.phaseLog.push({ phase, t0: now, t1: null });
  return state;
}
export function closePhase(state, now = Date.now()) {
  const last = state.phaseLog[state.phaseLog.length - 1];
  if (last && !last.t1) last.t1 = now;
  return state;
}

// 途中の保存（localStorage。使えない環境でも、調査は続けられる）
export class StudyStore {
  constructor(storage = (typeof window !== 'undefined' ? window.localStorage : null), key = STORE_KEY) { this.storage = storage; this.key = key; }
  load(mode = null) {
    try {
      const v = JSON.parse(this.storage.getItem(this.key) || 'null');
      if (!v || v.v !== FLOW_VERSION || typeof v.pid !== 'string' || !v.order || !v.answers) return null;
      if (mode && v.mode !== mode) return null;
      return v;
    } catch (e) { return null; }
  }
  save(state) { try { this.storage.setItem(this.key, JSON.stringify(state)); return true; } catch (e) { return false; } }
  clear() { try { this.storage.removeItem(this.key); } catch (e) { /* 何もしない */ } }
}
