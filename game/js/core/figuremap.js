// コードの駒 → 3D の人型の姿勢（駒の上に立つ、白いピクトグラム）。
//   ・姿勢の割り当ては、ユーザーの指定（2026-12-01。10枚の絵と、コードの性格の対応）+ 足りないコードの、私の案
//   ・ブラウザの外（テスト）でも動くように、DOM・three.js には触れない。姿勢そのものの形は render/figure.js
//   ・自作コードも、種類（type）・ルート・働き（fn）で、自動で決まる（働きにまかせる）

// 姿勢の名前 → 呼び名・どんなコードか・出どころ
// feel: 初めての人向けの、聴いたときの感じ（ひとこと）/ ex: その姿勢になる、基本の駒の例（使い方の「駒の人型」のページ。2026-12-03。被験者の指摘「ポーズが何を表すか、いつでも見たい」）。
//   feel の言葉は、私の案（ポーズと和音の対応は、ご指定 / 私の案 = from）。ex は、poseForChord と一致することをテストで確かめる
export const FIGURE_INFO = {
  hips: { name: '腰に手を当てて立つ', role: 'トニック（安定・解決）', from: 'ご指定（3枚目）', feel: 'どっしり、安定', ex: ['Ⅰ', 'ⅠM7'] },
  arabesque: { name: '片足で立つ', role: 'サブドミナント（不安定とも安定とも取れる）', from: 'ご指定（1枚目）', feel: '少し浮いて、つぎへ向かう', ex: ['Ⅳ', 'Ⅱm7'] },
  surprise: { name: '手を上げて、片ひざを上げる', role: 'ドミナント7th（緊張・驚き）', from: 'ご指定（2枚目）', feel: '緊張！ 早く解決したい', ex: ['Ⅴ7', 'Ⅲ7'] },
  cartwheel: { name: '側転', role: 'aug 系（aug・mM7・♭13 テンション）', from: 'ご指定（4枚目）', feel: 'ぐるっと揺れる、ふしぎな響き', ex: [] },
  leap: { name: '大きく開いて跳ぶ', role: 'Ⅵ♭M7・♭Ⅵ の長系（マリオ進行・三段ジャンプの2回目）', from: 'ご指定（5枚目）', feel: 'ぱっと大きく広がる', ex: ['Ⅵ♭M7'] },
  dive: { name: '前へ飛び込む', role: 'Ⅶ♭7・♭Ⅶ の長系（マリオ進行・三段ジャンプの3回目）', from: 'ご指定（6枚目）', feel: '勢いよく、前へ', ex: ['Ⅶ♭7'] },
  cool: { name: 'カッコつける', role: '♭Ⅲ 系・♭Ⅱ 系・サブドミナントマイナー（浮遊感のあるおしゃれなコード）', from: 'ご指定（7枚目）', feel: '浮遊感のある、おしゃれな色', ex: ['Ⅳm7', 'Ⅲ♭M7'] },
  think: { name: '考える人', role: 'Ⅵm 系（Ⅵm・Ⅵm7 など。トニックの代理で、ここで終えると偽終止）', from: 'ご指定（8枚目。2026-12-01: Ⅵm 系は、一律で）', feel: 'しんみり、考えこむ', ex: ['Ⅵm', 'Ⅵm7'] },
  armsup: { name: '両手を上げて待つ', role: 'sus4（sus2 も）', from: 'ご指定（9枚目）', feel: '宙ぶらりんで、待つ', ex: ['Ⅴsus47', 'Ⅵsus4'] },
  pray: { name: '手を合わせる', role: 'ピカルディ終止（Ⅵ の長三和音）', from: 'ご指定（10枚目）', feel: '最後に、ぱっと明るく', ex: ['Ⅵ'] },
  tiptoe: { name: 'つま先立ちで前のめり', role: 'ハーフディミニッシュ（Ⅶm7♭5・Ⅳ♯m7♭5）', from: '私の案', feel: '前のめりで、不安定', ex: ['Ⅶm7-5'] },
  sneak: { name: '忍び足', role: 'ディミニッシュ（経過）', from: '私の案', feel: 'そっと、通りぬける', ex: ['Ⅴ#dim7'] },
  handstand: { name: '逆立ち', role: '裏コード（Ⅱ♭7）', from: '私の案', feel: 'ひっくり返った、代わりの緊張', ex: ['Ⅱ♭7'] },
};
export const FIGURE_POSES = Object.keys(FIGURE_INFO);

// 技（トリック）が決まったとき、その最後の駒の人型が、とる姿勢（駒そのものの姿勢より優先）。
//   2026-12-01: Ⅵm 系は、いつも「考える人」になったので、偽終止の最後の駒がⅥm 系なら、変わらない（Ⅴ → Ⅵ♭M7 の偽終止のときだけ、「跳ぶ」から「考える人」に変わる）
export const TRICK_POSES = { deceptive_cadence: 'think', picardy: 'pray' };

const has = (c, semi) => (c.semitones || []).some((x) => ((x % 12) + 12) % 12 === semi);

// 駒（Chord）→ 姿勢の名前。「→」（くり返し）は、人型なし（null）
export function poseForChord(c) {
  if (!c || c.isRepeat) return null;
  const t = c.type, r = c.rootPc;
  if (t === 'sus4' || t === 'sus47' || t === 'sus2') return 'armsup';
  if (t === 'aug' || t === 'mM7' || (has(c, 8) && has(c, 7))) return 'cartwheel';                    // aug 系・♭13 テンション
  if (t === 'dim7' || t === 'dim') return 'sneak';
  if (t === 'min7b5') return 'tiptoe';
  if (r === 8 && (t === 'maj' || t === 'maj7')) return 'leap';                                   // ♭Ⅵ の長系
  if (r === 10 && (t === 'maj' || t === 'maj7' || t === 'dom7')) return 'dive';                  // ♭Ⅶ の7th・長系
  if (r === 1 && t === 'dom7') return 'handstand';                                               // Ⅱ♭7（裏コード）
  if (r === 3 || r === 1) return 'cool';                                                         // ♭Ⅲ 系・♭Ⅱ 系
  if (r === 5 && (t === 'min' || t === 'min7' || t === 'min6')) return 'cool';                   // サブドミナントマイナー
  if (r === 7 && t === 'min7') return 'cool';                                                    // Ⅴm7
  if (r === 9 && (t === 'min' || t === 'min7' || t === 'min6')) return 'think';                  // Ⅵm 系は一律で「考える人」（2026-12-01 のご指定。偽終止の最後の駒も、Ⅵm 系）
  if (r === 9 && t === 'maj') return 'pray';                                                     // Ⅵ（長三和音）= ピカルディ終止の、最後の駒
  if (t === 'dom7') return 'surprise';
  switch (c.fn) {
    case 'T': return 'hips';
    case 'SD': return 'arabesque';
    case 'D': return 'surprise';
    default: return 'cool';
  }
}
