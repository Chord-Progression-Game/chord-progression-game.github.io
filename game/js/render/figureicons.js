// 人型の全姿勢を、小さな絵（透明な背景の PNG）にする。下の駒の列（トレイ）のカードなど、平らな画面の部品に使う。
//   ・別の小さな WebGL を、一度だけ作って描き、すぐに手放す（盤の WebGL とは、別）
//   ・正面から・倒さず・ゆらさず。姿勢ごとの大きさに合わせて、枠いっぱいに
import * as THREE from 'three';
import { Figure, POSE_NAMES } from './figure.js';

// 戻り値: { 姿勢の名前: 'data:image/png;base64,...' }。WebGL が使えないときは、空のまま（呼ぶ側は、気にしなくてよい）
//   out.meta（数えられない付属の値）: { 姿勢の名前: { cx, cy, half } } … 絵の中心（人型の足もとを原点とした、人型の座標）と、絵の半分の大きさ。
//   盤の「→」の駒に、前の人型の、うすい影を立たせるとき（render/scene.js）、絵の板を、人型と同じ大きさ・同じ場所に置くのに使う
export function renderPoseIcons({ size = 160 } = {}) {
  const out = {};
  const meta = {};
  Object.defineProperty(out, 'meta', { value: meta, enumerable: false });
  let renderer = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xfff1de, 0x7a7266, 1.25));
    const key = new THREE.DirectionalLight(0xfff3e2, 2.2); key.position.set(-3, 5, 6); scene.add(key);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
    const fig = new Figure({ detail: 'high' });
    fig.tilt.rotation.x = 0;
    scene.add(fig.group);
    const box = new THREE.Box3(), c = new THREE.Vector3(), sz = new THREE.Vector3();
    for (const name of POSE_NAMES) {
      fig.setPose(name, { snap: true });
      fig.group.updateMatrixWorld(true);
      box.setFromObject(fig.group); box.getCenter(c); box.getSize(sz);
      const half = Math.max(sz.x, sz.y) / 2 * 1.1;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half; cam.updateProjectionMatrix();
      cam.position.set(c.x, c.y, 6); cam.lookAt(c.x, c.y, 0);
      meta[name] = { cx: c.x, cy: c.y, half };
      renderer.render(scene, cam);
      out[name] = canvas.toDataURL('image/png');
    }
    fig.dispose();
  } catch (err) {
    if (typeof console !== 'undefined') console.warn('人型の小さな絵を作れませんでした:', err);
  } finally {
    if (renderer) { renderer.dispose(); const ext = renderer.getContext && renderer.getContext().getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
  }
  return out;
}

// 小さな絵を、CSS の変数 --fig として、姿勢ごとの駒のカードに渡す（.pc[data-pose="…"] .ic）
export function injectPoseIconCss(icons) {
  let st = document.getElementById('pose-icons');
  if (!st) { st = document.createElement('style'); st.id = 'pose-icons'; document.head.appendChild(st); }
  st.textContent = Object.entries(icons).map(([k, u]) => `.pc[data-pose="${k}"] .ic{--fig:url(${u})}`).join('\n');
}
