// 「音楽理論の基礎」（タイトルの「知る」）の、計算の部品。画面に触れない（テストできるように）。2026-12-04。
//   音は { l: 音名の番号（0 = C … 6 = B）, a: ♯♭（+1 = ♯・−1 = ♭）, o: オクターブ（C4 = MIDI 60 の 4）} で表す。
//   同じ鍵盤でも、ファ♯ と ソ♭ は、別の音名（スケールの中での役目がちがう）。だから、MIDI の番号だけでなく、音名の番号を持つ。
//   ・音名の3つの言い方（ドレミ = イタリア語・CDE = 英語・ハニホ = 日本語。♯ = 嬰・♭ = 変）
//   ・音程（度 = 音名がいくつ離れているか + 1・半音の数）
//   ・スケール（全音・半音の並び方から、正しい音名で組み立てる。G メジャーの 7番目は ファ♯。ソ♭ ではない）
//   ・ダイアトニックコード（スケールの音を、1つとばしに重ねる）と、その名前（3度・5度・7度の半音の数で決まる）

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
export const SOLFA = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ'];
export const IROHA = ['ハ', 'ニ', 'ホ', 'ヘ', 'ト', 'イ', 'ロ'];
export const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
export const ROMAN = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'];
export const MAJOR = Object.freeze([2, 2, 1, 2, 2, 2, 1]);            // 全全半全全全半
export const NATURAL_MINOR = Object.freeze([2, 1, 2, 2, 1, 2, 2]);    // 全半全全半全全
export const PATTERNS = Object.freeze({ major: MAJOR, minor: NATURAL_MINOR });

export const note = (l, a = 0, o = 4) => ({ l, a, o });
export const midiOf = (n) => 12 * (n.o + 1) + LETTER_PC[n.l] + n.a;
export const pcOf = (n) => (((midiOf(n) % 12) + 12) % 12);
const accSolfa = (a) => (a > 0 ? '♯'.repeat(a) : '♭'.repeat(-a));
const accIroha = (a) => (a === 1 ? '嬰' : a === -1 ? '変' : a === 2 ? '重嬰' : a === -2 ? '重変' : '');

// 音名（sys: 'solfa' = ドレミ / 'letter' = CDE / 'iroha' = ハニホ）
export function nameOf(n, sys = 'solfa') {
  if (sys === 'letter') return LETTERS[n.l] + accSolfa(n.a);
  if (sys === 'iroha') return accIroha(n.a) + IROHA[n.l];
  return SOLFA[n.l] + accSolfa(n.a);
}
export const NAME_SYSTEMS = Object.freeze([
  { id: 'solfa', label: 'ドレミ', lang: 'イタリア語' },
  { id: 'letter', label: 'CDE', lang: '英語' },
  { id: 'iroha', label: 'ハニホ', lang: '日本語' },
]);

// '♯' などの付いた文字（'F#4'・'Bb3'・'C4'）から、音を作る。テスト・中身の表を書きやすくするため
export function parseNote(s) {
  const m = /^([A-G])([#♯b♭]*)(-?\d)$/.exec(String(s).trim());
  if (!m) throw new Error(`音名が読めません: ${s}`);
  const a = [...m[2]].reduce((x, ch) => x + (ch === '#' || ch === '♯' ? 1 : -1), 0);
  return note(LETTERS.indexOf(m[1]), a, Number(m[3]));
}

// 白鍵の MIDI → 音（音名は1つに決まる）。黒鍵は null（ド♯ とも レ♭ とも呼べるので、1つに決めない）
export function whiteNote(midi) {
  const pc = ((midi % 12) + 12) % 12, l = LETTER_PC.indexOf(pc);
  return l < 0 ? null : note(l, 0, Math.floor(midi / 12) - 1);
}
export const isBlack = (midi) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
// 黒鍵の2つの名前（下の白鍵の ♯・上の白鍵の ♭）。白鍵なら、その音1つ
export function namesOfKey(midi) {
  const w = whiteNote(midi);
  if (w) return [w];
  const lo = whiteNote(midi - 1), hi = whiteNote(midi + 1);
  return [note(lo.l, 1, lo.o), note(hi.l, -1, hi.o)];
}

// 音程: 低い音 a から、高い音 b まで。deg = 度（音名がいくつ離れているか + 1。同じ音 = 1度）・semis = 半音の数
export function interval(a, b) {
  const steps = (b.o * 7 + b.l) - (a.o * 7 + a.l);
  return { deg: steps + 1, steps, semis: midiOf(b) - midiOf(a) };
}
// 2つの鍵盤の距離の呼び方: 半音1つ = 半音・2つ = 全音（それ以外は null）
export const stepWord = (semis) => (semis === 1 ? '半音' : semis === 2 ? '全音' : null);
export const stepChar = (semis) => (semis === 1 ? '半' : semis === 2 ? '全' : String(semis));

// ---------------------------------------------------------------- 音程の名前（長・短・完全・増・減。2026-12-07 のご指定）
//   名前は「度」（音名がいくつ離れているか + 1）と「半音の数」で決まる。
//   ・完全 = 1・4・5・8度の基準（半音 0・5・7・12）/ 長 = 2・3・6・7度の基準（半音 2・4・9・11）/ 短 = 長より半音1つせまい
//   ・増 = 完全か長より半音1つ広い / 減 = 完全か短より半音1つせまい（2・3・6・7度の減は、長より半音2つせまい）
//   同じ高さの音でも、♯ で書くか ♭ で書くかで、度が変わり、名前も変わる（C → D♯ = 増2度・C → E♭ = 短3度）
export const QUALITY_NAME = Object.freeze({ dim: '減', min: '短', perf: '完全', maj: '長', aug: '増' });
const BASE_SEMIS = Object.freeze([0, 2, 4, 5, 7, 9, 11]);            // 度 1〜7 の、基準（完全か長）の半音の数
export const isPerfectDegree = (deg) => [1, 4, 5].includes(((deg - 1) % 7) + 1);
export const baseSemis = (deg) => BASE_SEMIS[(deg - 1) % 7] + 12 * Math.floor((deg - 1) / 7);
// 度と半音の数から、種類（'perf' | 'maj' | 'min' | 'aug' | 'dim'）。二重の増・減・下がる音程は null
export function intervalQuality(deg, semis) {
  if (!(deg >= 1) || semis < 0) return null;
  const d = semis - baseSemis(deg);
  if (isPerfectDegree(deg)) return d === 0 ? 'perf' : d === 1 ? 'aug' : d === -1 ? 'dim' : null;
  return d === 0 ? 'maj' : d === -1 ? 'min' : d === 1 ? 'aug' : d === -2 ? 'dim' : null;
}
export const intervalLabel = (deg, quality) => `${QUALITY_NAME[quality]}${deg}度`;
export function intervalName(deg, semis) { const q = intervalQuality(deg, semis); return q ? intervalLabel(deg, q) : null; }
// 半音の数が同じ（= 鍵盤で同じ距離）で、名前がちがうものの一覧（C から 3つ上 = 短3度・増2度）
export function namesBySemis(semis, maxDeg = 8) {
  const out = [];
  for (let deg = 1; deg <= maxDeg; deg++) { const q = intervalQuality(deg, semis); if (q) out.push({ deg, quality: q, name: intervalLabel(deg, q) }); }
  return out;
}
// root の、deg 度上で、半音が semis 離れた音（♯・♭ は、ここで決まる。C から 3度・半音3つ = E♭・2度・半音3つ = D♯）
export function noteAbove(root, deg, semis) {
  const L = root.l + deg - 1, l = L % 7, o = root.o + Math.floor(L / 7);
  return note(l, midiOf(root) + semis - (12 * (o + 1) + LETTER_PC[l]), o);
}
// 音名のついた2つの音（低い音 a・高い音 b）の音程
export function describeInterval(a, b) {
  const d = interval(a, b), quality = intervalQuality(d.deg, d.semis);
  return { deg: d.deg, semis: d.semis, quality, name: quality ? intervalLabel(d.deg, quality) : null };
}
// 鍵盤を2つ押したときの、音程の名前。lo < hi（MIDI）。
//   白鍵どうし: 音名で決まる（F → B = 増4度・B → F = 減5度）。
//   黒鍵がからむとき: ♯ とも ♭ とも読めるので、「長・短・完全」になる読み方を選ぶ（C → E♭ = 短3度。D♯ と読むと 増2度）。
//   半音6つ（三全音）は、どう読んでも 増4度か 減5度（どちらも同じ高さ）なので、2つとも返す。
//   戻り値: { semis, exact（白鍵どうし）, main: [{ an, bn, deg, quality, name }]（2つなら三全音）, alt: [同じ半音の数の別の名前（増・減）], others: [その鍵盤を別の読み方で書いたときの名前（音名つき）] }
export function describeKeys(lo, hi) {
  const semis = hi - lo, A = namesOfKey(lo), B = namesOfKey(hi);
  const exact = A.length === 1 && B.length === 1;
  const all = [];
  for (const an of A) for (const bn of B) {
    const d = interval(an, bn), q = intervalQuality(d.deg, semis);
    if (q) all.push({ an, bn, deg: d.deg, quality: q, name: intervalLabel(d.deg, q) });
  }
  const plain = all.filter((c) => c.quality === 'perf' || c.quality === 'maj' || c.quality === 'min');
  const uniq = (list) => list.filter((c, i) => list.findIndex((x) => x.name === c.name) === i);
  const main = exact ? all.slice(0, 1) : plain.length ? [plain[0]] : uniq(all).sort((x, y) => x.deg - y.deg);          // 三全音は、増4度 → 減5度の順
  const alt = namesBySemis(semis).map((n) => n.name).filter((nm) => !main.some((m) => m.name === nm));         // 別の名前（増・減）の一覧。鍵盤で書ける・書けないは問わない
  const others = uniq(all.filter((c) => !main.some((m) => m.name === c.name)));                                   // その鍵盤の、もう1つの読み方で書ける別の名前（音名つき）
  return { semis, exact, main, alt, others };
}
// 音程の表: 度ごとに、減・短（完全）・長・増 の半音の数と名前。root の上の音は、♯・♭ のつけ方も決めてある
export function intervalTable(root = note(0, 0, 4), maxDeg = 8) {
  const rows = [];
  for (let deg = 1; deg <= maxDeg; deg++) {
    const base = baseSemis(deg), perfect = isPerfectDegree(deg);
    const cells = perfect ? [['dim', base - 1], ['perf', base], ['aug', base + 1]] : [['dim', base - 2], ['min', base - 1], ['maj', base], ['aug', base + 1]];
    rows.push({ deg, perfect, cells: cells.filter(([, s]) => s >= 0).map(([quality, semis]) => ({ deg, quality, semis, name: intervalLabel(deg, quality), upper: noteAbove(root, deg, semis) })) });
  }
  return rows;
}

// スケール: 始まりの音 tonic から、pattern（半音の数の列）の順に進む。となりの音名を1つずつ使って、♯・♭ を決める（同じ音名を2回使わない）。
//   戻り値: 始まりの音 + pattern の長さぶん（メジャーなら 8音 = 1オクターブ上の主音まで）
export function buildScale(tonic, pattern = MAJOR) {
  const out = [tonic];
  let cur = tonic, m = midiOf(tonic);
  for (const step of pattern) {
    m += step;
    const l = (cur.l + 1) % 7, o = cur.o + (cur.l === 6 ? 1 : 0);
    cur = note(l, m - (12 * (o + 1) + LETTER_PC[l]), o);
    out.push(cur);
  }
  return out;
}
// スケールの音どうしの距離の列（半音の数）。buildScale の逆
export const stepsOf = (scaleNotes) => scaleNotes.slice(1).map((n, i) => midiOf(n) - midiOf(scaleNotes[i]));
export const patternText = (pattern) => pattern.map(stepChar).join('');

// メジャースケールの、決めた番号（1〜7）の音を、半音下げる（3・6・7 で、同じ主音のナチュラルマイナー = 同主調）。音名は変えず、♭ を足す
export function lowerDegrees(scaleNotes, degrees) {
  const set = new Set(degrees);
  return scaleNotes.map((n, i) => (set.has((i % 7) + 1) ? note(n.l, n.a - 1, n.o) : n));
}
// スケールを、k 番目（1〜7）の音から始めなおす（6番目から = 平行調のナチュラルマイナー）
export function rotate(scaleNotes, k) {
  const seven = scaleNotes.slice(0, 7);
  const out = [];
  for (let i = 0; i < 8; i++) {
    const n = seven[(k - 1 + i) % 7];
    const up = Math.floor((k - 1 + i) / 7);
    out.push(note(n.l, n.a, n.o + up));
  }
  return out;
}

// ---------------------------------------------------------------- コード
// スケールの degree 番目（1〜7）の音の上に、スケールの音を、1つとばし（3度ずつ）に重ねる。size = 3（3和音）か 4（4和音）
export function diatonicChord(tonic, degree, size = 3, pattern = MAJOR) {
  const two = buildScale(tonic, [...pattern, ...pattern]);        // 2オクターブぶん（上に重ねても、足りるように）
  return Array.from({ length: size }, (_, k) => two[degree - 1 + 2 * k]);
}
// ルートからの半音の数（3度・5度・7度）から、名前の後ろにつく記号を決める。分からなければ null
export function chordSuffix(third, fifth, seventh = null) {
  if (seventh === null || seventh === undefined) {
    if (third === 4 && fifth === 7) return '';
    if (third === 3 && fifth === 7) return 'm';
    if (third === 3 && fifth === 6) return 'm(♭5)';
    if (third === 4 && fifth === 8) return 'aug';
    return null;
  }
  if (third === 4 && fifth === 7 && seventh === 11) return 'M7';
  if (third === 4 && fifth === 7 && seventh === 10) return '7';
  if (third === 3 && fifth === 7 && seventh === 10) return 'm7';
  if (third === 3 && fifth === 7 && seventh === 11) return 'mM7';
  if (third === 3 && fifth === 6 && seventh === 10) return 'm7(♭5)';
  if (third === 3 && fifth === 6 && seventh === 9) return 'dim7';
  return null;
}
// コードの音の列（ルートから上へ）→ 3度・5度・7度の半音の数と、名前
export function describeChord(notes, degree = null) {
  const root = notes[0];
  const semis = notes.map((n) => midiOf(n) - midiOf(root));
  const third = semis[1], fifth = semis[2], seventh = notes.length >= 4 ? semis[3] : null;
  const suffix = chordSuffix(third, fifth, seventh);
  return {
    third, fifth, seventh, suffix,
    quality: third === 4 ? 'major' : third === 3 ? 'minor' : 'other',
    symbol: suffix === null ? null : nameOf(root, 'letter') + suffix,
    roman: degree && suffix !== null ? ROMAN[degree - 1] + suffix : null,
  };
}
// 3度・5度・7度の呼び名（半音の数から）
export const thirdWord = (s) => (s === 4 ? '長3度' : s === 3 ? '短3度' : `${s}半音`);
export const fifthWord = (s) => (s === 7 ? '完全5度' : s === 6 ? '減5度' : s === 8 ? '増5度' : `${s}半音`);
export const seventhWord = (s) => (s === 11 ? '長7度' : s === 10 ? '短7度' : s === 9 ? '減7度' : `${s}半音`);

// 和音を、ゲームの音（ルートが C3〜B3・その1オクターブ下にベース）で鳴らすときの MIDI の列。ルートの上に、構成音を、低い順に重ねる
export function voiceForPlay(notes) {
  const rootPc = pcOf(notes[0]);
  const base = 48 + rootPc;                                    // ルート: C3（48）〜 B3（59）
  const out = [base - 12];                                     // ベース（ルートの1オクターブ下）
  let prev = base;
  out.push(base);
  for (const n of notes.slice(1)) {
    let m = base + (((pcOf(n) - rootPc) % 12) + 12) % 12;
    while (m <= prev) m += 12;
    out.push(m); prev = m;
  }
  return out;
}

// ---------------------------------------------------------------- コードの働き（機能）。このゲームの駒の色と同じ分け方（core/chords.js の functionOf）
//   T = トニック（安定・落ち着く・解決感。黄）/ SD = サブドミナント（半安定・浮遊感・次への広がり。青）/ D = ドミナント（不安定・緊張・トニックへの引力。赤）
export const FUNCTION_OF = Object.freeze({
  'Ⅰ': 'T', 'Ⅱm': 'SD', 'Ⅲm': 'T', 'Ⅳ': 'SD', 'Ⅴ': 'D', 'Ⅵm': 'T', 'Ⅶm(♭5)': 'D',
  'ⅠM7': 'T', 'Ⅱm7': 'SD', 'Ⅲm7': 'T', 'ⅣM7': 'SD', 'Ⅴ7': 'D', 'Ⅵm7': 'T', 'Ⅶm7(♭5)': 'D',
});
export const FUNCTION_NAME = Object.freeze({ T: 'トニック', SD: 'サブドミナント', D: 'ドミナント' });

// ---- コードの名前の読み方（2026-12-30 のご指摘: 「Ⅶm♭5」は、読み方を教えないと読めない）----
//   'Ⅶm(♭5)' → 'なな マイナー フラットフィフス'（ご指定の読み方）・'Dm' → 'ディー マイナー'・'ⅣM7' → 'よん メジャーセブンス'。読めない書き方は ''
const ROOT_READ = { 'Ⅰ': 'いち', 'Ⅱ': 'に', 'Ⅲ': 'さん', 'Ⅳ': 'よん', 'Ⅴ': 'ご', 'Ⅵ': 'ろく', 'Ⅶ': 'なな', C: 'シー', D: 'ディー', E: 'イー', F: 'エフ', G: 'ジー', A: 'エー', B: 'ビー' };
const ACC_READ = { '♭': 'フラット', '♯': 'シャープ', '#': 'シャープ' };
// 後ろの記号。長いものから順に比べる（下の sort）。下の駒・自作コード（コードの編集画面が作る名前）に出る書き方を、すべて読む（2026-12-30: 通常の画面でも、読み方を出す）
const SUFFIX_READ = [['7sus2', 'セブンス サスツー'], ['sus47', 'サスフォー セブンス'], ['sus4', 'サスフォー'], ['sus2', 'サスツー'],
  ['mM13', 'マイナー メジャーサーティーンス'], ['mM11', 'マイナー メジャーイレブンス'], ['mM9', 'マイナー メジャーナインス'], ['mM7', 'マイナー メジャーセブンス'],
  ['m6/9', 'マイナー シックスナイン'], ['m13', 'マイナーサーティーンス'], ['m11', 'マイナーイレブンス'], ['m9', 'マイナーナインス'], ['m7', 'マイナーセブンス'], ['m6', 'マイナー シックス'],
  ['M13', 'メジャーサーティーンス'], ['M11', 'メジャーイレブンス'], ['M9', 'メジャーナインス'], ['M7', 'メジャーセブンス'], ['dim7', 'ディミニッシュ セブンス'], ['dim', 'ディミニッシュ'], ['aug', 'オーギュメント'],
  ['add11', 'アドイレブンス'], ['add9', 'アドナインス'], ['6/9', 'シックスナイン'], ['♭13', 'フラットサーティーンス'], ['♯11', 'シャープイレブンス'], ['♭9', 'フラットナインス'], ['♯9', 'シャープナインス'],
  ['♭5', 'フラットフィフス'], ['-5', 'フラットフィフス'], ['♯5', 'シャープフィフス'], ['13', 'サーティーンス'], ['11', 'イレブンス'], ['9', 'ナインス'], ['7', 'セブンス'], ['6', 'シックス'], ['5', 'ファイブ'], ['m', 'マイナー']]
  .sort((a, b) => b[0].length - a[0].length);
const ROOT_RE = /^([♭♯#]?)([Ⅰ-Ⅶ]|[A-G])([♭♯#]?)/;
export function readingOf(name) {
  let rest = String(name || '').replace(/[②-⑨]$/, '');                // 同じ名前の自作コードの、見分けの番号は読まない
  const out = [];
  const root = () => {
    const m = ROOT_RE.exec(rest);
    if (!m) return false;
    out.push((m[1] ? ACC_READ[m[1]] : '') + ROOT_READ[m[2]] + (m[3] ? ACC_READ[m[3]] : ''));
    rest = rest.slice(m[0].length);
    return true;
  };
  if (!root()) return '';
  while (rest) {
    if (/^[(),]/.test(rest)) { rest = rest.slice(1); continue; }
    const t = SUFFIX_READ.find(([k]) => rest.startsWith(k));
    if (t) { out.push(t[1]); rest = rest.slice(t[0].length); continue; }
    if (rest[0] !== '/') return '';                                     // 自分で付けた名前など、読めない書き方
    rest = rest.slice(1); out.push('オン');
    if (!root() || rest) return '';
  }
  return out.join(' ');
}

// 度数の名前（このゲームの駒の書き方）から、C メジャーの中での和音の音を作る（コード進行の章の、聴く・ならべる用）。
//   'Ⅰ' 'Ⅱm' 'Ⅲm' 'Ⅳ' 'Ⅴ' 'Ⅵm' 'Ⅶm(♭5)' と、4和音の 'ⅠM7' 'Ⅱm7' 'Ⅲm7' 'ⅣM7' 'Ⅴ7' 'Ⅵm7' 'Ⅶm7(♭5)'
export const DIATONIC_TRIADS = ['Ⅰ', 'Ⅱm', 'Ⅲm', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅶm(♭5)'];
export const DIATONIC_SEVENTHS = ['ⅠM7', 'Ⅱm7', 'Ⅲm7', 'ⅣM7', 'Ⅴ7', 'Ⅵm7', 'Ⅶm7(♭5)'];
const C4 = note(0, 0, 4);
export function diatonicByName(name, tonic = C4) {
  let i = DIATONIC_TRIADS.indexOf(name), size = 3;
  if (i < 0) { i = DIATONIC_SEVENTHS.indexOf(name); size = 4; }
  if (i < 0) return null;
  const notes = diatonicChord(tonic, i + 1, size);
  return { name, degree: i + 1, size, notes, ...describeChord(notes, i + 1) };
}
