// 駒の操作（ドラッグ・クリック）。マウスでも、タッチでも、同じ動き。
//   ・トレイの駒を、盤にドラッグして置く / クリックで「選んで」から、盤をクリックして置く
//   ・盤の上の駒を、ドラッグして動かす（空きへ移動・駒と入れ替え・盤の外に出すとはずす）
//   ・駒のあるマスの、左がわ・右がわに駒を重ねると、そのマスが、前半・後半（1拍ずつ）の2つに分かれる（2026-11-23）。まん中に置くと、これまでどおり置きかえ
//   ・盤の駒をダブルクリック / Delete で、はずす（分割したマスは、指した側の半分だけ）。Esc で取りやめ
//   ・トレイの駒を、ダブルクリック（ダブルタップ）すると、いま盤に置いてある駒の、次の場所に置く（2026-11-23）
//   ・駒を押した（クリック）と、その和音が鳴る（試聴）
import { $ } from './dom.js';

const DRAG_START_PX = 6;
const DOUBLE_MS = 380;           // トレイの駒を、2回続けて押したと見なす間隔（ミリ秒）

// ダブルクリックで置く場所: いま盤に置いてある、いちばん右の駒の、次の場所。盤が空なら 1番（0）。いちばん右（8番）まで埋まっているときは、最初の空き。どこも空いていなければ -1
export function nextFreeSlot(board) {
  let last = -1;
  board.forEach((x, i) => { if (x !== null && x !== undefined) last = i; });
  if (last + 1 < board.length) return last + 1;
  return board.findIndex((x) => x === null || x === undefined);
}

export class Input {
  // onLabel(ins): 技の枠（3D の、名前と点数の四角）を押したときに呼ぶ（詳しい説明を出す）。canInspect(): 実機の盤のときも、枠は押せる（駒を置く操作と、別に決める）
  // 自作コード用: onContext({ id, slot, x, y, touch }) = 駒を右クリック（スマホでは、長押し）/ canContext() = いま、そのメニューが出るか / onContextClose() = 長押しで出たメニューを、指を動かして、駒を持ち上げるときに閉じる / isEditPick() ・ onEditPick(id) ・ onEditPickCancel() = 「コードを編集」を押したあと、編集する駒を選ぶ / onEditDrop(id) = 駒を「コードを編集」のボタンに投げ入れた
  constructor({ scene, game, hud, table, canvas, audition, sfx, enabled = () => true, onLabel = null, canInspect = () => true, onContext = null, canContext = () => true, onContextClose = null, isEditPick = () => false, onEditPick = null, onEditPickCancel = null, onEditDrop = null }) {
    Object.assign(this, { scene, game, hud, table, canvas, audition, sfx, enabled, onLabel, canInspect, onContext, canContext, onContextClose, isEditPick, onEditPick, onEditPickCancel, onEditDrop });
    this.pending = null;        // ボタンを押したが、まだドラッグが始まっていない
    this.drag = null;           // ドラッグ中
    this.armed = null;          // クリックで選んだ駒（ID）
    this.hoverSlot = -1; this.hoverZone = 'C';
    this.ghost = $('#drag-ghost');
    this._move = (e) => this.onMove(e);
    this._up = (e) => (e.type === 'pointercancel' ? this.abort() : this.onUp(e));          // 指で、トレイをなぞって動かした（ブラウザが、スクロールとして取った）ときは、クリックにしない
  }

  // 画面の位置 → { slot, zone, dx }。zone: 'C' = そのマスに置く（置きかえ）/ 'L'・'R' = マスの左・右（駒のあるマスでは、2つに分ける）。
  //   分割したマスは、まん中（C）をなくして、中心の左・右で、前半（L）・後半（R）にする。空きのマス・分割できないとき（チュートリアルなど）は、いつも C
  zoneAt(x, y) {
    const r = this.scene.pickSlotZone(x, y);
    if (r.slot < 0) return r;
    const g = this.game, cur = g.board[r.slot];
    const own = this.drag && this.drag.from === 'board' && this.drag.slot === r.slot && !g.isSplit(r.slot);       // 持ち上げている駒の、もとのマス（分割していない）: 駒をぬいたあとは、空き
    if (!g.splitAllowed() || cur === null || cur === undefined || cur === this.table.repeatId || own) r.zone = 'C';
    else if (g.isSplit(r.slot) && r.zone === 'C') r.zone = r.dx < 0 ? 'L' : 'R';
    return r;
  }
  // ドラッグの落とし先: 盤の上のときだけ。トレイなど、ほかの部品の上は、slot = -1
  dropTarget(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!this.isBoardEl(el)) return { slot: -1, zone: 'C', dx: 0 };
    return this.zoneAt(e.clientX, e.clientY);
  }

  attach() {
    $('#tray').addEventListener('pointerdown', (e) => this.onTrayDown(e));
    this.addSurface(this.canvas);
    $('#tray').addEventListener('contextmenu', (e) => this.onContextMenu(e));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isEditPick() && this.onEditPickCancel) { this.onEditPickCancel(); e.preventDefault(); return; }       // 「コードを編集」の選びをやめる
      if (e.key === 'Escape' && (this.drag || this.pending || this.armed !== null)) { this.cancel(); e.preventDefault(); }       // 取りやめだけ（メニューは開かない）
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.hoverSlot >= 0 && this.enabled()) { e.preventDefault(); this.removeAt(this.hoverSlot, this.hoverZone); }
    });
  }

  // 盤の面（キャンバス。iPhone の振動のスイッチも、同じ働きの面として足せる）に、指・マウスの操作を聞かせる
  addSurface(el) {
    (this.surfaces = this.surfaces || []).push(el);
    el.addEventListener('pointerdown', (e) => this.onCanvasDown(e));
    el.addEventListener('pointermove', (e) => this.onCanvasHover(e));
    el.addEventListener('pointerleave', () => { if (!this.drag) this.scene.setHover(-1); });
    el.addEventListener('dblclick', (e) => this.onDouble(e));
    el.addEventListener('contextmenu', (e) => this.onContextMenu(e));
  }
  isBoardEl(el) { return !!el && (el === this.canvas || (this.surfaces || []).includes(el)); }

  // ---------- 押した ----------
  onTrayDown(e) {
    if (!this.enabled() || (e.button !== undefined && e.button > 0)) return;
    const card = e.target.closest('.pc');
    if (!card) return;
    if (!(e.pointerType === 'touch' && e.target.classList && e.target.classList.contains('hx-sw'))) e.preventDefault();          // iPhone: 振動のスイッチを、指でさわったときは、止めない（スイッチが切りかわって、触覚が出る）
    this.pending = { id: Number(card.dataset.id), from: 'tray', x0: e.clientX, y0: e.clientY, t0: performance.now() };
    this.listen();
    this.armLongPress(e);
  }

  // スマホ: 駒を長押し（動かさずに、0.5秒）すると、右クリックと同じメニューが出る
  armLongPress(e) {
    clearTimeout(this._lp);
    if (!this.onContext || e.pointerType !== 'touch' || !this.canContext()) return;          // メニューが出ないモード（フリープレイ以外）では、長く押してからでも、駒を動かせる（以前は、0.5秒押してから動かすと、駒がついてこなかった。2026-12-30）
    const p = this.pending; p.touch = true;
    this._lp = setTimeout(() => {
      if (!this.pending || this.pending !== p || this.drag) return;
      p.menu = true;                                                 // メニューを出したあとも、駒は持ったまま。そのまま指を動かせば、メニューを閉じて、駒が持ち上がる（iPhone のホーム画面と同じ。以前は、長く押すと、そのあと動かしても駒がついてこなかった。2026-12-30）
      this.onContext({ id: p.id, slot: p.slot === undefined ? -1 : p.slot, x: p.x0, y: p.y0, touch: true });
    }, 520);
  }

  // 右クリック: 駒（トレイの駒・盤の駒）のメニュー
  onContextMenu(e) {
    const card = e.target.closest && e.target.closest('#tray .pc');
    if (!this.onContext) return;
    e.preventDefault();
    if (!this.canContext() || (this.pending && this.pending.touch)) return;          // メニューが出ないとき・指で押している途中（Android は、長押しでも contextmenu が来る。メニューは、上の長押しのほうで出す）: 押している駒を、手ばなさない
    clearTimeout(this._lp);
    if (card) { this.pending = null; this.unlisten(); this.onContext({ id: Number(card.dataset.id), slot: -1, x: e.clientX, y: e.clientY }); return; }
    if (this.isBoardEl(e.target)) {
      const z = this.zoneAt(e.clientX, e.clientY), slot = z.slot;
      if (slot >= 0 && this.game.board[slot] !== null) { this.pending = null; this.unlisten(); this.onContext({ id: this.game.pieceAt(slot, this.game.isSplit(slot) && z.zone === 'R' ? 1 : 0), slot, x: e.clientX, y: e.clientY }); }
    }
  }

  onCanvasDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    if (this.armed === null && this.onLabel && this.canInspect()) {          // 技の枠（名前と点数の四角）を押した: 詳しい説明を出す
      const ins = this.scene.pickLabel(e.clientX, e.clientY);
      if (ins) { this.onLabel(ins); return; }
    }
    if (!this.enabled()) return;
    let onPiece = -1;                                               // ヒントの候補の札が、置いてある駒に被っているとき: 駒の上を押したら、駒のほうを動かす（候補は、置かない）
    if (this.armed === null) {                                      // ヒントの候補（透けた札）をクリック: その駒を、そこに置く
      const gh = this.scene.pickGhost(e.clientX, e.clientY);
      if (gh) onPiece = this.scene.pickPieceSlot(e.clientX, e.clientY);
      if (gh && onPiece < 0) { this.scene.setGhostHover(-1); this.audition(gh.id); this.game.place(gh.slot, gh.id); return; }
    }
    let z = this.zoneAt(e.clientX, e.clientY), slot = z.slot;
    if (onPiece >= 0 && this.game.board[onPiece] !== null && slot !== onPiece) { z = { slot: onPiece, zone: 'C', dx: 0 }; slot = onPiece; }
    if (this.armed !== null) {                                     // 選んである駒を、ここに置く（駒のあるマスの、左・右なら、マスを2つに分ける）
      if (slot >= 0) { const id = this.armed; this.setArmed(null); this.game.placeAt(slot, z.zone, id); }
      else this.setArmed(null);
      return;
    }
    if (slot >= 0 && this.game.board[slot] !== null) {
      const half = this.game.isSplit(slot) ? (z.zone === 'R' ? 1 : 0) : null;          // 分割したマスは、指した側の半分を、持ち上げる
      this.pending = { id: this.game.pieceAt(slot, half === 1 ? 1 : 0), from: 'board', slot, half, x0: e.clientX, y0: e.clientY, t0: performance.now() };
      this.listen();
      this.armLongPress(e);
    }
  }

  listen() {
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
  }
  unlisten() {
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
  }

  // ---------- 動かした ----------
  onMove(e) {
    if (this.pending && !this.drag) {
      if (Math.hypot(e.clientX - this.pending.x0, e.clientY - this.pending.y0) < (this.pending.menu ? 16 : DRAG_START_PX)) return;          // メニューが出ているときは、はっきり動かしたときだけ（指のふるえで消えないように）
      if (this.pending.menu && this.onContextClose) this.onContextClose();
      this.beginDrag(e);
    }
    if (!this.drag) return;
    this.ghost.style.left = `${e.clientX}px`; this.ghost.style.top = `${e.clientY}px`;
    const t = this.dropTarget(e);
    this.setHoverSlot(t.slot, t.zone);
    this.ghost.style.opacity = t.slot >= 0 ? '0' : '0.92';       // 盤の上では、3D の透けた駒を見せる
    this.markEditDrop(this.onEditDrop ? this.overEditButton(e) : false);
  }

  // 「コードを編集」のボタンの上か（駒を投げ入れて、編集する）
  overEditButton(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    return !!(el && el.closest && el.closest('#btn-chord-edit'));
  }
  markEditDrop(on) { const b = $('#btn-chord-edit'); if (b) b.classList.toggle('drop-target', !!on); }

  beginDrag(e) {
    this._lastTap = null;
    clearTimeout(this._lp);
    const p = this.pending;
    this.drag = { id: p.id, from: p.from, slot: p.slot, half: p.half === undefined ? null : p.half };
    this._syncPlacing();
    this.pending = null;
    if (this.armed !== null) this.setArmed(null);
    this.ghost.replaceChildren(this.hud.makeCard(p.id));
    this.ghost.classList.remove('hidden');
    this.ghost.style.left = `${e.clientX}px`; this.ghost.style.top = `${e.clientY}px`;
    if (p.from === 'board') this.scene.setPieceVisible(p.slot, false, p.half === 1 ? 1 : 0);
    if (this.sfx()) this.sfx().pickup();
    this.audition(p.id);
  }

  // 盤の上にいるときだけ、スロット番号。トレイなど、ほかの部品の上は -1
  slotUnder(e) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!this.isBoardEl(el)) return -1;
    return this.scene.pickSlot(e.clientX, e.clientY);
  }

  setHoverSlot(slot, zone = 'C') {
    this.hoverSlot = slot; this.hoverZone = zone;
    this.scene.setHover(slot, true);
    const chord = this.drag ? this.table.byId(this.drag.id) : (this.armed !== null ? this.table.byId(this.armed) : null);
    this.scene.setPreview(slot, slot >= 0 ? chord : null, zone);
  }

  onCanvasHover(e) {
    if (this.drag || this.pending) return;
    if (this.armed === null && this.onLabel && this.canInspect() && this.scene.pickLabel(e.clientX, e.clientY)) { this.scene.setHover(-1, false); this.canvas.style.cursor = 'pointer'; return; }       // 技の枠の上: 押すと詳しい説明
    const z = this.zoneAt(e.clientX, e.clientY), slot = z.slot;
    this.hoverSlot = slot; this.hoverZone = z.zone;
    if (this.armed !== null) { this.setHoverSlot(slot, z.zone); this.canvas.style.cursor = slot >= 0 ? 'copy' : 'default'; return; }
    let gh = this.enabled() ? this.scene.pickGhost(e.clientX, e.clientY) : null;       // ヒントの候補の上: クリックで置ける（置いてある駒の上は、駒が先）
    if (gh && this.scene.pickPieceSlot(e.clientX, e.clientY) >= 0) gh = null;
    this.scene.setGhostHover(gh ? gh.index : -1);
    this.scene.setHover(slot >= 0 && this.game.board[slot] !== null ? slot : -1, false);
    this.canvas.style.cursor = gh ? 'pointer' : (slot >= 0 && this.game.board[slot] !== null ? 'grab' : 'default');
    const r = this.canvas.getBoundingClientRect();
    this.scene.parallax.set(((e.clientX - r.left) / r.width - 0.5) * 2, ((e.clientY - r.top) / r.height - 0.5) * 2);
  }

  // ---------- 離した ----------
  onUp(e) {
    this.unlisten();
    if (this.drag) { this.drop(e); return; }
    clearTimeout(this._lp);
    const p = this.pending; this.pending = null;
    if (!p || p.menu) return;                                         // 長押しでメニューを出したあとに指を離した: 「押した」ことにはしない
    if (this.isEditPick() && this.onEditPick) { this.onEditPick(p.id); return; }          // 「コードを編集」のあと: 押した駒を、編集する
    if (p.from === 'tray') {                                       // クリック: 選ぶ（半透明の駒を持ち上げる）/ もういちど押すと、もどす。和音も鳴る
      const now = performance.now();
      if (this._lastTap && this._lastTap.id === p.id && now - this._lastTap.t < DOUBLE_MS) {         // ダブルクリック（ダブルタップ）: 盤の、いまの駒の次に置く
        this._lastTap = null;
        this.setArmed(null);
        this.placeNext(p.id);
        return;
      }
      this._lastTap = { id: p.id, t: now };
      this.audition(p.id);
      this.setArmed(this.armed === p.id ? null : p.id, e);
      if (this.armed !== null && !this._armHinted) { this._armHinted = true; this._armToast = this.hud.toast(e && e.pointerType === 'touch' ? '盤の場所をタップすると置けます（もう一度タップで戻す）' : '盤の場所をクリックすると置けます（Esc で戻す）'); }
    } else {
      this.audition(p.id);                                         // 盤の駒をクリック: その和音を聴く
    }
  }

  drop(e) {
    const d = this.drag;
    const t = this.dropTarget(e), slot = t.slot;
    const toEdit = !!this.onEditDrop && this.overEditButton(e);
    this.drag = null;
    this._syncPlacing();
    this.markEditDrop(false);
    this.ghost.classList.add('hidden'); this.ghost.style.opacity = '0.92';
    this.scene.setPreview(-1, null); this.scene.setHover(-1, false);
    if (toEdit) {                                                  // 「コードを編集」のボタンに投げ入れた: その駒を、編集する（盤の駒は、そのまま）
      if (d.from === 'board') this.showBoardPieces(d.slot);
      this.onEditDrop(d.id);
      return;
    }
    if (d.from === 'tray') {
      if (slot >= 0) this.game.placeAt(slot, t.zone, d.id);          // 駒のあるマスの、左・右なら、マスを2つに分ける
    } else {
      this.showBoardPieces(d.slot);
      if (slot >= 0) this.game.moveFromBoard(d.slot, d.half, slot, t.zone);          // 空きへ移動・入れ替え・左右に重ねて分ける・（同じマスなら）前半と後半の入れかえ。もとの場所は、何も起きない
      else this.game.remove(d.slot, { half: d.half });             // 盤の外に出したら、はずす（分割したマスは、持ち上げた半分だけ）
    }
  }

  // 持ち上げて隠していた駒（前半・後半とも）を、元にもどす
  showBoardPieces(slot) { this.scene.setPieceVisible(slot, true, 0); this.scene.setPieceVisible(slot, true, 1); }

  // 指の操作が、取りやめになった（トレイのスクロール・電話の着信など）: 押しかけの駒・ドラッグを、なかったことにする
  abort() {
    clearTimeout(this._lp);
    this.unlisten();
    this.pending = null;
    if (this.drag) { if (this.drag.from === 'board') this.showBoardPieces(this.drag.slot); this.drag = null; this.ghost.classList.add('hidden'); this.scene.setPreview(-1, null); this.scene.setHover(-1, false); }
    this.markEditDrop(false);
    this._syncPlacing();
  }

  cancel() {
    clearTimeout(this._lp);
    this.markEditDrop(false);
    if (this.drag) {
      if (this.drag.from === 'board') this.showBoardPieces(this.drag.slot);
      this.drag = null; this.ghost.classList.add('hidden');
      this.scene.setPreview(-1, null); this.scene.setHover(-1, false);
      this.unlisten();
    }
    this.pending = null;
    this.setArmed(null);
  }

  // 駒を置こうとしているあいだ（選んでいる・持ち上げて動かしている）は、盤にかぶさる技の札（スタンプ）が、指・マウスを受けない（下の盤へ通す。css/game.css の body.placing）。盤にかかっている点の理由の札は、引っこめる（onPlacing）。
  //   2026-12-03: スマホの縦の短い画面で、盤の上の段に出た技の札が、置こうとしたタップを受けて、技の説明が開いていた（駒は置かれない）。選んでいないときは、札を押すと、これまでどおり説明が開く
  //   置いたあとは、少しあと（0.4秒）にもどす: 駒は、指を置いた瞬間（pointerdown）に置かれる。すぐにもどすと、指を離したあとの click が、札に当たって、説明が開いた
  _syncPlacing() {
    if (typeof document === 'undefined' || !document.body) return;
    clearTimeout(this._placingOff);
    if (this.armed !== null || !!this.drag) { document.body.classList.add('placing'); if (this.onPlacing) this.onPlacing(); }          // onPlacing: 盤にかかっている点の理由の札を、引っこめる（ui/scorefx.js の makeWay）
    else this._placingOff = setTimeout(() => { if (this.armed === null && !this.drag) document.body.classList.remove('placing'); }, 400);
  }

  setArmed(id, e = null) {
    this.armed = id;
    if (id === null && this._armToast) { this._armToast.remove(); this._armToast = null; }          // 「盤の場所を押すと置けます」は、置いたら（やめたら）、すぐ消す（盤にかぶったまま残っていた）
    this._syncPlacing();
    this.hud.setArmed(id);
    if (this.onArmedChange) this.onArmedChange(id !== null);                     // iPhone の振動: 駒を選んでいるあいだだけ、盤のスイッチを、さわれるようにする
    if (id === null) { this.scene.setPreview(-1, null); this.scene.setHover(-1, false); this.canvas.style.cursor = 'default'; this._armedGhost(false); return; }
    if (e && e.pointerType === 'touch') { this._armedGhost(false); return; }               // 指のときは、駒を指について来させない（指の下に隠れるので）。トレイの駒の印で示す
    this._armedGhost(true, e);
  }

  // 選んだ駒を、半透明で持ち上げて、マウスについてこさせる（盤の上では、3D の透けた駒に替わる）
  _armedGhost(on, e = null) {
    if (!on) {
      if (this._armMove) { window.removeEventListener('pointermove', this._armMove); this._armMove = null; }
      if (!this.drag) { this.ghost.classList.add('hidden'); this.ghost.style.opacity = '0.92'; }
      return;
    }
    this.ghost.replaceChildren(this.hud.makeCard(this.armed));
    this.ghost.classList.remove('hidden');
    this.ghost.style.opacity = '0.7';
    if (e) { this.ghost.style.left = `${e.clientX}px`; this.ghost.style.top = `${e.clientY}px`; }
    if (!this._armMove) {
      this._armMove = (ev) => {
        this.ghost.style.left = `${ev.clientX}px`; this.ghost.style.top = `${ev.clientY}px`;
        this.ghost.style.opacity = this.slotUnder(ev) >= 0 ? '0' : '0.7';
      };
      window.addEventListener('pointermove', this._armMove);
    }
  }

  onDouble(e) {
    if (!this.enabled()) return;
    const z = this.zoneAt(e.clientX, e.clientY);
    if (z.slot >= 0) this.removeAt(z.slot, z.zone);
  }

  // 駒をはずす。分割したマスは、指した側（zone が 'R' なら後半・それ以外は前半）の半分だけ。残った半分は、マスぜんたいに広がる
  removeAt(slot, zone = 'C') {
    if (this.game.board[slot] === null) return;
    this.game.remove(slot, { half: this.game.isSplit(slot) ? (zone === 'R' ? 1 : 0) : null });
  }

  // いま盤に置いてある駒の、次の場所に、駒を置く（トレイのダブルクリック）。置けたら true
  placeNext(id) {
    const slot = nextFreeSlot(this.game.board);
    if (slot < 0) { this.hud.toast('盤がいっぱいです。置き換えるときは駒をドラッグしてください'); return false; }
    return this.game.place(slot, id);
  }
}
