// 「音楽理論の基礎」の画面（タイトルの「知る」）。2026-12-04 のご指定: 基礎を学んでから、チュートリアルに入る（2026-12-07 から 7つの章）。
//   ・「つぎへ」と、先の点は、課題が終わるまで押せない（2026-12-07 のご指定。canAdvance / blocker / nudge。◀・前の点・目次は、動ける）
//   ・目次（7つの章と、進み具合）→ 章の1枚ずつ（文 + さわって学ぶ図）→ まとめ → 次の章 → 最後に「チュートリアルへ」
//   ・中身は game/theory_course.js・図は ui/theorywidgets.js・音の計算は core/theory.js
//   ・進み具合は、保存（save.theory = { done: { 章の id: true }, last: { 章の id: 何枚目 }, tasks: { 1枚の id: true } }）
//   ・画面の部品だけ。開く・閉じるときの状態（タイトルの音楽を止める など）は、呼ぶ側（app.js）が決める（使い方の画面と同じやり方）
//   ・音は audio（app.js が渡す）: { ok(), muted(), now(), play(MIDI の列, opts) → 鳴らせたか, at(MIDI の列, 時刻, 長さ), stop(), toggleMute() → ミュートか }
import { h, clear } from './dom.js';
import { richNodes } from './richtext.js';
import { buildWidgets } from './theorywidgets.js';
import { CHAPTERS, COURSE_TITLE, chapterById, taskCount, hasDoTask } from '../game/theory_course.js';
import { GLOSSARY, noteOf } from '../game/glossary.js';

const noteText = (n) => `※ ${GLOSSARY[n] ? noteOf(n) : n}`;
const NOOP = Object.assign(() => {}, { counted: false });          // 数えない課題（クイズのある1枚の「聴く」）。図は、「聴いた: 1 / 3」の数を出さない
// 課題の残っている図（光らせる目印）: やってみる課題の図を先に。なければ、終わっていない図の先頭
const DO_WIDGETS = '.th-art > .tq:not(.is-done), .th-art > .tw-build:not(.is-done), .th-art > .tw-startnote:not(.is-done), .th-art > .tw-lower:not(.is-done), .th-art > .tw-compose:not(.is-done), .th-art > .tw-keys:not(.is-done)';

export class TheoryCourse {
  constructor({ root, audio, getSave = () => ({}), writeSave = () => {}, canOpen = () => true, onOpen = () => {}, onClose = () => {}, onTutorial = () => {}, onEvent = () => {}, getTable = () => null }) {
    Object.assign(this, { root, audio, getSave, writeSave, canOpen, onOpen, onClose, onTutorial, onEvent, getTable });
    this.isOpen = false;
    this.chapter = null;              // null = 目次
    this.index = 0;
    this.timers = [];
    this.seqToken = 0;
    this.cardToken = 0;               // 1枚を描きなおすたびに、ふえる（前の1枚の課題の知らせを、受けつけない）
    this.pending = 0;                 // いまの1枚の、まだ終わっていない課題の数
    this.lockTimer = null;
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });          // 外側（暗いところ）を押すと、閉じる
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const onButton = e.target && /^(BUTTON|INPUT|A|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'Escape') { e.preventDefault(); if (this.chapter) this.home(); else this.close(); }
      else if (this.chapter && e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
      else if (this.chapter && e.key === 'ArrowLeft') { e.preventDefault(); this.go(this.index - 1); }
      else if (this.chapter && e.key === 'Enter' && !onButton) { e.preventDefault(); this.next(); }
      else if (e.key === 'Tab') this._trapTab(e);
    });
  }

  // ---- 保存 ----
  get store() {
    const s = this.getSave();
    if (!s.theory || typeof s.theory !== 'object') s.theory = {};
    const t = s.theory;
    for (const k of ['done', 'last', 'tasks']) if (!t[k] || typeof t[k] !== 'object') t[k] = {};
    return t;
  }
  _persist() { this.writeSave(this.getSave()); }
  progress() {
    const t = this.store;
    return { done: CHAPTERS.filter((c) => t.done[c.id]).length, total: CHAPTERS.length };
  }
  // 次に学ぶ章（まだ終えていない最初の章。全部終えていれば null）
  nextChapter() { const t = this.store; return CHAPTERS.find((c) => !t.done[c.id]) || null; }

  // ---- 開く・閉じる ----
  open({ chapter = null, index = null } = {}) {
    if (!this.isOpen) {
      if (!this.canOpen()) return false;
      this.isOpen = true;
      this.root.classList.remove('hidden');
      this.onOpen();
      this.onEvent('th_open', {});
    }
    if (chapter) this.start(chapter, index); else this.home();
    return true;
  }
  close(silent = false) {
    if (!this.isOpen) return;
    this.stopSeq();
    this.isOpen = false;
    this.chapter = null;
    this.root.classList.add('hidden');
    clear(this.root);
    this.onEvent('th_close', {});
    if (!silent) this.onClose();
  }

  // ---- 目次 ----
  home() {
    this.stopSeq();
    this.chapter = null;
    const t = this.store, nx = this.nextChapter();
    const chapters = h('div', { class: 'th-chapters' }, ...CHAPTERS.map((c) => {
      const last = t.last[c.id] || 0, done = !!t.done[c.id];
      const st = done ? '✓ 完了' : last > 0 ? `${last + 1} / ${c.cards.length} まで` : `${c.cards.length}枚`;
      return h('button', { type: 'button', class: `th-ch${done ? ' done' : ''}${nx === c ? ' next' : ''}`, dataset: { ch: c.id }, style: { '--c': c.color }, onclick: () => this.start(c.id, done ? 0 : null) },
        h('span', { class: 'no' }, `第${c.no}章`), h('b', { class: 'ttl' }, c.title), h('span', { class: 'sub' }, c.sub), h('span', { class: 'st' }, st));
    }));
    const allDone = !nx;
    const card = h('div', { class: 'card th-card th-home', role: 'dialog', 'aria-modal': 'true', 'aria-label': COURSE_TITLE },
      h('div', { class: 'th-head' }, h('b', {}, 'BASICS'), h('h3', {}, COURSE_TITLE), this._soundBtn(), h('button', { class: 'chip', id: 'th-close', onclick: () => this.close() }, '✕ とじる')),
      h('div', { class: 'th-body' },
        h('p', { class: 'th-lead' }, ...richNodes(`音の名前から、コード進行のしくみまでを、${CHAPTERS.length}つの章で学びます。鍵盤をさわって音を聴きながら、1枚ずつ進みましょう。課題を終えると、つぎへ進めます。終わったら、チュートリアルで駒を並べてみましょう。`)),
        h('p', { class: 'th-soundhint' }, '音が出ないときは、端末の音量と消音（マナー）モードを確かめてください。'),          // 音を聴いて学ぶので、いちばん最初に（2026-12-08 の点検: 消音スイッチ・音量で音が出ないとき、気づけない）
        chapters),
      h('div', { class: 'th-foot' },
        h('span', { class: 'th-prog' }, `${this.progress().done} / ${CHAPTERS.length} 章 完了`),
        allDone ? null : h('button', { class: 'chip primary', id: 'th-resume', onclick: () => this.start(nx.id, null) }, (t.last[nx.id] || 0) > 0 ? `つづきから（第${nx.no}章）▶` : `第${nx.no}章から ▶`),
        h('button', { class: `chip${allDone ? ' primary' : ''}`, id: 'th-tutorial', onclick: () => this.toTutorial() }, 'チュートリアルへ ▶')));
    clear(this.root).append(card);
    this._focus(card.querySelector('#th-resume') || card.querySelector('#th-tutorial'));
  }

  // ---- 章 ----
  start(id, index = null) {
    const c = chapterById(id);
    if (!c) return;
    this.chapter = c;
    const t = this.store;
    this.index = index === null ? Math.min(t.last[c.id] || 0, c.cards.length - 1) : Math.max(0, Math.min(c.cards.length - 1, index));
    this.onEvent('th_chapter', { ch: c.id, i: this.index });
    this.render();
  }
  go(i) {
    if (!this.chapter) return;
    const n = Math.max(0, Math.min(this.chapter.cards.length - 1, i));
    if (n === this.index) return;
    this.index = n;
    this.render();
  }
  // 先へ進めるか（2026-12-07 のご指定）: 課題のない1枚・課題が終わった1枚・前にできた1枚は、進める。課題が残るあいだは、「つぎへ」（と → キー・Enter）は押せない。
  //   下の点も同じ（2026-12-07 の2回目のご指定）: いまの1枚から、先の1枚へは、そのあいだの1枚（いまの1枚をふくむ）の課題が、すべて終わっていれば、動ける。もどる（◀・前の点）は、いつでも。目次も、動ける
  canAdvance() {
    const card = this.chapter ? this.chapter.cards[this.index] : null;
    if (!card) return true;
    if (card.advanced) return true;                          // 「発展」の1枚（dim・aug など）は、読まなくても進める。課題で止めない（2026-12-09）
    return taskCount(card) === 0 || this.pending === 0 || !!this.store.tasks[card.id];
  }
  // k 枚目を、通りすぎてよいか（課題がない・終わっている）。いまの1枚は、いまの状態で決める
  passable(k) {
    const card = this.chapter.cards[k];
    if (!card || card.advanced || taskCount(card) === 0) return true;
    return k === this.index ? this.canAdvance() : !!this.store.tasks[card.id];
  }
  // j 枚目（いまより先）へ行くのを止めている1枚の番号（行けるなら -1）
  blocker(j) {
    for (let k = this.index; k < j; k++) if (!this.passable(k)) return k;
    return -1;
  }
  dotGo(j) {
    const b = j > this.index ? this.blocker(j) : -1;
    if (b < 0) { this.go(j); return; }
    if (b === this.index) this.nudge(); else this.nudge(`まだ終わっていない課題が、あります。${b + 1}枚目を、先にやってみましょう`);
  }
  _syncDots() {
    this.root.querySelectorAll('.th-dot').forEach((d, j) => {
      const lock = j > this.index && this.blocker(j) >= 0;
      d.classList.toggle('locked', lock);
      d.setAttribute('aria-disabled', lock ? 'true' : 'false');
    });
  }
  // 押せないときに「つぎへ」（や、先の点）を押した: 理由を、ひとこと出して、課題の図を、ひかえめに光らせる（どこをやるのかが、分かるように）
  nudge(message = null) {
    const card = this.root.querySelector('.th-card');
    if (!card) return;
    this.onEvent('th_locked', { card: card.dataset.card });
    let m = card.querySelector('.th-lockmsg');
    if (!m) { m = h('div', { class: 'th-lockmsg', role: 'status' }, ''); card.append(m); }
    const cur = this.chapter ? this.chapter.cards[this.index] : null;
    m.textContent = message || (cur && !hasDoTask(cur) ? '上の図を押して聴くと、つぎへ進めます' : '上の「やってみよう」を終えると、つぎへ進めます');          // 聴くだけの1枚は、「やってみよう」の枠がない。言い方を、合わせる（2026-12-08 の点検）
    m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
    clearTimeout(this.lockTimer); this.lockTimer = setTimeout(() => m.classList.remove('show'), 2800);
    const targets = [...card.querySelectorAll(DO_WIDGETS)];
    const list = targets.length ? targets : [...card.querySelectorAll('.th-art > .tw:not(.is-done)')].slice(0, 1);
    list.forEach((w) => { w.classList.remove('nudge'); void w.offsetWidth; w.classList.add('nudge'); });
    const first = list[0]; if (first && first.scrollIntoView) { try { first.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 何もしない */ } }
    const t = card.querySelector('.th-task'); if (t) { t.classList.remove('nudge'); void t.offsetWidth; t.classList.add('nudge'); }
  }
  next() {
    if (!this.chapter) return;
    if (!this.canAdvance()) { this.nudge(); return; }
    if (this.index < this.chapter.cards.length - 1) { this.go(this.index + 1); return; }
    const k = CHAPTERS.indexOf(this.chapter);           // 章の最後（まとめ）: 次の章へ。最後の章なら、チュートリアルへ
    if (k + 1 < CHAPTERS.length) this.start(CHAPTERS[k + 1].id, 0); else this.toTutorial();
  }
  toTutorial() { this.onEvent('th_tutorial', {}); this.close(true); this.onTutorial(); }

  render() {
    this.stopSeq();
    const c = this.chapter, card = c.cards[this.index], last = this.index === c.cards.length - 1;
    const t = this.store;
    t.last[c.id] = Math.max(t.last[c.id] || 0, this.index);
    if (card.summary) t.done[c.id] = true;                // まとめまで来たら、その章は「完了」
    this._persist();
    this.onEvent('th_card', { id: card.id });
    const wasDone = !!t.tasks[card.id];
    const hasDo = hasDoTask(card);                         // やってみる課題（クイズ・組み立てなど）がある1枚では、「聴いてみる」は課題に数えない（theory_course.js の taskCount と同じ決まり）
    this.pending = 0;
    const token = ++this.cardToken;
    const ctx = {
      table: this.getTable(),
      rich: (text) => richNodes(text),
      log: (type, data) => this.onEvent(`th_${type}`, { card: card.id, ...data }),
      play: (notes, opts) => this.play(notes, opts),
      seq: (steps, opts) => this.seq(steps, opts),
      stopSeq: () => this.stopSeq(),
      seqActive: () => this.seqActive(),
      task: (kind = 'do') => {
        if (kind === 'listen' && hasDo) return NOOP;
        this.pending++;
        let fired = false;
        return () => {
          if (fired || token !== this.cardToken) return;
          fired = true; this.pending = Math.max(0, this.pending - 1);
          if (this.pending === 0) { t.tasks[card.id] = true; this._persist(); this.onEvent('th_done', { card: card.id }); }
          this._syncFoot();
        };
      },
    };
    const k = CHAPTERS.indexOf(c);
    const nextLabel = last ? (k + 1 < CHAPTERS.length ? `第${k + 2}章へ ▶` : 'チュートリアルへ ▶') : 'つぎへ ▶';
    const body = h('div', { class: 'th-body' });
    const left = h('div', { class: 'th-left' });                // 文・ことわり・※をまとめる入れ物。ふだんは、ないのと同じ（display: contents）。横持ちのスマホでは、左の段になる（右の段 = 図）
    if (card.summary) left.append(h('div', { class: 'th-summary' }, h('b', { class: 'th-sumhead' }, `第${c.no}章のまとめ`), h('ul', {}, ...card.summary.map((s) => h('li', {}, ...richNodes(s))))));
    if (card.text) left.append(h('p', { class: card.summary ? 'th-text after' : 'th-text' }, ...richNodes(card.text)));
    if (card.notice) left.append(h('div', { class: 'th-notice', role: 'note' }, ...richNodes(card.notice)));          // ことわり書き（「ここから先は、英語の音名で書きます」など）
    if (card.notes && card.notes.length) left.append(h('ul', { class: 'th-notes' }, ...card.notes.map((n) => h('li', {}, ...richNodes(noteText(n))))));
    if (left.childNodes.length) body.append(left);
    if (card.art) body.append(buildWidgets(card.art, ctx));
    if (card.finale) body.append(h('div', { class: 'th-finale' }, h('button', { class: 'chip', id: 'th-back-home', onclick: () => this.home() }, '☰ 目次にもどる')));          // 「チュートリアルへ ▶」は、下の欄の右（同じボタンを2つ出さない）
    const el = h('div', { class: 'card th-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${COURSE_TITLE} 第${c.no}章`, dataset: { chapter: c.id, card: card.id, i: String(this.index + 1) }, style: { '--c': c.color } },
      h('div', { class: 'th-head' },
        h('b', {}, `第${c.no}章 ${c.title}`), h('h3', {}, card.advanced ? h('span', { class: 'th-adv', title: '読まなくても、先へ進めます' }, '発展') : null, card.title), h('span', { class: 'th-count' }, `${this.index + 1} / ${c.cards.length}`),
        this._soundBtn(), h('button', { class: 'chip', id: 'th-home', onclick: () => this.home(), title: '章の一覧' }, '☰ 目次'), h('button', { class: 'chip', id: 'th-close', onclick: () => this.close(), 'aria-label': 'とじる' }, '✕')),
      body,
      h('div', { class: 'th-foot' },
        h('button', { class: 'chip', id: 'th-prev', disabled: this.index === 0, onclick: () => this.go(this.index - 1), 'aria-label': 'まえの1枚' }, '◀'),
        h('div', { class: 'th-dots' }, ...c.cards.map((q, j) => h('button', { class: `th-dot${j === this.index ? ' on' : ''}${t.tasks[q.id] ? ' ok' : ''}${q.advanced ? ' adv' : ''}`, 'aria-label': `${j + 1}枚目: ${q.advanced ? '発展 ' : ''}${q.title}`, onclick: () => this.dotGo(j) }))),
        h('span', { class: 'th-task', 'aria-live': 'polite' }),
        h('button', { class: 'chip primary', id: 'th-next', onclick: () => this.next(), title: '', 'aria-disabled': 'false' }, nextLabel)));
    this.wasDone = wasDone;
    clear(this.root).append(el);
    this._syncFoot();
    el.querySelector('.th-body').scrollTop = 0;
    this._focus(el.querySelector('#th-next'));
  }

  // 下の欄: 課題が残っていれば「やってみよう」・終われば「✓」。課題の残るあいだは、「つぎへ」を押せない（うすい色。押すと、理由が出る）
  _syncFoot() {
    const card = this.chapter ? this.chapter.cards[this.index] : null;
    const box = this.root.querySelector('.th-task'), nx = this.root.querySelector('#th-next');
    if (!card || !box) return;
    const total = taskCount(card);
    const ok = this.canAdvance();
    box.className = `th-task${total ? (this.pending === 0 ? ' ok' : '') : ' none'}`;
    box.textContent = !total ? '' : this.pending === 0 ? '✓ できました' : this.wasDone ? '✓ 前にできました' : card.advanced ? '聴いてみよう（とばせます）' : hasDoTask(card) ? 'やってみよう' : '聴いてみよう';          // 聴くだけの1枚（▶ を押す）は、「聴いてみよう」
    if (nx) {
      const was = nx.classList.contains('locked');
      nx.classList.toggle('locked', !ok);
      nx.setAttribute('aria-disabled', ok ? 'false' : 'true');
      nx.title = ok ? '' : 'この1枚の課題を終えると、進めます';
      if (was && ok) { nx.classList.remove('ready'); void nx.offsetWidth; nx.classList.add('ready'); }          // 押せるようになった合図（1回だけ光る）
    }
    const dot = this.root.querySelector(`.th-dot:nth-child(${this.index + 1})`); if (dot && this.pending === 0 && total) dot.classList.add('ok');
    this._syncDots();
  }

  _soundBtn() {
    const muted = this.audio.muted();
    return h('button', { class: `chip th-sound${muted ? ' muted' : ''}`, title: '音を出す・止める（M キー）', 'aria-pressed': muted ? 'false' : 'true', onclick: () => { this.audio.toggleMute(); this.syncSound(); } }, muted ? '音: OFF' : '音: ON');
  }
  // 「音: ON / OFF」のボタンを、いまの状態に合わせる（M キーなど、このボタンの外で切りかえたときも。2026-12-08 の点検: M キーで消しても、ボタンが「音: ON」のままだった）
  syncSound() {
    const muted = !!this.audio.muted();
    this.root.querySelectorAll('.th-sound').forEach((b) => { b.classList.toggle('muted', muted); b.textContent = muted ? '音: OFF' : '音: ON'; b.setAttribute('aria-pressed', muted ? 'false' : 'true'); });
  }
  _focus(el) { if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* 何もしない */ } } }
  // Tab（と Shift+Tab）は、カードの中だけで回す（2026-12-08 の点検: 開いているあいだ、うしろの画面のボタンに、フォーカスが逃げていた）。見えないもの・押せないものは、とばす
  _trapTab(e) {
    const card = this.root.querySelector('.th-card');
    if (!card) return;
    const list = [...card.querySelectorAll('button, input, select, textarea, [href], [tabindex]')].filter((el) => {
      if (el.disabled || el.getAttribute('tabindex') === '-1') return false;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    });
    if (!list.length) return;
    const cur = document.activeElement, first = list[0], last = list[list.length - 1];
    if (!card.contains(cur)) { e.preventDefault(); this._focus(e.shiftKey ? last : first); return; }
    if (e.shiftKey && cur === first) { e.preventDefault(); this._focus(last); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); this._focus(first); }
  }
  _mutedHint() {
    const b = this.root.querySelector('.th-sound');
    if (b) { b.classList.remove('blink'); void b.offsetWidth; b.classList.add('blink'); }
  }

  // ---- 音 ----
  // 音を、すぐ鳴らす（鍵盤・コードのボタン）。手順（seq）が鳴っている途中なら、それを止めてから（押した音が、流れている音にまぎれないように）
  play(notes, { duration = 1.0, arpeggio = false } = {}) {
    if (!this.audio.ok()) return false;
    if (this.audio.muted()) { this._mutedHint(); return false; }
    if (this.seqActive()) this.stopSeq();
    this.audio.play(notes, { duration, arpeggio });
    return true;
  }
  seqActive() { return performance.now() < (this.seqUntil || 0); }
  // 手順 = [{ notes, dur（音の長さ）, next（次の手順までの時間。なければ dur）, onStart }]。光（onStart）は、音がなくても進める
  //   keep: いま鳴っている音を止めない（押したばかりの鍵盤の音を残したまま、続きを予約する。音程の「2つの音を、いっしょに」）
  seq(steps, { onEnd = null, keep = false } = {}) {
    this.stopSeq({ keep });
    const token = this.seqToken;
    const can = this.audio.ok() && !this.audio.muted();
    if (!can && this.audio.muted()) this._mutedHint();
    const now = can ? this.audio.now() : 0;
    const t0 = now + 0.06;
    let t = 0;
    for (const s of steps) {
      if (can && s.notes && s.notes.length) this.audio.at(s.notes, t0 + t, Math.max(0.2, s.dur || 0.6));
      const ms = (0.06 + t) * 1000;
      if (s.onStart) this.timers.push(setTimeout(() => { if (token === this.seqToken) s.onStart(); }, ms));
      t += s.next !== undefined ? s.next : (s.dur || 0);
    }
    this.timers.push(setTimeout(() => { if (token === this.seqToken && onEnd) onEnd(); }, (0.06 + t) * 1000 + 60));
    this.seqUntil = performance.now() + (0.06 + t) * 1000;
    return t;
  }
  stopSeq({ keep = false } = {}) {
    this.seqToken++;
    for (const x of this.timers) clearTimeout(x);
    this.timers = [];
    this.seqUntil = 0;
    if (!keep && this.audio.ok()) this.audio.stop();
  }
}
