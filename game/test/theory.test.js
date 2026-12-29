// 「音楽理論の基礎」のテスト（2026-12-04）。音の計算（core/theory.js）が、理論どおりか・中身（game/theory_course.js）が、計算と食いちがわないか。
//   ・音名の3つの言い方・度の数え方・全音と半音
//   ・スケールを、正しい音名で組み立てる（G メジャーの 7番目は ファ♯・F メジャーの 4番目は シ♭ など）・同主調・平行調
//   ・ダイアトニックコード（3和音・4和音）の名前・3度・5度・7度の半音の数
//   ・クイズの答えが、計算と合う・図の鍵盤に、使う音がおさまる・文の長さ・用語
import {
  parseNote, midiOf, nameOf, namesOfKey, whiteNote, isBlack, interval, stepWord, buildScale, stepsOf, MAJOR, NATURAL_MINOR,
  lowerDegrees, rotate, diatonicChord, chordSuffix, describeChord, voiceForPlay, diatonicByName, DIATONIC_TRIADS, DIATONIC_SEVENTHS, note, pcOf,
  intervalQuality, intervalName, namesBySemis, noteAbove, describeInterval, describeKeys, intervalTable, FUNCTION_OF, FUNCTION_NAME,
} from '../js/core/theory.js';
import { readingOf } from '../js/core/theory.js';
import { ChordTable } from '../js/core/chords.js';
import { CHAPTERS, CARD_COUNT, taskCount, hasDoTask } from '../js/game/theory_course.js';
import { WIDGET_KINDS, buildWidgets, progSteps, TEMPO, FN_INFO } from '../js/ui/theorywidgets.js';
import { GLOSSARY, splitRich } from '../js/game/glossary.js';
import { splitSentences } from '../js/ui/sentences.js';

export async function run(t) {
  const P = parseNote;
  const names = (ns, sys = 'solfa') => ns.map((n) => nameOf(n, sys)).join(' ');

  // ============ 音名 ============
  t.eq('音名: ドレミ（イタリア語）', names('C4 D4 E4 F4 G4 A4 B4'.split(' ').map(P)), 'ド レ ミ ファ ソ ラ シ');
  t.eq('音名: CDE（英語）', names('C4 D4 E4 F4 G4 A4 B4'.split(' ').map(P), 'letter'), 'C D E F G A B');
  t.eq('音名: ハニホ（日本語）', names('C4 D4 E4 F4 G4 A4 B4'.split(' ').map(P), 'iroha'), 'ハ ニ ホ ヘ ト イ ロ');
  t.eq('♯・♭ の名前（嬰 = ♯・変 = ♭）', [nameOf(P('F#4')), nameOf(P('F#4'), 'letter'), nameOf(P('F#4'), 'iroha'), nameOf(P('Bb4')), nameOf(P('Bb4'), 'letter'), nameOf(P('Bb4'), 'iroha')], ['ファ♯', 'F♯', '嬰ヘ', 'シ♭', 'B♭', '変ロ']);
  t.eq('MIDI: C4 = 60・A4 = 69・B♭4 = 70・F♯4 = 66', [midiOf(P('C4')), midiOf(P('A4')), midiOf(P('Bb4')), midiOf(P('F#4'))], [60, 69, 70, 66]);
  t.eq('黒鍵には、2つの名前（下の白鍵の ♯・上の白鍵の ♭）', namesOfKey(61).map((n) => nameOf(n)), ['ド♯', 'レ♭']);
  t.eq('白鍵は、名前1つ・黒鍵は、白鍵の名前を持たない', [namesOfKey(64).length, whiteNote(61), isBlack(66), isBlack(65)], [1, null, true, false]);

  // ============ 音程（度）============
  const iv = (a, b) => interval(P(a), P(b));
  t.eq('度: ド → ソ = 5度（4つ離れて + 1）・半音7つ', [iv('C4', 'G4').deg, iv('C4', 'G4').steps, iv('C4', 'G4').semis], [5, 4, 7]);
  t.eq('度: 同じ音 = 1度（0度ではない）', iv('E4', 'E4').deg, 1);
  t.eq('度: レ → ファ = 3度・ド → ミ = 3度・ド → 上のド = 8度', [iv('D4', 'F4').deg, iv('C4', 'E4').deg, iv('C4', 'C5').deg], [3, 3, 8]);
  t.eq('度: シ → 上のド は 2度（オクターブをまたいでも）', [iv('B3', 'C4').deg, iv('B3', 'C4').semis], [2, 1]);
  t.eq('全音・半音: ミ → ファ・シ → ド は半音・ファ → ソ は全音', [stepWord(iv('E4', 'F4').semis), stepWord(iv('B4', 'C5').semis), stepWord(iv('F4', 'G4').semis), stepWord(4)], ['半音', '半音', '全音', null]);
  {
    // 白鍵どうしの 2度は、全音か半音のどちらか。半音は ミ → ファ と シ → ド だけ
    const halves = [];
    for (let m = 60; m < 72; m++) { const a = whiteNote(m); if (!a) continue; let k = m + 1; while (!whiteNote(k)) k++; const d = interval(a, whiteNote(k)); if (d.deg !== 2 || (d.semis !== 1 && d.semis !== 2)) halves.push('x'); if (d.semis === 1) halves.push(nameOf(a)); }
    t.eq('白鍵どうしの 2度: 半音は ミ → ファ・シ → ド の2つだけ（ほかは全音）', halves, ['ミ', 'シ']);
  }

  // ============ スケール ============
  const sc = (s, pat = MAJOR) => buildScale(P(s), pat);
  t.eq('C メジャースケール = ドレミファソラシド', names(sc('C4')), 'ド レ ミ ファ ソ ラ シ ド');
  t.eq('メジャースケールの並び = 全全半全全全半', stepsOf(sc('C4')), [2, 2, 1, 2, 2, 2, 1]);
  t.eq('G メジャー: 7番目は ファ♯（ソ♭ ではない）', names(sc('G4')), 'ソ ラ シ ド レ ミ ファ♯ ソ');
  t.eq('F メジャー: 4番目は シ♭（ラ♯ ではない）', names(sc('F4')), 'ファ ソ ラ シ♭ ド レ ミ ファ');
  t.eq('D メジャー: ファ♯・ド♯', names(sc('D4'), 'letter'), 'D E F♯ G A B C♯ D');
  t.eq('A メジャー: ド♯・ファ♯・ソ♯', names(sc('A4'), 'letter'), 'A B C♯ D E F♯ G♯ A');
  t.eq('B♭ メジャー: シ♭・ミ♭', names(sc('Bb4'), 'letter'), 'B♭ C D E♭ F G A B♭');
  {
    // どの音から始めても: 7つの音名を1回ずつ使う・並びはいつも全全半全全全半・最後は1オクターブ上
    let bad = 0;
    for (const s of ['C4', 'G4', 'D4', 'A4', 'E4', 'B4', 'F#4', 'F4', 'Bb4', 'Eb4', 'Ab4', 'Db4']) {
      const x = sc(s), letters = new Set(x.slice(0, 7).map((n) => n.l));
      if (letters.size !== 7 || JSON.stringify(stepsOf(x)) !== JSON.stringify([...MAJOR]) || midiOf(x[7]) - midiOf(x[0]) !== 12 || x.some((n) => Math.abs(n.a) > 1)) bad++;
    }
    t.eq('12の音から始めたメジャースケール: 音名を1回ずつ・並びは同じ・♯♭ は1つまで', bad, 0);
  }
  t.eq('A ナチュラルマイナー = ラから白鍵だけ・全半全全半全全', [names(sc('A4', NATURAL_MINOR)), stepsOf(sc('A4', NATURAL_MINOR))], ['ラ シ ド レ ミ ファ ソ ラ', [2, 1, 2, 2, 1, 2, 2]]);
  t.eq('C ナチュラルマイナー: ミ♭・ラ♭・シ♭', names(sc('C4', NATURAL_MINOR)), 'ド レ ミ♭ ファ ソ ラ♭ シ♭ ド');
  t.eq('同主調: C メジャーの 3・6・7番目を半音下げる = C ナチュラルマイナー（音名も同じ）', names(lowerDegrees(sc('C4'), [3, 6, 7])), names(sc('C4', NATURAL_MINOR)));
  t.eq('同主調: 3番目だけ下げると、まだマイナースケールではない', JSON.stringify(stepsOf(lowerDegrees(sc('C4'), [3]))) === JSON.stringify([...NATURAL_MINOR]), false);
  t.eq('平行調: C メジャーを 6番目（ラ）から = A ナチュラルマイナー（同じ白鍵）', [names(rotate(sc('C4'), 6)), stepsOf(rotate(sc('C4'), 6))], ['ラ シ ド レ ミ ファ ソ ラ', [2, 1, 2, 2, 1, 2, 2]]);
  t.eq('平行調: G メジャーの 6番目から = E マイナー（ファ♯ を含む）', names(rotate(sc('G4'), 6)), 'ミ ファ♯ ソ ラ シ ド レ ミ');

  // ============ コード ============
  const tri = DIATONIC_TRIADS.map((n) => diatonicByName(n));
  t.eq('3和音のダイアトニックコード（C メジャー）: C Dm Em F G Am Bm(♭5)', tri.map((c) => c.symbol), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bm(♭5)']);
  t.eq('度数の名前: Ⅰ Ⅱm Ⅲm Ⅳ Ⅴ Ⅵm Ⅶm(♭5)（名前の表と、計算が同じ）', tri.map((c) => c.roman), DIATONIC_TRIADS);
  t.eq('3度の半音: メジャー = 4（Ⅰ・Ⅳ・Ⅴ）・マイナー = 3', tri.map((c) => c.third), [4, 3, 3, 4, 4, 3, 3]);
  t.eq('5度の半音: ほとんど 7（完全5度）・Ⅶ だけ 6（減5度）', tri.map((c) => c.fifth), [7, 7, 7, 7, 7, 7, 6]);
  t.eq('メジャーコードは Ⅰ・Ⅳ・Ⅴ の3つ', tri.filter((c) => c.quality === 'major').map((c) => c.name), ['Ⅰ', 'Ⅳ', 'Ⅴ']);
  const sev = DIATONIC_SEVENTHS.map((n) => diatonicByName(n));
  t.eq('4和音のダイアトニックコード: CM7 Dm7 Em7 FM7 G7 Am7 Bm7(♭5)', sev.map((c) => c.symbol), ['CM7', 'Dm7', 'Em7', 'FM7', 'G7', 'Am7', 'Bm7(♭5)']);
  t.eq('度数の名前（4和音）: 名前の表と、計算が同じ', sev.map((c) => c.roman), DIATONIC_SEVENTHS);
  t.eq('7度の半音: M7 = 11（Ⅰ・Ⅳ）・7 = 10（ほか）', sev.map((c) => c.seventh), [11, 10, 10, 11, 10, 10, 10]);
  t.eq('M7 は Ⅰ と Ⅳ・7（セブンス）は Ⅴ だけ', [sev.filter((c) => c.suffix === 'M7').map((c) => c.name), sev.filter((c) => c.suffix === '7').map((c) => c.name)], [['ⅠM7', 'ⅣM7'], ['Ⅴ7']]);
  t.eq('4種類の名前: 3度（4/3）× 7度（11/10）', [chordSuffix(4, 7, 11), chordSuffix(4, 7, 10), chordSuffix(3, 7, 10), chordSuffix(3, 7, 11)], ['M7', '7', 'm7', 'mM7']);
  t.eq('3度を半音下げる: C（ド・ミ・ソ）→ Cm（ド・ミ♭・ソ）', describeChord([P('C4'), note(2, -1, 4), P('G4')]).symbol, 'Cm');
  t.eq('3和音は 3度ずつ: Ⅱ = レ・ファ・ラ（1つとばし）', names(diatonicChord(P('C4'), 2, 3)), 'レ ファ ラ');
  t.eq('4和音は 3度ずつ: Ⅶ = シ・レ・ファ・ラ', names(diatonicChord(P('C4'), 7, 4)), 'シ レ ファ ラ');
  {
    let bad = 0;
    for (const c of [...tri, ...sev]) {
      const v = voiceForPlay(c.notes);
      const pcs = new Set(v.map((m) => ((m % 12) + 12) % 12));
      if (v[1] < 48 || v[1] > 59 || v[0] !== v[1] - 12 || v.some((m, i) => i > 0 && m <= v[i - 1]) || c.notes.some((n) => !pcs.has(pcOf(n)))) bad++;
    }
    t.eq('鳴らす音: ルートは C3〜B3・ベースはその1オクターブ下・低い順・構成音がそろう', bad, 0);
  }

  // ============ 中身 ============
  t.eq('7つの章（章の名前は、ご指定のとおり。2026-12-04 の2回目。2026-12-07 に「コードの働き」を、第5章と「コード進行とは」の間に足した）', CHAPTERS.map((c) => c.title), ['音名と音程', 'スケールとインターバル', '色々なスケール', 'ダイアトニックコード（トライアド）', 'ダイアトニックコード（4和音）', 'コードの働き', 'コード進行とは']);
  t.eq('章の番号は、並びの順（第1章〜第7章）・id は、以前の保存のために、そのまま（c6 = コード進行とは）', [CHAPTERS.map((c) => c.no), CHAPTERS.map((c) => c.id)], [[1, 2, 3, 4, 5, 6, 7], ['c1', 'c2', 'c3', 'c4', 'c5', 'cfn', 'c6']]);
  t.ok('1枚の id は、全部違う・全部で 30枚以上', new Set(CHAPTERS.flatMap((c) => c.cards.map((x) => x.id))).size === CARD_COUNT && CARD_COUNT >= 30);
  t.ok('どの章も、最後の1枚が「まとめ」（箇条書き 3〜5。「（発展）」の行は、とばせる1枚のまとめなので数えない）', CHAPTERS.every((c) => { const l = c.cards[c.cards.length - 1], n = l.summary ? l.summary.filter((x) => !x.startsWith('（発展）')).length : 0; return n >= 3 && n <= 5 && c.cards.slice(0, -1).every((x) => !x.summary); }));
  const sum = (id) => CHAPTERS.find((c) => c.id === id).cards.slice(-1)[0].summary.join(' ');
  t.ok('まとめ ①: 3つの言い方・音程・度の数え方（始めの音を 1 として）・全音と半音', /ドレミ・CDE・ハニホ/.test(sum('c1')) && /音程/.test(sum('c1')) && /始めの音を 1 として/.test(sum('c1')) && /C → E は 3度/.test(sum('c1')) && /半音/.test(sum('c1')) && /全音/.test(sum('c1')));
  t.ok('まとめ ②: インターバル・スケール・全全半全全全半・固定ドと移動ド', /インターバル/.test(sum('c2')) && /全・全・半・全・全・全・半/.test(sum('c2')) && /固定ド/.test(sum('c2')) && /移動ド/.test(sum('c2')));
  t.ok('まとめ ③: 全半全全半全全・3・6・7番目・同主調・6番目・平行調', /全・半・全・全・半・全・全/.test(sum('c3')) && /3・6・7番目/.test(sum('c3')) && /同主調/.test(sum('c3')) && /6番目/.test(sum('c3')) && /平行調/.test(sum('c3')));
  t.ok('まとめ ④: 1つ飛ばしで3つ・1・4・5番目はメジャー、2・3・6番目はマイナー、7番目は特別・半音4つか3つか（2026-12-30 のご指摘: 率直で分かりやすく）', /1つ飛ばしで3つ重ねる/.test(sum('c4')) && /1・4・5番目（Ⅰ・Ⅳ・Ⅴ）はメジャーコード/.test(sum('c4')) && /2・3・6番目（Ⅱm・Ⅲm・Ⅵm）はマイナーコード/.test(sum('c4')) && /7番目だけは特別/.test(sum('c4')) && /半音4つか3つか/.test(sum('c4')));
  t.ok('まとめ ⑤: 3度ずつ3つ・半音10か11か・4種類', /3度ずつ3つ/.test(sum('c5')) && /半音10か11か/.test(sum('c5')) && /M7・7・m7・mM7/.test(sum('c5')));
  t.ok('まとめ ⑦（コード進行とは）: 組み合わせや順番・よく出てくる形・タイミング', /順番/.test(sum('c6')) && /よく出てくる形/.test(sum('c6')) && /タイミング/.test(sum('c6')));
  t.ok('最後の章の最後の1枚から、チュートリアルへ（finale）', CHAPTERS[CHAPTERS.length - 1].cards.slice(-1)[0].finale === true && CHAPTERS.slice(0, -1).every((c) => !c.cards.slice(-1)[0].finale));
  t.ok('まとめ ⑥（コードの働き）: 3つの働き・解決・仲間（トニック・サブドミナント・ドミナント）・代理コード', /トニック/.test(sum('cfn')) && /サブドミナント/.test(sum('cfn')) && /ドミナント/.test(sum('cfn')) && /解決/.test(sum('cfn')) && /代理コード/.test(sum('cfn')));
  t.ok('まとめ ①（音程の名前）: 完全・長・短・増・減', /完全/.test(sum('c1')) && /長/.test(sum('c1')) && /短/.test(sum('c1')) && /増/.test(sum('c1')) && /減/.test(sum('c1')));

  const allCards = CHAPTERS.flatMap((c) => c.cards);
  const arts = (card) => (card.art ? (Array.isArray(card.art) ? card.art : [card.art]) : []);
  t.ok('図の種類は、どれも、作れるもの', allCards.every((c) => arts(c).every((a) => WIDGET_KINDS.includes(a.kind))));
  t.ok('まとめのほかは、どの1枚にも、図がある', allCards.every((c) => c.summary || arts(c).length >= 1));
  t.ok('まとめのほかの1枚は、どれも、やってみる課題か、さわれる鍵盤がある', allCards.every((c) => c.summary || taskCount(c) > 0 || arts(c).some((a) => ['keys', 'interval', 'chordlist'].includes(a.kind))));
  // 文の長さ・読点（読みやすく。読点が多いと、読みにくい）
  for (const c of allCards) {
    if (c.text) t.ok(`${c.id}: 文は 220字まで・読点は 6つまで`, c.text.length <= 220 && (c.text.match(/、/g) || []).length <= 6);
    t.ok(`${c.id}: ※は 3つまで（用語集の id か、90字までの文）`, !c.notes || (c.notes.length <= 3 && c.notes.every((n) => GLOSSARY[n] || (n.length >= 6 && n.length <= 90))));
  }
  // 『』の言葉: 用語集にあれば、青い下線。文字は、変わらない
  {
    let bad = 0, linked = 0;
    for (const c of allCards) for (const tx of [c.text || '', ...(c.summary || [])]) {
      const parts = splitRich(tx);
      if (parts.map((x) => (x.bracket ? `『${x.text}』` : x.text)).join('') !== tx) bad++;
      linked += parts.filter((x) => x.type === 'term').length;
    }
    t.eq('用語に分けても、文は変わらない', bad, 0);
    t.ok('新しい用語（音名・音程・スケール・同主調・平行調・移動ド・固定ド・ダイアトニックコード など）が、用語集にある', ['notename', 'interval', 'intervalpat', 'majorscale', 'minorscale', 'parallelkey', 'relativekey', 'movabledo', 'fixeddo', 'diatonic', 'triad', 'tetrad', 'majorchord', 'minorchord', 'dim5', 'm3M3', 'm7M7', 'sharpflat'].every((id) => GLOSSARY[id]) && linked > 40);
  }
  // クイズ: 選びが2つ以上・答えが範囲の中・選びがかぶらない。答えが、計算と合う
  {
    let bad = 0;
    const quiz = (id) => arts(allCards.find((c) => c.id === id)).find((a) => a.kind === 'quiz').items;
    for (const c of allCards) for (const a of arts(c)) if (a.kind === 'quiz') for (const it of a.items) {
      if (it.options.length < 2 || !(it.answer >= 0 && it.answer < it.options.length) || new Set(it.options).size !== it.options.length || !it.ok || !it.ng) bad++;
    }
    t.eq('クイズの形（選び・答え・正解の説明・間違いのヒント）', bad, 0);
    const ans = (id, i) => { const it = quiz(id)[i]; return it.options[it.answer]; };
    t.eq('クイズの答え ①: ソ = G・B = シ・イ = A（計算と同じ）', [ans('c1-2', 0), ans('c1-2', 1), ans('c1-2', 2)], [nameOf(P('G4'), 'letter'), nameOf(P('B4')), nameOf(P('A4'), 'letter')]);
    t.eq('クイズの答え ①: ド → ソ・レ → ファ・ミ → ミ の度', [ans('c1-4', 0), ans('c1-4', 1), ans('c1-4', 2)], [`${iv('C4', 'G4').deg}度`, `${iv('D4', 'F4').deg}度`, `${iv('E4', 'E4').deg}度`]);
    t.eq('クイズの答え ①: ミ → ファ・ファ → ソ・シ → ド', [ans('c1-5', 0), ans('c1-5', 1), ans('c1-5', 2)], [stepWord(iv('E4', 'F4').semis), stepWord(iv('F4', 'G4').semis), stepWord(iv('B4', 'C5').semis)]);
    t.eq('クイズの答え ④: Em の 3度・F の種類・Bm(♭5) の 5度', [ans('c4-3', 0), ans('c4-3', 1), ans('c4-5', 0)], [`${diatonicByName('Ⅲm').third}つ`, diatonicByName('Ⅳ').quality === 'major' ? 'メジャーコード' : 'マイナーコード', `${diatonicByName('Ⅶm(♭5)').fifth}つ`]);
    t.eq('クイズの答え ④: Ⅴ と Ⅱ のコード', [ans('c4-11', 0), ans('c4-11', 1)], [diatonicByName('Ⅴ').symbol, diatonicByName('Ⅱm').symbol]);
    t.eq('クイズの答え ⑤: FM7 の 7度・Am7 の 7度・Ⅱ Ⅴ Ⅳ の4和音', [ans('c5-2', 0), ans('c5-2', 1).startsWith(diatonicByName('Ⅵm7').seventh === 10 ? '7（' : 'M7（'), ans('c5-4', 0), ans('c5-4', 1), ans('c5-4', 2)], [String(diatonicByName('ⅣM7').seventh), true, 'Ⅱm7', 'Ⅴ7', 'ⅣM7']);
  }
  // 図: 使う音が、鍵盤の中におさまる（組み立て・コード）
  {
    let bad = 0;
    for (const c of allCards) for (const a of arts(c)) {
      const lo = a.from ? midiOf(P(a.from)) : null, hi = a.to ? midiOf(P(a.to)) : null;
      const inside = (m) => lo === null || (m >= lo && m <= hi);
      if (a.from && (isBlack(lo) || isBlack(hi))) bad++;                                        // 両はしは白鍵
      if (a.kind === 'build') for (const n of buildScale(P(a.tonic), a.pattern === 'minor' ? NATURAL_MINOR : MAJOR)) if (!inside(midiOf(n))) bad++;
      if (a.kind === 'scale') for (const s of a.scales) for (const n of buildScale(P(s.tonic), s.pattern === 'minor' ? NATURAL_MINOR : MAJOR)) if (!inside(midiOf(n))) bad++;
      if (a.kind === 'chord') for (const ch of a.chords) for (const n of ch.notes) if (!inside(midiOf(P(n)))) bad++;
      if (a.kind === 'keys' && a.targets) for (const tg of a.targets) if (!inside(midiOf(P(tg.key))) || !isBlack(midiOf(P(tg.key)))) bad++;
      if (a.kind === 'prog') for (const it of a.items) { if (it.cells[0] === '→' || it.cells.some((n) => n !== '→' && !diatonicByName(n))) bad++; }
      if (a.kind === 'compose') for (const n of a.palette) if (n !== '→' && !diatonicByName(n)) bad++;
    }
    t.eq('図の音が、鍵盤の中におさまる・コード進行の名前が、ダイアトニックコード', bad, 0);
  }
  t.eq('コードの聴き比べの名前が、計算と同じ（C・Dm / CM7・G7）', [arts(allCards.find((c) => c.id === 'c4-3'))[0].chords.map((x) => describeChord(x.notes.map(P)).symbol), arts(allCards.find((c) => c.id === 'c5-2'))[0].chords.map((x) => describeChord(x.notes.map(P)).symbol)], [['C', 'Dm'], ['CM7', 'G7']]);
  t.eq('順番の聴き比べ（⑥）: 2つ目は、ご指定の Ⅳ → Ⅴ → Ⅵm → Ⅲm（シリアスな響きでループする）', arts(allCards.find((c) => c.id === 'c6-2'))[0].items.map((it) => [it.cells.join(' '), it.note]), [['Ⅰ Ⅴ Ⅵm Ⅳ', '明るさと切なさが、交互に来る'], ['Ⅳ Ⅴ Ⅵm Ⅲm', 'シリアスな響きでループする'], ['Ⅵm Ⅳ Ⅴ Ⅰ', '切なく始まって、明るく着く']]);
  await round24(t, { P, allCards, arts });
  await round26(t, { P, allCards, arts });
  round47(t, { allCards, arts });
}

// ============ 2026-12-04 の2回目のご指摘（英語の音名・始まりの音から組み立てる・押した音を消さない・ばらして聴く音・「→」・課題の数え方）============
async function round24(t, { P, allCards, arts }) {
  // 英語の音名: 第1章の「音名の3つの言い方」（ことわり書き）から先は、ドレミを使わない（移動ド・固定ドの1枚と、まとめの「ドレミ・CDE・ハニホ」を除く）
  const SOLFA_TOKEN = /(^|[\s・（「、。→＝])(ド|レ|ミ|ファ|ソ|ラ|シ)(♯|♭)?(?=[\s・）」、。→＝]|$)/;
  const texts = (c) => [c.title, c.text, c.notice, ...(c.notes || []), ...(c.summary || []), ...arts(c).flatMap((a) => [a.label, a.done, ...(a.chords || []).map((x) => x.label), ...(a.scales || []).map((x) => x.label), ...(a.targets || []).map((x) => x.prompt), ...(a.items || []).flatMap((it) => [it.q, it.ok, it.ng, it.label, it.note, ...(it.options || [])])])].filter((x) => typeof x === 'string');
  const order = allCards.map((c) => c.id);
  const after = order.slice(order.indexOf('c1-2') + 1).filter((id) => id !== 'c2-6' && id !== 'c2-7');                       // 移動ド・固定ドの1枚と、そのまとめ（「ド」と呼ぶこと自体が中身）
  const bad = after.filter((id) => texts(allCards.find((c) => c.id === id)).some((x) => SOLFA_TOKEN.test(x)));
  t.eq('「音名の3つの言い方」から先の文は、英語の音名（ドレミは、移動ド・固定ドの1枚だけ）', bad, []);
  const c12 = allCards.find((c) => c.id === 'c1-2');
  t.ok('「音名の3つの言い方」に、ここから先は英語の音名で書く、のことわり書き', !!c12.notice && /英語/.test(c12.notice) && /C・D・E・F・G・A・B/.test(c12.notice));
  t.ok('問題の文は、それだけで意味が通る（「Ⅴ のコードは？」に「C メジャーキーのダイアトニックコードで」がつく）', ['c4-11', 'c5-4'].every((id) => arts(allCards.find((c) => c.id === id)).find((a) => a.kind === 'quiz').items.every((it) => /C メジャーキーのダイアトニックコードで/.test(it.q))));
  // 課題の数え方: やってみる課題（クイズなど）がある1枚は、それだけを数える（聴く図は、数えない）
  const tc = (id) => taskCount(allCards.find((c) => c.id === id));
  t.eq('課題の数: クイズのある1枚は 1（聴く図は数えない）・聴くだけの1枚は 1・何もない1枚は 0', [tc('c2-6'), tc('c3-5'), tc('c4-3'), tc('c4-5'), tc('c5-2'), tc('c2-1'), tc('c6-2'), tc('c1-3'), tc('c1-7')], [1, 1, 1, 1, 1, 1, 1, 0, 0]);
  t.ok('やってみる課題の判定（クイズ・組み立て・「○○ を押してみよう」はある / 聴くだけの1枚はない）', hasDoTask(allCards.find((c) => c.id === 'c2-6')) && hasDoTask(allCards.find((c) => c.id === 'c2-2')) && hasDoTask(allCards.find((c) => c.id === 'c1-6')) && !hasDoTask(allCards.find((c) => c.id === 'c6-2')));
  // 「→」は、前のコードを、もう一度鳴らす（のばさない）。空きは休み
  {
    const st = progSteps(['Ⅰ', '→', 'Ⅳ', null, '→']);
    t.ok('「→」のマス: 前と同じコードの音を、もう一度鳴らす（1マスずつ・のばさない）', JSON.stringify(st[1].notes) === JSON.stringify(st[0].notes) && st[0].notes.length >= 3 && st.every((x) => x.dur < x.next));
    t.ok('空きのマスは休み・空きの後の「→」も休み（前のコードが鳴っていない）', st[3].notes.length === 0 && st[4].notes.length === 0 && st[2].notes.length >= 3);
  }
  // 図を、にせの ctx で動かす（音を鳴らした記録をとる）
  const fake = () => {
    const log = { play: [], seq: [], stop: 0, done: 0 };
    const ctx = { table: null, rich: (s) => [s], log: () => {}, play: (n, o) => { log.play.push([...n]); return true; }, seq: (steps, o = {}) => { log.seq.push(steps.map((x) => x.notes)); log.keep = !!o.keep; if (!o.keep) log.stop++; return 1; }, stopSeq: () => { log.stop++; }, seqActive: () => false, task: () => () => { log.done++; } };
    return { ctx, log };
  };
  const mount = (spec, ctx) => { const el = buildWidgets(spec, ctx); document.body.append(el); return el; };
  const key = (el, m) => el.querySelector(`.tk-key[data-midi="${m}"]`).click();
  {
    // 組み立て: 始まりの音（C）から押す。最後の C を押しても、その音が鳴るだけ（完成の音で上書きしない）
    const { ctx, log } = fake();
    const el = mount({ kind: 'build', tonic: 'C4', pattern: 'major', from: 'A3', to: 'D5' }, ctx);
    const read = () => el.querySelector('.tk-read').textContent;
    t.ok('組み立て: はじめは、始まりの音 C を押す案内', /始まりの音 C/.test(read()) && !el.querySelector('.tk-key.on'));
    key(el, 62);
    t.ok('組み立て: 始まりの音でない鍵盤（D）は、違うと出る', /始まりの音は C/.test(read()) && log.done === 0);
    for (const m of [60, 62, 64, 65, 67, 69, 71]) key(el, m);
    const seqBefore = log.seq.length, stopBefore = log.stop;
    key(el, 72);
    t.ok('組み立て: 最後の C を押すと、その C が鳴る・自動で全体を鳴らし直さない（音を止めない）', JSON.stringify(log.play[log.play.length - 1]) === '[72]' && log.seq.length === seqBefore && log.stop === stopBefore);
    t.ok('組み立て: 8つ押すと、できた（課題 ✓）・「できたスケールを聴く」が出る', log.done === 1 && el.querySelector('.tw-build').classList.contains('is-done') && el.querySelector('.tb-listen').style.visibility !== 'hidden');
    el.remove();
  }
  {
    // 音程: 2つ目に押した鍵盤も、そのまま鳴る（あとから別の音を鳴らさない）
    const { ctx, log } = fake();
    const el = mount({ kind: 'interval', mode: 'plain', from: 'C4', to: 'C5' }, ctx);
    key(el, 60); key(el, 67);
    t.ok('音程: 2つ目の鍵盤（G）も、押したときに鳴る・そのあと2つを同時に（押した音は止めない）', JSON.stringify(log.play) === '[[60],[67]]' && JSON.stringify(log.seq) === '[[[],[60,67]]]' && log.stop === 0 && log.keep === true);
    el.querySelector('.th-btn.play').click();
    t.ok('音程: 「2つの音を聴く」で、低い音 → 高い音 → 一緒に', JSON.stringify(log.seq[1]) === '[[60],[67],[60,67]]');
    el.remove();
  }
  {
    // コード: 鳴らす音は、鍵盤に出している音そのもの（C = C4・E4・G4。ベースや、オクターブ下の音を足さない）。ばらして聴くも同じ音
    const { ctx, log } = fake();
    const el = mount({ kind: 'chord', chords: [{ notes: ['C4', 'E4', 'G4'], label: 'C' }, { notes: ['G4', 'B4', 'D5', 'F5'], label: 'G7' }], from: 'C4', to: 'G5', listen: true }, ctx);
    el.querySelectorAll('.th-btn.play')[0].click();
    t.eq('コード: C は C4・E4・G4 だけ（鍵盤と同じ高さ）', log.play[log.play.length - 1], [60, 64, 67]);
    el.querySelector('.th-arp').click();
    t.eq('コード: ばらして聴く: C4 → E4 → G4 の後、3つを同時に（余計な音なし）', log.seq[log.seq.length - 1], [[60], [64], [67], [60, 64, 67]]);
    el.querySelectorAll('.th-btn.play')[1].click(); el.querySelector('.th-arp').click();
    t.eq('コード: G7 をばらすと G4 → B4 → D5 → F5 → 4つ同時', log.seq[log.seq.length - 1], [[67], [71], [74], [77], [67, 71, 74, 77]]);
    el.remove();
  }
  {
    // ダイアトニックコード（Ⅰ〜Ⅶ）: Ⅱ を押すと Dm（D4・F4・A4）。ばらして聴くも同じ
    const { ctx, log } = fake();
    const el = mount({ kind: 'chords', size: 4, tonic: 'C4' }, ctx);
    el.querySelector('.tc-pad[data-deg="1"]').click();
    t.eq('Ⅰ〜Ⅶ: ⅠM7 は C4・E4・G4・B4', log.play[log.play.length - 1], [60, 64, 67, 71]);
    el.querySelector('.th-arp').click();
    t.eq('Ⅰ〜Ⅶ: ばらして聴く（ⅠM7）も、同じ4つの音 → 同時に', log.seq[log.seq.length - 1], [[60], [64], [67], [71], [60, 64, 67, 71]]);
    t.ok('Ⅰ〜Ⅶ: 押すと、その駒（ⅠM7）が、コードの名前の真上に出る', !!el.querySelector('.tc-pzname .pz[data-chord="ⅠM7"] + .tc-name'));
    el.remove();
  }
}


// ============ 2026-12-07: 音程の名前（長・短・完全・増・減）・音程の表・コードの働き・自動演奏の速さ・階段の図 ============
async function round26(t, { P, allCards, arts }) {
  const nmL = (n) => nameOf(n, 'letter');
  const names = (ns, sys = 'solfa') => ns.map((n) => nameOf(n, sys)).join(' ');
  const std = ['完全1度', '短2度', '長2度', '短3度', '長3度', '完全4度', null, '完全5度', '短6度', '長6度', '短7度', '長7度', '完全8度'];
  const dn = intervalName;
  // ---- 名前の決まり（度 + 半音の数）----
  t.eq('基準: 1度 0・4度 5・5度 7・8度 12 = 完全 / 2度 2・3度 4・6度 9・7度 11 = 長', [dn(1, 0), dn(2, 2), dn(3, 4), dn(4, 5), dn(5, 7), dn(6, 9), dn(7, 11), dn(8, 12)], ['完全1度', '長2度', '長3度', '完全4度', '完全5度', '長6度', '長7度', '完全8度']);
  t.eq('短 = 長より半音1つ狭い（2・3・6・7度）', [dn(2, 1), dn(3, 3), dn(6, 8), dn(7, 10)], ['短2度', '短3度', '短6度', '短7度']);
  t.eq('増 = 完全・長より半音1つ広い', [dn(1, 1), dn(2, 3), dn(3, 5), dn(4, 6), dn(5, 8), dn(6, 10), dn(7, 12)], ['増1度', '増2度', '増3度', '増4度', '増5度', '増6度', '増7度']);
  t.eq('減 = 完全・短より半音1つ狭い（2・3・6・7度の減は、長より 2つ狭い）', [dn(2, 0), dn(3, 2), dn(4, 4), dn(5, 6), dn(6, 7), dn(7, 9), dn(8, 11)], ['減2度', '減3度', '減4度', '減5度', '減6度', '減7度', '減8度']);
  t.eq('完全の度（1・4・5・8）に 長・短はない・長短の度（2・3・6・7）に 完全はない・二重の増減や下がる音程は名前なし', [intervalQuality(5, 7), intervalQuality(5, 6), intervalQuality(3, 7), intervalQuality(3, 6), intervalQuality(1, -1)], ['perf', 'dim', null, null, null]);
  t.eq('同じ高さの別の名前: 半音3つ = 増2度・短3度 / 6つ = 増4度・減5度 / 0 = 完全1度・減2度 / 12 = 増7度・完全8度', [3, 6, 0, 12].map((s) => namesBySemis(s).map((x) => x.name)), [['増2度', '短3度'], ['増4度', '減5度'], ['完全1度', '減2度'], ['増7度', '完全8度']]);
  t.eq('C から: 3度で半音3つ = E♭・2度で半音3つ = D♯・7度で半音9つ = B♭♭（減7度）・4度で半音6つ = F♯・5度で半音6つ = G♭', [noteAbove(P('C4'), 3, 3), noteAbove(P('C4'), 2, 3), noteAbove(P('C4'), 7, 9), noteAbove(P('C4'), 4, 6), noteAbove(P('C4'), 5, 6)].map(nmL), ['E♭', 'D♯', 'B♭♭', 'F♯', 'G♭']);
  t.eq('音名のついた2つの音の音程: C → E♭ = 短3度・C → D♯ = 増2度・C → G♭ = 減5度・F → B = 増4度・B → 上の F = 減5度', [['C4', 'Eb4'], ['C4', 'D#4'], ['C4', 'Gb4'], ['F4', 'B4'], ['B4', 'F5']].map(([a, b]) => describeInterval(P(a), P(b)).name), ['短3度', '増2度', '減5度', '増4度', '減5度']);
  {
    // 鍵盤2つの名前: C4〜C5 の、全ての組み合わせ。黒鍵がからむときは 長・短・完全（半音6つだけ 増4度・減5度）・白鍵どうしは音名で決まる
    const bad = [];
    for (let lo = 60; lo <= 72; lo++) for (let hi = lo; hi <= 72; hi++) {
      const d = describeKeys(lo, hi), semis = hi - lo, names = d.main.map((x) => x.name);
      if (!d.main.every((c) => midiOf(c.an) === lo && midiOf(c.bn) === hi && interval(c.an, c.bn).semis === semis)) bad.push(['音名', lo, hi]);
      if (semis === 6) {
        const want = !isBlack(lo) && !isBlack(hi) ? ['増4度'] : ['増4度', '減5度'];
        if (JSON.stringify(names) !== JSON.stringify(want)) bad.push(['三全音', lo, hi, names]);
      } else if (names.length !== 1 || names[0] !== std[semis]) bad.push(['標準', lo, hi, names]);
    }
    t.eq('鍵盤2つの音程の名前（C4〜C5 の全ての組み合わせ）: 黒鍵がからむときは 長・短・完全 / 半音6つは 増4度・減5度 / 白鍵の F → B は 増4度', bad, []);
    t.eq('B → 上の F（白鍵どうしの半音6つ）は 減5度 だけ', describeKeys(71, 77).main.map((x) => x.name), ['減5度']);
  }
  {
    const o = describeKeys(60, 63);
    t.eq('C → E♭（D♯）: 短3度。D♯ と書くと 増2度（別の読み方の名前）', [o.main.map((x) => `${nmL(x.an)}→${nmL(x.bn)} ${x.name}`), o.others.map((x) => `${nmL(x.an)}→${nmL(x.bn)} ${x.name}`), o.exact], [['C→E♭ 短3度'], ['C→D♯ 増2度'], false]);
    const w = describeKeys(60, 67);
    t.eq('C → G（白鍵どうし）: 完全5度・別の読み方はない', [w.main.map((x) => x.name), w.others.length, w.exact], [['完全5度'], 0, true]);
    t.eq('C♯ → F♯（黒鍵どうし）: 完全4度（D♭ → F♯ と書けば 増3度）', [describeKeys(61, 66).main.map((x) => x.name), describeKeys(61, 66).others.map((x) => x.name)], [['完全4度'], ['増3度']]);
  }
  {
    const tab = intervalTable(P('C4'), 8);
    t.eq('音程の表: 度ごとの 減・短・完全・長・増（半音の数つき）', tab.map((r) => r.cells.map((c) => `${c.name}:${c.semis}`).join(' ')), [
      '完全1度:0 増1度:1', '減2度:0 短2度:1 長2度:2 増2度:3', '減3度:2 短3度:3 長3度:4 増3度:5', '減4度:4 完全4度:5 増4度:6',
      '減5度:6 完全5度:7 増5度:8', '減6度:7 短6度:8 長6度:9 増6度:10', '減7度:9 短7度:10 長7度:11 増7度:12', '減8度:11 完全8度:12 増8度:13']);
    const up = (deg, name) => nmL(tab[deg - 1].cells.find((c) => c.name === name).upper);
    t.eq('表の上の音（C から）: 増2度 = D♯・短3度 = E♭・増4度 = F♯・減5度 = G♭・減7度 = B♭♭', [up(2, '増2度'), up(3, '短3度'), up(4, '増4度'), up(5, '減5度'), up(7, '減7度')], ['D♯', 'E♭', 'F♯', 'G♭', 'B♭♭']);
    const all = tab.flatMap((r) => r.cells);
    t.ok('半音 0〜12 の、どの距離にも、別の名前（同じ高さ）がある（C → D♯ と C → E♭ のように）', [...Array(13).keys()].every((sm) => all.filter((c) => c.semis === sm).length >= 2));
  }
  // ---- 中身: 新しい1枚・並びかえ・A メジャー ----
  const ids = (id) => CHAPTERS.find((c) => c.id === id).cards.map((c) => c.id);
  t.eq('第1章の並び: 使い方の練習 → 音程 → 全音と半音 → 黒鍵の名前 → 度 → 長・短・完全 → 増・減 → まとめ（半音と ♯♭ を、度と名前の前に）', ids('c1'), ['c1-0', 'c1-1', 'c1-2', 'c1-3', 'c1-5', 'c1-6', 'c1-4', 'c1-8', 'c1-9', 'c1-7']);
  t.eq('「コードの働き」の章: 6枚（まとめを入れて）・第5章と「コード進行とは」の間', [ids('cfn'), CHAPTERS.map((c) => c.id).indexOf('cfn')], [['cfn-1', 'cfn-2', 'cfn-3', 'cfn-4', 'cfn-5', 'cfn-6'], 5]);
  const c24 = allCards.find((c) => c.id === 'c2-4'), a24 = arts(c24)[0];
  t.eq('第2章 4枚目: G ではなく A メジャー（C♯・F♯・G♯ の黒鍵が3つ）', [c24.title, names(buildScale(P(a24.tonic), MAJOR), 'letter')], ['A から始めてみる', 'A B C♯ D E F♯ G♯ A']);
  t.ok('第2章 4枚目の鍵盤に、A メジャーの音（A4〜A5）がおさまる', midiOf(P(a24.from)) <= midiOf(P('A4')) && midiOf(P(a24.to)) >= midiOf(P('A5')) && /C♯・F♯・G♯/.test(a24.done));
  // ---- 新しいクイズの答え（計算と合う）----
  {
    const quiz = (id) => arts(allCards.find((c) => c.id === id)).find((a) => a.kind === 'quiz').items;
    const ans = (id, i) => { const it = quiz(id)[i]; return it.options[it.answer]; };
    t.eq('クイズの答え（長・短・完全）: C → E = 長3度・C → G = 完全5度・D → F = 短3度', [ans('c1-8', 0), ans('c1-8', 1), ans('c1-8', 2)], [describeInterval(P('C4'), P('E4')).name, describeInterval(P('C4'), P('G4')).name, describeInterval(P('D4'), P('F4')).name]);
    t.eq('クイズの答え（増・減。詳しく扱うのは 減5度・増4度・増5度だけ）: 完全5度より半音1つ狭い = 減5度（C → G♭）・半音1つ広い = 増5度（C → G♯）・C → F♯ = 増4度・B → 上の F = 減5度・C → G♯ = 増5度', [0, 1, 2, 3, 4].map((i) => ans('c1-9', i)),
      [describeInterval(P('C4'), P('Gb4')).name, describeInterval(P('C4'), P('G#4')).name, describeInterval(P('C4'), P('F#4')).name, describeInterval(P('B4'), P('F5')).name, describeInterval(P('C4'), P('G#4')).name]);
    t.eq('クイズの答え（コードの働き）: Ⅵm = トニック・Ⅳ = サブドミナント・Ⅴ7 = ドミナント / 代理: Ⅰ ← Ⅵm・Ⅳ ← Ⅱm', [ans('cfn-3', 0), ans('cfn-3', 1), ans('cfn-3', 2), ans('cfn-5', 0), ans('cfn-5', 1)],
      [FUNCTION_NAME[FUNCTION_OF['Ⅵm']], FUNCTION_NAME[FUNCTION_OF['Ⅳ']], 'Ⅴ7', 'Ⅵm', 'Ⅱm']);
    t.ok('代理のクイズ: Ⅵm は Ⅰ と同じ働き・Ⅱm は Ⅳ と同じ働き', FUNCTION_OF['Ⅵm'] === FUNCTION_OF['Ⅰ'] && FUNCTION_OF['Ⅱm'] === FUNCTION_OF['Ⅳ'] && FUNCTION_OF['Ⅲm'] !== FUNCTION_OF['Ⅳ']);
  }
  // ---- 課題の数 ----
  {
    const tc = (id) => taskCount(allCards.find((c) => c.id === id));
    t.eq('課題の数（新しい1枚）: 長・短・完全 1（クイズ）・増・減 1・働き 1（聴く）・解決 1・仲間 1（クイズ。図は数えない）・流れ 1・代理 1（クイズ）・まとめ 0', ['c1-8', 'c1-9', 'cfn-1', 'cfn-2', 'cfn-3', 'cfn-4', 'cfn-5', 'cfn-6'].map(tc), [1, 1, 1, 1, 1, 1, 1, 0]);
    t.ok('度の1枚・全音と半音・黒鍵は、課題つき（クイズか、押してみよう）/ 音程（距離）の1枚だけ、課題なし', ['c1-4', 'c1-5', 'c1-6'].every((id) => tc(id) >= 1) && tc('c1-3') === 0);
  }
  // ---- コードの働き: ゲームの駒の色と同じ分け方 ----
  const table = new ChordTable(await (await fetch('../data/chords.json')).json());
  {
    const game = { 'Ⅶm(♭5)': 'Ⅶm7-5', 'Ⅶm7(♭5)': 'Ⅶm7-5' };
    const bad = Object.entries(FUNCTION_OF).filter(([nameC, fn]) => { const c = table.byName(game[nameC] || nameC); return !c || c.fn !== fn; }).map(([nameC]) => nameC);
    t.eq('コードの働き（トニック・サブドミナント・ドミナント）は、ゲームの駒の色と同じ（14個のダイアトニックコード）', bad, []);
    t.eq('働きの仲間: トニック = Ⅰ・Ⅲm・Ⅵm / サブドミナント = Ⅳ・Ⅱm / ドミナント = Ⅴ・Ⅶm(♭5)', ['T', 'SD', 'D'].map((f) => DIATONIC_TRIADS.filter((n) => FUNCTION_OF[n] === f)), [['Ⅰ', 'Ⅲm', 'Ⅵm'], ['Ⅱm', 'Ⅳ'], ['Ⅴ', 'Ⅶm(♭5)']]);
  }
  // ---- 図を、にせの ctx で動かす ----
  const fake = (withTable = true) => {
    const log = { play: [], seq: [], dur: [], done: 0, counted: [] };
    const ctx = { table: withTable ? table : null, rich: (s) => [s], log: () => {}, play: (n) => { log.play.push([...n]); return true; },
      seq: (steps, o = {}) => { log.seq.push(steps.map((x) => x.notes)); log.dur.push(steps.map((x) => x.dur)); return 1; }, stopSeq: () => {}, seqActive: () => false, task: () => { const f = () => { log.done++; }; return f; } };
    return { ctx, log };
  };
  const mount = (spec, ctx) => { const el = buildWidgets(spec, ctx); document.body.append(el); return el; };
  // ---- 増・減の1枚: 詳しく扱うのは 減5度（増4度）と 増5度だけ。ほかの度数の増・減（と 減4度）は、「ある」ことだけを、うすく見せる（2026-12-07 の2回目・2026-12-08 のご指定）----
  {
    const c19 = allCards.find((c) => c.id === 'c1-9'), tb = arts(c19)[0], qz = arts(c19)[1];
    t.eq('増・減の1枚: 表は 4度・5度の2行だけ（減・完全・増の3列）・押せるのは 完全4度・増4度・完全5度・減5度・増5度', [tb.rows, tb.cols, tb.focus], [[4, 5], ['dim', 'perf', 'aug'], ['完全4度', '増4度', '完全5度', '減5度', '増5度']]);
    t.ok('増・減の1枚の文: 減5度・増5度・増4度は出る / 増2度・減7度・減3度・減4度の例は出さない（複雑になりすぎるため）', /減5度/.test(c19.text) && /増5度/.test(c19.text) && /増4度/.test(c19.text) && !/増2度|減7度|減3度|減4度/.test(c19.text + qz.items.map((x) => x.q).join('')));
    t.ok('増・減の1枚: ほかの度（2度・7度など）にも、増・減がある（存在だけ）の、ひとことがある（「度数」は、ローマ数字のことなので使わない）', /ほかの度（2度・7度など）にも/.test(tb.more) && /ここでは扱いません/.test(tb.more) && !/度数/.test(tb.more));
    t.ok('増・減の1枚: ※は、つけない（増音程・減音程・増5度・三全音は、本文・表・前の1枚が言っているので、重ねない。2026-12-29）・増5度の用語集の説明は、音程だけ（短6度。コード（aug）は、第4章の発展の1枚ではじめて出す）', !(c19.notes || []).length && /短6度/.test(GLOSSARY.aug5.short) && !/aug|オーギュメント|コード|和音/.test(GLOSSARY.aug5.short + GLOSSARY.aug5.note));
    const { ctx, log } = fake();
    const el = mount(tb, ctx);
    t.eq('増・減の表: 押せるマスは5つ（完全4度・増4度・減5度・完全5度・増5度）・薄いマスは1つ（減4度）', [[...el.querySelectorAll('button.iv-cell')].map((b) => b.dataset.name), [...el.querySelectorAll('.iv-cell.faint')].map((b) => b.dataset.name)], [['完全4度', '増4度', '減5度', '完全5度', '増5度'], ['減4度']]);
    t.ok('増・減の表: 薄いマスは、押せない（ボタンではない）・「ほかの度（2度・7度など）にも…」の薄い字がある', [...el.querySelectorAll('.iv-cell.faint')].every((b) => b.tagName !== 'BUTTON') && /ほかの度（2度・7度など）にも/.test(el.querySelector('.iv-more').textContent));
    el.querySelector('button.iv-cell[data-name="減5度"]').click();
    t.eq('増・減の表: 「減5度」を押すと、C → G♭（半音6つ）・同じ高さの「増4度」に点線', [/C → G♭ ＝ 減5度（半音6つ）/.test(el.querySelector('.iv-l1').textContent), [...el.querySelectorAll('.iv-cell.twin')].map((c) => c.dataset.name), /同じ高さの別の名前: C → F♯ ＝ 増4度/.test(el.querySelector('.iv-l3').textContent)], [true, ['増4度'], true]);
    el.querySelector('button.iv-cell[data-name="増5度"]').click();
    t.eq('増・減の表: 「増5度」を押すと、C と G♯ を、低い音 → 高い音 → 同時に（C4・G♯4）', log.seq[log.seq.length - 1], [[60], [68], [60, 68]]);
    t.eq('増・減の表: 「増5度」の結果は C → G♯（半音8つ）・完全5度より半音1つ広い・同じ高さの別の名前は「C → A♭ ＝ 短6度」（表にない名前は、文だけ。点線のマスはなし）',
      [el.querySelector('.iv-l1').textContent, el.querySelector('.iv-l2').textContent, el.querySelector('.iv-l3').textContent, el.querySelectorAll('.iv-cell.twin').length],
      ['C → G♯ ＝ 増5度（半音8つ）', '完全5度より半音1つ広い', '同じ高さの別の名前: C → A♭ ＝ 短6度', 0]);
    el.querySelector('button.iv-cell[data-name="完全5度"]').click();
    t.ok('増・減の表: 「完全5度」を押しても、点線も、別の名前の文も出ない（増・減の例は、これだけ）', el.querySelectorAll('.iv-cell.twin').length === 0 && el.querySelector('.iv-l3').textContent === '');
    el.querySelector('button.iv-cell[data-name="完全4度"]').click();
    t.ok('増・減の表: 「完全4度」を押しても、別の名前（増3度）は出さない', el.querySelector('.iv-l3').textContent === '');
    el.remove();
    // 別の名前の文（alias）は、増5度の1枚だけ。普通の表（長・短・完全）では、出ない
    const f3 = fake(); const el3 = mount({ kind: 'ivtable', cols: ['dim', 'perf', 'aug'], rows: [4, 5], focus: ['増5度', '完全5度'], alias: false, need: 1 }, f3.ctx);
    el3.querySelector('button.iv-cell[data-name="増5度"]').click();
    t.ok('別の名前の文（alias）は、指定したときだけ（指定がなければ、増5度でも、出ない）', el3.querySelector('.iv-l3').textContent === '');
    el3.remove();
  }
  // ---- コードの働き: 役割の説明は、ご指定の言葉（2026-12-07 の2回目）----
  {
    t.eq('役割の言葉: トニック = 安定・落ち着く・解決感 / サブドミナント = 半安定・浮遊感・次への広がり / ドミナント = 不安定・緊張・トニックへの引力', ['T', 'SD', 'D'].map((f) => FN_INFO[f].words.join('・')), ['安定・落ち着く・解決感', '半安定・浮遊感・次への広がり', '不安定・緊張・トニックへの引力']);
    const { ctx } = fake();
    const el = mount({ kind: 'fnintro', items: ['Ⅰ', 'Ⅳ', 'Ⅴ'] }, ctx);
    t.eq('働きの図: 3つの列に、ご指定の3つの言葉（1つずつ）', [...el.querySelectorAll('.fn-col')].map((c) => [...c.querySelectorAll('.fn-words i')].map((i) => i.textContent).join('・')), ['安定・落ち着く・解決感', '半安定・浮遊感・次への広がり', '不安定・緊張・トニックへの引力']);
    t.ok('働きの図: 以前の言い方（家・出かける・帰りたくなる）は、出さない', !/家|出かける|帰りたくなる/.test(el.textContent));
    el.remove();
    const f2 = fake(); const m = mount({ kind: 'fnmap' }, f2.ctx);
    t.eq('仲間わけの図: 3つの段の説明も、ご指定の言葉', [...m.querySelectorAll('.fm-lab small')].map((x) => x.textContent), ['安定・落ち着く・解決感', '半安定・浮遊感・次への広がり', '不安定・緊張・トニックへの引力']);
    m.remove();
    const txt = CHAPTERS.find((c) => c.id === 'cfn').cards.flatMap((c) => [c.text || '', ...(c.summary || [])]).join(' ');
    t.ok('「コードの働き」の章の文: 以前のたとえ（家）は、使わない・まとめに、ご指定の3つの言葉がそろっている', !/家/.test(txt) && /トニックは 安定・落ち着く・解決感/.test(txt) && /サブドミナントは 半安定・浮遊感・次への広がり/.test(txt) && /。ドミナントは 不安定・緊張・トニックへの引力/.test(txt));
    t.ok('用語集: トニック・サブドミナント・ドミナント・コードの働き・解決も、同じ言葉', /安定・落ち着く・解決感/.test(GLOSSARY.tonic.short) && /半安定・浮遊感・次への広がり/.test(GLOSSARY.subdominant.short) && /不安定・緊張・トニックへの引力/.test(GLOSSARY.dominant.short) && /安定・落ち着く・解決感/.test(GLOSSARY.harmfunc.short) && /半安定・浮遊感・次への広がり/.test(GLOSSARY.harmfunc.short));
  }
  {
    const { ctx, log } = fake();
    const el = mount({ kind: 'ivtable', cols: 'basic', need: 6 }, ctx);
    t.eq('音程の表（短・完全・長）: マスは 12（完全の列〔1・4・5・8度〕の横に、短・長の2列〔2・3・6・7度〕。表の高さが半分になる。2026-12-29）', [el.querySelectorAll('.iv-cell').length, [...el.querySelectorAll('.iv-cell')].map((c) => c.dataset.name).join(' ')], [12, '完全1度 短2度 長2度 完全4度 短3度 長3度 完全5度 短6度 長6度 完全8度 短7度 長7度']);
    el.querySelector('.iv-cell[data-name="短3度"]').click();
    t.eq('音程の表: 「短3度」を押すと、C と E♭ を、低い音 → 高い音 → 同時に', log.seq[log.seq.length - 1], [[60], [63], [60, 63]]);
    t.ok('音程の表: 結果は「C → E♭ ＝ 短3度（半音3つ）」・鍵盤に C と E♭ の印', /C → E♭ ＝ 短3度（半音3つ）/.test(el.querySelector('.iv-l1').textContent) && el.querySelectorAll('.tk-key.on').length === 2);
    t.ok('音程の表（短・完全・長）: 増・減の名前は出ない', !el.querySelector('.iv-cell.aug, .iv-cell.dim') && el.querySelectorAll('.iv-cell.twin').length === 0);
    for (const n of ['長3度', '完全5度', '長7度', '完全8度']) el.querySelector(`.iv-cell[data-name="${n}"]`).click();
    t.ok('音程の表: 6つ押すと、できた（課題 ✓）', log.done === 0);
    el.querySelector('.iv-cell[data-name="完全4度"]').click();
    t.ok('音程の表: 6つ押すと、できた（課題 ✓）', log.done === 1);
    el.remove();
  }
  {
    const { ctx, log } = fake();
    const el = mount({ kind: 'ivtable', cols: 'all', need: 6 }, ctx);
    t.eq('音程の表（減・短・完全・長・増）: マスは 25', el.querySelectorAll('.iv-cell').length, 25);
    el.querySelector('.iv-cell[data-name="短3度"]').click();
    t.eq('音程の表: 「短3度」を押すと、同じ高さ（半音3つ）の「増2度」に点線', [...el.querySelectorAll('.iv-cell.twin')].map((c) => c.dataset.name), ['増2度']);
    t.ok('音程の表: 「同じ高さの別の名前: C → D♯ ＝ 増2度」', /同じ高さの別の名前: C → D♯ ＝ 増2度/.test(el.querySelector('.iv-l3').textContent));
    el.querySelector('.iv-cell[data-name="増4度"]').click();
    t.eq('音程の表: 「増4度」→ 同じ高さの「減5度」・C → F♯', [[...el.querySelectorAll('.iv-cell.twin')].map((c) => c.dataset.name), /C → F♯ ＝ 増4度/.test(el.querySelector('.iv-l1').textContent)], [['減5度'], true]);
    el.remove();
  }
  {
    // 度の1枚: 黒鍵も押せる・度 + 長短の名前
    const { ctx, log } = fake();
    const el = mount({ kind: 'interval', mode: 'degree', from: 'C4', to: 'C5', preset: ['C4', 'G4'] }, ctx);
    const k = (m) => el.querySelector(`.tk-key[data-midi="${m}"]`);
    t.ok('度の1枚: 黒鍵も押せる（うすくならない）', [...el.querySelectorAll('.tk-key.black')].every((b) => !b.classList.contains('off')));
    t.ok('度の1枚: はじめの C → G は 完全5度', /C → G ＝ 完全5度/.test(el.querySelector('.iv-l1').textContent) && /C・D・E・F・G の5つめ ／ 半音7つ/.test(el.querySelector('.iv-l3').textContent));
    k(60).click(); k(63).click();
    t.ok('度の1枚: C → E♭（黒鍵）= 短3度・長3度より半音1つ狭い・C・D・E♭ の3つめ・D♯ と書くと 増2度',
      /C → E♭ ＝ 短3度/.test(el.querySelector('.iv-l1').textContent) && /長3度より半音1つ狭い/.test(el.querySelector('.iv-l2').textContent) && /C・D・E♭ の3つめ/.test(el.querySelector('.iv-l3').textContent) && /C → D♯ と書くと 増2度/.test(el.querySelector('.iv-l4').textContent));
    k(60).click(); k(66).click();
    t.ok('度の1枚: C → F♯（G♭）= 増4度 ／ 減5度（三全音）', /増4度 ／ 減5度/.test(el.querySelector('.iv-l1').textContent) && /三全音/.test(el.querySelector('.iv-l2').textContent));
    k(65).click(); k(71).click();
    t.ok('度の1枚: 白鍵の F → B は 増4度 だけ', /F → B ＝ 増4度/.test(el.querySelector('.iv-l1').textContent));
    k(62).click(); k(62).click();
    t.ok('度の1枚: 同じ音 = 完全1度（0度とは言わない）', /D → D ＝ 完全1度/.test(el.querySelector('.iv-l1').textContent) && /0 \+ 1/.test(el.querySelector('.iv-l3').textContent));
    k(61).click(); k(67).click();
    t.eq('度の1枚: 黒鍵 C♯ → G も押せる（6つ = 三全音。減5度とも 増4度とも）', /増4度 ／ 減5度/.test(el.querySelector('.iv-l1').textContent), true);
    el.remove();
  }
  {
    const { ctx, log } = fake();
    const el = mount({ kind: 'fnintro', items: ['Ⅰ', 'Ⅳ', 'Ⅴ'] }, ctx);
    t.eq('働きの図: 3つの働き（トニック・サブドミナント・ドミナント）が、駒つきで並ぶ', [...el.querySelectorAll('.fn-col')].map((c) => [c.dataset.fn, c.querySelector('.fn-name').textContent, c.querySelector('.pz').dataset.chord]), [['T', 'トニック', 'Ⅰ'], ['SD', 'サブドミナント', 'Ⅳ'], ['D', 'ドミナント', 'Ⅴ']]);
    el.querySelectorAll('.fn-col').forEach((c) => c.click());
    t.ok('働きの図: 3つ聴くと、できた', log.done === 1 && log.play.length === 3 && log.play[2].length >= 3);
    el.remove();
    const f2 = fake(); const m = mount({ kind: 'fnmap' }, f2.ctx);
    t.eq('仲間わけの図: トニック = Ⅰ・Ⅲm・Ⅵm / サブドミナント = Ⅳ・Ⅱm / ドミナント = Ⅴ・Ⅶm(♭5)', [...m.querySelectorAll('.fm-band')].map((b) => [...b.querySelectorAll('.fm-pick')].map((p) => p.dataset.chord).join(' ')), ['Ⅰ Ⅲm Ⅵm', 'Ⅳ Ⅱm', 'Ⅴ Ⅶm(♭5)']);
    m.querySelectorAll('.fm-pick').forEach((p) => p.click());
    t.ok('仲間わけの図: 7つ聴くと、できた', f2.log.done === 1 && f2.log.play.length === 7);
    m.remove();
    const f3 = fake(); const r = mount({ kind: 'resolve' }, f3.ctx);
    const btns = r.querySelectorAll('.th-btn.play');
    btns[0].click();
    t.eq('解決の図: 「G7 だけ」は G4・B4・D5・F5 を鳴らして止める（B と F に三全音のかっこ）', [f3.log.play[0], !!r.querySelector('.tk-brace')], [[67, 71, 74, 77], true]);
    btns[1].click();
    t.eq('解決の図: 「G7 → C（解決）」は G7 の後 C（C4・G4・C5・E5。G はそのまま・B → C・F → E）', f3.log.seq[f3.log.seq.length - 1], [[67, 71, 74, 77], [60, 67, 72, 76]]);
    t.ok('解決の図: 2つ聴くと、できた', f3.log.done === 1);
    r.remove();
    const f4 = fake(); const pr = mount({ kind: 'prog', fn: true, items: [{ cells: ['Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅰ'], label: 'x' }, { cells: ['Ⅰ', 'Ⅴ', 'Ⅰ', '→'], label: 'y' }] }, f4.ctx);
    t.eq('進行の図（働きつき）: 駒の下に T・SD・D・T（「→」は札なし）', [[...pr.querySelectorAll('.tp-row')[0].querySelectorAll('.tp-fn')].map((x) => x.textContent), [...pr.querySelectorAll('.tp-row')[1].querySelectorAll('.tp-fn')].map((x) => x.textContent)], [['T', 'SD', 'D', 'T'], ['T', 'D', 'T', '']]);
    pr.remove();
  }
  // ---- 階段の図: 全音の段は、半音の段の 2倍 ----
  {
    const { ctx } = fake(false);
    const el = mount({ kind: 'stairs', tonic: 'C4', pattern: 'major', label: 'C' }, ctx);
    const st = [...el.querySelectorAll('.st-step')];
    t.eq('階段の図: 段（全・全・半・全・全・全・半）の高さ（--d）= 全音 2・半音 1（半音の2倍）', [st.map((e) => e.classList.contains('whole') ? 'w' : e.classList.contains('half') ? 'h' : '-').join(''), st.map((e) => e.style.getPropertyValue('--d')).join('')], ['-wwhwwwh', '02212221']);
    t.eq('階段の図: 段の高さの目もり（--h）= C からの半音の数', st.map((e) => e.style.getPropertyValue('--h')).join(' '), '0 2 4 5 7 9 11 12');
    el.remove();
  }
  // ---- 自動演奏の速さ（ほんの少し速く。2026-12-07）----
  {
    t.ok('自動演奏の速さ: これまでの約 1.15倍（1.1〜1.25）', TEMPO >= 1.1 && TEMPO <= 1.25);
    const st = progSteps(['Ⅰ', 'Ⅳ']);
    t.ok('コード進行の1マス: 1.2秒より短い（約 1.04秒）', Math.abs(st[0].next - 1.2 / TEMPO) < 1e-9 && st[0].next < 1.2);
    const { ctx, log } = fake(false);
    const el = mount({ kind: 'scale', scales: [{ label: 'C メジャー', tonic: 'C4', pattern: 'major' }], from: 'C4', to: 'C5', listen: true }, ctx);
    el.querySelector('.th-btn.play').click();
    t.ok('スケールの1音: 0.42秒より短い（約 0.37秒）', log.dur[log.dur.length - 1][0] < 0.42 && Math.abs(log.dur[log.dur.length - 1][0] - 0.42 / TEMPO) < 1e-9);
    el.remove();
  }

  // ---- 2026-12-09: 先走りの説明をしない（ご指定）・異名同音・主音・キー・「発展」の1枚（dim・aug）----
  {
    const arts2 = (c) => (c.art ? (Array.isArray(c.art) ? c.art : [c.art]) : []);
    // 1枚の中の文字（題・文・ことわり・※・まとめ・問題・図の注）と、そこから開く用語の説明（理論コースの中では course があれば course）
    const pieces = (c) => {
      const out = [c.title, c.text, c.notice, ...(c.summary || [])];
      (c.notes || []).forEach((n) => out.push(GLOSSARY[n] ? (GLOSSARY[n].note || GLOSSARY[n].short) : n));
      arts2(c).forEach((a) => { if (a.more) out.push(a.more); (a.items || []).forEach((it) => { if (a.kind === 'quiz') out.push(it.q, it.ok, it.ng, ...(it.options || [])); }); });
      const ids = new Set();
      out.filter((x) => typeof x === 'string').forEach((x) => splitRich(x).forEach((s) => { if (s.type === 'term') ids.add(s.id); }));
      ids.forEach((id) => { const g = GLOSSARY[id]; out.push(g.course || g.short); });
      return out.filter((x) => typeof x === 'string');
    };
    // あとの章で習う言葉（その章の番号より前の章では、出さない）。「ダイアトニック」の中の「トニック」・「鍵盤」の「盤」は、数えない
    const LATER = [
      [4, 'コード・和音', /コード|和音|ルート|根音/],
      [4, 'ローマ数字・度数（ディグリー）', /[ⅠⅡⅢⅣⅤⅥⅦ]|ディグリー/],
      [4, 'メジャー・マイナーコード', /メジャーコード|マイナーコード|(^|[^A-Za-z])[A-G][♯♭#b]?m(?![a-z])/],
      [4, 'dim・aug（和音）', /(^|[^a-z])dim(?![a-z])|(^|[^a-z])aug(?![a-z])|ディミニッシュ|オーギュメント|m\(♭5\)/],
      [5, '4和音・M7・セブンス', /4和音|M7|セブンス|[A-G]7(?![0-9])/],
      [6, '働き（トニック・ドミナント・解決）', /(?<!ダイア)トニック|サブドミナント|ドミナント|コードの働き|解決|代理コード/],
    ];
    const bad = [];
    for (const ch of CHAPTERS) for (const c of ch.cards) for (const x of pieces(c)) for (const [need, name, re] of LATER) if (ch.no < need && re.test(x)) bad.push(`第${ch.no}章 ${c.id}「${name}」: ${x.slice(0, 40)}`);
    t.eq('先走りをしない: 第1〜3章に、コード・ローマ数字・dim/aug・メジャー/マイナーコードが出ない・第4章に4和音・M7・セブンスが出ない・第5章までに働き（トニック・ドミナント・解決）が出ない（用語の説明も）', bad, []);
    // 第4章の発展の1枚で、dim と aug を、はじめて出す
    const firstDimAug = CHAPTERS.flatMap((ch) => ch.cards.map((c) => [ch.no, c.id, pieces(c).some((x) => /(^|[^a-z])(dim|aug)(?![a-z])|ディミニッシュ|オーギュメント/.test(x))])).find((x) => x[2]);
    t.eq('dim と aug は、第4章の「発展」の1枚（c4-8）で、はじめて出る', [firstDimAug[0], firstDimAug[1]], [4, 'c4-8']);
    const adv = CHAPTERS.flatMap((ch) => ch.cards.filter((c) => c.advanced).map((c) => c.id));
    t.eq('「発展」の1枚は、第4章の dim・aug だけ（まとめの前）', [adv, CHAPTERS[3].cards.map((c) => c.id)], [['c4-8'], ['c4-1', 'c4-2', 'c4-3', 'c4-4', 'c4-5', 'c4-6', 'c4-11', 'c4-9', 'c4-10', 'c4-8', 'c4-7']]);
    // 2026-12-29 に足した 2枚（調査のテストと課題に出るのに、学習で扱っていなかったこと）
    const c49 = CHAPTERS[3].cards.find((c) => c.id === 'c4-9'), c410 = CHAPTERS[3].cards.find((c) => c.id === 'c4-10');
    t.ok('「ほかのキーのコード」: C 以外の 3つのキーで、7つのコードを聴ける・Ⅰ Ⅳ Ⅴ はメジャー・Ⅱ Ⅲ Ⅵ はマイナー・変わるのは名前だけ', arts2(c49)[0].kind === 'keychords' && arts2(c49)[0].keys.length === 3 && !arts2(c49)[0].keys.includes('C4') && /1・4・5 はメジャー、2・3・6 はマイナー/.test(c49.text) && /変わるのはコードの名前だけ/.test(c49.text));
    t.ok('「メロディに合うコード」: メロディの音を構成音（コードトーン）に含むコードで進行を作ると耳に馴染みやすい（2026-12-29 のご指定。事後の課題の前に、学習で伝える）・長くのばす音を見る・問題 3つ（E → C・B と D → G・長い A と短い B → F）', /構成音（コードトーン）/.test(c410.text) && /耳に馴染みやすく/.test(c410.text) && /長くのばす音/.test(c410.text) && arts2(c410)[0].items.length === 3 && arts2(c410)[0].items.every((q) => q.mel && q.chords && q.chords.length === q.options.length) && c410.id === 'c4-10' && CHAPTERS[3].cards.some((c) => c.summary && c.summary.some((x) => /構成音に含む/.test(x))));
    // 「入っている・入っていない」の説明が、本当の構成音と合っているか
    const TRI = { 'Ⅰ': [0, 4, 7], 'Ⅳ': [5, 9, 0], 'Ⅴ': [7, 11, 2] };
    const PCS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }, inChord = (n, list) => list.every((x) => TRI[n].includes(PCS[x[0]]));
    t.ok('「メロディに合うコード」の答え: 正解のコードにだけ、長くのばす音が全部入っている', arts2(c410)[0].items.every((q) => q.chords.every((n, k) => inChord(n, q.mel.filter((x) => !(q.short || []).includes(x))) === (k === q.answer))));
    const q3 = arts2(c410)[0].items[2];
    t.ok('3問目: 短い音だけが入っているコード（G）は正解でない・正解（F）には、短い音は入っていない（「長くのばす音を見る」を確かめる問題）', q3.short.length === 1 && q3.mel.length === 2 && inChord(q3.chords[2], q3.short) && !inChord(q3.chords[q3.answer], q3.short) && q3.answer === 1, JSON.stringify([q3.mel, q3.short, q3.answer]));
    const c48 = CHAPTERS[3].cards.find((c) => c.id === 'c4-8'), a48 = arts2(c48)[0];
    t.eq('発展の1枚: メジャー C・マイナー Cm・dim・aug の4つを聴き比べる（5度の半音の数 7・7・6・8）', [a48.chords.map((x) => x.label), a48.chords.map((x) => describeChord(x.notes.map(P)).fifth), a48.chords.map((x) => describeChord(x.notes.map(P)).third)], [['C', 'Cm', 'Cdim', 'Caug'], [7, 7, 6, 8], [4, 3, 3, 4]]);
    t.ok('発展の1枚の文: dim = 短3度を2つ・aug = 長3度を2つ・減5度・増5度・Ⅶm(♭5) と同じ形', /短3度を2つ/.test(c48.text) && /長3度を2つ/.test(c48.text) && /減5度/.test(c48.text) && /増5度/.test(c48.text) && /Ⅶm\(♭5\)/.test(c48.text));
    t.ok('用語集: オーギュメント（aug）・ディミニッシュ（dim）の、かっこつきの書き方も、用語になる', splitRich('『オーギュメント（aug）』').some((s) => s.type === 'term' && s.id === 'aug') && splitRich('『ディミニッシュ（dim）』').some((s) => s.type === 'term' && s.id === 'dim'));
    // 異名同音（第1章の黒鍵の名前）
    const c16 = CHAPTERS[0].cards.find((c) => c.id === 'c1-6');
    t.ok('異名同音: 第1章の「黒鍵の名前」で、はじめて出る（C♯ と D♭ が同じ高さ）・用語集にある', /『異名同音』/.test(c16.text) && /C の半音上なので C♯、D の半音下なので D♭/.test(c16.text) && !!GLOSSARY.enharmonic && /C♯ と D♭/.test(GLOSSARY.enharmonic.short));
    const firstEnh = CHAPTERS.flatMap((ch) => ch.cards.map((c) => [c.id, /異名同音/.test([c.title, c.text, ...(c.summary || [])].join(''))])).find((x) => x[1]);
    t.eq('異名同音は、c1-6 より前の1枚には出ない', firstEnh[0], 'c1-6');
    // 主音・キー（第2章）
    const c24 = CHAPTERS[1].cards.find((c) => c.id === 'c2-4'), c25 = CHAPTERS[1].cards.find((c) => c.id === 'c2-5'), c26 = CHAPTERS[1].cards.find((c) => c.id === 'c2-6');
    t.ok('主音: 第2章 4枚目（A から始めてみる）ではじめて出て、移動ドの1枚でも「主音」と呼ぶ', /『主音』/.test(c24.text) && /スケールの始まりの音（主音）が「ド」/.test(c26.text) && !!GLOSSARY.tonicnote && !/コード|度数|Ⅰ|Ⅱ/.test(GLOSSARY.tonicnote.short));
    t.ok('キー（調）: 第2章 5枚目（始める音を変えてみる）ではじめて出る・用語の説明は、度やゲームの話をしない（理論コースの中）', /『キー（調）』/.test(c25.text) && !!GLOSSARY.key.course && !/このゲーム|Ⅰ/.test(GLOSSARY.key.course));
    const noKeyEarly = CHAPTERS[0].cards.concat(CHAPTERS[1].cards.slice(0, 4)).every((c) => !/キー|調(?!べ)/.test([c.title, c.text, ...(c.notes || []).filter((n) => !GLOSSARY[n])].join('')));
    t.ok('キー（調）は、第2章 5枚目より前には出ない', noKeyEarly);
    // 1章あたりの情報量（初心者向けの上限）。1枚の文は 160字以内・※は 2つまで・まとめは 5つまで
    const heavy = [];
    for (const ch of CHAPTERS) for (const c of ch.cards) { if ((c.text || '').length > 160 && !c.summary) heavy.push(`${c.id}: 文 ${(c.text || '').length}字`); if ((c.notes || []).length > 2) heavy.push(`${c.id}: ※ ${(c.notes || []).length}`); }
    t.eq('1枚の情報量: 文は 160字以内（まとめを除く）・※は 2つまで', heavy, []);
  }

  // ============ 2026-12-17 ゼミのご指摘: 活字が苦手な人が見ると、圧倒される。本文は 1文ずつ行を分ける（先頭の1文を太く）・字数に上限 ============
  {
    t.eq('文の分け方: 句点で分ける（つなげると、もとの文と同じ）', [splitSentences('あいう。えお。か。').join(''), splitSentences('あいう。えお。か。').length], ['あいう。えお。か。', 3]);
    t.eq('文の分け方: かっこ・かぎかっこの中の「。」では、分けない', splitSentences('名前は Ⅶm(♭5)（Bm(♭5)。Ⅶm-5 とも書きます）になります。つぎ。'), ['名前は Ⅶm(♭5)（Bm(♭5)。Ⅶm-5 とも書きます）になります。', 'つぎ。']);
    t.eq('文の分け方: 句点のない文・空の文', [splitSentences('句点なし'), splitSentences(''), splitSentences(null)], [['句点なし'], [], []]);
    const all = CHAPTERS.flatMap((c) => c.cards);
    t.ok('全カードの本文・まとめの1行は、1文ずつに分けて、つなげると、もとの文と同じ', all.every((c) => [c.text || '', ...(c.summary || [])].every((x) => splitSentences(x).join('') === x)));
    t.ok('本文は、1つ以上の文に分かれる（空の本文はない）', all.every((c) => !c.text || splitSentences(c.text).length >= 1));
    const longest = Math.max(...all.flatMap((c) => [c.text || '', ...(c.summary || [])].flatMap((x) => splitSentences(x).map((sn) => sn.length))));
    t.ok('1文は、75字以内（長い文は、画面で、4行以上になる）: 一番長い ' + longest + '字', longest <= 75);
    const body = all.filter((c) => !c.summary).map((c) => (c.text || '').length + (c.notice || '').length);
    t.ok('1枚の本文（ことわり書きを入れて）は、135字以内: 一番長い ' + Math.max(...body) + '字', Math.max(...body) <= 135);
    const sumMax = Math.max(...all.filter((c) => c.summary).map((c) => c.summary.join('').length));
    t.ok('まとめの1つの章ぶんは、330字以内: 一番長い ' + sumMax + '字', sumMax <= 330);
    t.ok('まとめの1行は、110字以内', all.every((c) => !c.summary || c.summary.every((x) => x.length <= 110)));
  }
}


// ============ 2026-12-30（最初の参加者 P102 のご指摘）: 押せるもの・押すと何が起きるかを、いつも書く / コードの読み方 / メジャー・マイナーの覚え方 / この画面の使い方 ============
function round47(t, { allCards, arts }) {
  const log = { play: [], seq: [], done: 0, back: null, cue: null };
  const ctx = { table: null, rich: (s) => [s], log: () => {}, play: (n) => { log.play.push([...n]); return true; }, seq: (steps) => { log.seq.push(steps.map((x) => x.notes)); return 1; }, stopSeq: () => {}, seqActive: () => false, task: () => () => { log.done++; }, onBack: (fn) => { log.back = fn; }, cueBack: (on) => { log.cue = on; } };
  // 全部の1枚: 押せる図には、「▼ …を押すと…」の1行が、必ずある。はじめに押すものに、黄色い枠（th-cue）がある
  const noLine = [], noCue = [], study = allCards.filter((c) => /^c[1-4]-/.test(c.id));
  for (const c of study) for (const a of arts(c)) {
    const el = buildWidgets(a, ctx); document.body.append(el);
    if (el.querySelector('button') && a.kind !== 'quiz') {
      if (!/押/.test([...el.querySelectorAll('.th-press, .th-prompt, .tk-read, .tu-text')].map((x) => x.textContent).join(''))) noLine.push(`${c.id} ${a.kind}`);
      if (!el.querySelector('.th-cue') && !el.querySelector('.tk-key') && !['tryui', 'majmin'].includes(a.kind)) noCue.push(`${c.id} ${a.kind}`);
    }
    el.remove();
  }
  t.eq('調査で通る第1〜4章: 押せる図には「○○を押すと…」の1行がある', noLine, []);
  t.eq('調査で通る第1〜4章: 押せる図には、はじめに押すものの印（黄色い枠）か、鍵盤がある', noCue, []);
  t.eq('コードの読み方', ['Ⅰ', 'Ⅱm', 'Ⅶm(♭5)', 'Dm', 'B♭m', 'Bm(♭5)', 'ⅣM7', 'Ⅴ7', 'Ⅵm7'].map(readingOf), ['いち', 'に マイナー', 'なな マイナー フラットフィフス', 'ディー マイナー', 'ビーフラット マイナー', 'ビー マイナー フラットフィフス', 'よん メジャーセブンス', 'ご セブンス', 'ろく マイナーセブンス']);
  {
    const card = allCards.find((c) => c.id === 'c4-6'), el = buildWidgets(arts(card)[0], ctx); document.body.append(el);
    t.ok('一覧の1枚: 「1・4・5番目はメジャーコード」と言い切る・駒の下に メジャー / マイナー / 特別 の札', /1・4・5番目（Ⅰ・Ⅳ・Ⅴ）のコードは『?メジャーコード』?になります/.test(card.text) && [...el.querySelectorAll('.tl-chip em')].map((x) => x.textContent).join() === 'メジャー,マイナー,マイナー,メジャー,メジャー,マイナー,特別');
    el.querySelectorAll('.tl-chip')[6].click();
    t.ok('一覧の1枚: Ⅶm(♭5) を押すと、読み方が出る', el.querySelector('.cl-say').classList.contains('live') && /なな マイナー フラットフィフス/.test(el.querySelector('.cl-say').textContent));
    el.remove();
  }
  {
    const d0 = log.done, el = buildWidgets(arts(allCards.find((c) => c.id === 'c4-11'))[0], ctx); document.body.append(el);
    const pads = [...el.querySelectorAll('.mm-pad')];
    pads[1].click();
    t.ok('覚え方の1枚: マイナーになる番号（2）を押しても、当たりにしない', !pads[1].classList.contains('major') && log.done === d0);
    [0, 3, 4].forEach((i) => pads[i].click());
    t.ok('覚え方の1枚: 1・4・5 を押すと、次はマイナーの3つ（まだ、できたにはならない）', log.done === d0 && /マイナーコードになる3つを押そう（あと3つ）/.test(el.querySelector('.th-press').textContent));
    [1, 2, 5].forEach((i) => pads[i].click());
    t.ok('覚え方の1枚: 2・3・6 も押すと、7 が特別になって、できた', log.done === d0 + 1 && pads.map((p) => ['major', 'minor', 'special'].find((k) => p.classList.contains(k))).join() === 'major,minor,minor,major,major,minor,special');
    el.remove();
  }
  {
    const d0 = log.done, el = buildWidgets(arts(allCards.find((c) => c.id === 'c1-0'))[0], ctx); document.body.append(el);
    const rows = [...el.querySelectorAll('.tu-row')], now = () => rows.findIndex((r) => r.classList.contains('now'));
    t.ok('この画面の使い方: 3つ（青い下線の言葉・音の鳴るマス・戻る）。はじめは1つ目', rows.length === 3 && now() === 0 && /青い下線/.test(rows[0].textContent) && /音が鳴ります/.test(rows[1].textContent) && /◀ 戻る/.test(rows[2].textContent));
    el.querySelector('.tu-try .gl-term, .tu-try button, .tu-try [role=button]')?.click();
    if (now() === 0) document.body.classList.add('gl-open');                              // にせの ctx では、青い言葉のポップアップは開かない
    const cells = [...el.querySelectorAll('.tu-cells .iv-cell')], p0 = log.play.length;
    cells[0].click();
    t.ok('この画面の使い方: マス（ド・ミ・ソ）を押すと、その音が鳴る', cells.map((x) => x.textContent).join('') === 'ドミソ' && log.play.length === p0 + 1 && log.play[p0].join() === '60');
    document.body.classList.remove('gl-open');
    t.ok('この画面の使い方: 「◀ 戻る」の練習は、前の1枚に戻らずに、受けとる（onBack）', typeof log.back === 'function' && log.done >= d0);
    el.remove();
  }
}
