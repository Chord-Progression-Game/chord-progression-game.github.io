// 調査モードの進行役。URL に ?study=pilot（パターン A: 観察つきのパイロット）/ ?study=main（パターン B: 前後テストの本番）があるときだけ、app.js が作る。
//   ふだんの遊びには、何も影響しない。
//   流れ（flow.js の PHASES）: 説明・同意 → 背景 → 自己評価 → 事前テスト → 事前の実技 → 学習（理論の基礎 + チュートリアル）→ 途中の短いテスト
//     → 事後の実技 → 自己評価 → 事後テスト → 事後アンケート → 結果（成長カード）→ 自由に遊ぶ（任意）→ おわり
//   ・画面の部品は ui/studyscreens.js・文は texts.js・質問は survey.js・問題は items.js・採点は scoring.js・保存は flow.js
//   ・ゲーム本体（盤・ステージ・理論コース）とのつなぎは、host（app.js が渡す関数）を通す
//   ・記録: ゲームの出来事は、これまでどおり net/recorder.js が残す。調査の出来事（study_*）は、ここから足す
//       study_start / study_resume / study_phase / study_survey / study_answer / study_test / study_practical_start / study_practical / study_theory_done / study_stage / study_stage_done / study_skip
//       / study_result / study_free_start / study_free_end / study_end / study_dev_jump（?dev=1 のとき）
//   ・?dev=1 で、段階へ移るパネル（開発用）。?fresh=1 で、前回の続きを捨てる。&pid=… で、参加者番号を決める
import { STAGES, FREE_STAGE } from '../stages.js';
import { MELODY_STAGES } from '../melodies.js';
import { PHASES, THEORY_CHAPTERS, TUTORIAL_IDS, newPid, cleanPid, newState, enterPhase, closePhase, nextPhase, StudyStore } from './flow.js';
import { setItems, midItems, presentItem, judgeAnswer, BANK_VERSION } from './items.js';
import { ITEM_BANK } from './itembank.js';
import { BG_PAGES, POST_PAGES, SELF_ITEMS, OBSERVER_ITEM, SURVEY_VERSION } from './survey.js';
import { summarize } from './scoring.js';
import { practicalStage, judgePractical } from './practical.js';
import { CONSENT_VERSION, PHASE_TEXT, DECLINED, END_TEXT } from './texts.js';
import { mountDevPanel } from '../../ui/studyscreens.js';

export const SKIP_AFTER_MS = 5 * 60 * 1000;                       // チュートリアルの 1ステージに、5分いても終わらないときだけ、MENU に「このステージをとばす」を出す（詰まったときの出口）

const fmtWhen = (ms) => { const d = new Date(ms || Date.now()); return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const pickAnswers = (qs, ans) => Object.fromEntries(qs.filter((q) => ans[q.id] !== undefined).map((q) => [q.id, typeof ans[q.id] === 'string' ? ans[q.id].slice(0, 300) : ans[q.id]]));

// 成長カードの要点（記録に残す）
function compact(s) {
  return {
    pre: s.pre.correct, preOf: s.pre.total, mid: s.mid.correct, midOf: s.mid.total, post: s.post.correct, postOf: s.post.total, diff: s.diff, gain: s.gain === null ? null : Math.round(s.gain * 1000) / 1000,
    levelPre: s.level.pre, levelPost: s.level.post, clashPre: s.practical.pre ? s.practical.pre.clash : null, clashPost: s.practical.post ? s.practical.post.clash : null,
    mt: s.mt, group: s.group, sus: s.sus, minutes: s.minutes, forms: s.forms, melodies: s.melodies, bank: s.bank,
  };
}

export class StudyController {
  // mode: 'pilot' | 'main' / app: app.js の app / host: ゲーム本体とのつなぎ（showBase・startStage・openTheory・resetSave・toast・soundCheck）/ ui: StudyScreens / store: StudyStore
  constructor({ mode, app, host, ui, store = new StudyStore(), dev = false, urlPid = '', skipAfterMs = SKIP_AFTER_MS }) {
    Object.assign(this, { mode, app, host, ui, store, dev, urlPid: cleanPid(urlPid), skipAfterMs });
    this.state = null;
    this.practical = null;                // 実技の途中 { kind, melodyId, stage, t0 }
    this.stageT0 = 0;
    this.skipTimer = null;
    this.ended = false;
    this.testT0 = 0;
  }

  get phase() { return this.state ? this.state.phase : 'intro'; }
  get active() { return !!this.state && !this.ended; }
  get blind() { return !!this.practical; }                       // 実技の最中（点・ヒント・説明を出さない）
  get freePlay() { return this.phase === 'free'; }
  log(e, d = {}) { const r = this.app.recorder; if (r) r.log(e, d); }
  persist() { if (this.state) { this.state.savedAt = Date.now(); this.store.save(this.state); } }

  // ---------------------------------------------------------------- はじまり（app.js の begin から）
  start() {
    document.body.classList.add('study-on');
    this.host.showBase();
    if (this.dev) this._mountDev();
    if (new URLSearchParams(location.search).get('fresh') === '1') this.store.clear();
    const saved = this.store.load(this.mode);
    if (saved && !saved.finishedAt && saved.consent) {
      this.ui.setIdentity({ pid: saved.pid, mode: this.mode });
      this.ui.setPhase(saved.phase);
      this.ui.resume({ when: fmtWhen(saved.savedAt), pid: saved.pid, onContinue: () => this.resume(saved), onFresh: () => { this.store.clear(); this.begin(); } });
    } else this.begin();
  }

  begin() {
    this.state = null;
    this.ui.setIdentity({ pid: '', mode: this.mode });
    this.ui.setPhase('intro');
    this.ui.consent({ onAgree: () => this.agree(), onDecline: () => this.decline() });
  }

  decline() {
    this.ui.page({ title: DECLINED.title, paras: DECLINED.paras, actions: [] });
  }

  _create({ fake = false } = {}) {
    const pid = this.urlPid || newPid();
    const st = newState({ mode: this.mode, pid, dev: this.dev });
    st.consent = { at: Date.now(), ver: CONSENT_VERSION, adult: true, fake: fake ? 1 : 0 };
    this.state = st;
    this.host.resetSave();                                       // 前の人の進み具合（クリア・理論の基礎・案内の表示）を、引きつがない
    const r = this.app.recorder;
    if (r) { r.pid = pid; r.start('study'); }
    this.log('study_start', { mode: this.mode, pid, forms: st.order.forms, melodies: st.order.melodies, bank: BANK_VERSION, survey: SURVEY_VERSION, consent: CONSENT_VERSION, dev: this.dev ? 1 : 0, urlPid: this.urlPid ? 1 : 0 });
    enterPhase(st, 'intro');
    this.persist();
    this.ui.setIdentity({ pid, mode: this.mode });
    return pid;
  }

  agree() {
    const pid = this._create();
    this.ui.setPhase('intro');
    this._intro();
  }

  resume(saved) {
    this.state = saved;
    const r = this.app.recorder;
    if (r) { r.pid = saved.pid; r.start('study'); }
    this.log('study_resume', { pid: saved.pid, phase: saved.phase, mode: this.mode, forms: saved.order.forms, melodies: saved.order.melodies });
    this.ui.setIdentity({ pid: saved.pid, mode: this.mode });
    this.enter(saved.phase, { resumed: true });
  }

  // ---------------------------------------------------------------- 段階
  enter(phase, { resumed = false } = {}) {
    const st = this.state;
    if (!st) return;
    if (resumed) closePhase(st, st.savedAt || Date.now());      // 離れていたあいだは、その段階の時間に数えない
    enterPhase(st, phase);
    this.persist();
    this.ui.setPhase(phase);
    this.log('study_phase', { phase, resumed: resumed ? 1 : 0 });
    const fn = this[`_${phase}`];
    if (fn) fn.call(this);
  }
  next() { const p = nextPhase(this.state.phase); if (p) this.enter(p); }

  // 段階 intro（同意のあと・参加者番号と、音の確認のページ。同意した直後に閉じて、続きから再開したときも、ここ）
  _intro() { this.ui.numberPage({ pid: this.state.pid, onSound: () => this.host.soundCheck(), onNext: () => this.next() }); }

  // 段階のはじめの案内のページ（所要時間の目安・何をするか）。段階の名前の関数（_pre_test など）と、名前がぶつからないように _phaseIntro
  _phaseIntro(key, go) {
    const T = PHASE_TEXT[key];
    this.ui.page({ title: T.title, tag: T.tag, paras: T.paras, actions: [{ label: T.button, primary: true, id: 'st-go', onClick: go }] });
  }

  // 質問のページを、順に出す。答えは、state.surveys[key] に入る（もどっても、残っている）
  _formPages(pages, key, done, i = 0) {
    const page = pages[i], last = i + 1 >= pages.length;
    const qs = page.questions.slice();
    if (this.mode === 'pilot' && page.id === 'post3') qs.push(OBSERVER_ITEM);                    // 観察メモは、パイロットだけ（観察する人が書く）
    const store = (this.state.surveys[key] = this.state.surveys[key] || {});
    this.ui.form({
      title: page.title, intro: page.intro, credit: !!page.credit, questions: qs, answers: store,
      onBack: i > 0 ? () => this._formPages(pages, key, done, i - 1) : null,
      onSubmit: () => {
        this.persist();
        this.log('study_survey', { key, page: page.id, answers: pickAnswers(qs, store) });
        if (last) done(); else this._formPages(pages, key, done, i + 1);
      },
    });
  }

  _bg() { this._formPages(BG_PAGES, 'bg', () => this.next()); }
  _selfpre() { this._formPages([{ id: 'self1', title: 'いまの気持ち', intro: '学ぶ前の、いまの気持ちで答えてください。', questions: SELF_ITEMS }], 'selfpre', () => this.next()); }
  _selfpost() { this._formPages([{ id: 'self2', title: 'いまの気持ち', intro: '学んだあとの、いまの気持ちで答えてください。', questions: SELF_ITEMS }], 'selfpost', () => this.next()); }
  _post_survey() { this._formPages(POST_PAGES, 'post', () => this.next()); }

  // ---------------------------------------------------------------- 知識テスト（1問ずつ。答え合わせは出さない）
  _pre_test() { this._phaseIntro('pre_test', () => this._runTest('pre', setItems(this.state.order.forms[0]), 'テスト（学ぶ前）')); }
  _mid() { this._phaseIntro('mid', () => this._runTest('mid', midItems(), '短いテスト')); }
  _post_test() { this._phaseIntro('post_test', () => this._runTest('post', setItems(this.state.order.forms[1]), 'テスト（学んだあと）')); }

  _runTest(kind, items, tag) {
    const answers = this.state.answers[kind];
    const i = items.findIndex((it) => !answers[it.id]);                 // 前に答えた問題は、とばす（続きから始めたとき）
    if (i < 0) {
      const correct = items.filter((it) => answers[it.id] && answers[it.id].correct).length;
      this.log('study_test', { kind, correct, total: items.length });
      this.next();
      return;
    }
    const item = items[i], view = presentItem(item, this.state.pid), t0 = performance.now();
    this.ui.quiz({
      index: i, total: items.length, view, tag,
      onNext: (choice) => {
        const j = judgeAnswer(item, choice), ms = Math.round(performance.now() - t0);
        answers[item.id] = { choice: j.choice, correct: j.correct, ms };
        const pos = choice === null ? view.options.length : view.options.findIndex((o) => o.idx === choice);     // 画面で、何番目の選択肢か（位置のかたよりを見るため）
        this.persist();
        this.log('study_answer', { kind, id: item.id, tpl: item.tpl, ch: item.ch, level: item.level, choice: j.choice, text: j.text, correct: j.correct ? 1 : 0, pos, ms });
        this._runTest(kind, items, tag);
      },
    });
  }

  // ---------------------------------------------------------------- 実技: メロディにコードをつける（点・ヒント・説明は、出さない）
  _pre_prac() { this._phaseIntro('pre_prac', () => this._startPractical('pre', this.state.order.melodies[0])); }
  _post_prac() { this._phaseIntro('post_prac', () => this._startPractical('post', this.state.order.melodies[1])); }

  _startPractical(kind, melodyId) {
    const base = MELODY_STAGES.find((s) => s.id === melodyId);
    const stage = practicalStage(base);
    this.practical = { kind, melodyId, stage, t0: performance.now() };
    document.body.classList.add('study-blind');
    this.log('study_practical_start', { kind, melody: melodyId });
    this.host.startStage(stage, 'melody');
  }

  // 「できた！ つぎへ」（app.js の finishMelody から）。8つ全部に和音があるときだけ、受けとる
  practicalSubmit() {
    const p = this.practical;
    if (!p) return false;
    const res = judgePractical(this.app.game.board, p.stage, this.app.table);
    if (!res) { this.host.toast('1〜8番の、8つ全部に、和音を置いてください'); return false; }
    const rec = { melody: p.melodyId, ...res, ms: Math.round(performance.now() - p.t0) };
    this.state.practical[p.kind] = rec;
    this.persist();
    this.log('study_practical', { kind: p.kind, melody: rec.melody, board: rec.board, clash: rec.clash, mixed: rec.mixed, good: rec.good, perfect: rec.perfect, match: Math.round(rec.match * 1000) / 1000, verdicts: rec.verdicts, ms: rec.ms });
    this.practical = null;
    document.body.classList.remove('study-blind');
    this.host.showBase();
    this.next();
    return true;
  }

  // ---------------------------------------------------------------- 学習
  _learn_theory() { this._phaseIntro('learn_theory', () => this._openTheory()); }
  _openTheory() {
    this.ui.blank();
    this.host.openTheory({ chapters: THEORY_CHAPTERS, onFinish: () => { this.log('study_theory_done', {}); this.host.showBase(); this.next(); } });
  }

  _learn_tutorial() { this._phaseIntro('learn_tutorial', () => this._tutorialStage(this.state.tutorialIndex || 0)); }
  _tutorialStage(i) {
    const stage = STAGES.find((s) => s.id === TUTORIAL_IDS[i]);
    this.state.tutorialIndex = i;
    this.persist();
    this.stageT0 = performance.now();
    this.log('study_stage', { id: stage.id, i });
    document.body.classList.remove('study-skip-ok');
    clearTimeout(this.skipTimer);
    this.skipTimer = setTimeout(() => document.body.classList.add('study-skip-ok'), this.skipAfterMs);
    this.host.startStage(stage, 'tutorial');
  }
  stageNextLabel(stage) {
    const i = TUTORIAL_IDS.indexOf(stage.id);
    if (i + 1 >= TUTORIAL_IDS.length) return '学習をおわる ▶';
    const nx = STAGES.find((s) => s.id === TUTORIAL_IDS[i + 1]);
    return `次へ ▶ ${nx.title}`;
  }
  // ステージをクリアしたあと、「次へ」（app.js の結果の画面・つぎへのバーから）
  stageNext(stage) {
    clearTimeout(this.skipTimer); document.body.classList.remove('study-skip-ok');
    const i = TUTORIAL_IDS.indexOf(stage.id);
    this.log('study_stage_done', { id: stage.id, ms: Math.round(performance.now() - this.stageT0) });
    if (i >= 0 && i + 1 < TUTORIAL_IDS.length) this._tutorialStage(i + 1);
    else { this.host.showBase(); this.next(); }
  }
  // 詰まったとき（MENU に、5分たってから出る）
  skipStage() {
    const stage = this.app.game.stage;
    if (!stage || this.phase !== 'learn_tutorial') return;
    this.log('study_skip', { id: stage.id, ms: Math.round(performance.now() - this.stageT0) });
    this.stageNext(stage);
  }

  // ---------------------------------------------------------------- 結果・自由に遊ぶ・おわり
  _result() {
    const s = summarize(this.state);
    this.state.result = compact(s);
    this.persist();
    this.log('study_result', this.state.result);
    this.ui.result({ summary: s, mode: this.mode, onFree: () => this.next(), onEnd: () => this.enter('end') });
    this._sendStatus();
  }
  async _sendStatus() {
    this.ui.setSendStatus('sending');
    const r = this.app.recorder;
    let st = { ok: false, sink: 'none' };
    try { if (r) st = await r.studySync(); } catch (e) { /* 送れなかった（下で、そう出す） */ }
    this.ui.setSendStatus(st.ok ? 'sent' : st.sink === 'file' ? 'file' : 'unsent');
  }

  _free() {
    document.body.classList.add('study-free');
    const r = this.app.recorder;
    if (r && r.studyEndButton) r.studyEndButton(true, () => this.finishFree());
    this.log('study_free_start', {});
    this.host.startStage(FREE_STAGE, 'free');
    this.host.toast('自由に遊べます。終わったら、左下の「調査を終える」を押してください');
  }
  finishFree() {
    if (this.phase !== 'free') return;
    document.body.classList.remove('study-free');
    const r = this.app.recorder;
    if (r && r.studyEndButton) r.studyEndButton(false);
    this.log('study_free_end', {});
    this.host.showBase();
    this.enter('end');
  }

  async _end() {
    const st = this.state;
    st.finishedAt = Date.now();
    closePhase(st);
    this.ended = true;
    this.store.clear();                                          // 終わったら、途中の保存は、消す（同じ端末で、次の人が、はじめから始められる）
    document.body.classList.remove('study-free', 'study-blind', 'study-skip-ok');
    clearTimeout(this.skipTimer);
    this.log('study_end', { total: Math.round((st.finishedAt - st.startedAt) / 600) / 100 });
    const r = this.app.recorder;
    const f = this.ui.page({ title: END_TEXT.title, paras: END_TEXT.paras, actions: [] });
    const note = document.createElement('p'); note.className = 'st-note st-send'; note.id = 'st-send'; note.textContent = '記録を送っています…';
    f.card.append(note);
    let how = { sink: 'none', left: 0 };
    try { if (r) how = await r.finishStudy(); } catch (e) { how = { sink: 'error', left: 1 }; }
    note.dataset.state = how.left === 0 && (how.sink === 'cloud' || how.sink === 'bridge') ? 'sent' : 'unsent';
    note.textContent = how.left === 0 && how.sink === 'cloud' ? END_TEXT.sent : how.left === 0 && how.sink === 'bridge' ? END_TEXT.saved : END_TEXT.file;
  }

  // ---------------------------------------------------------------- 開発用（?dev=1）
  _mountDev() { mountDevPanel({ phases: PHASES, onJump: (p) => this.devJump(p), onFill: () => this.devFill(), onItems: () => this.devItems(), getPhase: () => this.phase }); }
  // 問題の一覧（正解つき）。確認のため（開発用）。「もどる」で、いまの段階の、はじめから
  devItems() {
    const back = this.phase;
    this.practical = null; clearTimeout(this.skipTimer);
    document.body.classList.remove('study-blind', 'study-free', 'study-skip-ok');
    this.host.showBase();
    this.ui.itemsPage({ bank: ITEM_BANK, onBack: () => (this.state ? this.devJump(back) : this.begin()) });
  }
  devJump(phase) {
    if (!PHASES.includes(phase)) return;
    if (!this.state) this._create({ fake: true });
    this.practical = null; clearTimeout(this.skipTimer);
    document.body.classList.remove('study-blind', 'study-free', 'study-skip-ok');
    this.host.showBase();
    this.log('study_dev_jump', { to: phase });
    this.enter(phase);
  }
  // 結果の画面などを確かめるための、デモの答え（正答は、事前 およそ 4割・事後 およそ 8割。実技のぶつかり 4 → 1）
  devFill() {
    if (!this.state) this._create({ fake: true });
    const st = this.state, forms = st.order.forms;
    const fill = (items, rate, target) => items.forEach((it, k) => { const ok = ((k * 7 + 3) % 10) / 10 < rate; target[it.id] = { choice: ok ? 0 : (k % 3 === 0 ? null : 1), correct: ok, ms: 4000 + k * 300 }; });
    fill(setItems(forms[0]), 0.4, st.answers.pre); fill(midItems(), 0.5, st.answers.mid); fill(setItems(forms[1]), 0.8, st.answers.post);
    st.practical.pre = { melody: st.order.melodies[0], board: [], clash: 4, mixed: 1, good: 1, perfect: 2, missing: 0, match: 0.55, verdicts: [], ms: 90000 };
    st.practical.post = { melody: st.order.melodies[1], board: [], clash: 1, mixed: 1, good: 2, perfect: 4, missing: 0, match: 0.85, verdicts: [], ms: 70000 };
    const bg = { M1: 5, M2: 5, M3: 2, M4: 2, M5: 1, M6: 2, M7: 1, K1: [0], K2: 1, K3: 1, K4: 1, K5: 3, C1: [0], C3: 1 };
    st.surveys.bg = bg; st.surveys.selfpre = { S1: 2, S2: 2 }; st.surveys.selfpost = { S1: 5, S2: 4 };
    st.surveys.post = { P1: 6, P2: 5, P3: 3, P4: 4, P5: 4, F1: '', F2: '', F3: '' };
    for (let i = 1; i <= 10; i++) st.surveys.post[`U${i}`] = i % 2 === 1 ? 4 : 2;
    st.phaseLog = [{ phase: 'learn_theory', t0: 0, t1: 24 * 60000 }, { phase: 'learn_tutorial', t0: 24 * 60000, t1: 36 * 60000 }];
    this.persist();
    this.log('study_dev_fill', {});
    return true;
  }
}

