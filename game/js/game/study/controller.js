// 調査モードの進行役。URL に ?study=pilot（パターン A: 観察つきのパイロット）/ ?study=main（パターン B: 前後テストの本番）があるときだけ、app.js が作る。
//   ふだんの遊びには、何も影響しない。
//   流れ（flow.js の PHASES）: 説明・同意 → 背景（+ 学ぶ前の自信）→ 操作の練習（置く・動かす・外す。点・技は出さない）→ 事前テスト: メロディにコードをつける（結果）→ 知識テスト（結果 + 答え合わせ）
//     → 学習: 理論の基礎 → 確認クイズ（結果）→ 事前テスト: コード進行をつくる（結果）→ 学習: チュートリアル 8ステージ → 自由につくる 4分
//     → 学んだあとの自信 → 事後テスト: メロディにコードをつける（結果）→ 知識テスト（結果 + 答え合わせ）→ コード進行をつくる（結果）→ 事後アンケート → 結果（成長カード）→ 自由に遊ぶ（任意）→ おわり
//   段階が変わるたびに、画面いっぱいの扉（ui.opener）を出す。テストのあいだは、画面の地が白い紙になる（2026-12-29。いま何をしているのかが、分からなかった、というご指摘）
//     順番: 「次へ」を押す → 前の画面の上に、扉がフェードイン → 画面いっぱいに出てから、後ろの画面を替える → 扉がフェードアウト（2026-12-29 の 3回目のご指摘。前は、画面が替わってから扉が出ていた）。
//     だから、段階を終える所では、前の画面を自分で片づけない（this.next({ base: true }) に任せる = 扉が覆ってから _cleanup と host.showBase）
//   ・画面の部品は ui/studyscreens.js・文は texts.js・質問は survey.js・問題は items.js・採点は scoring.js・保存は flow.js
//   ・ゲーム本体（盤・ステージ・理論コース）とのつなぎは、host（app.js が渡す関数）を通す
//   ・記録: ゲームの出来事は、これまでどおり net/recorder.js が残す。調査の出来事（study_*）は、ここから足す
//       study_start / study_resume / study_phase / study_survey / study_answer / study_test / study_test_stop / study_ops_start / study_ops / study_practical_start / study_practical
//       / study_build_start / study_build / study_compose_start / study_compose_end / study_theory_done / study_stage / study_stage_done / study_skip
//       / study_result / study_free_start / study_free_end / study_end / study_pause_info / study_opener（扉を閉じた: how = auto・tap・key / ms）/ study_dev_jump（?dev=1 のとき）
//   ・?dev=1 で、段階へ移る画面（開発用。左上でなく、上の「開発」か、MENU から開く）。?fresh=1 で、前回の続きを捨てる（途中から再開したいときは、付けない）。&pid=… で、参加者番号を決める
//   ・?composems=N&composemin=N: 自由につくる時間・終わりのボタンが押せるまでの時間（ミリ秒）を変える（テスト用）。?opener=0: 扉を出さない（テスト用）
//   ・?taskms=N: 2つの課題の時間の上限（ミリ秒）を変える（テスト用）
//   ・参加者番号: &pid= がなければ、P101 から順に、空いている番号を取る（recorder.js の claimSeat）。1枚の QR コードを全員で使っても、問題とメロディの順番が、かたよらない（flow.js の assign は、番号の 4つおきに 1周する）
import { STAGES, FREE_STAGE } from '../stages.js';
import { PHASES, THEORY_CHAPTERS, TUTORIAL_IDS, COMPOSE_MS, COMPOSE_MIN_MS, TASK_MS, TASK_WARN_MS, STUDY_REV, newPid, seatPid, cleanPid, newState, enterPhase, closePhase, nextPhase, kindOf, StudyStore } from './flow.js';
import { setItems, midItems, presentItem, judgeAnswer, testProgress, STOP_MISSES, BANK_VERSION } from './items.js';
import { ITEM_BANK } from './itembank.js';
import { BG_PAGES, POST_PAGES, SELF_ITEMS, OBSERVER_ITEM, SURVEY_VERSION } from './survey.js';
import { summarize, scoreResponses, skillMap, levelOf } from './scoring.js';
import { practicalStage, judgePractical } from './practical.js';
import { buildStage, judgeBuild } from './build.js';
import { opsStage, OpsTracker } from './ops.js';
import { CONSENT_VERSION, PHASE_TEXT, PHASE_LABEL, PHASE_WHERE, NUMBER_PAGE, DECLINED, END_TEXT, COMPOSE_TEXT, OPS_TEXT, TASK_TEXT } from './texts.js';

export const SKIP_AFTER_MS = 5 * 60 * 1000;                       // チュートリアルの 1ステージに、5分いても終わらないときだけ、MENU に「むずかしいので このステージをとばす」を出す（詰まったときの出口）

const fmtWhen = (ms) => { const d = new Date(ms || Date.now()); return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const pickAnswers = (qs, ans) => Object.fromEntries(qs.filter((q) => ans[q.id] !== undefined).map((q) => [q.id, typeof ans[q.id] === 'string' ? ans[q.id].slice(0, 300) : ans[q.id]]));
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const leftText = (ms) => (ms > 0 && ms % 60000 === 0 ? `${ms / 60000}分` : mmss(ms));          // 「3分」

// 自由につくる時間のステージ（フリープレイと同じ。案内の巡回・自作コードの道具は出さない）
export const composeStage = () => ({ ...FREE_STAGE, id: 'sf-compose', title: COMPOSE_TEXT.title, sub: '', goalText: COMPOSE_TEXT.note, bpm: 100, noTour: true });

// 成長カードの要点（記録に残す）
function compact(s) {
  const p = s.practical, b = s.build, c = s.compose;
  return {
    pre: s.pre.correct, preOf: s.pre.total, mid: s.mid.correct, midOf: s.mid.total, post: s.post.correct, postOf: s.post.total, diff: s.diff, gain: s.gain === null ? null : Math.round(s.gain * 1000) / 1000,
    levelPre: s.level.pre, levelPost: s.level.post, fitPre: p.fitPre ? p.fitPre.fit : null, fitPost: p.fitPost ? p.fitPost.fit : null, pracScorePre: p.fitPre ? p.fitPre.score : null, pracScorePost: p.fitPost ? p.fitPost.score : null,
    clashPre: p.pre ? p.pre.clash : null, clashPost: p.post ? p.post.clash : null,
    naturalPre: p.fitPre ? p.fitPre.natural : null, naturalPost: p.fitPost ? p.fitPost.natural : null,
    buildPre: b.scorePre, buildPost: b.scorePost, composePeak: c ? c.peak : null, composeMs: c ? c.ms : null,
    preReached: s.tests.pre ? s.tests.pre.reached : null, postReached: s.tests.post ? s.tests.post.reached : null,
    mt: s.mt, group: s.group, minutes: s.minutes, forms: s.forms, melodies: s.melodies, bank: s.bank,
  };
}

export class StudyController {
  // mode: 'pilot' | 'main' / app: app.js の app / host: ゲーム本体とのつなぎ（showBase・startStage・openTheory・resetSave・toast・soundCheck・art・recStatus・setKey・composeBar）/ ui: StudyScreens / store: StudyStore
  constructor({ mode, app, host, ui, store = new StudyStore(), dev = false, urlPid = '', openers = true, skipAfterMs = SKIP_AFTER_MS, composeMs = COMPOSE_MS, composeMinMs = COMPOSE_MIN_MS, taskMs = TASK_MS }) {
    Object.assign(this, { mode, app, host, ui, store, dev, urlPid: cleanPid(urlPid), openers, skipAfterMs, composeMs, composeMinMs, taskMs });
    this.state = null;
    this.practical = null;                // メロディの課題の途中 { kind, melodyId, stage, t0 }
    this.building = null;                 // コード進行をつくる課題の途中 { kind, stage, t0 }
    this.ops = null;                      // 操作の練習の途中 { stage, tracker }（置く・動かす・外す を数える）
    this.composing = null;                // 自由につくる時間の途中 { t0 }
    this.composeTimer = null;
    this.task = null; this.taskTimer = null;          // 課題の残り時間 { left, last, warned, onEnd }
    this.stageT0 = 0;
    this.skipTimer = null;
    this.ended = false;
    this._agreeing = false;               // 「協力する」を押して、参加者番号を取っている途中
  }

  get phase() { return this.state ? this.state.phase : 'intro'; }
  get active() { return !!this.state && !this.ended; }
  get blind() { return !!(this.practical || this.building || this.ops); }           // 課題・操作の練習の最中（点・ヒント・説明を出さない）
  get freePlay() { return this.phase === 'free'; }
  log(e, d = {}) { const r = this.app.recorder; if (r) r.log(e, d); }
  persist() { if (this.state) { this.state.savedAt = Date.now(); this.store.save(this.state); } }

  // 課題・自由につくる時間・チュートリアルの途中のしかけを、ぜんぶ片づける（段階を変えるとき・開発用に移るとき）
  _cleanup() {
    this.practical = null; this.building = null; this.composing = null;
    if (this.ops) { this.ops.tracker.detach(); this.ops = null; }
    this._taskStop();
    clearTimeout(this.skipTimer); clearInterval(this.composeTimer); this.composeTimer = null;
    document.body.classList.remove('study-blind', 'study-free', 'study-skip-ok', 'study-compose');
    if (this.host.composeBar) this.host.composeBar.hide();
  }

  // ---------------------------------------------------------------- はじまり（app.js の begin から）
  start() {
    document.body.classList.add('study-on');
    if (this.dev) document.body.classList.add('study-dev');
    this.ui.setHooks({
      art: (spec) => (this.host.art ? this.host.art(spec) : null),
      playKey: (m) => { if (this.host.playKey) this.host.playKey(m); },
      recStatus: () => (this.host.recStatus ? this.host.recStatus() : { sink: 'file' }),
      setKey: (k) => (this.host.setKey ? this.host.setKey(k) : Promise.resolve('file')),
      onPause: () => this.openPauseInfo(),
      onDev: () => this.openDev(),
    });
    this.ui.setDev(this.dev);
    this.host.showBase();
    if (new URLSearchParams(location.search).get('fresh') === '1') this.store.clear();
    const saved = this.store.load(this.mode);
    if (saved && !saved.finishedAt && saved.consent) {
      const other = this.urlPid && this.urlPid !== saved.pid ? this.urlPid : '';     // リンクの番号とちがう = 同じ端末を使った、前の人の続き。すすめるのは「新しく始める」（前の人の番号で記録しない・前の人の結果を見せない）
      this.ui.setIdentity({ pid: '', mode: this.mode });                             // どちらかを選ぶまでは、上のバーに番号と「記録中」を出さない（まだ記録していない。番号は、ページの中に出る）
      this.ui.setPhase(other ? 'intro' : saved.phase);
      const done = !other && ['result', 'free', 'end'].includes(saved.phase);       // 前の人が、最後の質問まで終えて、結果の画面のまま閉じた（同じ端末で、次の人が始める）
      this.ui.resume({ when: fmtWhen(saved.savedAt), label: PHASE_LABEL[saved.phase] || '', pid: saved.pid, other, done, onContinue: () => this.resume(saved), onFresh: () => { this.store.clear(); this.begin(); } });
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

  _create({ fake = false, seat = null } = {}) {
    const pid = this.urlPid || (seat ? seatPid(seat) : newPid());
    const st = newState({ mode: this.mode, pid, dev: this.dev });
    st.consent = { at: Date.now(), ver: CONSENT_VERSION, adult: true, quiet: true, fake: fake ? 1 : 0 };          // quiet: 「静かな場所にいて、音を出せます」に印を付けた（2026-12-31 から）
    this.state = st;
    this.host.resetSave();                                       // 前の人の進み具合（クリア・理論の基礎・案内の表示）を、引きつがない
    const r = this.app.recorder;
    if (r) { r.pid = pid; r.start('study'); }
    this.log('study_start', { mode: this.mode, pid, forms: st.order.forms, melodies: st.order.melodies, bank: BANK_VERSION, survey: SURVEY_VERSION, consent: CONSENT_VERSION, rev: STUDY_REV, taskMs: this.taskMs, dev: this.dev ? 1 : 0, urlPid: this.urlPid ? 1 : 0, seat: seat || 0 });
    enterPhase(st, 'intro');
    this.persist();
    this.ui.setIdentity({ pid, mode: this.mode });
    return pid;
  }

  // 「協力する」を押した。リンクに番号がなければ、順番の番号を取ってから始める（つながらないときは、ばらばらの 4けたの番号。何秒かかかることがあるので、そのあいだは、ボタンの文を変える）
  async agree() {
    if (this._agreeing || this.state) return;
    this._agreeing = true;
    let seat = null;
    const r = this.app.recorder;
    if (!this.urlPid && !this.dev && r && r.claimSeat) {
      this.ui.setBusy('st-agree', NUMBER_PAGE.claiming);
      try { seat = await r.claimSeat(); } catch (e) { seat = null; }
    }
    this._agreeing = false;
    if (this.state) return;
    this._create({ seat });
    this.ui.setPhase('intro');
    this._intro();
  }

  resume(saved) {
    this.state = saved;
    if (!saved.tests) saved.tests = {};
    if (!saved.build) saved.build = {};
    if (saved.ops === undefined) saved.ops = null;                   // 操作の練習を足す前の保存（2026-12-23 の 5回目より前）
    const r = this.app.recorder;
    if (r) { r.pid = saved.pid; r.start('study'); }
    this.log('study_resume', { pid: saved.pid, phase: saved.phase, mode: this.mode, forms: saved.order.forms, melodies: saved.order.melodies });
    this.ui.setIdentity({ pid: saved.pid, mode: this.mode });
    this.enter(saved.phase, { resumed: true });
  }

  // ---------------------------------------------------------------- 段階
  // base: 前の画面がゲーム・理論の基礎だった（調査の画面に戻す）。段階の記録と保存は、押したときにすぐ・画面を替えるのは、扉が画面いっぱいに出てから
  enter(phase, { resumed = false, base = false } = {}) {
    const st = this.state;
    if (!st) return;
    if (resumed) closePhase(st, st.savedAt || Date.now());      // 離れていたあいだは、その段階の時間に数えない
    enterPhase(st, phase);
    this.persist();
    this.log('study_phase', { phase, resumed: resumed ? 1 : 0 });
    const turn = this._turn = (this._turn || 0) + 1;
    const show = () => {
      if (turn !== this._turn) return;                             // 扉が覆う前に、また別の段階へ移った（開発用）
      if (base) { this._cleanup(); this.host.showBase(); }
      this.ui.setPhase(phase);
      const fn = this[`_${phase}`];
      if (fn) fn.call(this);
    };
    const T = PHASE_TEXT[phase], kind = kindOf(phase);
    if (!T || !this.openers) { this.ui.closeOpener(); show(); return; }
    this.ui.opener({ kind, big: T.big, n: T.n, title: kind === 'ask' ? '' : T.title, line: T.line, onCovered: show, onClose: (how, ms) => this.log('study_opener', { phase, how, ms }) });          // アンケートの扉は「アンケート」と1行だけ
  }
  next(opts = {}) { const p = nextPhase(this.state.phase); if (p) this.enter(p, opts); }

  // 段階 intro（同意のあと・参加者番号と、音の確認のページ。同意した直後に閉じて、続きから再開したときも、ここ）
  _intro() { this.ui.numberPage({ pid: this.state.pid, onSound: () => { const ok = this.host.soundCheck(); this.log('study_sound', { ok: ok ? 1 : 0 }); return ok; }, onNext: () => this.next() }); }

  // 段階のはじめの案内のページ（所要時間の目安・何をするか・見本の図）。段階の名前の関数（_pre_test など）と、名前がぶつからないように _phaseIntro
  _phaseIntro(key, go) {
    const T = PHASE_TEXT[key];
    this.ui.page({ title: T.title, time: T.time, line: T.line, paras: T.paras, extra: T.art ? [this.ui.illustration(T.art, T.steps)] : [], actions: [{ label: T.button, primary: true, id: 'st-go', onClick: go }] });
  }

  // 質問のページを、順に出す。答えは、state.surveys[key] に入る（もどっても、残っている）
  _formPages(pages, key, done, i = 0) {
    const page = pages[i], last = i + 1 >= pages.length;
    const qs = page.questions.slice();
    if (this.mode === 'pilot' && page.id === 'post1') qs.push(OBSERVER_ITEM);                    // 観察メモは、パイロットだけ（観察する人が書く）
    const store = (this.state.surveys[key] = this.state.surveys[key] || {});
    this.ui.form({
      title: page.title, tag: page.tag || '', intro: page.intro, credit: !!page.credit, questions: qs, answers: store,
      onBack: i > 0 ? () => this._formPages(pages, key, done, i - 1) : null,
      onSubmit: () => {
        this.persist();
        this.log('study_survey', { key, page: page.id, answers: pickAnswers(qs, store) });
        if (last) done(); else this._formPages(pages, key, done, i + 1);
      },
    });
  }

  _bg() { this._formPages(BG_PAGES, 'bg', () => this.next()); }
  _selfpost() { this._formPages([{ id: 'self2', title: PHASE_TEXT.selfpost.title, intro: '学んだ後の今の気持ちで答えてください。この後に最後のテスト（事後テスト）があります。', questions: SELF_ITEMS }], 'selfpost', () => this.next()); }
  _post_survey() { this._formPages(POST_PAGES, 'post', () => this.next()); }

  // ---------------------------------------------------------------- 知識テスト（1問ずつ。答えは、問題のあいだには出さない。終わったあとに、結果の画面）
  //   やさしい → むずかしいの順・つづけて 4問、正解できなかったら終わり・「むずかしいので ここでテストを終わる」で、いつでも終われる（事前・事後）。学習の途中の確認クイズは、4問ぜんぶ
  _testItems(kind) { return kind === 'mid' ? midItems() : setItems(this.state.order.forms[kind === 'pre' ? 0 : 1]); }
  _testTag(kind) { return PHASE_TEXT[kind === 'mid' ? 'mid' : `${kind}_test`].title; }          // 「知識テスト」「確認クイズ」（事前か事後かは、上の札に出ている）
  _pre_test() { this._testStart('pre'); }
  _mid() { this._testStart('mid'); }
  _post_test() { this._testStart('post'); }
  _testStart(kind) {
    const items = this._testItems(kind), rule = kind !== 'mid';
    const p = testProgress(items, this.state.answers[kind], !!(this.state.tests[kind] && this.state.tests[kind].stopped === 'user'), rule ? STOP_MISSES : 0);
    if (p.index < 0) { this._testDone(kind, items, p); return; }            // 続きから再開したとき、もう終わっていたら、結果の画面へ
    this._phaseIntro(kind === 'pre' ? 'pre_test' : kind === 'mid' ? 'mid' : 'post_test', () => this._runTest(kind, items));
  }

  _runTest(kind, items) {
    const st = this.state, answers = st.answers[kind], rule = kind !== 'mid';
    const meta = (st.tests[kind] = st.tests[kind] || { stopped: null, reached: 0 });
    const p = testProgress(items, answers, meta.stopped === 'user', rule ? STOP_MISSES : 0);
    if (p.index < 0) { this._testDone(kind, items, p); return; }
    const i = p.index, item = items[i], view = presentItem(item, st.pid), t0 = performance.now();
    this.ui.quiz({
      index: i, total: items.length, view, tag: this._testTag(kind),
      onStop: rule ? () => { meta.stopped = 'user'; this.persist(); this.log('study_test_stop', { kind, at: i }); this._runTest(kind, items); } : null,
      onNext: (choice, { keys = 0 } = {}) => {
        const j = judgeAnswer(item, choice), ms = Math.round(performance.now() - t0);
        answers[item.id] = { choice: j.choice, correct: j.correct, ms };
        const pos = choice === null ? view.options.length : view.options.findIndex((o) => o.idx === choice);     // 画面で、何番目の選択肢か（位置のかたよりを見るため）
        this.persist();
        this.log('study_answer', { kind, id: item.id, tpl: item.tpl, ch: item.ch, lv: item.lv, choice: j.choice, text: j.text, correct: j.correct ? 1 : 0, pos, ms, keys });
        this._runTest(kind, items);
      },
    });
  }

  // テストが終わった（4問つづけて正解できなかった・「むずかしいので ここでテストを終わる」・最後まで）。結果の画面を出して、つぎへ
  _testDone(kind, items, p) {
    const st = this.state, meta = (st.tests[kind] = st.tests[kind] || { stopped: null, reached: 0 });
    const sc = scoreResponses(st.answers[kind], items);
    meta.stopped = p.stopped === 'done' ? null : p.stopped; meta.reached = p.reached;
    if (!meta.logged) { meta.logged = true; this.log('study_test', { kind, correct: sc.correct, total: items.length, answered: sc.answered, stop: p.stopped, reached: p.reached }); }
    this.persist();
    this.ui.testResult({
      kind, score: sc, items, answers: st.answers[kind], map: skillMap(sc), grade: kind === 'mid' ? null : levelOf(sc.correct, sc.total), stopped: p.stopped,
      compare: kind === 'post' ? (() => { const pre = scoreResponses(st.answers.pre, setItems(st.order.forms[0])); return { correct: pre.correct, total: pre.total, grade: levelOf(pre.correct, pre.total), map: skillMap(pre) }; })() : null,
      reveal: true,                                              // 答え合わせ（正解と理由）。2026-12-23: 事前のテストのあとも出す（ご了承）。事前のテストは、事前の課題のあとに受けるので、課題には影響しない
      onNext: () => this.next(),
    });
  }

  // ---------------------------------------------------------------- 操作の練習（事前テストの前。駒を置く 3つ・動かす 1回・外す 1回。技・点・ヒント・正解は出さない。約 2分）
  //   ご決定（2026-12-23）: コード進行を作る課題の位置は、案 C（操作の練習を、事前テストの前に足す）。操作が分からないせいで、事前テストの点が低くならないように
  _pre_ops() {
    if (this.state.ops) { this.next(); return; }                                           // 続きから再開したとき、もう終わっていたら、先へ
    this._phaseIntro('pre_ops', () => this._startOps());
  }
  _startOps() {
    this._cleanup();
    const stage = opsStage({ goalText: OPS_TEXT.goal });
    const tracker = new OpsTracker({ onChange: (snap) => { if (this.ops && this.host.opsProgress) this.host.opsProgress(snap); } });
    this.ops = { stage, tracker };
    document.body.classList.add('study-blind');
    this.log('study_ops_start', {});
    this.host.startStage(stage, 'build');
    tracker.attach(this.app.game);                                    // 盤を読み込んだあとにつなぐ（読み込みのときの盤の変化は、数えない）
    this.host.caption(PHASE_WHERE.pre_ops);
    if (this.host.opsProgress) this.host.opsProgress(tracker.snapshot());
  }
  // 「できた！ つぎへ」（complete。3つの手順がそろったとき）・「練習をここで終わる」（!complete）。app.js の finishBuild から
  opsSubmit(complete) {
    const o = this.ops;
    if (!o) return false;
    if (complete && !o.tracker.done) return false;                    // 手順がそろうまでは、受けとらない（ボタンも、押せない）
    if (this.state.ops) return false;                                  // もう受けとった（扉が覆うまでの、2回目の押し）
    const rec = o.tracker.record({ complete });
    this.state.ops = rec;
    this.persist();
    this.log('study_ops', rec);
    o.tracker.detach();
    this.next({ base: true });
    return true;
  }

  // ---------------------------------------------------------------- 課題の時間の上限（10分。事前と事後で同じ）。残り時間は、上の帯に出す。残り1分で知らせて、0 になったら、そこまでの盤で終わる
  //   数えるのは、課題の画面が見えているあいだだけ（メニューを開いている・ほかのアプリへ移っている・パソコンが閉じているあいだは、止まる）
  _taskStart(onEnd) {
    this._taskStop();
    this.task = { left: this.taskMs, last: performance.now(), warned: this.taskMs <= TASK_WARN_MS, onEnd };
    this._taskShow();
    this.taskTimer = setInterval(() => this._taskTick(), 250);
  }
  _taskStop() { clearInterval(this.taskTimer); this.taskTimer = null; this.task = null; }
  _taskShow() { const t = this.task; if (t && this.host.taskTime) this.host.taskTime(TASK_TEXT.left(mmss(Math.max(0, t.left))), t.left <= TASK_WARN_MS); }
  _taskTick() {
    const t = this.task; if (!t) return;
    const now = performance.now(), dt = Math.min(1000, now - t.last); t.last = now;
    if (this.app.state !== 'play' || document.hidden) return;
    t.left -= dt;
    if (t.left <= 0) { this._taskStop(); this.host.toast(TASK_TEXT.over); t.onEnd(); return; }
    this._taskShow();
    if (!t.warned && t.left <= TASK_WARN_MS) { t.warned = true; this.host.toast(TASK_TEXT.warn); }
  }

  // ---------------------------------------------------------------- 課題 1: コード進行をつくる（置いている最中は、点・ヒント・説明は出さない。置いたあとに、結果）
  _pre_build() { this._buildStart('pre'); }
  _post_build() { this._buildStart('post'); }
  _buildStart(kind) {
    if (this.state.build[kind]) { this._buildResult(kind); return; }                  // 続きから再開したとき、もう終わっていたら、結果の画面へ
    this._phaseIntro(kind === 'pre' ? 'pre_build' : 'post_build', () => this._startBuild(kind));
  }
  _startBuild(kind) {
    const stage = buildStage();
    this.building = { kind, stage, t0: performance.now() };
    document.body.classList.add('study-blind');
    this.log('study_build_start', { kind });
    this.host.startStage(stage, 'build');
    this.host.caption(PHASE_WHERE[kind === 'pre' ? 'pre_build' : 'post_build']);          // 左上の見出しの札: いま何の時間か
    this._taskStart(() => this.buildSubmit(false, { timeup: true }));
  }
  // 「できた！ つぎへ」（complete）・「むずかしいので この課題を終わる」（!complete。そこまでの盤を採点する）。app.js の finishBuild から
  buildSubmit(complete, { timeup = false } = {}) {
    const b = this.building;
    if (!b) return false;
    const res = judgeBuild(this.app.game.board, this.app.table, { slotsPerBar: this.app.game.slotsPerBar });
    if (complete && res.placed < 8) { this.host.toast('1〜8番の、8つ全部に駒を置いてください'); return false; }
    this._taskStop();
    const rec = { ...res, complete: complete ? 1 : 0, timeup: timeup ? 1 : 0, ms: Math.round(performance.now() - b.t0) };
    this.state.build[b.kind] = rec;
    this.persist();
    this.log('study_build', { kind: b.kind, board: rec.board, placed: rec.placed, score: rec.score, kinds: rec.kinds, techs: rec.techs, complete: rec.complete, timeup: rec.timeup, ms: rec.ms });
    this.building = null;
    document.body.classList.remove('study-blind');
    this.host.showBase();
    this._buildResult(b.kind);
    return true;
  }
  _buildResult(kind) {
    const rec = this.state.build[kind];
    this.ui.buildResult({ kind, rec, before: kind === 'post' ? this.state.build.pre || null : null, onNext: () => this.next() });
  }

  // ---------------------------------------------------------------- 課題 2: メロディにコードをつける（置いている最中は、点・ヒント・説明は、出さない。置いたあとに、結果）
  _pre_prac() { this._pracStart('pre', 'pre_prac', this.state.order.melodies[0]); }
  _post_prac() { this._pracStart('post', 'post_prac', this.state.order.melodies[1]); }
  _pracStart(kind, key, melodyId) {
    if (this.state.practical[kind]) { this._practicalResult(kind); return; }            // 続きから再開したとき、もう終わっていたら、結果の画面へ
    this._phaseIntro(key, () => this._startPractical(kind, melodyId));
  }

  _startPractical(kind, melodyId) {
    const stage = practicalStage(melodyId);
    this.practical = { kind, melodyId, stage, t0: performance.now() };
    document.body.classList.add('study-blind');
    this.log('study_practical_start', { kind, melody: melodyId });
    this.host.startStage(stage, 'melody');
    this.host.caption(PHASE_WHERE[kind === 'pre' ? 'pre_prac' : 'post_prac']);
    this._taskStart(() => this.practicalSubmit({ timeup: true }));
  }

  // 「できた！ つぎへ」（app.js の finishMelody から）。8つ全部に和音があるときだけ、受けとる。timeup: 時間が来た（空きがあっても、そこまでの駒で数える）
  practicalSubmit({ timeup = false } = {}) {
    const p = this.practical;
    if (!p) return false;
    const res = judgePractical(this.app.game.board, p.stage, this.app.table, { partial: timeup });
    if (!res) { this.host.toast('1〜8番の、8つ全部に和音を置いてください'); return false; }
    this._taskStop();
    const rec = { melody: p.melodyId, ...res, timeup: timeup ? 1 : 0, ms: Math.round(performance.now() - p.t0) };
    this.state.practical[p.kind] = rec;
    this.persist();
    this.log('study_practical', { kind: p.kind, melody: rec.melody, metric: rec.metric, board: rec.board, clash: rec.clash, good: rec.good, perfect: rec.perfect, fit: rec.fit, held: rec.held, verdicts: rec.verdicts, techs: rec.techs, score: rec.score, placed: rec.placed, timeup: rec.timeup, ms: rec.ms });
    this.practical = null;
    document.body.classList.remove('study-blind');
    this.host.showBase();
    this._practicalResult(p.kind);
    return true;
  }
  _practicalResult(kind) {
    const rec = this.state.practical[kind];
    this.ui.practicalResult({ kind, rec, before: kind === 'post' ? this.state.practical.pre || null : null, onNext: () => this.next() });
  }

  // ---------------------------------------------------------------- 学習
  _learn_theory() { this._phaseIntro('learn_theory', () => this._openTheory()); }
  _openTheory() {
    this.ui.blank();
    this.host.openTheory({ chapters: THEORY_CHAPTERS, label: PHASE_WHERE.learn_theory, onFinish: () => { this.log('study_theory_done', {}); this.next({ base: true }); }, onPause: () => this.openPauseInfo(), onDev: this.dev ? () => this.openDev() : null });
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
    this.host.caption(PHASE_WHERE.learn_tutorial, this.stageLabel(stage));
  }
  // 「ステージ 1/8」。調査では、8つのうちの何番目か（ゲームの番号は 0 から始まるので、そのまま出すと「1/8」と「ステージ 0」が並ぶ）。説明のスライドの題にも使う（app.js）
  stageLabel(stage) { const i = TUTORIAL_IDS.indexOf(stage && stage.id); return i < 0 ? '' : `ステージ ${i + 1}/${TUTORIAL_IDS.length}`; }
  stageNextLabel(stage) {
    const i = TUTORIAL_IDS.indexOf(stage.id);
    if (i + 1 >= TUTORIAL_IDS.length) return `次へ ▶ ${PHASE_TEXT.free_compose.title}`;
    const nx = STAGES.find((s) => s.id === TUTORIAL_IDS[i + 1]);
    return `次へ ▶ ${nx.title}`;
  }
  // ステージをクリアしたあと、「次へ」（app.js の結果の画面・つぎへのバーから）
  stageNext(stage) {
    clearTimeout(this.skipTimer); document.body.classList.remove('study-skip-ok');
    const i = TUTORIAL_IDS.indexOf(stage.id);
    this.log('study_stage_done', { id: stage.id, ms: Math.round(performance.now() - this.stageT0) });
    if (i >= 0 && i + 1 < TUTORIAL_IDS.length) this._tutorialStage(i + 1);
    else this.next({ base: true });
  }
  // 詰まったとき（MENU に、5分たってから出る）
  skipStage() {
    const stage = this.app.game.stage;
    if (!stage || this.phase !== 'learn_tutorial') return;
    this.log('study_skip', { id: stage.id, ms: Math.round(performance.now() - this.stageT0) });
    this.stageNext(stage);
  }

  // ---------------------------------------------------------------- 学習の3つめ: 自由につくる（4分。習った技を、自由に試す）
  //   終わりのボタンは、残り3分から押せる（2026-12-29 のご指定）。それまでは、ボタンに「残り3分から終われます」と出す。時間が来ても、止めない（きりのよいところで、押してもらう）。記録だけ（伸びの測定には使わない）
  _free_compose() { this._phaseIntro('free_compose', () => this._startCompose()); }
  _startCompose() {
    this._cleanup();
    this.composing = { t0: performance.now() };
    document.body.classList.add('study-compose');
    this.log('study_compose_start', {});
    this.host.startStage(composeStage(), 'free');
    this.host.caption(PHASE_WHERE.free_compose);
    const bar = this.host.composeBar;
    if (bar) { bar.show({ title: COMPOSE_TEXT.bar, note: `${COMPOSE_TEXT.remain} ${mmss(this.composeMs)}`, nextLabel: COMPOSE_TEXT.wait(leftText(this.composeMs - this.composeMinMs)) }); bar.next(false); }
    this.composeTimer = setInterval(() => this._composeTick(), 500);
  }
  _composeTick() {
    const c = this.composing, bar = this.host.composeBar;
    if (!c || !bar) return;
    const el = performance.now() - c.t0;
    bar.note(el < this.composeMs ? `${COMPOSE_TEXT.remain} ${mmss(this.composeMs - el)}` : COMPOSE_TEXT.over);
    if (el >= this.composeMinMs && !c.open) { c.open = true; bar.label(COMPOSE_TEXT.next); bar.next(true); }
  }
  // 「この時間を終わる」（app.js の、下のバーから）
  composeNext() {
    const c = this.composing;
    if (!c || c.done) return;
    c.done = true;                                                     // 扉が覆うまでの、2回目の押しは数えない
    clearInterval(this.composeTimer); this.composeTimer = null;
    const g = this.app.game, t = this.app.table;
    const ms = Math.round(performance.now() - c.t0);
    const board = g.board.map((id) => { if (id === null || id === undefined) return ''; const ch = t.byId(id); return ch ? ch.name : `#${id}`; });
    const rec = { ms, peak: g.peak || 0, final: g.analysis && g.analysis.score ? g.analysis.score.total : 0, placed: g.placedTotal || 0, tricks: g.sessionTricks ? g.sessionTricks.size : 0, board };
    this.state.compose = rec;
    this.persist();
    this.log('study_compose_end', rec);
    this.next({ base: true });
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
    this.log('study_free_start', {});
    this.host.startStage(FREE_STAGE, 'free');
    this.host.caption(PHASE_WHERE.free);
    const bar = this.host.composeBar;
    if (bar) { bar.show({ kind: 'study-free', title: '自由に遊ぶ時間', note: '好きなときに終われます', nextLabel: '調査を終わる' }); bar.next(true); }
    this.host.toast('自由に遊べます。終わったら「調査を終わる」を押してください');
  }
  finishFree() {
    if (this.phase !== 'free') return;
    document.body.classList.remove('study-free');
    if (this.host.composeBar) this.host.composeBar.hide();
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
    this._cleanup();
    this.log('study_end', { total: Math.round((st.finishedAt - st.startedAt) / 600) / 100 });
    const r = this.app.recorder;
    const f = this.ui.page({ title: END_TEXT.title, paras: END_TEXT.paras, actions: [] });
    const note = document.createElement('p'); note.className = 'st-note st-send'; note.id = 'st-send'; note.textContent = '記録を送っています…';
    f.side.append(note);
    let how = { sink: 'none', left: 0 };
    try { if (r) how = await r.finishStudy(); } catch (e) { how = { sink: 'error', left: 1 }; }
    note.dataset.state = how.left === 0 && (how.sink === 'cloud' || how.sink === 'bridge') ? 'sent' : 'unsent';
    note.textContent = how.left === 0 && how.sink === 'cloud' ? END_TEXT.sent : how.left === 0 && how.sink === 'bridge' ? END_TEXT.saved : END_TEXT.file;
    if (note.dataset.state === 'unsent' && r) {                    // 自動の保存を断った・出なかったときも、もう一度保存できるように（文は「保存してください」なのに、押すものがなかった。2026-12-29）
      const b = document.createElement('button'); b.type = 'button'; b.className = 'st-btn'; b.id = 'st-save'; b.textContent = END_TEXT.saveBtn;
      b.addEventListener('click', () => r.save()); note.after(b);
    }
  }

  // ---------------------------------------------------------------- 中断のしかた（画面の上の「中断のしかた」・MENU・理論の画面から）。進み具合は、そのつど、保存している。この画面は、説明だけ
  openPauseInfo() {
    this.persist();
    this.log('study_pause_info', { phase: this.phase });
    this.ui.pauseNotice();
  }

  // ---------------------------------------------------------------- 開発用（?dev=1）
  openDev() {
    this.ui.devDialog({ phases: PHASES, onJump: (p) => this.devJump(p), onFill: () => this.devFill(), onItems: () => this.devItems(), getPhase: () => this.phase });
  }
  // 問題の一覧（正解つき）。確認のため（開発用）。「もどる」で、いまの段階の、はじめから
  devItems() {
    const back = this.phase;
    this._cleanup();
    this.host.showBase();
    this.ui.itemsPage({ bank: ITEM_BANK, onBack: () => (this.state ? this.devJump(back) : this.begin()) });
  }
  devJump(phase) {
    if (!PHASES.includes(phase)) return;
    if (!this.state) this._create({ fake: true });
    if (phase === 'pre_ops') this.state.ops = null;                 // 開発用: 操作の練習を、もう一度できるように（終わっていると、そのまま次へ進むため）
    this.log('study_dev_jump', { to: phase });
    this.enter(phase, { base: true });
  }
  // 結果の画面などを確かめるための、デモの答え（正答は、事前 およそ 4割・事後 およそ 8割。実技の合った場所 3 → 6）
  devFill() {
    if (!this.state) this._create({ fake: true });
    const st = this.state, forms = st.order.forms;
    const fill = (items, n, target) => items.forEach((it, k) => { const ok = k < n; target[it.id] = { choice: ok ? 0 : (k % 3 === 0 ? null : 1), correct: ok, ms: 4000 + k * 300 }; });
    const pre = setItems(forms[0]), post = setItems(forms[1]);
    fill(pre.slice(0, 8), 4, st.answers.pre); fill(midItems(), 2, st.answers.mid); fill(post, 9, st.answers.post);
    st.tests = { pre: { stopped: 'rule', reached: 8, logged: true }, mid: { stopped: null, reached: 4, logged: true }, post: { stopped: null, reached: 12, logged: true } };
    const pr = (melody, fit, held, score, verdicts) => ({ melody, metric: 'judge-v1', board: ['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅰ'], techs: ['ドミナントモーション', 'Ⅴ-Ⅰ終止'], score, clash: 8 - fit, mixed: 0, good: Math.min(2, fit), perfect: Math.max(0, fit - 2), missing: 0, fit, fitOf: 8, held, notedSteps: 8, verdicts, ms: 90000 });          // 本物の記録（practical.js の judgePractical）と同じ項目
    st.practical.pre = pr(st.order.melodies[0], 3, 3, 180, ['bad', 'good', 'perfect', 'bad', 'bad', 'good', 'perfect', 'bad']);
    st.practical.post = pr(st.order.melodies[1], 7, 6, 520, ['perfect', 'good', 'perfect', 'good', 'perfect', 'perfect', 'good', 'bad']);
    st.build.pre = { board: ['Ⅰ', 'Ⅴ', 'Ⅳ', 'Ⅲ7', 'Ⅵm', 'Ⅱm', 'Ⅳ', 'Ⅰ'], placed: 8, score: 120, kinds: 1, techs: ['ドミナントモーション'], complete: 1, ms: 120000 };
    st.build.post = { board: ['Ⅰ', 'Ⅵm', 'Ⅱm7', 'Ⅴ7', 'ⅠM7', 'ⅣM7', 'Ⅴ7', 'ⅠM7'], placed: 8, score: 640, kinds: 4, techs: ['ツーファイブワン', 'Ⅴ-Ⅰ終止', 'ドミナントモーション', '弱進行'], complete: 1, ms: 90000 };
    st.ops = { complete: 1, ms: 95000, place: 5, move: 2, remove: 1, firstPlace: 8000, firstMove: 41000, firstRemove: 70000 };
    st.compose = { ms: 240000, peak: 640, final: 520, placed: 31, tricks: 5, board: ['Ⅰ', 'Ⅵm', 'ⅣM7', 'Ⅴ7', 'Ⅰ', 'Ⅳ', 'Ⅴ7', 'Ⅰ'] };
    st.surveys.bg = { M1: 5, M2: 5, M3: 2, M4: 2, M5: 1, M6: 2, M7: 1, K2: 1, K3: 1, K5: 3, S1: 2, S2: 2 };
    st.surveys.selfpost = { S1: 5, S2: 4 };
    st.surveys.post = { P1: 6, P3: 3, P4: 4, P5: 4, F1: '', F2: '' };
    st.phaseLog = [{ phase: 'learn_theory', t0: 0, t1: 24 * 60000 }, { phase: 'learn_tutorial', t0: 24 * 60000, t1: 44 * 60000 }, { phase: 'free_compose', t0: 44 * 60000, t1: 48 * 60000 }];
    this.persist();
    this.log('study_dev_fill', {});
    return true;
  }
}
