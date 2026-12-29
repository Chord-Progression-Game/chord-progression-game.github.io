// 日本語の文を、言葉の途中で折らない（2026-12-29 のご指摘: iPhone で「全音／と半音」「置い／て」「アル／ファベット」のように切れていた）。
//   Chrome には、文節で折る word-break: auto-phrase がある（css/game.css の body）。Safari（iPhone・Mac）にはないので、ここで文節の区切りを計算して（vendor/budoux）、
//   文字の間に、幅のない文字を入れる: U+200B = ここで折ってよい / U+FEFF = ここでは折らない / 空白 → U+00A0 = この空白では折らない。
//   css は html.phrases（word-break: keep-all）で、目印のある所と空白でだけ折れるようにする。目印の幅・高さは 0（Safari のエンジンで確認）。
//   画面の文字を読み取る所は plainText() で目印を外す。高さを測る所は、その前に settleText() を呼ぶ（目印を入れるのは、画面に出る直前にまとめて行うため）
//   Safari 27.0〜27.2（2026年の秋〜冬の iPhone）は、keep-all のとき「記号（括弧・、。・・！？: . など）の直後なら、どこでも折ってよい」と扱う（Apple の不具合。27.3 で取り消し）。
//     目印では止められないので、折らない記号の直後で、文字の部品（Text）を 2つに分ける（部品の最後の文字の後ろは、折る所に数えられない。要素は足さないので、見た目・並びは変わらない）。2026-12-29 のご指摘「（／上の C から」
//   ?phrases=1 = Chrome でも使う（テスト用）/ ?phrases=0 = 使わない / ?phrases=27 = 上の不具合のまね（テスト用。古い Safari のエンジンで、27.0〜27.2 の折れ方を確かめる）
const CUT = '\u200b', GLUE = '\ufeff', HARD = '\u00a0';
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CANVAS', 'SVG', 'IFRAME', 'VIDEO', 'AUDIO', 'NOSCRIPT']);
const JA = /[\u3040-\u30ff\u4e00-\u9fff→]/;
export const MARK = /[\p{Ps}\p{Pe}\p{Pi}\p{Pf}\p{Po}]/u;                                                                                             // 27.0〜27.2 が「直後で折ってよい」とする記号
const target = (s) => JA.test(s) || (MARK.test(s) && /[^\u0000-\u00ff]/.test(s));                                                            // 「Ⅴ7（G7）」のように、かな・漢字のない文も、記号があれば見る

// ---------------------------------------------------------------- 区切りの決まり（文字だけで決まる。画面に触らない）
const NO_HEAD = '、。，．,.）」』】］)]・：；:;？！?!…‥ー〜～％%ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ々ゝゞ＝=＋+／/→♯♭';          // 行の頭に置かない
const NO_TAIL = '（「『【［([＃#';                                                                                                          // 行の終わりに置かない
// 前の言葉といっしょにする短い言葉（「〜と｜いう」「〜の｜ある」）/ 次の言葉といっしょにする短い言葉（「この｜〜」「もう｜一度」）
const WITH_PREV = /^(?:いう|いった|いい|して|した|する|なる|なり|なっ|ある|あり(?!がと)|ない|なく|もの|こと|ところ|とき|ほう|だけ|まで|から|など|ので|のに|つく|つき|出ます|出ません|構いません)/;                                                    // 「結果が／出ます。」「閉じて／構いません。」のように、最後の行に短い言葉だけを残さない
const AFTER_TE = /^(?:お[いきくけこ]|み[るてたよまれ]|しま[ういっえ]|くだ[さ]|くれ|もら[ういえっ]|ほし[いくか]|い[くけきっるたな]|いま[すしせ]|く[る]|き[たてま])/;          // 「〜て」「〜で」のすぐ後: 「控えて｜おいて」「覚えて｜ください」「並べて｜みよう」
const WITH_NEXT = /(?:^|[^ぁ-ん])(?:この|その|あの|どの|もう|よく|まだ|また|すぐ|こう|そう|ほぼ|ごく|でも|とても|もっと|少し|一番|同じ|次の|今の|前の|後の|別の|上の|下の|右の|左の|大きな|小さな|約)$/;
// 途中で折らない言葉（区切りの計算が、まちがえるもの・短くてまとめたいもの）
const WORDS = /のような|のように|初めての人|次の人|前の人|別の人|明るい|明るく|明るさ|ぐいぐい|ぐいっと|のぼ[らりるれろっ]|くだ[らりるれろっ]|しくみ|すばや[いく]|ひとつずつ|[0-9０-９]つずつ|半音ずつ|わがまま|ぐるぐる|ほの暗[いく]|間違[いえっわ]|完全音程|長音程|短音程|一部分|部分|となり同士|となりどうし|ひとまとまり|前のめり|ひとつながり|ひと息|ひとこと|おしゃれ|もう一度|もう1つ|そのもの|みんな|つながり|つながっ|まとまり|はぐらか[さしすせそ]|気持ち|盛り上が|聴き比べ|聴きくらべ|くり返[しすさ]|もど[らりるれろっ]|拍の頭|並べ替え|始まり|終わり|浮遊感|安定感|緊張感|全音|半音|和音|音名|音程|度数|主音|根音|長調|短調|鍵盤|黒鍵|白鍵|駒|丸の内サディスティック|というわけ|の代わり|文の中|イチ・ロク・ニー・ゴー|サブドミナントマイナー|[1-8]番か[1-8]番|チャーリー・パーカー/g;
const CHORD = '[♭♯]?(?:[Ⅰ-Ⅶ]|[A-G])[♯♭]?(?:sus47?|dim7?|aug7?|M7|m7-5|m7|m6|m|7|6|9)?';
const NOWRAP = [                                                                                                                              // 途中で折らない並び（空白も）
  new RegExp(`${CHORD}(?: → ${CHORD})+(?![A-Za-z0-9♯♭])`, 'g'),                                                                             // Ⅱm7 → Ⅴ7 → ⅠM7（長いものは、下の solid で外す）
  new RegExp(`${CHORD}(?:・${CHORD}){1,3}(?![A-Za-z0-9♯♭])`, 'g'),                                                                          // C・E・G・B
  /[^\s、。・（）]{1,8} = [^\s、。・（）]{1,10}/g,                                                                                              // Ⅰ = C / Key = C / 黄 = トニック
  /[0-9０-９]+(?:[〜～\-–/][0-9０-９]+)?(?:番|度|つ|個|枚|回|人|分|秒|拍|年|月|日|点|級|字|音|問|％|%)(?:目|前|後|間)?/g,
  /[0-9](?:・[0-9]){1,6}(?:番目|度)?/g,                                                                                                          // 1・4・5 / 3・6・7番目（2026-12-30）
  /[全半](?:・?[全半]){2,}/g,
  /[^\s、。「」（）・]{1,6} \+ [0-9０-９]+/g,                                                                                                       // 離れている数 + 1
  /(?:半音)?[0-9０-９]+つ(?:狭い|広い|ぶん|分ずつ|分|上|下|の)/g,
  /[♯♭] (?:や|か|と) [♯♭]/g,
  /[A-Z] キー/g,                                                                                                                             // M キー
  /(?:上の|下の|次の) [A-G](?![A-Za-z])/g,                                                                                                    // 上の C
  /[A-G][♯♭]? (?:メジャー|マイナー)(?:スケール|キー|コード)?/g,                                                                                  // C メジャースケール
  /(?:「[^「」]{1,4}」){2,4}/g,                                                                                                                   // 「完全」「長」「短」
  /「[^「」]{1,9}」/g,                                                                                                                           // ボタン・技の名前（「調査を終わる」）は、中では折らない
  /（[^（）]{1,11}）/g,                                                                                                                         // 短いかっこ（8度はオクターブ）は、中では折らない
];
const CHORDS_ONLY = new RegExp(`^\\s*${CHORD}(?:-5)?(?: → ${CHORD}(?:-5)?)+\\s*$`);
const LONG = 16;                                                                                                                              // これより長い、折れない並びは、「・」の後ろ・かっこの前でも折ってよいことにする（全角の字数）
const width = (s) => { let w = 0; for (const c of s) w += /[\x20-\x7e]/.test(c) ? 0.55 : 1; return w; };
const PARTICLE = /^(?:は|が|を|に|で|と|の|も|へ|や|か|から|まで|など|なら|だけ|より|では|には|とも|という|です|でも|以外|しか)/;

// 始めかっこの前（位置 i）で折ってよいか: 前の言葉と、かっこの中を合わせて長いとき。かっこが短い（「ダイアトニックコード（3和音）」「3番目（E）」）・前が記号だけ（「M7（メジャーセブンス）」）のときは離さない
function parenApart(text, cut, i) {
  const end = text.indexOf('）', i);
  if (end < 0) return true;
  let a = i - 1; while (a > 0 && !cut[a] && !/[、。]/.test(text[a - 1])) a--;          // i - 1 から: かっこの前そのものが区切りのときも、前の言葉の長さを数える
  const word = text.slice(a, i), paren = width(text.slice(i, end + 1));
  return paren > 5.5 && width(word) + paren > 11 && !(paren < 11.5 && /^[\x20-\x7eⅠ-Ⅶ♯♭]{1,10}$/.test(word));
}

// 「・」の後ろ（位置 i）で折ってよいか: 言葉の並び（「不安定・緊張」）と、短い文の並び（「C → D は 2度・C → E は 3度」）でだけ。1文字ずつの並び（ド・レ・ミ・「増・減は」・C・E・G）では折らない
function listBreak(text, cut, i) {
  const JAW = /[ぁ-んァ-ヶ一-龥]/, stop = /[、。・「『（\s]/;
  let a = i - 1; while (a > 0 && !cut[a] && !stop.test(text[a - 1])) a--;
  let b = i + 1; while (b < text.length && !cut[b] && !/[、。・」』）\s]/.test(text[b])) b++;
  const prev = text.slice(a, i - 1).replace(/[」』）]$/, ''), next = text.slice(i, b).replace(/^[「『（]/, '');
  if (prev.length >= 2 && next.length >= 2 && JAW.test(prev) && JAW.test(next) && !/[0-9０-９]/.test(prev[0] + next[0]) && !/^.[はがをにでとのもへや]$/.test(next)) return true;
  if (/^.[はがをにでとのもへや]/.test(next) && !/^[ぁ-ん]/.test(next)) return false;
  const clause = (x) => x.split(/[、。・]/);
  return clause(text.slice(0, i - 1)).pop().length >= 5 && clause(text.slice(i))[0].length >= 5;
}

// 文 → { cut: 折ってよい位置, hard: 折らない空白の位置 }（位置は、文字の前）
export function phrasePlan(text, boundaries) {
  const n = text.length, cut = new Uint8Array(n + 1), hard = new Uint8Array(n);
  for (const b of boundaries) cut[b] = 1;
  // 1. 記号のまわり: 「、」「。」の後ろは折ってよい・行の頭に来ない文字の前と、始めかっこの後ろは折らない・数字と、その後ろの単位は離さない
  for (let i = 1; i < n; i++) {
    const p = text[i - 1], c = text[i];
    if ('、。！？'.includes(p) && !NO_HEAD.includes(c)) cut[i] = 1;
    if (NO_HEAD.includes(c) || NO_TAIL.includes(p)) cut[i] = 0;
    if (/[0-9０-９]/.test(p) && !/[（\s]/.test(c)) cut[i] = 0;
    if (c === '（' && !/[\s（「『]/.test(p)) cut[i] = parenApart(text, cut, i) ? 1 : 0;                                                                    // かっこの前: 短いもの（「3番目（E）」）は離さない・長いものの前では折ってよい
    if (/[」』）]/.test(p) && /[ぁ-んー]/.test(c)) cut[i] = 0;                                                                                  // 「）の」「』と」
    if (p === '・') cut[i] = listBreak(text, cut, i) ? 1 : 0;
  }
  // 2. 短い言葉を、となりといっしょにする
  let from = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && !cut[i]) continue;
    if (from > 0 && ((WITH_PREV.test(text.slice(from, i)) && /[ぁ-ん]/.test(text[from - 1])) || (AFTER_TE.test(text.slice(from, i)) && /[てで]/.test(text[from - 1])))) cut[from] = 0;
    if (i < n && WITH_NEXT.test(text.slice(from, i))) cut[i] = 0;
    else if (i < n && i - from <= 1 && !/[、。\s]/.test(text[i - 1])) cut[text[i] === '（' && from > 0 && !/[、。\s]/.test(text[from - 1]) ? from : i] = 0;          // 1文字だけのまとまりは、次と（かっこの前なら、前と:「6番目の音／（上の主音から…」）
    from = i;
  }
  // 3. 途中で折らない言葉・並び
  const solid = (re, spaces) => { re.lastIndex = 0; for (let m; (m = re.exec(text));) { if (!m[0]) { re.lastIndex++; continue; } if (spaces && width(m[0]) > LONG) continue; for (let i = m.index + 1; i < m.index + m[0].length; i++) { cut[i] = 0; if (spaces && text[i] === ' ') hard[i] = 1; } } };
  solid(WORDS, false);
  const chordsOnly = CHORDS_ONLY.test(text);                                                                                                      // コードの並びだけの行（技の詳細の題の下など）は、「→」の後ろで折ってよい（ひとかたまりにすると、せまい所で「Ⅵm／7」と切れる）
  for (const re of NOWRAP) if (!chordsOnly) solid(re, true);
  // 4. 空白: 「Ⅰ は」「C から」「Ⅴ のコード」の空白・「→」「=」「・」の前の空白では折らない
  for (let i = 1; i < n - 1; i++) {
    if (text[i] !== ' ') continue;
    const rest = text.slice(i + 1, i + 6);
    if (PARTICLE.test(rest) || /^[→=＝/／+＋・]/.test(rest)) hard[i] = 1;
    cut[i] = 0; if (i + 1 < n) cut[i + 1] = 0;                                                                                                  // 空白そのものが、折ってよい所になる
  }
  // 5. 「C → D は 2度」: 短い言葉のすぐ後の「数 + 単位」は、離さない
  const canBreak = (i) => i <= 0 || i >= n || cut[i] || (text[i - 1] === ' ' && !hard[i - 1]);
  for (let i = 1; i < n - 1; i++) {
    if (text[i] !== ' ' || hard[i] || !/^[0-9０-９]+[度番つ]/.test(text.slice(i + 1))) continue;
    let a = i, b = i + 1; while (!canBreak(a)) a--; while (b < n && !canBreak(b)) b++;
    if (width(text.slice(a, b)) <= 9) hard[i] = 1;
  }
  for (let i = 2; i < n; i++) {                                                                                                                 // 「Ⅰ・Ⅳ・Ⅴ の3つ」: 「の」のすぐ後の数も
    if (!cut[i] || text[i - 1] !== 'の' || !/^[0-9０-９]+[つ個枚]/.test(text.slice(i))) continue;
    let a = i - 1, b = i + 1; while (!canBreak(a)) a--; while (b < n && !canBreak(b)) b++;
    if (width(text.slice(a, b)) <= 10) cut[i] = 0;
  }
  // 6. 「dim、」「C です。」のように、短い言葉と「、。」だけのまとまりは、行の頭に置かない（前の言葉といっしょに）
  for (let a = 0, i = 1; i <= n; i++) {
    if (!canBreak(i)) continue;
    if (a > 0 && /[、。]$/.test(text.slice(a, i)) && width(text.slice(a, i)) <= 3.2 && !/[、。]/.test(text[a - 1])) {
      let p = a - 1; while (!canBreak(p)) p--;
      if (width(text.slice(p, i)) <= LONG) { cut[a] = 0; if (text[a - 1] === ' ') hard[a - 1] = 1; }
    }
    a = i;
  }
  // 7. 1行に入らないほど長い、折れない並びは、まず「・」の後ろ・次に「→」の後ろ・それでも長ければかっこの前で折ってよい（折れる所がないと、文字の途中で切れる）
  const loosen = (ok) => { for (let a = 0, i = 1; i <= n; i++) { if (i < n && !canBreak(i)) continue; if (width(text.slice(a, i)) > LONG) for (let k = a + 1; k < i; k++) if (ok(k, a)) { cut[k] = 1; hard[k - 1] = 0; } a = i; } };
  loosen((k) => text[k - 1] === '・' && !NO_HEAD.includes(text[k]));
  loosen((k) => text[k - 1] === '→' || (text[k - 1] === ' ' && text[k - 2] === '→'));                                                          // 長いコードの並び: 「→」の後ろ
  loosen((k) => text[k] === '（' && !/[「『]/.test(text[k - 1]) && text.indexOf('）', k) - k > 3);
  loosen((k) => text[k] === '（' && !/[「『]/.test(text[k - 1]));
  cut[0] = 0; cut[n] = 0;
  return { cut, hard };
}

// ---------------------------------------------------------------- 画面に入れる
let parser = null, watcher = null, mimic27 = false;
const memo = new Map();                 // 文 → phrasePlan の結果
const shown = new WeakMap();            // 文字の部品（Text）→ { raw: もとの文字, out: 目印つきの文字 }
const own = new WeakSet();              // 自分で足した、目印だけの部品

export function needsPhrases(search = location.search) {
  const q = new URLSearchParams(search).get('phrases');
  if (q === '0') return false;
  if (q === '1' || q === '27') return true;
  return !(window.CSS && CSS.supports && CSS.supports('word-break', 'auto-phrase'));
}
export const strip = (s) => String(s == null ? '' : s).replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ');
export const plainText = (el) => strip(el && el.textContent);

const rawOf = (node) => { const s = shown.get(node); return s && s.out === node.data ? s.raw : node.data.replace(/[\u200b\ufeff]/g, ''); };
function planOf(text) {
  let p = memo.get(text);
  if (!p) { if (memo.size > 3000) memo.clear(); p = JA.test(text) ? phrasePlan(text, parser.parseBoundaries(text)) : { cut: new Uint8Array(text.length + 1), hard: new Uint8Array(text.length) }; memo.set(text, p); }
  return p;
}
const styleOf = (el) => getComputedStyle(el);
const isInline = (el) => { const d = styleOf(el).display; return d === 'inline' || d === 'contents'; };
const blockOf = (el) => { let e = el; while (e && e !== document.body && e.nodeType === 1 && isInline(e)) e = e.parentElement; return e; };

// el の中の、続いている文字の並び（とちゅうに、かたまりの部品・改行が入ったら、別の並び）。blocks には、中の、かたまりの部品を足す
function runsOf(el, blocks) {
  const runs = []; let cur = [];
  const end = () => { if (cur.length) runs.push(cur); cur = []; };
  const walk = (e) => {
    for (const n of e.childNodes) {
      if (n.nodeType === 3) { if (own.has(n)) continue; if (n.data) cur.push(n); }
      else if (n.nodeType === 1) {
        if (n.tagName === 'BR' || SKIP.has(n.tagName.toUpperCase())) { end(); continue; }
        if (isInline(n)) walk(n); else { end(); blocks.push(n); }
      }
    }
  };
  walk(el); end();
  return runs;
}

// g の前で、ブラウザが自分で折れると考える所か（記号の後ろ・始めかっこの前）。折ってよい所でなければ、折らない目印を入れる
const glueAt = (text, g) => g > 0 && g < text.length && !/[\s（「『【［]/.test(text[g - 1]) && text[g] !== ' ' && (/[、。，．）」』】］・：；？！…〜～→＝=／/％%]/.test(text[g - 1]) || /[（「『【［]/.test(text[g]));
const nowrapOf = (node) => /nowrap/.test(styleOf(node.parentElement).whiteSpace);
function planRun(nodes, jobs) {
  const raws = nodes.map(rawOf), text = raws.join('');
  if (text.length < 2 || !target(text)) { nodes.forEach((n, i) => { if (n.data !== raws[i]) jobs.push([n, [[raws[i], raws[i]]]]); }); return; }
  const { cut, hard } = planOf(text), solid = nodes.map(nowrapOf);
  let at = 0;
  nodes.forEach((node, k) => {
    const raw = raws[k], parts = []; let out = '', from = 0;
    for (let i = 0; i < raw.length; i++) {
      const g = at + i;
      if (i > 0 && !solid[k] && !cut[g] && MARK.test(raw[i - 1])) { parts.push([raw.slice(from, i), out]); out = ''; from = i; }                     // 記号の直後で折らない所: 文字の部品を、ここで分ける
      if (i > 0 || (k > 0 && !solid[k])) {                                                                                                       // 部品のさかい目の目印は、折ってよいほうの部品に入れる
        if (cut[g]) out += solid[k] ? '' : CUT;
        else if (!solid[k] && glueAt(text, g)) out += GLUE;
      } else if (k > 0 && !solid[k - 1] && !cut[g] && MARK.test(text[g - 1]) && glueAt(text, g)) out += GLUE;                                     // 「CDE・」と、折らない部品「ハニホ の」のさかい目: 記号のすぐ後ろに目印を足すと、記号が部品の最後の文字でなくなる（27.0〜27.2 で折れる）ので、後ろの部品の頭に入れる
      out += raw[i] === ' ' && hard[g] ? HARD : raw[i];
    }
    const endAt = at + raw.length, nextSolid = k + 1 < nodes.length && solid[k + 1];
    if (nextSolid && !solid[k]) out += cut[endAt] ? CUT : glueAt(text, endAt) && !MARK.test(raw[raw.length - 1]) ? GLUE : '';                                                       // すぐ後ろが、折らない部品（用語など）のとき: 「（＝」と「完全5度」のさかい目
    parts.push([raw.slice(from), out]);
    if (nextSolid && solid[k] && cut[endAt]) jobs.push([node, parts, nodes[k + 1]]); else jobs.push([node, parts]);
    at = endAt;
  });
}

const mimic = (out) => (mimic27 ? out.replace(new RegExp(`(${MARK.source})(?=[^])`, 'gu'), `$1${CUT}`) : out);
function put(jobs) {
  for (const [node, parts, between] of jobs) {
    let at = node;
    parts.forEach(([raw, plain], i) => {
      const out = mimic(plain);
      if (i > 0) { const t = document.createTextNode(out); at.after(t); at = t; } else if (node.data !== out) node.data = out;
      shown.set(at, { raw, out });
    });
    if (between) {                                                                                                                                // 折らない部品どうしのさかい目: 間に、目印だけの部品を置く
      let a = node; while (a.parentNode && !a.parentNode.contains(between)) a = a.parentNode;
      const nx = a.nextSibling;
      if (!(nx && nx.nodeType === 3 && own.has(nx))) { const t = document.createTextNode(CUT); own.add(t); a.parentNode.insertBefore(t, nx); }
    }
  }
}

function work(targets) {                 // targets: 変わった要素の集合
  const done = new Set(), jobs = [];
  const deep = (el) => {
    if (done.has(el) || SKIP.has(el.tagName.toUpperCase()) || !target(el.textContent)) return;
    done.add(el);
    const blocks = [];
    for (const run of runsOf(el, blocks)) planRun(run, jobs);
    for (const b of blocks) deep(b);
  };
  for (const el of targets) {
    if (!el || !el.isConnected || !target(el.textContent)) continue;
    const b = blockOf(el);
    if (!b) continue;
    if (b === el) deep(el);
    else if (!done.has(b)) { done.add(b); const blocks = []; for (const run of runsOf(b, blocks)) planRun(run, jobs); for (const x of blocks) if (el.contains(x)) deep(x); }
  }
  if (jobs.length) put(jobs);
  if (watcher) watcher.takeRecords();     // 自分で書いた分は、数えない
}

function onRecords(list) {
  const t = new Set();
  for (const r of list) {
    if (r.type === 'characterData') { if (r.target.parentElement) t.add(r.target.parentElement); continue; }
    for (const n of r.addedNodes) { if (n.nodeType === 1) t.add(n); else if (n.nodeType === 3 && n.parentElement) t.add(n.parentElement); }
  }
  if (t.size) work(t);
}

// いま変わった分に、すぐ目印を入れる（この後、すぐに大きさを測るとき）
export function settleText() { if (watcher) { const r = watcher.takeRecords(); if (r.length) onRecords(r); } }

async function loadParser() { if (!parser) { const { Parser, model } = await import('../../vendor/budoux/budoux-ja.js'); parser = new Parser(model); } }
// テスト用: el の中だけに目印を入れる（見張りは始めない。game/test/text.test.js）
export async function applyPhrases(el) { await loadParser(); work(new Set([el])); }

export async function startPhrases() {
  if (watcher || !needsPhrases()) return false;
  await loadParser();
  mimic27 = new URLSearchParams(location.search).get('phrases') === '27';
  const root = document.documentElement;
  root.classList.add('phrases');
  if (window.CSS && CSS.supports && CSS.supports('word-break', 'auto-phrase')) root.classList.add('phrases-test');          // Chrome で試すとき: 文節で折る css を止める
  watcher = new MutationObserver(onRecords);
  work(new Set([document.body]));
  watcher.observe(document.body, { childList: true, characterData: true, subtree: true });
  return true;
}
