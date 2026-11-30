// 遊びの記録（開発用）。URL に ?rec=novice（初心者）/ expert（経験者）/ 1（始める前に選ぶ）を付けたときだけ動く。ふだんの遊びでは、何もしない。
//   ・ゲームの出来事（駒・判定・点・ヒント・画面）と、画面の操作（クリック・キー・指やマウスの動き・画面の大きさ）を、時刻つきで、1行ずつ（JSONL）残す
//   ・名前・声・映像・入力した文字は、記録しない。参加者の呼び名（B01 など）は、観察する人が付ける
//   ・保存: ブリッジ（http://127.0.0.1:8765/game/）から開いたときは、ブリッジが ~/Library/Application Support/ChordToy/sessions/ に書く（リポジトリの外）。
//     公開ページ（https。ブリッジなし）では、画面の隅の「保存」で、ファイルに書き出す。保存しないまま閉じたときは、次に開いたとき、保存を勧める
//   ・分析は tools/game_lab/analyze_sessions.py。使い方・記録の中身は docs/play_recording.md
import { bridgeAvailable } from './device.js';
import { $, h } from '../ui/dom.js';

export const RECORDER_VERSION = 1;
const COHORTS = { novice: '初心者', expert: '経験者', dev: '開発' };
const KEY_PENDING = 'chordlines.rec.pending';
const FLUSH_MS = 2000, MOVE_MS = 90, HOVER_MS = 400, STATE_MS = 250, PERF_MS = 10000;

// ?rec=... の読み取り。記録しないときは null
export function recordingRequest(search = (typeof location !== 'undefined' ? location.search : '')) {
  const q = new URLSearchParams(search);
  if (!q.has('rec')) return null;
  const v = q.get('rec');
  const cohort = v === 'novice' || v === 'expert' || v === 'dev' ? v : null;
  const pid = (q.get('pid') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12);
  return { cohort, pid };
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
  return b ? (b.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 18) : '';
};

export class Recorder {
  constructor(app, req) {
    this.app = app; this.req = req;
    this.cohort = req.cohort; this.pid = req.pid || '';
    this.ready = false;                      // 参加者の種類を選んで、記録が始まったか（始まるまで、「はじめる」を押せない）
    this.ended = false;
    this.sid = rid(12);
    this.t0 = 0;
    this.all = []; this.buf = []; this.delivered = 0;
    this.inflight = false; this.failures = 0; this.noBridge = !bridgeAvailable();
    this.lastTotal = null; this.lastSig = ''; this.lastSt = {};
    this.pointer = { down: false, moveAt: 0, hoverAt: 0, x: -99, y: -99 };
  }

  // ---------------------------------------------------------------- 始める前の画面（起動の画面に差しこむ）
  mountGate(splash) {
    this.splash = splash;
    document.body.classList.add('rec-wait');
    const pend = this._pending();
    const note = h('p', { class: 'rec-note' }, '記録つきで遊びます（開発用）。この遊びの操作（クリック・駒の置き方・点数・画面の大きさ）が記録されます。名前・声・映像は記録しません。');
    const pid = h('input', { class: 'rec-pid', type: 'text', maxlength: '12', placeholder: '参加者の呼び名（例: B01。空でもよい）', value: this.pid, autocomplete: 'off' });
    const go = (cohort) => { this.pid = pid.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 12); this.start(cohort); gate.remove(); };
    const gate = h('div', { id: 'rec-gate' },
      h('b', {}, '● 記録用'),
      note, pid,
      h('div', { class: 'rec-pick' },
        h('button', { type: 'button', dataset: { cohort: 'novice' }, onclick: () => go('novice') }, '初心者として始める'),
        h('button', { type: 'button', dataset: { cohort: 'expert' }, onclick: () => go('expert') }, '経験者として始める')));
    if (pend) gate.append(h('div', { class: 'rec-pend' }, `前の記録（${pend.length} 行）が、保存されないまま残っています。`,
      h('button', { type: 'button', onclick: () => { this._download(pend, 'chordlines-rec-pending'); this._clearPending(); } }, '保存する'),
      h('button', { type: 'button', onclick: () => { this._clearPending(); gate.querySelector('.rec-pend').remove(); } }, '捨てる')));
    const start = splash.querySelector('#btn-start');
    splash.insertBefore(gate, start || null);
    if (this.cohort) { gate.remove(); this.start(this.cohort); }              // ?rec=novice のように、種類が決まっていれば、すぐ始める
  }

  // ---------------------------------------------------------------- 記録を始める
  start(cohort) {
    if (this.ready) return;
    this.cohort = cohort; this.ready = true;
    this.t0 = performance.now();
    document.body.classList.remove('rec-wait'); document.body.classList.add('rec-on');
    const app = this.app, sc = app.scene;
    this.log('session', { v: RECORDER_VERSION, sid: this.sid, cohort, pid: this.pid, at: new Date().toISOString(), ua: (navigator.userAgent || '').slice(0, 160), w: innerWidth, h: innerHeight, dpr: window.devicePixelRatio || 1, touch: !!(window.matchMedia && matchMedia('(pointer: coarse)').matches), lang: navigator.language || '', path: location.pathname, figures: !!sc.figuresOn, bridge: !this.noBridge });
    this._mountBadge();
    this._attachGame();
    this._attachDom();
    this.timers = [setInterval(() => this.flush(), FLUSH_MS), setInterval(() => this._pollState(), STATE_MS), setInterval(() => this._perf(), PERF_MS)];
    this._pollState(true);
  }

  // 1行を残す。t = 始めてからの時間（ミリ秒）
  log(e, data = {}) {
    if (this.ended) return;
    const line = Object.assign({ t: this.t0 ? Math.round(performance.now() - this.t0) : 0, e }, data);
    this.all.push(line); this.buf.push(line);
    if (this.all.length > 60000) this.all.splice(0, 5000);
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
  // ブリッジがあれば、2秒ごとに送る。なければ（公開ページ）、メモリに持つだけ（「保存」で、ファイルへ）
  async flush(sync = false) {
    if (!this.ready || this.inflight || !this.buf.length || this.noBridge) return;
    const lines = this.buf.splice(0, 800);
    const body = JSON.stringify({ sid: this.sid, cohort: this.cohort, pid: this.pid, lines });
    this.inflight = true;
    try {
      const res = await fetch('/api/telemetry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: sync && body.length < 60000 });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.ok) throw new Error('save failed');
      this.failures = 0; this.delivered += lines.length; this._badgeState();
    } catch (err) {
      this.buf.unshift(...lines);
      if (++this.failures >= 4) { this.noBridge = true; this._badgeState(); }       // ブリッジが受けとらない（古い版・止まっている）: 送るのをやめる。「保存」で、ファイルに
    } finally { this.inflight = false; }
  }

  // ファイルに書き出す（JSONL）
  save() {
    this.log('save', { n: this.all.length });
    this._download(this.all, `chordlines-rec-${this.cohort || 'x'}-${this.pid || 'p'}-${this.sid.slice(0, 6)}`);
    this.delivered = this.all.length; this._clearPending(); this._badgeState();
  }
  _download(lines, name) {
    const blob = new Blob([lines.map((l) => JSON.stringify(l)).join('\n') + '\n'], { type: 'application/x-ndjson' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name + '.jsonl'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  _savePending() {
    if (!this.noBridge && this.buf.length === 0) return;                // ブリッジに届いている
    try { localStorage.setItem(KEY_PENDING, JSON.stringify(this.all.slice(-8000))); } catch (err) { /* 保存できなくても、遊びは続ける */ }
  }
  _pending() { try { const v = JSON.parse(localStorage.getItem(KEY_PENDING) || 'null'); return Array.isArray(v) && v.length ? v : null; } catch (err) { return null; } }
  _clearPending() { try { localStorage.removeItem(KEY_PENDING); } catch (err) { /* なにもしない */ } }

  // ---------------------------------------------------------------- 画面の隅の印・終わりの質問
  _mountBadge() {
    const who = `${COHORTS[this.cohort] || ''}${this.pid ? ' ' + this.pid : ''}`;
    this.badge = h('div', { id: 'rec-badge', title: '開発用の記録中です（名前・声・映像は記録しません）' },
      h('i', { class: 'dot' }), h('span', { class: 'who' }, `記録中 ${who}`), h('span', { class: 'sv' }, ''),
      h('button', { type: 'button', dataset: { rec: 'save' }, onclick: () => this.save() }, '保存'),
      h('button', { type: 'button', dataset: { rec: 'end' }, onclick: () => this.openSurvey() }, '終わる'));
    document.body.appendChild(this.badge);
    document.title = '● ' + document.title;
    this._badgeState();
  }
  _badgeState() {
    if (!this.badge) return;
    const sv = this.badge.querySelector('.sv');
    sv.textContent = this.ended ? '記録は終わりました' : this.noBridge ? `メモリ ${this.all.length} 行（「保存」でファイルに）` : `ブリッジに保存 ${this.delivered} 行`;
    this.badge.classList.toggle('mem', !this.ended && this.noBridge);
  }

  // 遊んだあとの短い質問（観察する人が、いっしょに答えてもよい）
  openSurvey() {
    if (this.ended || this.survey) return;
    this.log('survey_open');
    const scale = (key, label, lo, hi) => h('div', { class: 'rs-q' }, h('p', {}, label),
      h('div', { class: 'rs-scale' }, h('small', {}, lo), ...[1, 2, 3, 4, 5].map((n) => h('label', {}, h('input', { type: 'radio', name: key, value: String(n) }), String(n))), h('small', {}, hi)));
    const text = (key, label) => h('div', { class: 'rs-q' }, h('p', {}, label), h('textarea', { name: key, maxlength: '300', rows: '2' }));
    const form = h('form', { id: 'rec-survey', onsubmit: (ev) => { ev.preventDefault(); this.finish(form); } },
      h('b', {}, '遊んでみて、どうでしたか？（答えたいところだけで、かまいません）'),
      scale('why', '点が上がった（下がった）理由は、分かりましたか？', '分からなかった', 'よく分かった'),
      scale('fun', '楽しかったですか？', 'つまらない', '楽しい'),
      text('lost', '迷ったところ・分からなかったところは？'),
      text('note', '観察メモ（観察する人が書く）'),
      h('div', { class: 'rs-act' }, h('button', { type: 'submit' }, '送って、記録を終わる'), h('button', { type: 'button', onclick: () => { form.remove(); this.survey = null; this.log('survey_cancel'); } }, 'もどる')));
    this.survey = form;
    document.body.appendChild(form);
  }
  finish(form) {
    const val = (k) => { const el = form.querySelector(`[name=${k}]:checked`) || form.querySelector(`textarea[name=${k}]`); return el ? el.value : ''; };
    this.log('survey', { why: val('why') ? +val('why') : null, fun: val('fun') ? +val('fun') : null, lost: val('lost').slice(0, 300), note: val('note').slice(0, 300) });
    this.log('end_rec', { n: this.all.length + 1 });
    form.remove(); this.survey = null;
    this.flush().then(() => { this.ended = true; this.timers.forEach(clearInterval); this._badgeState(); this.save(); });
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
