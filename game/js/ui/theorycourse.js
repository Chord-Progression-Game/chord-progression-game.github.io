// 「音楽理論の基礎」の画面（タイトルの「知る」）。2026-12-04 のご指定: 基礎を学んでから、チュートリアルに入る（2026-12-07 から 7つの章）。
//   ・「つぎへ」と、先の点は、課題が終わるまで押せない（2026-12-07 のご指定。canAdvance / blocker / nudge。◀・前の点・目次は、動ける）
//   ・まだ終わっていないことは、いつも下の欄に「残り: …」で出す。押せない「次へ」を押すと、一覧が出て、その場所が光る（2026-12-31 のご指摘: 何がまだ完了していないのかを示す。rest / _syncFoot / nudge / _point。文は、図ごとに ui/theorywidgets.js の left）
//   ・目次（7つの章と、進み具合）→ 章の1枚ずつ（文 + さわって学ぶ図）→ まとめ → 次の章 → 最後に「チュートリアルへ」
//   ・中身は game/theory_course.js・図は ui/theorywidgets.js・音の計算は core/theory.js
//   ・進み具合は、保存（save.theory = { done: { 章の id: true }, last: { 章の id: 何枚目 }, tasks: { 1枚の id: true } }）
//   ・画面の部品だけ。開く・閉じるときの状態（タイトルの音楽を止める など）は、呼ぶ側（app.js）が決める（使い方の画面と同じやり方）
//   ・音は audio（app.js が渡す）: { ok(), muted(), now(), play(MIDI の列, opts) → 鳴らせたか, at(MIDI の列, 時刻, 長さ), stop(), toggleMute() → ミュートか }
import { installTouchTaps } from './touchtap.js';
import { h, clear } from './dom.js';
import { richNodes, seenSet } from './richtext.js';
import { buildWidgets } from './theorywidgets.js';
import { CHAPTERS, COURSE_TITLE, chapterById, forStudy, taskCount, hasDoTask } from '../game/theory_course.js';
import { GLOSSARY, noteOf, glossaryIds, splitRich } from '../game/glossary.js';
import { isPortraitPhone } from './layout.js';
import { splitSentences } from './sentences.js';
import { kindLabel } from './kindlabel.js';

const noteText = (n) => `※ ${GLOSSARY[n] ? noteOf(n) : n}`;
// 鍵盤の上のかっこ（kb.brace）・下の札（kb.tags / showScale）を使う図（ui/theorywidgets.js）。新しい図で使うようになったら、ここにも足す（test_round33_ui.py が、使っているのに、ここにない図を見つける）
const DOCK_USES_BRACE = ['tw-interval', 'tw-ivtable', 'tw-resolve'];
const DOCK_USES_TAGS = ['tw-lower', 'tw-movable', 'tw-relative', 'tw-resolve', 'tw-scale', 'tw-startnote'];
// その章で、はじめて出てくる用語（『…』で言葉の意味を決めているものと、前の章の文には出ていないもの）
const introMemo = new Map();
function introduced(c) {
  if (!introMemo.has(c.id)) {
    const terms = (x) => x.cards.flatMap((k) => [k.text || '', ...(k.summary || [])]).flatMap((s) => splitRich(s)).filter((t) => t.type === 'term');
    const before = new Set(CHAPTERS.slice(0, CHAPTERS.findIndex((x) => x.id === c.id)).flatMap((x) => terms(x).map((t) => t.id)));
    introMemo.set(c.id, new Set(terms(c).filter((t) => t.bracket || !before.has(t.id)).map((t) => t.id)));
  }
  return introMemo.get(c.id);
}
const NOOP = Object.assign(() => {}, { counted: false });          // 数えない課題（クイズのある1枚の「聴く」）。図は、「聴いた: 1 / 3」の数を出さない
// 課題の残っている図（光らせる目印）: やってみる課題の図を先に。なければ、終わっていない図の先頭
const DO_WIDGETS = '.th-art > .tq:not(.is-done), .th-art > .tw-tryui:not(.is-done), .th-art > .tw-majmin:not(.is-done), .th-art > .tw-build:not(.is-done), .th-art > .tw-startnote:not(.is-done), .th-art > .tw-keychords:not(.is-done), .th-art > .tw-lower:not(.is-done), .th-art > .tw-compose:not(.is-done), .th-art > .tw-keys:not(.is-done)';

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
    this.tasks = [];                  // いまの1枚の、数える課題: { left: まだ終わっていないことを返す関数, done }
    this._ready = false;              // いまの1枚が、画面に出ているか（描いている途中は、下の欄を書きかえない）
    this.lockTimer = null;
    this.guided = null;               // 調査モード用: { list: 通す章の並び, onFinish }。目次・閉じるを出さず、最後の章を終えたら onFinish（openGuided）
    root.addEventListener('click', (e) => { if (e.target === root && !this.guided) this.close(); });          // 外側（暗いところ）を押すと、閉じる（調査用の流れでは、閉じない）
    installTouchTaps(root, { skip: '.tw-compose, .gl-term' });          // 指ごとの「押した」を、click にする（指が重なる押しかたで、押しが落ちる・前の鍵盤と取り違えるのを防ぐ。ドラッグで駒を運ぶ「自分で並べる」は、対象外）
    // 縦持ちのスマホでは、進み具合の点（四角）を、上の欄の下に置く（下の「つぎへ」の近くに点があると、「つぎへ」を押すつもりが、点に当たる。2026-12-17 のゼミのご指摘）。向きが変わったら、置きなおす
    try {
      const mq = window.matchMedia('(max-width: 900px) and (min-height: 521px), (max-width: 900px) and (orientation: portrait)');
      const again = () => { if (this.isOpen && this.chapter) this._placeDots(); };
      if (mq.addEventListener) mq.addEventListener('change', again); else if (mq.addListener) mq.addListener(again);
    } catch (e) { /* 何もしない */ }
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      const onButton = e.target && /^(BUTTON|INPUT|A|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (e.key === 'Escape') { e.preventDefault(); if (this.guided) return; if (this.chapter) this.home(); else this.close(); }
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
    return { done: this.chapters.filter((c) => t.done[c.id]).length, total: this.chapters.length };
  }
  // 次に学ぶ章（まだ終えていない最初の章。全部終えていれば null）
  nextChapter() { const t = this.store; return this.chapters.find((c) => !t.done[c.id]) || null; }
  get chapters() { return this.guided ? this.guided.list : CHAPTERS; }          // いま通す章の並び（調査用の流れでは、決められた章だけ）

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
  // 調査モード用: 決められた章（ids）だけを、順に通す。目次・閉じるはなし。最後の章のまとめを終えたら、onFinish を呼ぶ。続きから（終えていない最初の章の、つづきの1枚）
  //   label = いま何の時間かの札（「学習 1/3」。上の欄の先頭に出す）
  openGuided({ chapters, label = '', onFinish = () => {}, onPause = null, onDev = null }) {
    const list = chapters.map((id) => chapterById(id)).filter(Boolean).map(forStudy);          // この後のテストにもチュートリアルにも出てこない1枚は、通さない: 「発展」（dim・aug。2026-12-29）・増/減・移動ド（合わせて数分。2026-12-31）
    if (!list.length) return false;
    this.guided = { list, label, onFinish, onPause, onDev };
    if (!this.isOpen) {
      if (!this.canOpen()) { this.guided = null; return false; }
      this.isOpen = true;
      this.root.classList.remove('hidden');
      this.onOpen();
      this.onEvent('th_open', { guided: 1 });
    }
    const t = this.store, nx = list.find((c) => !t.done[c.id]);
    this.start((nx || list[0]).id, nx ? null : 0);
    return true;
  }
  close(silent = false) {
    if (!this.isOpen) return;
    this.stopSeq();
    this.isOpen = false;
    this.chapter = null;
    this.guided = null;
    this.root.classList.add('hidden');
    if (this._dockRO) { try { this._dockRO.disconnect(); } catch (e) { /* 何もしない */ } this._dockRO = null; }
    clear(this.root);
    this.onEvent('th_close', {});
    if (!silent) this.onClose();
  }

  // ---- 目次 ----
  home() {
    this.stopSeq();
    this.chapter = null;
    this.onEvent('th_home', {});          // 目次にもどった（分析: 1枚ごとの滞在時間は、ここで区切る）
    const t = this.store, nx = this.nextChapter();
    const chapters = h('div', { class: 'th-chapters' }, ...CHAPTERS.map((c) => {
      const last = t.last[c.id] || 0, done = !!t.done[c.id];
      const st = done ? '✓ 完了' : last > 0 ? `${last + 1} / ${c.cards.length} まで` : `${c.cards.length}枚`;
      return h('button', { type: 'button', class: `th-ch${done ? ' done' : ''}${nx === c ? ' next' : ''}`, dataset: { ch: c.id }, style: { '--c': c.color }, onclick: () => this.start(c.id, done ? 0 : null) },
        h('span', { class: 'no' }, `第${c.no}章`), h('b', { class: 'ttl' }, c.title), h('span', { class: 'sub' }, c.sub), h('span', { class: 'st' }, st));
    }));
    const allDone = !nx;
    const card = h('div', { class: 'card th-card th-home', role: 'dialog', 'aria-modal': 'true', 'aria-label': COURSE_TITLE },
      h('div', { class: 'th-head' }, h('h3', {}, COURSE_TITLE), this._soundBtn(), h('button', { class: 'chip', id: 'th-close', onclick: () => this.close() }, '✕ 閉じる')),
      h('div', { class: 'th-body' },
        h('p', { class: 'th-lead' }, ...richNodes(`音の名前からコード進行のしくみまでを、${CHAPTERS.length}つの章で学びます。鍵盤をさわって音を聴きながら、1枚ずつ進みましょう。`)),
        h('p', { class: 'th-soundhint' }, '音を聴きながら学ぶので、静かで音を出せる場所がおすすめです。音が出ないときは、端末の音量と消音（マナー）モードを確かめてください。'),          // 音を聴いて学ぶので、いちばん最初に（2026-12-08 の点検: 消音スイッチ・音量で音が出ないとき、気づけない）
        chapters),
      h('div', { class: 'th-foot' },
        h('span', { class: 'th-prog' }, `${this.progress().done} / ${CHAPTERS.length} 章 完了`),
        allDone ? null : h('button', { class: 'chip primary', id: 'th-resume', onclick: () => this.start(nx.id, null) }, (t.last[nx.id] || 0) > 0 ? `続きから（第${nx.no}章）▶` : `第${nx.no}章から ▶`),
        h('button', { class: `chip${allDone ? ' primary' : ''}`, id: 'th-tutorial', onclick: () => this.toTutorial() }, 'チュートリアルへ ▶')));
    clear(this.root).append(card);
    this._focus(card.querySelector('#th-resume') || card.querySelector('#th-tutorial'));
  }

  // ---- 章 ----
  start(id, index = null) {
    const c = this.chapters.find((x) => x.id === id) || chapterById(id);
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
    this.onEvent('th_dot', { from: this.index, to: j, ok: b < 0 ? 1 : 0 });          // 下の点を押した（分析: 「つぎへ」を押すつもりが、点に当たった、を数える。2026-12-17 のゼミのご指摘）
    if (b < 0) { this.go(j); return; }
    if (b === this.index) this.nudge(); else this.nudge(`${b + 1}枚目の課題がまだ終わっていません。先にそちらをやってみましょう`);
  }
  _syncDots() {
    this.root.querySelectorAll('.th-dot').forEach((d, j) => {
      const lock = j > this.index && this.blocker(j) >= 0;
      d.classList.toggle('locked', lock);
      d.setAttribute('aria-disabled', lock ? 'true' : 'false');
    });
  }
  // まだ終わっていないこと（いまの1枚の、数える課題の分だけ）。[{ s: 短い文, l: 一覧の文, els: まだ押していないボタン }]
  rest() { return this.tasks.filter((t) => !t.done && t.left).flatMap((t) => t.left()); }
  // 押せないときに「つぎへ」（や、先の点）を押した: まだ終わっていないことを一覧で出して、その場所を示す（message があれば、そのひとことだけ）
  nudge(message = null) {
    const card = this.root.querySelector('.th-card');
    if (!card) return;
    const left = this.rest();
    this.onEvent('th_locked', { card: card.dataset.card, left: left.map((x) => x.s).join(' / ') });
    let m = card.querySelector('.th-lockmsg');
    if (!m) { m = h('div', { class: 'th-lockmsg', role: 'status' }); card.append(m); }
    clear(m).append(...(message ? [message] : [h('b', {}, 'まだ終わっていないこと'), h('ul', {}, ...left.map((x) => h('li', {}, x.l)))]));
    m.classList.toggle('list', !message);
    m.classList.remove('show'); void m.offsetWidth; m.classList.add('show');
    clearTimeout(this.lockTimer);
    const hide = () => { clearTimeout(this.lockTimer); m.classList.remove('show'); card.removeEventListener('pointerdown', hide, true); };          // 次に画面を押すまで（長くても 7秒）出しておく
    card.addEventListener('pointerdown', hide, true);
    this.lockTimer = setTimeout(hide, message ? 3500 : 7000);
    this._point();
  }
  // 残っている課題の場所を示す: 図を、ひかえめに光らせる・まだ押していないボタンに黄色い枠・見える所まで動かす。答えが分かる枠は付けない（left の els に入っていない）
  _point() {
    const card = this.root.querySelector('.th-card'), body = card && card.querySelector('.th-body');
    if (!body) return;
    const targets = [...card.querySelectorAll(DO_WIDGETS)];
    const list = targets.length ? targets : [...card.querySelectorAll('.th-art > .tw:not(.is-done)')].slice(0, 1);
    list.forEach((w) => { w.classList.remove('nudge'); void w.offsetWidth; w.classList.add('nudge'); });
    const els = this.pending > 0 ? this.rest().flatMap((x) => x.els || []) : [];
    els.forEach((e) => { e.classList.add('th-cue'); e.addEventListener('click', () => e.classList.remove('th-cue'), { once: true }); });
    const t = card.querySelector('.th-task'); if (t) { t.classList.remove('nudge'); void t.offsetWidth; t.classList.add('nudge'); }
    const first = els.find((e) => list[0] && list[0].contains(e)) || list[0];
    if (!first) return;
    // 見えている所（上に留めた鍵盤の下〜一覧の上）に入っていなければ、動かす
    const v = body.getBoundingClientRect(), r = first.getBoundingClientRect(), dock = body.querySelector(':scope > .th-dock'), m = card.querySelector('.th-lockmsg.show');
    const top = v.top + (dock && getComputedStyle(dock).position === 'sticky' ? dock.getBoundingClientRect().height : 0), bottom = m ? Math.min(v.bottom, m.getBoundingClientRect().top) : v.bottom;
    if (r.top >= top - 1 && r.bottom <= bottom + 1) return;
    body.scrollBy({ top: r.height > bottom - top ? r.top - top - 6 : r.top - top - (bottom - top - r.height) / 2, behavior: 'smooth' });          // 大きい図は頭から・小さいものは真ん中に
  }
  next() {
    if (!this.chapter) return;
    if (!this.canAdvance()) { this.nudge(); return; }
    if (this.index < this.chapter.cards.length - 1) { this.go(this.index + 1); return; }
    const list = this.chapters, k = list.indexOf(this.chapter);           // 章の最後（まとめ）: 次の章へ。最後の章なら、チュートリアルへ（調査用の流れでは、onFinish）
    if (k + 1 < list.length) this.start(list[k + 1].id, 0); else if (this.guided) this._finishGuided(); else this.toTutorial();
  }
  toTutorial() { this.onEvent('th_tutorial', {}); this.close(true); this.onTutorial(); }
  // 調査用の流れの終わり。ここでは閉じない: 段階の扉が画面いっぱいに出てから、呼んだ側が閉じる（app.js の showStudyBase → closeOverlays）。先に閉じると、扉が出る前に、画面が替わって見える
  _finishGuided() { const g = this.guided; if (!g || g.finished) return; g.finished = true; this.stopSeq(); this.onEvent('th_guided_done', {}); if (g.onFinish) g.onFinish(); }

  render() {
    this.stopSeq();
    this._cueBack = false;
    const c = this.chapter, card = c.cards[this.index], last = this.index === c.cards.length - 1;
    const t = this.store;
    t.last[c.id] = Math.max(t.last[c.id] || 0, this.index);
    if (card.summary) t.done[c.id] = true;                // まとめまで来たら、その章は「完了」
    this._persist();
    this.onEvent('th_card', { id: card.id });
    const wasDone = !!t.tasks[card.id];
    const hasDo = hasDoTask(card);                         // やってみる課題（クイズ・組み立てなど）がある1枚では、「聴いてみる」は課題に数えない（theory_course.js の taskCount と同じ決まり）
    this.pending = 0;
    this.tasks = [];
    this._ready = false;
    this._onBack = null;                                   // 「この画面の使い方」の1枚（ui/theorywidgets.js の tryui）だけ: 「◀ 戻る」を押すと、練習として受けとる
    const token = ++this.cardToken;
    const seen = seenSet();                                // この1枚で、もう青くした用語（同じ用語は、最初の1回だけ青くする）
    if (seen && card.summary) for (const id of glossaryIds()) if (!introduced(c).has(id)) seen.add(id);          // まとめで青くするのは、この章で習った用語だけ（前の章の「半音」「ルート」などまで青いと、要点より目立つ）
    const ctx = {
      table: this.getTable(),
      rich: (text) => richNodes(text, seen ? new Set(seen) : null),          // 図・問題の中: 本文で青くした用語は、青くしない（押すたびに書きかわる文なので、集合は写して使う）
      log: (type, data) => this.onEvent(`th_${type}`, { card: card.id, ...data }),
      play: (notes, opts) => this.play(notes, opts),
      seq: (steps, opts) => this.seq(steps, opts),
      stopSeq: () => this.stopSeq(),
      seqActive: () => this.seqActive(),
      onBack: (fn) => { this._onBack = fn; },
      cueBack: (on) => { this._cueBack = on; const b = this.root.querySelector('#th-prev'); if (b) b.classList.toggle('th-cue', on); },
      sync: () => { if (token === this.cardToken && this._ready) this._syncFoot(); },          // 残りを数え直す（クリックのたびにも数え直す。下の body の click）
      task: (kind = 'do', left = null) => {
        if (kind === 'listen' && hasDo) return NOOP;
        const me = { left, done: false };
        this.tasks.push(me); this.pending++;
        return () => {
          if (me.done || token !== this.cardToken) return;
          me.done = true; this.pending = Math.max(0, this.pending - 1);
          if (this.pending === 0) { t.tasks[card.id] = true; this._persist(); this.onEvent('th_done', { card: card.id }); }
          this._syncFoot();
        };
      },
    };
    const k = this.chapters.indexOf(c);
    const nextLabel = last ? (k + 1 < this.chapters.length ? `第${this.chapters[k + 1].no}章へ ▶` : this.guided ? '確認クイズへ ▶' : 'チュートリアルへ ▶') : '次へ ▶';
    const body = h('div', { class: 'th-body', onclick: () => { if (token === this.cardToken && this._ready) this._syncFoot(); } });          // 図を押すたびに、下の欄の「残り」を数え直す
    const left = h('div', { class: 'th-left' });                // 文・ことわり・※をまとめる入れ物。ふだんは、ないのと同じ（display: contents）。横持ちのスマホでは、左の段になる（右の段 = 図）
    if (card.summary) left.append(h('div', { class: 'th-summary' }, h('b', { class: 'th-sumhead' }, `第${c.no}章のまとめ`), h('ul', {}, ...card.summary.map((s) => h('li', {}, ...splitSentences(s).map((sn, n) => h('span', { class: n === 0 ? 's lead' : 's' }, ...richNodes(sn, seen))))))));
    // 本文は、1文ずつ行を分ける。先頭の1文は太く（要点）・あとは、ふつうの太さ（2026-12-17 のゼミのご指摘: 字の塊は、重く見える）。つなげると、もとの文と同じ
    if (card.text) left.append(h('p', { class: card.summary ? 'th-text after' : 'th-text' }, ...splitSentences(card.text).map((sn, n) => h('span', { class: n === 0 ? 's lead' : 's' }, ...richNodes(sn, seen)))));
    if (card.notice) left.append(h('div', { class: 'th-notice', role: 'note' }, ...richNodes(card.notice, seen)));          // ことわり書き（「ここから先は、英語の音名で書きます」など）
    if (card.notes && card.notes.length) left.append(h('ul', { class: 'th-notes' }, ...card.notes.map((n) => h('li', {}, ...richNodes(noteText(n), seen)))));
    if (left.childNodes.length) body.append(left);
    if (card.art) {
      const art = buildWidgets(card.art, ctx);
      body.append(art);
      // 鍵盤は、上に留める（2026-12-17 のゼミのご指摘: スクロールして下の説明やクイズを見ていると、鍵盤が見えなくなる）。1枚に鍵盤は1つまで。
      //   図の中から、本文の入れ物の先頭へ、そのまま移す（押したときの動き・光る・読み上げは、移したあとも、同じ）。入れ物（.th-dock）は、スクロールのあいだ、上に貼りつく（css: position: sticky）
      const kb = [...art.querySelectorAll('.tk')].find((e) => !e.closest('[aria-hidden="true"]'));          // 「始める音」の図は、場所とりの鍵盤（aria-hidden）をかくしておき、選ぶたびに、別の鍵盤を作る。この図は、留めない（ふつうの場所のまま）
      if (kb) {
        // 鍵盤の上のかっこ（音程など）・下の札（全・半など）を使わない図は、その段をなくす（上に留めた鍵盤が、場所を食いすぎないように。使う図は、これまでどおり、高さをとっておく = 押しても、動かない）
        const kinds = [...((kb.closest('.tw') || { classList: [] }).classList)];
        const uses = (list) => list.some((k) => kinds.includes(k));
        body.classList.add('has-dock');
        body.prepend(h('div', { class: `th-dock${uses(DOCK_USES_BRACE) ? '' : ' no-top'}${uses(DOCK_USES_TAGS) ? '' : ' no-tags'}` }, kb));
      }
    }
    if (card.finale) body.append(h('div', { class: 'th-finale' }, h('button', { class: 'chip', id: 'th-back-home', onclick: () => this.home() }, '☰ 目次に戻る')));          // 「チュートリアルへ ▶」は、下の欄の右（同じボタンを2つ出さない）
    const el = h('div', { class: 'card th-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': `${COURSE_TITLE} 第${c.no}章`, dataset: { chapter: c.id, card: card.id, i: String(this.index + 1) }, style: { '--c': c.color } },
      h('div', { class: `th-head${this.guided && this.guided.label ? ' has-kind' : ''}` },
        this.guided && this.guided.label ? kindLabel(this.guided.label) : null,
        h('b', { 'data-short': `第${c.no}章 ${c.short || c.title}` }, `第${c.no}章 ${c.title}`), h('h3', {}, card.advanced ? h('span', { class: 'th-adv', title: '読まなくても、先へ進めます' }, '発展') : null, card.title), h('span', { class: 'th-count' }, `${this.index + 1} / ${c.cards.length}`),
        this._soundBtn(), this.guided ? null : h('button', { class: 'chip', id: 'th-home', onclick: () => this.home(), title: '章の一覧' }, '☰ 目次'), this.guided ? null : h('button', { class: 'chip', id: 'th-close', onclick: () => this.close(), 'aria-label': '閉じる' }, '✕'),
        this.guided && this.guided.onPause ? h('button', { class: 'chip', id: 'th-pause', onclick: () => this.guided.onPause(), title: '途中でやめて、後で続ける仕方' }, '中断の仕方') : null,
        this.guided && this.guided.onDev ? h('button', { class: 'chip', id: 'th-dev', onclick: () => this.guided.onDev(), title: '開発用（?dev=1）' }, '開発') : null),
      body,
      h('div', { class: 'th-foot' },
        h('button', { class: `chip${this._onBack && this._cueBack ? ' th-cue' : ''}`, id: 'th-prev', disabled: this.index === 0 && !this._onBack, onclick: () => { if (this._onBack) this._onBack(); else this.go(this.index - 1); } }, '◀ 戻る'),          // 2026-12-30: 「◀」だけでは、戻れることに気づかなかった（最初のパイロットのご指摘）
        h('div', { class: 'th-dots' }, ...c.cards.map((q, j) => h('button', { class: `th-dot${j === this.index ? ' on' : ''}${t.tasks[q.id] ? ' ok' : ''}${q.advanced ? ' adv' : ''}`, 'aria-label': `${j + 1}枚目: ${q.advanced ? '発展 ' : ''}${q.title}`, onclick: () => this.dotGo(j) }))),          // 縦持ちのスマホでは、_placeDots() が、上の欄の下へ移す
        h('button', { type: 'button', class: 'th-task', 'aria-live': 'polite', title: '', onclick: () => { if (this.pending > 0) { this.onEvent('th_rest', { card: card.id }); this._point(); } } }),          // 「残り: …」を押すと、その場所が光る
        h('button', { class: 'chip primary', id: 'th-next', onclick: () => this.next(), title: '', 'aria-disabled': 'false' }, nextLabel)));
    this.wasDone = wasDone;
    clear(this.root).append(el);
    this._ready = true;
    this._placeDots();
    this._watchDock();
    this._syncFoot();
    el.querySelector('.th-body').scrollTop = 0;
    el.querySelector('.th-body').addEventListener('scroll', () => this._syncMore(), { passive: true });
    this._syncMore();
    this._focus(el.querySelector('#th-next'));
  }

  // 進み具合の点（四角）の場所: 縦持ちのスマホは、上の欄の下（「つぎへ」から、遠く）。そのほか（パソコン・横持ち）は、下の欄の中（◀ と「つぎへ」のあいだ）
  _placeDots() {
    const card = this.root.querySelector('.th-card');
    const dots = card && card.querySelector('.th-dots');
    if (!card || !dots) return;
    const head = card.querySelector('.th-head'), foot = card.querySelector('.th-foot'), prev = foot && foot.querySelector('#th-prev');
    if (isPortraitPhone()) {
      if (dots.parentElement !== card && head) head.after(dots);
      dots.classList.add('top');
    } else {
      if (dots.parentElement !== foot && foot && prev) prev.after(dots);
      dots.classList.remove('top');
    }
  }

  // 上に留めた鍵盤の高さを、本文の入れ物に伝える（nudge などの scrollIntoView が、鍵盤の下にもぐらないように。css の scroll-padding-top）
  _watchDock() {
    if (this._dockRO) { try { this._dockRO.disconnect(); } catch (e) { /* 何もしない */ } this._dockRO = null; }
    const body = this.root.querySelector('.th-body'), dock = body && body.querySelector(':scope > .th-dock');
    if (!dock) return;
    const set = () => { const px = getComputedStyle(dock).position === 'sticky' ? Math.round(dock.getBoundingClientRect().height) : 0; body.style.setProperty('--dock-h', `${px}px`); };
    set();
    if (typeof ResizeObserver === 'function') {
      this._dockRO = new ResizeObserver(() => requestAnimationFrame(set));          // 通知の中で、すぐ書かない（「ResizeObserver loop」のエラーを出さない）
      this._dockRO.observe(dock);
    }
  }

  // 下の欄: 課題が残っていれば「残り: マイナーコードを3つ押す・クイズ2問」のように、まだ終わっていないこと・終われば「✓」。課題の残るあいだは、「つぎへ」を押せない（うすい色。押すと、一覧が出る）
  _syncFoot() {
    const card = this.chapter ? this.chapter.cards[this.index] : null;
    const box = this.root.querySelector('.th-task'), nx = this.root.querySelector('#th-next');
    if (!card || !box) return;
    const total = taskCount(card);
    const ok = this.canAdvance();
    const state = !total ? 'none' : this.pending === 0 ? 'ok' : this.wasDone ? 'was' : card.advanced ? 'adv' : 'rest';
    const more = box.classList.contains('more');
    box.className = `th-task ${state}${more && state === 'rest' ? ' more' : ''}`;
    if (state === 'rest') clear(box).append(h('b', {}, more ? '▼ この下' : '残り'), h('span', {}, this.tasks.filter((t) => !t.done && t.left).map((t) => (t.left()[0] || {}).s).filter(Boolean).join('・')));          // 課題ごとに、まだの1つ目
    else box.textContent = { none: '', ok: '✓ できました', was: '✓ 前にできました', adv: '聴いてみよう（飛ばせます）' }[state];
    this._syncMore();
    if (nx) {
      const was = nx.classList.contains('locked');
      nx.classList.toggle('locked', !ok);
      nx.setAttribute('aria-disabled', ok ? 'false' : 'true');
      nx.title = ok ? '' : '押すと、まだ終わっていないことが出ます';
      if (was && ok) { nx.classList.remove('ready'); void nx.offsetWidth; nx.classList.add('ready'); }          // 押せるようになった合図（1回だけ光る）
    }
    const dot = this.root.querySelector(`.th-dot:nth-child(${this.index + 1})`); if (dot && this.pending === 0 && total) dot.classList.add('ok');
    this._syncDots();
  }

  // 残っている課題が、見えている所より下にあるとき: 下の欄の頭を「▼ この下」に。押すと、そこまで動く
  //   （図の途中で画面が切れると、続きがあることに気づきにくい。2026-12-29）
  _taskBox() {
    const card = this.root.querySelector('.th-card');
    return card ? card.querySelector(DO_WIDGETS) || card.querySelector('.th-art > .tw:not(.is-done)') : null;
  }
  _syncMore() {
    const box = this.root.querySelector('.th-task'), body = this.root.querySelector('.th-body');
    if (!box || !body) return;
    const w = box.classList.contains('rest') && this.pending > 0 ? this._taskBox() : null;
    const more = !!w && w.getBoundingClientRect().top > body.getBoundingClientRect().bottom - 56;
    if (more === box.classList.contains('more')) return;
    box.classList.toggle('more', more);
    const b = box.querySelector('b'); if (b) b.textContent = more ? '▼ この下' : '残り';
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
