// 調査モード（game/js/game/study/）の、画面に触れない部分のテスト。2026-12-19。2026-12-22 に、問題の階段・打ち切り規則・質問の整理・8ステージ・合った場所の指標に合わせて書きなおした。
//   ・問題集: 28問（階段 12テーマ × A・B + 途中の短いテスト 4問）の形・答えの値が A と B と C で、ちがう・選択肢の入れかえ・難しさの階段（6レベル × 2問）
//   ・出題の進み具合: つづけて 4問、正解できなかったら、そこで終わり・「ここで終わる」・途中の短いテストは、全部出す
//   ・質問: Gold-MSI 日本語版「音楽的訓練」の 7項目が、原本のとおり（番号・文・選択肢・逆転）・点の出しかた・質問の数（36 → 20）
//   ・採点・伸び・級・実技のまとめ（合った場所）・流れ（順番の入れかえ・保存）・参加者に見せる文（書きかけの印がない）
import { ITEM_BANK } from '../js/game/study/itembank.js';
import { RANGE, DONT_KNOW, LEVELS, STOP_MISSES, setItems, midItems, itemById, presentItem, seededShuffle, judgeAnswer, hash32, testProgress } from '../js/game/study/items.js';
import { MT_ITEMS, CHORD_ITEMS, BG_PAGES, SELF_ITEMS, POST_ITEMS, FREE_ITEMS, POST_PAGES, LIKERT_JP, GMSI_CREDIT, musicalTraining, experienceAxis, theoryAxis, groupOf, missingAnswers, PRE_THRESHOLD } from '../js/game/study/survey.js';
import * as SURVEY from '../js/game/study/survey.js';
import { scoreResponses, skillMap, normalizedGain, levelOf, LEVEL_TABLE, GRADE_TEXT, practicalSummary, fitOf, summarize } from '../js/game/study/scoring.js';
import { PHASES, assign, newPid, cleanPid, modeOf, newState, nextPhase, enterPhase, closePhase, StudyStore, stepOf, STEP_LABELS, TUTORIAL_IDS, THEORY_CHAPTERS, PRACTICAL_MELODIES } from '../js/game/study/flow.js';
import * as TEXTS from '../js/game/study/texts.js';
import { STAGES } from '../js/game/stages.js';
import { MELODY_STAGES } from '../js/game/melodies.js';
import { CHAPTERS } from '../js/game/theory_course.js';
import { ChordTable } from '../js/core/chords.js';
import { practicalStage, judgePractical, PRACTICAL_PIECES, PRACTICAL_BPM } from '../js/game/study/practical.js';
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
  const SAME_OK = ['T20'];                                           // 進行の名前（ツーファイブワン）は、和音をかえた別の問題でも、答えの名前は同じ
  A.forEach((a, k) => {
    t.ok(`${a.tpl}: 事前と事後で、答えの値が、ちがう（答えを覚えていても、影響が出ない）`, SAME_OK.includes(a.tpl) || ans(a) !== ans(B[k]));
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
  t.eq('逆の言い方の項目は、14 番と 27 番だけ', MT_ITEMS.filter((q) => q.reverse).map((q) => q.gmsi), [14, 27]);
  t.eq('M1（14番）の文は、原本のとおり', MT_ITEMS[0].text, '自分の音楽的才能や音楽演奏を褒められたことがない');
  t.eq('M2（27番）の文は、原本のとおり', MT_ITEMS[1].text, '私は音楽家ではない');
  t.eq('M3（32番）', [MT_ITEMS[2].text, MT_ITEMS[2].options], ['私はここ＿＿年間、日常的・定期的に楽器（歌を含む）の練習をしている', ['0', '1', '2', '3', '4-5', '6-9', '10 かそれ以上']]);
  t.eq('M4（33番）', [MT_ITEMS[3].text, MT_ITEMS[3].options], ['興味が最も高かった時期には、メインの楽器（歌を含む）を一日に＿＿時間練習した', ['0', '0.5', '1', '1.5', '2', '3-4', '5 かそれ以上']]);
  t.eq('M5（35番）', [MT_ITEMS[4].text, MT_ITEMS[4].options], ['音楽理論の訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3', '4-6', '7 かそれ以上']]);
  t.eq('M6（36番）', [MT_ITEMS[5].text, MT_ITEMS[5].options], ['これまでに楽器（歌も含む）の正式な訓練を＿＿年間受けた', ['0', '0.5', '1', '2', '3-5', '6-9', '10 かそれ以上']]);
  t.eq('M7（37番）', [MT_ITEMS[6].text, MT_ITEMS[6].options], ['私は＿＿種類の楽器を演奏できる', ['0', '1', '2', '3', '4', '5', '6 かそれ以上']]);
  t.eq('7段階の言葉は、原本のとおり', LIKERT_JP, ['全くあてはまらない', 'ほとんどあてはまらない', 'あまりあてはまらない', 'どちらでもない', 'わりとあてはまる', 'よくあてはまる', '実によくあてはまる']);
  t.ok('出典の文に、Gold-MSI・2014・2022 が入っている', /Gold-MSI/.test(GMSI_CREDIT) && /2014/.test(GMSI_CREDIT) && /2022/.test(GMSI_CREDIT));
  t.ok('Gold-MSI の、個人が分かる欄（ID・住所・職業・学歴・名前・E メール）は、聞かない', !JSON.stringify([BG_PAGES, SELF_ITEMS, POST_PAGES]).match(/住所|職業|学歴|名字|誕生日|E メール|メールアドレス|名前（/));

  // 点の出しかた
  {
    const all4 = { M1: 4, M2: 4, M3: 3, M4: 3, M5: 3, M6: 3, M7: 3 };
    t.eq('M1・M2 は 8 − 答え / M3〜M7 は 選択肢の並び順（番号 + 1）', musicalTraining(all4), { parts: [4, 4, 4, 4, 4, 4, 4], total: 28, complete: true });
    t.eq('いちばん低い点: M1・M2 = 7（実によくあてはまる = 1点に反転）・M3〜M7 = 番号 0（1点）→ 7', musicalTraining({ M1: 7, M2: 7, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0 }).total, 7);
    t.eq('最高: M1 = 1・M2 = 1（8 − 1 = 7 点）・M3〜M7 = 6（7 点）→ 49', musicalTraining({ M1: 1, M2: 1, M3: 6, M4: 6, M5: 6, M6: 6, M7: 6 }).total, 49);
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
  t.eq('段階は 14（intro〜end）・最初は intro・最後は end', [PHASES.length, PHASES[0], PHASES[PHASES.length - 1]], [14, 'intro', 'end']);
  t.eq('段階の順番（selfpre は bg に統合・selfpost は、事後の実技の前）', PHASES.join(' > '), 'intro > bg > pre_test > pre_prac > learn_theory > mid > learn_tutorial > selfpost > post_prac > post_test > post_survey > result > free > end');
  t.eq('進み具合の 5つの区切り', STEP_LABELS, ['はじめに', '学ぶ前', '学習', '学んだあと', 'おわり']);
  t.eq('どの段階も、5つの区切りのどれか・順番に進む', PHASES.map(stepOf).every((v, k, a) => v >= 0 && v <= 4 && (k === 0 || v >= a[k - 1])), true);
  t.eq('次の段階（最後は null）', [nextPhase('intro'), nextPhase('result'), nextPhase('end')], ['bg', 'free', null]);
  t.eq('学ぶ章 c1〜c4・チュートリアルは t07 までの 8ステージ・実技は m01・m02', [THEORY_CHAPTERS, TUTORIAL_IDS, PRACTICAL_MELODIES], [['c1', 'c2', 'c3', 'c4'], ['t00', 't01', 't02', 't04', 't05', 't06', 't03', 't07'], ['m01', 'm02']]);
  t.ok('学ぶ章・ステージ・メロディは、ゲームに、ある', THEORY_CHAPTERS.every((id) => CHAPTERS.some((c) => c.id === id)) && TUTORIAL_IDS.every((id) => STAGES.some((s) => s.id === id)) && PRACTICAL_MELODIES.every((id) => MELODY_STAGES.some((s) => s.id === id)));
  t.ok('チュートリアルの 8ステージは、ゲームの並びの、はじめの 8つ（王道進行 t07 まで）', STAGES.slice(0, 8).map((s) => s.id).join() === TUTORIAL_IDS.join() && STAGES[7].title === '王道進行');
  t.eq('順番の入れかえ: 偶数 = A 形が先・奇数 = B 形が先', [assign('P1000').forms, assign('P1001').forms, assign('P4826').forms, assign('P4827').forms], [['A', 'B'], ['B', 'A'], ['A', 'B'], ['B', 'A']]);
  t.eq('メロディの順番: 番号を 2で割った数が偶数 = m01 が先', [assign('P1000').melodies, assign('P1002').melodies, assign('P1004').melodies, assign('P1006').melodies], [['m01', 'm02'], ['m02', 'm01'], ['m01', 'm02'], ['m02', 'm01']]);
  t.eq('形とメロディの順番は、独立（4つの組が、そろう）', (() => { const s = new Set(); for (let n = 0; n < 8; n++) { const a = assign(`P${1000 + n}`); s.add(a.forms.join() + '|' + a.melodies.join()); } return s.size; })(), 4);
  t.eq('番号に数字がなくても、決まる', Array.isArray(assign('abc').forms) && assign('abc').forms.length === 2, true);
  t.eq('本番の番号の作りかた: P + 4けた', /^P[1-9]\d{3}$/.test(newPid()) && newPid(() => 0) === 'P1000' && newPid(() => 0.9999) === 'P9999', true);
  t.eq('&pid= の掃除: 英数字・_・- だけ・12文字まで', [cleanPid('T01'), cleanPid('a b/c<d>'), cleanPid('x'.repeat(30)).length], ['T01', 'abcd', 12]);
  t.eq('?study= の読み取り', [modeOf('?study=pilot'), modeOf('?study=A'), modeOf('?study=main'), modeOf('?study=b'), modeOf('?study=x'), modeOf('')], ['pilot', 'pilot', 'main', 'main', null, null]);
  {
    const st = newState({ mode: 'pilot', pid: 'P1001', now: 1000 });
    t.eq('新しい状態: 段階 intro・順番は B → A・テストの進み具合の入れ物がある', [st.phase, st.order.forms, st.finishedAt, st.consent, typeof st.tests], ['intro', ['B', 'A'], null, null, 'object']);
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
    store.clear(); t.eq('消すと、null', store.load(), null);
    t.eq('保存できない環境でも、止まらない', new StudyStore({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }).save(st), false);
  }

  // ============ まとめ（成長カードの材料）============
  {
    const st = newState({ mode: 'main', pid: 'P1000', now: 0 });                   // A → B・m01 → m02
    const fill = (list, nCorrect, target) => list.forEach((it, k) => { target[it.id] = k < nCorrect ? { choice: 0, correct: true } : { choice: 1, correct: false }; });
    fill(A, 4, st.answers.pre); fill(B, 10, st.answers.post); fill(C, 2, st.answers.mid);
    st.tests = { pre: { stopped: 'rule', reached: 8 }, post: { stopped: null, reached: 12 } };
    st.practical.pre = { clash: 4, mixed: 1, good: 1, perfect: 2, fit: 3, fitOf: 8 }; st.practical.post = { clash: 1, mixed: 1, good: 2, perfect: 4, fit: 6, fitOf: 8 };
    st.surveys = { bg: { M1: 4, M2: 4, M3: 3, M4: 3, M5: 3, M6: 3, M7: 3, K2: 1, K3: 1, S1: 2, S2: 2 }, selfpost: { S1: 5, S2: 5 }, post: {} };
    st.phaseLog = [{ phase: 'learn_theory', t0: 0, t1: 30 * 60000 }, { phase: 'learn_tutorial', t0: 30 * 60000, t1: 50 * 60000 }];
    const s = summarize(st);
    t.eq('まとめ: 事前 4・事後 10・途中 2/4', [s.pre.correct, s.post.correct, s.mid.correct, s.mid.total], [4, 10, 2, 4]);
    t.eq('まとめ: 素点の差 6・ゲイン (10 − 4) ÷ 8 = 0.75', [s.diff, s.gain], [6, 0.75]);
    t.eq('まとめ: 級（事前 5級 → 事後 2級）', [s.level.pre, s.level.post], [5, 2]);
    t.eq('まとめ: 実技の合った場所 3 → 6（3か所ふえた）・ぶつかる場所 4 → 1', [s.practical.fitPre.fit, s.practical.fitPost.fit, s.practical.delta, s.practical.pre.clash, s.practical.post.clash], [3, 6, 3, 4, 1]);
    t.eq('まとめ: 形は A → B・メロディは m01 → m02', [s.forms, s.melodies], [{ pre: 'A', post: 'B' }, { pre: 'm01', post: 'm02' }]);
    t.eq('まとめ: 音楽的訓練の点 28', s.mt, 28);
    t.eq('まとめ: 区分 ②（経験あり・理論なし）', s.group, 2);
    t.eq('まとめ: 学習の時間（分）理論 30・チュートリアル 20', [s.minutes.theory, s.minutes.tutorial], [30, 20]);
    t.eq('まとめ: 自信（学ぶ前は背景のページ・学んだあとは別のページ）2 → 5', [s.self.pre.S1, s.self.post.S1], [2, 5]);
    t.eq('まとめ: 出した問題の数（事前 8・事後 12）', [s.tests.pre.reached, s.tests.post.reached], [8, 12]);
    t.eq('まとめ: レベルごと（Lv.1 は 事前 2/2・事後 2/2 / Lv.3 は 事前 0/2・事後 2/2 / Lv.5 は 事前 0/2・事後 2/2）', [s.byLevel[0], s.byLevel[2], s.byLevel[4]].map((x) => [x.pre.correct, x.post.correct]), [[2, 2], [0, 2], [0, 2]]);
    const blank = summarize(newState({ mode: 'pilot', pid: 'P1001', now: 0 }));
    t.eq('答えがないとき: 伸び・級・区分は null（エラーにならない）', [blank.gain, blank.level.pre, blank.group, blank.diff], [null, null, null, null]);
  }

  // ============ 実技（メロディにコードをつける）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const st1 = practicalStage(MELODY_STAGES.find((m) => m.id === 'm01')), st2 = practicalStage(MELODY_STAGES.find((m) => m.id === 'm02'));
    t.eq('調査用のステージ: id・題・テンポ・使える駒・点や説明を出さない印', [st1.id, st2.id, st1.title, st1.bpm, st2.bpm, st1.pieces, st1.noTricks, st1.blind], ['sp-m01', 'sp-m02', '課題のメロディ', PRACTICAL_BPM, PRACTICAL_BPM, PRACTICAL_PIECES, true, true]);
    t.eq('2つのメロディで、使える駒が同じ（基本の 8つ）・テンポが同じ', [JSON.stringify(st1.pieces) === JSON.stringify(st2.pieces), PRACTICAL_PIECES.length, st1.bpm === st2.bpm], [true, 8, true]);
    t.ok('ステージの説明・おわりの説明・ポイント（学ぶ内容）が、空', [st1, st2].every((s2) => s2.intro.length === 0 && s2.outro.length === 0 && s2.tips.length === 0));
    t.ok('目標の文に、「分からなければ勘で」の案内がある', /勘|適当|なじみ|馴染/.test(st1.goalText));
    t.ok('メロディそのものは、もとのまま・もとの id を覚えている', st1.melody === MELODY_STAGES[0].melody && st1.baseId === 'm01' && st2.baseId === 'm02');
    t.ok('使える駒は、全部、駒の表にある', PRACTICAL_PIECES.every((n) => table.byName(n)));
    const idOf = (n) => table.byName(n).id;
    t.eq('8つそろっていないと、採点しない（null）', [judgePractical([idOf('Ⅰ')], st1, table), judgePractical(new Array(8).fill(null), st1, table), judgePractical([...new Array(7).fill(idOf('Ⅰ')), null], st1, table)], [null, null, null]);
    const full = (names) => names.map(idOf);
    const r1 = judgePractical(full(['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ7', 'Ⅰ']), st1, table);
    t.eq('採点の結果: 8つの和音の名前・場所の評価の内訳が、8か所ぶんになる', [r1.board.length, r1.clash + r1.mixed + r1.good + r1.perfect + r1.missing, r1.notedSteps], [8, 8, 8]);
    t.eq('合った場所（fit）= ◎ + ○ = 8 − ぶつかる − △', [r1.fit, r1.fit === r1.perfect + r1.good, r1.fit === 8 - r1.clash - r1.mixed, r1.fitOf], [r1.perfect + r1.good, true, true, 8]);
    t.eq('同じ盤は、いつも同じ結果', judgePractical(full(['Ⅰ', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅳ', 'Ⅴ7', 'Ⅰ']), st1, table), r1);
    t.ok('メロディ m01 のお手本（基本の駒）は、ぶつかる場所が、1か所以下', r1.clash <= 1);
    // 無作為な盤: 運まかせでの、合った場所の数の平均。2つのメロディで、近い（難しさの差が、小さい）・学んだ人との差がある
    const rnd = mulberry32(20261219), mean = { m01: 0, m02: 0 }, clash = { m01: 0, m02: 0 }, N = 1500, ids = PRACTICAL_PIECES.map(idOf);
    let min1 = 99, min2 = 99, max1 = 0, max2 = 0, inv = true;
    for (let n = 0; n < N; n++) {
      const board = Array.from({ length: 8 }, () => ids[Math.floor(rnd() * ids.length)]);
      const ra = judgePractical(board, st1, table), rb = judgePractical(board, st2, table);
      if (ra.fit !== 8 - ra.clash - ra.mixed || rb.fit !== 8 - rb.clash - rb.mixed) inv = false;
      mean.m01 += ra.fit / N; mean.m02 += rb.fit / N; clash.m01 += ra.clash / N; clash.m02 += rb.clash / N;
      min1 = Math.min(min1, ra.fit); min2 = Math.min(min2, rb.fit); max1 = Math.max(max1, ra.fit); max2 = Math.max(max2, rb.fit);
    }
    // （調べ）◎ だけ・◎ + ○ ・伸びしろ: 運まかせの平均と、1か所ずつ いちばんよい駒を選んだ盤（お手本）
    {
      const rnd2 = mulberry32(777); const sums = { m01: { perfect: 0, good: 0, mixed: 0, clash: 0 }, m02: { perfect: 0, good: 0, mixed: 0, clash: 0 } };
      for (let n = 0; n < 1500; n++) { const board = Array.from({ length: 8 }, () => ids[Math.floor(rnd2() * ids.length)]); for (const [k, st] of [['m01', st1], ['m02', st2]]) { const r = judgePractical(board, st, table); for (const q of ['perfect', 'good', 'mixed', 'clash']) sums[k][q] += r[q] / 1500; } }
      const best = (st) => { let perfect = 0, fit = 0; for (let k = 0; k < 8; k++) { let bp = 0, bf = 0; for (const p of ids) { const b = new Array(8).fill(idOf('Ⅰ')); b[k] = p; const r = judgePractical(b, st, table); const v = r.verdicts[k]; bp = Math.max(bp, v === 'perfect' || v === 'color' ? 1 : 0); bf = Math.max(bf, v === 'perfect' || v === 'color' || v === 'good' ? 1 : 0); } perfect += bp; fit += bf; } return { perfect, fit }; };
      t.log('（調べ）運まかせの平均 m01 ' + JSON.stringify(Object.fromEntries(Object.entries(sums.m01).map(([a, v]) => [a, +v.toFixed(2)]))) + ' / m02 ' + JSON.stringify(Object.fromEntries(Object.entries(sums.m02).map(([a, v]) => [a, +v.toFixed(2)]))) + ' ・1か所ずつ最良: m01 ' + JSON.stringify(best(st1)) + ' / m02 ' + JSON.stringify(best(st2)));
    }
    t.log(`運まかせの「合った場所」の平均: m01 = ${mean.m01.toFixed(2)} / m02 = ${mean.m02.toFixed(2)}（範囲 ${min1}〜${max1} / ${min2}〜${max2}）・ぶつかる場所の平均: ${clash.m01.toFixed(2)} / ${clash.m02.toFixed(2)}`);
    t.ok('どの盤でも、合った場所 = 8 − ぶつかる − △（無作為 1500通り）', inv);
    t.ok(`運まかせの合った場所の平均（m01 ${mean.m01.toFixed(2)}・m02 ${mean.m02.toFixed(2)}）: 2つのメロディの差が 0.4 か所以下（難しさが、ほぼ同じ）`, Math.abs(mean.m01 - mean.m02) <= 0.4);
    t.ok('運まかせの合った場所は、平均 6.2 か所以下（8か所中。学んだ人との差が、1.5 か所以上ある）', mean.m01 <= 6.2 && mean.m02 <= 6.2);
    t.ok('合った場所が、8（全部）のこともあり、4 以下のこともある（幅がある）', max1 >= 8 && max2 >= 8 && min1 <= 4 && min2 <= 4);
  }

  // ============ 参加者に見せる文 ============
  {
    const strings = [];
    const walk = (v) => { if (typeof v === 'string') strings.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
    for (const [k, v] of Object.entries(TEXTS)) if (typeof v !== 'function') walk(v);
    t.ok('参加者に見せる文に、書きかけの印（〔 〕・TODO）がない', strings.every((s) => !/[〔〕]|TODO|未定|XXX/.test(s)));
    t.ok('同意の文の版が、c2- で始まる（2026-12-22 に、図つきの文に作りなおした）', /^c2-\d{4}-\d{2}-\d{2}$/.test(TEXTS.CONSENT_VERSION));
    t.ok('同意の文: 18歳以上と同意の 2つのチェック・「協力する」「やめる」', TEXTS.CONSENT.checks.length === 2 && /18歳/.test(TEXTS.CONSENT.checks[0]) && TEXTS.CONSENT.agree === '協力する' && TEXTS.CONSENT.decline === 'やめる');
    t.ok('同意の文: 記録しないもの（名前・顔・声・映像）・やめられること・参加者番号', TEXTS.CONSENT.notRecorded.join('').includes('名前・顔・声・映像') && /いつでも/.test(TEXTS.CONSENT.free[0]) && /参加者番号/.test(TEXTS.CONSENT.free[1]) && /いつでも/.test(TEXTS.CONSENT.summary) && /参加者番号/.test(TEXTS.CONSENT.summary));
    t.ok('同意の文: 流れの帯は 5つ（質問・学ぶ前・学ぶ・学んだあと・感想）・それぞれ、時間の目安', TEXTS.CONSENT.flow.length === 5 && TEXTS.CONSENT.flow.every((s) => s.t && s.d && /^約\d+分$/.test(s.m)));
    t.ok('流れの帯の時間の合計は、およそ 1時間 10分（65〜75分。同意のページより前の説明は、のぞく。見積りの表と同じ）', (() => { const m = TEXTS.CONSENT.flow.reduce((a, s) => a + Number(s.m.match(/\d+/)[0]), 0); return m >= 65 && m <= 75; })());
    t.ok('各段階の案内は、7つ（事前テスト・事前の実技・理論・途中・チュートリアル・事後の実技・事後テスト）', Object.keys(TEXTS.PHASE_TEXT).join() === 'pre_test,pre_prac,learn_theory,mid,learn_tutorial,post_prac,post_test');
    t.ok('実技の案内に、「点や正解は出ません」と「適当に置いてみましょう」（分からなければ勘で）がある', /点や正解は出ません/.test(TEXTS.PHASE_TEXT.pre_prac.paras.join('')) && /適当に置いてみましょう/.test(TEXTS.PHASE_TEXT.pre_prac.paras.join('')) && /勘/.test(TEXTS.PHASE_TEXT.post_prac.paras.join('')));
    t.ok('テストの案内に、「わからない」を選んでよいこと・つづけて 4問のきまり・結果が出ること', /わからない/.test(TEXTS.PHASE_TEXT.pre_test.paras.join('')) && /つづけて 4問/.test(TEXTS.PHASE_TEXT.pre_test.paras.join('')) && /結果/.test(TEXTS.PHASE_TEXT.pre_test.paras.join('')));
    t.ok('案内に、図の名前（art）がある（文だけにしない）', Object.entries(TEXTS.PHASE_TEXT).every(([, v]) => typeof v.art === 'string' && v.art));
    t.ok('チュートリアルの案内は、8ステージ', /8ステージ/.test(TEXTS.PHASE_TEXT.learn_tutorial.tag));
    t.ok('途中でやめるしかた: 3つの手順（閉じる・同じリンクを開く・続きから）・同じ端末で', TEXTS.PAUSE_NOTICE.steps.length === 3 && /続きから/.test(TEXTS.PAUSE_NOTICE.steps[2]) && /同じ端末/.test(TEXTS.PAUSE_NOTICE.notes[0]));
    t.ok('再開の文に、いまの段階の名前が入る', TEXTS.RESUME.para('12月22日 10:00', '質問').includes('質問') && Object.keys(TEXTS.PHASE_LABEL).sort().join() === [...PHASES].sort().join());
    t.ok('テストの結果の文: 事前は、答えは「あとで見られる」・事後・途中は答え合わせ', /見られます/.test(TEXTS.TEST_RESULT.pre.note) && TEXTS.TEST_RESULT.reviewTitle === '答え合わせ');
    t.ok('実技の結果の文: 「合った場所」の説明（◎ か ○）・△ と × の説明', /◎ か ○/.test(TEXTS.PRAC_RESULT.help) && /△/.test(TEXTS.PRAC_RESULT.help) && /×/.test(TEXTS.PRAC_RESULT.help) && TEXTS.PRAC_RESULT.big === 'メロディに合った場所');
    t.ok('記録の送り先の文: 自動で送られる・合言葉がない・設定', /自動で送られます/.test(TEXTS.REC_STATUS.cloud) && /合言葉/.test(TEXTS.REC_STATUS.file) && TEXTS.REC_STATUS.keyBtn === '設定する');
  }
}
