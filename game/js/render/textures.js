// 文字やぼかしの絵を、canvas で作って、3D の中の板（テクスチャ）にする部品。
import * as THREE from 'three';

export const FONT_STACK = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", "Helvetica Neue", Arial, sans-serif';

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTexture(canvas, maxAniso = 8) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// 板の色の上で読みやすい文字の色（2026-12-28）: 明るい板（トニックの黄色など）には濃い茶色・ほかは白。
//   以前は、どの板も白い文字で、黄色い板の「Ⅰ」「Am」が、ほとんど読めなかった
export const TILE_INK = '#2a2010';
export function inkOn(color) {
  const c = new THREE.Color(color).convertLinearToSRGB();
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.62 ? TILE_INK : '#ffffff';
}

// 駒の天面の、文字（度数の名前を大きく、コード名を小さく）
export function pieceLabelTexture(name, symbol, tint = '#ffffff') {
  const c = makeCanvas(512, 256);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  g.fillStyle = tint;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  // 度数の名前は、長さに合わせて、文字の大きさを変える
  const len = [...name].length;
  const size = len <= 2 ? 150 : len <= 4 ? 116 : len <= 6 ? 88 : 72;
  g.font = `700 ${size}px ${FONT_STACK}`;
  g.fillText(name, 256, 146);
  g.font = `600 64px ${FONT_STACK}`;
  g.fillText(symbol, 256, 226);
  return toTexture(c);
}

// 小さな番号（1〜8）
export function numberTexture(text, color = '#948d7d') {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = color;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `700 78px ${FONT_STACK}`;
  g.fillText(text, 64, 70);
  return toTexture(c);
}

// 3D の空間に浮かぶラベル（技の名前など）。lines: [{ text, size, color, weight, tail }]。戻り値は、{ texture, aspect }
//   tail: 同じ行の右に続ける、もう1つの文字 { text, size, color, weight }（技の名前のあとの、点数）
//   icon: 左に置く、小さな絵（読み込みずみの Image。ヒントの札に、候補の和音の人型を添える）
export function labelTexture(lines, { pad = 36, bg = 'rgba(8,10,16,0.78)', border = null, radius = 28, width = 1024, minWidth = 260, corner = null, icon = null } = {}) {
  const measure = makeCanvas(8, 8).getContext('2d');
  let h = pad * 2;
  const metrics = lines.map((ln) => {
    measure.font = `${ln.weight || 700} ${ln.size}px ${FONT_STACK}`;
    const lh = Math.round(ln.size * 1.22);
    h += lh;
    const w0 = measure.measureText(ln.text).width;
    if (!ln.tail) return { lh, w: w0, w0 };
    measure.font = `${ln.tail.weight || 700} ${ln.tail.size}px ${FONT_STACK}`;
    const gap = Math.round(ln.size * 0.42);
    return { lh, w0, gap, w: w0 + gap + measure.measureText(ln.tail.text).width };
  });
  const iconS = icon ? Math.round(h * 0.86) : 0;                                        // 左の絵（正方形）の1辺
  const iconArea = icon ? iconS + Math.round(pad * 0.5) : 0;
  const maxW = Math.max(...metrics.map((m) => m.w)) + pad * 2.4 + iconArea;
  const w = Math.min(width, Math.max(minWidth, Math.ceil(maxW)));
  const c = makeCanvas(w, Math.ceil(h));
  const g = c.getContext('2d');
  g.beginPath();
  g.roundRect(2, 2, w - 4, c.height - 4, radius);
  g.fillStyle = bg; g.fill();
  if (border) { g.lineWidth = 5; g.strokeStyle = border; g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (icon) { g.globalAlpha = 0.92; g.drawImage(icon, Math.round(pad * 0.55), Math.round((c.height - iconS) / 2), iconS, iconS); g.globalAlpha = 1; }
  const textX = iconArea ? iconArea + (w - iconArea) / 2 : w / 2;
  let y = pad;
  lines.forEach((ln, i) => {
    g.font = `${ln.weight || 700} ${ln.size}px ${FONT_STACK}`;
    g.fillStyle = ln.color || '#fff';
    const m = metrics[i], cy = y + m.lh / 2 + 2;
    if (ln.tail) {
      const x0 = textX - m.w / 2;
      g.textAlign = 'left'; g.fillText(ln.text, x0, cy);
      g.font = `${ln.tail.weight || 700} ${ln.tail.size}px ${FONT_STACK}`; g.fillStyle = ln.tail.color || ln.color || '#fff';
      g.fillText(ln.tail.text, x0 + m.w0 + m.gap, cy);
      g.textAlign = 'center';
    } else g.fillText(ln.text, textX, cy);
    y += m.lh;
  });
  if (corner) {                                                  // 右上の小さな印（「ⓘ」: 押すと詳しく読める）
    g.font = `700 34px ${FONT_STACK}`;
    g.textAlign = 'right'; g.textBaseline = 'top';
    g.fillStyle = border || '#aaa393';
    g.fillText(corner, w - 16, 12);
  }
  return { texture: toTexture(c), aspect: c.width / c.height, width: c.width, height: c.height };
}

// やわらかい光の玉（パーティクル・光のたまり用）
export function glowTexture() {
  const c = makeCanvas(128, 128);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 床: 中心が少し明るい、暗い無地。以前は、方眼の点を打っていたが、斜めから見ると、ぼやけた点が並んで、画面の汚れのように見えたので、やめた（2026-12-28）
export function floorTexture(size = 1024) {
  const c = makeCanvas(size, size);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#221f1a'); grad.addColorStop(0.6, '#171510'); grad.addColorStop(1, '#131210');
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
