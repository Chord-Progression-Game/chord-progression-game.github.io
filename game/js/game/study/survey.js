// 調査モードの質問（背景・自己評価・事後アンケート）と、点の出しかた。画面（DOM）には触れない。
//   ・音楽経験の 7項目（M1〜M7）は、Gold-MSI（Goldsmiths Musical Sophistication Index）日本語版の「音楽的訓練」の 7項目（14・27・32・33・35・36・37番）。文と選択肢は原本のまま（M1・M2 だけ、肯定の文に言いかえた。下の 2026-12-23 の注）。
//       引用: Müllensiefen, Gingras, Musil & Stewart (2014), PLoS ONE 9(2), e89642 / Sadakata, Yamaguchi, Ohsawa, Matsubara, Terasawa, von Schnehen, Müllensiefen & Sekiyama (2022), Musicae Scientiae
//       配布元（https://shiny.gold-msi.org/gmsi_toplevel/）に、「All materials can be used free of charge」とある。報告に使うときは、原論文と日本語版の論文を引用する
//       項目の対応・逆転項目は、配布元の採点表（gms_full_scoring_template_de.xlsx。1〜39番の並びは、日本語版と同じ）で確認した（2026-12-19）: 音楽的訓練 = 14（逆）・27（逆）・32・33・35・36・37。点は 7〜49
//       使わないもの: ID（名字と誕生日）・住所・職業・学歴・国・E メール・名前（参加者番号があるので、聞かない）
//   ・K2・K3・K5 は、コードについての自作の質問（Gold-MSI にはない）。K2・K3 は区分の軸2に使う
//   ・2026-12-22: 質問を、36 → 20 に減らした（ご指摘「削れるところは削って、情報量とめんどくささを減らしたい」）。
//       消したもの: 使いやすさ（SUS）10問・「頭の使い方」・コードの質問 K1・K4・楽器の種類 C1・1週間の時間 C3・自己評価の別ページ（背景の 2ページ目に統合）・自由記述 3つ → 2つ
//       背景は 2ページ（音楽の経験 7問 / コードについて 3問 + いまの自信 2問）・事後は 1ページ（感想 4問 + 自由記述 2つ）・「学んだあとの自信」は、事後の実技の前に 1ページ
//   質問の形: { id, type: 'likert' | 'choice' | 'multi' | 'text', text, ... }
//     likert = 数字（1〜n）/ choice = 選択肢の番号（0 から）/ multi = 選択肢の番号の配列 / text = 文字
//   ・2026-12-23: M1・M2 の文を、肯定の形に言いかえた（ご指摘「否定の文が、ほかの質問とちがうので、分かりづらくて間違えやすい」）。
//       原本（逆の言い方の項目）: 「…褒められたことがない」「私は音楽家ではない」→ 「…褒められたことがある」「私は音楽家だと思う」。点は、反転せず、そのまま数える（よくあてはまる = 高い）。
//       原本の 2項目と、文が変わっている。Gold-MSI の公式の得点（7〜49）とは、厳密には比べられない（点の向きは、そろえてある）。報告に書く。先生に確認する
//   ・S1 の文: 「コード進行を自分で考えて、並べられる自信は？」（読点を減らした）。自由につくる時間（学習の3つめ）のあとの、学んだあとの自信にも使う
//   ・2026-12-28: S1・K3 の読点を 1つずつ外した（意味・点の出しかたは、同じ）
export const SURVEY_VERSION = 's4-2026-12-28';

export const LIKERT_JP = ['全くあてはまらない', 'ほとんどあてはまらない', 'あまりあてはまらない', 'どちらでもない', 'わりとあてはまる', 'よくあてはまる', '実によくあてはまる'];
export const GMSI_CREDIT = 'この質問は、Gold-MSI（Goldsmiths Musical Sophistication Index）日本語版の「音楽的訓練」の 7項目です（Müllensiefen ほか 2014 ／ Sadakata ほか 2022）。最初の2問は、答えやすいように、否定の文を肯定の文に直しています。';

const lik7 = (id, text) => ({ id, type: 'likert', n: 7, text, labels: LIKERT_JP });
const pick = (id, text, options, extra = {}) => ({ id, type: 'choice', text, options, ...extra });

// ---------------------------------------------------------------- 背景（調査のはじめ）
// 音楽経験（Gold-MSI-J 音楽的訓練）。M1・M2 は、原本が否定の文（逆の言い方の項目）。2026-12-23 から肯定の文に言いかえた（flipped）ので、点は反転しない
export const MT_ITEMS = [
  { ...lik7('M1', '自分の音楽的才能や音楽演奏を褒められたことがある'), gmsi: 14, flipped: true },
  { ...lik7('M2', '私は音楽家だと思う'), gmsi: 27, flipped: true },
  { ...pick('M3', '私はここ＿＿年間、日常的・定期的に楽器（歌を含む）の練習をしている', ['0', '1', '2', '3', '4-5', '6-9', '10 かそれ以上']), gmsi: 32 },
  { ...pick('M4', '興味が最も高かった時期には、メインの楽器（歌を含む）を一日に＿＿時間練習した', ['0', '0.5', '1', '1.5', '2', '3-4', '5 かそれ以上']), gmsi: 33 },
  { ...pick('M5', '音楽理論の訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3', '4-6', '7 かそれ以上']), gmsi: 35 },
  { ...pick('M6', 'これまでに楽器（歌も含む）の正式な訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3-5', '6-9', '10 かそれ以上']), gmsi: 36 },
  { ...pick('M7', '私は＿＿種類の楽器を演奏できる', ['0', '1', '2', '3', '4', '5', '6 かそれ以上']), gmsi: 37 },
];

// コードについて（自作）。K2・K3 は、区分の軸2に使う。K5 は、「学びたい気持ち」（どんな人に合うかを見る）
export const CHORD_ITEMS = [
  pick('K2', 'コードネーム（C・Am7 など）を見て、構成音が分かりますか？', ['全く分からない', '少し', 'ゆっくりなら', '分かる', 'すぐ分かる']),
  pick('K3', '「ダイアトニックコード」を説明できますか？', ['聞いたことがない', '聞いたことはある', 'なんとなく', '説明できる']),
  pick('K5', '音楽理論を学びたい気持ちは？', ['ない', 'あまり', '普通', 'ある', 'とてもある']),
];

// ---------------------------------------------------------------- 自己評価（学ぶ前 = 背景の 2ページ目・学んだあと = 事後の実技の前。同じ質問）
export const SELF_ITEMS = [
  { id: 'S1', type: 'likert', n: 7, text: 'コード進行を自分で考えて並べられる自信は？', lo: '全くない', hi: 'とてもある' },
  { id: 'S2', type: 'likert', n: 7, text: '音程・スケール・コードの名前や仕組みを人に説明できる自信は？', lo: '全くない', hi: 'とてもある' },
];

export const BG_PAGES = [
  { id: 'bg1', title: '音楽の経験について', tag: 'アンケート 1/2', intro: '今の自分に一番近いものを選んでください。文の中の＿＿に入るものを選ぶ質問もあります。', credit: true, questions: MT_ITEMS },
  { id: 'bg2', title: 'コードの知識と自信', tag: 'アンケート 2/2', intro: '分かる範囲で大丈夫です。', questions: [...CHORD_ITEMS, ...SELF_ITEMS] },
];

// ---------------------------------------------------------------- 事後アンケート（1ページ）
export const POST_ITEMS = [
  { id: 'P1', type: 'likert', n: 7, text: '楽しかったですか？', lo: '全く', hi: 'とても' },
  { id: 'P3', type: 'likert', n: 5, text: '説明の文字の量はどうでしたか？', lo: '多すぎる', hi: '少なすぎる', mid: 'ちょうどよい' },
  { id: 'P4', type: 'likert', n: 5, text: '点（得点）が動いた理由は分かりましたか？', lo: '全く', hi: 'とてもよく' },
  { id: 'P5', type: 'likert', n: 5, text: 'また遊びたいですか？', lo: '全く', hi: 'とても' },
];

export const FREE_ITEMS = [
  { id: 'F1', type: 'text', text: '分かりにくかったところ・迷ったところ', optional: true },
  { id: 'F2', type: 'text', text: '楽しかったところ・「こうしてほしい」ということ', optional: true },
];
export const OBSERVER_ITEM = { id: 'O1', type: 'text', text: '観察メモ（観察する人が書く）', optional: true, observer: true };

export const POST_PAGES = [
  { id: 'post1', title: '感想', intro: '最後の質問です。自由に書く欄は、答えたいところだけで構いません。名前など個人が分かることは書かないでください。', questions: [...POST_ITEMS, ...FREE_ITEMS] },
];

// ---------------------------------------------------------------- 点の出しかた
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// 音楽的訓練の点（Gold-MSI-J の形。7〜49）。M1・M2 = 答えの数字そのまま（肯定の文に直したので、反転しない。前の版 s2 の記録は、8 − 答え）/ M3〜M7 = 選んだ範囲の並び順（いちばん左 = 1 点 … 「かそれ以上」 = 7 点）。全部に答えたときだけ、合計を出す
export function musicalTraining(ans) {
  const parts = MT_ITEMS.map((q) => {
    const v = num(ans && ans[q.id]);
    if (v === null) return null;
    return q.type === 'likert' ? (q.reverse ? 8 - v : v) : v + 1;           // reverse は、前の版（s2）の項目だけ。いまは、どの項目にも、付いていない
  });
  const complete = parts.every((p) => p !== null);
  return { parts, total: complete ? parts.reduce((s, p) => s + p, 0) : null, complete };
}

// 区分の軸1「音楽経験」: M3（日常的な練習の年数）が 2年以上、または M6（正式な訓練の年数）が 2年以上。それ以外は「なし〜少し」。答えがそろわなければ null
export function experienceAxis(ans) {
  const m3 = num(ans && ans.M3), m6 = num(ans && ans.M6);
  if (m3 === null || m6 === null) return null;
  return m3 >= 2 || m6 >= 3;                          // M3 の選択肢 ['0','1','2',…]: 番号 2 = 2年 / M6 の選択肢 ['0','0.5','1','2',…]: 番号 3 = 2年
}

// 区分の軸2「コード理論」: K3 が「説明できる」で、K2 が「分かる」以上で、事前テストが しきい値 以上。しきい値は、パイロットのあとに決めて固定する（それまでの仮の値 = 7）
export const PRE_THRESHOLD = 7;
export function theoryAxis(ans, preCorrect, threshold = PRE_THRESHOLD) {
  const k3 = num(ans && ans.K3), k2 = num(ans && ans.K2);
  if (k3 === null || k2 === null || preCorrect === null || preCorrect === undefined) return null;
  return k3 >= 3 && k2 >= 3 && preCorrect >= threshold;
}

// ① 未経験・理論なし（軸1 なし・軸2 なし）/ ② 経験あり・理論なし / ③ 理論あり（軸1 あり・軸2 あり）。
//   質問と事前テストが食いちがう人（軸1 なし・軸2 あり）は、外さずに、4（別に報告）。決まらなければ null
export function groupOf(ans, preCorrect, threshold = PRE_THRESHOLD) {
  const e = experienceAxis(ans), t = theoryAxis(ans, preCorrect, threshold);
  if (e === null || t === null) return null;
  if (t) return e ? 3 : 4;
  return e ? 2 : 1;
}
export const GROUP_NAMES = { 1: '① 未経験・理論なし', 2: '② 経験あり・理論なし', 3: '③ 理論あり', 4: '別に報告（経験なし・理論あり）' };

// 質問の一覧から、答えがそろっているか（必須の質問のうち、答えのないものの id）
export function missingAnswers(questions, ans) {
  const out = [];
  for (const q of questions) {
    if (q.optional) continue;
    const v = ans ? ans[q.id] : undefined;
    if (q.type === 'multi') { if (!Array.isArray(v) || v.length === 0) out.push(q.id); }
    else if (q.type === 'text') { if (typeof v !== 'string' || !v.trim()) out.push(q.id); }
    else if (num(v) === null) out.push(q.id);
  }
  return out;
}
