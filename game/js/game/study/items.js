// 調査モードの知識テスト: 問題の取り出し・人ごとの選択肢の入れかえ。画面（DOM）には触れない。
//   問題のデータは itembank.js（tools/game_lab/gen_study_items.py が作る）。
//   事前と事後は、同じ単元・同じレベルで、別の問題（A 形・B 形）。どちらを先にするかは、参加者番号で決める（flow.js の assign）。
import { ITEM_BANK } from './itembank.js';

export const RANGE = 'range1';                                  // 今回の範囲（理論の基礎 第1〜4章 + チュートリアルのはじめの4ステージ）。12問
export const DONT_KNOW = ITEM_BANK.dontKnow;                    // 「わからない」は、答えとして数える（0点）。あてずっぽうを減らす
export const BANK_VERSION = ITEM_BANK.version;

const byId = new Map(ITEM_BANK.items.map((i) => [i.id, i]));

export const itemById = (id) => byId.get(id) || null;

// 事前・事後の問題（form = 'A' | 'B'）。範囲の中のテーマの順
export function setItems(form, range = RANGE) {
  const tpls = ITEM_BANK.sets[range] || [];
  return tpls.map((t) => byId.get(`${t}-${form}`)).filter(Boolean);
}

// 学習の途中の、短いテスト（C 形・4問）
export function midItems() {
  return (ITEM_BANK.sets.mid || []).map((t) => byId.get(`${t}-C`)).filter(Boolean);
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
