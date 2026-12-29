// 調査モードの知識テスト: 問題の取り出し・人ごとの選択肢の入れかえ・出題の順番と、おわりの決めかた。画面（DOM）には触れない。
//   問題のデータは itembank.js（tools/game_lab/gen_study_items.py が作る）。
//   ・事前と事後は、同じ単元・同じレベルで、別の問題（A 形・B 形）。どちらを先にするかは、参加者番号で決める（flow.js の assign）。
//   ・出題は、やさしい → むずかしいの 6レベル（各 2問・12問）。つづけて 4問、正解できなかったら、そこで終わり（打ち切り規則）。
//     ねらい（2026-12-22 のご指摘「できない人は、分からないことだらけでストレス・できる人は、ほとんど全部解ける = 実力を測って区別できない」）:
//       ①やさしい問題から始めて、できない人が、むずかしい問題を、ずっと見せられないように ②最後に、習ったことを組み合わせる問題（レベル 6 = ほかのキーで使う）を置いて、よくできる人どうしも見分けられるように
//       ③レベルごとに、ちがう内容を問う（同じ計算の問題を、並べない）
//     学習で習わない内容は、出さない（2026-12-29 のご指摘。以前のレベル 6 は、わざと範囲の外〔セカンダリードミナント・裏コード〕だった）。どこで習うかは itembank.js の learned
import { ITEM_BANK } from './itembank.js';

export const RANGE = 'ladder12';                                // 今回の出題（12問の階段）
export const DONT_KNOW = ITEM_BANK.dontKnow;                    // 「わからない」は、答えとして数える（0点）。あてずっぽうを減らす
export const BANK_VERSION = ITEM_BANK.version;
export const LEVELS = ITEM_BANK.levels;                         // 難しさの階段 { no, name, short, taught }
export const STOP_MISSES = 4;                                   // つづけて 4問、正解できなかったら、そこで終わり

const byId = new Map(ITEM_BANK.items.map((i) => [i.id, i]));

export const itemById = (id) => byId.get(id) || null;

// 事前・事後の問題（form = 'A' | 'B'）。やさしい → むずかしいの順
export function setItems(form) {
  return ITEM_BANK.ladder.map((t) => byId.get(`${t}-${form}`)).filter(Boolean);
}

// 学習の途中の、確認クイズ（C 形・4問）
export function midItems() {
  return ITEM_BANK.mid.map((t) => byId.get(`${t}-C`)).filter(Boolean);
}

// テストの進み具合。items: 出題の順 / answers: { 問題の id: { correct, … } } / userStopped: 「ここで終わる」を押したか / limit: つづけて何問、正解できなかったら終わりか（0 = 終わりにしない）
//   戻り値 { index: 次に出す問題の番号（なければ -1）, stopped: null | 'rule' | 'user' | 'done', reached: ここまでに出した問題の数 }
export function testProgress(items, answers, userStopped = false, limit = STOP_MISSES) {
  let run = 0;
  for (let i = 0; i < items.length; i++) {
    const a = answers ? answers[items[i].id] : null;
    if (!a) return userStopped ? { index: -1, stopped: 'user', reached: i } : { index: i, stopped: null, reached: i };
    run = a.correct ? 0 : run + 1;
    if (limit && run >= limit && i + 1 < items.length) return { index: -1, stopped: 'rule', reached: i + 1 };
  }
  return { index: -1, stopped: 'done', reached: items.length };
}

// ---- 人ごとの選択肢の入れかえ（同じ人には、いつも同じ並び。ページを読み込み直しても、変わらない）----
export function hash32(str) {
  let h = 2166136261 >>> 0;                                     // FNV-1a
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededShuffle(list, seed) {
  const a = list.slice(), rnd = mulberry32(hash32(String(seed)));
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// 画面に出す形。options[k].idx = もとの選択肢の番号（0 = 正解）。画面の並びは、人ごとに入れかえてある
export function presentItem(item, pid) {
  const order = seededShuffle(item.options.map((_, i) => i), `${pid}:${item.id}`);
  return { id: item.id, stem: item.stem, options: order.map((idx) => ({ idx, text: item.options[idx] })), dontKnow: DONT_KNOW };
}

// 1問の答え。choice = もとの選択肢の番号 / null（わからない）。correct は、番号が正解かで決める
export function judgeAnswer(item, choice) {
  return { choice: choice === undefined ? null : choice, text: choice === null || choice === undefined ? DONT_KNOW : item.options[choice], correct: choice === item.answer };
}
