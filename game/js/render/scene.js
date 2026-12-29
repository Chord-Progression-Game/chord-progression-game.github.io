// 3D の画面（three.js）: 盤・駒・再生位置・技の囲み・演出。
//   ・盤は 4×2 の8スロット（位置1〜4 が奥の段、5〜8 が手前の段。実機と同じ並び）
//   ・駒は、土台のタイル（働きの色）+ 天面の文字 + 駒の上に立つ3Dの人型（render/figure.js。コードの性格を姿勢で見せる）
//     人型を切ると（?figures=0）、働きを表す形（トニック=球 / サブドミナント=立方体 / ドミナント=三角錐 / 色づけ=八面体）。自作コードで形を選んだときは、その形
//     ※ 形と色の割り当ては、画面のための仮のもの（実物の駒のデザインは、あなたが決める）
//   ・ゲームの状態（盤の中身・判定）は、ここでは持たない。呼ばれた通りに、描くだけ
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { pieceLabelTexture, inkOn, numberTexture, labelTexture, glowTexture, floorTexture } from './textures.js';
import { instanceKey } from '../core/tricks.js';
import { shortTitle } from '../core/scorediff.js';
import { Figure, TILT } from './figure.js';
import { poseForChord, TRICK_POSES } from '../core/figuremap.js';

export const PITCH = 1.78;                        // スロットの間隔
export const ZONE_C = 0.25;                       // マスの中心から、この幅の内側（まん中の細い帯）に置くと、置きかえ。外側（左・右）に置くと、マスを2つに分ける
export const FIGURE_SCALE = 1.16;                 // 駒の上の人型の大きさ（立った姿の高さ）。2026-12-01: 1.0 → 1.16（「少しだけ大きく」のご指定。形を見分けやすく）
const FIGURE_LIFT = 0.19;                         // 人型が大きくなったぶん、駒の上に出すヒントの候補の札を、高くする量
const RIBBON_END = 1.16;                          // 段が変わる技（4番 → 5番）の線を、盤のはしの、どこまで出すか（駒の中心から）
const DROP_H = 1.3, DROP_SEC = 0.24;              // 置いた駒が落ちてくる高さ（盤の単位）と、時間（秒）
const MINOR_SHOW = 3.2;                           // 重ねて数えた技・ループのつなぎ目の技の札: 決まってから、この秒数だけ出す。そのあとは、演奏がその技を通るあいだだけ（2026-12-28。札が何枚も重なって、盤も名前も読めなかった）
const LABEL_LIFT = 0;                             // 奥の段の、技の名前の枠は、人型が大きくなっても、高くしない（頭より上に、すでに余裕がある）。高くすると、画面の上の「技のスタンプ」に隠れて、クリックできなくなる（2026-12-01 夜。+0.19 でも +0.05 でも、PC の 1280×720 で、スタンプの下にもぐった）
export const HALF_DX = 0.36;                      // 分割したマスの、前半・後半の駒の、中心からのずれ（左 = -、右 = +）。半分の駒の幅は 0.62
// 盤の札は短く: 「ドミナントモーション（ツーファイブワン）」のように、よく知られた形の名前があるものは、そちらだけを書く（正式な名前は、右の「技」の欄に出る）
const LABEL_H = 0.34;                             // 技の名前の札（1行）の高さ（盤の単位）
const LABEL_UP = 0.642;                           // 盤の上へ 1 動かすと、画面の上では、この割合だけ上がる（カメラが、見下ろしているぶん）
export const FN_COLORS = { T: '#e9b93f', SD: '#4d88dc', D: '#e2573c', X: '#9b72d4', R: '#8e8a80' };
export const FN_NAMES = { T: 'トニック系（安定）', SD: 'サブドミナント系（広がり）', D: 'ドミナント系（緊張）', X: '色づけ・借用', R: 'くり返し' };

// スロット番号（0〜7）→ 盤の上の位置。0〜3 が奥の段（左から右）、4〜7 が手前の段（左から右）
export function slotPosition(i) {
  const row = i < 4 ? 0 : 1, col = i % 4;
  return new THREE.Vector3((col - 1.5) * PITCH, 0, (row - 0.5) * PITCH);
}

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function ringGeometry(w, h, r, t) {
  const outer = roundedRectShape(w, h, r);
  const inner = roundedRectShape(w - 2 * t, h - 2 * t, Math.max(0.01, r - t));
  outer.holes.push(new THREE.Path(inner.getPoints(8)));
  const g = new THREE.ShapeGeometry(outer, 8);
  g.rotateX(-Math.PI / 2);
  return g;
}
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

// 仕上げの、ごく軽い画づくり（ふち暗く・フィルム粒子・ほんの少し色ずれ）
const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVignette: { value: 0.18 }, uGrain: { value: 0.01 }, uFlash: { value: new THREE.Vector3(0, 0, 0) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uVignette; uniform float uGrain; uniform vec3 uFlash; varying vec2 vUv;
    float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float d = dot(c, c);
      vec2 off = c * d * 0.0;                                      // 色ずれはなし（素直な色）
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col *= 1.0 - uVignette * smoothstep(0.12, 0.62, d * 1.9);
      col += (rnd(vUv * 1400.0 + uTime) - 0.5) * uGrain;
      col += uFlash * (0.25 + d * 1.2);
      gl_FragColor = vec4(col, 1.0);
    }`,
};

// カメラから盤のまん中までの距離 = camDist × EYE_RATIO（カメラは、盤の上 0.74・手前 0.62 の向き）。PC の標準（12.6）での距離が BASE_EYE。
//   霧は、そこから FOG_GAP_NEAR 奥で始まり、FOG_GAP_FAR 奥で背景の色になる（PC では、これまでの 20〜40 と同じ）
const EYE_RATIO = Math.hypot(0.74, 0.62);
const BASE_EYE = 12.6 * EYE_RATIO;
const FOG_GAP_NEAR = 20 - BASE_EYE, FOG_GAP_FAR = 40 - BASE_EYE;

// 1つの駒（働きの色の板・度数の名前・上の人型）を作る。盤（SceneManager._makePiece）と、平らな画面に出す駒の絵（render/pieceicons.js）で、同じものを使う
//   half: 分割したマスの、半分の駒 / figures: 人型をのせるか（false なら、働きの形）/ light: 指で遊ぶ端末の軽い人型 / label: 板の上の文字を描くか / pose: 人型の姿勢（省くと、その駒の姿勢）
export function buildPieceGroup(chord, { half = false, figures = true, light = false, label: withLabel = true, pose = null } = {}) {                                            // half: 分割したマスの、半分の駒（幅 0.62。文字・形は、小さく）
  const g = new THREE.Group();
  const col = new THREE.Color(chord.color || FN_COLORS[chord.fn] || FN_COLORS.X);        // 自作コード・編集したコードは、選んだ色
  const tileCol = col.clone().multiplyScalar(0.8);
  const tile = new THREE.Mesh(new RoundedBoxGeometry(half ? 0.62 : 1.34, 0.22, 1.34, 4, 0.09),
    new THREE.MeshStandardMaterial({ color: tileCol, roughness: 0.6, metalness: 0, emissive: col, emissiveIntensity: 0.0 }));
  tile.position.y = 0.11; tile.castShadow = true; tile.receiveShadow = true;
  g.add(tile);
  const label = new THREE.Mesh(half ? new THREE.PlaneGeometry(0.9, 0.45) : new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshBasicMaterial({ map: pieceLabelTexture(chord.name, chord.isRepeat ? '' : chord.symbol, inkOn(col)), transparent: true, toneMapped: false }));
  label.rotation.x = -Math.PI / 2; label.position.set(0, 0.225, 0.3);
  if (withLabel) g.add(label); else { label.geometry.dispose(); label.material.map.dispose(); label.material.dispose(); }
  if (figures && !chord.isRepeat && !chord.shape) {                         // 駒の上の人型（自分で形を選んだ駒と「→」は、これまでどおりの形）
    const fig = new Figure({ seed: Math.random() * 6, detail: light ? 'low' : 'high' });
    fig.setPose(pose || poseForChord(chord), { snap: true });
    fig.group.scale.setScalar(half ? FIGURE_SCALE * 0.55 : FIGURE_SCALE);
    fig.group.position.set(0, 0.22, half ? -0.3 : -0.27);
    g.add(fig.group);
    g.userData = { tile, shape: fig.group, figure: fig, shapeBaseY: 0.22, label, spin: 0 };
    return g;
  }
  const shapeMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.5, metalness: 0, emissive: col, emissiveIntensity: 0 });
  const key = chord.shape || ({ T: 'sphere', SD: 'cube', D: 'cone', R: 'arrow' }[chord.fn] || 'octa');       // 形: 自分で選んだ形があれば、それ。なければ、働きの形
  let shape, h, spin = 1;
  switch (key) {
    case 'sphere': shape = new THREE.Mesh(new THREE.SphereGeometry(0.34, 36, 24), shapeMat); h = 0.34; spin = 0.2; break;
    case 'cube': shape = new THREE.Mesh(new RoundedBoxGeometry(0.56, 0.56, 0.56, 4, 0.09), shapeMat); shape.rotation.y = Math.PI / 4; h = 0.28; break;
    case 'cone': shape = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.8, 4), shapeMat); shape.rotation.y = Math.PI / 4; h = 0.4; break;
    case 'cylinder': shape = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.62, 36), shapeMat); h = 0.31; break;
    case 'ring': shape = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 18, 44), shapeMat); h = 0.42; break;
    case 'star': {                                                  // 星: 立てた、厚みのある星
      const st = new THREE.Shape();
      for (let i = 0; i < 10; i++) { const r = i % 2 === 0 ? 0.44 : 0.19, a = Math.PI / 2 + (i * Math.PI) / 5; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i === 0) st.moveTo(x, y); else st.lineTo(x, y); }
      st.closePath();
      const geo = new THREE.ExtrudeGeometry(st, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
      geo.translate(0, 0, -0.08);
      shape = new THREE.Mesh(geo, shapeMat); h = 0.44; spin = 0.6; break;
    }
    case 'arrow': {                                                 // 「→」: 板の上に寝かせた、平たい矢印
      const a = new THREE.Shape();
      a.moveTo(-0.42, -0.09); a.lineTo(0.12, -0.09); a.lineTo(0.12, -0.24); a.lineTo(0.44, 0); a.lineTo(0.12, 0.24); a.lineTo(0.12, 0.09); a.lineTo(-0.42, 0.09); a.closePath();
      const geo = new THREE.ExtrudeGeometry(a, { depth: 0.14, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      shape = new THREE.Mesh(geo, shapeMat); h = 0; spin = 0; break;
    }
    default: shape = new THREE.Mesh(new THREE.OctahedronGeometry(0.42), shapeMat); shape.scale.y = 1.25; h = 0.46;
  }
  if (half) { shape.scale.multiplyScalar(0.55); h *= 0.55; }
  shape.position.set(0, 0.22 + h, half ? -0.3 : -0.27); shape.castShadow = true;
  g.add(shape);
  g.userData = { tile, shape, shapeBaseY: shape.position.y, label, spin };
  return g;
}


export class SceneManager {
  constructor(canvas) {
    this.canvas = canvas;
    this.time = 0;
    this.timeScale = 1;
    this.parallax = new THREE.Vector2(0, 0);
    this.pieces = new Array(8).fill(null);          // スロットごとの { chord, group, state }（分割したマスは、前半の駒）
    this.pieces2 = new Array(8).fill(null);         // 分割したマスの、後半の駒（分割していないマスは null）
    this.enclosures = new Map();                    // 技の囲み（キー → Enclosure）
    this.ghosts = [];
    this.preview = null;
    this.guide = null;
    this.hover = -1;
    this.playStep = -1;
    this.bloomKick = 0;
    this.punch = 0;
    this.shake = 0;
    this.flash = new THREE.Vector3(0, 0, 0);
    this.beat = 0;
    this._labelCache = new Map();
    this.poseIcons = {};                            // 人型の姿勢ごとの、小さな絵（setPoseIcons）。「→」の駒の、うすい影と、ヒントの札の絵に使う
    this.figuresOn = !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('figures') === '0');       // 駒の上の人型（?figures=0 で切る）
    this._initRenderer();
    this._initScene();
    this._initBoard();
    this._initEffects();
    this.onResize();
  }

  // ---------------------------------------------------------------- 初期化
  _initRenderer() {
    // 指で遊ぶ端末（スマホ・タブレット）: ブルームは切る。描く細かさ（解像度）は、できるだけ画面の本来の細かさに近く始めて、コマ送りになったら、1段ずつ下げる（_watchFrames）。
    //   ?q=high（いつも最高）・?q=mid・?q=low（いつも軽く）で、固定もできる（動作確認用）
    this.light = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || /iPhone|iPad|iPod|Android/.test(navigator.userAgent || '');
    const q = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('q')) || '';
    this.qualityFixed = ['high', 'mid', 'low'].includes(q);
    this.qualityLevel = q === 'mid' ? 1 : q === 'low' ? 3 : 0;
    this.frameWin = []; this.frameSkip = 90; this.frameCool = 0;      // 重さを測るための、コマの時間（ミリ秒）の記録
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.light, powerPreference: 'high-performance' });
    r.setPixelRatio(this._pixelRatio());
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.0;        // 色を、素直に（フィルム調に、くすませない）
    r.setClearColor(0x131210, 1);
  }

  // 解像度の倍率。スマホ（light）は、描く点の総数の上限（段ごと）で決める: iPhone（DPR 3）で、本来の 3倍に近い細かさから始め、重ければ 2.3倍 → 1.9倍 → 1.6倍。PC は、最大 2倍
  _pixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const w = (this.canvas && this.canvas.clientWidth) || window.innerWidth || 800, h = (this.canvas && this.canvas.clientHeight) || window.innerHeight || 600;
    if (this.light) {
      const budget = [2.6e6, 1.8e6, 1.2e6, 0.8e6][this.qualityLevel] || 0.8e6;
      return Math.max(1, Math.min(dpr, Math.sqrt(budget / (w * h))));
    }
    return Math.min(dpr, [2, 1.5, 1.25, 1][this.qualityLevel] || 1);
  }

  _samples() { return this.light || this.qualityLevel > 0 ? 0 : 4; }                     // ふちをなめらかにする細かさ（PC の、いちばん細かい段だけ）

  // 解像度・影の細かさを、段（0 = いちばん細かい 〜 3）で切り替える
  setQuality(level) {
    this.qualityLevel = Math.max(0, Math.min(3, level));
    const smp = this._samples();
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) if (rt.samples !== smp) { rt.samples = smp; rt.dispose(); }
    const ratio = this._pixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    const key = this.keyLight, size = this.qualityLevel >= 2 ? 1024 : 2048;
    if (key && key.shadow.mapSize.x !== size) { key.shadow.mapSize.set(size, size); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
    this.onResize();
  }

  // 毎フレーム、コマの時間を測る。90コマぶん（約1.5秒）の、まん中の値が、遅ければ（スマホ 24ms = 約40コマ/秒より遅い）、1段下げる。下げたあとは、しばらく測らない
  _watchFrames(dtReal) {
    if (this.qualityFixed || this.qualityLevel >= 3) return;
    if (typeof document !== 'undefined' && document.hidden) { this.frameWin.length = 0; return; }
    if (this.frameSkip > 0) { this.frameSkip--; return; }                    // 起動の直後は、部品の準備で遅いので、測らない
    if (dtReal > 0.25) return;                                                 // タブを切り替えたあとなどの、飛び抜けて長いコマは、数えない
    this.frameWin.push(dtReal * 1000);
    if (this.frameWin.length < 90) return;
    const sorted = this.frameWin.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
    this.frameWin.length = 0;
    if (med > (this.light ? 24 : 28)) { this.setQuality(this.qualityLevel + 1); this.frameSkip = 120; }
  }

  _initScene() {
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x131210, 20, 40);
    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.1, 80);
    this.camTarget = new THREE.Vector3(0, 0.1, 0.0);
    this.shiftX = 0; this.shiftTarget = 0;                  // 画面の中の、盤の左右の位置（タイトルでは、メニューをよけて右へ）
    this.topInset = 0;                                       // PC: シークバーのぶん（px）、盤を下へ（スマホは、見える範囲 region の上で決まる）
    this.viewZoom = 1; this.viewDown = 0;                   // 盤の大きさ（1 = ふだん。大きいほど、小さく見える）と、画面の高さに対する、下へずらす割合（メロディの帯の場所を、あけるため）
    this.phoneZoom = 1; this.phoneDown = 0;                 // スマホ: 上のバー・下のトレイにはさまれた場所の、まん中に盤を置くための補正（setPhoneMode）
    this.baseFov = 36;

    // 駒のつやに、部屋の光がうつる（ごく弱い反射）。外の光は、この部屋の環境マップだけ
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.3;
    scene.add(new THREE.HemisphereLight(0xfff1de, 0x1b1813, 0.7));
    const key = this.keyLight = new THREE.DirectionalLight(0xfff3e2, 2.2);
    key.position.set(-5, 10, 6.5);
    key.castShadow = true; key.shadow.mapSize.set(this.qualityLevel >= 2 ? 1024 : 2048, this.qualityLevel >= 2 ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 30 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffe9d0, 0.35); rim.position.set(6, 5, -7); scene.add(rim);
    this.playLight = new THREE.PointLight(0xffe2b8, 0, 7, 1.6);
    this.playLight.position.set(0, 1.4, 0);
    scene.add(this.playLight);

    // 漂う光の粒（奥行きの演出）
    const N = 140; const mp = new Float32Array(N * 3); this.motes = { pos: mp, seed: new Float32Array(N) };
    for (let i = 0; i < N; i++) { mp[i * 3] = (Math.random() - 0.5) * 26; mp[i * 3 + 1] = Math.random() * 7 + 0.3; mp[i * 3 + 2] = (Math.random() - 0.5) * 22; this.motes.seed[i] = Math.random() * 100; }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
    this.moteMesh = new THREE.Points(mg, new THREE.PointsMaterial({ map: glowTexture(), color: 0x9fb8ff, size: 0.22, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
    this.moteMesh.frustumCulled = false; this.moteMesh.visible = false; scene.add(this.moteMesh);       // 漂う光の粒は、やめた（飾りになるので）

    // 床
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.95, metalness: 0 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.42; floor.receiveShadow = true;
    scene.add(floor);
    this.floor = floor;
  }

  _initBoard() {
    const board = this.board = new THREE.Group();
    this.scene.add(board);
    const W = 4 * PITCH + 0.9, D = 2 * PITCH + 0.9;
    const slab = new THREE.Mesh(new RoundedBoxGeometry(W, 0.4, D, 5, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x2b2823, roughness: 0.72, metalness: 0 }));
    slab.position.y = -0.22; slab.receiveShadow = true; slab.castShadow = true;
    board.add(slab);
    // 盤のふちの、細い光
    const edge = new THREE.Mesh(ringGeometry(W - 0.14, D - 0.14, 0.2, 0.025), new THREE.MeshBasicMaterial({ color: 0x7a7362, transparent: true, opacity: 0.6 }));
    edge.position.y = -0.015; board.add(edge);

    this.slotFrames = [];
    this.slotWells = [];
    for (let i = 0; i < 8; i++) {
      const p = slotPosition(i);
      const well = new THREE.Mesh(new RoundedBoxGeometry(1.52, 0.04, 1.52, 3, 0.1), new THREE.MeshStandardMaterial({ color: 0x171512, roughness: 0.9, metalness: 0 }));
      well.position.set(p.x, -0.012, p.z); well.receiveShadow = true; board.add(well);
      const frame = new THREE.Mesh(ringGeometry(1.52, 1.52, 0.12, 0.022), new THREE.MeshBasicMaterial({ color: 0x857e6c, transparent: true, opacity: 0.5 }));
      frame.position.set(p.x, 0.012, p.z); board.add(frame);
      this.slotFrames.push(frame); this.slotWells.push(well);
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: numberTexture(String(i + 1)), transparent: true, opacity: 0.9 }));
      num.rotation.x = -Math.PI / 2; num.position.set(p.x - 0.62, 0.02, p.z - 0.885); board.add(num);       // マスのふちと、となりのマスのあいだの、まん中。いまの位置の枠（playRing）が、番号にかぶらないように
    }
    // 読む順番の矢印（同じ段のなか）。2マスごとのうすい囲みと、4番から5番への点線は、線が増えて、盤が汚れて見えたので、やめた（2026-12-28。順番は、番号で分かる）
    const chevron = new THREE.Shape(); chevron.moveTo(-0.07, -0.1); chevron.lineTo(0.09, 0); chevron.lineTo(-0.07, 0.1); chevron.lineTo(-0.02, 0);
    const chevGeo = new THREE.ShapeGeometry(chevron); chevGeo.rotateX(-Math.PI / 2);
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7]]) {
      const pa = slotPosition(a), pb = slotPosition(b);
      const m = new THREE.Mesh(chevGeo, new THREE.MeshBasicMaterial({ color: 0x968f7d, transparent: true, opacity: 0.55 }));
      m.position.set((pa.x + pb.x) / 2, 0.02, pa.z); board.add(m);
    }

    // 再生位置
    const ring = this.playRing = new THREE.Mesh(ringGeometry(1.6, 1.6, 0.14, 0.05), new THREE.MeshBasicMaterial({ color: 0xf1ebdd, transparent: true, opacity: 0, depthWrite: false }));
    ring.position.y = 0.03; board.add(ring);
    const glow = this.playGlow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xffd08a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.025; glow.visible = false; board.add(glow);       // 光のたまりは、やめた（輪だけで、いまの位置を示す）
    // ホバー（ドラッグ中に、置ける場所を示す）
    this.hoverRing = new THREE.Mesh(ringGeometry(1.64, 1.64, 0.14, 0.05), new THREE.MeshBasicMaterial({ color: 0xf1ebdd, transparent: true, opacity: 0, depthWrite: false }));
    this.hoverRing.position.y = 0.035; board.add(this.hoverRing);
    // チュートリアルの案内（置く場所）
    this.guideRing = new THREE.Mesh(ringGeometry(1.62, 1.62, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0, depthWrite: false }));
    this.guideRing.position.y = 0.04; board.add(this.guideRing);
    this.guideArrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 20), new THREE.MeshBasicMaterial({ color: 0xf2c14e, transparent: true, opacity: 0, depthWrite: false }));
    this.guideArrow.rotation.x = Math.PI; board.add(this.guideArrow);
  }

  _initEffects() {
    const w = this.canvas.clientWidth || 1280, h = this.canvas.clientHeight || 720;
    // 盤のふち・マスの線が、ぎざぎざ（点線のよう）に見えていたので、PC では、ふちをなめらかにする（MSAA。2026-12-28）。重いときは、setQuality が切る
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this._samples() }));
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.06, 0.4, 0.95);
    this.bloom.enabled = false;                                        // ブルーム（ほんのり光る）は、使わない（つや消しの駒に、光のにじみは合わない。2026-12-28）
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass(FinishShader);
    this.composer.addPass(this.finish);

    // パーティクル（光の粒）
    const N = 900;
    this.pN = N; this.pCursor = 0;
    this.pPos = new Float32Array(N * 3); this.pVel = new Float32Array(N * 3); this.pLife = new Float32Array(N); this.pMax = new Float32Array(N);
    this.pCol = new Float32Array(N * 3); this.pSize = new Float32Array(N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.pCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    geo.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(N), 1));
    this.pAlpha = geo.getAttribute('aLife');
    this.pGeo = geo;
    this.particles = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,                          // 光る粒ではなく、色紙のかけらのような、小さな四角（2026-12-28。加算で光らせると、よくあるエフェクトに見えるので）
      uniforms: { uScale: { value: 600 } },
      vertexShader: 'attribute vec3 aColor; attribute float aSize; attribute float aLife; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC = aColor; vA = aLife; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * uScale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 p = abs(gl_PointCoord - 0.5); if (max(p.x, p.y) > 0.32) discard; gl_FragColor = vec4(vC, smoothstep(0.0, 0.35, vA)); }',
    }));
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
    this.rings = [];                                // 広がる輪（衝撃波）
  }

  // ---------------------------------------------------------------- 大きさ
  onResize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    if (this.light) this.setPixelRatioOnly();                                     // スマホ: 画面の大きさが変わったら、点の総数の上限から、倍率を取りなおす
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this._applyCamera();
    this.particles.material.uniforms.uScale.value = h * 0.9;
  }

  setPixelRatioOnly() {
    const ratio = this._pixelRatio();
    if (Math.abs(ratio - this.renderer.getPixelRatio()) < 0.01) return;
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
  }

  // カメラの距離・ずらしを決める（レンダラーの大きさは変えない。軽い）
  _applyCamera() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    // 画面が細いときは、盤が入るように、カメラを引く
    const need = 8.9 / (2 * Math.tan(THREE.MathUtils.degToRad(this.baseFov / 2)) * this.camera.aspect);
    const d0 = Math.max(12.6, need * 1.05);
    let zoom = this.viewZoom * this.phoneZoom, downPx = h * (this.viewDown + this.phoneDown) + (this.phoneMode ? 0 : this.topInset), shiftX = 0;
    if (!this.phoneMode && this.region && this.region.left !== undefined) {                     // PC（細い窓・iPad の横持ち）: 左右の説明の欄（ガイド・得点の列）にかからないように、盤を引いて、あいだのまん中に（上下は、そのまま）
      const fit = this._fitBoardX(d0 * this.viewZoom, w, h, this.region);
      zoom = this.viewZoom * fit.zoom; shiftX = fit.shiftPx;
    }
    if (!this.phoneMode && this.labelTop && this.labelBottom) {                                 // PC: 奥の段の札（1段め）の上から、手前の段の札（1段め）の下までが、上の帯と下のトレイのあいだに収まるように（メロディの帯があると、手前の札がトレイに隠れていた）
      const fit = this._fitLabels(d0, w, h, zoom, downPx);
      zoom = fit.zoom; downPx = fit.downPx;
    }
    if (this.phoneMode && this.region && this.region.top !== undefined) {                                           // スマホ: 盤を、上のバー・得点・メロディの帯と、下のトレイの、あいだの、まん中に（入りきらなければ、引く。横持ちは、最低でも phoneZoom まで引く）
      const fit = this._fitBoard(d0, w, h, this.region, this.viewZoom * this.phoneZoom);
      zoom = fit.zoom; downPx = fit.shiftPx; shiftX = fit.shiftX;
    }
    this.camDist = d0 * zoom;
    this._fitFog();
    if (Math.abs(downPx) > 0.5 || Math.abs(shiftX) > 0.5) this.camera.setViewOffset(w, h, -Math.round(shiftX), -Math.round(downPx), w, h); else this.camera.clearViewOffset();      // 画像全体を、下・右へずらす（遠近は、変えない）
    this.camera.updateProjectionMatrix();
  }

  // 霧（奥を、背景の色に溶かす）を、カメラから盤までの距離に合わせる（2026-12-03）。
  //   以前は、固定（20〜40）。PC（カメラの距離 12.6）では、盤の奥だけにかかるが、スマホの縦持ちは、盤の幅が入るようにカメラを引く（390×844 で 31）ので、盤まで霧に沈んで、半分ほど暗くなっていた。
  //   縦の短い画面のメロディのモードでは、さらに引いて（48）、盤が霧の外 = 背景の色になり、真っ黒に見えた（被験者の指摘「駒を置くと盤が暗くなる」）。
  //   盤のまん中からの近さで決める: PC では、これまでと同じ 20〜40。床も、遠くから見たとき、ふちが見えないように、同じ割合で広げる
  _fitFog() {
    const eye = this.camDist * EYE_RATIO;
    if (this.scene && this.scene.fog) { this.scene.fog.near = eye + FOG_GAP_NEAR; this.scene.fog.far = eye + FOG_GAP_FAR; }
    this.camera.far = Math.max(80, eye + FOG_GAP_FAR + 20);
    if (this.floor) this.floor.scale.setScalar(Math.max(1, eye / BASE_EYE));
  }

  // 盤（板の四隅と、駒の高さ）を、いまのカメラの姿勢で画面に映したときの、上と下の位置（px）から、領域の中に収まる引き具合（zoom ≧ 1）と、まん中に置くためのずらし量（px）を求める
  _fitBoard(d0, w, h, region, minZoom = 1) {
    const cam = this._fitCam || (this._fitCam = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.1, 80));
    cam.aspect = w / h; cam.fov = this.baseFov; cam.updateProjectionMatrix();
    const v = new THREE.Vector3();
    const hasX = region.left !== undefined && region.right !== undefined;                       // 横持ちで、左にガイドの欄が立っているとき: 左右のあいだにも、収める
    const span = (dist) => {
      cam.position.set(this.shiftTarget, 0.1 + dist * 0.74, dist * 0.62); cam.lookAt(this.shiftTarget, 0.1, 0); cam.updateMatrixWorld(true);          // 動いている途中の位置（shiftX）ではなく、着く場所で計算する（タイトルから遊ぶ画面へ移る途中の位置で決めると、ずれたまま残る）
      let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
      for (const x of [-4.05, 4.05]) for (const z of [-2.3, 2.3]) for (const y of [-0.4, 1.25]) { v.set(x, y, z).project(cam); const py = (-v.y * 0.5 + 0.5) * h; top = Math.min(top, py); bottom = Math.max(bottom, py); }
      if (hasX) for (const x of [-3.4, 3.4]) for (const z of [-1.6, 1.6]) for (const y of [-0.1, 1.25]) { v.set(x, y, z).project(cam); const px = (v.x * 0.5 + 0.5) * w; left = Math.min(left, px); right = Math.max(right, px); }       // 駒のある範囲（板のふちは、欄の下に入ってよい）
      return { top, bottom, left, right };
    };
    const room = Math.max(60, region.bottom - region.top) * 0.94;
    const roomX = hasX ? Math.max(120, region.right - region.left) : Infinity;
    const tooBig = (s) => (s.bottom - s.top) > room * 1.01 || (hasX && (s.right - s.left) > roomX * 1.01);
    let zoom = Math.max(1, minZoom), s = span(d0 * zoom);
    for (let i = 0; i < 4 && tooBig(s); i++) { zoom *= Math.max(1.01, (s.bottom - s.top) / room, hasX ? (s.right - s.left) / roomX : 0); s = span(d0 * zoom); }
    const slack = (region.bottom - region.top) - (s.bottom - s.top), up = slack > 0 && !hasX && this.phonePortrait ? 0.64 : 0.5;         // 縦持ち: あまりは、上に多く（盤の上に、技の札と、理由の札が出る）
    return { zoom, shiftPx: region.top + slack * up - s.top, shiftX: hasX ? (region.left + region.right) / 2 - (s.left + s.right) / 2 : 0 };
  }

  // 盤を、いまのカメラの姿勢で画面に映したときの、左右の位置（px）から、左右の欄のあいだ（region.left〜right）に収まる引き具合（zoom ≧ 1）と、まん中に置くためのずらし量（px）を求める
  _fitBoardX(d0, w, h, region) {
    const cam = this._fitCam || (this._fitCam = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.1, 80));
    cam.aspect = w / h; cam.fov = this.baseFov; cam.updateProjectionMatrix();
    const v = new THREE.Vector3();
    const span = (dist) => {
      cam.position.set(this.shiftTarget, 0.1 + dist * 0.74, dist * 0.62); cam.lookAt(this.shiftTarget, 0.1, 0); cam.updateMatrixWorld(true);          // 動いている途中の位置（shiftX）ではなく、着く場所で計算する（タイトルから遊ぶ画面へ移る途中の位置で決めると、ずれたまま残る）
      let left = Infinity, right = -Infinity;
      for (const x of [-3.4, 3.4]) for (const z of [-1.6, 1.6]) for (const y of [-0.1, 1.25]) { v.set(x, y, z).project(cam); const px = (v.x * 0.5 + 0.5) * w; left = Math.min(left, px); right = Math.max(right, px); }       // 駒のある範囲（板のふちは、説明の欄の下に入ってよい）
      return { left, right };
    };
    const room = Math.max(120, region.right - region.left);
    let zoom = 1, s = span(d0);
    const overR = s.right - region.right, overL = region.left - s.left;          // 右・左の欄にかかる幅（マイナスは、空き）
    if (overR > 0 && -overL > overR) return { zoom: 1, shiftPx: -overR - 4 };       // 片側だけ欄にかかって、反対側が空いている（左のガイドを出さない「自由に作る」を、幅 1024px で開いたとき）: 大きさはそのままで、かかるぶんだけ寄せる
    if (overL > 0 && -overR > overL) return { zoom: 1, shiftPx: overL + 4 };
    if ((s.right - s.left) <= room * 1.2) return { zoom: 1, shiftPx: 0 };                                       // ほぼ収まる・少しかかるだけ（ふつうの PC の窓）: これまでどおり。大きくかかる（幅 1100px 以下の窓・iPad の横持ち）ときだけ、引く
    for (let i = 0; i < 3 && (s.right - s.left) > room * 1.01; i++) { zoom *= (s.right - s.left) / room; s = span(d0 * zoom); }
    return { zoom, shiftPx: (region.left + region.right) / 2 - (s.left + s.right) / 2 };
  }

  // 技の札（奥の段・手前の段の、それぞれ1段め）が、labelTop〜labelBottom に収まる引き具合と、下へのずらし量（px）。収まっているときは、そのまま返す
  _fitLabels(d0, w, h, zoom0, down0) {
    const cam = this._fitCam || (this._fitCam = new THREE.PerspectiveCamera(this.baseFov, w / h, 0.1, 80));
    cam.aspect = w / h; cam.fov = this.baseFov; cam.updateProjectionMatrix();
    const v = new THREE.Vector3(), up = new THREE.Vector3(), room = this.labelBottom - this.labelTop;
    const yOf = (y, z, half) => { v.set(this.shiftTarget, y, z).addScaledVector(up, half).project(cam); return (-v.y * 0.5 + 0.5) * h; };
    const ends = (zoom) => {
      const dist = d0 * zoom; cam.position.set(this.shiftTarget, 0.1 + dist * 0.74, dist * 0.62); cam.lookAt(this.shiftTarget, 0.1, 0); cam.updateMatrixWorld(true); up.setFromMatrixColumn(cam.matrixWorld, 1);
      return [yOf(0.42 + (this.figuresOn ? 0.32 + LABEL_LIFT : 0), -2.4, LABEL_H / 2), yOf(0.12, 2.0, -LABEL_H / 2)];
    };
    let zoom = zoom0, e = ends(zoom);
    if (room < 120) return { zoom, downPx: down0 };                                             // とても低い窓: 盤が小さくなりすぎるので、合わせない
    for (let i = 0; i < 8 && e[1] - e[0] > room; i++) { zoom *= 1.02; e = ends(zoom); }
    return { zoom, downPx: Math.max(this.labelTop - e[0], Math.min(this.labelBottom - e[1], down0)) };
  }

  // スマホの配置（縦持ち・横持ち）: 上のバー・下のトレイにはさまれた、見える場所の、まん中に盤が来るように、少し上へ・（横持ちは）少し小さく。phone = false でもとにもどす
  //   縦持ちのときは、さらに setBoardRegion で、得点・メロディの帯・手順の帯の下からトレイの上までを、教えてもらう
  setPhoneMode(phone, portrait = true) {
    this.phoneMode = !!phone; this.phonePortrait = !!phone && !!portrait;
    this.phoneZoom = phone && !portrait ? 1.22 : 1;
    this.phoneDown = phone ? (portrait ? -0.045 : -0.075) : 0;
    this._applyCamera();
  }

  // 縦持ちのスマホで、盤が見える範囲（上と下の位置。px）。null で、既定の位置
  //   PC では、{ left, right }（左右の説明の欄のあいだ）を渡す。上下は、そのまま
  setBoardRegion(region) {
    const eq = (a, b) => (a === undefined && b === undefined) || (a !== undefined && b !== undefined && Math.abs(a - b) < 1);
    const same = (!region && !this.region) || (region && this.region && eq(region.top, this.region.top) && eq(region.bottom, this.region.bottom) && eq(region.left, this.region.left) && eq(region.right, this.region.right));
    this.region = region || null;
    if (!same) this._applyCamera();
  }

  // PC: 上のバーの下に、シークバーが出るので、盤（と技のラベル）を、そのぶん（px）下へ。0 でもとにもどす
  setTopInset(px) {
    const v = Math.max(0, Math.round(Number.isFinite(px) ? px : 0));
    if (v === this.topInset) return;
    this.topInset = v;
    this._applyCamera();
  }

  // 盤の見え方（PC のメロディのステージでは、画面の上に、メロディの帯が出るので、盤を、少し小さく・下へ）。zoom: 大きいほど小さい / down: 下へずらす割合
  setView({ zoom = 1, down = 0 } = {}) {
    this.viewZoom = zoom; this.viewDown = down;
    this._applyCamera();
  }

  // ---------------------------------------------------------------- 駒
  _makePiece(chord, { half = false } = {}) { return buildPieceGroup(chord, { half, figures: this.figuresOn, light: this.light }); }       // 駒の形は buildPieceGroup（駒の絵 render/pieceicons.js も、同じものを使う）

  // half: このマスは分割されている（前半の駒として、左に、半分の大きさで置く）
  setPiece(slot, chord, { animate = true, half = false } = {}) {
    const old = this.pieces[slot];
    if (old) { this.board.remove(old.group); this._disposeGroup(old.group); this.pieces[slot] = null; }
    if (!chord) return;
    const group = this._makePiece(chord, { half });
    const p = slotPosition(slot);
    group.position.set(p.x + (half ? -HALF_DX : 0), animate ? 2.6 : 0, p.z);
    group.scale.setScalar(animate ? 0.9 : 1);
    this.board.add(group);
    this.pieces[slot] = { chord, group, half, y: animate ? 2.6 : 0, vy: 0, t: animate ? 0 : 1, glow: 0, landed: !animate, seed: Math.random() * 6 };
  }

  // 分割したマスの、後半の駒（右に、半分の大きさで置く）。chord が null なら、取りのぞく
  setPiece2(slot, chord, { animate = true } = {}) {
    const old = this.pieces2[slot];
    if (old) { this.board.remove(old.group); this._disposeGroup(old.group); this.pieces2[slot] = null; }
    if (!chord) return;
    const group = this._makePiece(chord, { half: true });
    const p = slotPosition(slot);
    group.position.set(p.x + HALF_DX, animate ? 2.6 : 0, p.z);
    group.scale.setScalar(animate ? 0.9 : 1);
    this.board.add(group);
    this.pieces2[slot] = { chord, group, half: true, y: animate ? 2.6 : 0, vy: 0, t: animate ? 0 : 1, glow: 0, landed: !animate, seed: Math.random() * 6 };
  }

  _disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) { if (o.material.map && !o.material.userData.keepMap) o.material.map.dispose(); o.material.dispose(); }      // keepMap: 姿勢ごとの絵（みんなで使いまわす）は、手放さない
    });
  }

  chordAt(slot, half = 0) { const p = half === 1 ? this.pieces2[slot] : this.pieces[slot]; return p ? p.chord : null; }

  // ---------------------------------------------------------------- 再生位置
  setPlayhead(step) {
    this.playStep = step;
    if (step < 0) { this.playRing.material.opacity = 0; this.playGlow.material.opacity = 0; this.playLight.intensity = 0; return; }
    const p = slotPosition(step);
    this.playRing.position.x = p.x; this.playRing.position.z = p.z;
    this.playGlow.position.x = p.x; this.playGlow.position.z = p.z;
    this.playTarget = p;
    const pc = this.pieces[step];
    if (pc) pc.glow = 1;
  }

  beatPulse(strength = 1) { this.beat = Math.max(this.beat, strength); }
  // 盤を、画面の右へ寄せる量（世界の単位。マイナス = 盤が右へ動く）
  setShift(x) { if (x === this.shiftTarget) return; this.shiftTarget = x; this._applyCamera(); }

  // ---------------------------------------------------------------- 技の囲み
  static instanceKey(ins) { return instanceKey(ins); }

  // 技の一覧が変わったとき。すでにあるものは、そのまま残す。新しく決まったものには、演出を付ける
  setAnalysis(instances, { onNew = null } = {}) {
    const want = new Map(instances.map((i) => [SceneManager.instanceKey(i), i]));
    let removed = false;
    for (const [key, enc] of this.enclosures) {
      if (!want.has(key) && !enc.dying) { enc.dying = 0.0001; removed = true; }
    }
    for (const [key, ins] of want) {
      const ex = this.enclosures.get(key);
      if (ex) {                                                                           // 前からある囲み（消えかけのものも）: いまの技の内容に合わせる。後から名前のついた進行ができて、「重ねて数えた技」に変わったものは、ふだんは出さない側へ（2026-12-28。この印が古いまま残って、小さな技の札が、いつまでも並んでいた）
        ex.dying = 0; ex.instance = ins; ex.minor = !!(ins.overlay || ins.seam); if (!ex.minor) ex.show = true;
        this._updateLabel(ex); continue;
      }
      {
        const enc = this._buildEnclosure(ins);
        this.enclosures.set(key, enc);
        if (onNew) onNew(ins, enc);
      }
    }
    this._layoutLabels();
    this._applyFigurePoses(instances);
  }

  // 技が決まったとき、その最後の駒の人型は、技の姿勢になる（偽終止 = 考える人 / ピカルディ終止 = 手を合わせる）。決まっていないあいだは、駒そのものの姿勢
  _applyFigurePoses(instances = this._lastInstances || []) {
    this._lastInstances = instances;
    const over = new Map();
    for (const ins of instances) { const pose = TRICK_POSES[ins.kind]; if (pose && !ins.warn) over.set(ins.endFirst, pose); }
    for (let i = 0; i < 8; i++) {
      const pc = this.pieces2[i] || this.pieces[i];                                      // 分割したマスは、あとの駒（その技の、最後の和音）
      for (const q of [this.pieces[i], this.pieces2[i]]) {
        if (!q) continue;
        if (q.chord.isRepeat) { this._setRepeatGhost(q, this._repeatSource(i)); continue; }          // 「→」: 前のコマの人型の、うすい影
        if (!q.group.userData.figure) continue;
        const want = q === pc && over.has(i) ? over.get(i) : poseForChord(q.chord);
        if (q.pose !== want) { q.pose = want; q.group.userData.figure.setPose(want); }                // q.pose = いまの姿勢の名前（駒の記録に持つ）
      }
    }
  }

  // 盤の駒を作りなおしたあと（自作コードの編集など）に、人型の姿勢と「→」の影を、いまの盤の並びにそろえる
  refreshFigures() { this._applyFigurePoses(); }

  // 人型の姿勢ごとの小さな絵（render/figureicons.js の renderPoseIcons の戻り値）を、受け取る。「→」の駒の、うすい影と、ヒントの札に使う
  setPoseIcons(icons) {
    this.poseIcons = {};
    if (!icons) return;
    const meta = icons.meta || {};
    for (const [name, url] of Object.entries(icons)) {
      const img = new Image();
      const entry = { img, meta: meta[name] || null, tex: null };
      img.onload = () => {
        entry.tex = new THREE.Texture(img); entry.tex.colorSpace = THREE.SRGBColorSpace; entry.tex.anisotropy = 4; entry.tex.needsUpdate = true;
        this._applyFigurePoses();
      };
      img.src = url;
      this.poseIcons[name] = entry;
    }
  }

  // 「→」の駒が、くり返している和音（前へたどって、最初に見つかる、「→」でない駒の、最後に鳴るコード）。なければ null（前が空きなら、休み）
  //   音の側（core/voicing.js の resolveChordAtStep）と同じ規則。分割したマスは、後半のコード
  _repeatSource(i) {
    for (let j = 1; j < 8; j++) {
      const p = (((i - j) % 8) + 8) % 8;
      const pc = this.pieces2[p] || this.pieces[p];
      if (!pc) return null;
      if (!pc.chord.isRepeat) return pc.chord;
    }
    return null;
  }

  // 「→」の駒の上に、前のコマの人型の、うすい影（半透明の絵）を立たせる。chord が null なら、消す
  _setRepeatGhost(q, chord) {
    const ud = q.group.userData;
    const pose = this.figuresOn && chord && !chord.shape ? poseForChord(chord) : null;           // 形を自分で選んだ自作コードは、人型ではなく、選んだ形で出す。その「→」にも、人型の影は、出さない
    const icon = pose ? this.poseIcons[pose] : null;
    if (!icon || !icon.tex || !icon.meta) { if (ud.ghost) ud.ghost.visible = false; ud.ghostPose = null; return; }
    if (!ud.ghost) {
      const grp = new THREE.Group();
      grp.position.set(0, 0.22, -0.27); grp.scale.setScalar(FIGURE_SCALE);
      const tilt = new THREE.Group(); tilt.rotation.x = -TILT * Math.PI / 180;               // 本物の人型と同じに、盤を見下ろすカメラに合わせて、後ろへ倒す
      const mat = new THREE.MeshBasicMaterial({ map: icon.tex, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
      mat.userData.keepMap = true;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      plane.renderOrder = 3;
      tilt.add(plane); grp.add(tilt); q.group.add(grp);
      ud.ghost = grp; ud.ghostPlane = plane;
    }
    if (ud.ghostPose !== pose) {
      ud.ghostPose = pose;
      const m = icon.meta, plane = ud.ghostPlane;
      plane.material.map = icon.tex; plane.material.needsUpdate = true;
      plane.scale.set(m.half * 2, m.half * 2, 1);
      plane.position.set(m.cx, m.cy, 0);
    }
    ud.ghost.visible = true;
  }

  // 駒の上の人型を、入れる・切る（盤の駒を、そのままの並びで作り直す）
  setFigures(on) {
    on = !!on;
    if (on === this.figuresOn) return;
    this.figuresOn = on;
    for (let i = 0; i < 8; i++) {
      for (const half of [0, 1]) {
        const pc = half ? this.pieces2[i] : this.pieces[i];
        if (!pc) continue;
        const chord = pc.chord, wasHalf = pc.half;
        if (half) this.setPiece2(i, chord, { animate: false }); else this.setPiece(i, chord, { animate: false, half: wasHalf });
      }
    }
    this._applyFigurePoses();
  }

  _buildEnclosure(ins) {
    const color = new THREE.Color(ins.color);
    const group = new THREE.Group();
    const centers = ins.positions.map((p) => slotPosition(p));
    // 輪っか（駒のまわり）
    const frames = [];
    for (const c of centers) {
      const m = new THREE.Mesh(ringGeometry(1.64, 1.64, 0.15, 0.06), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false }));
      m.position.set(c.x, 0.05, c.z); group.add(m); frames.push(m);
    }
    // となりの駒を、つなぐ線。4番 → 5番（段が変わる）・8番 → 1番（ループのつなぎ目）は、盤をななめに横切らず、右のはしへ出て、左のはしから入る（文章の行が変わるのと同じ。2026-12-28。ななめの線が、ほかの駒と札の上を通って、読みにくかった）
    let ribbon = null;
    if (centers.length > 1) {
      ribbon = new THREE.Group();
      ribbon.material = new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(0.92), transparent: true, opacity: 0.95, depthWrite: false });
      const bar = (x0, x1, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(x1 - x0), 0.05, 0.1), ribbon.material); m.position.set((x0 + x1) / 2, 0.05, z); ribbon.add(m); };
      for (let i = 1; i < centers.length; i++) {
        const a = centers[i - 1], b = centers[i];
        if (Math.abs(a.z - b.z) < 0.01 && b.x > a.x) bar(a.x + 0.82, b.x - 0.82, a.z);
        else { bar(a.x + 0.82, a.x + RIBBON_END, a.z); bar(b.x - RIBBON_END, b.x - 0.82, b.z); }
      }
      group.add(ribbon);
    }
    // ラベル
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    label.renderOrder = 20;
    const mid = centers.reduce((a, c) => a.add(c), new THREE.Vector3()).multiplyScalar(1 / centers.length);
    label.position.set(mid.x, 1.95, mid.z - 0.1);
    group.add(label);                                   // 位置は _layoutLabels が決める
    this.board.add(group);
    const enc = { key: SceneManager.instanceKey(ins), instance: ins, group, frames, ribbon, label, age: 0, dying: 0, glow: 0, color, mid, minor: !!(ins.overlay || ins.seam), show: true, vis: 1, under: 0 };       // minor: 重ねて数えた技・ループのつなぎ目の技（ふだんは、囲みも札も出さない）
    this._updateLabel(enc);
    group.scale.setScalar(0.92);
    return enc;
  }

  _updateLabel(enc) {
    const ins = enc.instance;
    const sig = `${ins.name}|${ins.sub || ''}|${ins.variant || ''}|${ins.total}|${ins.color}|${ins.chain}|${ins.comboMult}`;
    if (enc.sig === sig) return;
    enc.sig = sig;
    // 札は、1行だけ:「技の名前 +点数」。囲みと同じ色の、ベタ塗り（2026-12-28。以前は、名前・形・点数の3行の枠で、技が増えると、札どうしが重なって、駒も札も読めなかった。形・コンボ・くわしい理由は、右の「技」の欄）
    const line = ins.warn
      ? { text: `？ ${ins.title}`, size: 54, color: '#f1ebdd', weight: 700, tail: { text: `−${-ins.total}`, size: 54, color: '#f0907a', weight: 700 } }       // 「？」: 冒頭のドミナント（技ではない。減点）
      : { text: shortTitle(ins), size: 54, color: '#161412', weight: 700, tail: { text: `+${ins.total}`, size: 54, color: '#161412', weight: 700 } };
    const { texture, aspect } = labelTexture([line], { pad: 14, bg: ins.warn ? '#4a453b' : ins.color, radius: 6, width: 1400 });
    if (enc.label.material.map) enc.label.material.map.dispose();
    enc.label.material.map = texture; enc.label.material.needsUpdate = true;
    const h = LABEL_H * (this.phoneMode ? 1.3 : 1);                                       // スマホは、盤が小さいので、札を少し大きく
    enc.label.scale.set(h * aspect, h, 1);
    enc.labelWidth = h * aspect;
    this._layoutLabels();
  }

  // ラベルは、盤の外（奥の段の上・手前の段の下）に、重ならないように並べる。出ていない札（minor で、いま通っていないもの）は、場所をとらない
  _layoutLabels() {
    const encs = [...this.enclosures.values()].filter((e) => !e.dying && e.labelWidth && e.show).sort((a, b) => (a.minor - b.minor) || (a.instance.startPos - b.instance.startPos));
    const lanes = { top: [], bottom: [] };
    const hints = this.ghosts.length && this.ghostSlot < 4 ? this.ghostRects().filter((_, i) => this.ghosts[i].tier === 1) : [];       // 奥の段の「おすすめ」の札（画面の px）
    for (const e of encs) {
      const ps = e.instance.positions;
      const topPs = ps.filter((p) => p < 4), botPs = ps.filter((p) => p >= 4);
      const top = topPs.length >= botPs.length;
      const xs = (top ? topPs : botPs).map((p) => slotPosition(p).x);
      const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
      const w = e.labelWidth, h = e.label.scale.y;
      const group = top ? lanes.top : lanes.bottom;
      let level = 0;
      while (group.some((l) => l.level === level && Math.abs(l.x - midX) < (l.w + w) / 2 + 0.12)) level++;
      const lane = { x: midX, w, level }; group.push(lane);
      const step = level * (h + 0.07) / LABEL_UP;                                              // 1段ぶん、画面の上で、札の高さ + すきま
      e.target = top ? new THREE.Vector3(midX, 0.42 + (this.figuresOn ? 0.32 + LABEL_LIFT : 0) + (h - LABEL_H) / 2 / LABEL_UP + step, -2.4) : new THREE.Vector3(midX, 0.12 - (h - LABEL_H) / 2 / LABEL_UP - step, 2.0);
      if (top && hints.length) {                                                                // 「おすすめ」の札にかかるときは、左へよける（囲みの左はしまで。同じ段の左の札には、ぶつけない）。左へよけきれないとき（スマホの長い名前・前のマスを空けて置いたとき）は、候補の上へ上げる
        const left = Math.max(Math.min(...xs) - 0.67 + w / 2, ...group.filter((l) => l !== lane && l.level === level && l.x < midX).map((l) => l.x + (l.w + w) / 2 + 0.12));
        const o = this._overHints(e.target, w, h, hints, Math.max(0, midX - left));
        lane.x = midX - o.left; e.target.x = lane.x;
        lane.up = Math.max(o.up, ...group.filter((l) => l !== lane && l.level === level - 1 && Math.abs(l.x - lane.x) < (l.w + w) / 2 + 0.12).map((l) => l.up || 0)); e.target.y += lane.up;       // 下の段の札が上がったら、その上の段の札も上げる
      }
      const cut = top && this.labelTop ? this._keepBelow(e.target, h, this.labelTop, level > 0) : false;             // 2段めの札で、上のバー・得点の欄にかかるものは、出さない（下げると、1段めの札に重なる）
      const cutLow = !top && this.labelBottom ? this._keepAbove(e.target, h, this.labelBottom, level > 0) : false;       // 手前の段の札が、下のトレイに隠れないように（1段めは上げる・2段めは出さない）
      e.label.visible = level < 2 && !cut && !cutLow;
      if (!e.placed || e.age === 0) { e.label.position.copy(e.target); e.placed = true; }         // age 0: まだ1度も描いていない（置いた瞬間は、判定とヒントで、2回並べる）
    }
  }
  // 札（中心 pos・大きさ w × h）が、ヒントの札（画面の px の四角の一覧）にかからないために、左へ動かす量・上へ動かす量（盤の単位。かからなければ 0）。room = 左へ動かせる幅
  _overHints(pos, w, h, hints, room) {
    const rect = this.canvas.getBoundingClientRect(), v = new THREE.Vector3(), m = this.camera.matrixWorld;
    this.camera.updateMatrixWorld(true);
    const right = new THREE.Vector3().setFromMatrixColumn(m, 0), up = new THREE.Vector3().setFromMatrixColumn(m, 1);
    const at = (sx, sy) => { v.copy(pos).addScaledVector(right, sx * w / 2).addScaledVector(up, sy * h / 2).project(this.camera); return [rect.left + (v.x * 0.5 + 0.5) * rect.width, rect.top + (-v.y * 0.5 + 0.5) * rect.height]; };
    const [l, t] = at(-1, 1), [r, b] = at(1, -1);
    const over = hints.filter((q) => Math.min(r, q[2]) - Math.max(l, q[0]) > 0 && Math.min(b, q[3]) - Math.max(t, q[1]) > 2);
    if (!over.length) return { left: 0, up: 0 };
    const left = (r - Math.min(...over.map((q) => q[0])) + 6) * w / Math.max(1, r - l);
    if (left > room + 0.02 || over.some((q) => q[0] + q[2] < l + r)) {                        // 左へよけきれない・ヒントの札が左にある（前のマスを空けて置いたとき。左へ動かすと、もっと隠す）: 候補の列の上へ
      v.copy(pos).setY(pos.y + 0.1).addScaledVector(up, h / 2).project(this.camera);
      const per = t - (rect.top + (-v.y * 0.5 + 0.5) * rect.height);                          // 0.1 上げると、何 px 動くか
      return { left: 0, up: per > 0.01 ? 0.1 * (b - Math.min(...hints.map((q) => q[1])) + 5) / per : 0 };
    }
    return { left, up: 0 };
  }

  // 札の上のふちが、画面の y（px。シークバーの下）より上へ出ないように、下げる。only = true: 下げずに、出てしまうかだけを返す
  _keepBelow(pos, h, minY, only = false) {
    const rect = this.canvas.getBoundingClientRect(), v = new THREE.Vector3();
    this.camera.updateMatrixWorld(true);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const yOf = () => { v.copy(pos).addScaledVector(up, h / 2).project(this.camera); return rect.top + (-v.y * 0.5 + 0.5) * rect.height; };
    const y0 = yOf(); if (y0 >= minY) return false;
    if (only && minY - y0 > 3) return true;
    pos.y -= 0.1; const per = yOf() - y0;                                                     // 0.1 下げると、何 px 動くか
    pos.y += 0.1; if (per > 0.01) pos.y -= 0.1 * (minY - y0) / per;
    return false;
  }
  // 札の下のふちが、画面の y（px。下のトレイの上）より下へ出ないように、上げる。only = true: 上げずに、出てしまうかだけを返す
  _keepAbove(pos, h, maxY, only = false) {
    const rect = this.canvas.getBoundingClientRect(), v = new THREE.Vector3();
    this.camera.updateMatrixWorld(true);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const yOf = () => { v.copy(pos).addScaledVector(up, -h / 2).project(this.camera); return rect.top + (-v.y * 0.5 + 0.5) * rect.height; };
    const y0 = yOf(); if (y0 <= maxY) return false;
    if (only && y0 - maxY > 3) return true;
    pos.y += 0.1; const per = y0 - yOf();
    pos.y -= 0.1; if (per > 0.01) pos.y += 0.1 * (y0 - maxY) / per;
    return false;
  }
  // 技のスタンプ・点の理由の札が出ている四角（px。[左, 上, 右, 下] の一覧）。重なる札を、そのあいだだけ、かくす（app.js が、毎フレーム渡す）
  setLabelMask(rects) { this.labelMask = rects || []; }
  _underMask(enc) {
    if (!this.labelMask || !this.labelMask.length) return false;
    const r = this.labelScreenRect(enc.instance); if (!r) return false;
    return this.labelMask.some((m) => Math.min(r.x + r.w / 2, m[2]) - Math.max(r.x - r.w / 2, m[0]) > 0 && Math.min(r.y + r.h / 2, m[3] + 3) - Math.max(r.y - r.h / 2, m[1] - 3) > 0);
  }
  // 札を出してよい、いちばん上（px。シークバーの下。app.js の watchLayout から）
  setLabelTop(px) { const v = Math.max(0, Math.round(px || 0)); if (v === this.labelTop) return; this.labelTop = v; this._applyCamera(); this._layoutLabels(); }
  // 札を出してよい、いちばん下（px。下のトレイの上。0 = 決めない）
  setLabelBottom(px) { const v = Math.max(0, Math.round(px || 0)); if (v === this.labelBottom) return; this.labelBottom = v; this._applyCamera(); this._layoutLabels(); }

  // 演奏の位置が、いま通っている技（instanceKey の集合）。その技の囲みは、通っているあいだ、ずっと明るい（以前は、最後の駒の1拍だけ）。null で、すべて消す
  setPlayingInstances(keys) {
    for (const [key, enc] of this.enclosures) enc.hold = !!(keys && keys.has(key));
  }

  // 再生位置が、その技を通っているあいだ、光を強める
  highlightInstance(ins, amount = 1) {
    const enc = this.enclosures.get(SceneManager.instanceKey(ins));
    if (enc) enc.glow = Math.max(enc.glow, amount);
  }

  // ---------------------------------------------------------------- ヒント・案内・プレビュー
  setGhosts(slot, items) {
    for (const g of this.ghosts) { this.board.remove(g.sprite); g.sprite.material.map.dispose(); g.sprite.material.dispose(); }
    const had = this.ghosts.length > 0; this.ghosts = []; this.ghostSlot = slot;
    if (slot === null || slot === undefined || !items.length) { if (had) this._layoutLabels(); return; }
    const p = slotPosition(slot), low = slot >= 4, gap = 0.1;
    // 手前の段の札は、同じ段に置いてある駒の名前にかけない。左右の駒の名前のあいだ（lo〜hi）に収める（以前は、7番・8番の候補の札が、となりの駒の名前の上に重なって、どちらも読めなかった。2026-12-28）
    //   奥の段の「発展」の札（下の段）も同じ（となりの駒の人型の前に重なっていた。2026-12-30）。「おすすめ」の札（上の段）は、人型の頭より上なので、横に広がってよい
    const first = low ? 4 : 0;
    const edge = (d) => { for (let j = slot + d; j >= first && j < first + 4; j += d) if (this.pieces[j]) return slotPosition(j).x - d * 0.62; return d < 0 ? -3.2 : 3.5; };
    const nearLo = edge(-1), nearHi = edge(1);
    const wide = (list) => list.reduce((s, sp) => s + sp.scale.x, 0) + gap * Math.max(0, list.length - 1);
    const drop = (sp) => { sp.material.map.dispose(); sp.material.dispose(); };
    // おすすめ（上の段・少し大きく）と、発展（下の段・小さく）。ラベルどうしが重ならないように、幅に合わせて横に並べる
    const rows = [items.filter((it) => it.tier === 1), items.filter((it) => it.tier !== 1)];
    rows.forEach((row, r) => {
      const make = (icons) => row.map((it) => {
        const pose = icons && this.figuresOn && it.chord && !it.chord.shape ? poseForChord(it.chord) : null;       // 候補の和音の姿勢の、小さな絵（札の左に）。和音（it.chord）から決める。形を自分で選んだ自作コードは、人型ではないので、絵なし。絵がまだ読めていなければ、文字だけ
        const ic = pose && this.poseIcons[pose] && this.poseIcons[pose].img && this.poseIcons[pose].img.complete && this.poseIcons[pose].img.naturalWidth ? this.poseIcons[pose].img : null;
        const { texture, aspect } = labelTexture([{ text: it.name, size: 62, color: it.tier === 1 ? '#f1ebdd' : '#cfc7b6', weight: 700 }, { text: it.symbol, size: 38, color: it.tier === 1 ? '#cfc7b6' : '#aaa393', weight: 500 }],
          { border: it.tier === 1 ? '#f1ebdd' : '#7d7769', bg: 'rgba(28,26,23,0.72)', pad: 24, radius: 10, icon: ic, minWidth: icons ? 260 : 130 });
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: it.tier === 1 ? 0.7 : 0.4, depthTest: false, depthWrite: false, toneMapped: false }));
        const h = r === 0 ? 0.62 : 0.5;
        sprite.scale.set(h * aspect, h, 1);
        sprite.renderOrder = 15;
        sprite.userData.pose = ic ? pose : null;                                                          // 札に添えた人型の姿勢（絵が出ているときだけ。テスト用）
        return sprite;
      });
      const tight = low || r === 1, lo = tight ? nearLo : -3.2, hi = tight ? nearHi : 3.2;
      let sprites = make(true), k = 1;
      if (tight && wide(sprites) > hi - lo) {                                      // 入りきらないとき: 人型の絵を外す → 8割まで小さく → それでも入らない分は、後ろの候補から、盤の上には出さない（下の駒の列には、どの候補にも「おすすめ」「発展」の印が出ている）
        if (low || wide(sprites) * 0.84 > hi - lo) {                               // 奥の段で、少し小さくすれば入るときは、人型の絵を残す
          sprites.forEach(drop); sprites = make(false);
          while (sprites.length > 1 && wide(sprites) * 0.8 > hi - lo) drop(sprites.pop());
        }
        k = Math.min(1, (hi - lo) / wide(sprites));
        for (const sp of sprites) sp.scale.multiplyScalar(k);
      }
      const total = wide(sprites) - gap * (1 - k) * Math.max(0, sprites.length - 1);
      const from = slot > 0 && this.pieces[slot - 1] ? Math.max(p.x - total / 2, p.x - 0.7) : p.x - total / 2;       // 置く場所の真ん中に。左のマスに駒があるときは、その駒の名前（奥の段では、上に出る技の札）にかぶせず、置く場所の左はしから
      let x = Math.max(lo, Math.min(hi - total, from));
      sprites.forEach((sp, i) => {
        // 奥の段（1〜4番）の候補は、上に。手前の段（5〜8番）の候補は、空いている（置く）場所の上に重ねる（下は、操作の欄に隠れるため）
        if (slot >= 4) sp.position.set(x + sp.scale.x / 2, (r === 0 ? 0.62 : 0.28), p.z + (r === 0 ? -0.1 : 0.5));
        else sp.position.set(x + sp.scale.x / 2, (r === 0 ? (rows[1].length ? 2.17 : 2.0) : 1.36) + (this.figuresOn ? FIGURE_LIFT : 0), p.z + 0.2);          // 候補が増えて、横に広がる（4+5）ので、置いてある駒の頭より上に出す（人型が大きいぶん、さらに上）。2段のときは、上の段を少し上げる（ななめから見るので、間がつまって、下の段の上のふちが 8px 隠れていた。2026-12-29）
        x += sp.scale.x + gap * k;
        this.board.add(sp);
        this.ghosts.push({ sprite: sp, base: sp.position.clone(), phase: i * 1.3 + r, tier: row[i].tier, id: row[i].id, pose: sp.userData.pose });
      });
    });
    this._layoutLabels();                                                          // 技の名前の札を、「おすすめ」の札からよけて、並べなおす
  }

  setGuide(slot) { this.guide = slot === null || slot === undefined ? null : slot; }
  // ring: 置ける場所の枠も出すか（ドラッグ中・駒を選んでいるとき）。出さないときは、駒が少し光るだけ
  setHover(slot, ring = true) { this.hover = slot; this.hoverRingOn = ring; }
  // 持ち上げた駒を、盤の上で隠す（手に持っている間）
  setPieceVisible(slot, visible, half = 0) { const p = half === 1 ? this.pieces2[slot] : this.pieces[slot]; if (p) p.group.visible = visible; }

  // ドラッグ中、置こうとしている駒の透けたプレビュー（slot = -1 で消す）
  //   zone: 'C' = そのマスに置く（駒があれば置きかえ）/ 'L'・'R' = 駒のあるマスの、左・右に重ねて置く（マスを2つに分ける）。L・R は、半分の大きさで、その側に出す
  setPreview(slot, chord, zone = 'C') {
    if (this.preview) { this.board.remove(this.preview.group); this._disposeGroup(this.preview.group); this.preview = null; }
    if (slot < 0 || !chord) return;
    const half = zone === 'L' || zone === 'R';
    const group = this._makePiece(chord, { half });
    group.traverse((o) => { if (o.material) { o.material.transparent = true; o.material.opacity = 0.5; o.material.depthWrite = false; } });
    const p = slotPosition(slot);
    group.position.set(p.x + (zone === 'L' ? -HALF_DX : zone === 'R' ? HALF_DX : 0), 0.5, p.z);
    this.board.add(group);
    this.preview = { group, slot, zone };
  }

  // ---------------------------------------------------------------- 当たり判定
  // 画面の位置 → スロット番号（盤の外は -1）
  // ヒントの候補（盤の上の、透けた札）の上にいるか。いれば { id, slot, index }（クリックで、その駒を置く）。なければ null
  pickGhost(clientX, clientY) {
    if (!this.ghosts.length || this.ghostSlot === null || this.ghostSlot === undefined) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    this.board.updateMatrixWorld(true);
    const hits = ray.intersectObjects(this.ghosts.map((g) => g.sprite), false);
    if (!hits.length) return null;
    const index = this.ghosts.findIndex((g) => g.sprite === hits[0].object);
    return index < 0 ? null : { id: this.ghosts[index].id, slot: this.ghostSlot, index };
  }
  // 置いてある駒（板と人型）の上にいるか。いれば、そのマスの番号。なければ -1（2026-12-23 のご指摘: ヒントの候補の札が駒に被って、駒を動かそうとして押すと、候補のほうを置いてしまった）
  //   駒の箱（板 + 人型）を画面に写した四角に、指が入っているか。重なる駒は、画面の手前（z が大きいほう）を選ぶ
  pickPieceSlot(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    this.board.updateMatrixWorld(true);
    const box = new THREE.Box3(), v = new THREE.Vector3();
    let best = -1, bestZ = -1e9;
    for (const list of [this.pieces, this.pieces2]) {
      for (let i = 0; i < list.length; i++) {
        const pc = list[i];
        if (!pc || !pc.group || !pc.group.visible) continue;
        box.setFromObject(pc.group);
        if (box.isEmpty()) continue;
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (let k = 0; k < 8; k++) {
          v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(this.camera);
          const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width, sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
          if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
        }
        if (clientX < x0 || clientX > x1 || clientY < y0 || clientY > y1) continue;
        const z = (box.min.z + box.max.z) / 2;
        if (z > bestZ) { bestZ = z; best = i; }
      }
    }
    return best;
  }
  // 技の名前の枠（3D のラベル）の上にいるか。いれば、その技（判定の instance。「？」を含む）。なければ null（クリックで、詳細を出す）
  //   枠の画面の上の大きさに、指で押せるだけの余白（pad px）を足して、当たりにする。スマホの小さな枠でも、押しやすいように
  pickLabel(clientX, clientY, pad = 10) {
    let best = null, bd = 1e9;
    for (const e of this.enclosures.values()) {
      if (e.dying || !e.label.visible || e.label.material.opacity <= 0.35) continue;
      const r = this.labelScreenRect(e.instance);
      if (!r) continue;
      const dx = Math.abs(clientX - r.x) - r.w / 2, dy = Math.abs(clientY - r.y) - r.h / 2;
      if (dx <= pad && dy <= pad) { const d = Math.max(dx, dy); if (d < bd) { bd = d; best = e.instance; } }
    }
    return best;
  }
  // 技の枠の、画面の上の位置と大きさ（テスト・案内用）。見えない枠は null
  labelScreenRect(ins) {
    const enc = this.enclosures.get(SceneManager.instanceKey(ins));
    if (!enc || enc.dying || !enc.label.visible || !enc.show) return null;
    this.board.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const pos = enc.label.getWorldPosition(new THREE.Vector3());
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const toScreen = (v) => { const q = v.clone().project(this.camera); return { x: rect.left + (q.x * 0.5 + 0.5) * rect.width, y: rect.top + (-q.y * 0.5 + 0.5) * rect.height }; };
    const c = toScreen(pos);
    const r = toScreen(pos.clone().addScaledVector(right, enc.label.scale.x / 2));
    const t = toScreen(pos.clone().addScaledVector(up, enc.label.scale.y / 2));
    return { x: c.x, y: c.y, w: Math.abs(r.x - c.x) * 2, h: Math.abs(t.y - c.y) * 2 };
  }
  // ヒントの候補の札が、画面で占める四角 [左, 上, 右, 下]（px）。点の理由の札（ui/scorefx.js）を、候補の上に出さないために
  ghostRects() {
    if (!this.ghosts.length) return [];
    this.camera.updateMatrixWorld(true); this.board.updateMatrixWorld(true);
    const rect = this.canvas.getBoundingClientRect();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1), v = new THREE.Vector3(), q = new THREE.Vector3();
    return this.ghosts.map((g) => {
      g.sprite.getWorldPosition(v);
      const at = (sx, sy) => { q.copy(v).addScaledVector(right, sx * g.sprite.scale.x / 2).addScaledVector(up, sy * g.sprite.scale.y / 2).project(this.camera); return [rect.left + (q.x * 0.5 + 0.5) * rect.width, rect.top + (-q.y * 0.5 + 0.5) * rect.height]; };
      const a = at(-1, 1), b = at(1, -1);
      return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    });
  }
  // 案内の矢印をよけて上げる候補の札が、シークバーに隠れない所までにする（横持ちのスマホは、盤の上がせまい。上げないときの高さより下へは、下げない。2026-12-29）
  _fitGhostLift(lift) {
    const rect = this.canvas.getBoundingClientRect(), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1), v = new THREE.Vector3();
    const topOf = (g, y) => { v.copy(g.base).addScaledVector(up, g.sprite.scale.y / 2); v.y += y; v.project(this.camera); return rect.top + (-v.y * 0.5 + 0.5) * rect.height; };
    let down = 0;
    for (const g of this.ghosts) {
      const high = topOf(g, lift); if (high >= this.labelTop) continue;
      const low = topOf(g, lift - 1);                                                                          // 1 下げたときの高さ（画面の px）から、下げる量を求める。もとの高さ（0）より下げることもある（パソコンのメロディのステージ: 盤が帯のすぐ下にあって、札の上の段が帯にかくれていた。2026-12-30）
      if (low > high) down = Math.max(down, (this.labelTop - high) / (low - high));
    }
    return lift - Math.min(down, 1.4);
  }
  // 指している候補を、はっきり見せる（index = -1 で、もとにもどす）
  setGhostHover(index) { this.ghosts.forEach((g, i) => { g.sprite.material.opacity = i === index ? 1 : (g.tier === 1 ? 0.7 : 0.4); }); }

  pickSlot(clientX, clientY) { return this.pickSlotZone(clientX, clientY).slot; }

  // 画面の位置 → { slot: マスの番号（盤の外は -1）, zone: マスの中の位置 'L'（左）| 'C'（まん中）| 'R'（右）, dx: マスの中心から、横へのずれ（世界の単位）}
  //   zone: まん中の細い帯（幅 0.5）が C、左右が L・R。駒のあるマスで、L・R に駒を重ねると、マスが2つに分かれる（C は、置きかえ）。分割しているマスは、中心の左右で、前半・後半（C は、使わない）
  pickSlotZone(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.12);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return { slot: -1, zone: 'C', dx: 0 };
    let best = -1, bd = 1e9, bdx = 0;
    for (let i = 0; i < 8; i++) {
      const p = slotPosition(i);
      const d = Math.max(Math.abs(hit.x - p.x), Math.abs(hit.z - p.z));
      if (d < PITCH * 0.52 && d < bd) { best = i; bd = d; bdx = hit.x - p.x; }
    }
    const zone = Math.abs(bdx) <= ZONE_C ? 'C' : bdx < 0 ? 'L' : 'R';
    return { slot: best, zone, dx: bdx };
  }

  // スロットの、画面の上の位置（ラベルや案内を、DOM で重ねるとき用）
  slotToScreen(slot, y = 0.4, dz = 0, dx = 0) {                                        // dz: 駒の板の、手前（+）・奥（−）へのずれ / dx: 右（+）・左（−）へのずれ（どちらも盤の単位）
    const p = slotPosition(slot); p.y = y; p.z += dz; p.x += dx;
    p.project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + (p.x * 0.5 + 0.5) * rect.width, y: rect.top + (-p.y * 0.5 + 0.5) * rect.height };
  }

  // ---------------------------------------------------------------- 演出
  burstAtSlot(slot, color, count = 70, power = 1) {
    const p = slotPosition(slot); const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.pCursor = (this.pCursor + 1) % this.pN;
      const a = Math.random() * Math.PI * 2, up = 1.2 + Math.random() * 3.2 * power, sp = (0.4 + Math.random() * 2.4) * power;
      this.pPos[k * 3] = p.x + (Math.random() - 0.5) * 0.5; this.pPos[k * 3 + 1] = 0.5 + Math.random() * 0.4; this.pPos[k * 3 + 2] = p.z + (Math.random() - 0.5) * 0.5;
      this.pVel[k * 3] = Math.cos(a) * sp; this.pVel[k * 3 + 1] = up; this.pVel[k * 3 + 2] = Math.sin(a) * sp;
      const hot = Math.random() < 0.3;
      this.pCol[k * 3] = hot ? 0.87 : c.r; this.pCol[k * 3 + 1] = hot ? 0.82 : c.g; this.pCol[k * 3 + 2] = hot ? 0.71 : c.b;
      this.pSize[k] = 0.05 + Math.random() * 0.07;
      this.pMax[k] = this.pLife[k] = 0.8 + Math.random() * 0.9;
    }
    this.pGeo.getAttribute('aColor').needsUpdate = true; this.pGeo.getAttribute('aSize').needsUpdate = true;
  }

  // マスの形の枠が、少し広がって消える（駒を置いた・技が決まった）。grow: 広がる割合 / sec: 消えるまでの秒
  settle(slot, color, { grow = 0.3, opacity = 0.8, sec = 0.6 } = {}) {
    const p = slotPosition(slot);
    const m = new THREE.Mesh(ringGeometry(1.6, 1.6, 0.14, 0.05), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    m.position.set(p.x, 0.06, p.z);
    this.board.add(m);
    this.rings.push({ mesh: m, t: 0, size: grow, opacity, sec });
  }

  kickBloom(x = 1) { this.bloomKick = Math.max(this.bloomKick, x); }
  punchCamera(x = 1) { this.punch = Math.max(this.punch, x); }                   // 画面のゆれ（shake）は、やめた。ごく軽く、寄るだけ（2026-12-28）
  flashScreen(color, amount = 1) { const c = new THREE.Color(color); this.flash.set(c.r * amount, c.g * amount, c.b * amount); }

  // 駒が、鳴っているあいだ光る（再生位置が通る）
  glowPiece(slot, amount = 1, half = 0) { const p = half === 1 ? this.pieces2[slot] : this.pieces[slot]; if (p) p.glow = Math.max(p.glow, amount); }

  // ---------------------------------------------------------------- 毎フレーム
  render(dtReal) {
    this._watchFrames(dtReal);
    const dt = Math.min(0.05, dtReal) * this.timeScale;
    this.time += dt;
    const t = this.time;
    this.timeScale += (1 - this.timeScale) * Math.min(1, dtReal * 6);                     // スローから、もとの速さへ

    // 駒（落ちてくる・光る・ゆれる）
    for (let i = 0; i < 16; i++) {                                                          // 0〜7 = 前半（分けないマスの駒も）/ 8〜15 = 分割したマスの後半の駒
      const pc = i < 8 ? this.pieces[i] : this.pieces2[i - 8]; if (!pc) continue;
      const slotNo = i % 8;
      const g = pc.group, ud = g.userData;
      if (!pc.landed) {
        pc.t = Math.min(1, pc.t + dt / DROP_SEC);
        g.position.y = DROP_H * (1 - pc.t * pc.t);                                           // 手から離れて、盤の上で止まる。以前は、行き過ぎてから戻る動きで、置くたびに約0.1秒、板が盤の下に沈んで消えていた（2026-12-28）
        g.scale.set(lerp(0.9, 1, pc.t), lerp(1.08, 1, pc.t), lerp(0.9, 1, pc.t));
        if (pc.t >= 1) {
          pc.landed = true; g.position.y = 0; g.scale.setScalar(1);
          this.settle(slotNo, 0xf1ebdd, { grow: 0.07, opacity: 0.55, sec: 0.32 });                 // 置いた手ごたえ: マスのふちが、ひと息だけ明るく広がる（以前の、広がる大きな輪と光の粒は、置くたびに出て、うるさかった。2026-12-28）
        }
      }
      pc.glow = Math.max(0, pc.glow - dt * 2.2);
      const mat = ud.tile.material; mat.emissiveIntensity = pc.glow * 0.32 + (this.hover === slotNo ? 0.1 : 0);
      if (ud.figure) ud.figure.update(dt, t, pc.glow);                                   // 駒の上の人型: 姿勢の切りかえ・ゆれ・鳴っているあいだのはずみ
      else {
        ud.shape.material.emissiveIntensity = pc.glow * 0.4;
        ud.shape.position.y = ud.shapeBaseY + Math.sin(t * 1.6 + pc.seed) * 0.025 + pc.glow * 0.1;
        ud.shape.rotation.y += dt * (0.25 + pc.glow * 1.2) * ud.spin;
      }
      if (pc.landed) g.scale.setScalar(1 + pc.glow * 0.045);
    }
    if (this.preview) { this.preview.group.position.y = 0.5 + Math.sin(t * 3) * 0.06; this.preview.group.rotation.y = Math.sin(t) * 0.1; }

    // 再生位置
    this.beat = Math.max(0, this.beat - dtReal * 3.2);
    if (this.playStep >= 0) {
      this.playRing.material.opacity = 0.55 + this.beat * 0.4;
      this.playGlow.material.opacity = 0;
      const p = this.playTarget || slotPosition(this.playStep);
      this.playLight.position.set(p.x, 1.5, p.z + 0.4); this.playLight.intensity = 5 + this.beat * 9;
    }
    // ホバー・案内
    const hp = this.hoverRing.material;
    if (this.hover >= 0 && this.hoverRingOn !== false) { const p = slotPosition(this.hover); this.hoverRing.position.x = p.x; this.hoverRing.position.z = p.z; hp.opacity += (0.85 - hp.opacity) * Math.min(1, dtReal * 14); } else hp.opacity += (0 - hp.opacity) * Math.min(1, dtReal * 10);
    const gm = this.guideRing.material, ga = this.guideArrow.material;
    if (this.guide !== null) {
      const p = slotPosition(this.guide);
      this.guideRing.position.x = p.x; this.guideRing.position.z = p.z;
      const pulse = 0.55 + 0.45 * Math.sin(t * 5);
      gm.opacity = 0.35 + pulse * 0.55; ga.opacity = 0.4 + pulse * 0.5;
      this.guideRing.scale.setScalar(1 + pulse * 0.03);
      this.guideArrow.position.set(p.x, 1.15 + Math.sin(t * 5) * 0.18, p.z);
    } else { gm.opacity += (0 - gm.opacity) * Math.min(1, dtReal * 10); ga.opacity += (0 - ga.opacity) * Math.min(1, dtReal * 10); }
    // スロットの枠: 駒があるところは、少し明るく
    for (let i = 0; i < 8; i++) this.slotFrames[i].material.opacity = this.pieces[i] ? 0.18 : 0.5 + 0.1 * Math.sin(t * 1.4 + i);

    // 技の囲み
    let relayout = false;
    for (const [key, enc] of this.enclosures) {
      enc.age += dt;
      if (enc.dying) {
        enc.dying += dt;
        const k = Math.max(0, 1 - enc.dying / 0.3), a = k * enc.vis, line = Math.min(1, 0.72 + enc.glow * 0.4) * a;          // vis: 出ていない囲み（小さな技）は、消えるときにも出さない（2026-12-28。駒を外すと、かくれていた囲みと札が、一瞬だけ光っていた）
        enc.group.scale.setScalar(0.92 + 0.08 * k); enc.frames.forEach((f) => { f.material.opacity = line; });
        if (enc.ribbon) enc.ribbon.material.opacity = line;
        enc.label.material.opacity = a * (1 - enc.under);
        if (k <= 0) { this.board.remove(enc.group); this._disposeGroup(enc.group); this.enclosures.delete(key); }
        continue;
      }
      if (enc.minor) {                                                                    // 重ねて数えた技・ループのつなぎ目: 決まってすぐと、演奏がそこを通るあいだだけ、囲みと札を出す
        const show = enc.age < MINOR_SHOW || !!enc.hold;
        if (show !== enc.show) { enc.show = show; relayout = true; }
      }
      enc.vis += ((enc.show ? 1 : 0) - enc.vis) * Math.min(1, dtReal * 9);
      const born = Math.min(1, enc.age / 0.35) * enc.vis;
      const s = 0.92 + 0.08 * easeOutBack(Math.min(1, enc.age / 0.35));
      enc.group.scale.setScalar(s);
      enc.glow = Math.max(enc.hold ? 0.5 : 0, enc.glow - dt * 1.6);                      // hold: 演奏の位置が、この技を通っているあいだは、ずっと明るい
      enc.frames.forEach((f) => { f.material.opacity = Math.min(1, 0.72 + enc.glow * 0.4) * born; });          // ゆっくりの点滅は、やめた（技が増えると、画面全体がちらつく）
      if (enc.ribbon) { enc.ribbon.material.opacity = Math.min(1, 0.72 + enc.glow * 0.4) * born; enc.ribbon.visible = enc.vis > 0.02; }          // 線は、枠と、同じ濃さ
      enc.under += ((this._underMask(enc) ? 1 : 0) - enc.under) * Math.min(1, dtReal * 12);               // 技のスタンプ（画面の上の大きな札）と重なっているあいだは、下の札をかくす（スマホは、場所がせまい）
      enc.label.material.opacity = born * (1 - enc.under);
      if (enc.target) {
        const k = Math.min(1, dtReal * 9);
        enc.label.position.x += (enc.target.x - enc.label.position.x) * k;
        enc.label.position.y += (enc.target.y - enc.label.position.y) * k;
        enc.label.position.z += (enc.target.z - enc.label.position.z) * k;
      }
    }
    if (relayout) this._layoutLabels();
    let lift = this.guide !== null && this.ghostSlot === this.guide && this.ghostSlot < 4 ? 0.6 : 0;             // 案内の矢印と同じ場所なら、候補を上へ
    if (this.labelTop && this.ghosts.length && this.ghostSlot < 4) lift = this._fitGhostLift(lift);
    for (const g of this.ghosts) g.sprite.position.y = g.base.y + lift;

    // 漂う光の粒（やめたので、動かさない）
    if (this.moteMesh.visible) { const mp = this.motes.pos, sd = this.motes.seed;
      for (let i = 0; i < sd.length; i++) { mp[i * 3 + 1] += dt * (0.08 + 0.06 * Math.sin(sd[i] + t * 0.3)); mp[i * 3] += Math.sin(t * 0.2 + sd[i]) * dt * 0.12; if (mp[i * 3 + 1] > 7.5) mp[i * 3 + 1] = 0.3; }
      this.moteMesh.geometry.getAttribute('position').needsUpdate = true; }
    // パーティクル
    const pos = this.pPos, vel = this.pVel;
    const aL = this.pAlpha.array;
    for (let k = 0; k < this.pN; k++) {
      if (this.pLife[k] <= 0) { aL[k] = 0; continue; }
      this.pLife[k] -= dt;
      vel[k * 3 + 1] -= 5.5 * dt;
      pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
      if (pos[k * 3 + 1] < 0.04) { pos[k * 3 + 1] = 0.04; vel[k * 3 + 1] *= -0.3; vel[k * 3] *= 0.7; vel[k * 3 + 2] *= 0.7; }
      aL[k] = Math.max(0, this.pLife[k] / this.pMax[k]);
    }
    this.pGeo.getAttribute('position').needsUpdate = true; this.pAlpha.needsUpdate = true;
    // 広がる輪
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.t += dt / r.sec;
      const e = easeOutCubic(Math.min(1, r.t));
      r.mesh.scale.setScalar(1 + e * r.size); r.mesh.material.opacity = r.opacity * (1 - e);
      if (r.t >= 1) { this.board.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); this.rings.splice(i, 1); }
    }

    // ブルーム・カメラ・仕上げ
    this.bloomKick = Math.max(0, this.bloomKick - dtReal * 2.4); this.punch = Math.max(0, this.punch - dtReal * 3); this.shake = Math.max(0, this.shake - dtReal * 4.5);
    this.bloom.strength = 0.06 + this.bloomKick * 0.22 + this.beat * 0.02;
    this.camera.fov = this.baseFov - this.punch * 1.1;
    this.camera.updateProjectionMatrix();
    const sx = (Math.random() - 0.5) * this.shake * 0.08, sy = (Math.random() - 0.5) * this.shake * 0.08;
    this.shiftX += (this.shiftTarget - this.shiftX) * Math.min(1, dtReal * 3.2);
    this.camTarget.x = this.shiftX;
    this.camera.position.set(this.camTarget.x + this.parallax.x * 0.55 + sx, this.camTarget.y + this.camDist * 0.74 + this.parallax.y * 0.3 + sy, this.camTarget.z + this.camDist * 0.62);
    this.camera.lookAt(this.camTarget);
    this.flash.multiplyScalar(Math.max(0, 1 - dtReal * 5));
    const fu = this.finish.uniforms; fu.uTime.value = t; fu.uFlash.value.copy(this.flash);
    this.composer.render();
  }
}
