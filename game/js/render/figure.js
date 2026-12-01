// 駒の上に立つ、3D のピクトグラム（白い人型）。コードの「働き・性格」を、姿勢で見せる。
//   ・外部の素材は使わない。カプセル（CapsuleGeometry）と球・楕円体だけで作る（自作）
//   ・姿勢の表と、関節の位置の計算は、core/figuredata.js（three.js なしで、テストできる）
//   ・足もと（手もと）を駒の天面に合わせて、左右のまん中に置く。盤を見下ろすカメラに合わせて、全体を、少し後ろへ倒す（TILT）
//   ・どの姿勢にするかは、ここでは決めない（core/figuremap.js）。「この姿勢にして」と言われたとおりに、描くだけ
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DIM, MAX_WIDTH, POSES, POSE_NAMES, ANGLE_KEYS, RAD, wrap, poseVector, solve, fitInfo } from '../core/figuredata.js';
export { DIM, POSES, POSE_NAMES };

export const TILT = 12;                          // 盤を見下ろすカメラ（約50°）に合わせて、人型を後ろへ倒す角度（°）。0 だと、縦に縮んで見える
export const RIM = 0.5;                         // 向きが、見る方向とずれるほど（ふちほど）暗くする強さ（0〜1）。白い人型の、手足と胴の重なり・輪郭を、見分けやすくする（2026-12-01）
export const EMISSIVE_BASE = 0.0;              // 自分で光る分（影の側が、白くつぶれないように、ごくわずか）


const _y = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
// 2点（a → b）をつなぐカプセルを置く（カプセルは、中の長さ = 2点の間）
//   stretch = true: 2点の間の長さに合わせて、メッシュを縦（ローカルの y）に引きのばす（長さが変わる、ふたのない管用）
function place(mesh, a, za, b, zb, stretch = false) {
  mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (za + zb) / 2);
  _d.set(b[0] - a[0], b[1] - a[1], zb - za);
  const len = _d.length() || 1e-6;
  mesh.quaternion.setFromUnitVectors(_y, _d.multiplyScalar(1 / len));
  if (stretch) mesh.scale.set(1, len, 1);
}

// 太さが変わるカプセル（2026-12-01）。つけ根の球（半径 rA。ローカルの −y 側）と、先の球（半径 rB。+y 側）を、両方に接する側面でなめらかにつなぐ。
//   もも（太い）→ すね（細い）を、別々の太さのカプセルにすると、ひざに段が見える。そこで、手足は、つけ根から先へ、なめらかに細くして、
//   関節の前後で、半径をそろえる（もものひざ側 = すねのひざ側。2つの球が、ぴったり重なる）。len: 2つの球の中心の間
export function taperedCapsuleGeometry(rA, rB, len, lo = false) {
  const phi = Math.asin(Math.max(-0.95, Math.min(0.95, (rA - rB) / len)));        // 側面の向き（球の接点の角度）。細くなる側へ、わずかに傾く
  const cap = lo ? 3 : 6;
  const pts = [];
  for (let i = 0; i <= cap; i++) {                                                  // つけ根の球: 真下の点 → 接点
    const th = -Math.PI / 2 + (phi + Math.PI / 2) * (i / cap);
    pts.push(new THREE.Vector2(Math.max(rA * Math.cos(th), 1e-5), -len / 2 + rA * Math.sin(th)));
  }
  for (let i = 0; i <= cap; i++) {                                                  // 先の球: 接点 → 真上の点
    const th = phi + (Math.PI / 2 - phi) * (i / cap);
    pts.push(new THREE.Vector2(Math.max(rB * Math.cos(th), 1e-5), len / 2 + rB * Math.sin(th)));
  }
  return new THREE.LatheGeometry(pts, lo ? 8 : 14);
}

// 人型の材質。白（つや消し）+ ふちを暗くする（RIM）。ライトのあたり方の差を強めるため、自分で光る分は、ごくわずか
export function makeFigureMaterial(color = 0xe8e4d9) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, emissive: 0xffffff, emissiveIntensity: EMISSIVE_BASE });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      `float figRim = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 2.0);
       outgoingLight *= 1.0 - ${RIM.toFixed(3)} * figRim;
       #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `figure-rim-${RIM}`;
  return mat;
}

export class Figure {
  // color: 人型の色（白）/ seed: ゆれのずれ / detail: 'low' = 面を粗く（指で遊ぶ端末）
  constructor({ color = 0xe8e4d9, seed = Math.random() * 6, detail = 'high' } = {}) {
    this.seed = seed;
    this.mat = makeFigureMaterial(color);
    this.group = new THREE.Group();                         // 外側: 足もと（地面）が原点。使う側が、駒の上に置く
    this.tilt = new THREE.Group(); this.tilt.rotation.x = -TILT * RAD;
    this.sway = new THREE.Group();                          // ゆれ（Y 軸まわり）・はずみ
    this.body = new THREE.Group();                          // 姿勢ごとの、地面・左右のまん中への合わせ
    this.group.add(this.tilt); this.tilt.add(this.sway); this.sway.add(this.body);
    const D = DIM;
    const mk = (geo) => { const m = new THREE.Mesh(geo, this.mat); m.castShadow = true; m.receiveShadow = true; this.body.add(m); return m; };
    const lo = detail === 'low';
    const sph = (r) => new THREE.SphereGeometry(r, lo ? 14 : 22, lo ? 10 : 16);
    const cap = (r, len) => new THREE.CapsuleGeometry(r, len, lo ? 3 : 6, lo ? 8 : 14);
    const tp = (rA, rB, len) => taperedCapsuleGeometry(rA, rB, len, lo);                  // つけ根 → 先へ、なめらかに細くなる手足
    const tube = () => new THREE.CylinderGeometry(D.shoulderR, D.shoulderR, 1, lo ? 10 : 16, 1, true);          // 肩の線の管（ふたなし・長さ 1。_apply で、肩までの長さに引きのばす）
    this.torsoLen = D.torso - 0.099;
    this.m = {
      head: mk(sph(D.head)), torso: mk(cap(D.torsoR, this.torsoLen)),
      nk: mk(sph(D.shoulderR)), yA: mk(tube()), yB: mk(tube()),                                      // 肩の線: 首のつけ根の球 + 左右の肩までの管（腕のつけ根の球と、同じ太さ）。肩が、胴のかどから、ぽこっと飛び出して見えないように、つなぐ
      uA: mk(tp(D.shoulderR, D.elbowR, D.upperArm)), fA: mk(tp(D.elbowR, D.wristR, D.foreArm)), hA: mk(sph(D.handR)),
      uB: mk(tp(D.shoulderR, D.elbowR, D.upperArm)), fB: mk(tp(D.elbowR, D.wristR, D.foreArm)), hB: mk(sph(D.handR)),
      tA: mk(tp(D.hipR, D.kneeR, D.thigh)), sA: mk(tp(D.kneeR, D.ankleR, D.shin)), ftA: mk(sph(1)),
      tB: mk(tp(D.hipR, D.kneeR, D.thigh)), sB: mk(tp(D.kneeR, D.ankleR, D.shin)), ftB: mk(sph(1)),
      rock: mk(new RoundedBoxGeometry(1, 1, 1, 3, 0.2)),
    };
    this.cur = poseVector('hips'); this.target = this.cur; this.name = 'hips';
    this.idleAmp = 1;
    this._apply(this.cur);
  }

  // 姿勢を変える。snap = true なら、すぐに（動かさずに）
  setPose(name, { snap = false } = {}) {
    if (!POSES[name]) return;
    this.name = name;
    this.target = poseVector(name);
    if (snap) { this.cur = Object.assign({}, this.target); this._apply(this.cur); }
  }

  // 毎フレーム。dt: 秒 / t: 時間 / glow: 鳴っているあいだ 1（はずむ・光る）
  update(dt, t, glow = 0) {
    const c = this.cur, g = this.target;
    let changed = false;
    const k = 1 - Math.exp(-dt * 11);
    for (const key of Object.keys(c)) {
      const from = c[key], to = g[key];
      if (from === to) continue;
      let next;
      if (ANGLE_KEYS.includes(key)) { const d = wrap(to - from); next = Math.abs(d) < 0.05 ? to : from + d * k; }
      else next = Math.abs(to - from) < 0.0005 ? to : from + (to - from) * k;
      if (next !== from) { c[key] = next; changed = true; }
    }
    if (changed) this._apply(c);
    this.sway.rotation.y = Math.sin(t * 0.9 + this.seed) * 0.13 * this.idleAmp;
    this.sway.position.y = (Math.sin(t * 1.6 + this.seed) * 0.012 + glow * 0.07) * this.idleAmp;
    this.mat.emissiveIntensity = EMISSIVE_BASE + glow * 0.16;
  }

  _apply(v) {
    const D = DIM, s = solve(v), m = this.m;
    // 頭・胴
    m.head.position.set(s.H[0], s.H[1], 0);
    const tdx = s.N[0] / D.torso, tdy = s.N[1] / D.torso;                           // 胴の向き（単位）
    const a = [s.P[0] + tdx * 0.037, s.P[1] + tdy * 0.037], b = [s.N[0] - tdx * 0.062, s.N[1] - tdy * 0.062];
    place(m.torso, a, 0, b, 0);
    m.torso.scale.set(0.6 + 0.95 * v.front, 1, 1.15 - 0.4 * v.front);                // 前向きほど、幅広く・薄く
    // 肩の線（首のつけ根 → 左右の肩）。腕のつけ根の球と同じ太さの管でつなぐと、肩から首へ、なめらかな線になる（2026-12-01 夜。ご指摘: 肩が不自然）
    const nk = [s.N[0] - tdx * D.neckSink, s.N[1] - tdy * D.neckSink];
    m.nk.position.set(nk[0], nk[1], 0);
    place(m.yA, nk, 0, s.A.o, s.zA, true); place(m.yB, nk, 0, s.B.o, s.zB, true);
    // 手足
    const zAm = (s.zA + s.zAh) / 2, zBm = (s.zB + s.zBh) / 2;                         // 肘の奥行き（肩と手首のまん中）
    place(m.uA, s.A.o, s.zA, s.A.m, zAm); place(m.fA, s.A.m, zAm, s.A.e, s.zAh); m.hA.position.set(s.A.e[0], s.A.e[1], s.zAh);
    place(m.uB, s.B.o, s.zB, s.B.m, zBm); place(m.fB, s.B.m, zBm, s.B.e, s.zBh); m.hB.position.set(s.B.e[0], s.B.e[1], s.zBh);
    place(m.tA, s.C.o, s.zC, s.C.m, s.zC); place(m.sA, s.C.m, s.zC, s.C.e, s.zC);
    place(m.tB, s.E.o, s.zD, s.E.m, s.zD); place(m.sB, s.E.m, s.zD, s.E.e, s.zD);
    // 足（楕円体: 足首から、足先の向きへ）
    const foot = (mesh, ankle, dir, len, z) => {
      const r = D.footR, half = len / 2 + r;
      mesh.scale.set(r * 0.95, half, r);
      mesh.position.set(ankle[0] + dir[0] * (len / 2 - 0.012), ankle[1] + dir[1] * (len / 2 - 0.012), z);
      _q.setFromUnitVectors(_y, _d.set(dir[0], dir[1], 0).normalize());
      mesh.quaternion.copy(_q);
    };
    foot(m.ftA, s.C.e, s.footA, s.fAl, s.zC); foot(m.ftB, s.E.e, s.footB, s.fBl, s.zD);
    // 地面に合わせる（足・手・いちばん低い所）と、左右のまん中。横に大きく広がる姿勢は、駒からはみ出さないように、小さく
    const f = fitInfo(v, s);
    this.body.position.set(-f.cx, -f.ground + v.hover, 0);
    this.sway.scale.setScalar(v.scale * Math.min(1, MAX_WIDTH / (f.width * v.scale)));
    // 岩（考える人の、腰かけ）: 骨盤の下から、地面まで
    const rk = m.rock;
    rk.visible = v.rock > 0.02;
    if (rk.visible) {
      const top = s.P[1] - D.hipR - 0.002, bottom = f.footLow;
      rk.scale.set(0.34 * v.rock, Math.max(0.02, top - bottom) * v.rock + 0.0001, 0.28 * v.rock);
      rk.position.set(s.P[0] + 0.05, (top + bottom) / 2 + (1 - v.rock) * 0.1, 0);
    }
  }

  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.mat.dispose();
  }
}
