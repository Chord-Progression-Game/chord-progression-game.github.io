// 駒を置いた・外した・動かしたとき、「点が、何で、どれだけ動いたか」を、求める（2026-12-01 夜。ご指摘:「点数に納得感が欲しい」
//   = 知らない間にゲームが進んでいる・何で点が取れたのか、そして下がったのかが、体験の中で分からない、への答え）。DOM・three.js に触れない（テストできる）。
//
//   ・前の判定（analyze の結果）と、いまの判定を、くらべる。点の「内訳」を、1行ずつ（技・ジャッジの講評・「？」・種類ボーナス・高度なコード・メロディ）に分けて、
//     同じ行どうしの差を、理由つきで返す。差の合計は、合計点の差と、いつも一致する（一致しない分は、「その他」の行にする。例: 0点より下にはならない）
//   ・点そのものは、変えない（見せ方だけ）。点の計算は、core/tricks.js の analyze
//   ・画面に出すのは、ui/scorefx.js（動かした駒の位置に、「+点数 理由」を重ねる）と、右の「技」の欄（内訳の行。足し算が、合計と合う）
import { instanceKey } from './tricks.js';

// 技の名前（画面の右の欄・スタンプと同じ決め方。ui/hud.js の trickTitle・trickSub と同じ）
function titleOf(ins) { return ins.warn ? `？ ${ins.title}` : (ins.sub && !ins.variant ? ins.sub : ins.name); }
function subOf(ins) { return ins.warn ? '' : (ins.variant || (ins.sub ? ins.name : '')); }
export function trickLabel(ins) {
  const t = titleOf(ins), s = subOf(ins);
  return s ? `${t}（${s}）` : t;
}
// 形そのものに名前がある技は、その名前で呼ぶ（「ドミナントモーション（ツーファイブワン）」→「ツーファイブワン」）。盤の上の札・技のスタンプ・スマホの理由の札で、同じ言い方にする（2026-12-28）
const KNOWN_FORMS = new Set(['ツーファイブワン', 'セカンダリードミナント', '裏コード', 'カノン進行', 'カノン進行（完全な形）', 'ネアポリタン進行', '8小節ブルース']);
export function shortTitle(ins) { return KNOWN_FORMS.has(ins.variant) ? ins.variant : titleOf(ins); }
// 短い名前に入っていない、残りの説明（強進行・のぼる形 など）
export function shortSub(ins) { return KNOWN_FORMS.has(ins.variant) ? '' : subOf(ins); }

// 判定の結果 → 点の内訳（key → 行）。合計点に入っているものを、すべて、行にする
//   行: { key, kind: 'trick'|'judge'|'odd'|'variety'|'level'|'cap'|'melody', label, points, color, source, note }
//   source: もとになった技・講評・「？」（画面で「理由」を出すのに使う）。note: 点が、コンボ・くり返しで変わったときの、ことば
export function scoreItems(res) {
  const items = new Map();
  if (!res || !res.score) return items;
  // 同じ名前の行が2つ以上あるとき（半音で動く内声の講評が、2か所で、同じ名前で出る、など）は、2つ目から「#2」を付けて、別の行にする（上書きして、点が消えないように）
  const seen = {};
  const put = (it) => {
    if (it.points === 0 && it.kind !== 'trick') return;
    const n = (seen[it.key] = (seen[it.key] || 0) + 1);
    if (n > 1) it.key = `${it.key}#${n}`;
    items.set(it.key, it);
  };
  for (const ins of res.instances || []) {
    const notes = [];
    if (ins.comboMult && ins.comboMult > 1) notes.push(`コンボ ×${ins.comboMult}`);
    if (ins.repeatMult && ins.repeatMult < 1) notes.push(`くり返し ×${ins.repeatMult}`);
    put({ key: `trick|${instanceKey(ins)}`, kind: 'trick', label: trickLabel(ins), points: ins.total || 0, color: ins.color, source: ins, note: notes.join('・'), positions: ins.positions || [] });
  }
  for (const o of res.oddities || []) {
    put({ key: `odd|${instanceKey(o)}`, kind: 'odd', label: trickLabel(o), points: o.total !== undefined ? o.total : -(o.penalty || 0), color: o.color, source: o, note: '', positions: o.positions || [] });
  }
  for (const c of res.critiques || []) {
    put({ key: `judge|${c.id}`, kind: c.group === 'melody' ? 'melody-note' : 'judge', label: c.name, points: c.points || 0, color: c.color, source: c, note: '', positions: c.positions || [] });
  }
  const sc = res.score;
  // ジャッジの加点・減点には、上限がある（sense.js の SENSE.goodCap・badCap）。行の合計が上限をこえるときの、差（0 か、マイナス）
  {
    const pos = (res.critiques || []).filter((c) => c.points > 0).reduce((x, c) => x + c.points, 0);
    const neg = -(res.critiques || []).filter((c) => c.points < 0).reduce((x, c) => x + c.points, 0);
    const cap = ((sc.senseGood || 0) - pos) + (neg - (sc.senseBad || 0));
    if (cap) put({ key: 'sensecap', kind: 'cap', label: 'ジャッジの上限', points: cap, color: null, source: null, note: '', positions: [] });
  }
  const varietyPts = Math.round((sc.base || 0) * (sc.variety || 1)) - (sc.base || 0);
  if (varietyPts) put({ key: 'variety', kind: 'variety', label: `種類ボーナス（${sc.varietyKinds ?? sc.kinds}種類）`, points: varietyPts, color: null, source: null, note: '', positions: [] });
  if (sc.levelBonus) put({ key: 'level', kind: 'level', label: '高度なコード', points: sc.levelBonus, color: null, source: null, note: '', positions: [] });
  if (sc.melody) put({ key: 'melody', kind: 'melody', label: 'メロディとの相性', points: sc.melody, color: null, source: null, note: '', positions: [] });
  return items;
}

// 右の「技」の欄の、足し算に足りない行（種類ボーナス・高度なコード・ジャッジの上限）。欄の行の合計 = 合計点、になるように（2026-12-01 夜。以前は、+81 が、どこにも出ていなかった）
//   戻り値: [{ key, label, points }]（0点のものは、含めない）
export function listExtras(res) {
  const out = [];
  for (const it of scoreItems(res).values()) if (it.kind === 'variety' || it.kind === 'level' || it.kind === 'cap') out.push({ key: it.key, label: it.label, points: it.points });
  return out;
}

// 欄に出る行（技・「？」・ジャッジ・種類ボーナス・高度なコード・メロディ）の、点の合計。0点で切る前の値（raw）と、同じになる
export function listSum(res) {
  let s = 0;
  for (const it of scoreItems(res).values()) s += it.points;
  return s;
}

// 点の差と、理由。prev・cur: analyze の結果（prev が null なら、空の盤からの差）
//   戻り値: { total: 合計点の差, from, to, items: [{ key, kind, label, points（差）, note, change: 'new'|'gone'|'changed', color, source }], clipped }
//   items は、差の大きいもの（絶対値）の順。差が 0 の行は、含めない。items の points の合計 = total（一致しない分は、kind: 'other' の行）
//   同じ技の形が変わっただけのとき（丸サ進行が「Ⅰ7まで」にのびた・強進行がツーファイブワンになった・つながる駒がずれた）は、「なくなった」と「新しく決まった」の2行にせず、差の1行にまとめる（2026-12-30。以前は「−150 丸サ進行 なくなった」「+270 丸サ進行」と並んで、減ったように見えた）
function mergeChanged(items) {
  const placesOf = (x) => (x.source && x.source.positions) || [];
  const sameThing = (g, n) => g.kind === n.kind && g.source && n.source && (g.kind === 'trick' ? g.source.kind === n.source.kind : g.kind === 'judge' && g.label === n.label);
  const out = items.filter((x) => x.change !== 'gone' && x.change !== 'new'), news = items.filter((x) => x.change === 'new');
  for (const g of items) {
    if (g.change !== 'gone') continue;
    const at = placesOf(g);
    let best = null, most = 0;
    for (const n of news) {
      if (!sameThing(g, n)) continue;
      const k = placesOf(n).filter((p) => at.includes(p)).length;
      if (k > most) { most = k; best = n; }
    }
    if (!best) { out.push(g); continue; }
    news.splice(news.indexOf(best), 1);
    const points = best.points + g.points;
    if (points === 0) continue;                                            // 点が変わらない（つながる駒がずれただけ）: 出さない
    const was = g.kind === 'trick' ? shortTitle(g.source) : '', now = g.kind === 'trick' ? shortTitle(best.source) : '', more = placesOf(best).length - at.length;
    out.push({ ...best, points, change: 'changed', note: was !== now ? `${shortSub(g.source) || was}から` : more > 0 ? 'のびた' : more < 0 ? '短くなった' : '' });
  }
  return [...out, ...news];
}

export function scoreDelta(prev, cur) {
  const a = prev ? scoreItems(prev) : new Map();
  const b = scoreItems(cur);
  let items = [];
  for (const [key, it] of b) {
    const before = a.get(key);
    const d = it.points - (before ? before.points : 0);
    if (d === 0) continue;
    let note = it.note;
    if (before && before.note !== it.note && it.kind === 'trick') note = it.note || 'くり返し・コンボなし';
    items.push({ key, kind: it.kind, label: it.label, points: d, note: before ? note : it.note, change: before ? 'changed' : 'new', color: it.color, source: it.source });
  }
  for (const [key, it] of a) {
    if (b.has(key) || it.points === 0) continue;
    items.push({ key, kind: it.kind, label: it.label, points: -it.points, note: '', change: 'gone', color: it.color, source: it.source });
  }
  items = mergeChanged(items);
  const from = prev && prev.score ? prev.score.total : 0, to = cur && cur.score ? cur.score.total : 0;
  const total = to - from;
  const explained = items.reduce((s, x) => s + x.points, 0);
  let clipped = false;
  if (explained !== total) {                                             // 得点は0点より下にはならないので、内訳の合計と食いちがうことがある。その差を、1行にする
    clipped = true;                                                      //   to が 0: いま0点で止まっている（floor: 画面では、数字の行にせず、合計のそばに書く）/ それ以外: さっきまで0点で止まっていた減点が、ここで効いた
    items.push({ key: 'other', kind: 'other', floor: to === 0, label: to === 0 ? '0点より下にはなりません' : '0点で止まっていた減点', points: total - explained, note: '', change: 'changed', color: null, source: null });
  }
  items.sort((x, y) => Math.abs(y.points) - Math.abs(x.points) || (x.key < y.key ? -1 : 1));
  return { total, from, to, items, clipped };
}

// 画面に出す行を選ぶ: 差の大きいほうから、max 行 + 残り（「0点より下にはなりません」〔floor〕は、行にしない）。残りが1件だけなら、そのまま行にする（「ほか 1 件」は、何か分からない）。残りが2件以上なら、「ほか N 件」の1行にまとめる（点は、合計）
export function pickLines(delta, max = 3) {
  const items = delta.items.filter((x) => !x.floor);
  if (items.length <= max + 1) return { lines: items, rest: null };
  const lines = items.slice(0, max);
  const rest = items.slice(max);
  return { lines, rest: { count: rest.length, points: rest.reduce((s, x) => s + x.points, 0) } };
}

// 行の、ことば（「なくなった」「増えた」「減った」。新しく決まったときは、コンボ・くり返しの倍率）。画面の行の、小さな添え書きに使う
export function changeText(it) {
  if (it.change === 'gone') return 'なくなった';
  if (it.change === 'changed' && it.kind !== 'other') return it.note ? it.note : (it.points > 0 ? '増えた' : '減った');
  return it.note || '';
}
