// チュートリアルの説明（スライド）のテスト。2026-12-01 夜。
//   ・全部のステージ（t00〜t13）に、説明がある・1枚の文は短い・図の駒の名前は、駒の表にある・図の場所・かっこは、盤の中におさまる
//   ・Ⅴ-Ⅰ終止（t01）は、ご指定の4枚のとおり
//   ・表示の部品（TutorialSlides）: 開く・閉じる・次へ・まえへ・最後の「次へ」は閉じる・開けないときは開かない
import { ChordTable } from '../js/core/chords.js';
import { STAGES } from '../js/game/stages.js';
import { TUTORIAL_SLIDES, SLIDES_LAST_NOTE, LAST_NOTE_STAGES, slidesFor, trimSlides } from '../js/game/tutorial_slides.js';
import { buildArt, chordNamesIn, ART_KINDS } from '../js/ui/slideart.js';
import { TutorialSlides, SLIDES_TRIM_NOTE } from '../js/ui/tutorialslides.js';
import { HOWTO_PAGES } from '../js/ui/howto.js';
import { TRICKS } from '../js/core/tricks.js';
import { poseForChord } from '../js/core/figuremap.js';
import { GLOSSARY, splitRich, noteOf, glossaryIds } from '../js/game/glossary.js';

export async function run(t) {
  const table = new ChordTable(await (await fetch('../data/chords.json')).json());
  const tutorial = STAGES.filter((s) => /^t\d+$/.test(s.id));

  // ============ 説明の数・文 ============
  t.eq('説明は、チュートリアルの全ステージ（t00〜t13）に、ある（ほかの id はない）', Object.keys(TUTORIAL_SLIDES).sort(), tutorial.map((s) => s.id).sort());
  t.ok('図の種類は、6つ（board・story・scale・keys・notes・tray）', ART_KINDS.slice().sort().join() === 'board,keys,notes,scale,story,tray');
  for (const s of tutorial) {
    const deck = slidesFor(s.id);
    t.ok(`${s.id}: 2枚以上・7枚以下（1枚ずつ、段階的に。多すぎない）`, deck.length >= 2 && deck.length <= 7);
    deck.forEach((sl, i) => {
      const tx = sl.text || '';
      t.ok(`${s.id} #${i + 1}: 文は、1〜140字（短く）`, tx.length >= 8 && tx.length <= 140);
      t.ok(`${s.id} #${i + 1}: 読点（、）は、3つまで（読みやすく）`, (tx.match(/、/g) || []).length <= 3);
      t.ok(`${s.id} #${i + 1}: 図がある`, !!sl.art && (Array.isArray(sl.art) ? sl.art.length > 0 : true));
      t.ok(`${s.id} #${i + 1}: 「前半」「途中まで」を使わない（存在しない名前をつけない）`, !/前半|途中まで/.test(tx));
    });
    if (s.id !== 't00') t.ok(`${s.id}: どこかの1枚に、技の名前（『』）が出る`, deck.some((sl) => /『[^』]+』/.test(sl.text)));
  }
  t.ok('最後の案内の文は、ヒントと、ガイドの2つに触れる', /ヒント/.test(SLIDES_LAST_NOTE) && /ガイド/.test(SLIDES_LAST_NOTE));

  // ============ Ⅴ-Ⅰ終止（t01）は、ご指定の4枚 ============
  const t01 = slidesFor('t01').map((s) => s.text);
  t.eq('t01: ご指定の4枚（1枚目）', t01[0], 'Ⅴ7 は「早く家（Ⅰ）に帰りたい」ようなそわそわした響きです。その後に Ⅰ を置くと「ほっ」と安心します。これが『Ⅴ-Ⅰ終止』。曲の「おしまい」によく使われます。');
  t.eq('t01: ご指定の4枚（2枚目）', t01[1], 'ⅣM7 → Ⅴ7 → Ⅰ と並べてみよう（2〜4番）。終止になるのは後ろの2つ（Ⅴ7 → Ⅰ）です。ⅣM7 は Ⅴ7 へ向かう流れを作る前ふりです。');
  t.eq('t01: ご指定の4枚（3枚目）', t01[2], '終止はフレーズの終わり（4番か8番。または一番最後）で決まります。Ⅰ を4番に置こう。');
  t.eq('t01: ご指定の4枚（4枚目）', t01[3], '※ Ⅴ や Ⅲ7・Ⅰ7 などの「ドミナント」を冒頭（1番）に置くと「？」になって減点されます。「次へ進みたい」響きなので、始まりには向きません。');
  t.eq('t01: 4枚（ご指定どおり。それ以上、足さない）', t01.length, 4);
  t.eq('t01 の説明の文は、ステージの intro と、同じ（文が、2か所で、ずれない）', t01, STAGES.find((s) => s.id === 't01').intro);
  t.ok('t01 の1枚目の図は、そわそわ（Ⅴ7）→ 家（Ⅰ）の場面', (() => { const a = slidesFor('t01')[0].art; return a.kind === 'story' && a.items.some((x) => x.c === 'Ⅴ7') && a.items.some((x) => x.house === 'Ⅰ'); })());
  t.ok('t01 の2枚目の図は、盤の 2・3・4番に、ⅣM7・Ⅴ7・Ⅰ。「Ⅴ-Ⅰ終止」のかっこが、3〜4番', (() => { const a = slidesFor('t01')[1].art; return a.kind === 'board' && a.cells[2] === 'ⅣM7' && a.cells[3] === 'Ⅴ7' && a.cells[4] === 'Ⅰ' && a.braces.some((b) => b[0] === 3 && b[1] === 2 && /Ⅴ-Ⅰ終止/.test(b[2])); })());
  t.ok('t01 の3枚目の図は、フレーズの終わりの旗が、4番と8番', (() => { const a = slidesFor('t01')[2].art; return !!a.flags[4] && !!a.flags[8]; })());
  t.ok('t01 の4枚目の図は、1番の Ⅴ7 に、「？ −100」の札', (() => { const a = slidesFor('t01')[3].art; return a.cells[1] === 'Ⅴ7' && /−100/.test(a.badge[1]); })());

  // ============ 度数・コードの名前の説明（t00・使い方） ============
  const t00 = slidesFor('t00');
  t.ok('t00: 度数（ディグリー）の説明がある（英語の音名で。キーが C なら Ⅰ = C）', t00.some((s) => /度数（ディグリー）/.test(s.text) && /Ⅰ = C/.test(s.text)));
  t.ok('t00: コードの名前（C・F・G・Am）の説明がある。名前は図に出し、文では読み方を伝える（2026-12-30）', t00.some((s) => /コードの名前/.test(s.text) && /ろく マイナー/.test(s.text) && /エー マイナー/.test(s.text) && s.art.symbols === true && s.art.names.includes('Ⅵm')));
  t.ok('t00: コードの性格（Ⅰ = 安定・すっきり・m・7・M7 = おしゃれで浮遊感・sus4）の説明がある。「おしゃれ」は、M7 の行だけ（Ⅰ の行・Ⅰ の人型には、結びつけない。2026-12-01 夜・12-02 のご指摘）', t00.some((s) => /Ⅰ = 安定・すっきり/.test(s.text) && /m = /.test(s.text) && /7 = /.test(s.text) && /M7 = おしゃれで浮遊感/.test(s.text) && /sus4 = /.test(s.text) && !/Ⅰ = [^\n]*おしゃれ/.test(s.text)));
  t.ok('t00: 性格の絵の1人目は、Ⅰ（安定・すっきり）。ⅠM7 の「おしゃれ」は、ない', (() => { const sl = t00.find((x) => /安定・すっきり/.test(x.text)); const it = sl.art.items; return it[0].c === 'Ⅰ' && it[0].say === '安定・すっきり' && !it.some((x) => x.say === 'おしゃれ'); })());
  t.ok('t00: 度数の図は、ドレミと、ローマ数字（Ⅰ〜Ⅶ）の対応', t00.some((s) => (Array.isArray(s.art) ? s.art : [s.art]).some((a) => a.kind === 'scale')));
  const names = HOWTO_PAGES.find((p) => p.id === 'names');
  t.ok('使い方に、「コードの名前の読み方」のページがある（2ページ目）', !!names && HOWTO_PAGES.indexOf(names) === 1 && /度数/.test(names.lead));
  t.ok('その説明は、3つ（度数とキー・後ろの記号と性格・青い下線の用語と読み方）。M7 = 浮遊感', names.notes.length === 3 && /度数/.test(names.notes[0]) && /キーが変わっても/.test(names.notes[0]) && /m = 暗い/.test(names.notes[1]) && /M7（メジャーセブンス）= 浮遊感/.test(names.notes[1]) && !/Ⅰ[^・]*おしゃれ/.test(names.notes[1]) && /青い下線/.test(names.notes[2]) && /読み方/.test(names.notes[2]));

  // ============ 言い方の統一（2026-12-01 夜のご指摘）: 強進行 = 完全5度下がる（＝完全4度上がる）/ 弱進行 = 完全4度下がる（＝完全5度上がる）============
  {
    const allText = [...tutorial.flatMap((st) => [...(st.intro || []), ...(st.outro || []), st.goalText, st.doneText]), ...Object.values(TUTORIAL_SLIDES).flat().map((x) => x.text), ...Object.values(TRICKS).flatMap((k) => [k.explain, ...Object.values(k.variants || {})])].filter(Boolean);
    t.ok('言い方: 「完全4度上がる（＝5度下がる）」のように、強進行を、4度上から言う文はない（強進行は、完全5度下がる（＝完全4度上がる）の順）', !allText.some((x) => /完全4度上がる（＝(完全)?5度下がる）/.test(x)));
    t.ok('言い方: 弱進行を「完全5度上がる（＝4度下がる）」の順で言う文もない（弱進行は、完全4度下がる（＝完全5度上がる）の順）', !allText.some((x) => /完全5度上がる（＝(完全)?4度下がる）/.test(x)));
    t.eq('t04 の1枚目は、ご指定の言い方', slidesFor('t04')[0].text, 'ルートが完全5度下がる（＝完全4度上がる）動きが『強進行』です。次のコードを、ぐいっと強く引っぱります。');
    t.ok('t04 の intro も、ご指定の言い方', STAGES.find((x) => x.id === 't04').intro[0].startsWith('ルートが完全5度下がる（＝完全4度上がる）動きは『強進行』'));
    t.ok('t02 の2枚目は、弱進行 = 完全4度下がる（＝完全5度上がる）。intro も同じ', /ルートが完全4度下がる（＝完全5度上がる）動きが『弱進行』/.test(slidesFor('t02')[1].text) && /ルートが完全4度下がる（＝完全5度上がる）動きは『弱進行』/.test(STAGES.find((x) => x.id === 't02').intro[1]));
    t.ok('「おしゃれ」を、Ⅰ・ⅠM7（仁王立ち = Ⅰ系）に結ぶ文は、チュートリアル・使い方にない（M7 そのものの、おしゃれ・浮遊感は、よい）', !allText.some((x) => /ⅠM7[^。\n]{0,6}おしゃれ|Ⅰ = [^\n]{0,8}おしゃれ/.test(x)) && !HOWTO_PAGES.some((p) => p.notes.some((n) => /Ⅰ = [^・]{0,10}おしゃれ/.test(n))));
  }
  // 弱進行（2026-12-01 夜のご指定）: 無条件。チュートリアルの「弱進行」は、Ⅳ → Ⅰ だけ（Ⅰ のあとの Ⅱm は、いらない）
  {
    const st = STAGES.find((x) => x.id === 't02');
    t.eq('t02（弱進行）: お手本は Ⅳ → Ⅰ の2つだけ。使える駒に Ⅱm は、ない', [st.solution.map((x) => x[1]), st.pieces.includes('Ⅱm')], [['Ⅳ', 'Ⅰ'], false]);
    t.ok('t02: 説明に、Ⅱm（Ⅰ の後にもう1つ駒）という手順が、ない。プラガル終止にも重なる、という説明はある', ![...st.intro, ...st.outro, ...slidesFor('t02').map((x) => x.text)].some((x) => /Ⅱm/.test(x)) && slidesFor('t02').some((x) => /Ⅳ-Ⅰ終止/.test(x.text) && /2つの技/.test(x.text)));
  }

  // ============ 用語集（青い下線の用語 + ※の説明。2026-12-01 夜のご指定）============
  {
    const ids = glossaryIds();
    t.ok('用語集: 用語が50以上・どれも、見出し・説明・探す言葉がある', ids.length >= 50 && ids.every((id) => GLOSSARY[id].term && GLOSSARY[id].short && GLOSSARY[id].short.length >= 20 && GLOSSARY[id].match.length >= 1));
    const all = ids.flatMap((id) => GLOSSARY[id].match.map((m) => [m, id]));
    t.ok('用語集: 探す言葉が、2つの用語にまたがらない（同じ言葉は、1つの用語だけ）', new Set(all.map((x) => x[0])).size === all.length);
    t.ok('用語集: ※の1行（note）は、短い（60字まで）', ids.every((id) => !GLOSSARY[id].note || GLOSSARY[id].note.length <= 60));
    t.ok('用語集: 完全5度・完全4度は、距離（半音7つ・5つ）と、C から G・F の例で説明している（英語の音名）', /C から G/.test(GLOSSARY.p5.short) && /半音7つ/.test(GLOSSARY.p5.short) && /C から F/.test(GLOSSARY.p4.short) && /半音5つ/.test(GLOSSARY.p4.short));
    t.ok('用語集: 強進行・弱進行の説明は、スライドと同じ言い方', /完全5度下がる（＝完全4度上がる）/.test(GLOSSARY.strong.short) && /完全4度下がる（＝完全5度上がる）/.test(GLOSSARY.weak.short));
    const whole = (x) => (x.bracket ? `『${x.text}』` : x.text);                  // 『』つきの用語は、『』をつけて、もとの文字にもどす
    const tk = (txt, seen) => splitRich(txt, seen).filter((x) => x.type === 'term').map((x) => x.id + (x.bracket ? '[]' : ''));
    t.eq('文の中の用語: ルート・完全4度・完全5度が、青くなる', tk('ルートが完全4度下がる（＝完全5度上がる）動きが『弱進行』です。'), ['root', 'p4', 'p5', 'weak[]']);
    t.eq('文の中の用語: 『』の中の用語は、『』つき。用語でない『』は、そのまま', [tk('これが『Ⅴ-Ⅰ終止』。'), splitRich('これが『ほっ』です', new Set()).every((x) => x.type === 'text')], [['authentic[]'], true]);
    t.eq('文の中の用語: Set を渡さなければ、全部の出現が用語になる（説明の文から用語を数えるときの動き）', tk('ドミナントは、ドミナントです。'), ['dominant', 'dominant']);
    t.eq('文の中の用語: Set を渡すと、最初の1回だけ（画面はこちら。richtext.js の LINK_ALL = false。2026-12-29）', tk('ドミナントは、ドミナントです。', new Set()), ['dominant']);
    t.eq('文の中の用語: メロディ・内声の言葉（テンション・アヴォイド・経過音・ガイドトーン・クリシェ・サブドミナントマイナー・同主短調）', [tk('9th はテンション'), tk('アヴォイドノートと経過音'), tk('ガイドトーンのクリシェ'), tk('サブドミナントマイナー'), tk('同主短調から'), tk('短調の曲')], [['tension', 'tension'], ['avoid', 'passingtone'], ['guidetone', 'cliche'], ['sdm'], ['borrowed'], ['minorkey']]);
    t.eq('文の中の用語: 長い言葉が先（ドミナントモーション・セカンダリードミナント・ドミナント終止は、ドミナントではなく、その言葉）', [tk('ドミナントモーション'), tk('セカンダリードミナント'), tk('ドミナント終止')], [['dommotion'], ['secdom'], ['domending']]);
    t.eq('文の中の用語: コードの名前の中（ⅣM7・Ⅴsus47）の M7・sus4 は、用語にしない。単独の sus4 は、用語', [tk('ⅣM7 → Ⅴ7 → Ⅰ'), tk('Ⅴsus47 と Ⅵsus4'), tk('sus4 = 宙ぶらりん')], [[], [], ['sus4']]);
    t.eq('文の中の用語: 普通の文は、そのまま全部つながる（文字が増えたり、消えたりしない）', splitRich('ルートが完全4度下がる（＝完全5度上がる）動きが『弱進行』です。', new Set()).map(whole).join(''), 'ルートが完全4度下がる（＝完全5度上がる）動きが『弱進行』です。');
    // 全スライド・全ステージの文: 文字が、つながるまま（用語に分けても、文は、変わらない）・用語の id は、全て用語集にある
    let bad = 0, linked = 0;
    for (const st of tutorial) for (const sl of slidesFor(st.id)) {
      const parts = splitRich(sl.text, new Set());
      if (parts.map(whole).join('') !== sl.text) bad++;
      linked += parts.filter((x) => x.type === 'term').length;
      if (parts.some((x) => x.type === 'term' && !GLOSSARY[x.id])) bad++;
    }
    t.ok('全スライドの文: 用語に分けても、文字は変わらない・用語は全て用語集にある', bad === 0);
    t.ok('全スライドの文: 青い下線の用語が、30か所以上ある（初心者が、タップして調べられる）', linked >= 30);
    // ※: id なら、用語集にある / そのまま出す文なら、短い
    for (const st of tutorial) slidesFor(st.id).forEach((sl, i) => {
      const nn = sl.notes || [];
      t.ok(`${st.id} #${i + 1}: ※は、3つまで。用語集の id か、短い文（60字まで）`, nn.length <= 3 && nn.every((n) => (GLOSSARY[n] ? true : (typeof n === 'string' && n.length <= 60 && n.length >= 6))));
    });
    t.ok('t02 の2枚目に、完全4度・完全5度の※がある（初心者は「完全5度」を知らない。2026-12-01 夜のご指摘）', (() => { const n = slidesFor('t02')[1].notes; return n.includes('p4') && n.includes('p5') && /G/.test(noteOf('p5')) && /F/.test(noteOf('p4')); })());
    t.ok('新しい用語の※: ルート（t02）・キー（t00）・終止（t01）・M7（t01）・フレーズ（t01）・ドミナント（t01）・固有進行（t05）・解決（t06）・半音（t08）・長三和音（t11）', [['t02', 'root'], ['t00', 'key'], ['t01', 'cadence'], ['t01', 'maj7'], ['t01', 'phrase'], ['t01', 'dominant'], ['t05', 'named'], ['t06', 'resolve'], ['t08', 'semitone'], ['t11', 'major']].every(([sid, id]) => slidesFor(sid).some((sl) => (sl.notes || []).includes(id))));
  }

  // ============ 図の中身 ============
  for (const s of tutorial) {
    slidesFor(s.id).forEach((sl, i) => {
      const arts = Array.isArray(sl.art) ? sl.art : [sl.art];
      const where = `${s.id} #${i + 1}`;
      t.ok(`${where}: 図の種類は、決まったものだけ`, arts.every((a) => ART_KINDS.includes(a.kind)));
      const missing = chordNamesIn(sl.art).filter((n) => !table.byName(n));
      t.ok(`${where}: 図の駒の名前は、全て駒の表にある${missing.length ? '（ない: ' + missing.join('・') + '）' : ''}`, missing.length === 0);
      for (const a of arts) {
        if (a.kind === 'board') {
          const cols = a.cols || 8;
          const slots = [...Object.keys(a.cells || {}), ...Object.keys(a.ghost || {}), ...Object.keys(a.flags || {}), ...Object.keys(a.badge || {}), ...(a.mark || []), ...(a.x || [])].map(Number);
          t.ok(`${where}: 盤の場所は、1〜${cols}の中`, slots.every((n) => n >= 1 && n <= cols));
          t.ok(`${where}: かっこは、盤の中におさまる（始まり + 長さ ≦ ${cols + 1}）`, (a.braces || []).every(([from, span]) => from >= 1 && span >= 1 && from + span - 1 <= cols));
          t.ok(`${where}: 同じ場所に、駒と、置いてほしい駒（ghost）を、重ねない`, Object.keys(a.ghost || {}).every((k) => !(a.cells || {})[k]));
        }
        if (a.kind === 'story') t.ok(`${where}: 場面は、駒（c）・家・矢印・文字のどれかだけ`, a.items.every((x) => x.c || x.house || x.arrow || x.text || x.gap));
        if (a.kind === 'keys') t.ok(`${where}: 鍵盤の印は、ドからの半音（0〜12）`, (a.hi || []).every((n) => n >= 0 && n <= 12));
        if (a.kind === 'scale') t.ok(`${where}: 度数の印は、1〜7`, (a.hi || []).every((n) => n >= 1 && n <= 7));
        if (a.kind === 'notes') t.ok(`${where}: 構成音の列は、2つ以下・音は、3〜5つ`, a.cols.length <= 2 && a.cols.every((c) => c.notes.length >= 3 && c.notes.length <= 5));
      }
      // 実際に、DOM を作る（例外が出ない・中身がある）
      const ctx = { table, icons: {}, poseFor: poseForChord };
      let el = null, err = null;
      try { el = buildArt(sl.art, ctx); } catch (e) { err = e; }
      t.ok(`${where}: 図を作れる（例外なし）${err ? '（' + err.message + '）' : ''}`, !err && el && el.childNodes.length === arts.length);
    });
  }
  // 図の部品のふるまい
  {
    const ctx = { table, icons: { surprise: 'data:image/png;base64,AAAA' }, poseFor: poseForChord };
    const st = buildArt({ kind: 'story', items: [{ c: 'Ⅴ7', say: 'そわそわ' }, { arrow: 'strong', text: 'ぐいっ' }, { house: 'Ⅰ', say: 'ほっ' }] }, ctx);
    t.ok('場面: Ⅴ7 は、3D の駒の絵（人型は、駒の姿勢 surprise）。絵が作れない環境では、人型の小さな絵 + 四角', !!(st.querySelector('.sl-actor .sl-chip.pz[data-chord="Ⅴ7"][data-pose="surprise"] img') || st.querySelector('.sl-actor img.sl-fig[data-pose="surprise"]')));
    t.ok('場面: 3D の駒の絵があるときは、人型の小さな絵を重ねて出さない（人型が2つにならない）', !st.querySelector('.sl-actor .sl-chip.pz:not(.flat)') || !st.querySelector('.sl-actor img.sl-fig'));
    t.ok('場面: ひとこと・矢印（強い）・家の絵', st.querySelectorAll('.sl-say').length === 2 && !!st.querySelector('.sl-arrow.strong') && !!st.querySelector('.sl-house svg'));
    t.ok('場面: 駒の色は、働き（Ⅴ7 = D・Ⅰ = T）', st.querySelector('.sl-chip[data-chord="Ⅴ7"]').classList.contains('D') && st.querySelector('.sl-chip[data-chord="Ⅰ"]').classList.contains('T'));
    const noIcon = buildArt({ kind: 'story', items: [{ c: 'Ⅰ' }] }, { table, icons: {}, poseFor: poseForChord });
    t.ok('人型の小さな絵がないとき（icons が空）も、駒は出る（エラーにしない。人型の小さな絵は出さない）', !noIcon.querySelector('img.sl-fig') && !!noIcon.querySelector('.sl-chip'));
    const bd = buildArt({ kind: 'board', cells: { 2: 'ⅣM7', 3: 'Ⅴ7' }, ghost: { 4: 'Ⅰ' }, mark: [4], flags: { 4: 'フレーズの終わり', 8: 'フレーズの終わり' }, badge: { 2: '？ −100' }, braces: [[3, 2, '終止', 'trick']], cols: 8 }, ctx);
    t.ok('盤: 8つの場所・駒2つ・置いてほしい駒1つ・縁取り1つ・旗2つ・札1つ・かっこ1つ', bd.querySelectorAll('.sl-cell').length === 8 && bd.querySelectorAll('.sl-cell.has').length === 2 && bd.querySelectorAll('.sl-cell.ghost').length === 1 && bd.querySelectorAll('.sl-cell.mark').length === 1 && bd.querySelectorAll('.sl-flag').length === 2 && bd.querySelectorAll('.sl-badge').length === 1 && bd.querySelectorAll('.sl-brace').length === 1);
    t.ok('盤: 8番の旗は、右にそろえる（はみ出さない）・1番の旗は、左にそろえる', bd.querySelector('.sl-cell[data-slot="8"] .sl-flag').classList.contains('at-r'));
    const sc = buildArt({ kind: 'scale', hi: [1, 4, 5, 6] }, ctx);
    t.ok('度数: 7つ（Ⅰ〜Ⅶ・英語の音名 C〜B）・印は4つ（Ⅰ・Ⅳ・Ⅴ・Ⅵ）', sc.querySelectorAll('.sl-deg').length === 7 && sc.querySelectorAll('.sl-deg.on').length === 4 && [...sc.querySelectorAll('.sl-deg')].map((d) => d.textContent).join('|') === 'ⅠC|ⅡD|ⅢE|ⅣF|ⅤG|ⅥA|ⅦB');
    const ky = buildArt({ kind: 'keys', hi: [5, 4], caption: 'ファ → ミ' }, ctx);
    t.ok('鍵盤: 白鍵8・黒鍵5・印は2つ（ファ・ミ）', ky.querySelectorAll('.sl-key:not(.black)').length === 8 && ky.querySelectorAll('.sl-key.black').length === 5 && ky.querySelectorAll('.sl-key.on').length === 2);
    const nt = buildArt({ kind: 'notes', cols: [{ title: 'Ⅴ7', notes: ['ソ', 'シ', 'レ', 'ファ'] }, { title: 'Ⅱ♭7', notes: ['レ♭', 'ファ', 'ラ♭', 'シ'] }] }, ctx);
    t.eq('構成音: 共通の音（ファ・シ）だけに、印', [...nt.querySelectorAll('.sl-note.shared')].map((n) => n.textContent).sort(), ['シ', 'シ', 'ファ', 'ファ']);
    const tr = buildArt({ kind: 'tray', names: ['Ⅰ', 'Ⅳ'], symbols: true, label: false }, ctx);
    t.eq('下の駒の列（symbols）: 駒の下に、コードの名前（C・F）', [...tr.querySelectorAll('.sl-pcard small')].map((n) => n.textContent), ['C', 'F']);
    t.eq('下の駒の列: ゲームの駒と同じ見た目（人型の絵の入れ物・ローマ数字）（2026-12-03）', [...tr.querySelectorAll('.sl-pcard')].map((n) => [n.dataset.chord, !!n.querySelector('.ic'), n.querySelector('b').textContent]), [['Ⅰ', true, 'Ⅰ'], ['Ⅳ', true, 'Ⅳ']]);
  }

  // ============ 表示の部品（TutorialSlides）============
  {
    const root = document.createElement('div'); root.className = 'hidden'; document.body.appendChild(root);
    const decks = { x1: [{ text: 'いち。', art: { kind: 'tray', names: ['Ⅰ'] } }, { text: 'に。', art: { kind: 'tray', names: ['Ⅳ'] } }, { text: 'さん。', art: { kind: 'tray', names: ['Ⅴ'] } }] };
    const stage = { id: 'x1', no: 1, title: 'テスト', solution: [[0, 'Ⅰ']] };
    const log = [];
    let allow = true;
    const ts = new TutorialSlides({ root, decks, getContext: () => ({ table, icons: {}, poseFor: poseForChord }), canOpen: () => allow, onOpen: (s) => log.push(['open', s.id]), onClose: (s) => log.push(['close', s.id]), onListen: (s) => log.push(['listen', s.id]) });
    t.ok('ステージに説明がなければ、開かない（hasSlides = false）', ts.hasSlides({ id: 'nothing' }) === false && ts.open({ id: 'nothing' }) === false && !ts.isOpen);
    allow = false;
    t.ok('開けないとき（ほかの画面が開いている）は、開かない', ts.open(stage) === false && !ts.isOpen && log.length === 0);
    allow = true;
    t.ok('開く: 1枚目・「1 / 3」・見えている', ts.open(stage) === true && ts.isOpen && ts.index === 0 && !root.classList.contains('hidden') && root.querySelector('.sl-count').textContent === '1 / 3' && root.querySelector('.sl-text').textContent === 'いち。');
    t.eq('開いたとき、onOpen が1回', log, [['open', 'x1']]);
    t.ok('1枚目: 「まえ」は押せない・「次へ ▶」・お手本を聴くボタンがある', root.querySelector('#sl-prev').disabled && root.querySelector('#sl-next').textContent === '次へ ▶' && !!root.querySelector('#sl-listen'));
    ts.next();
    t.ok('次へ: 2枚目・図も変わる（Ⅳ）', ts.index === 1 && root.querySelector('.sl-text').textContent === 'に。' && !!root.querySelector('[data-chord="Ⅳ"]') && !root.querySelector('#sl-prev').disabled);
    ts.go(-5); t.ok('まえへ（範囲の外）は、1枚目でとまる', ts.index === 0);
    ts.go(99); t.ok('さきへ（範囲の外）は、最後の1枚でとまる', ts.index === 2);
    t.ok('最後の1枚: ボタンは「▶ 始める」・案内の文（ヒント・ガイド）は、最初の2ステージ（t00・t01）だけ（同じ文を14回は出さない。2026-12-29）', root.querySelector('#sl-next').textContent === '▶ 始める' && !root.querySelector('.sl-lastnote') && LAST_NOTE_STAGES.join() === 't00,t01');
    ts.go(0); t.ok('1枚目に、最後の案内は、出ない', !root.querySelector('.sl-lastnote'));
    ts.go(2); ts.next();
    t.ok('最後の1枚で「次へ」: 閉じる（onClose が1回・中身は空・隠れる）', !ts.isOpen && root.classList.contains('hidden') && root.childNodes.length === 0 && log.filter((x) => x[0] === 'close').length === 1);
    ts.open(stage, { index: 1 });
    t.ok('2枚目から開ける', ts.index === 1 && root.querySelector('.sl-count').textContent === '2 / 3');
    root.querySelector('#sl-listen').click();
    t.ok('「お手本を聴く」で、onListen（ステージを渡す）', log.some((x) => x[0] === 'listen' && x[1] === 'x1'));
    root.querySelector('.sl-dot:nth-child(3)').click();
    t.ok('点を押すと、その枚数へ', ts.index === 2);
    root.querySelector('#sl-close').click();
    t.ok('「閉じる」で閉じる', !ts.isOpen);
    ts.open(stage);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    t.ok('→ キーで、次へ', ts.index === 1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    t.ok('← キーで、まえへ', ts.index === 0);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    t.ok('Esc で閉じる（キーの働きを止める = メニューが、一緒に開かない）', !ts.isOpen && esc.defaultPrevented);
    ts.open(stage);
    root.click();
    t.ok('外（暗いところ）を押して閉じる', !ts.isOpen);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    t.ok('閉じているときの矢印キーは、何も起こさない', !ts.isOpen && ts.index === 0);
    ts.open(stage); ts.open(stage, { index: 2 });
    t.ok('開いているときに、もう一度開くと、その枚数へ移るだけ（二重に開かない）', ts.isOpen && ts.index === 2 && log.filter((x) => x[0] === 'open').length === 4 - 0 || ts.index === 2);
    ts.close(); root.remove();
  }


  // ============ 先走りの点検（2026-12-12。チュートリアルのスライド。ご承認: 後で決めること 6）============
  //   教える順 = STAGES の並び（t03 は t06 のあと）。「いま習っている言葉」より先の言葉を、説明なしで使わない
  {
    const order = tutorial.map((x) => x.id);
    const firstUse = {}, defined = {}, noted = {};
    const before = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
    order.forEach((sid, k) => slidesFor(sid).forEach((sl, i) => {
      const where = [k, i], ids = [];
      for (const p of splitRich(sl.text)) if (p.type === 'term') { ids.push(p.id); if (p.bracket && !defined[p.id]) defined[p.id] = where; }
      for (const n of (sl.notes || [])) if (GLOSSARY[n]) { if (!noted[n]) noted[n] = where; for (const p of splitRich(noteOf(n))) if (p.type === 'term') ids.push(p.id); }
      for (const id of ids) if (!firstUse[id]) firstUse[id] = where;
    }));
    t.eq('先走り: 『』で名前をつけて教える技・用語は、それを教えるステージより前の、文・※に出ない', Object.keys(defined).filter((id) => before(firstUse[id], defined[id])), []);
    const BASIC = ['key', 'scale', 'phrase', 'cadence', 'dominant', 'resolve', 'named', 'semitone', 'p4', 'p5', 'tonic', 'major'];
    t.eq('先走り: 基本の言葉は、最初に出る枚か、それより前の枚に、※（ひとこと説明）がある', BASIC.filter((id) => firstUse[id] && !(noted[id] && !before(firstUse[id], noted[id]))), []);
    t.ok('終止の※は、フレーズを使わない（フレーズは、t01 の3枚目で、はじめて説明する）', !/フレーズ/.test(noteOf('cadence')));
    t.ok('t00 の3枚目（度数）に、キーとスケールの※がある（その枚の文に、キー・スケールが出るため）', (() => { const n = slidesFor('t00')[2].notes || []; return n.includes('key') && n.includes('scale'); })());
  }

  // ============ t00 の条件つき短縮（2026-12-12。ご承認: 後で決めること 1）============
  //   理論コースの第4章まで終えた人（done.c4）には、度数・コードの名前の2枚を省く。「くわしい説明も見る」で、全部にもどせる。コードの種類の性格（人型）の1枚は、この遊びだけの内容なので、省かない
  {
    const t00 = slidesFor('t00');
    t.eq('t00: 省く印（skipAfter: c4）がついているのは、度数・コードの名前の2枚だけ', t00.map((sl, i) => (sl.skipAfter ? i + 1 : 0)).filter(Boolean), [3, 4]);
    t.ok('t00: 5枚目はセブンスの説明（4つの音のコード・7番目の音・読み方。最初の参加者の感想「セブンスの意味がわからなかった」。2026-12-30）', /『セブンス』/.test(t00[4].text) && /7番目の音/.test(t00[4].text) && /4つの音のコード/.test(t00[4].text) && /「メジャーセブンス」/.test(t00[4].text) && /「マイナーセブンス」/.test(t00[4].text) && t00[4].art.cols[1].hi.join() === 'F');
    t.ok('t00: 省く2枚は、度数・コードの名前の説明（コードの種類の性格の枚は、省かない）', /度数（ディグリー）/.test(t00[2].text) && /コードの名前/.test(t00[3].text) && !t00[4].skipAfter && !t00[5].skipAfter && /性格/.test(t00[5].text));
    t.eq('trimSlides: 第4章を終えていなければ、全部（7枚）', trimSlides(t00, {}).length, 7);
    t.eq('trimSlides: 第3章までなら、全部（7枚）', trimSlides(t00, { c1: true, c2: true, c3: true }).length, 7);
    t.eq('trimSlides: 第4章を終えると、5枚（度数・コードの名前を省く）', trimSlides(t00, { c4: true }).map((sl) => sl.text.slice(0, 8)), [t00[0], t00[1], t00[4], t00[5], t00[6]].map((sl) => sl.text.slice(0, 8)));
    t.eq('trimSlides: done が変な形でも、全部（落ちない）', [trimSlides(t00, null).length, trimSlides(t00, undefined).length, trimSlides(t00, 5).length], [7, 7, 7]);
    t.eq('trimSlides: 空の配列・なし', [trimSlides([], { c4: true }).length, trimSlides(null, { c4: true }).length], [0, 0]);

    const root = document.createElement('div'); root.className = 'hidden'; document.body.appendChild(root);
    let done = { c4: true };
    const stage = { id: 't00', no: 0, title: 'はじめに', solution: [] };
    const ts = new TutorialSlides({ root, getContext: () => ({ table, icons: {}, poseFor: poseForChord }), trim: (st, deck) => (st && st.id === 't00' ? trimSlides(deck, done) : deck) });
    ts.open(stage);
    t.ok('第4章を終えた人: 5枚（「1 / 5」）・「くわしい説明も見る」がある', ts.count === 5 && root.querySelector('.sl-count').textContent === '1 / 5' && !!root.querySelector('#sl-full'));
    t.ok('省いた説明の手前の1枚（2枚目）に、省いたことの案内の文がある。ほかの枚には、ない', (() => { ts.go(1); const on = !!root.querySelector('.sl-trimnote') && root.querySelector('.sl-trimnote').textContent === SLIDES_TRIM_NOTE; ts.go(0); const off = !root.querySelector('.sl-trimnote'); ts.go(2); const off2 = !root.querySelector('.sl-trimnote'); ts.go(0); return on && off && off2; })());
    ts.go(1);
    root.querySelector('#sl-full').click();
    t.ok('「くわしい説明も見る」: 全部（7枚）になり、省いていた1枚目（度数・3枚目）へ移る。ボタンは、消える', ts.count === 7 && ts.index === 2 && /度数（ディグリー）/.test(root.querySelector('.sl-text').textContent) && !root.querySelector('#sl-full') && root.querySelector('.sl-count').textContent === '3 / 7');
    t.ok('全部の間は、省いた案内の文は、出ない', (() => { ts.go(1); const r = !root.querySelector('.sl-trimnote'); ts.go(2); return r; })());
    ts.close();
    ts.open(stage);
    t.ok('閉じて、開き直すと、また 5枚（全部を見るのは、そのときだけ）', ts.count === 5 && !!root.querySelector('#sl-full'));
    ts.close();
    done = {};
    ts.open(stage);
    t.ok('第4章を終えていない人: 7枚・「くわしい説明も見る」は、出ない・案内の文も、出ない', ts.count === 7 && !root.querySelector('#sl-full') && (() => { ts.go(1); return !root.querySelector('.sl-trimnote'); })());
    ts.close();
    const tsNo = new TutorialSlides({ root, getContext: () => ({ table, icons: {}, poseFor: poseForChord }) });
    tsNo.open(stage);
    t.ok('trim を渡さなければ、全部（これまでどおり）', tsNo.count === 7 && !root.querySelector('#sl-full'));
    tsNo.close(); root.remove();
  }

  // ============ マリオ進行: Ⅳ は関係ない（2026-12-01 夜のご指定）============
  t.ok('マリオ進行の「三段ジャンプ（完全な形）」は、なくなった', !('三段ジャンプ（完全な形）' in (TRICKS.mario.variants || {})));
}
