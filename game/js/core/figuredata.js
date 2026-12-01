// 駒の上の人型の、姿勢のデータと、関節の位置の計算。three.js・DOM に触れない（テストできる）。形を作るのは render/figure.js
//   ・姿勢は、関節の角度の表（POSES）。角度は「真下 = 0°・画面の右へ回るほど +」。1つの面（XY）の中で決める（絵のポーズと同じ見え方）
//   ・どのコードがどの姿勢になるかは、core/figuremap.js

// 立った姿の高さを 1 としたときの、各部の大きさ
export const DIM = {
  head: 0.108, neckTo: 0.118,                  // 頭の半径 / 首のつけ根 → 頭の中心（2026-12-01 夜: 頭を、ほんの少し大きく。0.098 → 0.108。頭の下の端は、首のつけ根のまま）
  torso: 0.31, torsoR: 0.088,                  // 骨盤 → 首のつけ根 / 胴の半径（2026-12-01 夜: 0.094 → 0.088。ご指摘: 上半身が、逆三角形で、がっちりして見える → 細め・まっすぐ（腰から胸まで、同じ太さ）に。前から見た幅は、figure.js の x 倍率）
  shoulderW: 0.086, shoulderDrop: 0.05, hipW: 0.06,   // 肩・股の、胴の軸からの左右の位置 / 肩の、首のつけ根からの下がり（2026-12-01 夜: 0.125 → 0.086・0.03 → 0.05。ご指摘: 肩を、前へ寄せすぎ・肩関節を、のばしすぎ → 肩を、胴の脇に、うずめて、腕が、胴から、直接、真横に出るくらいのデフォルメに）
  upperArm: 0.165, foreArm: 0.165, armR: 0.044, handR: 0.054,
  thigh: 0.215, shin: 0.20, thighR: 0.064, shinR: 0.050,
  footR: 0.050,
  // 手足の、つけ根・関節・先の太さ（2026-12-01）。関節の前後で、半径をそろえる（もも → ひざ → すね）。太さを変えると、ひざに段ができて見える。
  //   手足は、つけ根から先へ、なめらかに細くなる（render/figure.js の taperedCapsule）。thighR・shinR・armR は、地面に合わせる計算（fitInfo）と、岩の高さに使う、おおよその太さ
  hipR: 0.066, kneeR: 0.054, ankleR: 0.043,
  shoulderR: 0.047, elbowR: 0.041, wristR: 0.036,
};
export const MAX_WIDTH = 0.98;                  // 人型の、横の広がりの上限（立った姿の高さを 1 として）。これをこえる姿勢は、全体を縮める

// ---------------------------------------------------------------- 姿勢の表
//   front: 前向き（1）か横向き（0）か（肩・股の開きと、胴の幅）/ torso: 胴の傾き（0 = まっすぐ・+ = 画面の右へ倒す）/ head: 頭の傾き（胴に対して）
//   armA・armB: [上腕, 前腕] の向き / legA・legB: [もも, すね] の向き / footA・footB: [足先の向き, 足先の長さ]
//   A = 胴の −x 側（立っていれば、画面の左）、B = +x 側。上下がさかさまの姿勢では、A が右になる
//   anchor: 'feet'（足を地面へ）/ 'hands'（手を地面へ）/ 'all'（いちばん低い所を地面へ。hover だけ浮かせる）。rock: 1 で、岩の腰かけ。scale: 姿勢ごとの大きさ（小さくまとまる姿勢を、少し大きく）
export const POSES = {
  hips: { front: 1, torso: 0, head: 0, armA: [-30, 38], armB: [30, -38], legA: [-9, -8], legB: [9, 8], footA: [-60, 0.05], footB: [60, 0.05], z: { zA: 0, zB: 0, zAh: 0.06, zBh: 0.06 }, anchor: 'feet' },
  arabesque: { front: 0.25, torso: 78, head: -66, armA: [-132, -132], armB: [85, 85], legA: [-104, -104], legB: [-9, -9], footA: [-95, 0.1], footB: [85, 0.1], z: { zA: 0.05, zB: -0.05, zC: 0.05, zD: -0.03 }, anchor: 'feet' },
  surprise: { front: 0.55, torso: -15, head: -13, armA: [-56, -150], armB: [67, 171], legA: [-15, -15], legB: [99, 13], footA: [85, 0.1], footB: [80, 0.1], z: { zA: 0.03, zB: 0.03, zC: -0.03, zD: 0.06 }, anchor: 'feet' },
  cartwheel: { front: 0.5, torso: 176, head: -18, armA: [32, 32], armB: [-32, -32], legA: [157, 157], legB: [-82, -82], footA: [150, 0.08], footB: [-100, 0.08], anchor: 'hands' },
  leap: { front: 0.7, torso: 8, head: -27, armA: [-22, -114], armB: [90, 90], legA: [-68, -73], legB: [75, 60], footA: [-85, 0.1], footB: [60, 0.1], anchor: 'all', hover: 0.2 },
  dive: { front: 0.2, torso: 38, head: -18, armA: [105, 105], armB: [79, 79], legA: [-45, -80], legB: [-30, -60], footA: [-95, 0.1], footB: [-95, 0.1], z: { zA: 0.05, zB: -0.05, zC: 0.04, zD: -0.04 }, anchor: 'all', hover: 0.3 },
  cool: { front: 0.8, torso: -8, head: 14, armA: [-55, -125], armB: [48, -62], legA: [-36, -34], legB: [10, 8], footA: [-70, 0.07], footB: [55, 0.07], z: { zA: 0.01, zB: 0.01, zAh: 0.05, zBh: 0.07 }, anchor: 'feet' },
  think: { front: 0, torso: -40, head: -20, armA: [-10, -156], armB: [-15, -85], legA: [-95, -5], legB: [-88, -3], footA: [-90, 0.1], footB: [-90, 0.1], z: { zA: 0.07, zB: -0.07, zC: 0.06, zD: -0.06 }, rock: 1, scale: 1.2, anchor: 'feet' },
  armsup: { front: 1, torso: 0, head: 0, armA: [-127, -127], armB: [124, 124], legA: [-2, -2], legB: [2, 2], footA: [-40, 0.06], footB: [40, 0.06], z: { zA: 0, zB: 0, zAh: 0, zBh: 0 }, anchor: 'feet' },
  pray: { front: 1, torso: 0, head: 6, armA: [-15, 120], armB: [15, -120], legA: [-2, -2], legB: [2, 2], footA: [-40, 0.06], footB: [40, 0.06], z: { zA: 0, zB: 0, zAh: 0.12, zBh: 0.12 }, anchor: 'feet' },
  tiptoe: { front: 0.25, torso: 22, head: -28, armA: [105, 125], armB: [80, 100], legA: [-3, 0], legB: [-35, -70], footA: [25, 0.08], footB: [-70, 0.09], z: { zA: 0.05, zB: -0.05, zC: 0.03, zD: -0.03 }, anchor: 'feet' },
  sneak: { front: 0.25, torso: 10, head: 0, armA: [30, 62], armB: [-28, -8], legA: [36, 4], legB: [-26, -42], footA: [85, 0.1], footB: [30, 0.09], z: { zA: 0.05, zB: -0.05, zC: 0.03, zD: -0.03 }, anchor: 'feet' },
  handstand: { front: 0.6, torso: 180, head: 0, armA: [8, 8], armB: [-8, -8], legA: [165, 165], legB: [-165, -165], footA: [160, 0.07], footB: [-160, 0.07], anchor: 'hands' },
};
export const POSE_NAMES = Object.keys(POSES);

// ---------------------------------------------------------------- 姿勢 → 数の組（なめらかに動かすため）
export const ANGLE_KEYS = ['torso', 'head', 'aU', 'aL', 'bU', 'bL', 'cU', 'cL', 'dU', 'dL', 'fA', 'fB'];
const BASE = { front: 1, torso: 0, head: 0, aU: 0, aL: 0, bU: 0, bL: 0, cU: 0, cL: 0, dU: 0, dL: 0, fA: 80, fAl: 0.09, fB: -80, fBl: 0.09, zA: 0.045, zB: -0.045, zAh: null, zBh: null, zC: 0.03, zD: -0.03, hover: 0, rock: 0, scale: 1, wF: 1, wH: 0, wA: 0 };
export function poseVector(name) {
  const s = POSES[name];
  if (!s) throw new Error(`姿勢がありません: ${name}`);
  const o = Object.assign({}, BASE);
  for (const k of ['front', 'torso', 'head', 'hover', 'rock', 'scale']) if (s[k] !== undefined) o[k] = s[k];
  if (s.armA) { o.aU = s.armA[0]; o.aL = s.armA[1]; }
  if (s.armB) { o.bU = s.armB[0]; o.bL = s.armB[1]; }
  if (s.legA) { o.cU = s.legA[0]; o.cL = s.legA[1]; }
  if (s.legB) { o.dU = s.legB[0]; o.dL = s.legB[1]; }
  if (s.footA) { o.fA = s.footA[0]; if (s.footA[1] !== undefined) o.fAl = s.footA[1]; }
  if (s.footB) { o.fB = s.footB[0]; if (s.footB[1] !== undefined) o.fBl = s.footB[1]; }
  if (s.z) Object.assign(o, s.z);
  if (o.zAh === null) o.zAh = o.zA;
  if (o.zBh === null) o.zBh = o.zB;
  o.wF = s.anchor === 'hands' || s.anchor === 'all' ? 0 : 1; o.wH = s.anchor === 'hands' ? 1 : 0; o.wA = s.anchor === 'all' ? 1 : 0;
  return o;
}

export const RAD = Math.PI / 180;
export const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

// 関節の位置を求める（骨盤を原点・面は XY・奥行きは、手足ごとの z）。戻り値は、描くための線分・球・楕円体と、地面に合わせるための高さ
export function solve(v) {
  const D = DIM;
  const up = (d) => [Math.sin(d * RAD), Math.cos(d * RAD)];
  const dn = (d) => [Math.sin(d * RAD), -Math.cos(d * RAD)];
  const [tx, ty] = up(v.torso);
  const nx = Math.cos(v.torso * RAD), ny = -Math.sin(v.torso * RAD);            // 胴に直角（+側）
  const P = [0, 0], N = [tx * D.torso, ty * D.torso];
  const [hx, hy] = up(v.torso + v.head);
  const H = [N[0] + hx * D.neckTo, N[1] + hy * D.neckTo];
  const sw = D.shoulderW * v.front, hw = D.hipW * v.front;
  const shoulder = (sgn) => [N[0] + nx * sw * sgn - tx * D.shoulderDrop, N[1] + ny * sw * sgn - ty * D.shoulderDrop];
  const hip = (sgn) => [P[0] + nx * hw * sgn, P[1] + ny * hw * sgn];
  const step = (o, ang, len) => { const [dx, dy] = dn(ang); return [o[0] + dx * len, o[1] + dy * len]; };
  const limb = (o, a1, a2, l1, l2) => { const m = step(o, a1, l1); return { o, m, e: step(m, a2, l2) }; };
  const arm = (sgn, a1, a2) => limb(shoulder(sgn), a1, a2, D.upperArm, D.foreArm);
  const leg = (sgn, a1, a2) => limb(hip(sgn), a1, a2, D.thigh, D.shin);
  const A = arm(-1, v.aU, v.aL), B = arm(1, v.bU, v.bL), C = leg(-1, v.cU, v.cL), E = leg(1, v.dU, v.dL);
  return { P, N, H, A, B, C, E, zA: v.zA, zB: v.zB, zAh: v.zAh, zBh: v.zBh, zC: v.zC, zD: v.zD, footA: dn(v.fA), footB: dn(v.fB), fAl: v.fAl, fBl: v.fBl };
}

// 地面に合わせる高さ・左右のまん中・横の広がり（足・手・いちばん低い所のどれを地面にするかは、姿勢の anchor の重み wF・wH・wA）
export function fitInfo(v, s = solve(v)) {
  const D = DIM;
  const low = (pts) => Math.min(...pts);
  const footLow = low([s.C.e[1] - D.footR, s.E.e[1] - D.footR, s.C.e[1] + s.footA[1] * s.fAl - D.footR, s.E.e[1] + s.footB[1] * s.fBl - D.footR]);
  const handLow = low([s.A.e[1] - D.handR, s.B.e[1] - D.handR]);
  const all = low([footLow, handLow, s.H[1] - D.head, s.C.m[1] - D.kneeR, s.E.m[1] - D.kneeR, s.A.m[1] - D.elbowR, s.B.m[1] - D.elbowR, s.P[1] - D.torsoR]);
  const ground = v.wF * footLow + v.wH * handLow + v.wA * all;
  const xs = [s.H[0] - D.head, s.H[0] + D.head, s.A.e[0] - D.handR, s.A.e[0] + D.handR, s.B.e[0] - D.handR, s.B.e[0] + D.handR, s.C.e[0] - 0.08, s.C.e[0] + 0.08, s.E.e[0] - 0.08, s.E.e[0] + 0.08, s.P[0] - D.torsoR, s.P[0] + D.torsoR];
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  return { footLow, handLow, all, ground, cx: (minX + maxX) / 2, width: maxX - minX, top: Math.max(s.H[1] + D.head, s.A.e[1] + D.handR, s.B.e[1] + D.handR, s.C.e[1], s.E.e[1]) - ground + v.hover };
}
