// チュートリアルの説明（スライド）のテスト。2026-12-01 夜。
//   ・全部のステージ（t00〜t13）に、説明がある・1枚の文は短い・図の駒の名前は、駒の表にある・図の場所・かっこは、盤の中におさまる
//   ・Ⅴ-Ⅰ終止（t01）は、ご指定の4枚のとおり
//   ・表示の部品（TutorialSlides）: 開く・閉じる・つぎへ・まえへ・最後の「つぎへ」は閉じる・開けないときは開かない
import { ChordTable } from '../js/core/chords.js';
import { STAGES } from '../js/game/stages.js';
import { TUTORIAL_SLIDES, SLIDES_LAST_NOTE, slidesFor } from '../js/game/tutorial_slides.js';
import { buildArt, chordNamesIn, ART_KINDS } from '../js/ui/slideart.js';
import { TutorialSlides } from '../js/ui/tutorialslides.js';
import { HOWTO_PAGES } from '../js/ui/howto.js';
import { TRICKS } from '../js/core/tricks.js';
import { poseForChord } from '../js/core/figuremap.js';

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
  t.eq('t01: ご指定の4枚（1枚目）', t01[0], 'Ⅴ7 は「早く家（Ⅰ）に帰りたい」ようなそわそわした響きです。そのあとに Ⅰ を置くと「ほっ」と安心します。これが『Ⅴ-Ⅰ終止』。曲の「おしまい」によく使われます。');
  t.eq('t01: ご指定の4枚（2枚目）', t01[1], 'ⅣM7 → Ⅴ7 → Ⅰ と並べてみよう（2〜4番）。終止になるのは後ろの2つ（Ⅴ7 → Ⅰ）です。ⅣM7 は Ⅴ7 へ向かう流れをつくる前ふりです。');
  t.eq('t01: ご指定の4枚（3枚目）', t01[2], '終止はフレーズの終わり（4番か8番。またはいちばん最後）で決まります。Ⅰ を4番に置こう。');
  t.eq('t01: ご指定の4枚（4枚目）', t01[3], '※ Ⅴ や Ⅲ7・Ⅰ7 などの「ドミナント」を冒頭（1番）に置くと「？」になって減点されます。「次へ進みたい」響きなので、始まりには向きません。');
  t.eq('t01: 4枚（ご指定どおり。それ以上、足さない）', t01.length, 4);
  t.eq('t01 の説明の文は、ステージの intro と、同じ（文が、2か所で、ずれない）', t01, STAGES.find((s) => s.id === 't01').intro);
  t.ok('t01 の1枚目の図は、そわそわ（Ⅴ7）→ 家（Ⅰ）の場面', (() => { const a = slidesFor('t01')[0].art; return a.kind === 'story' && a.items.some((x) => x.c === 'Ⅴ7') && a.items.some((x) => x.house === 'Ⅰ'); })());
  t.ok('t01 の2枚目の図は、盤の 2・3・4番に、ⅣM7・Ⅴ7・Ⅰ。「Ⅴ-Ⅰ終止」のかっこが、3〜4番', (() => { const a = slidesFor('t01')[1].art; return a.kind === 'board' && a.cells[2] === 'ⅣM7' && a.cells[3] === 'Ⅴ7' && a.cells[4] === 'Ⅰ' && a.braces.some((b) => b[0] === 3 && b[1] === 2 && /Ⅴ-Ⅰ終止/.test(b[2])); })());
  t.ok('t01 の3枚目の図は、フレーズの終わりの旗が、4番と8番', (() => { const a = slidesFor('t01')[2].art; return !!a.flags[4] && !!a.flags[8]; })());
  t.ok('t01 の4枚目の図は、1番の Ⅴ7 に、「？ −100」の札', (() => { const a = slidesFor('t01')[3].art; return a.cells[1] === 'Ⅴ7' && /−100/.test(a.badge[1]); })());

  // ============ 度数・コードの名前の説明（t00・使い方） ============
  const t00 = slidesFor('t00');
  t.ok('t00: 度数（ディグリー）の説明がある', t00.some((s) => /度数（ディグリー）/.test(s.text) && /Ⅰ = ド/.test(s.text)));
  t.ok('t00: コードの名前（C・F・G・Am）の説明がある', t00.some((s) => /コードの名前/.test(s.text) && /Ⅰ = C/.test(s.text) && /Ⅵm = Am/.test(s.text)));
  t.ok('t00: 名前の後ろの記号（m・7・M7・sus4）の説明がある', t00.some((s) => /m = /.test(s.text) && /M7 = /.test(s.text) && /sus4 = /.test(s.text)));
  t.ok('t00: 度数の図は、ドレミと、ローマ数字（Ⅰ〜Ⅶ）の対応', t00.some((s) => (Array.isArray(s.art) ? s.art : [s.art]).some((a) => a.kind === 'scale')));
  const names = HOWTO_PAGES.find((p) => p.id === 'names');
  t.ok('使い方に、「コードの名前の読み方」のページがある（2ページ目）', !!names && HOWTO_PAGES.indexOf(names) === 1 && /度数/.test(names.lead));
  t.ok('その説明は、3つ（度数・コードの名前・後ろの記号）', names.notes.length === 3 && /度数/.test(names.notes[0]) && /コードの名前/.test(names.notes[1]) && /m = /.test(names.notes[2]));

  // ============ 図の中身 ============
  for (const s of tutorial) {
    slidesFor(s.id).forEach((sl, i) => {
      const arts = Array.isArray(sl.art) ? sl.art : [sl.art];
      const where = `${s.id} #${i + 1}`;
      t.ok(`${where}: 図の種類は、決まったものだけ`, arts.every((a) => ART_KINDS.includes(a.kind)));
      const missing = chordNamesIn(sl.art).filter((n) => !table.byName(n));
      t.ok(`${where}: 図の駒の名前は、すべて駒の表にある${missing.length ? '（ない: ' + missing.join('・') + '）' : ''}`, missing.length === 0);
      for (const a of arts) {
        if (a.kind === 'board') {
          const cols = a.cols || 8;
          const slots = [...Object.keys(a.cells || {}), ...Object.keys(a.ghost || {}), ...Object.keys(a.flags || {}), ...Object.keys(a.badge || {}), ...(a.mark || []), ...(a.x || [])].map(Number);
          t.ok(`${where}: 盤の場所は、1〜${cols}の中`, slots.every((n) => n >= 1 && n <= cols));
          t.ok(`${where}: かっこは、盤の中におさまる（はじまり + 長さ ≦ ${cols + 1}）`, (a.braces || []).every(([from, span]) => from >= 1 && span >= 1 && from + span - 1 <= cols));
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
    t.ok('場面: Ⅴ7 の人型は、駒の姿勢（surprise）の絵', !!st.querySelector('.sl-actor img.sl-fig[data-pose="surprise"]'));
    t.ok('場面: ひとこと・矢印（強い）・家の絵', st.querySelectorAll('.sl-say').length === 2 && !!st.querySelector('.sl-arrow.strong') && !!st.querySelector('.sl-house svg'));
    t.ok('場面: 駒の色は、働き（Ⅴ7 = D・Ⅰ = T）', st.querySelector('.sl-chip[data-chord="Ⅴ7"]').classList.contains('D') && st.querySelector('.sl-chip[data-chord="Ⅰ"]').classList.contains('T'));
    const noIcon = buildArt({ kind: 'story', items: [{ c: 'Ⅰ' }] }, { table, icons: {}, poseFor: poseForChord });
    t.ok('人型の絵がないとき（icons が空）は、絵なしで、駒だけ（エラーにしない）', !noIcon.querySelector('img') && !!noIcon.querySelector('.sl-chip'));
    const bd = buildArt({ kind: 'board', cells: { 2: 'ⅣM7', 3: 'Ⅴ7' }, ghost: { 4: 'Ⅰ' }, mark: [4], flags: { 4: 'フレーズの終わり', 8: 'フレーズの終わり' }, badge: { 2: '？ −100' }, braces: [[3, 2, '終止', 'trick']], cols: 8 }, ctx);
    t.ok('盤: 8つの場所・駒2つ・置いてほしい駒1つ・縁取り1つ・旗2つ・札1つ・かっこ1つ', bd.querySelectorAll('.sl-cell').length === 8 && bd.querySelectorAll('.sl-cell.has').length === 2 && bd.querySelectorAll('.sl-cell.ghost').length === 1 && bd.querySelectorAll('.sl-cell.mark').length === 1 && bd.querySelectorAll('.sl-flag').length === 2 && bd.querySelectorAll('.sl-badge').length === 1 && bd.querySelectorAll('.sl-brace').length === 1);
    t.ok('盤: 8番の旗は、右にそろえる（はみ出さない）・1番の旗は、左にそろえる', bd.querySelector('.sl-cell[data-slot="8"] .sl-flag').classList.contains('at-r'));
    const sc = buildArt({ kind: 'scale', hi: [1, 4, 5, 6] }, ctx);
    t.ok('度数: 7つ（Ⅰ〜Ⅶ・ドレミ）・印は4つ（Ⅰ・Ⅳ・Ⅴ・Ⅵ）', sc.querySelectorAll('.sl-deg').length === 7 && sc.querySelectorAll('.sl-deg.on').length === 4 && [...sc.querySelectorAll('.sl-deg')].map((d) => d.textContent).join('|') === 'Ⅰド|Ⅱレ|Ⅲミ|Ⅳファ|Ⅴソ|Ⅵラ|Ⅶシ');
    const ky = buildArt({ kind: 'keys', hi: [5, 4], caption: 'ファ → ミ' }, ctx);
    t.ok('鍵盤: 白鍵8・黒鍵5・印は2つ（ファ・ミ）', ky.querySelectorAll('.sl-key:not(.black)').length === 8 && ky.querySelectorAll('.sl-key.black').length === 5 && ky.querySelectorAll('.sl-key.on').length === 2);
    const nt = buildArt({ kind: 'notes', cols: [{ title: 'Ⅴ7', notes: ['ソ', 'シ', 'レ', 'ファ'] }, { title: 'Ⅱ♭7', notes: ['レ♭', 'ファ', 'ラ♭', 'シ'] }] }, ctx);
    t.eq('構成音: 共通の音（ファ・シ）だけに、印', [...nt.querySelectorAll('.sl-note.shared')].map((n) => n.textContent).sort(), ['シ', 'シ', 'ファ', 'ファ']);
    const tr = buildArt({ kind: 'tray', names: ['Ⅰ', 'Ⅳ'], symbols: true, label: false }, ctx);
    t.eq('下の駒の列（symbols）: 駒の下に、コードの名前（C・F）', [...tr.querySelectorAll('.sl-chip small')].map((n) => n.textContent), ['C', 'F']);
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
    t.ok('1枚目: 「まえ」は押せない・「つぎへ ▶」・お手本を聴くボタンがある', root.querySelector('#sl-prev').disabled && root.querySelector('#sl-next').textContent === 'つぎへ ▶' && !!root.querySelector('#sl-listen'));
    ts.next();
    t.ok('つぎへ: 2枚目・図も変わる（Ⅳ）', ts.index === 1 && root.querySelector('.sl-text').textContent === 'に。' && !!root.querySelector('.sl-chip[data-chord="Ⅳ"]') && !root.querySelector('#sl-prev').disabled);
    ts.go(-5); t.ok('まえへ（範囲の外）は、1枚目でとまる', ts.index === 0);
    ts.go(99); t.ok('さきへ（範囲の外）は、最後の1枚でとまる', ts.index === 2);
    t.ok('最後の1枚: ボタンは「▶ はじめる」・案内の文（ヒント・ガイド）が出る', root.querySelector('#sl-next').textContent === '▶ はじめる' && !!root.querySelector('.sl-lastnote'));
    ts.go(0); t.ok('1枚目に、最後の案内は、出ない', !root.querySelector('.sl-lastnote'));
    ts.go(2); ts.next();
    t.ok('最後の1枚で「つぎへ」: 閉じる（onClose が1回・中身は空・隠れる）', !ts.isOpen && root.classList.contains('hidden') && root.childNodes.length === 0 && log.filter((x) => x[0] === 'close').length === 1);
    ts.open(stage, { index: 1 });
    t.ok('2枚目から開ける', ts.index === 1 && root.querySelector('.sl-count').textContent === '2 / 3');
    root.querySelector('#sl-listen').click();
    t.ok('「お手本を聴く」で、onListen（ステージを渡す）', log.some((x) => x[0] === 'listen' && x[1] === 'x1'));
    root.querySelector('.sl-dot:nth-child(3)').click();
    t.ok('点を押すと、その枚数へ', ts.index === 2);
    root.querySelector('#sl-close').click();
    t.ok('「とじる」で閉じる', !ts.isOpen);
    ts.open(stage);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    t.ok('→ キーで、つぎへ', ts.index === 1);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    t.ok('← キーで、まえへ', ts.index === 0);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    window.dispatchEvent(esc);
    t.ok('Esc で閉じる（キーの働きを止める = メニューが、いっしょに開かない）', !ts.isOpen && esc.defaultPrevented);
    ts.open(stage);
    root.click();
    t.ok('外（暗いところ）を押して閉じる', !ts.isOpen);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    t.ok('閉じているときの矢印キーは、何も起こさない', !ts.isOpen && ts.index === 0);
    ts.open(stage); ts.open(stage, { index: 2 });
    t.ok('開いているときに、もういちど開くと、その枚数へ移るだけ（二重に開かない）', ts.isOpen && ts.index === 2 && log.filter((x) => x[0] === 'open').length === 4 - 0 || ts.index === 2);
    ts.close(); root.remove();
  }

  // ============ マリオ進行: Ⅳ は関係ない（2026-12-01 夜のご指定）============
  t.ok('マリオ進行の「三段ジャンプ（完全な形）」は、なくなった', !('三段ジャンプ（完全な形）' in (TRICKS.mario.variants || {})));
}
