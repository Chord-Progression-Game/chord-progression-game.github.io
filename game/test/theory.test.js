// 「音楽理論の基礎」のテスト（2026-12-04）。音の計算（core/theory.js）が、理論どおりか・中身（game/theory_course.js）が、計算と食いちがわないか。
//   ・音名の3つの言い方・度の数え方・全音と半音
//   ・スケールを、正しい音名で組み立てる（G メジャーの 7番目は ファ♯・F メジャーの 4番目は シ♭ など）・同主調・平行調
//   ・ダイアトニックコード（3和音・4和音）の名前・3度・5度・7度の半音の数
//   ・クイズの答えが、計算と合う・図の鍵盤に、使う音がおさまる・文の長さ・用語
import {
  parseNote, midiOf, nameOf, namesOfKey, whiteNote, isBlack, interval, stepWord, buildScale, stepsOf, MAJOR, NATURAL_MINOR,
  lowerDegrees, rotate, diatonicChord, chordSuffix, describeChord, voiceForPlay, diatonicByName, DIATONIC_TRIADS, DIATONIC_SEVENTHS, note, pcOf,
} from '../js/core/theory.js';
import { CHAPTERS, CARD_COUNT, taskCount } from '../js/game/theory_course.js';
import { WIDGET_KINDS } from '../js/ui/theorywidgets.js';
import { GLOSSARY, splitRich } from '../js/game/glossary.js';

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
  t.eq('平行調: G メジャーの 6番目から = E マイナー（ファ♯ をふくむ）', names(rotate(sc('G4'), 6)), 'ミ ファ♯ ソ ラ シ ド レ ミ');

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
  t.eq('6つの章（ご指定の順: 音名と音程 → スケール → さまざまなスケール → ダイアトニックコード → 4和音 → コード進行）', CHAPTERS.map((c) => c.title), ['音名と音程', 'スケールの基本', 'さまざまなスケール', 'ダイアトニックコード', '4和音のダイアトニックコード', 'コード進行とは']);
  t.ok('1枚の id は、ぜんぶちがう・全部で 30枚以上', new Set(CHAPTERS.flatMap((c) => c.cards.map((x) => x.id))).size === CARD_COUNT && CARD_COUNT >= 30);
  t.ok('どの章も、最後の1枚が「まとめ」（箇条書き 3〜5）', CHAPTERS.every((c) => { const l = c.cards[c.cards.length - 1]; return l.summary && l.summary.length >= 3 && l.summary.length <= 5 && c.cards.slice(0, -1).every((x) => !x.summary); }));
  const sum = (id) => CHAPTERS.find((c) => c.id === id).cards.slice(-1)[0].summary.join(' ');
  t.ok('まとめ ①: 3つの言い方・音程・1度・離れている数 + 1・全音と半音', /ドレミ・CDE・ハニホ/.test(sum('c1')) && /音程/.test(sum('c1')) && /1度/.test(sum('c1')) && /離れている数 \+ 1/.test(sum('c1')) && /半音/.test(sum('c1')) && /全音/.test(sum('c1')));
  t.ok('まとめ ②: インターバル・スケール・全全半全全全半・固定ドと移動ド', /インターバル/.test(sum('c2')) && /全・全・半・全・全・全・半/.test(sum('c2')) && /固定ド/.test(sum('c2')) && /移動ド/.test(sum('c2')));
  t.ok('まとめ ③: 全半全全半全全・3・6・7番目・同主調・6番目・平行調', /全・半・全・全・半・全・全/.test(sum('c3')) && /3・6・7番目/.test(sum('c3')) && /同主調/.test(sum('c3')) && /6番目/.test(sum('c3')) && /平行調/.test(sum('c3')));
  t.ok('まとめ ④: 3度ずつ・半音4つか3つか・3度を下げる・減5度', /3度ずつ/.test(sum('c4')) && /半音4つか3つか/.test(sum('c4')) && /半音下げる/.test(sum('c4')) && /減5度/.test(sum('c4')));
  t.ok('まとめ ⑤: 3度ずつ3つ・半音10か11か・4種類', /3度ずつ3つ/.test(sum('c5')) && /半音10か11か/.test(sum('c5')) && /M7・7・m7・mM7/.test(sum('c5')));
  t.ok('まとめ ⑥: 組み合わせや順番・よく出てくる形・タイミング', /順番/.test(sum('c6')) && /よく出てくる形/.test(sum('c6')) && /タイミング/.test(sum('c6')));
  t.ok('最後の章の最後の1枚から、チュートリアルへ（finale）', CHAPTERS[5].cards.slice(-1)[0].finale === true);

  const allCards = CHAPTERS.flatMap((c) => c.cards);
  const arts = (card) => (card.art ? (Array.isArray(card.art) ? card.art : [card.art]) : []);
  t.ok('図の種類は、どれも、作れるもの', allCards.every((c) => arts(c).every((a) => WIDGET_KINDS.includes(a.kind))));
  t.ok('まとめのほかは、どの1枚にも、図がある', allCards.every((c) => c.summary || arts(c).length >= 1));
  t.ok('まとめのほかの1枚は、どれも、やってみる課題か、さわれる鍵盤がある', allCards.every((c) => c.summary || taskCount(c) > 0 || arts(c).some((a) => a.kind === 'keys' || a.kind === 'interval')));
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
    t.eq('クイズの形（選び・答え・正解の説明・まちがいのヒント）', bad, 0);
    const ans = (id, i) => { const it = quiz(id)[i]; return it.options[it.answer]; };
    t.eq('クイズの答え ①: ソ = G・ヘ = ファ・A = イ（計算と同じ）', [ans('c1-2', 0), ans('c1-2', 1), ans('c1-2', 2)], [nameOf(P('G4'), 'letter'), nameOf(P('F4')), nameOf(P('A4'), 'iroha')]);
    t.eq('クイズの答え ①: ド → ソ・レ → ファ・ミ → ミ の度', [ans('c1-4', 0), ans('c1-4', 1), ans('c1-4', 2)], [`${iv('C4', 'G4').deg}度`, `${iv('D4', 'F4').deg}度`, `${iv('E4', 'E4').deg}度`]);
    t.eq('クイズの答え ①: ミ → ファ・ファ → ソ・シ → ド', [ans('c1-5', 0), ans('c1-5', 1), ans('c1-5', 2)], [stepWord(iv('E4', 'F4').semis), stepWord(iv('F4', 'G4').semis), stepWord(iv('B4', 'C5').semis)]);
    t.eq('クイズの答え ④: Em の 3度・F の種類・Bm(♭5) の 5度', [ans('c4-3', 0), ans('c4-3', 1), ans('c4-5', 0)], [`${diatonicByName('Ⅲm').third}つ`, diatonicByName('Ⅳ').quality === 'major' ? 'メジャーコード' : 'マイナーコード', `${diatonicByName('Ⅶm(♭5)').fifth}つ`]);
    t.eq('クイズの答え ④: Ⅴ と Ⅱ のコード', [ans('c4-6', 0), ans('c4-6', 1)], [diatonicByName('Ⅴ').symbol, diatonicByName('Ⅱm').symbol]);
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
  t.eq('コードの聴きくらべの名前が、計算と同じ（C・Dm / CM7・G7）', [arts(allCards.find((c) => c.id === 'c4-3'))[0].chords.map((x) => describeChord(x.notes.map(P)).symbol), arts(allCards.find((c) => c.id === 'c5-2'))[0].chords.map((x) => describeChord(x.notes.map(P)).symbol)], [['C', 'Dm'], ['CM7', 'G7']]);
  t.eq('順番の聴きくらべ（⑥）: 3つとも、同じ4つのコード（Ⅰ・Ⅳ・Ⅴ・Ⅵm）の並べかえ', arts(allCards.find((c) => c.id === 'c6-2'))[0].items.map((it) => [...it.cells].sort().join(',')), Array(3).fill(['Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅵm'].sort().join(',')));
}
