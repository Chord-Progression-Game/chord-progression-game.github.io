// 調査モードの質問（背景・自己評価・事後アンケート）と、点の出しかた。画面（DOM）には触れない。
//   ・音楽経験の 7項目（M1〜M7）は、Gold-MSI（Goldsmiths Musical Sophistication Index）日本語版の「音楽的訓練」の 7項目（14・27・32・33・35・36・37番）。文と選択肢は、原本のまま。
//       引用: Müllensiefen, Gingras, Musil & Stewart (2014), PLoS ONE 9(2), e89642 / Sadakata, Yamaguchi, Ohsawa, Matsubara, Terasawa, von Schnehen, Müllensiefen & Sekiyama (2022), Musicae Scientiae
//       配布元（https://shiny.gold-msi.org/gmsi_toplevel/）に、「All materials can be used free of charge」とある。報告に使うときは、原論文と日本語版の論文を引用する
//       項目の対応・逆転項目は、配布元の採点表（gms_full_scoring_template_de.xlsx。1〜39番の並びは、日本語版と同じ）で確認した（2026-12-19）: 音楽的訓練 = 14（逆）・27（逆）・32・33・35・36・37。点は 7〜49
//       使わないもの: ID（名字と誕生日）・住所・職業・学歴・国・E メール・名前（参加者番号があるので、聞かない）
//   ・K1〜K5 は、コードについての自作の質問（Gold-MSI にはない）。区分の軸2に使う
//   ・SUS（使いやすさ）の日本語は、作者の仮訳（公式の日本語版があれば、差しかえる）
//   質問の形: { id, type: 'likert' | 'choice' | 'multi' | 'text', text, ... }
//     likert = 数字（1〜n）/ choice = 選択肢の番号（0 から）/ multi = 選択肢の番号の配列 / text = 文字
export const SURVEY_VERSION = 's1-2026-12-19';

export const LIKERT_JP = ['全くあてはまらない', 'ほとんどあてはまらない', 'あまりあてはまらない', 'どちらでもない', 'わりとあてはまる', 'よくあてはまる', '実によくあてはまる'];
export const GMSI_CREDIT = 'この質問は、Gold-MSI（Goldsmiths Musical Sophistication Index）日本語版の「音楽的訓練」の 7項目です。（Müllensiefen ほか 2014 ／ Sadakata ほか 2022）';

const lik7 = (id, text) => ({ id, type: 'likert', n: 7, text, labels: LIKERT_JP });
const pick = (id, text, options, extra = {}) => ({ id, type: 'choice', text, options, ...extra });

// ---------------------------------------------------------------- 背景（調査のはじめ）
// 音楽経験（Gold-MSI-J 音楽的訓練）。M1・M2 は、逆の言い方の項目（点を反転して数える）
export const MT_ITEMS = [
  { ...lik7('M1', '自分の音楽的才能や音楽演奏を褒められたことがない'), gmsi: 14, reverse: true },
  { ...lik7('M2', '私は音楽家ではない'), gmsi: 27, reverse: true },
  { ...pick('M3', '私はここ＿＿年間、日常的・定期的に楽器（歌を含む）の練習をしている', ['0', '1', '2', '3', '4-5', '6-9', '10 かそれ以上']), gmsi: 32 },
  { ...pick('M4', '興味が最も高かった時期には、メインの楽器（歌を含む）を一日に＿＿時間練習した', ['0', '0.5', '1', '1.5', '2', '3-4', '5 かそれ以上']), gmsi: 33 },
  { ...pick('M5', '音楽理論の訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3', '4-6', '7 かそれ以上']), gmsi: 35 },
  { ...pick('M6', 'これまでに楽器（歌も含む）の正式な訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3-5', '6-9', '10 かそれ以上']), gmsi: 36 },
  { ...pick('M7', '私は＿＿種類の楽器を演奏できる', ['0', '1', '2', '3', '4', '5', '6 かそれ以上']), gmsi: 37 },
];

// コードについて（自作。区分の軸2）
export const CHORD_ITEMS = [
  { id: 'K1', type: 'multi', text: '曲を、作った・編曲した・耳でコピーした経験は？（あてはまるものを、すべて）', options: ['ない', '作曲した', '編曲した', '耳コピした', 'DTM（打ち込み）をした'], exclusive: [0] },
  pick('K2', 'コードネーム（C・Am7 など）を見て、構成音が分かりますか？', ['まったく分からない', '少し', 'ゆっくりなら', '分かる', 'すぐ分かる']),
  pick('K3', '「ダイアトニックコード」を、説明できますか？', ['聞いたことがない', '聞いたことはある', 'なんとなく', '説明できる']),
  pick('K4', 'コード進行を、意識して、聴いたり・弾いたり・作ったりしますか？', ['ない', 'たまに', 'ときどき', 'よく']),
  pick('K5', '音楽理論を、学びたい気持ちは？', ['ない', 'あまり', 'ふつう', 'ある', 'とてもある']),
];

// あとで細かく分けるための質問（区分には使わない）
export const DETAIL_ITEMS = [
  { id: 'C1', type: 'multi', text: 'おもに演奏する楽器（歌を含む）は？（あてはまるものを、すべて）', options: ['演奏しない', 'ピアノ・キーボード', 'ギター・ベース', '管楽器・弦楽器', 'ドラム・打楽器', '歌', 'DTM・打ち込み', 'ほか'], exclusive: [0] },
  pick('C3', '音楽を、聴く・弾く・作るのに、1週間で、どれくらい時間を使いますか？', ['ほとんどない', '1時間くらい', '1〜5時間', '5〜10時間', '10時間より多い']),
];

export const BG_PAGES = [
  { id: 'bg1', title: '音楽の経験について（1/4）', intro: 'いまの自分に、いちばん近い数字を選んでください。', credit: true, questions: [MT_ITEMS[0], MT_ITEMS[1]] },
  { id: 'bg2', title: '音楽の経験について（2/4）', intro: '＿＿に入る、いちばん近いものを選んでください。', credit: true, questions: MT_ITEMS.slice(2) },
  { id: 'bg3', title: 'コードについて（3/4）', intro: '分かる範囲で、だいじょうぶです。', questions: CHORD_ITEMS },
  { id: 'bg4', title: 'そのほか（4/4）', intro: '', questions: DETAIL_ITEMS },
];

// ---------------------------------------------------------------- 自己評価（学ぶ前と後。同じ質問）
export const SELF_ITEMS = [
  { id: 'S1', type: 'likert', n: 7, text: 'コード進行を、自分で考えて、並べられる自信は？', lo: 'まったくない', hi: 'とてもある' },
  { id: 'S2', type: 'likert', n: 7, text: '音程・スケール・コードの名前や仕組みを、人に説明できる自信は？', lo: 'まったくない', hi: 'とてもある' },
];

// ---------------------------------------------------------------- 事後アンケート
export const POST_ITEMS = [
  { id: 'P1', type: 'likert', n: 7, text: '楽しかったですか？', lo: 'まったく', hi: 'とても' },
  { id: 'P2', type: 'likert', n: 9, text: 'この学習に取り組むのに、どれくらい頭を使いましたか？', lo: 'とても少ない', hi: 'とても多い' },
  { id: 'P3', type: 'likert', n: 5, text: '説明の文字の量は、どうでしたか？', lo: '多すぎる', hi: '少なすぎる', mid: 'ちょうどよい' },
  { id: 'P4', type: 'likert', n: 5, text: '点（得点）が動いた理由は、分かりましたか？', lo: 'まったく', hi: 'とてもよく' },
  { id: 'P5', type: 'likert', n: 5, text: 'また遊びたいですか？', lo: 'まったく', hi: 'とても' },
];

// 使いやすさ（SUS）。1（まったくそう思わない）〜 5（とてもそう思う）。奇数番は、よい言い方・偶数番は、悪い言い方
export const SUS_ITEMS = [
  'このゲームを、これからも使いたいと思う。',
  'このゲームは、必要以上に複雑だと感じた。',
  'このゲームは、使いやすいと思った。',
  'このゲームを使うには、詳しい人の助けが必要だと思う。',
  'このゲームの、いろいろな機能は、うまくまとまっていると感じた。',
  'このゲームには、ちぐはぐなところが、多すぎると感じた。',
  'たいていの人は、このゲームの使い方を、すぐに覚えると思う。',
  'このゲームは、とても使いにくいと感じた。',
  'このゲームを使うのに、自信があった。',
  'このゲームを使い始める前に、たくさんのことを覚える必要があった。',
].map((text, i) => ({ id: `U${i + 1}`, type: 'likert', n: 5, text, lo: 'まったくそう思わない', hi: 'とてもそう思う' }));

export const FREE_ITEMS = [
  { id: 'F1', type: 'text', text: '分かりにくかったところ・迷ったところ', optional: true },
  { id: 'F2', type: 'text', text: '楽しかったところ・役に立ったところ', optional: true },
  { id: 'F3', type: 'text', text: '「ここは、こうしてほしい」ということ', optional: true },
];
export const OBSERVER_ITEM = { id: 'O1', type: 'text', text: '観察メモ（観察する人が書く）', optional: true, observer: true };

export const POST_PAGES = [
  { id: 'post1', title: '遊んでみて（1/3）', intro: '', questions: POST_ITEMS },
  { id: 'post2', title: '使いやすさについて（2/3）', intro: 'それぞれ、いまの気持ちに近いものを選んでください。', questions: SUS_ITEMS },
  { id: 'post3', title: '自由に書いてください（3/3）', intro: '答えたいところだけで、かまいません。名前など、個人が分かることは、書かないでください。', questions: FREE_ITEMS },
];

// ---------------------------------------------------------------- 点の出しかた
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// 音楽的訓練の点（Gold-MSI-J。7〜49）。M1・M2 = 8 − 答え（逆の言い方の項目）/ M3〜M7 = 選んだ範囲の並び順（いちばん左 = 1 点 … 「かそれ以上」 = 7 点）。全部に答えたときだけ、合計を出す
export function musicalTraining(ans) {
  const parts = MT_ITEMS.map((q) => {
    const v = num(ans && ans[q.id]);
    if (v === null) return null;
    return q.type === 'likert' ? (q.reverse ? 8 - v : v) : v + 1;
  });
  const complete = parts.every((p) => p !== null);
  return { parts, total: complete ? parts.reduce((s, p) => s + p, 0) : null, complete };
}

// SUS（0〜100）。奇数番 = 答え − 1 / 偶数番 = 5 − 答え。合計を 2.5 倍
export function susScore(ans) {
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    const v = num(ans && ans[`U${i}`]);
    if (v === null) return null;
    sum += i % 2 === 1 ? v - 1 : 5 - v;
  }
  return sum * 2.5;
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
