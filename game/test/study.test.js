// 調査モード（game/js/game/study/）の、画面に触れない部分のテスト。2026-12-19。2026-12-22 に、問題の階段・打ち切り規則・質問の整理・8ステージ・合った場所の指標に合わせて書きなおした。
//   2026-12-23: 実技を 2つに（コード進行をつくる・メロディにコードをつける。構成音で数える・つながり）・自由につくる時間・M1・M2 を肯定の文に・T20 を別の問題に・読点の少ない文・級のピラミッド。
//   ・問題集: 28問（階段 12テーマ × A・B + 途中の短いテスト 4問）の形・答えの値が A と B と C で、ちがう・選択肢の入れかえ・難しさの階段（6レベル × 2問）
//   ・出題の進み具合: つづけて 4問、正解できなかったら、そこで終わり・「ここで終わる」・途中の短いテストは、全部出す
//   ・質問: Gold-MSI 日本語版「音楽的訓練」の 7項目が、原本のとおり（番号・文・選択肢・逆転）・点の出しかた・質問の数（36 → 20）
//   ・採点・伸び・級・実技のまとめ（合った場所）・流れ（順番の入れかえ・保存）・参加者に見せる文（書きかけの印がない）
import { ITEM_BANK } from '../js/game/study/itembank.js';
import { RANGE, DONT_KNOW, LEVELS, STOP_MISSES, setItems, midItems, itemById, presentItem, seededShuffle, judgeAnswer, hash32, testProgress } from '../js/game/study/items.js';
import { MT_ITEMS, CHORD_ITEMS, BG_PAGES, SELF_ITEMS, POST_ITEMS, FREE_ITEMS, POST_PAGES, LIKERT_JP, GMSI_CREDIT, musicalTraining, experienceAxis, theoryAxis, groupOf, missingAnswers, PRE_THRESHOLD } from '../js/game/study/survey.js';
import * as SURVEY from '../js/game/study/survey.js';
import { scoreResponses, skillMap, normalizedGain, levelOf, LEVEL_TABLE, GRADE_TEXT, GRADE_BEST, practicalSummary, fitOf, summarize } from '../js/game/study/scoring.js';
import { PHASES, assign, newPid, cleanPid, modeOf, newState, nextPhase, enterPhase, closePhase, StudyStore, stepOf, STEP_LABELS, TUTORIAL_IDS, THEORY_CHAPTERS, PRACTICAL_MELODIES, COMPOSE_MS, COMPOSE_MIN_MS, FLOW_VERSION } from '../js/game/study/flow.js';
import * as TEXTS from '../js/game/study/texts.js';
import { STAGES } from '../js/game/stages.js';
import { CHAPTERS } from '../js/game/theory_course.js';
import { ChordTable } from '../js/core/chords.js';
import { practicalStage, judgePractical, gradeStep, naturalLinks, PRACTICAL_PIECES, PRACTICAL_BPM, PRACTICAL_SOURCES, PRACTICAL_IDS, METRIC_VERSION } from '../js/game/study/practical.js';
import { buildStage, judgeBuild, BUILD_PIECES, BUILD_CONDS, BUILD_EXAMPLE, BUILD_BPM, effectiveChords } from '../js/game/study/build.js';
import { composeStage } from '../js/game/study/controller.js';
import { stepSegments } from '../js/core/melody.js';
import { mulberry32 } from '../js/game/study/items.js';

const fakeStorage = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };

export async function run(t) {
  // ============ 問題集 ============
  const items = ITEM_BANK.items;
  t.eq('問題は 28問（階段 12テーマ × A・B + 途中の短いテスト 4問）', items.length, 28);
  t.eq('id は、重ならない', new Set(items.map((i) => i.id)).size, 28);
  t.ok('版（version）が、k2- で始まる', /^k2-[0-9a-f]{8}$/.test(ITEM_BANK.version));
  t.eq('「わからない」の文字', DONT_KNOW, 'わからない');
  for (const i of items) {
    t.ok(`${i.id}: 選択肢は 4つ・重ならない・正解の番号は 0〜3・文が空でない`, i.options.length === 4 && new Set(i.options).size === 4 && i.answer >= 0 && i.answer < 4 && i.stem.length >= 10);
    t.ok(`${i.id}: 答えの理由（why）がある（結果の画面の答え合わせに使う）`, typeof i.why === 'string' && i.why.length >= 8);
    t.ok(`${i.id}: 形は A・B・C のどれか・レベルは 1〜6`, ['A', 'B', 'C'].includes(i.form) && i.lv >= 1 && i.lv <= 6);
  }

  // ---- 難しさの階段（2026-12-22 のご指摘: 問題の専門性・難易度に差がなく、実力を測って区別できない）
  t.eq('階段は 6レベル・名前がある', [LEVELS.length, LEVELS.map((l) => l.no), LEVELS.every((l) => l.name && l.short && l.taught)], [6, [1, 2, 3, 4, 5, 6], true]);
  t.eq('階段のテーマは 12（2問ずつ 6レベル）', [ITEM_BANK.ladder.length, new Set(ITEM_BANK.ladder).size], [12, 12]);
  const A = setItems('A'), B = setItems('B'), C = midItems();
  t.eq('A 形・B 形は、12問・階段の順（やさしい → むずかしい）', [A.length, B.length, A.map((i) => i.tpl).join() === ITEM_BANK.ladder.join(), B.map((i) => i.tpl).join() === ITEM_BANK.ladder.join()], [12, 12, true, true]);
  t.eq('レベルは、1・1・2・2・3・3・4・4・5・5・6・6 の順', A.map((i) => i.lv), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  t.eq('レベル 6 は、学習の範囲の外（ch = adv。経験者の天井を防ぐ）', A.filter((i) => i.lv === 6).map((i) => i.ch), ['adv', 'adv']);
  t.eq('レベルごとに、ちがう内容（同じテーマが、2回出ない）', new Set(A.map((i) => i.topic)).size, 12);
  t.eq('途中の短いテストは 4問（C 形・章 c1〜c4 が 1問ずつ）', [C.length, C.map((i) => i.form), C.map((i) => i.ch)], [4, ['C', 'C', 'C', 'C'], ['c1', 'c2', 'c3', 'c4']]);
  t.eq('A 形と B 形は、同じ章・同じレベル・同じテーマ（同じ単元・同じレベル）', A.map((a, k) => [a.ch === B[k].ch, a.lv === B[k].lv, a.topic === B[k].topic]).flat().every(Boolean), true);
  const ans = (i) => i.options[i.answer];
  A.forEach((a, k) => {
    t.ok(`${a.tpl}: 事前と事後で、答えの値が、ちがう（答えを覚えていても、影響が出ない。例外なし）`, ans(a) !== ans(B[k]));
    t.ok(`${a.tpl}: 事前と事後で、問題文が、ちがう`, a.stem !== B[k].stem);
  });
  C.forEach((c) => {
    const a = itemById(`${c.tpl}-A`), b = itemById(`${c.tpl}-B`);
    t.ok(`${c.tpl}: 途中のテストの答えは、A・B と、ちがう`, ans(c) !== ans(a) && ans(c) !== ans(b) && c.stem !== a.stem && c.stem !== b.stem);
  });
  // 同じ形の中で、ほかの問題の問題文に、答えが出ていない（A 形・B 形・C 形。短すぎる答え・半音・全音は、除く）
  for (const [name, list] of [['A', A], ['B', B], ['C', C]]) {
    const leaks = [];
    for (const i of list) for (const j of list) if (i !== j) { const a = ans(i); if (a.length >= 3 && !['半音', '全音'].includes(a) && j.stem.includes(a)) leaks.push(`${i.id} の答え「${a}」が ${j.id} の問題文に`); }
    t.eq(`${name} 形: 問題文に、ほかの問題の答えが出ていない`, leaks, []);
  }
  t.ok('答えの位置: もとの並びは、いつも 0（画面で、人ごとに入れかえる）', items.every((i) => i.answer === 0));
  // 2026-12-23 のご指摘: 事後テストに、答えが「ツーファイブワン」のまま、問題をずらしただけのものがある → T20 は、A = ツーファイブワン・B = 王道進行（別の進行の名前当て）
  t.eq('T20: A の答えはツーファイブワン・B の答えは王道進行（答えの文字がちがう）', [ans(itemById('T20-A')), ans(itemById('T20-B'))], ['ツーファイブワン', '王道進行']);
  t.ok('T20: 2つの問題文に、ツーファイブワン・王道進行の名前を、書かない（答えが問題文に出ない）・どちらも、F メジャーキーの 7th コード（チュートリアルの C の例とちがう調）', !/ツーファイブワン|王道進行/.test(itemById('T20-A').stem + itemById('T20-B').stem) && /F メジャーキー/.test(itemById('T20-A').stem) && /F メジャーキー/.test(itemById('T20-B').stem) && !/CM7|Dm7 → G7/.test(itemById('T20-A').stem + itemById('T20-B').stem));
  t.ok('T20: 選択肢の 4つの名前は、A も B も同じ（名前当てという同じ形）・答えの位置だけがちがう', [...itemById('T20-A').options].sort().join() === [...itemById('T20-B').options].sort().join());
  t.ok('どの問題の組も、答えの文字が、A・B・C で重ならない（全 12テーマ + C 形）', ITEM_BANK.ladder.every((tpl) => { const forms = ['A', 'B', 'C'].map((f) => itemById(`${tpl}-${f}`)).filter(Boolean).map(ans); return new Set(forms).size === forms.length; }));
  t.ok('理論コースのクイズ（ソ → G など）と、同じ問いを出さない（音名の問題は、ミ・レ）', /「ミ」/.test(itemById('T22-A').stem) && /「レ」/.test(itemById('T22-B').stem) && !/「ソ」/.test(itemById('T22-A').stem + itemById('T22-B').stem));

  // ---- つづけて 4問、正解できなかったら、そこで終わり（打ち切り規則）
  {
    const mk = (pattern) => { const a = {}; pattern.split('').forEach((c, k) => { a[A[k].id] = { choice: c === 'c' ? 0 : c === 'd' ? null : 1, correct: c === 'c' }; }); return a; };
    t.eq('つづけて 4問、正解できなかったら、そこで終わり', STOP_MISSES, 4);
    t.eq('まだ答えがない: 1問目から・まだ終わらない', testProgress(A, {}), { index: 0, stopped: null, reached: 0 });
    t.eq('3問まで正解 → 4問目へ', testProgress(A, mk('ccc')), { index: 3, stopped: null, reached: 3 });
    t.eq('はじめの 4問が、わからない・まちがい → 4問で終わり（rule）', testProgress(A, mk('dwdw')), { index: -1, stopped: 'rule', reached: 4 });
    t.eq('3問つづけて外しても、つぎに正解すれば、数えなおし（続く）', testProgress(A, mk('wwwc')), { index: 4, stopped: null, reached: 4 });
    t.eq('正解をはさむと、数えなおし: 外 外 外 正 外 外 外 → まだ続く', testProgress(A, mk('wwwcwww')), { index: 7, stopped: null, reached: 7 });
    t.eq('正解 2問のあと、4問つづけて外す → 6問で終わり', testProgress(A, mk('ccwdwd')), { index: -1, stopped: 'rule', reached: 6 });
    t.eq('最後の 4問を外しても、もう問題がないので、終わり（done）', testProgress(A, mk('cccccccccccc'.slice(0, 8) + 'wwww')), { index: -1, stopped: 'done', reached: 12 });
    t.eq('全部正解: 12問すべて（done）', testProgress(A, mk('cccccccccccc')), { index: -1, stopped: 'done', reached: 12 });
    t.eq('「ここで終わる」: そこまでの数で、終わり（user）', testProgress(A, mk('cc'), true), { index: -1, stopped: 'user', reached: 2 });
    t.eq('途中の短いテスト（limit = 0）は、外し続けても、終わらない（4問ぜんぶ出す）', testProgress(C, Object.fromEntries(C.slice(0, 3).map((c) => [c.id, { choice: 1, correct: false }])), false, 0), { index: 3, stopped: null, reached: 3 });
    // 仕組みのねらいを確かめる: 知識の段階が、ちがう人（想定）の、得点の広がり・出題数。確率は、作者の想定（実測ではない）
    const personas = { 全く知らない: [0.15, 0.05, 0.02, 0, 0, 0], 音名と音程を知る: [0.9, 0.85, 0.35, 0.1, 0.05, 0], 演奏経験あり理論なし: [0.95, 0.85, 0.6, 0.5, 0.4, 0.05], 理論を学んだ: [1, 1, 0.95, 0.9, 0.8, 0.25], 経験者: [1, 1, 1, 1, 0.97, 0.85] };
    const rnd = mulberry32(20261222), stat = {};
    for (const [name, p] of Object.entries(personas)) {
      let sum = 0, shown = 0; const N = 400;
      for (let n = 0; n < N; n++) {
        const ans2 = {}; let k = 0;
        for (;;) { const pr = testProgress(A, ans2); if (pr.index < 0) break; const lv = A[pr.index].lv; const ok = rnd() < p[lv - 1]; ans2[A[pr.index].id] = { choice: ok ? 0 : 1, correct: ok }; k++; }
        sum += scoreResponses(ans2, A).correct; shown += k;
      }
      stat[name] = { score: sum / N, shown: shown / N };
    }
    const sc = Object.values(stat).map((v) => v.score);
    t.log('想定した 5タイプの、平均点・平均の出題数: ' + Object.entries(stat).map(([k, v]) => `${k} ${v.score.toFixed(1)}点・${v.shown.toFixed(1)}問`).join(' / '));
    t.ok('想定した 5タイプで、平均点が、1点以上ずつ、はなれる（実力を測って区別できる）', sc.every((v, k) => k === 0 || v - sc[k - 1] >= 1), JSON.stringify(sc));
    t.ok('全く知らない人は、平均 6問以下で終わる（むずかしい問題を、ずっと見せられない）', stat['全く知らない'].shown <= 6, String(stat['全く知らない'].shown));
    t.ok('経験者は、12問ぜんぶを出す・経験者でも、満点にならない（レベル 6 の伸びしろ）', stat['経験者'].shown >= 11.9 && stat['経験者'].score < 12);
    t.ok('演奏経験あり・理論なし（得意・不得意がまだらな人）は、打ち切りで、早く終わりすぎない（10問以上）', stat['演奏経験あり理論なし'].shown >= 9.5, String(stat['演奏経験あり理論なし'].shown));
  }

  // ============ 選択肢の入れかえ ============
  {
    const it = itemById('T01-A');
    const p1 = presentItem(it, 'P1000'), p2 = presentItem(it, 'P1000'), p3 = presentItem(it, 'P1001');
    t.eq('同じ人・同じ問題は、いつも同じ並び（読み込み直しても、変わらない）', p1.options.map((o) => o.idx), p2.options.map((o) => o.idx));
    t.eq('選択肢は、4つ全部・もとの番号が重ならない', [p1.options.length, new Set(p1.options.map((o) => o.idx)).size], [4, 4]);
    t.ok('文字は、もとの選択肢のとおり', p1.options.every((o) => o.text === it.options[o.idx]));
    t.eq('「わからない」の文字を持つ', p1.dontKnow, 'わからない');
    const pos = [0, 0, 0, 0];
    for (let n = 0; n < 400; n++) { const p = presentItem(it, `P${1000 + n}`); pos[p.options.findIndex((o) => o.idx === 0)]++; }
    t.ok(`正解の位置は、人ごとに、ばらつく（4つの位置が、それぞれ 15〜35%。いま ${pos.join('/')}）`, pos.every((c) => c >= 60 && c <= 140));
    t.ok('別の人は、並びが変わりうる（400人のうち、同じ並びは、半分以下）', (() => { let same = 0; for (let n = 1; n < 400; n++) if (presentItem(it, `P${1000 + n}`).options.map((o) => o.idx).join() === p1.options.map((o) => o.idx).join()) same++; return same < 200; })());
    t.eq('seededShuffle は、元の配列を変えない・同じ種なら同じ', [seededShuffle([1, 2, 3, 4, 5], 'x').join() === seededShuffle([1, 2, 3, 4, 5], 'x').join(), seededShuffle([1, 2, 3, 4, 5], 'x').slice().sort().join()], [true, '1,2,3,4,5']);
    t.ok('hash32 は、32ビットの整数', Number.isInteger(hash32('abc')) && hash32('abc') >= 0 && hash32('abc') < 2 ** 32);
    t.eq('正解 → correct', judgeAnswer(it, 0), { choice: 0, text: '6度', correct: true });
    t.eq('まちがい → correct = false', judgeAnswer(it, 2).correct, false);
    t.eq('わからない（null）→ 0点・文字は「わからない」', judgeAnswer(it, null), { choice: null, text: 'わからない', correct: false });
  }

  // ============ 質問: Gold-MSI 日本語版「音楽的訓練」の 7項目 ============
  t.eq('7項目の、Gold-MSI の番号は 14・27・32・33・35・36・37', MT_ITEMS.map((q) => q.gmsi), [14, 27, 32, 33, 35, 36, 37]);
  // 2026-12-23: 原本が否定の文の 14・27 番を、肯定の文に言いかえた（ご指摘: 否定の文が、ほかの質問とちがって、分かりづらく、まちがえやすい）。点は反転しない
  t.eq('逆の言い方（反転して数える）の項目は、もう、ない（14・27 番は、肯定の文に言いかえた = flipped）', [MT_ITEMS.filter((q) => q.reverse).map((q) => q.gmsi), MT_ITEMS.filter((q) => q.flipped).map((q) => q.gmsi)], [[], [14, 27]]);
  t.eq('M1（14番）の文: 肯定「褒められたことがある」', MT_ITEMS[0].text, '自分の音楽的才能や音楽演奏を褒められたことがある');
  t.eq('M2（27番）の文: 肯定「音楽家だと思う」', MT_ITEMS[1].text, '私は音楽家だと思う');
  t.ok('7項目の文に、否定（…ない・…ではない）で終わるものが、ない（M3〜M7 は、＿＿に入れる形）', MT_ITEMS.every((q) => !/(ない|ではない)$/.test(q.text)));
  t.eq('質問の版は s3-（2026-12-23）', /^s3-2026-12-23$/.test(SURVEY.SURVEY_VERSION), true);
  t.eq('M3（32番）', [MT_ITEMS[2].text, MT_ITEMS[2].options], ['私はここ＿＿年間、日常的・定期的に楽器（歌を含む）の練習をしている', ['0', '1', '2', '3', '4-5', '6-9', '10 かそれ以上']]);
  t.eq('M4（33番）', [MT_ITEMS[3].text, MT_ITEMS[3].options], ['興味が最も高かった時期には、メインの楽器（歌を含む）を一日に＿＿時間練習した', ['0', '0.5', '1', '1.5', '2', '3-4', '5 かそれ以上']]);
  t.eq('M5（35番）', [MT_ITEMS[4].text, MT_ITEMS[4].options], ['音楽理論の訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3', '4-6', '7 かそれ以上']]);
  t.eq('M6（36番）', [MT_ITEMS[5].text, MT_ITEMS[5].options], ['これまでに楽器（歌も含む）の正式な訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3-5', '6-9', '10 かそれ以上']]);
  t.eq('M7（37番）', [MT_ITEMS[6].text, MT_ITEMS[6].options], ['私は＿＿種類の楽器を演奏できる', ['0', '1', '2', '3', '4', '5', '6 かそれ以上']]);
  t.eq('7段階の言葉は、原本のとおり', LIKERT_JP, ['全くあてはまらない', 'ほとんどあてはまらない', 'あまりあてはまらない', 'どちらでもない', 'わりとあてはまる', 'よくあてはまる', '実によくあてはまる']);
  t.ok('出典の文に、Gold-MSI・2014・2022・「最初の2問は、否定の文を肯定の文に直している」ことが入っている', /Gold-MSI/.test(GMSI_CREDIT) && /2014/.test(GMSI_CREDIT) && /2022/.test(GMSI_CREDIT) && /最初の2問/.test(GMSI_CREDIT) && /肯定/.test(GMSI_CREDIT));
  t.ok('Gold-MSI の、個人が分かる欄（ID・住所・職業・学歴・名前・E メール）は、聞かない', !JSON.stringify([BG_PAGES, SELF_ITEMS, POST_PAGES]).match(/住所|職業|学歴|名字|誕生日|E メール|メールアドレス|名前（/));

  // 点の出しかた
  {
    const all4 = { M1: 4, M2: 4, M3: 3, M4: 3, M5: 3, M6: 3, M7: 3 };
    t.eq('M1・M2 は 答えの数字そのまま（反転しない）/ M3〜M7 は 選択肢の並び順（番号 + 1）', musicalTraining(all4), { parts: [4, 4, 4, 4, 4, 4, 4], total: 28, complete: true });
    t.eq('M1 = 6・M2 = 2 のとき、点は 6 と 2（反転しない。「褒められたことがある」に強く同意 = 高い）', musicalTraining({ M1: 6, M2: 2, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0 }).parts.slice(0, 2), [6, 2]);
    t.eq('いちばん低い点: M1・M2 = 1（まったくあてはまらない）・M3〜M7 = 番号 0（1点）→ 7', musicalTraining({ M1: 1, M2: 1, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0 }).total, 7);
    t.eq('最高: M1 = 7・M2 = 7・M3〜M7 = 6（7 点）→ 49', musicalTraining({ M1: 7, M2: 7, M3: 6, M4: 6, M5: 6, M6: 6, M7: 6 }).total, 49);
    t.eq('答えがそろわないときは、合計を出さない', musicalTraining({ M1: 1 }).total, null);
    t.ok('点は、いつも 7〜49 の中（無作為 2000通り）', (() => { let lo = 99, hi = 0; for (let n = 0; n < 2000; n++) { const a = { M1: 1 + (n % 7), M2: 1 + ((n * 3) % 7), M3: n % 7, M4: (n * 5) % 7, M5: (n * 11) % 7, M6: (n * 13) % 7, M7: (n * 17) % 7 }; const s = musicalTraining(a).total; lo = Math.min(lo, s); hi = Math.max(hi, s); } return lo >= 7 && hi <= 49; })());
  }
  // 区分
  {
    const base = { M1: 4, M2: 4, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0, K2: 0, K3: 0 };
    t.eq('軸1: M3・M6 とも 2年未満 → なし', experienceAxis(base), false);
    t.eq('軸1: M3 が 2年（番号 2）→ あり', experienceAxis({ ...base, M3: 2 }), true);
    t.eq('軸1: M6 が 1年（番号 2）→ なし / 2年（番号 3）→ あり', [experienceAxis({ ...base, M6: 2 }), experienceAxis({ ...base, M6: 3 })], [false, true]);
    t.eq('軸1: 答えがないと null', experienceAxis({}), null);
    t.eq('軸2: K3 = 説明できる・K2 = 分かる・事前 7点 → あり', theoryAxis({ K2: 3, K3: 3 }, 7), true);
    t.eq('軸2: 事前 6点（しきい値 7）→ なし', theoryAxis({ K2: 3, K3: 3 }, 6), false);
    t.eq('軸2: K2 が「ゆっくりなら」→ なし', theoryAxis({ K2: 2, K3: 3 }, 12), false);
    t.eq('区分 ① 未経験・理論なし', groupOf(base, 2), 1);
    t.eq('区分 ② 経験あり・理論なし', groupOf({ ...base, M3: 4 }, 2), 2);
    t.eq('区分 ③ 理論あり', groupOf({ ...base, M3: 4, K2: 4, K3: 3 }, 9), 3);
    t.eq('食いちがい（経験なし・理論あり）は、4（別に報告）', groupOf({ ...base, K2: 4, K3: 3 }, 9), 4);
    t.eq('しきい値の仮の値は 7', PRE_THRESHOLD, 7);
  }
  // 質問の整理（2026-12-22: 36 → 20。使いやすさ（SUS）・頭の使い方・K1・K4・C1・C3 を消した）
  t.ok('使いやすさ（SUS）・頭の使い方（P2）・K1・K4・C1・C3 は、もう聞かない', !('SUS_ITEMS' in SURVEY) && !('susScore' in SURVEY) && !('DETAIL_ITEMS' in SURVEY) && !JSON.stringify([BG_PAGES, POST_PAGES]).match(/"id":"(P2|K1|K4|C1|C3|U\d+)"/));
  t.eq('質問のページ: 背景 2・事後 1', [BG_PAGES.length, POST_PAGES.length], [2, 1]);
  t.eq('質問の数: 背景 12（音楽の経験 7 + コード 3 + 自信 2）・事後 6（感想 4 + 自由記述 2）・学んだあとの自信 2 = 20', [BG_PAGES.flatMap((p) => p.questions).length, POST_PAGES.flatMap((p) => p.questions).length, SELF_ITEMS.length], [12, 6, 2]);
  t.eq('背景のページ: 1ページ目は音楽の経験 7問（Gold-MSI）・2ページ目は K2・K3・K5 + 自信 S1・S2', [BG_PAGES[0].questions.map((q) => q.id), BG_PAGES[1].questions.map((q) => q.id)], [['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'], ['K2', 'K3', 'K5', 'S1', 'S2']]);
  t.eq('事後のページ: P1・P3・P4・P5・F1・F2', POST_PAGES[0].questions.map((q) => q.id), ['P1', 'P3', 'P4', 'P5', 'F1', 'F2']);
  t.ok('質問の id は、保存先ごとに、重ならない（背景・事後・学んだあとの自信）', [BG_PAGES, POST_PAGES, [{ questions: SELF_ITEMS }]].every((pages) => { const ids = pages.flatMap((p) => p.questions.map((q) => q.id)); return new Set(ids).size === ids.length; }));
  t.eq('必須の質問に答えがないと、その id を返す', missingAnswers([MT_ITEMS[0], MT_ITEMS[2], FREE_ITEMS[0], CHORD_ITEMS[0]], { M1: 3 }), ['M3', 'K2']);
  t.eq('自由記述は、答えなくてよい', missingAnswers(FREE_ITEMS, {}), []);
  t.ok('自己評価は S1・S2・7段階', SELF_ITEMS.length === 2 && SELF_ITEMS.every((q) => q.n === 7));
  t.eq('S1 の文: 読点を減らした「コード進行を自分で考えて、並べられる自信は？」', SELF_ITEMS[0].text, 'コード進行を自分で考えて、並べられる自信は？');
  t.ok('P3 は 5段階（文字の量）・P1 は 7段階', POST_ITEMS.find((q) => q.id === 'P3').n === 5 && POST_ITEMS.find((q) => q.id === 'P1').n === 7);

  // ============ 採点・伸び・級・実技 ============
  {
    const resp = {}; A.forEach((a, k) => { resp[a.id] = k < 5 ? { choice: 0, correct: true } : k < 8 ? { choice: 2, correct: false } : k < 10 ? { choice: null, correct: false } : undefined; if (!resp[a.id]) delete resp[a.id]; });
    const s = scoreResponses(resp, A);
    t.eq('採点: 正解 5・まちがい 3・わからない 2・答えた数 10・出さなかった 2', [s.correct, s.wrong, s.dontKnow, s.answered, s.notReached, s.total], [5, 3, 2, 10, 2, 12]);
    t.eq('レベルごとの点と印（Lv.1 = 2/2 ○○・Lv.3 = 1/2 ○×・Lv.4 = 0/2 ××・Lv.5 = 0/2 ？？・Lv.6 = 出さなかった）', [s.byLevel[1], s.byLevel[3], s.byLevel[4], s.byLevel[5], s.byLevel[6]], [
      { correct: 2, total: 2, marks: ['ok', 'ok'] }, { correct: 1, total: 2, marks: ['ok', 'ng'] }, { correct: 0, total: 2, marks: ['ng', 'ng'] }, { correct: 0, total: 2, marks: ['dk', 'dk'] }, { correct: 0, total: 2, marks: ['skip', 'skip'] }]);
    t.eq('レベルの表（skillMap）は 6行・名前つき', [skillMap(s).length, skillMap(s).map((r) => r.no)], [6, [1, 2, 3, 4, 5, 6]]);
    t.eq('答えがない問題は、0点で、答えた数に入らない', scoreResponses({}, A).answered, 0);
    t.eq('規格化ゲイン: (9 − 3) ÷ (12 − 3) = 0.667', Math.round(normalizedGain(3, 9, 12) * 1000) / 1000, 0.667);
    t.eq('ゲイン: 事前が満点なら、出さない（null）', normalizedGain(12, 12, 12), null);
    t.eq('ゲイン: 下がったら、マイナス', normalizedGain(6, 3, 12) < 0, true);
    t.eq('ゲイン: 0点 → 12点 = 1', normalizedGain(0, 12, 12), 1);
    t.eq('級の割りふり表は、13個（0〜12点）', LEVEL_TABLE.length, 13);
    t.eq('級: 0〜2点 = 6級 / 3〜4 = 5級 / 5〜6 = 4級 / 7〜8 = 3級 / 9〜10 = 2級 / 11〜12 = 1級', [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((c) => levelOf(c, 12)), [6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1]);
    t.eq('級: 問題の数がちがうときは、12問に直す（4問中 2 = 6問ぶん = 4級）', levelOf(2, 4), 4);
    t.ok('級のひとこと: 6級〜1級に、文がある', [1, 2, 3, 4, 5, 6].every((g) => typeof GRADE_TEXT[g] === 'string' && GRADE_TEXT[g].length > 8));
    // 実技: 合った場所 = ◎ か ○ の場所
    const steps = ['perfect', 'color', 'good', 'mixed', 'bad', 'bad', 'missing', 'rest'].map((v, k) => ({ step: k, hasNotes: v !== 'rest', verdict: v }));
    t.eq('実技: ぶつかる（×）・△・○・◎（perfect + color）・和音なし・合った場所（◎ + ○）・メロディのある場所', ((r) => [r.clash, r.mixed, r.good, r.perfect, r.missing, r.fit, r.fitOf, r.notedSteps])(practicalSummary({ steps, match: 0.5 })), [2, 1, 1, 2, 1, 3, 7, 7]);
    t.eq('実技: 空の結果は、全部 0', [practicalSummary(null).clash, practicalSummary(null).fit], [0, 0]);
    t.eq('fitOf: 記録の fit を、そのまま。前の版の記録は、◎ + ○ から', [fitOf({ fit: 5 }), fitOf({ perfect: 2, good: 3 }), fitOf(null)], [5, 5, null]);
  }

  // ============ 流れ ============
  t.eq('段階は 17（intro〜end）・最初は intro・最後は end', [PHASES.length, PHASES[0], PHASES[PHASES.length - 1]], [17, 'intro', 'end']);
  t.eq('段階の順番（2026-12-23: 事前は 課題2つ → テスト（答え合わせを出すので、最後）・学習のあとに 自由につくる）', PHASES.join(' > '), 'intro > bg > pre_build > pre_prac > pre_test > learn_theory > mid > learn_tutorial > free_compose > selfpost > post_build > post_prac > post_test > post_survey > result > free > end');
  t.eq('流れの版は 3（前の版の保存は、読まない）', FLOW_VERSION, 3);
  t.eq('自由につくる: 4分・「つぎへ」は 1分30秒から', [COMPOSE_MS, COMPOSE_MIN_MS], [240000, 90000]);
  t.eq('自由につくる時間は「学習」の区切り（0 番 = はじめに … 2 番 = 学習）', [stepOf('free_compose'), stepOf('learn_tutorial'), stepOf('selfpost')], [2, 2, 3]);
  t.eq('事前の課題・テストは「学ぶ前」・事後は「学んだあと」', [stepOf('pre_build'), stepOf('pre_prac'), stepOf('pre_test'), stepOf('post_build'), stepOf('post_prac'), stepOf('post_test')], [1, 1, 1, 3, 3, 3]);
  t.eq('進み具合の 5つの区切り', STEP_LABELS, ['はじめに', '学ぶ前', '学習', '学んだあと', 'おわり']);
  t.eq('どの段階も、5つの区切りのどれか・順番に進む', PHASES.map(stepOf).every((v, k, a) => v >= 0 && v <= 4 && (k === 0 || v >= a[k - 1])), true);
  t.eq('次の段階（最後は null）', [nextPhase('intro'), nextPhase('bg'), nextPhase('learn_tutorial'), nextPhase('free_compose'), nextPhase('result'), nextPhase('end')], ['bg', 'pre_build', 'free_compose', 'selfpost', 'free', null]);
  t.eq('学ぶ章 c1〜c4・チュートリアルは t07 までの 8ステージ・実技のメロディは sm1・sm2（この調査のために書いた 2曲）', [THEORY_CHAPTERS, TUTORIAL_IDS, PRACTICAL_MELODIES], [['c1', 'c2', 'c3', 'c4'], ['t00', 't01', 't02', 't04', 't05', 't06', 't03', 't07'], ['sm1', 'sm2']]);
  t.ok('学ぶ章・ステージ・メロディは、ある', THEORY_CHAPTERS.every((id) => CHAPTERS.some((c) => c.id === id)) && TUTORIAL_IDS.every((id) => STAGES.some((s) => s.id === id)) && PRACTICAL_MELODIES.every((id) => PRACTICAL_IDS.includes(id)));
  t.ok('チュートリアルの 8ステージは、ゲームの並びの、はじめの 8つ（王道進行 t07 まで）', STAGES.slice(0, 8).map((s) => s.id).join() === TUTORIAL_IDS.join() && STAGES[7].title === '王道進行');
  t.eq('順番の入れかえ: 偶数 = A 形が先・奇数 = B 形が先', [assign('P1000').forms, assign('P1001').forms, assign('P4826').forms, assign('P4827').forms], [['A', 'B'], ['B', 'A'], ['A', 'B'], ['B', 'A']]);
  t.eq('メロディの順番: 番号を 2で割った数が偶数 = sm1 が先', [assign('P1000').melodies, assign('P1002').melodies, assign('P1004').melodies, assign('P1006').melodies], [['sm1', 'sm2'], ['sm2', 'sm1'], ['sm1', 'sm2'], ['sm2', 'sm1']]);
  t.eq('形とメロディの順番は、独立（4つの組が、そろう）', (() => { const s = new Set(); for (let n = 0; n < 8; n++) { const a = assign(`P${1000 + n}`); s.add(a.forms.join() + '|' + a.melodies.join()); } return s.size; })(), 4);
  t.eq('番号に数字がなくても、決まる', Array.isArray(assign('abc').forms) && assign('abc').forms.length === 2, true);
  t.eq('本番の番号の作りかた: P + 4けた', /^P[1-9]\d{3}$/.test(newPid()) && newPid(() => 0) === 'P1000' && newPid(() => 0.9999) === 'P9999', true);
  t.eq('&pid= の掃除: 英数字・_・- だけ・12文字まで', [cleanPid('T01'), cleanPid('a b/c<d>'), cleanPid('x'.repeat(30)).length], ['T01', 'abcd', 12]);
  t.eq('?study= の読み取り', [modeOf('?study=pilot'), modeOf('?study=A'), modeOf('?study=main'), modeOf('?study=b'), modeOf('?study=x'), modeOf('')], ['pilot', 'pilot', 'main', 'main', null, null]);
  {
    const st = newState({ mode: 'pilot', pid: 'P1001', now: 1000 });
    t.eq('新しい状態: 段階 intro・順番は B → A・テストの進み具合の入れ物・課題（build・practical）・自由につくる時間（compose）の入れ物がある', [st.phase, st.order.forms, st.finishedAt, st.consent, typeof st.tests, typeof st.build, typeof st.practical, st.compose], ['intro', ['B', 'A'], null, null, 'object', 'object', 'object', null]);
    enterPhase(st, 'bg', 2000); enterPhase(st, 'pre_test', 5000); closePhase(st, 6000);
    t.eq('段階の記録: 前の段階の終わりが入る', st.phaseLog.map((x) => [x.phase, x.t0, x.t1]), [['bg', 2000, 5000], ['pre_test', 5000, 6000]]);
    const store = new StudyStore(fakeStorage());
    t.eq('保存がなければ null', store.load(), null);
    store.save(st);
    t.eq('保存して読むと、同じ', store.load('pilot').pid, 'P1001');
    t.eq('モードがちがえば、読まない', store.load('main'), null);
    store.storage.setItem(store.key, '{broken');
    t.eq('壊れた保存は、null（調査は、続けられる）', store.load(), null);
    store.storage.setItem(store.key, JSON.stringify({ ...st, v: 1 }));
    t.eq('前の版（v1。selfpre のある流れ）の保存は、読まない', store.load(), null);
    store.storage.setItem(store.key, JSON.stringify({ ...st, v: 2 }));
    t.eq('前の版（v2。課題が 1つの流れ）の保存も、読まない', store.load(), null);
    store.clear(); t.eq('消すと、null', store.load(), null);
    t.eq('保存できない環境でも、止まらない', new StudyStore({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }).save(st), false);
  }

  // ============ まとめ（成長カードの材料）============
  {
    const st = newState({ mode: 'main', pid: 'P1000', now: 0 });                   // A → B・sm1 → sm2
    const fill = (list, nCorrect, target) => list.forEach((it, k) => { target[it.id] = k < nCorrect ? { choice: 0, correct: true } : { choice: 1, correct: false }; });
    fill(A, 4, st.answers.pre); fill(B, 10, st.answers.post); fill(C, 2, st.answers.mid);
    st.tests = { pre: { stopped: 'rule', reached: 8 }, post: { stopped: null, reached: 12 } };
    st.practical.pre = { clash: 4, mixed: 0, good: 1, perfect: 3, fit: 4, fitOf: 8, natural: 3, naturalOf: 6 }; st.practical.post = { clash: 1, mixed: 0, good: 2, perfect: 5, fit: 7, fitOf: 8, natural: 6, naturalOf: 7 };
    st.build.pre = { score: 1, conds: [1, 0, 0, 0], board: [] }; st.build.post = { score: 4, conds: [1, 1, 1, 1], board: [] };
    st.compose = { ms: 240000, peak: 640, final: 500, placed: 30, tricks: 5, board: [] };
    st.surveys = { bg: { M1: 4, M2: 4, M3: 3, M4: 3, M5: 3, M6: 3, M7: 3, K2: 1, K3: 1, S1: 2, S2: 2 }, selfpost: { S1: 5, S2: 5 }, post: {} };
    st.phaseLog = [{ phase: 'learn_theory', t0: 0, t1: 30 * 60000 }, { phase: 'learn_tutorial', t0: 30 * 60000, t1: 50 * 60000 }, { phase: 'free_compose', t0: 50 * 60000, t1: 54 * 60000 }];
    const s = summarize(st);
    t.eq('まとめ: 事前 4・事後 10・途中 2/4', [s.pre.correct, s.post.correct, s.mid.correct, s.mid.total], [4, 10, 2, 4]);
    t.eq('まとめ: 素点の差 6・ゲイン (10 − 4) ÷ 8 = 0.75', [s.diff, s.gain], [6, 0.75]);
    t.eq('まとめ: 級（事前 5級 → 事後 2級）', [s.level.pre, s.level.post], [5, 2]);
    t.eq('まとめ: 実技（メロディ）の合った場所 4 → 7（3か所ふえた）・ぶつかる場所 4 → 1・つながりが自然な場所 3 → 6', [s.practical.fitPre.fit, s.practical.fitPost.fit, s.practical.delta, s.practical.pre.clash, s.practical.post.clash, s.practical.fitPre.natural, s.practical.fitPost.natural], [4, 7, 3, 4, 1, 3, 6]);
    t.eq('まとめ: 実技（コード進行をつくる）の満たした条件 1 → 4（3つふえた）・4つ中', [s.build.scorePre, s.build.scorePost, s.build.delta, s.build.of], [1, 4, 3, 4]);
    t.eq('まとめ: 自由につくる時間の記録（最高得点 640・技 5種類）', [s.compose.peak, s.compose.tricks], [640, 5]);
    t.eq('まとめ: 形は A → B・メロディは sm1 → sm2', [s.forms, s.melodies], [{ pre: 'A', post: 'B' }, { pre: 'sm1', post: 'sm2' }]);
    t.eq('まとめ: 音楽的訓練の点 28', s.mt, 28);
    t.eq('まとめ: 区分 ②（経験あり・理論なし）', s.group, 2);
    t.eq('まとめ: 学習の時間（分）理論 30・チュートリアル 20・自由につくる 4', [s.minutes.theory, s.minutes.tutorial, s.minutes.compose], [30, 20, 4]);
    t.eq('まとめ: 自信（学ぶ前は背景のページ・学んだあとは別のページ）2 → 5', [s.self.pre.S1, s.self.post.S1], [2, 5]);
    t.eq('まとめ: 出した問題の数（事前 8・事後 12）', [s.tests.pre.reached, s.tests.post.reached], [8, 12]);
    t.eq('まとめ: レベルごと（Lv.1 は 事前 2/2・事後 2/2 / Lv.3 は 事前 0/2・事後 2/2 / Lv.5 は 事前 0/2・事後 2/2）', [s.byLevel[0], s.byLevel[2], s.byLevel[4]].map((x) => [x.pre.correct, x.post.correct]), [[2, 2], [0, 2], [0, 2]]);
    const blank = summarize(newState({ mode: 'pilot', pid: 'P1001', now: 0 }));
    t.eq('答えがないとき: 伸び・級・区分・課題の点・自由につくる時間は null（エラーにならない）', [blank.gain, blank.level.pre, blank.group, blank.diff, blank.build.scorePre, blank.build.delta, blank.compose], [null, null, null, null, null, null, null]);
    t.eq('級のピラミッド: いちばん上（最高）は 1級', [GRADE_BEST, Object.keys(GRADE_TEXT).length], [1, 6]);
  }

  // ============ 実技 1: メロディにコードをつける（2026-12-23 に作りなおし。この調査のために書いた 2曲・構成音で数える・つながり）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const st1 = practicalStage('sm1'), st2 = practicalStage('sm2');
    const idOf = (n) => table.byName(n).id;
    const full = (names) => names.map(idOf);
    const rhythm = (st) => st.melody.notes.map((n) => n[1]).join();
    const midis = (st) => st.melody.notes.map((n) => n[2]);
    t.eq('メロディは 2曲（sm1・sm2）・8ステップ（| が 7つ）・1周は 64マス', [PRACTICAL_IDS, Object.values(PRACTICAL_SOURCES).map((s) => s.text.split('|').length), st1.melody.slots, st2.melody.slots], [['sm1', 'sm2'], [8, 8], 64, 64]);
    t.eq('調査用のステージ: id・題・テンポ・使える駒・点や説明を出さない・ドラムなし・音の名前を出す', [st1.id, st2.id, st1.title, st1.bpm, st2.bpm, st1.pieces, st1.noTricks, st1.blind, st1.drumId, st1.showNames, st1.mode], ['sp-sm1', 'sp-sm2', '課題のメロディ', PRACTICAL_BPM, PRACTICAL_BPM, PRACTICAL_PIECES, true, true, 0, true, 'melody']);
    t.eq('2つのメロディで、使える駒・テンポが同じ（基本の 8つ。テンポは 84）', [JSON.stringify(st1.pieces) === JSON.stringify(st2.pieces), PRACTICAL_PIECES.length, st1.bpm === st2.bpm, PRACTICAL_BPM], [true, 8, true, 84]);
    t.ok('ステージの説明・おわりの説明・ポイント（学ぶ内容）が、空', [st1, st2].every((s2) => s2.intro.length === 0 && s2.outro.length === 0 && s2.tips.length === 0));
    t.ok('目標の文に、「音の名前を見て」と「分からなければ勘で」がある', /音の名前/.test(st1.goalText) && /勘/.test(st1.goalText));
    t.ok('使える駒は、全部、駒の表にある', PRACTICAL_PIECES.every((n) => table.byName(n)));
    t.ok('2曲とも、リズムの骨組み（音の長さの並び）が同じ（難しさをそろえる）', rhythm(st1) === rhythm(st2));
    t.ok('2曲とも、音の高さは E5〜D6（同じ音域）・白鍵だけ（C メジャーの音）', [st1, st2].every((st) => midis(st).every((m) => m >= 76 && m <= 86 && [0, 2, 4, 5, 7, 9, 11].includes(m % 12))));
    t.ok('2曲とも、最後は C（Ⅰ・Ⅳ・Ⅵm のどれかで終われる）・長い音（8マス）で終わる', [st1, st2].every((st) => { const last = st.melody.notes[st.melody.notes.length - 1]; return last[2] % 12 === 0 && last[1] === 8; }));
    t.ok('2曲の、終わりの 2ステップは、ちがう音の並び（終わりの形を、そのまま覚えて使えない）', st1.melody.text.split('|').slice(6).join('|') !== st2.melody.text.split('|').slice(6).join('|'));
    t.ok('お手本（目標の進行）は、2曲とも 8つ・基本の駒', [st1, st2].every((st) => st.answer.length === 8 && st.answer.every((n) => PRACTICAL_PIECES.includes(n))));
    // 構成音で数える（◎ = そのステップの音が、ぜんぶ構成音 / ○ = 長い・強い音が、ぜんぶ構成音 / × = それ以外）
    t.eq('8つそろっていないと、採点しない（null）', [judgePractical([idOf('Ⅰ')], st1, table), judgePractical(new Array(8).fill(null), st1, table), judgePractical([...new Array(7).fill(idOf('Ⅰ')), null], st1, table)], [null, null, null]);
    const seg1 = (k) => stepSegments(st1.melody)[k];
    // ステップ 2（A の 2分音符）: A を含む Ⅵm・Ⅳ・Ⅱm が ◎・それ以外は ×
    t.eq('ステップ 2（長い A）: Ⅵm・Ⅳ・Ⅱm は ◎・Ⅰ・Ⅲm・Ⅴ・Ⅴ7 は ×', ['Ⅵm', 'Ⅳ', 'Ⅱm', 'Ⅰ', 'Ⅲm', 'Ⅴ', 'Ⅴ7'].map((n) => gradeStep(seg1(1), table.byName(n))), [2, 2, 2, 0, 0, 0, 0]);
    t.eq('ステップ 1（E E F。F は短い音）: Ⅰ・Ⅲm・Ⅵm は ○（短い F は外れてよい）・Ⅳ は ×（長い E が構成音でない）', ['Ⅰ', 'Ⅲm', 'Ⅵm', 'Ⅳ'].map((n) => gradeStep(seg1(0), table.byName(n))), [1, 1, 1, 0]);
    t.eq('メロディのない場所・和音のない場所は null', [gradeStep([], table.byName('Ⅰ')), gradeStep(seg1(0), null)], [null, null]);
    for (const [name, st] of [['sm1', st1], ['sm2', st2]]) {
      const r = judgePractical(full(st.answer), st, table);
      t.eq(`${name} のお手本: 8か所ぜんぶ合う（◎ か ○）・つながりは 7か所ぜんぶ自然・同じ和音のままの場所はない`, [r.fit, r.fitOf, r.clash, r.natural, r.naturalOf, r.metric], [8, 8, 0, 7, 7, METRIC_VERSION]);
      t.eq(`${name} のお手本: 記録の形（合った場所・内訳・つながり）`, [r.perfect + r.good + r.clash, r.fit === r.perfect + r.good, r.links.length, r.verdicts.length, r.board.length], [8, true, 7, 8, 8]);
    }
    const r1 = judgePractical(full(['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ7', 'Ⅰ']), st1, table);
    t.eq('同じ盤は、いつも同じ結果', judgePractical(full(['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ7', 'Ⅰ']), st1, table), r1);
    const allI = judgePractical(new Array(8).fill(idOf('Ⅰ')), st1, table);
    t.eq('Ⅰ を 8つ並べると: 合った場所は少ない（Ⅰ に合う音のステップだけ）・同じ和音のままなので、つながりは 数えない（0 / 0）', [allI.fit <= 4, allI.natural, allI.naturalOf], [true, 0, 0]);
    // つながり: となりの和音への動きが、「よくある流れ」以上か
    const ch = (n) => table.byName(n);
    t.eq('つながり: Ⅴ → Ⅰ は自然・同じ和音のままは null（数えない）・和音がなければ null', naturalLinks([ch('Ⅴ'), ch('Ⅰ'), ch('Ⅰ'), null]), [true, null, null]);
    t.ok('つながり: Ⅰ → Ⅳ・Ⅳ → Ⅴ・Ⅴ → Ⅵm・Ⅱm → Ⅴ は、自然', naturalLinks([ch('Ⅰ'), ch('Ⅳ'), ch('Ⅴ'), ch('Ⅵm')]).every(Boolean) && naturalLinks([ch('Ⅱm'), ch('Ⅴ')])[0] === true);
    // 無作為な盤: 運まかせでの、合った場所の数の平均。2つのメロディで近い（難しさの差が小さい）・学んだ人との差が大きい
    const rnd = mulberry32(20261223), ids = PRACTICAL_PIECES.map(idOf), N = 1500;
    const mean = { sm1: 0, sm2: 0 }, nat = { sm1: 0, sm2: 0 };
    let min1 = 99, min2 = 99, max1 = 0, max2 = 0;
    for (let n = 0; n < N; n++) {
      const board = Array.from({ length: 8 }, () => ids[Math.floor(rnd() * ids.length)]);
      const ra = judgePractical(board, st1, table), rb = judgePractical(board, st2, table);
      mean.sm1 += ra.fit / N; mean.sm2 += rb.fit / N; nat.sm1 += ra.natural / N; nat.sm2 += rb.natural / N;
      min1 = Math.min(min1, ra.fit); min2 = Math.min(min2, rb.fit); max1 = Math.max(max1, ra.fit); max2 = Math.max(max2, rb.fit);
    }
    t.log(`運まかせの「合った場所」の平均（構成音で数える）: sm1 = ${mean.sm1.toFixed(2)} / sm2 = ${mean.sm2.toFixed(2)}（範囲 ${min1}〜${max1} / ${min2}〜${max2}）・つながりの平均: ${nat.sm1.toFixed(2)} / ${nat.sm2.toFixed(2)}`);
    t.ok(`運まかせの合った場所の平均（sm1 ${mean.sm1.toFixed(2)}・sm2 ${mean.sm2.toFixed(2)}）: 4 か所以下（8か所中。お手本は 8。以前の数え方は 6.7）`, mean.sm1 <= 4 && mean.sm2 <= 4);
    t.ok('2つのメロディの運まかせの平均の差は 0.5 か所以下（難しさが、ほぼ同じ）', Math.abs(mean.sm1 - mean.sm2) <= 0.5);
    t.ok('運まかせで 8 か所ぜんぶ合うことは、まれ（1500通りで、最高が 7 以下）・0〜2 か所のことは、ある（幅がある）', max1 <= 7 && max2 <= 7 && min1 <= 2 && min2 <= 2);
    // 場所ごとの、合う駒の数（差がつく）と、「ぜんぶ合う盤」の、つながりの自然さ（ご指摘: メロディだけに忠実だと、微妙なコード進行になる）
    for (const [name, st] of [['sm1', st1], ['sm2', st2]]) {
      const fitSets = [];
      for (let k = 0; k < 8; k++) fitSets.push(PRACTICAL_PIECES.slice(0, 7).filter((n) => { const b = new Array(8).fill(idOf(n)); const v = judgePractical(b, st, table).verdicts[k]; return v === 'perfect' || v === 'good'; }));
      t.ok(`${name}: どの場所も、合う駒は 2〜4つ（7つの駒のうち。差がつく）: ${fitSets.map((x) => x.length).join('・')}`, fitSets.every((x) => x.length >= 2 && x.length <= 4));
      let total = 0, good6 = 0, good5 = 0; const stack = [];
      const rec = (k) => { if (k === 8) { total++; const r = judgePractical(stack.map(idOf), st, table); if (r.natural >= 6) good6++; if (r.natural >= 5) good5++; return; } for (const n of fitSets[k]) { stack.push(n); rec(k + 1); stack.pop(); } };
      rec(0);
      t.log(`${name}: ぜんぶ合う盤 ${total} 通り・そのうち つながりが 6か所以上自然 ${(good6 / total * 100).toFixed(0)}%・5か所以上 ${(good5 / total * 100).toFixed(0)}%`);
      t.ok(`${name}: ぜんぶ合う盤の 4割以上は、つながりが 6か所以上自然（メロディに忠実でも、自然な進行になりやすい）・5か所以上は 7割以上`, good6 / total >= 0.4 && good5 / total >= 0.7);
    }
  }

  // ============ 実技 2: コード進行をつくる（2026-12-23。理論の演習として、実際に進行を作る課題）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const idOf = (n) => table.byName(n).id;
    const mk = (names) => names.map((n) => (n ? idOf(n) : null));
    t.eq('使える駒は 14（ダイアトニック 10 + キーの外 4）・全部、駒の表にある・「→」は、ない', [BUILD_PIECES.length, BUILD_PIECES.every((n) => table.byName(n)), BUILD_PIECES.includes('→')], [14, true, false]);
    t.eq('キーの外の和音（Ⅱ7・Ⅲ7・Ⅵ7・Ⅳm7）が 4つ入っている', BUILD_PIECES.filter((n) => ['Ⅱ7', 'Ⅲ7', 'Ⅵ7', 'Ⅳm7'].includes(n)).length, 4);
    const bs = buildStage();
    t.eq('ステージ: id・題・テンポ・ドラムなし・点や説明を出さない・条件は 4つ', [bs.id, bs.title, bs.bpm, bs.drumId, bs.noTricks, bs.blind, bs.mode, bs.conds.length, BUILD_BPM], ['sb-build', 'コード進行をつくる', 90, 0, true, true, 'build', 4, 90]);
    t.eq('条件の id', BUILD_CONDS.map((c) => c.id), ['end', 'resolve', 'strong2', 'diatonic']);
    t.ok('条件の文に、構成が分かる名前（Ⅴ-Ⅰ終止・ツーファイブワン・ドミナント）を出さない（名前だけで置けてしまうため）・チュートリアルの言葉（そわそわ・ほっ・ぐいぐい）で書く', !/Ⅴ-Ⅰ|ツーファイブ|ドミナント|Ⅱm|Ⅴ7/.test(BUILD_CONDS.map((c) => c.text).join('')) && /そわそわ/.test(BUILD_CONDS[1].text) && /ほっ/.test(BUILD_CONDS[1].text) && /ぐいぐい/.test(BUILD_CONDS[2].text));
    t.ok('条件の文は、読点が 1つ以下', BUILD_CONDS.every((c) => (c.text.match(/、/g) || []).length <= 1));
    t.eq('答えの一例は、4つの条件ぜんぶを満たす', ((r) => [r.score, r.conds, r.placed])(judgeBuild(mk(BUILD_EXAMPLE), table)), [4, [1, 1, 1, 1], 8]);
    t.eq('Ⅰ を 8つ: ① 最後が Ⅰ ✓・ダイアトニック ✓・Ⅴ → Ⅰ なし・強進行なし → 2点', ((r) => [r.conds, r.score])(judgeBuild(mk(new Array(8).fill('Ⅰ')), table)), [[1, 0, 0, 1], 2]);
    t.eq('Ⅱm7 → Ⅴ7 → ⅠM7 のあと Ⅳ・Ⅱm・Ⅴ・Ⅰ・Ⅳ: 最後が Ⅳ なので ① ×・Ⅴ7 → ⅠM7 ✓・強進行 2回 ✓・ダイアトニック ✓ → 3点', ((r) => [r.conds, r.score])(judgeBuild(mk(['Ⅱm7', 'Ⅴ7', 'ⅠM7', 'Ⅳ', 'Ⅱm', 'Ⅴ', 'Ⅰ', 'Ⅳ']), table)), [[0, 1, 1, 1], 3]);
    t.eq('Ⅲ7 → Ⅵm → Ⅱm7 → Ⅴ7 → ⅠM7（Ⅲ7 はキーの外）: 強進行 ✓（Ⅲ7 → Ⅵm → Ⅱm7）・ダイアトニック × → 3点', ((r) => [r.conds, r.score])(judgeBuild(mk(['Ⅲ7', 'Ⅵm', 'Ⅱm7', 'Ⅴ7', 'ⅠM7', 'Ⅰ', 'Ⅳ', 'Ⅰ']), table)), [[1, 1, 1, 0], 3]);
    t.eq('8つ置かないとき（3つ）: ① × ・ダイアトニックは「8つ置いたとき」だけ → ④ ×', ((r) => [r.conds, r.placed])(judgeBuild(mk(['Ⅱm7', 'Ⅴ7', 'ⅠM7', null, null, null, null, null]), table)), [[0, 1, 1, 0], 3]);
    t.eq('Ⅴ7 のあとの「→」は Ⅴ7 のこと: Ⅴ7 → → → Ⅰ は、Ⅴ7 → Ⅰ ✓', judgeBuild(mk(['Ⅳ', 'Ⅴ7', '→', 'Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ']).map((x, k) => (k === 2 ? table.repeatId : x)), table).conds[1], 1);
    t.eq('Ⅴ7 → Ⅰ → Ⅳ（ルートが 5度ずつ下がる 2回）も、強進行 2回', judgeBuild(mk(['Ⅴ7', 'Ⅰ', 'Ⅳ', 'Ⅱm', 'Ⅱm', 'Ⅱm', 'Ⅱm', 'Ⅱm']), table).conds[2], 1);
    t.eq('強進行が 1回だけ（Ⅱm → Ⅴ のあと Ⅵm）なら ③ ×', judgeBuild(mk(['Ⅱm', 'Ⅴ', 'Ⅵm', 'Ⅲm', 'Ⅳ', 'Ⅳ', 'Ⅳ', 'Ⅳ']), table).conds[2], 0);
    t.eq('空の盤: 0点・置いた数 0', ((r) => [r.score, r.placed])(judgeBuild(new Array(8).fill(null), table)), [0, 0]);
    t.eq('実際に鳴る和音の列: 「→」は前の和音・空きは null', effectiveChords(mk(['Ⅰ', null, 'Ⅴ']).map((x, k) => (k === 1 ? table.repeatId : x)), table).map((c) => (c ? c.name : null)), ['Ⅰ', 'Ⅰ', 'Ⅴ']);
    // 無作為な盤（14個の駒から）: 運まかせの点は低い・条件ごとの、運まかせで満たす割合
    const rnd = mulberry32(20261224), N = 4000, ids = BUILD_PIECES.map(idOf);
    const cnt = [0, 0, 0, 0]; let tot = 0, hit4 = 0;
    for (let n = 0; n < N; n++) { const r = judgeBuild(Array.from({ length: 8 }, () => ids[Math.floor(rnd() * ids.length)]), table); r.conds.forEach((c, i) => { cnt[i] += c; }); tot += r.score; if (r.score === 4) hit4++; }
    t.log(`運まかせの盤（14個から）: 条件ごとに満たす割合 ① ${(cnt[0] / N * 100).toFixed(0)}% ② ${(cnt[1] / N * 100).toFixed(0)}% ③ ${(cnt[2] / N * 100).toFixed(0)}% ④ ${(cnt[3] / N * 100).toFixed(1)}%・平均 ${(tot / N).toFixed(2)} / 4・4点 ${hit4} / ${N}`);
    t.ok('運まかせの平均は 1 点以下（4点満点。学んだ人は 3〜4点）', tot / N <= 1);
    t.ok('運まかせで 4点は、まれ（1%未満）', hit4 / N < 0.01);
    t.ok('どの条件も、運まかせで満たす割合は 25% 以下（条件を知らないと、満たせない）', cnt.every((c) => c / N <= 0.25), JSON.stringify(cnt.map((c) => c / N)));
    // 自由につくる時間のステージ
    const cs = composeStage();
    t.eq('自由につくる: フリープレイと同じ（全部の駒）・案内の巡回はしない・id', [cs.id, cs.pieces, cs.noTour, cs.title], ['sf-compose', null, true, '自由につくる']);
  }

  // ============ 参加者に見せる文 ============
  {
    const strings = [];
    const walk = (v) => { if (typeof v === 'string') strings.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    for (const [k, v] of Object.entries(TEXTS)) if (typeof v !== 'function') walk(v);
    walk(SURVEY.BG_PAGES.map((p) => [p.title, p.intro])); walk(SURVEY.POST_PAGES.map((p) => [p.title, p.intro])); walk(SURVEY.SELF_ITEMS.map((q) => q.text)); walk(SURVEY.POST_ITEMS.map((q) => q.text)); walk(SURVEY.FREE_ITEMS.map((q) => q.text)); walk(SURVEY.CHORD_ITEMS.map((q) => q.text));
    t.ok('参加者に見せる文に、書きかけの印（〔 〕・TODO）がない', strings.every((s) => !/[〔〕]|TODO|未定|XXX/.test(s)));
    // ご指摘（2026-12-23）: 読点が多くて AI っぽい。1つの文に読点は 2つまで・短い文（15文字以下）に読点を付けない・「は・が・を・に・で・と・も」のすぐあとの読点は、ふやさない
    const sentences = strings.flatMap((s) => s.split(/(?<=[。！？])/).filter(Boolean));
    const heavy = sentences.filter((x) => (x.match(/、/g) || []).length >= 3);
    t.eq('参加者に見せる文: 1つの文に、読点（、）が 3つ以上ある文は、ない', heavy, []);
    const two = sentences.filter((x) => (x.match(/、/g) || []).length === 2);
    t.log(`参加者に見せる文: 読点が 2つの文 ${two.length} 個（1つの文に 2つまで）。1つの文 ${sentences.filter((x) => (x.match(/、/g) || []).length === 1).length} 個・読点なし ${sentences.filter((x) => !/、/.test(x)).length} 個`);
    t.ok('参加者に見せる文: 読点が 2つの文は、全体の 1割以下', two.length / sentences.length <= 0.1, `${two.length}/${sentences.length}`);
    t.eq('参加者に見せる文: 短い文（22文字より短い）に、読点を付けた文は、ない', sentences.filter((x) => /、/.test(x) && x.length < 22), []);
    t.ok('同意の文の版が、c3- で始まる（2026-12-23 に、時間・課題・読点を直した）', /^c3-\d{4}-\d{2}-\d{2}$/.test(TEXTS.CONSENT_VERSION));
    t.ok('同意の文: 18歳以上と同意の 2つのチェック・「協力する」「協力しない」（やめる、ではなく、何が起きるか分かる言い方）', TEXTS.CONSENT.checks.length === 2 && /18歳/.test(TEXTS.CONSENT.checks[0]) && TEXTS.CONSENT.agree === '協力する' && TEXTS.CONSENT.decline === '協力しない');
    t.ok('同意の文: 記録しないもの（名前・顔・声・映像）・やめられること・参加者番号', TEXTS.CONSENT.notRecorded.join('').includes('名前・顔・声・映像') && /いつでも/.test(TEXTS.CONSENT.free[0]) && /参加者番号/.test(TEXTS.CONSENT.free[1]) && /いつでも/.test(TEXTS.CONSENT.summary.join('')) && /参加者番号/.test(TEXTS.CONSENT.summary.join('')));
    t.ok('同意の文: 流れの帯は 5つ（質問・学ぶ前・学ぶ・学んだあと・感想）・それぞれ、時間の目安', TEXTS.CONSENT.flow.length === 5 && TEXTS.CONSENT.flow.every((s) => s.t && s.d && /^約\d+分$/.test(s.m)));
    t.ok('流れの帯の時間の合計は、およそ 1時間 25分（80〜90分。同意のページより前の説明は、のぞく。見積りの表と同じ）・文の見出しも「1時間 25分くらい」', (() => { const m = TEXTS.CONSENT.flow.reduce((a, s) => a + Number(s.m.match(/\d+/)[0]), 0); return m >= 80 && m <= 90 && /1時間 25分/.test(TEXTS.CONSENT.flowTitle); })());
    t.eq('各段階の案内は、10こ（事前の課題2つ・事前テスト・理論・途中・チュートリアル・自由につくる・事後の課題2つ・事後テスト）', Object.keys(TEXTS.PHASE_TEXT).sort().join(), ['pre_build', 'pre_prac', 'pre_test', 'learn_theory', 'mid', 'learn_tutorial', 'free_compose', 'post_build', 'post_prac', 'post_test'].sort().join());
    t.ok('実技（メロディ）の案内に、「点や正解は出ません」と「分からなければ」（勘・とりあえず）がある', /点や正解は出ません/.test(TEXTS.PHASE_TEXT.pre_prac.paras.join('')) && /分からなければ/.test(TEXTS.PHASE_TEXT.pre_prac.paras.join('')) && /勘/.test(TEXTS.PHASE_TEXT.post_prac.paras.join('')) && /音の名前/.test(TEXTS.PHASE_TEXT.pre_prac.paras.join('')));
    t.ok('実技（コード進行をつくる）の案内に、「4つの条件」・「点や正解は出ません」・「勘」・事後は「学ぶ前と同じ 4つの条件」がある', /4つの条件/.test(TEXTS.PHASE_TEXT.pre_build.paras.join('')) && /点や正解は出ません/.test(TEXTS.PHASE_TEXT.pre_build.paras.join('')) && /勘/.test(TEXTS.PHASE_TEXT.pre_build.paras.join('')) && /学ぶ前と同じ4つの条件/.test(TEXTS.PHASE_TEXT.post_build.paras.join('')));
    t.ok('テストの案内: 結果と答え合わせが出ること（文）・「わからない」を選んでよいこと・つづけて4問のきまり・「むずかしいので ここでテストを終わる」（図の下の手順）', /結果と答え合わせ/.test(TEXTS.PHASE_TEXT.pre_test.paras.join('')) && /わからない/.test(TEXTS.TEST_TEXT.points.join('')) && /つづけて4問/.test(TEXTS.TEST_TEXT.points.join('')) && /むずかしいので ここでテストを終わる/.test(TEXTS.TEST_TEXT.points.join('')));
    t.ok('「ここで終わる」だけの言い方は、もう使わない（押すと何が起きるか分かる言い方: 「むずかしいので ここでテストを終わる」「むずかしいので この課題を終わる」「ここで調査を終わる」）', TEXTS.TEST_TEXT.stopBtn === 'むずかしいので ここでテストを終わる' && TEXTS.RESULT_TEXT.endBtn === 'ここで調査を終わる' && !JSON.stringify(TEXTS).match(/"ここで終わる"/));
    t.ok('テストの画面に、終わりかたの説明の文がある（「むずかしくて分からなくなったら…そのあとの問題は出ません」）', /むずかしくて分からなくなったら/.test(TEXTS.TEST_TEXT.stopNote) && /出ません/.test(TEXTS.TEST_TEXT.stopNote));
    t.ok('案内に、図の名前（art）がある（文だけにしない）', Object.entries(TEXTS.PHASE_TEXT).every(([, v]) => typeof v.art === 'string' && v.art));
    t.ok('チュートリアルの案内は、8ステージ', /8ステージ/.test(TEXTS.PHASE_TEXT.learn_tutorial.tag));
    t.ok('自由につくる: 約 4分・得点がなるべく高くなる進行・「つぎへ」を押すこと', /4分/.test(TEXTS.PHASE_TEXT.free_compose.tag) && /得点/.test(TEXTS.PHASE_TEXT.free_compose.paras.join('')) && /つぎへ/.test(TEXTS.PHASE_TEXT.free_compose.paras.join('')));
    t.ok('途中でやめるしかた: 3つの手順（閉じる・同じリンクを開く・前の続きから始める）・同じ端末で', TEXTS.PAUSE_NOTICE.steps.length === 3 && /前の続きから始める/.test(TEXTS.PAUSE_NOTICE.steps[2]) && /同じ端末/.test(TEXTS.PAUSE_NOTICE.notes[0]));
    t.ok('再開の文に、いまの段階の名前が入る・「前の続きから始める」', TEXTS.RESUME.para('12月23日 10:00', '質問').includes('質問') && TEXTS.RESUME.cont === '前の続きから始める' && Object.keys(TEXTS.PHASE_LABEL).sort().join() === [...PHASES].sort().join());
    t.ok('テストの結果の文: 事前も、答え合わせを出す（2026-12-23 のご了承）・級のピラミッド: 1級がいちばん上（最高）', /答え合わせ/.test(TEXTS.TEST_RESULT.pre.note) && TEXTS.TEST_RESULT.reviewTitle === '答え合わせ' && /1級がいちばん上（最高）/.test(TEXTS.TEST_RESULT.pyramidCaption) && TEXTS.TEST_RESULT.pyramidTop === '最高');
    t.ok('実技の結果の文: 「合った場所」の説明（◎ か ○・構成音）・× の説明・つながりの説明', /◎ か ○/.test(TEXTS.PRAC_RESULT.help) && /構成音/.test(TEXTS.PRAC_RESULT.help) && /×/.test(TEXTS.PRAC_RESULT.help) && /つながり/.test(TEXTS.PRAC_RESULT.helpLink) && TEXTS.PRAC_RESULT.big === 'メロディに合った場所');
    t.ok('コード進行をつくる結果の文: 満たした条件・答えの一例は事後だけ（事前の note に、「事後に出る」と書く）', TEXTS.BUILD_RESULT.big === '満たした条件' && /そのときに出ます/.test(TEXTS.BUILD_RESULT.pre.note) && /ほかにもたくさん/.test(TEXTS.BUILD_RESULT.exampleNote));
    t.ok('記録の送り先の文: 自動で送られる・合言葉がない・設定', /自動で送られます/.test(TEXTS.REC_STATUS.cloud) && /合言葉/.test(TEXTS.REC_STATUS.file) && TEXTS.REC_STATUS.keyBtn === '設定する');
  }
}
