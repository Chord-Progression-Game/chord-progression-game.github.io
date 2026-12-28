// 平らな画面に出す「駒」（3D の駒の絵 + 板の上の文字）。音楽理論の基礎・チュートリアルのスライド・使い方・ガイドで使う（2026-12-04 のご指定:
// コードを、色の四角ではなく、盤の駒と同じ見た目で）。絵は render/pieceicons.js（WebGL が使えないときは、働きの色の四角にもどる）
import { h } from './dom.js';
import { pieceIcons } from '../render/pieceicons.js';
import { poseForChord } from '../core/figuremap.js';
import { inkOn } from '../render/textures.js';

// chord: 駒の表のコード（name・symbol・fn・type・rootPc など）。table に無いコードは、近い駒を写して名前だけ変えたもの（courseChord など）
// name・symbol: 板の上の文字（省くと、chord のもの。symbol に '' で、名前だけ）/ pose: 人型の姿勢を決めて描く / cls: 足すクラス / dim: うすく
export function pieceEl(chord, { name = null, symbol = null, pose = null, cls = '', dim = false } = {}) {
  const nm = name !== null ? name : (chord ? chord.name : '');
  const sy = symbol !== null ? symbol : (chord && !chord.isRepeat ? chord.symbol || '' : '');
  const fn = chord ? (chord.isRepeat ? 'R' : chord.fn || 'T') : 'T';
  const ic = chord ? pieceIcons.get(chord, { pose }) : null;
  const len = [...nm].length;
  const el = h('span', {
    class: `pz ${fn}${ic ? '' : ' flat'}${len >= 5 ? ' long' : len >= 4 ? ' mid' : ''}${dim ? ' dim' : ''}${cls ? ` ${cls}` : ''}`,
    dataset: { chord: nm }, style: ic ? { '--lx': ic.lx.toFixed(3), '--ly': ic.ly.toFixed(3), '--ar': (ic.w / ic.h).toFixed(3) } : null,
  },
  ic ? h('img', { src: ic.url, alt: '', draggable: 'false' }) : null,
  h('span', { class: 'pz-lb' }, h('b', {}, nm), sy ? h('small', {}, sy) : null));
  if (chord && chord.color) { el.style.setProperty('--pz-c', chord.color); el.style.setProperty('--pz-ink', inkOn(chord.color)); }          // 自作コードの色: 明るい色の上の文字は、濃い色で
  const p = chord && !chord.isRepeat && !chord.shape ? (pose || poseForChord(chord)) : null;
  if (p) el.dataset.pose = p;                                  // 人型の姿勢（テスト・スタイル用）
  return el;
}
