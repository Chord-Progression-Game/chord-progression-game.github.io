// 調査の「操作の練習」（2026-12-23 の 5回目。案 C）。画面（DOM）には触れない。
//   ご決定: 「コード進行を作る課題の位置は、Cの案でいきましょう」→ 事前テストの前に、技を教えない「操作の練習」（駒を置く・動かす・外す）を足した。
//   ・目的: 操作が分からないせいで、事前テストの点が低くなること（操作の難しさが、力の測定に混ざること）を防ぐ。技・点・ヒント・正解は、いっさい出さない
//   ・盤と駒は、あとの課題「コード進行を作る」と同じ（駒は全部のコード）。置く 3つ・動かす 1回・外す 1回で、「できた！ つぎへ」が押せる（約 2分）
//   ・数えかた: 盤の出来事（game の 'board'）を、1回の操作ごとにまとめて、置く・動かす・外す のどれかに分ける（OpsTracker）。順番は問わない
export const OPS_BPM = 100;
export const OPS_TITLE = '操作の練習';
export const OPS_NEED = { place: 3, move: 1, remove: 1 };
export const OPS_ORDER = ['place', 'move', 'remove'];

// 練習のステージ（モードは 'build' と同じ。盤の見え方・駒の一覧が、あとの課題と同じになる）
export function opsStage({ goalText = '' } = {}) {
  return {
    id: 'sb-ops', no: 0, mode: 'build', title: OPS_TITLE, sub: '', color: '#e2be54', bpm: OPS_BPM, pieces: null, drumId: 2, backingId: 1,
    goal: null, solution: [], goalText, doneText: '', doneLabel: 'できた！ つぎへ', intro: [], outro: [], tips: [],
    noTricks: true, blind: true, build: true, ops: true, need: { ...OPS_NEED },
  };
}

// 1回の操作で起きた盤の変化（entries: [{ slot, id, prev }]）と、その間に game.placedTotal が増えた数 → 'place' | 'move' | 'remove' | null
//   ・トレイの駒を置いた（すでに駒のあるマスへの置きかえも）: placedTotal が増える → 'place'
//   ・盤の上の駒を、空きへ移した・ほかの駒と入れかえた: placedTotal は増えず、駒が入ったマスがある → 'move'
//   ・空きになっただけ（盤の外へ出した・ダブルクリック・Delete）→ 'remove'
export function classifyOp(entries, placedDelta = 0) {
  if (!entries || !entries.length) return null;
  if (placedDelta > 0) return 'place';
  if (entries.some((x) => x.id !== null && x.id !== undefined)) return 'move';
  return 'remove';
}

export class OpsTracker {
  // need: 必要な回数 / onChange(snapshot, kind): 数えたとき / now(): 時刻（ミリ秒。テストで差しかえる）
  constructor({ need = OPS_NEED, onChange = () => {}, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) } = {}) {
    Object.assign(this, { need: { ...need }, onChange, now });
    this.game = null; this._off = null; this._batch = null; this._p0 = 0;
    this.reset();
  }
  reset() {
    this.counts = { place: 0, move: 0, remove: 0 };
    this.firstAt = { place: null, move: null, remove: null };       // それぞれの操作を、はじめてできた時刻（練習のはじめから、ミリ秒）
    this.t0 = this.now();
    this._batch = null;
  }

  // ゲーム（on('board')・placedTotal を持つ）につなぐ。つなぐ前の盤の変化は、数えない。解除は detach()
  attach(game) {
    this.detach();
    this.game = game;
    this.t0 = this.now();
    this._off = game.on('board', (e) => this.board(e));
  }
  detach() {
    if (this._off) { this._off(); this._off = null; }
    this._batch = null;
    this.game = null;
  }

  // 盤の出来事。同じ一瞬（1回の操作）のものは、あとで（その操作が終わってから）まとめて数える
  board(e) {
    if (!e || e.source !== 'player') return;
    if (!this._batch) {
      this._batch = [];
      this._p0 = this.game ? this.game.placedTotal : 0;
      Promise.resolve().then(() => this.flush());
    }
    this._batch.push({ slot: e.slot, id: e.id, prev: e.prev });
  }
  flush() {
    const b = this._batch;
    this._batch = null;
    if (!b || !b.length) return null;
    const kind = classifyOp(b, (this.game ? this.game.placedTotal : 0) - this._p0);
    if (kind) this.count(kind);
    return kind;
  }
  count(kind) {
    if (!(kind in this.counts)) return;
    this.counts[kind] += 1;
    if (this.firstAt[kind] === null) this.firstAt[kind] = Math.round(this.now() - this.t0);
    this.onChange(this.snapshot(), kind);
  }

  get done() { return OPS_ORDER.every((k) => this.counts[k] >= this.need[k]); }
  // まだ足りない、最初の操作（なければ null）
  get current() { return OPS_ORDER.find((k) => this.counts[k] < this.need[k]) || null; }
  snapshot() {
    return {
      counts: { ...this.counts }, need: { ...this.need }, done: this.done, current: this.current,
      steps: OPS_ORDER.map((id) => ({ id, have: Math.min(this.counts[id], this.need[id]), need: this.need[id], done: this.counts[id] >= this.need[id] })),
    };
  }
  // 記録に残す形（controller が state.ops に入れる・study_ops の行になる）
  record({ complete = true } = {}) {
    return { complete: complete ? 1 : 0, ms: Math.round(this.now() - this.t0), place: this.counts.place, move: this.counts.move, remove: this.counts.remove, firstPlace: this.firstAt.place, firstMove: this.firstAt.move, firstRemove: this.firstAt.remove };
  }
}
