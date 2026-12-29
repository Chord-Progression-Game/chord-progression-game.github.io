// 調査の「いま何の時間か」の札（事後テスト 1/3・学習 3/3・質問 …）。地と文字の色を入れかえた、ベタ塗りの札（css/study.css の .st-kind）。
//   調査のページ（studyscreens.js）・ゲームの画面の左上（app.js の caption）・理論の基礎の画面（theorycourse.js）で、同じものを使う（2026-12-29）
import { h } from './dom.js';

export function kindLabel(text) {
  const m = /^(.*?)(?: (\d+\/\d+))?$/.exec(String(text || ''));
  return h('span', { class: 'st-kind' }, h('b', {}, m[1]), m[2] ? h('i', {}, ` ${m[2]}`) : null);
}
