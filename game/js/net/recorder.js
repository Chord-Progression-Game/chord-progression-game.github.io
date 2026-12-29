// 遊びの記録（開発用）。URL に ?rec=novice（初心者）/ expert（経験者）/ 1（始める前に選ぶ）を付けたときだけ動く。ふだんの遊びでは、何もしない。
//   調査モード（?study=pilot / main。game/js/game/study/）のときも動く: 同意の画面で「協力する」を押すまで、何も記録しない。終わるときは、調査の進行役（study/controller.js）が finishStudy() を呼ぶ
//   ・ゲームの出来事（駒・判定・点・ヒント・画面）と、画面の操作（クリック・キー・指やマウスの動き・画面の大きさ）を、時刻つきで、1行ずつ（JSONL）残す
//   ・名前・声・映像・入力した文字は、記録しない。参加者の呼び名（B01 など）は、観察する人が付ける
//   ・送り先（sink）は、次の3つのどれか:
//     cloud  … URL に記録用の合言葉 &k=…（tools/game_lab/rec_cloud.py setup が作る）があり、game/cloud.json に Firebase の URL があるとき。
//              2秒ごとに、Firebase Realtime Database の chordlines/rec/<合言葉>/<sid>/<c000000…> へ、まとめて送る（被験者それぞれの端末から、自動で）。
//              Mac で tools/game_lab/rec_cloud.py fetch を動かすと、sessions/ にまとめて受け取れる。読むのは、鍵を持つ Mac だけ（ルールで、だれも読めない）
//     bridge … ブリッジ（http://127.0.0.1:8765/game/）から開いたとき。ブリッジが ~/Library/Application Support/ChordToy/sessions/ に書く（リポジトリの外）
//     file   … どちらもないとき（公開ページ・合言葉なし）。メモリに持つだけ。終わるとき・画面の隅の「保存」で、ファイルに書き出す。保存しないまま閉じたときは、次に開いたとき、保存を勧める
//   ・分析は tools/game_lab/analyze_sessions.py。使い方・記録の中身は docs/play_recording.md
import { bridgeAvailable } from './device.js';
import { loadCloudConfig } from './cloud.js';
import { modeOf, SEAT_FROM, SEAT_TO } from '../game/study/flow.js';
import { $, h } from '../ui/dom.js';
import { strip } from '../ui/phrases.js';

export const RECORDER_VERSION = 1;
export const REC_CLOUD_PATH = 'chordlines/rec';
export const REC_KEY_OK = /^[A-Za-z0-9_-]{8,40}$/;
const COHORTS = { novice: '初心者', expert: '経験者', dev: '開発', study: '調査' };
const KEY_PENDING = 'chordlines.rec.pending';
const KEY_SEAT = 'chordlines.study.seat';                // 調査: この端末で、最後に取った参加者番号（claimSeat）
const KEY_REC_K = 'chordlines.rec.k';                    // 合言葉を、この端末のブラウザに覚えておく（2026-12-22）。次に、合言葉のないリンクを開いても、記録が自動で届く（「最後にファイルを保存」にならない）
const storedKey = () => { try { const v = localStorage.getItem(KEY_REC_K) || ''; return REC_KEY_OK.test(v) ? v : ''; } catch (err) { return ''; } };
const rememberKey = (k) => { try { localStorage.setItem(KEY_REC_K, k); } catch (err) { /* 覚えられなくても、遊びは続ける */ } };
const FLUSH_MS = 2000, MOVE_MS = 90, HOVER_MS = 400, STATE_MS = 250, PERF_MS = 10000;
const CHUNK_LINES = 800, CHUNK_CHARS = 150000;            // 1回に送る量（Firebase のルールでは、1かたまり 200000 文字まで）
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ?rec=... の読み取り。記録しないときは null。k = 記録用の合言葉（あれば、Firebase へ送る）
export function recordingRequest(search = (typeof location !== 'undefined' ? location.search : '')) {
  const q = new URLSearchParams(search);
  const study = modeOf(search);                                           // ?study=pilot / main（調査モード）。参加者の種類は、調査の進行役が決める（cohort = 'study'）
  if (!q.has('rec') && !study) return null;
  const v = q.get('rec');
  const cohort = study ? 'study' : (v === 'novice' || v === 'expert' || v === 'dev' ? v : null);
  const pid = (q.get('pid') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);
  const k = q.get('k') || '';
  let key = REC_KEY_OK.test(k) ? k : '';
  if (key) rememberKey(key); else key = storedKey();              // リンクに合言葉があれば、覚える。なければ、前に覚えたものを使う
  return { cohort, pid, key, study };
}

// 行の配列 → 送るかたまり（JSONL の文字）。大きすぎたら、行を減らす
function packLines(lines, from) {
  let n = Math.min(CHUNK_LINES, lines.length - from), text = '';
  for (;;) {
    text = lines.slice(from, from + n).map((l) => JSON.stringify(l)).join('\n');
    if (text.length <= CHUNK_CHARS || n <= 1) return { n, text };
    n = Math.ceil(n / 2);
  }
}

const rid = (n = 12) => { const a = new Uint8Array(n); if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a); else a.forEach((_, i) => { a[i] = Math.random() * 256; }); return [...a].map((x) => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join(''); };
const r3 = (x) => Math.round(x * 1000) / 1000;

// 画面の部品を、短い文字で言い表す（id・class・data-*）。入力欄の中身は、見ない
export function describe(el) {
  if (!el || !el.tagName) return '';
  const parts = [];
  let e = el, depth = 0;
  while (e && e !== document.body && e.tagName && depth < 3) {
    let s = e.tagName.toLowerCase();
    if (e.id) s += '#' + e.id;
    else if (e.classList && e.classList.length) s += '.' + [...e.classList].slice(0, 2).join('.');
    const d = e.dataset || {};
    for (const k of ['act', 'id', 'pose', 'step', 'tab', 'page', 'fn']) if (d[k] !== undefined) s += `[${k}=${String(d[k]).slice(0, 12)}]`;
    parts.unshift(s);
    if (e.id) break;
    e = e.parentElement; depth++;
  }
  return parts.join('>').slice(0, 120);
}
const labelOf = (el) => {
  if (!el || !el.closest || el.closest('input, textarea, select, [contenteditable]')) return '';
  const b = el.closest('button, a, .pc, [role=button], label, .trick-row, .stage-card');
  return b ? strip(b.textContent).replace(/\s+/g, ' ').trim().slice(0, 18) : '';
};

// 遊び終わるときに「終わる」を押す、という案内（始める前の画面の、いちばん上に出す。2026-12-09 のご依頼）。
//   「終わる」は、画面の左下の印（#rec-badge）の中にある。押すと、最後の質問が出る。押さずに閉じると、その答えが届かない。
//   文は、言葉のまとまり（.ph）に分ける（せまい画面で折り返すとき、「終わる」の途中で切れないように）
export const END_NOTE = { head: ['遊び終わったら、', '必ず画面左下の', '「終わる」を', '押してください。'], body: ['押すと最後の質問が出ます。', '押さずに閉じると、答えが届きません。'] };
const phrases = (list) => list.map((t) => h('span', { class: 'ph' }, t));
const endNote = () => h('div', { class: 'rec-endnote', role: 'note' }, h('b', { class: 'rec-endhead' }, ...phrases(END_NOTE.head)), h('p', { class: 'rec-endbody' }, ...phrases(END_NOTE.body)));

export class Recorder {
  constructor(app, req) {
    this.app = app; this.req = req;
    this.cohort = req.cohort; this.pid = req.pid || ''; this.study = req.study || null;
    this.ready = false;                      // 参加者の種類を選んで、記録が始まったか（始まるまで、「はじめる」を押せない）
    this.ended = false;
    this.sid = rid(12);
    this.t0 = 0;
    this.all = []; this.buf = []; this.delivered = 0;
    this.inflight = false; this.failures = 0;
    // 送り先: 合言葉があれば、game/cloud.json を読むまで「確かめ中」（decide）。なければ、すぐ決まる
    this.sink = req.key ? 'deciding' : (bridgeAvailable() ? 'bridge' : 'file');
    this.cloud = null; this.chunkNo = 0; this.out = null; this.denied = 0; this.cloudNote = '';
    this.closing = false; this.pendingSaved = false; this.recovered = 0;
    this.lastTotal = null; this.lastSig = ''; this.lastSt = {};
    this.pointer = { down: false, moveAt: 0, hoverAt: 0, x: -99, y: -99 };
  }

  get noBridge() { return this.sink !== 'bridge'; }

  // 送り先を決める（合言葉があるときだけ、game/cloud.json を読む）。決まらなければ、ブリッジかファイル
  async decide() {
    if (this.sink !== 'deciding') return this.sink;
    let cfg = null;
    try { cfg = await loadCloudConfig(); } catch (err) { cfg = null; }
    if (cfg) { this.cloud = { base: `${cfg.url}/${REC_CLOUD_PATH}/${this.req.key}` }; this._setSink('cloud'); this._recoverPending(); }
    else { this.cloudNote = '（自動で送る設定が、まだありません）'; this._setSink(bridgeAvailable() ? 'bridge' : 'file', 'no-cloud-config'); }
    return this.sink;
  }

  // 合言葉を、あとから入れる（調査のページの同意の画面。合言葉のないリンクを開いたとき）。送り先が決まったら、その名前（cloud など）を返す
  async setKey(k) {
    if (!REC_KEY_OK.test(String(k || ''))) return this.sink;
    this.req.key = k; rememberKey(k);
    if (this.sink !== 'cloud') { this._setSink('deciding', 'key'); this.decided = this.decide(); }
    await this.decided;
    return this.sink;
  }

  // 調査の参加者番号を取る（2026-12-29。1枚の QR コードを全員で使えるように、101 から順に、空いている番号を 1つ）。取れなければ null
  //   chordlines/rec/<合言葉>/seat00000101/c000000 に、自分の sid を書く。ルールは「新しい書きこみ」と「同じ中身の上書き」だけを許すので、先に取った人がいれば 401 → 次の番号へ。
  //   受け取る側（tools/rec_collect.py）は、seat… を記録として読まない・消さない（消すと、同じ番号を、もう一度配ってしまう）
  async claimSeat({ from = SEAT_FROM, to = SEAT_TO, timeoutMs = 12000, eachMs = 4000 } = {}) {
    if (this.decided) await this.decided;
    if (this.sink !== 'cloud' || !this.cloud) return null;
    const until = performance.now() + timeoutMs;
    let n = from;
    try { const last = Number(localStorage.getItem(KEY_SEAT)); if (last >= from && last < to) n = last + 1; } catch (err) { /* 覚えがなければ、はじめから */ }          // この端末で前に取った番号より小さい番号は、もう空いていない
    for (; n <= to; n++) {
      const left = until - performance.now();
      if (left <= 0) return null;
      const ctl = typeof AbortController === 'function' ? new AbortController() : null, timer = ctl ? setTimeout(() => ctl.abort(), Math.min(left, eachMs)) : null;
      let res;
      try { res = await fetch(`${this.cloud.base}/seat${String(n).padStart(8, '0')}/c000000.json`, { method: 'PUT', body: JSON.stringify(this.sid), signal: ctl ? ctl.signal : undefined }); } catch (err) { return null; } finally { clearTimeout(timer); }
      if (res.ok) { try { localStorage.setItem(KEY_SEAT, String(n)); } catch (err) { /* 覚えられなくても、よい */ } return n; }
      if (res.status !== 401 && res.status !== 403) return null;
    }
    return null;
  }

  _setSink(to, why = '') {
    const from = this.sink;
    this.sink = to;
    if (this.ready && from !== to) this.log('sink', { to, from, why });
    this._noteGate(); this._badgeState();
  }

  _undelivered() {
    if (this.sink === 'cloud') return (this.out ? this.out.n : 0) + this.buf.length;
    if (this.sink === 'bridge' || this.sink === 'deciding') return this.buf.length;
    return Math.max(0, this.all.length - this.delivered);
  }

  // ---------------------------------------------------------------- 始める前の画面（起動の画面に差しこむ）
  mountGate(splash) {
    this.splash = splash;
    if (this.study) {                                                         // 調査モード: 種類を選ぶ画面は出さない。「はじめる」のあと、説明と同意の画面（進行役）から始まる。同意までは、何も記録しない
      document.body.classList.add('rec-study');
      splash.insertBefore(h('p', { class: 'rec-note rec-studynote', id: 'rec-studynote' }, '学習調査のページです。「始める」を押すと説明が出ます。'), splash.querySelector('#btn-start') || null);
      if (this.sink === 'deciding') this.decided = this.decide();
      return;
    }
    document.body.classList.add('rec-wait');
    const pend = this._pending();
    const note = h('p', { class: 'rec-note' }, '');
    this.gateNote = note;
    this._noteGate();
    const pid = h('input', { class: 'rec-pid', type: 'text', maxlength: '12', placeholder: '参加者の呼び名（例: B01。空でもよい）', value: this.pid, autocomplete: 'off' });
    const go = (cohort) => { this.pid = pid.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12); this.start(cohort); gate.remove(); };
    const gate = h('div', { id: 'rec-gate' },
      h('b', {}, '● 記録用'),
      endNote(),
      note, pid,
      h('div', { class: 'rec-pick' },
        h('button', { type: 'button', dataset: { cohort: 'novice' }, onclick: () => go('novice') }, '初心者として始める'),
        h('button', { type: 'button', dataset: { cohort: 'expert' }, onclick: () => go('expert') }, '経験者として始める')));
    const start = splash.querySelector('#btn-start');
    splash.insertBefore(gate, start || null);
    // 前の記録の残り: 合言葉つき（Firebase へ送れる）ものは、送り先が決まったら、自動で送る（_recoverPending）。それ以外は、保存か捨てるかを選ぶ
    if (pend && !(pend.cloud && this.req.key && pend.cloud.key === this.req.key)) {
      const box = h('div', { class: 'rec-pend', id: 'rec-pend' }, `前の記録（${pend.lines.length} 行）が、保存されないまま残っています。`,
        h('button', { type: 'button', onclick: () => { this._download(pend.lines, 'chordlines-rec-pending'); this._clearPending(); box.remove(); } }, '保存する'),
        h('button', { type: 'button', onclick: () => { this._clearPending(); box.remove(); } }, '捨てる'));
      gate.append(box);
      if (this.cohort) splash.insertBefore(box, start || null);              // 種類が決まっていて、選ぶ画面を出さないときも、案内は残す
    }
    if (this.cohort) {                                                         // ?rec=novice のように、種類が決まっていれば、選ぶ画面は出さず、すぐ始める
      gate.remove();
      splash.insertBefore(endNote(), splash.querySelector('#rec-pend') || start || null);          // 「終わる」の案内だけは、ここでも出す
      this.start(this.cohort);
    }
    if (this.sink === 'deciding') this.decided = this.decide();
  }

  _noteGate() {
    if (!this.gateNote) return;
    const where = {
      cloud: '記録は、開発者のデータベース（Google の Firebase）へ、自動で送られます。',
      bridge: '記録は、このパソコンに保存されます。',
      file: `記録は、この端末の中にだけ残ります${this.cloudNote}。終わったら、記録のファイルを保存してください。`,
      deciding: '',
    }[this.sink] || '';
    this.gateNote.textContent = '記録つきで遊びます（開発用）。この遊びの操作（クリック・駒の置き方・点数）と、日時・端末とブラウザの種類・画面の大きさが記録されます。名前・声・映像は記録しません。' + where;
  }

  // ---------------------------------------------------------------- 記録を始める
  start(cohort) {
    if (this.ready) return;
    this.cohort = cohort; this.ready = true;
    this.t0 = performance.now();
    document.body.classList.remove('rec-wait'); document.body.classList.add('rec-on');
    const app = this.app, sc = app.scene;
    this.log('session', { v: RECORDER_VERSION, sid: this.sid, cohort, pid: this.pid, at: new Date().toISOString(), ua: (navigator.userAgent || '').slice(0, 160), w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1, touch: !!(window.matchMedia && matchMedia('(pointer: coarse)').matches), lang: navigator.language || '', path: location.pathname, figures: !!sc.figuresOn, bridge: !this.noBridge, sink: this.sink, keyed: this.req.key ? 1 : 0, study: this.study || '' });
    this._mountBadge();
    this._attachGame();
    this._attachDom();
    this.timers = [setInterval(() => this.flush(), FLUSH_MS), setInterval(() => this._pollState(), STATE_MS), setInterval(() => this._perf(), PERF_MS)];
    this._pollState(true);
  }

  // 1行を残す。t = 始めてからの時間（ミリ秒）
  log(e, data = {}) {
    if (!this.ready || this.ended || this.closing) return;                 // 始める前（調査: 同意の前）は、何も残さない
    const head = { t: this.t0 ? Math.round(performance.now() - this.t0) : 0, e };
    const line = Object.assign({}, head, data, head);                      // data に t・e があっても、時刻と出来事の名前は上書きさせない（2026-12-26: 音名が時刻の欄に入り、分析が止まった）
    this.all.push(line); this.buf.push(line);
    if (this.all.length > 60000) this.all = this._keepLines(55000);                   // 古い行を捨てる。ただし、記録の最初の行・調査の出来事（同意・答え・結果）は、残す（ファイルに書き出すとき、先頭が消えないように）
  }

  // 記録の最初の行（session）・終わりの行・調査の出来事（study_*）は、必ず残して、そのほかは、新しい行から max 行まで（時間の順）
  _keepLines(max) {
    const key = (l) => l.e === 'session' || l.e === 'end_rec' || (typeof l.e === 'string' && l.e.startsWith('study_'));
    const keys = this.all.filter(key), rest = this.all.filter((l) => !key(l)).slice(-max);
    return keys.concat(rest).sort((a, b) => (a.t || 0) - (b.t || 0));
  }

  _name(id) { if (id === null || id === undefined) return null; const c = this.app.table.byId(id); return c ? c.name : `#${id}`; }

  // ---------------------------------------------------------------- ゲームの出来事
  _attachGame() {
    const g = this.app.game, app = this.app;
    const demo = () => g.demoMode;                                   // タイトルの背景のデモは、記録しない
    g.on('stage', ({ stage, mode }) => this.log('stage', { id: stage && stage.id, mode: mode || g.mode }));
    g.on('board', (e) => { if (!demo()) this.log('board', { slot: e.slot, id: this._name(e.id), prev: this._name(e.prev), src: e.source, slid: e.slid ? 1 : 0 }); });
    g.on('split', (e) => { if (!demo()) this.log('split', { slot: e.slot, id: this._name(e.id), prev: this._name(e.prev), src: e.source }); });
    g.on('analysis', ({ result }) => { if (!demo()) this._analysis(result); });
    g.on('trick', ({ instance, first }) => { if (!demo()) this.log('trick', { k: instance.kind, n: instance.name, p: instance.total, s: instance.startPos, en: instance.endPos, first: first ? 1 : 0 }); });
    g.on('oddity', ({ oddity }) => { if (!demo()) this.log('oddity', { n: oddity.title || oddity.name, p: oddity.total }); });
    g.on('critique', ({ critique }) => { if (!demo()) this.log('critique', { n: critique.name, p: critique.points, k: critique.kind, q: critique.quiet ? 1 : 0 }); });
    g.on('hints', (s) => { if (!demo()) this.log('hints', s ? { cur: s.cursor, a: s.primary.map((c) => this._name(c.id)), b: s.advanced.map((c) => this._name(c.id)) } : { off: 1 }); });
    g.on('guide', (x) => { if (!demo() && x.active && x.next) this.log('guide', { slot: x.next.slot, id: this._name(x.next.id) }); });
    g.on('stageClear', ({ stage, score }) => this.log('clear', { id: stage && stage.id, score }));
    g.on('challengeEnd', ({ score, stars }) => this.log('end', { mode: 'challenge', score, stars }));
    g.on('melodyEnd', (e) => this.log('end', { mode: 'melody', score: e && e.total, stars: e && e.stars }));
    g.on('trialEnd', (e) => this.log('end', { mode: 'trial', score: e && e.score, stars: e && e.stars }));
    g.on('presetDone', ({ name }) => this.log('preset', { n: String(name).slice(0, 24) }));
    void app;
  }

  // 点数: 合計・その変化・内訳・いま決まっている技・ジャッジの講評。同じ内容なら、残さない
  _analysis(r) {
    if (!r || !r.score) return;
    const s = r.score, inst = (r.instances || []).map((i) => [i.kind, i.total, i.startPos, i.endPos]), crit = (r.critiques || []).map((c) => [c.name, c.points]);
    const sig = JSON.stringify([s.total, inst, crit]);
    if (sig === this.lastSig) return;
    this.lastSig = sig;
    const d = this.lastTotal === null ? 0 : s.total - this.lastTotal; this.lastTotal = s.total;
    this.log('score', { n: s.total, d, s: [s.base, s.variety, s.levelBonus, s.senseGood, s.senseBad, s.penalty], k: s.kinds, inst, crit, odd: (r.oddities || []).length });
  }

  // ---------------------------------------------------------------- 画面の操作
  _attachDom() {
    const nx = (ev) => r3(ev.clientX / Math.max(1, innerWidth)), ny = (ev) => r3(ev.clientY / Math.max(1, innerHeight));
    const on = (type, fn, opt) => window.addEventListener(type, fn, Object.assign({ capture: true, passive: true }, opt));
    const sc = this.app.scene;
    const inCanvas = (t) => t && t.id === 'gl';
    on('pointerdown', (ev) => {
      if (this.ended) return;
      this.pointer.down = true; this.pointer.moveAt = 0;
      const d = { x: nx(ev), y: ny(ev), el: describe(ev.target), l: labelOf(ev.target), b: ev.button, pt: ev.pointerType };
      if (inCanvas(ev.target)) { try { const z = sc.pickSlotZone(ev.clientX, ev.clientY); d.slot = z.slot; d.zone = z.zone; const lab = sc.pickLabel(ev.clientX, ev.clientY, 0); if (lab) d.label = lab.kind; if (sc.pickGhost(ev.clientX, ev.clientY)) d.ghost = 1; } catch (err) { /* 記録のために、遊びを止めない */ } }
      this.log('down', d);
    });
    on('pointerup', (ev) => { if (this.ended) return; this.pointer.down = false; this.log('up', { x: nx(ev), y: ny(ev), el: describe(ev.target), pt: ev.pointerType }); });
    on('pointercancel', () => { this.pointer.down = false; });
    on('pointermove', (ev) => {
      if (this.ended) return;
      const now = performance.now(), p = this.pointer;
      if (p.down) { if (now - p.moveAt < MOVE_MS) return; p.moveAt = now; this.log('drag', { x: nx(ev), y: ny(ev) }); return; }
      if (now - p.hoverAt < HOVER_MS) return;
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 24) return;
      p.hoverAt = now; p.x = ev.clientX; p.y = ev.clientY;
      this.log('move', { x: nx(ev), y: ny(ev), el: describe(ev.target) });
    });
    on('dblclick', (ev) => this.log('dbl', { x: nx(ev), y: ny(ev), el: describe(ev.target) }));
    on('contextmenu', (ev) => this.log('ctx', { x: nx(ev), y: ny(ev), el: describe(ev.target) }));
    on('keydown', (ev) => {
      const t = ev.target, typing = t && t.closest && t.closest('input, textarea, select, [contenteditable]');
      this.log('key', typing ? { typing: 1 } : { k: ev.key.length === 1 ? ev.key.toLowerCase() : ev.key, mod: (ev.metaKey || ev.ctrlKey ? 'c' : '') + (ev.shiftKey ? 's' : '') + (ev.altKey ? 'a' : '') });
    });
    on('resize', () => this.log('resize', { w: innerWidth, h: innerHeight }));
    on('orientationchange', () => this.log('rotate', { w: innerWidth, h: innerHeight }));
    document.addEventListener('visibilitychange', () => { this.log('vis', { hidden: document.hidden ? 1 : 0 }); if (document.hidden) { this.flush(true); this._savePending(); } });
    addEventListener('pagehide', () => { this.flush(true); this._savePending(); });
    addEventListener('error', (ev) => this.log('err', { m: String(ev.message || ev.error).slice(0, 200) }));
    addEventListener('unhandledrejection', (ev) => this.log('err', { m: 'promise: ' + String((ev.reason && (ev.reason.message || ev.reason)) || '').slice(0, 200) }));
  }

  // いまの状態（画面・演奏・ヒント・音）が変わったら、変わった所だけ残す
  _pollState(first = false) {
    if (this.ended) return;
    const a = this.app, g = a.game, en = a.engine, b = document.body;
    const st = { state: a.state, screen: b.dataset.screen || '', overlay: b.dataset.overlay || '', mode: g.mode, stage: g.stage && g.stage.id, hints: g.hintsOn ? 1 : 0,
      play: en && en.playing ? 1 : 0, muted: a.muted ? 1 : 0, bpm: en && en.bpm, q: a.scene.qualityLevel };
    const diff = {};
    for (const k of Object.keys(st)) if (first || st[k] !== this.lastSt[k]) diff[k] = st[k] === undefined ? null : st[k];
    this.lastSt = st;
    if (Object.keys(diff).length) this.log('st', diff);
  }

  _perf() {
    const w = (this.app.scene.frameWin || []).slice().sort((x, y) => x - y);
    if (w.length < 20) return;
    this.log('perf', { ms: Math.round(w[w.length >> 1] * 10) / 10, p90: Math.round(w[Math.floor(w.length * 0.9)] * 10) / 10, q: this.app.scene.qualityLevel });
  }

  // ---------------------------------------------------------------- 送る・保存する
  // 2秒ごとに呼ばれる。送り先ごとに: ブリッジ（POST /api/telemetry）/ Firebase（PUT。かたまりごと）/ ファイル（何もしない。「保存」で書き出す）
  //   戻り値: 送れたら true
  async flush(sync = false) {
    if (!this.ready || this.inflight) return false;
    if (this.sink === 'cloud') return this._flushCloud(sync);
    if (this.sink !== 'bridge' || !this.buf.length) return false;
    const lines = this.buf.splice(0, CHUNK_LINES);
    const body = JSON.stringify({ sid: this.sid, cohort: this.cohort, pid: this.pid, lines });
    this.inflight = true;
    try {
      const res = await fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: sync && body.length < 60000 });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error('save failed');
      this.failures = 0; this.delivered += lines.length; this._badgeState();
      return true;
    } catch (err) {
      this.buf.unshift(...lines);
      if (++this.failures >= 4) this._setSink('file', 'bridge-failed');         // ブリッジが受けとらない（古い版・止まっている）: 送るのをやめる。「保存」で、ファイルに
      return false;
    } finally { this.inflight = false; }
  }

  // Firebase へ。かたまり（c000000, c000001 …）の中身は、失敗してやり直すときも、同じにする（ルールが「同じ中身の上書き」だけを許すので、二重に届いても、こわれない）
  async _flushCloud(sync = false) {
    if (!this.out) {
      if (!this.buf.length) return true;
      const { n, text } = packLines(this.buf, 0);
      this.out = { id: 'c' + String(this.chunkNo++).padStart(6, '0'), n, text, lines: this.buf.splice(0, n) };
    }
    const o = this.out;
    this.inflight = true;
    try {
      const body = JSON.stringify(o.text);
      const res = await fetch(`${this.cloud.base}/${this.sid}/${o.id}.json`, { method: 'PUT', body, keepalive: sync && body.length < 60000 });
      if (!res.ok) { const e = new Error('http ' + res.status); e.status = res.status; throw e; }
      this.out = null; this.delivered += o.n; this.failures = 0; this.denied = 0;
      if (this.pendingSaved) this._savePending();                         // 手もとの控えも、送れた分だけ減らす
      return true;
    } catch (err) {
      this.failures++;
      if (err && (err.status === 401 || err.status === 403)) this.denied++;
      if (this.denied >= 3) { this.cloudNote = '（送り先にことわられました）'; this._setSink('file', 'cloud-denied'); }   // 合言葉が違う・ルールが未設定: ファイルに切りかえる
      return false;
    } finally { this.inflight = false; this._badgeState(); }
  }

  // 前に送りきれなかった残り（手もとの控え）を、同じ記録（sid）の続きとして送る（r…のかたまり）。分析の道具が、重なった行を除く
  async _recoverPending() {
    const p = this._pending();
    if (!p || !p.cloud || !this.cloud || p.cloud.key !== this.req.key || !/^[a-z0-9]{12}$/.test(p.cloud.sid || '')) return false;
    const stamp = Date.now().toString(36);
    let i = 0, part = 0;
    try {
      while (i < p.lines.length && part < 99) {
        const { n, text } = packLines(p.lines, i);
        const res = await fetch(`${this.cloud.base}/${p.cloud.sid}/r${stamp}${String(part).padStart(2, '0')}.json`, { method: 'PUT', body: JSON.stringify(text) });
        if (!res.ok) return false;
        i += n; part++;
      }
    } catch (err) { return false; }
    this._clearPending();
    this.recovered = p.lines.length;
    if (this.ready) this.log('recovered', { sid: p.cloud.sid, n: p.lines.length });
    if (this.gateNote) this.gateNote.after(h('p', { class: 'rec-note rec-sent' }, `前回の記録の残り（${p.lines.length} 行）を送りました。`));
    return true;
  }

  // 終わるとき: 残りを送りきる（つながらなければ、少し待って、何度か）
  async _drain() {
    if (this.decided) await this.decided;
    for (let i = 0; i < 8 && this._undelivered() > 0 && (this.sink === 'bridge' || this.sink === 'cloud'); i++) {
      while (this.inflight) await sleep(80);
      if (this._undelivered() === 0) break;
      const ok = await this.flush();
      if (!ok) await sleep(1200);
    }
  }

  // ファイルに書き出す（JSONL）
  save() {
    this.log('save', { n: this.all.length });
    this._download(this.all, `chordlines-rec-${this.cohort || 'x'}-${this.pid || 'p'}-${this.sid.slice(0, 6)}`);
    if (this.sink === 'file') { this.delivered = this.all.length; this._clearPending(); }
    this._badgeState();
  }
  _download(lines, name) {
    const blob = new Blob([lines.map((l) => JSON.stringify(l)).join('\n') + '\n'], { type: 'application/x-ndjson' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name + '.jsonl'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  // 手もとの控え（localStorage）。画面をかくす・閉じるときに書く
  //   Firebase へ送っているとき: まだ送れていない行だけ（{ v: 2, cloud: { key, sid }, lines }）。全部送れていれば、控えは消す
  //   ファイルのとき: 全部の行（最後の 8000 行）
  _savePending() {
    try {
      if (this.sink === 'cloud' || (this.sink === 'deciding' && this.req.key)) {
        const rest = (this.out ? this.out.lines : []).concat(this.buf);
        if (!rest.length) { if (this.pendingSaved) { this._clearPending(); this.pendingSaved = false; } return; }
        localStorage.setItem(KEY_PENDING, JSON.stringify({ v: 2, cloud: { key: this.req.key, sid: this.sid }, lines: rest.slice(-8000) }));
        this.pendingSaved = true;
        return;
      }
      if (this.sink === 'bridge' && this.buf.length === 0) return;          // ブリッジに届いている
      localStorage.setItem(KEY_PENDING, JSON.stringify(this._keepLines(8000)));
    } catch (err) { /* 保存できなくても、遊びは続ける */ }
  }
  // → { lines, cloud } か null。古い形（行の配列）も読む
  _pending() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY_PENDING) || 'null');
      if (Array.isArray(v)) return v.length ? { lines: v, cloud: null } : null;
      if (v && Array.isArray(v.lines) && v.lines.length) return { lines: v.lines, cloud: v.cloud && typeof v.cloud === 'object' ? v.cloud : null };
      return null;
    } catch (err) { return null; }
  }
  _clearPending() { try { localStorage.removeItem(KEY_PENDING); } catch (err) { /* なにもしない */ } }

  // ---------------------------------------------------------------- 画面の隅の印・終わりの質問
  _mountBadge() {
    const who = `${COHORTS[this.cohort] || ''}${this.pid ? ' ' + this.pid : ''}`;
    const endBtn = h('button', { type: 'button', dataset: { rec: 'end' }, onclick: () => this.openSurvey() }, '終わる');
    if (this.study) endBtn.hidden = true;                                       // 調査では、出さない（終わりは、進行役が決める。自由な時間は、下の道具の行の「調査を終わる」）
    this.badge = h('div', { id: 'rec-badge', title: this.study ? '調査の記録中です（名前・声・映像は記録しません）' : '開発用の記録中です（名前・声・映像は記録しません）' },
      h('i', { class: 'dot' }), h('span', { class: 'who' }, `記録中 ${who}`), h('span', { class: 'sv' }, ''),
      h('button', { type: 'button', dataset: { rec: 'save' }, onclick: () => this.save() }, '保存'),
      endBtn);
    document.body.appendChild(this.badge);
    if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--rec-w', `${this.badge.offsetWidth}px`)).observe(this.badge);          // 遊ぶ画面の下の駒の列は、この印の右から始める（css の --rec-w）
    document.title = '● ' + document.title;
    this._badgeState();
  }
  _badgeState() {
    if (!this.badge) return;
    const sv = this.badge.querySelector('.sv');
    const left = this._undelivered();
    let text, warn = false;
    if (this.ended) text = this.sink === 'cloud' && left === 0 ? '記録は終わりました（送りました）' : this.sink === 'bridge' && left === 0 ? '記録は終わりました（このパソコンに保存）' : '記録は終わりました';
    else if (this.closing) text = '残りを送っています…';
    else if (this.sink === 'cloud') { warn = this.failures > 0 && left > 0; text = warn ? `送れていない ${left} 行（つながるのを待っています）` : `送信ずみ ${this.delivered} 行`; }
    else if (this.sink === 'bridge') text = `ブリッジに保存 ${this.delivered} 行`;
    else if (this.sink === 'deciding') text = '送り先を確かめています';
    else { warn = true; text = `メモリ ${this.all.length} 行（「保存」でファイルに）`; }
    sv.textContent = text;
    this.badge.classList.toggle('mem', !this.ended && warn);
    this.badge.classList.toggle('tell', this.ended || this.closing || (this.sink === 'cloud' && warn));          // 遊ぶ画面でも、文字を出すとき（ふだんは、点とボタンだけ）
    // 「保存」（ファイルに書き出す）は、送り先がないとき（file）だけ。Firebase・ブリッジへ自動で送っているときは出さない
    //   （2026-12-03: 被験者が、自動で送っているのに「保存」を押して、LINE のブラウザでダウンロードの確認が出ていた）
    const sb = this.badge.querySelector('[data-rec="save"]');
    if (sb) sb.hidden = this.sink !== 'file' || this.ended;
  }

  // 遊んだあとの短い質問（観察する人が、いっしょに答えてもよい）
  openSurvey() {
    if (this.ended || this.survey || this.closing) return;
    this.log('survey_open');
    const scale = (key, label, lo, hi) => h('div', { class: 'rs-q' }, h('p', {}, label),
      h('div', { class: 'rs-scale' }, h('small', {}, lo), ...[1, 2, 3, 4, 5].map((n) => h('label', {}, h('input', { type: 'radio', name: key, value: String(n) }), String(n))), h('small', {}, hi)));
    const text = (key, label) => h('div', { class: 'rs-q' }, h('p', {}, label), h('textarea', { name: key, maxlength: '300', rows: '2' }));
    const submit = { cloud: '送って、記録を終わる', bridge: '記録を終わる', deciding: '送って、記録を終わる' }[this.sink] || '記録を終わって、ファイルに保存する';
    const form = h('form', { id: 'rec-survey', onsubmit: (ev) => { ev.preventDefault(); this.finish(form); } },
      h('b', {}, '遊んでみて、どうでしたか？'), h('p', { class: 'rs-lead' }, '答えたいところだけで構いません。'),
      scale('why', '点が上がった（下がった）理由は、分かりましたか？', '分からなかった', 'よく分かった'),
      scale('fun', '楽しかったですか？', 'つまらない', '楽しい'),
      text('lost', '迷ったところ・分からなかったところは？'),
      text('note', '観察メモ（観察する人が書く）'),
      this.sink === 'file' ? h('p', { class: 'rs-note' }, 'この後、記録のファイルを保存する確認が出ます。保存しないと、分析できません（この端末の外へは、送られていません）。') : null,
      h('div', { class: 'rs-act' }, h('button', { type: 'submit' }, submit), h('button', { type: 'button', onclick: () => { form.remove(); this.survey = null; this.log('survey_cancel'); } }, '戻る')));
    this.survey = form;
    document.body.appendChild(form);
  }
  async finish(form) {
    if (this.closing || this.ended) return;
    const val = (k) => { const el = form.querySelector(`[name=${k}]:checked`) || form.querySelector(`textarea[name=${k}]`); return el ? el.value : ''; };
    this.log('survey', { why: val('why') ? +val('why') : null, fun: val('fun') ? +val('fun') : null, lost: val('lost').slice(0, 300), note: val('note').slice(0, 300) });
    this.log('end_rec', { n: this.all.length + 1 });
    form.remove(); this.survey = null;
    await this._close();
  }

  // 記録を終える: 残りを送りきって、終わりの知らせを出す（study = true のときは、知らせは、調査の進行役が出す。送れなかったときは、ファイルに保存する）
  async _close(study = false) {
    this.closing = true; this._badgeState();
    this.timers.forEach(clearInterval);
    await this._drain();
    this.ended = true; this.closing = false;
    const left = this._undelivered();
    if (study) {
      if ((this.sink === 'cloud' || this.sink === 'bridge') && left === 0) { this._clearPending(); this.pendingSaved = false; }
      else this.save();                                                       // 送り先がない・送りきれなかった: ファイルに書き出す（保存しないと、分析できない）
      this._badgeState();
      return { sink: this.sink, left };
    }
    if (this.sink === 'cloud' && left === 0) {
      this._clearPending(); this.pendingSaved = false;
      this._notice('記録を送りました。ありがとうございました。このページは、閉じて構いません。');
    } else if (this.sink === 'bridge' && left === 0) {
      this._notice('記録は、このパソコンに保存しました。');
    } else {
      this._notice(this.sink === 'file'
        ? '記録のファイルを保存します。保存したファイルを、開発者に渡してください（保存しないと、分析できません）。'
        : '記録を送りきれませんでした。かわりに、記録のファイルを保存します。保存したファイルを、開発者に渡してください。');
      this.save();
    }
    this._badgeState();
    return { sink: this.sink, left };
  }

  // ---------------------------------------------------------------- 調査モード（study/controller.js から）
  // 調査の終わり: 最後の行を残して、送りきる。戻り値 { sink, left }（left = 送れていない行の数）
  async finishStudy() {
    if (!this.ready || this.closing || this.ended) return { sink: this.sink, left: this._undelivered() };
    this.log('end_rec', { n: this.all.length + 1, study: 1 });
    return this._close(true);
  }
  // いま、ここまでの記録が、送れているか（結果の画面で、「送りました」と出す）。{ ok, sink, left }。ok = 送り先があって、残りがない
  async studySync() {
    if (!this.ready || this.ended) return { ok: this._undelivered() === 0, sink: this.sink, left: this._undelivered() };
    await this._drain();
    const left = this._undelivered();
    return { ok: left === 0 && (this.sink === 'cloud' || this.sink === 'bridge'), sink: this.sink, left };
  }
  _notice(msg) {
    const old = document.getElementById('rec-done');
    if (old) old.remove();
    const box = h('div', { id: 'rec-done', role: 'status' }, h('p', {}, msg), h('button', { type: 'button', onclick: () => box.remove() }, '閉じる'));
    document.body.appendChild(box);
  }

  // テスト・分析のために、いま持っている記録を返す
  lines() { return this.all.slice(); }
}

// app.js が呼ぶ。?rec がなければ null（何も足さない）
export function createRecorder(app) {
  const req = recordingRequest();
  if (!req) return null;
  const rec = new Recorder(app, req);
  rec.mountGate($('#splash'));
  return rec;
}
