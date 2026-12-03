// 駒の絵（3D の駒を、そのまま描いた絵）。平らな画面（音楽理論の基礎・チュートリアルのスライド・使い方・ガイド）で、
// コードを「色の四角」ではなく、盤の駒と同じ見た目で見せる（2026-12-04 のご指定）。
//   ・駒の形は、盤と同じ buildPieceGroup（render/scene.js）。板の上の文字だけは、描かない（小さい絵では読めないので、
//     呼ぶ側が、板の上に、ふつうの文字を重ねる。重ねる場所 = 戻り値の lx・ly）
//   ・小さな WebGL を1つだけ作り、使いまわす（盤の WebGL とは、別）。同じ駒は、2回目から、しまっておいた絵を返す
//   ・どの駒も、同じ大きさ・同じ向き（盤を見下ろすカメラに近い、ななめ上から）。WebGL が使えないときは null（呼ぶ側は、色の四角にもどす）
import * as THREE from 'three';
import { buildPieceGroup, FN_COLORS, FIGURE_SCALE } from './scene.js';
import { Figure, POSE_NAMES } from './figure.js';
import { poseForChord } from '../core/figuremap.js';

const ELEV = 34 * Math.PI / 180;          // カメラの高さ（水平からの角度）
const PX = 132;                           // 絵の幅（px。高さは、枠の形から決まる）。画面では、これより小さく出す（くっきり見えるように、2倍ほど）

class PieceIconRenderer {
  constructor() { this.cache = new Map(); this.r = null; this.failed = false; this.frame = null; }

  _setup() {
    if (this.r || this.failed) return !!this.r;
    try {
      const canvas = document.createElement('canvas');
      const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setClearColor(0x000000, 0);
      r.toneMapping = THREE.NeutralToneMapping;
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xfff1de, 0x4a443b, 1.05));
      const key = new THREE.DirectionalLight(0xfff3e2, 2.3); key.position.set(-5, 10, 6.5); scene.add(key);
      const fill = new THREE.DirectionalLight(0xffe9d0, 0.45); fill.position.set(6, 4, 7); scene.add(fill);
      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
      cam.up.set(0, 1, 0);
      cam.position.set(0, Math.sin(ELEV) * 10, Math.cos(ELEV) * 10); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
      Object.assign(this, { r, scene, cam });
      this.frame = this._measure();
      const { left, right, top, bottom } = this.frame;
      Object.assign(cam, { left, right, top, bottom }); cam.updateProjectionMatrix();
      const w = PX, hgt = Math.round(PX * (top - bottom) / (right - left));
      r.setSize(w, hgt, false);
      this.size = { w, h: hgt };
      return true;
    } catch (err) {
      this.failed = true;
      if (typeof console !== 'undefined') console.warn('駒の絵を作れませんでした:', err);
      return false;
    }
  }

  // 全部の姿勢の人型をのせた駒が入る枠（カメラから見た、左右・上下）。どの駒も、この同じ枠で描く（大きさがそろう）
  _measure() {
    const inv = new THREE.Matrix4().copy(this.cam.matrixWorld).invert();
    const box = new THREE.Box3(), v = new THREE.Vector3();
    let L = Infinity, R = -Infinity, T = -Infinity, B = Infinity;
    const add = (obj) => {
      obj.updateMatrixWorld(true);
      box.setFromObject(obj);
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
        L = Math.min(L, v.x); R = Math.max(R, v.x); T = Math.max(T, v.y); B = Math.min(B, v.y);
      }
    };
    const fig = new Figure({ detail: 'low' });
    fig.group.scale.setScalar(FIGURE_SCALE);
    for (const p of POSE_NAMES) { fig.setPose(p, { snap: true }); fig.group.position.set(0, 0.22, -0.27); add(fig.group); }
    fig.dispose && fig.dispose();
    const tile = buildPieceGroup({ name: '', symbol: '', fn: 'R', isRepeat: true }, { label: false });
    add(tile); disposeGroup(tile);
    const half = Math.max(Math.abs(L), Math.abs(R)) * 1.04;          // 左右は、まん中をそろえる
    const padV = (T - B) * 0.03;
    return { left: -half, right: half, top: T + padV, bottom: B - padV };
  }

  // カメラから見た、いちばん上の高さ（_measure と同じ見方）
  _topOf(obj) {
    const inv = new THREE.Matrix4().copy(this.cam.matrixWorld).invert();
    const box = new THREE.Box3().setFromObject(obj), v = new THREE.Vector3();
    let T = -Infinity;
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv); T = Math.max(T, v.y); }
    return T;
  }

  // 駒の絵。chord: 駒の表のコード（name・symbol・fn・type・rootPc・color・shape・isRepeat）。
  // 戻り値: { url, w, h, lx, ly }（lx・ly = 板の上の文字を置く場所。絵の幅・高さに対する割合 0〜1）/ 作れなければ null
  //   pose: 人型の姿勢を、決めて描く（スライドの小さな場面で、「考える人」など）。省くと、その駒のふだんの姿勢
  get(chord, { pose: force = null } = {}) {
    if (!chord) return null;
    const pose = chord.isRepeat || chord.shape ? '' : (force || poseForChord(chord) || '');
    const key = `${chord.name}|${chord.color || FN_COLORS[chord.fn] || ''}|${pose}|${chord.shape || ''}|${chord.isRepeat ? 1 : 0}`;
    if (this.cache.has(key)) return this.cache.get(key);
    if (!this._setup()) return null;
    let out = null;
    try {
      const g = buildPieceGroup(chord, { label: false, figures: true, pose: pose || null });
      this.scene.add(g);
      // 上は、この駒の人型の高さまでで切る（左右・下は、どの駒も同じ = 板の大きさと場所がそろう。背の高い姿勢の絵は、縦に長くなる）
      const { left, right, bottom } = this.frame;
      const top = Math.min(this.frame.top, this._topOf(g) + (this.frame.top - this.frame.bottom) * 0.03);
      Object.assign(this.cam, { left, right, top, bottom }); this.cam.updateProjectionMatrix();
      this.size = { w: PX, h: Math.max(8, Math.round(PX * (top - bottom) / (right - left))) };
      this.r.setSize(this.size.w, this.size.h, false);
      this.r.render(this.scene, this.cam);
      const url = this.r.domElement.toDataURL('image/png');
      this.scene.remove(g); disposeGroup(g);
      // 板の上の文字の場所（盤の駒の文字と同じ所: 板の上面・手前寄り）
      const p = new THREE.Vector3(0, 0.225, 0.3).project(this.cam);
      out = { url, w: this.size.w, h: this.size.h, lx: (p.x + 1) / 2, ly: (1 - p.y) / 2 };
    } catch (err) {
      if (typeof console !== 'undefined') console.warn('駒の絵を作れませんでした:', err);
    }
    this.cache.set(key, out);
    return out;
  }

  // 先に作っておく（時間のあるときに、少しずつ。最初の1枚を開くのを待たせない）
  warm(chords) {
    const list = (chords || []).filter(Boolean);
    let i = 0;
    const step = () => {
      const t0 = performance.now();
      while (i < list.length && performance.now() - t0 < 12) this.get(list[i++]);
      if (i < list.length) setTimeout(step, 30);
    };
    setTimeout(step, 0);
  }
}

function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
  });
}

export const pieceIcons = new PieceIconRenderer();
