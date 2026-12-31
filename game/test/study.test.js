// 調査モード（game/js/game/study/）の、画面に触れない部分のテスト。2026-12-19。2026-12-22 に、問題の階段・打ち切り規則・質問の整理・8ステージ・合った場所の指標に合わせて書きなおした。
//   2026-12-23: 実技を 2つに（コード進行を作る・メロディにコードをつける。構成音で数える・つながり）・自由に作る時間・M1・M2 を肯定の文に・T20 を別の問題に・読点の少ない文・級のピラミッド。
//   2026-12-29: 学習で習わない問題（セカンダリードミナント・裏コード）をやめて、習った進行をほかのキーで使う問題に替えた → 「どの問題も、学習の範囲の中か」を、毎回調べる。事後のメロディ sm3・7つの区切り・扉の文・順番の参加者番号
//   2026-12-29 の 3回目: 選択肢を見くらべるだけで答えが分かる問題をなくした（→ cues で毎回調べる）・メロディの課題は「合った場所」と「コード進行の得点」の 2つ・扉の文（学習・アンケートの扉に、テスト・正解・間違いと書かない）・自由に作る時間は残り3分から終われる
//   ・問題集: 28問（階段 12テーマ × A・B + 途中の確認クイズ 4問）の形・答えの値が A と B と C で、違う・選択肢の入れかえ・難しさの階段（6レベル × 2問）
//   ・出題の進み具合: つづけて 4問、正解できなかったら、そこで終わり・「ここで終わる」・途中の確認クイズは、全部出す
//   ・質問: Gold-MSI 日本語版「音楽的訓練」の 7項目が、原本のとおり（番号・文・選択肢・逆転）・点の出しかた・質問の数（36 → 20）
//   ・採点・伸び・級・実技のまとめ（合った場所）・流れ（順番の入れかえ・保存）・参加者に見せる文（書きかけの印がない）
import { ITEM_BANK } from '../js/game/study/itembank.js';
import { RANGE, DONT_KNOW, LEVELS, STOP_MISSES, setItems, midItems, itemById, presentItem, seededShuffle, judgeAnswer, hash32, testProgress } from '../js/game/study/items.js';
import { MT_ITEMS, CHORD_ITEMS, BG_PAGES, SELF_ITEMS, POST_ITEMS, FREE_ITEMS, POST_PAGES, LIKERT_JP, GMSI_CREDIT, musicalTraining, experienceAxis, theoryAxis, groupOf, missingAnswers, PRE_THRESHOLD } from '../js/game/study/survey.js';
import * as SURVEY from '../js/game/study/survey.js';
import { scoreResponses, skillMap, normalizedGain, levelOf, LEVEL_TABLE, GRADE_TEXT, GRADE_BEST, practicalSummary, fitOf, summarize } from '../js/game/study/scoring.js';
import { PHASES, assign, newPid, cleanPid, modeOf, newState, nextPhase, enterPhase, closePhase, StudyStore, stepOf, STEP_LABELS, TUTORIAL_IDS, THEORY_CHAPTERS, PRACTICAL_MELODIES, COMPOSE_MS, COMPOSE_MIN_MS, TASK_MS, TASK_WARN_MS, STUDY_REV, FLOW_VERSION, kindOf, SEAT_FROM, SEAT_TO, seatPid } from '../js/game/study/flow.js';
import * as TEXTS from '../js/game/study/texts.js';
import { STAGES } from '../js/game/stages.js';
import { CHAPTERS, CARD_COUNT, forStudy } from '../js/game/theory_course.js';
import { TUTORIAL_SLIDES } from '../js/game/tutorial_slides.js';
import { splitRich, noteOf, GLOSSARY } from '../js/game/glossary.js';

import { ChordTable } from '../js/core/chords.js';
import { practicalStage, judgePractical, PRACTICAL_PIECES, PRACTICAL_BPM, PRACTICAL_TITLE, STUDY_MELODIES, METRIC_VERSION } from '../js/game/study/practical.js';
import { buildStage, judgeBuild, BUILD_BPM } from '../js/game/study/build.js';
import { MELODY_STAGES } from '../js/game/melodies.js';
import { composeStage } from '../js/game/study/controller.js';
import { opsStage, OpsTracker, classifyOp, OPS_NEED, OPS_ORDER, OPS_BPM, OPS_TITLE } from '../js/game/study/ops.js';
import { Game } from '../js/game/game.js';
import { stepSegments, judgeMelody } from '../js/core/melody.js';
import { mulberry32 } from '../js/game/study/items.js';

const fakeStorage = () => { const m = {}; return { getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: (k) => { delete m[k]; }, m }; };

export async function run(t) {
  // ============ 問題集 ============
  const items = ITEM_BANK.items;
  t.eq('問題は 28問（階段 12テーマ × A・B + 途中の確認クイズ 4問）', items.length, 28);
  t.eq('id は、重ならない', new Set(items.map((i) => i.id)).size, 28);
  t.ok('版（version）が、k4- で始まる（2026-12-29 の 2回目: 選択肢だけで答えが分かる 12問を直した）', /^k4-[0-9a-f]{8}$/.test(ITEM_BANK.version));
  t.eq('「分からない」の文字', DONT_KNOW, '分からない');
  for (const i of items) {
    t.ok(`${i.id}: 選択肢は 4つ・重ならない・正解の番号は 0〜3・文が空でない`, i.options.length === 4 && new Set(i.options).size === 4 && i.answer >= 0 && i.answer < 4 && i.stem.length >= 10);
    t.ok(`${i.id}: 答えの理由（why）がある（結果の画面の答え合わせに使う）`, typeof i.why === 'string' && i.why.length >= 8);
    t.ok(`${i.id}: 形は A・B・C のどれか・レベルは 1〜6`, ['A', 'B', 'C'].includes(i.form) && i.lv >= 1 && i.lv <= 6);
  }

  // ---- 難しさの階段（2026-12-22 のご指摘: 問題の専門性・難易度に差がなく、実力を測って区別できない）
  t.eq('階段は 6レベル・名前がある', [LEVELS.length, LEVELS.map((l) => l.no), LEVELS.every((l) => l.name && l.short && l.taught)], [6, [1, 2, 3, 4, 5, 6], true]);
  t.eq('階段のテーマは 12（2問ずつ 6レベル）', [ITEM_BANK.ladder.length, new Set(ITEM_BANK.ladder).size], [12, 12]);
  const A = setItems('A'), B = setItems('B'), C = midItems();
  t.eq('A 形・B 形は、12問・階段の順（やさしい → 難しい）', [A.length, B.length, A.map((i) => i.tpl).join() === ITEM_BANK.ladder.join(), B.map((i) => i.tpl).join() === ITEM_BANK.ladder.join()], [12, 12, true, true]);
  t.eq('レベルは、1・1・2・2・3・3・4・4・5・5・6・6 の順', A.map((i) => i.lv), [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  t.eq('レベル 6 は、習ったことの組み合わせ（チュートリアルで習った進行を、ほかのキーで使う。ch = tut）', A.filter((i) => i.lv === 6).map((i) => i.ch), ['tut', 'tut']);
  t.eq('レベルごとに、違う内容（同じテーマが、2回出ない）', new Set(A.map((i) => i.topic)).size, 12);
  t.eq('途中の確認クイズは 4問（C 形・章 c1〜c4 が 1問ずつ）', [C.length, C.map((i) => i.form), C.map((i) => i.ch)], [4, ['C', 'C', 'C', 'C'], ['c1', 'c2', 'c3', 'c4']]);
  t.eq('A 形と B 形は、同じ章・同じレベル・同じテーマ（同じ単元・同じレベル）', A.map((a, k) => [a.ch === B[k].ch, a.lv === B[k].lv, a.topic === B[k].topic]).flat().every(Boolean), true);
  const ans = (i) => i.options[i.answer];
  A.forEach((a, k) => {
    t.ok(`${a.tpl}: 事前と事後で、答えの値が、違う（答えを覚えていても、影響が出ない。例外なし）`, ans(a) !== ans(B[k]));
    t.ok(`${a.tpl}: 事前と事後で、問題文が、違う`, a.stem !== B[k].stem);
  });
  C.forEach((c) => {
    const a = itemById(`${c.tpl}-A`), b = itemById(`${c.tpl}-B`);
    t.ok(`${c.tpl}: 途中のテストの答えは、A・B と、違う`, ans(c) !== ans(a) && ans(c) !== ans(b) && c.stem !== a.stem && c.stem !== b.stem);
  });
  // 同じ形の中で、ほかの問題の問題文に、答えが出ていない（A 形・B 形・C 形。短すぎる答え・半音・全音は、除く）
  for (const [name, list] of [['A', A], ['B', B], ['C', C]]) {
    const leaks = [];
    for (const i of list) for (const j of list) if (i !== j) { const a = ans(i); if (a.length >= 3 && !['半音', '全音'].includes(a) && j.stem.includes(a)) leaks.push(`${i.id} の答え「${a}」が ${j.id} の問題文に`); }
    t.eq(`${name} 形: 問題文に、ほかの問題の答えが出ていない`, leaks, []);
  }
  t.ok('答えの位置: もとの並びは、いつも 0（画面で、人ごとに入れかえる）', items.every((i) => i.answer === 0));
  // 2026-12-29 のご指摘「半音２つ分の音程を聞くテストで『オクターブ（半音12個）』などと書いてしまったら、答えがそれじゃ無いと分かってしまう」: 内容を知らなくても、選択肢を見くらべるだけで答えが分かる・消せる作りになっていないか
  const cues = (i) => {
    const ops = i.options, a = ops[i.answer], out = [];
    if (ops.some((o) => /（/.test(o))) out.push('選択肢に、かっこの説明がある');
    for (const [name, has] of [['♯ か ♭', (o) => /[♯♭]/.test(o)], ['m', (o) => /m/.test(o)], ['7', (o) => /[A-G][♯♭]?m?M?7/.test(o)]]) {
      const n = ops.filter(has).length;
      if ((n === 1 && has(a)) || (n === ops.length - 1 && !has(a))) out.push(`${name} の有無が、正解だけ違う`);
    }
    if (/[Ⅰ-Ⅶ]m/.test(i.stem) && ops.some((o) => /^[A-G][♯♭]?$/.test(o))) out.push('「○m は？」と聞いているのに、m のないコードがある');
    if (/終わった/.test(i.stem) && ops.every((o) => o.includes(' → '))) { const last = ops.map((o) => o.split(' → ').pop()); if (last.filter((x) => x === a.split(' → ').pop()).length === 1) out.push('主音で終わるのが、正解だけ'); }
    if (ops.every((o) => o.includes('・'))) {                                        // 音の並び: 正解だけが、ほかの全部に似ている（1か所だけ違う）と、見くらべて分かる
      const q = ops.map((o) => o.split('・')), near = q.map((p) => q.filter((r) => r !== p && r.filter((x, k) => x !== p[k]).length === 1).length), top = Math.max(...near);
      if (near[i.answer] === top && near.filter((x) => x === top).length === 1) out.push('正解が、ほかの全部に一番似ている');
    }
    if (/進行の名前/.test(i.stem)) { const n = i.stem.split('→').length, known = { ツーファイブワン: 3, 'Ⅳ-Ⅴ-Ⅵ進行': 3 }; if (ops.some((o) => known[o] && known[o] !== n)) out.push('コードの数で、消せる名前がある'); }
    return out;
  };
  t.eq('どの問題も、選択肢を見くらべるだけでは答えが分からない・消せない', items.map((i) => [i.id, cues(i)]).filter(([, o]) => o.length), []);
  t.eq('調べ方が空振りでない: 直す前の問題（かっこの説明・m のないコード・正解だけ ♯ がある・主音で終わるのが正解だけ・まん中の並び・コードの数）は、どれも見つかる', [
    { stem: '半音2つ分の高さの違いを何といいますか？', options: ['全音', '半音', '1音半（半音3つ）', 'オクターブ（半音12個）'], answer: 0 },
    { stem: 'D メジャーキーの Ⅱm（ダイアトニックコード）は？', options: ['Em', 'E', 'F♯m', 'Gm'], answer: 0 },
    { stem: 'D メジャースケールの 7番目の音は？', options: ['C♯', 'C', 'B', 'D'], answer: 0 },
    { stem: 'G メジャーキーで、曲の最後に弾くと一番しっかり「終わった」と感じる進み方は？', options: ['D7 → G', 'G → D7', 'Em → C', 'Am → Bm'], answer: 0 },
    { stem: 'Dm（トライアド）は、どの3つの音でできていますか？', options: ['D・F・A', 'D・F♯・A', 'D・E・A', 'D・F・B'], answer: 0 },
    { stem: 'F メジャーキーの B♭M7 → C7 → Am7 → Dm7。この進行の名前は？', options: ['王道進行', 'ツーファイブワン', '小室進行', 'Ⅳ-Ⅴ-Ⅵ進行'], answer: 0 },
  ].map((i) => cues(i).length > 0), [true, true, true, true, true, true]);
  // 2026-12-23 のご指摘: 事後テストに、答えが「ツーファイブワン」のまま、問題をずらしただけのものがある → T20 は、A = ツーファイブワン・B = 王道進行（別の進行の名前当て）
  t.eq('T20: A の答えはツーファイブワン・B の答えは王道進行（答えの文字が違う）', [ans(itemById('T20-A')), ans(itemById('T20-B'))], ['ツーファイブワン', '王道進行']);
  t.ok('T20: 2つの問題文に、ツーファイブワン・王道進行の名前を、書かない（答えが問題文に出ない）・どちらも、F メジャーキーの 7th コード（チュートリアルの C の例と違う調）', !/ツーファイブワン|王道進行/.test(itemById('T20-A').stem + itemById('T20-B').stem) && /F メジャーキー/.test(itemById('T20-A').stem) && /F メジャーキー/.test(itemById('T20-B').stem) && !/CM7|Dm7 → G7/.test(itemById('T20-A').stem + itemById('T20-B').stem));
  t.ok('T20: 選択肢は、4つとも違う名前・B（4つのコードの進行）の選択肢に「ツーファイブワン」を入れない（名前から、3つのコードだと分かって、消せる）', [itemById('T20-A'), itemById('T20-B')].every((i) => new Set(i.options).size === 4) && !itemById('T20-B').options.includes('ツーファイブワン'));
  t.ok('どの問題の組も、答えの文字が、A・B・C で重ならない（全 12テーマ + C 形）', ITEM_BANK.ladder.every((tpl) => { const forms = ['A', 'B', 'C'].map((f) => itemById(`${tpl}-${f}`)).filter(Boolean).map(ans); return new Set(forms).size === forms.length; }));
  t.ok('理論コースのクイズ（ソ → G など）と、同じ問いを出さない（音名の問題は、ミ・レ）', /「ミ」/.test(itemById('T22-A').stem) && /「レ」/.test(itemById('T22-B').stem) && !/「ソ」/.test(itemById('T22-A').stem + itemById('T22-B').stem));
  // ============ 調査の流れで通す1枚（2026-12-31: 2人目のあとに1回だけ短くした。テストで聞く内容は、抜かない）============
  {
    const four = CHAPTERS.filter((c) => THEORY_CHAPTERS.includes(c.id)), st = four.map(forStudy);
    const ids = (l) => l.flatMap((c) => c.cards.map((x) => x.id)), out = ids(four).filter((id) => !ids(st).includes(id));
    t.eq('調査で通さないのは、発展（dim と aug）・増/減・移動ドと固定ドの3枚だけ。ほかは、順番もそのまま', [out, ids(st).join() === ids(four).filter((id) => !out.includes(id)).join()], [['c1-9', 'c2-6', 'c4-8'], true]);
    t.eq('通さない1枚は、知識テストのどの問題の「習う場所」でもない', ITEM_BANK.ladder.filter((tpl) => ITEM_BANK.learned[tpl].some((id) => out.includes(id))), []);
    const sums = (l) => l.flatMap((c) => c.cards.filter((x) => x.summary).flatMap((x) => x.summary)).join('\n');
    t.ok('調査のまとめに、通さなかった1枚のことが残らない（増・減・固定ド・移動ド・発展）', !/『減』|『増』|固定ド|移動ド|（発展）/.test(sums(st)) && st.every((c) => c.cards.filter((x) => x.summary).every((x) => x.summary.length >= 3 && x.summary.every((s) => s.endsWith('。') || s.endsWith('）')))), sums(st));
    t.ok('ふだんの「音楽理論の基礎」では、これまでどおり全部出る（51枚・まとめの文も）', CARD_COUNT === 51 && four.flatMap((c) => c.cards).filter((x) => x.studySkip).length === 2 && four.every((c) => c.cards.filter((x) => x.studySkip).every((x) => c.cards.some((y) => y.summary && y.summary.some((s) => s.includes(x.studySkip))))));
    t.ok('残りの1枚の文・図・クイズに、通さなかった1枚で習う言葉（減4度・増5度・移動ド など）が、説明なしで出てこない（減5度は、c4-5 で説明する）', (() => { const texts = (v, o = []) => { if (typeof v === 'string') o.push(v); else if (Array.isArray(v)) v.forEach((x) => texts(x, o)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => texts(x, o)); return o; }; return st.every((c) => c.cards.every((x) => { const s = texts(x).join('\n'); return !/移動ド|固定ド|増\d度|減4度/.test(s) && (x.id === 'c4-5' || x.summary || !/減5度/.test(s)); })); })());
  }
  // ============ どの問題も、学習の範囲の中か（2026-12-29 のご指摘「裏コードは学習の範囲内でしたか？ 学習で扱っていないのにテストに出されているなら、それは大問題」）============
  //   範囲 = 調査で通す理論の章（発展の1枚は、とばすので数えない）と、チュートリアルの 8ステージ（説明のスライド・目標・決まったときの文）。ここに出てこない用語・コードの書き方・キーの使い方は、問題文・選択肢・答えの理由に使わない
  {
    const cards = new Map(CHAPTERS.filter((c) => THEORY_CHAPTERS.includes(c.id)).map(forStudy).flatMap((c) => c.cards.map((x) => [x.id, x])));
    const stages = new Map(STAGES.filter((s) => TUTORIAL_IDS.includes(s.id)).map((s) => [s.id, s]));
    const texts = (v, out = []) => { if (typeof v === 'string') out.push(GLOSSARY[v] ? noteOf(v) : v); else if (Array.isArray(v)) v.forEach((x) => texts(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => texts(x, out)); return out; };
    const place = (id) => (cards.has(id) ? texts(cards.get(id)) : stages.has(id) ? texts([stages.get(id).title, stages.get(id).sub, stages.get(id).goalText, stages.get(id).doneText, stages.get(id).outro, stages.get(id).solution, TUTORIAL_SLIDES[id]]) : null);
    const learned = [...cards.keys(), ...stages.keys()].flatMap(place);
    const termsIn = (list) => new Set(list.flatMap((s) => splitRich(s)).filter((x) => x.type === 'term').map((x) => x.id));
    const known = termsIn(learned), all = learned.join('\n');
    const inItem = (i) => [i.stem, ...i.options, i.why];
    // 問題の中で、学習に出てこないもの
    const SUFFIX = /[A-G][♯♭]?(m7♭5|m7|M7|maj7|m|7|6|dim7?|aug|sus4|sus2|9)?(?![A-Za-z0-9♯♭])/g;
    const suffixes = (list) => new Set(list.flatMap((s) => [...s.matchAll(SUFFIX)].map((m) => m[1] || '')));
    const pieceSuffix = new Set([...stages.values()].flatMap((s) => s.pieces.concat(s.solution.map((x) => x[1]))).map((n) => String(n).replace(/^[♭♯]?[Ⅰ-Ⅶ]/, '')));          // 駒の下に出るコードの名前（Dm7・G7・CM7 など）で見るもの
    const outside = (i) => [
      ...[...termsIn(inItem(i))].filter((id) => !known.has(id)).map((id) => `用語「${GLOSSARY[id].term}」`),
      ...[...suffixes(inItem(i))].filter((x) => x && x !== 'm' && !pieceSuffix.has(x)).map((x) => `コードの書き方「${x}」`),
      ...[...inItem(i).join('\n').matchAll(/(王道進行|小室進行|ツーファイブワン|[Ⅰ-Ⅶ](?:-[Ⅰ-Ⅶ])+進行|[^\s「」（）。、]{2,8}終止|裏コード)/g)].map((m) => m[1]).filter((n) => !all.includes(n)).map((n) => `名前「${n}」`),
    ];
    t.ok('学習の範囲が読めている（理論 20枚以上・チュートリアル 8ステージ・用語 25 以上）', cards.size >= 20 && stages.size === 8 && known.size >= 25, `${cards.size}・${stages.size}・${known.size}`);
    t.eq('どの問題も（問題文・選択肢・答えの理由）、学習に出てこない用語・コードの書き方・進行の名前を使わない', items.map((i) => [i.id, outside(i)]).filter(([, o]) => o.length), []);
    t.eq('調べ方が空振りでない: 以前の 2問（セカンダリードミナント・裏コード）と、dim のコードは、範囲の外と分かる', [
      outside({ stem: 'C メジャーキーで、Dm へ進む力を強めるセカンダリードミナントは？', options: ['A7', 'Am', 'E7', 'D7'], why: 'x' }).length > 0,
      outside({ stem: 'G7 の代わりに使える『裏コード』は？', options: ['D♭7', 'F7', 'B♭7', 'A♭7'], why: 'x' }).length > 0,
      outside({ stem: 'B から始まるコードは？', options: ['Bdim', 'Bm', 'B', 'B7'], why: 'x' }).length > 0], [true, true, true]);
    t.eq('どのテーマにも、「学習のどこで習うか」があって、それが調査で通る場所（理論の1枚か、ステージ）', ITEM_BANK.ladder.flatMap((tpl) => ((ITEM_BANK.learned || {})[tpl] || ['なし']).filter((id) => !cards.has(id) && !stages.has(id)).map((id) => `${tpl}: ${id}`)), []);
    t.eq('問題文の用語は、「習う場所」の文に出てくる（書いた場所と、中身が合っている）', items.map((i) => { const got = termsIn(ITEM_BANK.learned[i.tpl].flatMap(place)); return [i.id, [...termsIn([i.stem])].filter((id) => !got.has(id) && id !== 'key').map((id) => GLOSSARY[id].term)]; }).filter(([, o]) => o.length), []);
    t.eq('C 以外のキーのコードを問う問題は、「ほかのキーのコード」（c4-9）を習った後のもの', items.filter((i) => /[ABDEFG][♯♭]? メジャーキー/.test(inItem(i).join()) && !/平行調/.test(i.topic) && !ITEM_BANK.learned[i.tpl].includes('c4-9')).map((i) => i.id), []);
    t.ok('途中の確認クイズは、理論の章だけで答えられる（チュートリアルの前に出るので）', C.every((i) => ITEM_BANK.learned[i.tpl].every((id) => cards.has(id))));
    // 課題（メロディにコードをつける）: やり方を学習で習う・使う駒は、習う駒
    t.ok('「メロディに合うコード」を、理論の1枚で習う（事後の課題の前）', cards.has('c4-10') && /メロディ/.test(cards.get('c4-10').text));
    t.eq('課題で使う駒は、全部、学習に出てくる（「→」は、駒に「前と同じ」と書いてある）', PRACTICAL_PIECES.filter((n) => n !== '→' && !all.includes(n)), []);
  }

  // ---- つづけて 4問、正解できなかったら、そこで終わり（打ち切り規則）
  {
    const mk = (pattern) => { const a = {}; pattern.split('').forEach((c, k) => { a[A[k].id] = { choice: c === 'c' ? 0 : c === 'd' ? null : 1, correct: c === 'c' }; }); return a; };
    t.eq('続けて 4問、正解できなかったら、そこで終わり', STOP_MISSES, 4);
    t.eq('まだ答えがない: 1問目から・まだ終わらない', testProgress(A, {}), { index: 0, stopped: null, reached: 0 });
    t.eq('3問まで正解 → 4問目へ', testProgress(A, mk('ccc')), { index: 3, stopped: null, reached: 3 });
    t.eq('はじめの 4問が、分からない・間違い → 4問で終わり（rule）', testProgress(A, mk('dwdw')), { index: -1, stopped: 'rule', reached: 4 });
    t.eq('3問続けて外しても、つぎに正解すれば、数え直し（続く）', testProgress(A, mk('wwwc')), { index: 4, stopped: null, reached: 4 });
    t.eq('正解をはさむと、数え直し: 外 外 外 正 外 外 外 → まだ続く', testProgress(A, mk('wwwcwww')), { index: 7, stopped: null, reached: 7 });
    t.eq('正解 2問の後、4問続けて外す → 6問で終わり', testProgress(A, mk('ccwdwd')), { index: -1, stopped: 'rule', reached: 6 });
    t.eq('最後の 4問を外しても、もう問題がないので、終わり（done）', testProgress(A, mk('cccccccccccc'.slice(0, 8) + 'wwww')), { index: -1, stopped: 'done', reached: 12 });
    t.eq('全部正解: 12問全て（done）', testProgress(A, mk('cccccccccccc')), { index: -1, stopped: 'done', reached: 12 });
    t.eq('「ここで終わる」: そこまでの数で、終わり（user）', testProgress(A, mk('cc'), true), { index: -1, stopped: 'user', reached: 2 });
    t.eq('途中の確認クイズ（limit = 0）は、外し続けても、終わらない（4問全部出す）', testProgress(C, Object.fromEntries(C.slice(0, 3).map((c) => [c.id, { choice: 1, correct: false }])), false, 0), { index: 3, stopped: null, reached: 3 });
    // 仕組みのねらいを確かめる: 知識の段階が、違う人（想定）の、得点の広がり・出題数。確率は、作者の想定（実測ではない）
    const personas = { 全く知らない: [0.15, 0.05, 0.02, 0, 0, 0], 音名と音程を知る: [0.9, 0.85, 0.35, 0.1, 0.05, 0], 演奏経験あり理論なし: [0.95, 0.85, 0.6, 0.5, 0.4, 0.05], 理論を学んだ: [1, 1, 0.95, 0.9, 0.8, 0.4], 経験者: [1, 1, 1, 1, 0.97, 0.9] };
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
    t.ok('想定した 5タイプで、平均点が、1点以上ずつ、離れる（実力を測って区別できる）', sc.every((v, k) => k === 0 || v - sc[k - 1] >= 1), JSON.stringify(sc));
    t.ok('全く知らない人は、平均 6問以下で終わる（難しい問題を、ずっと見せられない）', stat['全く知らない'].shown <= 6, String(stat['全く知らない'].shown));
    t.ok('経験者は、12問全部を出す（この人たちは、事前から満点に近い。伸びは、知識テストでなく、課題のほうで見る）', stat['経験者'].shown >= 11.9 && stat['経験者'].score > 11, JSON.stringify(stat['経験者']));
    t.ok('演奏経験あり・理論なし（得意・不得意がまだらな人）は、打ち切りで、早く終わりすぎない（10問以上）', stat['演奏経験あり理論なし'].shown >= 9.5, String(stat['演奏経験あり理論なし'].shown));
  }

  // ============ 選択肢の入れかえ ============
  {
    const it = itemById('T01-A');
    const p1 = presentItem(it, 'P1000'), p2 = presentItem(it, 'P1000'), p3 = presentItem(it, 'P1001');
    t.eq('同じ人・同じ問題は、いつも同じ並び（読み込み直しても、変わらない）', p1.options.map((o) => o.idx), p2.options.map((o) => o.idx));
    t.eq('選択肢は、4つ全部・もとの番号が重ならない', [p1.options.length, new Set(p1.options.map((o) => o.idx)).size], [4, 4]);
    t.ok('文字は、もとの選択肢のとおり', p1.options.every((o) => o.text === it.options[o.idx]));
    t.eq('「分からない」の文字を持つ', p1.dontKnow, '分からない');
    const pos = [0, 0, 0, 0];
    for (let n = 0; n < 400; n++) { const p = presentItem(it, `P${1000 + n}`); pos[p.options.findIndex((o) => o.idx === 0)]++; }
    t.ok(`正解の位置は、人ごとに、ばらつく（4つの位置が、それぞれ 15〜35%。今 ${pos.join('/')}）`, pos.every((c) => c >= 60 && c <= 140));
    t.ok('別の人は、並びが変わりうる（400人のうち、同じ並びは、半分以下）', (() => { let same = 0; for (let n = 1; n < 400; n++) if (presentItem(it, `P${1000 + n}`).options.map((o) => o.idx).join() === p1.options.map((o) => o.idx).join()) same++; return same < 200; })());
    t.eq('seededShuffle は、元の配列を変えない・同じ種なら同じ', [seededShuffle([1, 2, 3, 4, 5], 'x').join() === seededShuffle([1, 2, 3, 4, 5], 'x').join(), seededShuffle([1, 2, 3, 4, 5], 'x').slice().sort().join()], [true, '1,2,3,4,5']);
    t.ok('hash32 は、32ビットの整数', Number.isInteger(hash32('abc')) && hash32('abc') >= 0 && hash32('abc') < 2 ** 32);
    t.eq('正解 → correct', judgeAnswer(it, 0), { choice: 0, text: '6度', correct: true });
    t.eq('間違い → correct = false', judgeAnswer(it, 2).correct, false);
    t.eq('分からない（null）→ 0点・文字は「分からない」', judgeAnswer(it, null), { choice: null, text: '分からない', correct: false });
  }

  // ============ 質問: Gold-MSI 日本語版「音楽的訓練」の 7項目 ============
  t.eq('7項目の、Gold-MSI の番号は 14・27・32・33・35・36・37', MT_ITEMS.map((q) => q.gmsi), [14, 27, 32, 33, 35, 36, 37]);
  // 2026-12-23: 原本が否定の文の 14・27 番を、肯定の文に言いかえた（ご指摘: 否定の文が、ほかの質問とちがって、分かりづらく、間違えやすい）。点は反転しない
  t.eq('逆の言い方（反転して数える）の項目は、もう、ない（14・27 番は、肯定の文に言いかえた = flipped）', [MT_ITEMS.filter((q) => q.reverse).map((q) => q.gmsi), MT_ITEMS.filter((q) => q.flipped).map((q) => q.gmsi)], [[], [14, 27]]);
  t.eq('M1（14番）の文: 肯定「褒められたことがある」', MT_ITEMS[0].text, '自分の音楽的才能や音楽演奏を褒められたことがある');
  t.eq('M2（27番）の文: 肯定「音楽家だと思う」', MT_ITEMS[1].text, '私は音楽家だと思う');
  t.ok('7項目の文に、否定（…ない・…ではない）で終わるものが、ない（M3〜M7 は、＿＿に入れる形）', MT_ITEMS.every((q) => !/(ない|ではない)$/.test(q.text)));
  t.eq('質問の版は s4-（2026-12-28。S1・K3 の文と、ページの題）', /^s4-2026-12-28$/.test(SURVEY.SURVEY_VERSION), true);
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
    t.eq('一番低い点: M1・M2 = 1（全くあてはまらない）・M3〜M7 = 番号 0（1点）→ 7', musicalTraining({ M1: 1, M2: 1, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0 }).total, 7);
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
    t.eq('食い違い（経験なし・理論あり）は、4（別に報告）', groupOf({ ...base, K2: 4, K3: 3 }, 9), 4);
    t.eq('しきい値の仮の値は 7', PRE_THRESHOLD, 7);
  }
  // 質問の整理（2026-12-22: 36 → 20。使いやすさ（SUS）・頭の使い方・K1・K4・C1・C3 を消した）
  t.ok('使いやすさ（SUS）・頭の使い方（P2）・K1・K4・C1・C3 は、もう聞かない', !('SUS_ITEMS' in SURVEY) && !('susScore' in SURVEY) && !('DETAIL_ITEMS' in SURVEY) && !JSON.stringify([BG_PAGES, POST_PAGES]).match(/"id":"(P2|K1|K4|C1|C3|U\d+)"/));
  t.eq('質問のページ: 背景 2・事後 1', [BG_PAGES.length, POST_PAGES.length], [2, 1]);
  t.eq('質問の数: 背景 12（音楽の経験 7 + コード 3 + 自信 2）・事後 6（感想 4 + 自由記述 2）・学んだ後の自信 2 = 20', [BG_PAGES.flatMap((p) => p.questions).length, POST_PAGES.flatMap((p) => p.questions).length, SELF_ITEMS.length], [12, 6, 2]);
  t.eq('背景のページ: 1ページ目は音楽の経験 7問（Gold-MSI）・2ページ目は K2・K3・K5 + 自信 S1・S2', [BG_PAGES[0].questions.map((q) => q.id), BG_PAGES[1].questions.map((q) => q.id)], [['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'], ['K2', 'K3', 'K5', 'S1', 'S2']]);
  t.eq('事後のページ: P1・P3・P4・P5・F1・F2', POST_PAGES[0].questions.map((q) => q.id), ['P1', 'P3', 'P4', 'P5', 'F1', 'F2']);
  t.ok('質問の id は、保存先ごとに、重ならない（背景・事後・学んだ後の自信）', [BG_PAGES, POST_PAGES, [{ questions: SELF_ITEMS }]].every((pages) => { const ids = pages.flatMap((p) => p.questions.map((q) => q.id)); return new Set(ids).size === ids.length; }));
  t.eq('必須の質問に答えがないと、その id を返す', missingAnswers([MT_ITEMS[0], MT_ITEMS[2], FREE_ITEMS[0], CHORD_ITEMS[0]], { M1: 3 }), ['M3', 'K2']);
  t.eq('自由記述は、答えなくてよい', missingAnswers(FREE_ITEMS, {}), []);
  t.ok('自己評価は S1・S2・7段階', SELF_ITEMS.length === 2 && SELF_ITEMS.every((q) => q.n === 7));
  t.eq('S1 の文: 読点のない「コード進行を自分で考えて並べられる自信は？」', SELF_ITEMS[0].text, 'コード進行を自分で考えて並べられる自信は？');
  t.ok('P3 は 5段階（文字の量）・P1 は 7段階', POST_ITEMS.find((q) => q.id === 'P3').n === 5 && POST_ITEMS.find((q) => q.id === 'P1').n === 7);

  // ============ 採点・伸び・級・実技 ============
  {
    const resp = {}; A.forEach((a, k) => { resp[a.id] = k < 5 ? { choice: 0, correct: true } : k < 8 ? { choice: 2, correct: false } : k < 10 ? { choice: null, correct: false } : undefined; if (!resp[a.id]) delete resp[a.id]; });
    const s = scoreResponses(resp, A);
    t.eq('採点: 正解 5・間違い 3・分からない 2・答えた数 10・出さなかった 2', [s.correct, s.wrong, s.dontKnow, s.answered, s.notReached, s.total], [5, 3, 2, 10, 2, 12]);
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
    t.eq('級: 問題の数が違うときは、12問に直す（4問中 2 = 6問ぶん = 4級）', levelOf(2, 4), 4);
    t.ok('級のひとこと: 6級〜1級に、文がある', [1, 2, 3, 4, 5, 6].every((g) => typeof GRADE_TEXT[g] === 'string' && GRADE_TEXT[g].length > 8));
    // 実技: 合った場所 = ◎ か ○ の場所
    const steps = ['perfect', 'color', 'good', 'mixed', 'bad', 'bad', 'missing', 'rest'].map((v, k) => ({ step: k, hasNotes: v !== 'rest', verdict: v }));
    t.eq('実技: ぶつかる（×）・△・○・◎（perfect + color）・和音なし・合った場所（◎ + ○）・メロディのある場所', ((r) => [r.clash, r.mixed, r.good, r.perfect, r.missing, r.fit, r.fitOf, r.notedSteps])(practicalSummary({ steps, match: 0.5 })), [2, 1, 1, 2, 1, 3, 7, 7]);
    t.eq('実技: 空の結果は、全部 0', [practicalSummary(null).clash, practicalSummary(null).fit], [0, 0]);
    t.eq('fitOf: 記録の fit を、そのまま。前の版の記録は、◎ + ○ から', [fitOf({ fit: 5 }), fitOf({ perfect: 2, good: 3 }), fitOf(null)], [5, 5, null]);
  }

  // ============ 流れ ============
  t.eq('段階は 18（intro〜end）・最初は intro・最後は end', [PHASES.length, PHASES[0], PHASES[PHASES.length - 1]], [18, 'intro', 'end']);
  t.eq('段階の順番（2026-12-23 の 2回目: 事前は メロディ → 知識テスト・基礎と途中のテストの後に コード進行を作る・事後は、いちばん最後に コード進行を作る。5回目: 事前テストの前に 操作の練習）', PHASES.join(' > '), 'intro > bg > pre_ops > pre_prac > pre_test > learn_theory > mid > pre_build > learn_tutorial > free_compose > selfpost > post_prac > post_test > post_build > post_survey > result > free > end');
  t.eq('流れの版は 7（2026-12-30。課題の時間の上限・テストの鍵盤・学習の説明。前の版の保存は、読まない）', FLOW_VERSION, 7);
  {
    // 時間が来たとき（空きがあっても、そこまでの駒で数える。空きは「合った場所」に数えない）
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const st = practicalStage('m01'), I = table.byName('Ⅰ').id, V = table.byName('Ⅴ').id, part = [I, V, null, null, null, null, null, null];
    const full = judgePractical([I, V, I, I, I, I, I, I], st, table), p = judgePractical(part, st, table, { partial: true }), none = judgePractical(Array(8).fill(null), st, table, { partial: true });
    t.eq('課題（メロディ）: 8つ置いていなければ、時間が来るまでは受けとらない', judgePractical(part, st, table), null);
    t.ok('課題（メロディ）: 時間が来たら、2つだけでも数える（空きは「missing」・合った場所は、置いた所だけ）', p.placed === 2 && p.board.slice(0, 3).join() === 'Ⅰ,Ⅴ,' && p.fit <= 2 && p.verdicts.slice(2).every((v) => v === 'missing') && p.held <= 2 && p.verdicts.slice(0, 2).join() === full.verdicts.slice(0, 2).join());
    t.eq('課題（メロディ）: 1つも置いていなければ、0・0点', [none.placed, none.fit, none.held, none.score], [0, 0, 0, 0]);
  }
  t.eq('2つの課題の時間の上限は 10分（事前と事後で同じ。2026-12-30 夕方のご決定）・残り1分で知らせる・この版の名前（記録に残す）', [TASK_MS, TASK_WARN_MS, /^r\d+-\d{4}-\d{2}-\d{2}$/.test(STUDY_REV)], [600000, 60000, true]);
  t.eq('自由に作る: 4分・残り3分（始めてから 1分）になったら終われる（2026-12-29 のご指定）', [COMPOSE_MS, COMPOSE_MIN_MS, COMPOSE_MS - COMPOSE_MIN_MS], [240000, 60000, 180000]);
  t.eq('自由に作る時間は、チュートリアルと同じ「学習」の区切り（4 番）。学んだ後の自信も、まだ学習の終わり（4 番）', [stepOf('free_compose'), stepOf('learn_tutorial'), stepOf('selfpost')], [4, 4, 4]);
  t.eq('操作の練習は「はじめに」（0 番）・事前テストは 1 番と、理論の後の 3 番・事後テストは 5 番', [stepOf('pre_ops'), stepOf('pre_prac'), stepOf('pre_test'), stepOf('learn_theory'), stepOf('pre_build'), stepOf('post_prac'), stepOf('post_test'), stepOf('post_build')], [0, 1, 1, 2, 3, 5, 5, 5]);
  t.eq('進み具合の 7つの区切り（実際の順番のとおり。言い方は、ご指摘の「事前テスト・学習・事後テスト」）', STEP_LABELS, ['はじめに', '事前テスト', '学習', '事前テスト', '学習', '事後テスト', '終わり']);
  t.eq('どの段階も、7つの区切りのどれか・進み具合は、いつも左から右へだけ進む（戻らない）', [PHASES.map(stepOf).every((v) => v >= 0 && v <= 6), PHASES.map(stepOf).every((v, k, a) => k === 0 || v >= a[k - 1])], [true, true]);
  t.eq('順番（2026-12-23 のご指定）: 「コード進行を作る」の事前は、基礎と途中のテストのあと・チュートリアルの前・事後は、事後テストの、いちばん最後', [PHASES.indexOf('mid') < PHASES.indexOf('pre_build'), PHASES.indexOf('pre_build') < PHASES.indexOf('learn_tutorial'), PHASES.indexOf('pre_test') < PHASES.indexOf('learn_theory'), PHASES.indexOf('post_prac') < PHASES.indexOf('post_test'), PHASES.indexOf('post_test') < PHASES.indexOf('post_build'), PHASES.indexOf('post_build') < PHASES.indexOf('post_survey')], [true, true, true, true, true, true]);
  t.eq('次の段階（最後は null）。背景の質問のあとは 操作の練習・そのあとが メロディの事前テスト', [nextPhase('intro'), nextPhase('bg'), nextPhase('pre_ops'), nextPhase('learn_tutorial'), nextPhase('free_compose'), nextPhase('result'), nextPhase('end')], ['bg', 'pre_ops', 'pre_prac', 'free_compose', 'selfpost', 'free', null]);
  t.eq('学ぶ章 c1〜c4・チュートリアルは t07 までの 8ステージ・課題のメロディは m01（メロディのステージ）と sm3（調査だけのメロディ）', [THEORY_CHAPTERS, TUTORIAL_IDS, PRACTICAL_MELODIES], [['c1', 'c2', 'c3', 'c4'], ['t00', 't01', 't02', 't04', 't05', 't06', 't03', 't07'], ['m01', 'sm3']]);
  t.ok('学ぶ章・ステージ・メロディは、ある', THEORY_CHAPTERS.every((id) => CHAPTERS.some((c) => c.id === id)) && TUTORIAL_IDS.every((id) => STAGES.some((s) => s.id === id)) && PRACTICAL_MELODIES.every((id) => [...MELODY_STAGES, ...STUDY_MELODIES].some((m) => m.id === id)));
  t.ok('調査だけのメロディは、ふだんの「メロディーにコードをつける」の一覧に、出ない', STUDY_MELODIES.every((s) => !MELODY_STAGES.some((m) => m.id === s.id)));
  t.ok('チュートリアルの 8ステージは、ゲームの並びの、はじめの 8つ（王道進行 t07 まで）', STAGES.slice(0, 8).map((s) => s.id).join() === TUTORIAL_IDS.join() && STAGES[7].title === '王道進行');
  t.eq('順番の入れかえ: 偶数 = A 形が先・奇数 = B 形が先', [assign('P1000').forms, assign('P1001').forms, assign('P4826').forms, assign('P4827').forms], [['A', 'B'], ['B', 'A'], ['A', 'B'], ['B', 'A']]);
  t.eq('メロディの順番: 番号を 2で割った数が偶数 = m01 が先', [assign('P1000').melodies, assign('P1002').melodies, assign('P1004').melodies, assign('P1006').melodies], [['m01', 'sm3'], ['sm3', 'm01'], ['m01', 'sm3'], ['sm3', 'm01']]);
  t.eq('形とメロディの順番は、独立（4つの組が、そろう）', (() => { const s = new Set(); for (let n = 0; n < 8; n++) { const a = assign(`P${1000 + n}`); s.add(a.forms.join() + '|' + a.melodies.join()); } return s.size; })(), 4);
  t.eq('番号に数字がなくても、決まる', Array.isArray(assign('abc').forms) && assign('abc').forms.length === 2, true);
  t.eq('本番の番号の作りかた: P + 4けた', /^P[1-9]\d{3}$/.test(newPid()) && newPid(() => 0) === 'P1000' && newPid(() => 0.9999) === 'P9999', true);
  // 順番の番号（2026-12-29。1枚の QR コードを全員で使う）: P101 から。番号の順に、4人で、形 × メロディの 4つの組が 1回ずつ
  t.eq('順番の番号: P101 から P999 まで・P + 3けた', [SEAT_FROM, SEAT_TO, seatPid(SEAT_FROM), seatPid(SEAT_TO)], [101, 999, 'P101', 'P999']);
  t.ok('順番の番号: 続けて来た 4人（どこから数えても）に、形 × メロディの 4つの組が、1回ずつ', (() => { for (let n = SEAT_FROM; n < SEAT_FROM + 40; n++) { const s = new Set([0, 1, 2, 3].map((k) => { const a = assign(seatPid(n + k)); return a.forms.join() + a.melodies.join(); })); if (s.size !== 4) return false; } return true; })());
  t.ok('順番の番号と、つながらないときの番号（4けた）は、重ならない', Array.from({ length: 200 }, (_, k) => newPid(() => k / 200)).every((p) => p.length === 5));
  // 段階の種類: テスト = 白い画面 / ほか = 黒い画面。言葉と色が、食いちがわない
  t.eq('テストの段階は 6つ（事前 3・事後 3）', PHASES.filter((p) => kindOf(p) === 'test'), ['pre_prac', 'pre_test', 'pre_build', 'post_prac', 'post_test', 'post_build']);
  t.eq('学習の段階は 4つ（自由に作る時間・確認クイズも学習）', PHASES.filter((p) => kindOf(p) === 'learn'), ['learn_theory', 'mid', 'learn_tutorial', 'free_compose']);
  t.eq('&pid= の掃除: 英数字・_・- だけ・12文字まで', [cleanPid('T01'), cleanPid('a b/c<d>'), cleanPid('x'.repeat(30)).length], ['T01', 'abcd', 12]);
  t.eq('?study= の読み取り', [modeOf('?study=pilot'), modeOf('?study=A'), modeOf('?study=main'), modeOf('?study=b'), modeOf('?study=x'), modeOf('')], ['pilot', 'pilot', 'main', 'main', null, null]);
  {
    const st = newState({ mode: 'pilot', pid: 'P1001', now: 1000 });
    t.eq('新しい状態: 段階 intro・順番は B → A・テストの進み具合の入れ物・課題（build・practical）・自由に作る時間（compose）の入れ物がある', [st.phase, st.order.forms, st.finishedAt, st.consent, typeof st.tests, typeof st.build, typeof st.practical, st.compose], ['intro', ['B', 'A'], null, null, 'object', 'object', 'object', null]);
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
    for (const v of [4, 5]) {
      store.storage.setItem(store.key, JSON.stringify({ ...st, v }));
      t.eq(`前の版（v${v}）の保存も、読まない`, store.load(), null);
    }
    store.clear(); t.eq('消すと、null', store.load(), null);
    t.eq('保存できない環境でも、止まらない', new StudyStore({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } }).save(st), false);
  }

  // ============ まとめ（成長カードの材料）============
  {
    const st = newState({ mode: 'main', pid: 'P1000', now: 0 });                   // A → B・m01 → sm3
    const fill = (list, nCorrect, target) => list.forEach((it, k) => { target[it.id] = k < nCorrect ? { choice: 0, correct: true } : { choice: 1, correct: false }; });
    fill(A, 4, st.answers.pre); fill(B, 10, st.answers.post); fill(C, 2, st.answers.mid);
    st.tests = { pre: { stopped: 'rule', reached: 8 }, post: { stopped: null, reached: 12 } };
    st.practical.pre = { clash: 4, mixed: 0, good: 1, perfect: 3, fit: 4, fitOf: 8, natural: 3, naturalOf: 6, score: 210 }; st.practical.post = { clash: 1, mixed: 0, good: 2, perfect: 5, fit: 7, fitOf: 8, natural: 6, naturalOf: 7, score: 560 };
    st.build.pre = { score: 120, kinds: 1, techs: ['ドミナントモーション'], board: [] }; st.build.post = { score: 640, kinds: 4, techs: ['ツーファイブワン', 'Ⅴ-Ⅰ終止', '強進行', '弱進行'], board: [] };
    st.compose = { ms: 240000, peak: 640, final: 500, placed: 30, tricks: 5, board: [] };
    st.surveys = { bg: { M1: 4, M2: 4, M3: 3, M4: 3, M5: 3, M6: 3, M7: 3, K2: 1, K3: 1, S1: 2, S2: 2 }, selfpost: { S1: 5, S2: 5 }, post: {} };
    st.phaseLog = [{ phase: 'learn_theory', t0: 0, t1: 30 * 60000 }, { phase: 'learn_tutorial', t0: 30 * 60000, t1: 50 * 60000 }, { phase: 'free_compose', t0: 50 * 60000, t1: 54 * 60000 }];
    const s = summarize(st);
    t.eq('まとめ: 事前 4・事後 10・途中 2/4', [s.pre.correct, s.post.correct, s.mid.correct, s.mid.total], [4, 10, 2, 4]);
    t.eq('まとめ: 素点の差 6・ゲイン (10 − 4) ÷ 8 = 0.75', [s.diff, s.gain], [6, 0.75]);
    t.eq('まとめ: 級（事前 5級 → 事後 2級）', [s.level.pre, s.level.post], [5, 2]);
    t.eq('まとめ: 実技（メロディ）の合った場所 4 → 7（3か所増えた）・ぶつかる場所 4 → 1・つながりが自然な場所 3 → 6', [s.practical.fitPre.fit, s.practical.fitPost.fit, s.practical.delta, s.practical.pre.clash, s.practical.post.clash, s.practical.fitPre.natural, s.practical.fitPost.natural], [4, 7, 3, 4, 1, 3, 6]);
    t.eq('まとめ: 実技（メロディ）のコード進行の得点 210 → 560（合った場所とは別の数。1つにまとめない）', [s.practical.fitPre.score, s.practical.fitPost.score], [210, 560]);
    t.eq('まとめ: 実技（コード進行を作る）の得点 120 → 640（520点増えた）', [s.build.scorePre, s.build.scorePost, s.build.delta], [120, 640, 520]);
    t.eq('まとめ: 自由に作る時間の記録（最高得点 640・技 5種類）', [s.compose.peak, s.compose.tricks], [640, 5]);
    t.eq('まとめ: 形は A → B・メロディは m01 → sm3', [s.forms, s.melodies], [{ pre: 'A', post: 'B' }, { pre: 'm01', post: 'sm3' }]);
    t.eq('まとめ: 音楽的訓練の点 28', s.mt, 28);
    t.eq('まとめ: 区分 ②（経験あり・理論なし）', s.group, 2);
    t.eq('まとめ: 学習の時間（分）理論 30・チュートリアル 20・自由に作る 4', [s.minutes.theory, s.minutes.tutorial, s.minutes.compose], [30, 20, 4]);
    t.eq('まとめ: 自信（学ぶ前は背景のページ・学んだ後は別のページ）2 → 5', [s.self.pre.S1, s.self.post.S1], [2, 5]);
    t.eq('まとめ: 出した問題の数（事前 8・事後 12）', [s.tests.pre.reached, s.tests.post.reached], [8, 12]);
    t.eq('まとめ: レベルごと（Lv.1 は 事前 2/2・事後 2/2 / Lv.3 は 事前 0/2・事後 2/2 / Lv.5 は 事前 0/2・事後 2/2）', [s.byLevel[0], s.byLevel[2], s.byLevel[4]].map((x) => [x.pre.correct, x.post.correct]), [[2, 2], [0, 2], [0, 2]]);
    const blank = summarize(newState({ mode: 'pilot', pid: 'P1001', now: 0 }));
    t.eq('答えがないとき: 伸び・級・区分・課題の点・自由に作る時間は null（エラーにならない）', [blank.gain, blank.level.pre, blank.group, blank.diff, blank.build.scorePre, blank.build.delta, blank.compose], [null, null, null, null, null, null, null]);
    t.eq('級のピラミッド: 一番上（最高）は 1級', [GRADE_BEST, Object.keys(GRADE_TEXT).length], [1, 6]);
    t.ok('1級のひとこと: 「学習の範囲をこえた」とは言わない（どの問題も、範囲の中。事前テストの後にも出る）', !/範囲/.test(GRADE_TEXT[1]) && /ほかのキー/.test(GRADE_TEXT[1]));
  }

  // ============ 実技 1: メロディにコードをつける（m01・sm3。2026-12-29: m02 は「変なメロディ・進行感がない」というご指摘で、進行を先に決めて書いた sm3 に替えた）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const st1 = practicalStage('m01'), st2 = practicalStage('sm3');
    const idOf = (n) => table.byName(n).id;
    t.eq('調査用のステージ: id・題・テンポ・使える駒・点や説明を出さない・音の名前を出す', [st1.id, st2.id, st1.title, st1.bpm, st2.bpm, st1.pieces, st1.noTricks, st1.blind, st1.showNames], ['sp-m01', 'sp-sm3', 'メロディにコードをつける', PRACTICAL_BPM, PRACTICAL_BPM, PRACTICAL_PIECES, true, true, true]);
    t.eq('題は、扉・案内・結果と同じ言葉・帯の見出しは「課題のメロディ」（同じ題が、2回並ばない）', [st1.title === PRACTICAL_TITLE, TEXTS.PHASE_TEXT.pre_prac.title === PRACTICAL_TITLE, TEXTS.PHASE_TEXT.post_prac.title === PRACTICAL_TITLE, st1.bandTitle, st2.bandTitle], [true, true, true, '課題のメロディ', '課題のメロディ']);
    t.eq('2つのメロディで、使える駒・テンポが同じ（基本の 8つ。テンポは 92）', [JSON.stringify(st1.pieces) === JSON.stringify(st2.pieces), PRACTICAL_PIECES.length, PRACTICAL_BPM], [true, 8, 92]);
    t.eq('目標の文: 「メロディに合うコード進行を1〜8番に作ろう」（駒を1つずつ合わせるだけでなく、進行として並べる課題だと分かる）・「勘で大丈夫」', [/^メロディに合うコード進行を1〜8番に作ろう/.test(st1.goalText), /勘で大丈夫/.test(st1.goalText), st1.goalText === st2.goalText], [true, true, true]);
    t.ok('使える駒は、全部、駒の表にある', PRACTICAL_PIECES.every((n) => table.byName(n)));
    t.eq('8つ全部に置かれていないときは、採点しない（null）', [judgePractical(new Array(8).fill(null), st1, table), judgePractical([idOf('Ⅰ')], st1, table)], [null, null]);
    const r1 = judgePractical(st1.answer.map(idOf), st1, table);
    t.ok('m01 のお手本（Ⅰ Ⅵm Ⅳ Ⅴ Ⅰ Ⅳ Ⅴ Ⅰ）は、ぶつかる場所がなく、8か所とも合う', r1 && r1.clash === 0 && r1.fit === 8, JSON.stringify(r1));
    t.eq('記録に、数え方の版（judge-v1）が残る', r1.metric, METRIC_VERSION);
    const r2 = judgePractical(st2.answer.map(idOf), st2, table);
    t.ok('sm3 のお手本（Ⅳ Ⅴ Ⅲm Ⅵm Ⅱm Ⅴ Ⅰ Ⅰ）も、ぶつかる場所がなく、8か所とも合う', r2 && r2.clash === 0 && r2.fit === 8, JSON.stringify(r2));
    // ご指定「適切なコードをつけると、何らかの固有進行になるように」
    t.eq('sm3 に合うコードをつけると、王道進行 → 強進行 → ツーファイブワン になる（名前は、チュートリアルと同じ呼び方）', r2.techs, ['王道進行', 'ドミナントモーション', 'ツーファイブワン']);
    const alt = (names) => judgePractical(names.map(idOf), st2, table);
    const a4 = alt(['Ⅳ', 'Ⅴ', 'Ⅲm', 'Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ', 'Ⅰ']), a6 = alt(['Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅵm', 'Ⅱm', 'Ⅴ', 'Ⅰ', 'Ⅰ']);
    t.ok('sm3 の、ほかの自然なつけ方も、名前のある進行になる（5番を Ⅳ → Ⅴ-Ⅰ終止・3番を Ⅵm → Ⅳ-Ⅴ-Ⅵ進行）', a4.techs.includes('王道進行') && a4.techs.includes('Ⅴ-Ⅰ終止') && a6.techs.includes('Ⅳ-Ⅴ-Ⅵ進行') && a6.techs.includes('ツーファイブワン') && a4.fit === 8 && a6.fit === 8, JSON.stringify([a4.techs, a6.techs]));
    t.ok('その技は、どれも、チュートリアルの 8ステージで習う', r2.techs.every((n) => STAGES.filter((s) => TUTORIAL_IDS.includes(s.id)).some((s) => s.title === n || (s.goalText + s.doneText + s.outro.join('')).includes(n))), JSON.stringify(r2.techs));
    t.ok('コード進行としての点も、記録に残る（score・techs）', r2.score > 0 && r1.score > 0 && Array.isArray(r1.techs));
    // 運まかせ（8つの駒から無作為に）: 合った場所の平均（ゲームの採点は、ゆるいので、高い。結果の画面に出す数の目安）
    const rnd = mulberry32(20261224), ids = PRACTICAL_PIECES.map(idOf), N = 1500;
    const mean = { m01: 0, sm3: 0 }, held = { m01: 0, sm3: 0 };
    for (let n = 0; n < N; n++) {
      const b = Array.from({ length: 8 }, () => ids[Math.floor(rnd() * ids.length)]);
      const j1 = judgePractical(b, st1, table), j2 = judgePractical(b, st2, table);
      mean.m01 += j1.fit / N; mean.sm3 += j2.fit / N; held.m01 += j1.held / N; held.sm3 += j2.held / N;
    }
    t.log(`運まかせの「合った場所」の平均（ゲームの採点）: m01 = ${mean.m01.toFixed(2)} / sm3 = ${mean.sm3.toFixed(2)}（8か所中）・長くのばす音がコードの音に入っている場所（held）は m01 = ${held.m01.toFixed(2)} / sm3 = ${held.sm3.toFixed(2)}`);
    t.ok('2つのメロディの難しさがそろっている: 運まかせで合う数の差は 0.3 か所以下・held の差も 0.3 以下', Math.abs(mean.m01 - mean.sm3) <= 0.3 && Math.abs(held.m01 - held.sm3) <= 0.3, JSON.stringify([mean, held]));
    t.ok('held は、運まかせだと 8か所中 4か所より少ない（伸びを見分けられる）', held.m01 < 4 && held.sm3 < 4, JSON.stringify(held));
    const all2m = (st) => judgePractical(new Array(8).fill(idOf('Ⅱm')), st, table);
    t.eq('同じ Ⅱm を8つ並べた盤: 「合った場所」は 8 になってしまうが、held は 3（m01）・1（sm3）', [all2m(st1).fit, all2m(st2).fit, all2m(st1).held, all2m(st2).held], [8, 8, 3, 1]);
    // 2つめの軸「コード進行の得点」（2026-12-29 のご提案「同じコードだけで構成してもあまり意味を成さないように、2つを合わせて評価しては」）
    const allOf = (n, st) => judgePractical(new Array(8).fill(idOf(n)), st, table).score;
    t.eq('どの駒でも、同じコードだけを8つ並べたら、コード進行の得点は 0点（画面の説明「同じコードだけを並べると0点になります」のとおり）', PRACTICAL_PIECES.filter((n) => n !== '→').map((n) => [allOf(n, st1), allOf(n, st2)]).flat().filter((x) => x !== 0), []);
    t.ok('お手本のコード進行の得点は、2つのメロディで同じくらい（900〜1200点）', [r1.score, r2.score].every((x) => x >= 900 && x <= 1200), JSON.stringify([r1.score, r2.score]));
    {
      const rnd2 = mulberry32(20261229), N2 = 1200, sc = { m01: 0, sm3: 0 }, hs = { m01: 0, sm3: 0 };
      const hold = (st) => Array.from({ length: 8 }, (_, k) => PRACTICAL_PIECES.filter((n) => n !== '→').filter((n) => { const b = new Array(8).fill(idOf('Ⅰ')); b[k] = idOf(n); const a = new Array(8).fill(null).map((x, j) => (j === k ? idOf(n) : idOf(st.answer[j]))); return judgePractical(a, st, table).held === 8; }).map(idOf));
      const h1 = hold(st1), h2 = hold(st2);
      for (let n = 0; n < N2; n++) {
        const b = Array.from({ length: 8 }, () => ids[Math.floor(rnd2() * ids.length)]);
        sc.m01 += judgePractical(b, st1, table).score / N2; sc.sm3 += judgePractical(b, st2, table).score / N2;
        hs.m01 += judgePractical(h1.map((x) => x[Math.floor(rnd2() * x.length)]), st1, table).score / N2; hs.sm3 += judgePractical(h2.map((x) => x[Math.floor(rnd2() * x.length)]), st2, table).score / N2;
      }
      t.log(`コード進行の得点の平均: 運まかせ m01 = ${sc.m01.toFixed(0)}・sm3 = ${sc.sm3.toFixed(0)} / 長くのばす音を含むコードから選ぶ m01 = ${hs.m01.toFixed(0)}・sm3 = ${hs.sm3.toFixed(0)} / お手本 m01 = ${r1.score}・sm3 = ${r2.score}`);
      t.ok('コード進行の得点も、2つのメロディで難しさがそろっている（運まかせの差は 40点以下）', Math.abs(sc.m01 - sc.sm3) <= 40, JSON.stringify(sc));
      t.ok('学習で習う「長くのばす音を構成音に含むコードを選ぶ」をすると、運まかせより 100点以上高い（どちらのメロディでも）', hs.m01 - sc.m01 >= 100 && hs.sm3 - sc.sm3 >= 100, JSON.stringify([sc, hs]));
    }
    t.eq('お手本の held は、どちらも 8', [r1.held, r2.held], [8, 8]);
    const shape = (s) => { const ns = s.melody.notes, hi = Math.max(...ns.map((n) => n[2])), lo = Math.min(...ns.map((n) => n[2])); return { count: ns.length, range: hi - lo, leap: Math.max(...ns.slice(1).map((n, k) => Math.abs(n[2] - ns[k][2]))) }; };
    const h1 = shape(st1), h2 = shape(st2);
    t.ok('2つのメロディの形も近い: 音の数の差は 2 以下・音域の差は半音 4つ以下・となりの音への跳び方は 1オクターブ未満', Math.abs(h1.count - h2.count) <= 2 && Math.abs(h1.range - h2.range) <= 4 && h1.leap < 12 && h2.leap < 12, JSON.stringify([h1, h2]));
  }

  // ============ 実技の結果の凡例（◎ ○ △ ×）は、ほんとうの判定と、同じことを言っているか（2026-12-23）============
  //   ご指摘「『長い音が和音の中』の意味が分からない。なぜ ○ なのか」の原因: 採点を、前の数え方（judge-v1）に戻したとき、凡例の文だけが、厳しい数え方の言い方のまま残っていた（△ も、凡例になかった）。
  //   文と判定が、また、ずれないように、判定のほうから確かめる: 記号ごとに「凡例の言っていることが、そのステップで成り立つか」を、無作為な盤・無作為なメロディで、数千回調べる
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const idOf = (n) => table.byName(n).id;
    const legend = TEXTS.PRAC_RESULT.legend;
    t.eq('凡例は ◎ ○ △ × の 4つ（この順。画面の8つの列に出る記号と同じ）', legend.map(([v, g]) => `${v}${g}`), ['perfect◎', 'good○', 'mixed△', 'bad×']);
    t.ok('凡例の文は、短い（30文字以下）', legend.every(([, , x]) => x.length <= 30), legend.map(([, , x]) => x.length).join());
    const rnd = mulberry32(20261225);
    const pick = (a) => a[Math.floor(rnd() * a.length)];
    // 無作為なメロディ: 1〜8マス（16分音符 1〜8個ぶん）の音を、1周ぶん、つなげる（ステップの境をまたぐ音も出る）
    const randomMelody = () => {
      const notes = []; let slot = 0;
      while (slot < 64) { const len = Math.min(pick([1, 1, 2, 2, 3, 4, 4, 6, 8]), 64 - slot); notes.push([slot, len, 60 + Math.floor(rnd() * 12)]); slot += len + (rnd() < 0.15 ? pick([1, 2, 4]) : 0); }
      return { notes };
    };
    const melodies = [practicalStage('m01').melody, practicalStage('sm3').melody, practicalStage('m02').melody];
    for (let n = 0; n < 40; n++) melodies.push(randomMelody());
    const pool = PRACTICAL_PIECES.map(idOf);
    const seen = { color: 0, perfect: 0, good: 0, mixed: 0, bad: 0 }, bad = [];
    let steps = 0;
    for (const mel of melodies) {
      for (let n = 0; n < 30; n++) {
        const board = Array.from({ length: 8 }, () => pick(pool));
        const res = judgeMelody(board, mel, table);
        for (const st of res.steps) {
          if (!st.hasNotes || st.verdict === 'missing') continue;
          steps++; seen[st.verdict]++;
          const neg = st.items.filter((i) => i.kind === 'avoid' || i.kind === 'unstable');               // 合わない音（ぶつかる・不安定）
          const noteOf = (i) => mel.notes[i.index];
          const longOrHead = (i) => { const [start, len] = noteOf(i); return len >= 3 || start % 4 === 0; };   // 凡例の「長い音や拍の頭の音」
          const where = `${st.chord} ${st.brief}`;
          if (st.verdict === 'perfect' || st.verdict === 'color') { if (!(neg.length === 0 && st.score >= 0.8)) bad.push(`◎ なのに、合わない音がある・または 8割に届かない: ${where}`); }
          else if (st.verdict === 'good') { if (!(neg.length === 0 && st.items.every((i) => i.kind === 'chord' || i.kind === 'tension' || (i.kind === 'passing' && !longOrHead(i))))) bad.push(`○ なのに、短く通りすぎる音のほかに、合わない音がある: ${where}`); }
          else if (st.verdict === 'mixed') { if (!(neg.length > 0 && neg.every(longOrHead) && st.score >= 0.3)) bad.push(`△ の言い方（長い音や拍の頭の音に合わない音が少し）と合わない: ${where}`); }
          else if (st.verdict === 'bad') { if (!(neg.length > 0 && neg.every(longOrHead) && st.score < 0.3)) bad.push(`× の言い方（長い音や拍の頭の音に合わない音が多い）と合わない: ${where}`); }
          else bad.push(`凡例にない記号: ${st.verdict}`);
        }
      }
    }
    t.log(`凡例と判定の照らし合わせ: ${steps} ステップ（◎ ${seen.color + seen.perfect}・○ ${seen.good}・△ ${seen.mixed}・× ${seen.bad}）`);
    t.eq(`凡例の言っていることが、判定と食いちがう所（${steps} ステップを調べた）`, bad.slice(0, 5), []);
    t.ok('調べた中に、◎・○・△・× が、どれも出ている（調べ方が空振りでない）', seen.color + seen.perfect > 0 && seen.good > 0 && seen.mixed > 0 && seen.bad > 0);
  }

  // ============ 実技 2: コード進行を作る（2026-12-23 の作りなおし。条件をやめて、自由に作る・ゲームの得点で採点）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const idOf = (n) => table.byName(n).id;
    const mk = (names) => names.map((n) => (n ? idOf(n) : null));
    const bs = buildStage();
    t.eq('ステージ: id・題・テンポ・全部の駒（null）・点や説明を出さない・種類', [bs.id, bs.title, bs.bpm, bs.pieces, bs.noTricks, bs.blind, bs.mode, BUILD_BPM], ['sb-build', 'コード進行を作る', 100, null, true, true, 'build', 100]);
    t.ok('条件は、ない（自由に作る）', bs.conds === undefined);
    t.ok('目標の文: 「得点」「自由」・位置の言い方（「下の」）を、使わない', /得点/.test(bs.goalText) && /自由/.test(bs.goalText) && !/下の/.test(bs.goalText));
    // フリープレイと同じ駒: ダイアトニックコードの 4和音は、全て入る
    const names = table.pieces().map((c) => c.name);
    const diaSevenths = ['ⅠM7', 'Ⅱm7', 'Ⅲm7', 'ⅣM7', 'Ⅴ7', 'Ⅵm7', 'Ⅶm7-5'];
    t.ok('ダイアトニックコードの 4和音 7つが、駒の表にある（課題で、全部使える）', diaSevenths.every((n) => names.includes(n)), diaSevenths.filter((n) => !names.includes(n)).join());
    const full = judgeBuild(mk(['Ⅰ', 'Ⅵm', 'Ⅱm7', 'Ⅴ7', 'ⅠM7', 'ⅣM7', 'Ⅴ7', 'ⅠM7']), table);
    t.ok('進行らしい並びは、得点が出て、技が 1つ以上見つかる', full.score > 0 && full.techs.length >= 1 && full.placed === 8, JSON.stringify(full));
    t.eq('記録の形: board・placed・score・kinds・techs', Object.keys(full).sort(), ['board', 'kinds', 'placed', 'score', 'techs']);
    t.eq('盤の駒の名前が、8つ（置いた順）', full.board, ['Ⅰ', 'Ⅵm', 'Ⅱm7', 'Ⅴ7', 'ⅠM7', 'ⅣM7', 'Ⅴ7', 'ⅠM7']);
    const same = judgeBuild(mk(new Array(8).fill('Ⅰ')), table);
    t.ok('同じ和音ばかり: 技は、見つからない・得点は、進行らしい並びより低い', same.techs.length === 0 && same.score < full.score, JSON.stringify(same));
    t.eq('空の盤: 0点・置いた数 0・技なし', ((r) => [r.score, r.placed, r.techs.length])(judgeBuild(new Array(8).fill(null), table)), [0, 0, 0]);
    t.eq('得点は 0 以上の整数', [Number.isInteger(full.score), full.score >= 0, Number.isInteger(same.score)], [true, true, true]);
    // 「→」: Ⅴ7 のあとの「→」は、Ⅴ7 のこと（得点の計算が、ゲームと同じ）
    const rep = judgeBuild(mk(['Ⅳ', 'Ⅴ7', null, 'Ⅰ', null, null, null, null]).map((x, k) => (k === 2 ? table.repeatId : x)), table);
    t.ok('「→」を含む盤も、採点できる（名前は「→」）', rep.board[2] === '→' && rep.score >= 0, JSON.stringify(rep));
    // 無作為な盤: 運まかせの点の目安（学んだ人の点より、低い）
    const rnd = mulberry32(20261224), N = 1500;
    const pool = table.pieces().filter((c) => !c.custom).map((c) => c.id);
    let tot = 0;
    for (let n = 0; n < N; n++) tot += judgeBuild(Array.from({ length: 8 }, () => pool[Math.floor(rnd() * pool.length)]), table).score / N;
    t.log(`運まかせの盤（全部の駒から）: 得点の平均 ${tot.toFixed(0)} 点・進行らしい並び ${full.score} 点`);
    t.ok('運まかせの得点の平均は、進行らしい並びの得点より低い', tot < full.score, `${tot} vs ${full.score}`);
    // 自由に作る時間のステージ
    const cs = composeStage();
    t.eq('自由に作る: フリープレイと同じ（全部の駒）・案内の巡回はしない・id', [cs.id, cs.pieces, cs.noTour, cs.title], ['sf-compose', null, true, '自由に作る']);
  }

  // ============ 操作の練習（2026-12-23 の 5回目。ご決定: コード進行を作る課題の位置は 案 C）============
  {
    const table = new ChordTable(await (await fetch('../data/chords.json')).json());
    const presets = await (await fetch('../data/presets.json')).json();
    const blank = () => ({ cleared: {}, discovered: [], best: { free: 0, challenge: 0 }, unlockAll: false });
    const idOf = (n) => table.byName(n).id;
    const tick = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };          // 1回の操作が終わるのを待つ（まとめて数えるのは、マイクロタスク）
    const mkGame = () => { const g = new Game({ table, presets, save: blank() }); g.loadStage(opsStage(), 'build'); return g; };

    // ---- ステージ
    const os = opsStage({ goalText: 'テスト' });
    t.eq('ステージ: id・題・テンポ・全部の駒・点や説明を出さない・種類（コード進行を作る課題と同じ盤）', [os.id, os.title, os.bpm, os.pieces, os.noTricks, os.blind, os.mode, os.build, os.ops], ['sb-ops', '操作の練習', 100, null, true, true, 'build', true, true]);
    t.eq('定数: 題・テンポ・必要な回数（置く 3・動かす 1・外す 1）・手順の並び', [OPS_TITLE, OPS_BPM, OPS_NEED, OPS_ORDER], ['操作の練習', 100, { place: 3, move: 1, remove: 1 }, ['place', 'move', 'remove']]);
    t.ok('ステージの need は、写し（書きかえても、もとの定数は変わらない）・ボタンの文は「できた！ 次へ」・案内の文（goalText）が入る', (() => { const a = opsStage(); a.need.place = 99; return OPS_NEED.place === 3 && opsStage().need.place === 3 && os.doneLabel === 'できた！ 次へ' && os.goalText === 'テスト'; })());
    t.ok('ステージは、使える駒を絞らない・目標（goal）も、ない（技も点も数えない）', os.pieces === null && os.goal === null && os.solution.length === 0);
    t.eq('コード進行を作る課題と、盤・テンポ・音（ドラム・バッキング）が同じ', [os.bpm, os.drumId, os.backingId], [buildStage().bpm, buildStage().drumId, buildStage().backingId]);

    // ---- 1回の操作の分け方
    t.eq('classifyOp: 空・なし → null', [classifyOp([], 0), classifyOp(null, 0), classifyOp(undefined, 1)], [null, null, null]);
    t.eq('classifyOp: placedTotal が増えたら、置く（置きかえも）', [classifyOp([{ slot: 0, id: 3, prev: null }], 1), classifyOp([{ slot: 0, id: 3, prev: 5 }], 1)], ['place', 'place']);
    t.eq('classifyOp: 駒が入ったマスがあって placedTotal が増えない → 動かす（空きへの移動・入れかえ）', [classifyOp([{ slot: 2, id: 4, prev: null }, { slot: 0, id: null, prev: 4 }], 0), classifyOp([{ slot: 0, id: 5, prev: 4 }, { slot: 1, id: 4, prev: 5 }], 0)], ['move', 'move']);
    t.eq('classifyOp: 空きになっただけ → 外す', [classifyOp([{ slot: 3, id: null, prev: 4 }], 0)], ['remove']);

    // ---- 本物の Game につないで数える
    {
      let t0 = 1000;
      const now = () => t0;
      const seen = [];
      const g = mkGame();
      const tr = new OpsTracker({ now, onChange: (snap, kind) => seen.push([kind, snap.counts.place, snap.counts.move, snap.counts.remove]) });
      t.eq('はじめの状態: 数は全部 0・まだ終わっていない・いまの手順は「置く」', [tr.counts, tr.done, tr.current], [{ place: 0, move: 0, remove: 0 }, false, 'place']);
      tr.attach(g);
      g.place(0, idOf('Ⅰ')); await tick();
      t.eq('1つ置く → 置く 1', [tr.counts.place, tr.counts.move, tr.counts.remove], [1, 0, 0]);
      t0 += 7000;
      g.place(1, idOf('Ⅳ')); await tick();
      g.place(2, idOf('Ⅴ')); await tick();
      t.eq('3つ置く → 置く 3（いまの手順は「動かす」）', [tr.counts.place, tr.current, tr.done], [3, 'move', false]);
      t0 += 20000;
      g.moveFromBoard(0, null, 5, 'C'); await tick();           // 空きへ移す = 2つの盤の出来事が、1回の操作
      t.eq('駒を、別のマスへ動かす（2つの盤の出来事）→ 動かす 1 回だけ（置くは、増えない）', [tr.counts.place, tr.counts.move, tr.current], [3, 1, 'remove']);
      t0 += 9000;
      g.remove(5); await tick();
      t.eq('駒を外す → 外す 1・3つの手順がそろって「終わり」', [tr.counts.remove, tr.done, tr.current], [1, true, null]);
      const rec = tr.record({ complete: true });
      t.eq('記録: 終わった・かかった時間・3つの回数・はじめてできた時刻（練習のはじめから）', rec, { complete: 1, ms: 36000, place: 3, move: 1, remove: 1, firstPlace: 0, firstMove: 27000, firstRemove: 36000 });
      t.eq('onChange: 数えるたびに 1回ずつ（種類と、そのときの数）', seen, [['place', 1, 0, 0], ['place', 2, 0, 0], ['place', 3, 0, 0], ['move', 3, 1, 0], ['remove', 3, 1, 1]]);
      const snap = tr.snapshot();
      t.eq('スナップショット: 手順 3つ（have は必要な回数で止まる）', snap.steps.map((s) => [s.id, s.have, s.need, s.done]), [['place', 3, 3, true], ['move', 1, 1, true], ['remove', 1, 1, true]]);
      g.place(3, idOf('Ⅵm')); await tick();
      t.eq('必要な数をこえて置いても、have は 3 のまま（数は増える）', [tr.snapshot().steps[0].have, tr.counts.place], [3, 4]);
      tr.detach();
      g.place(4, idOf('Ⅱm7')); await tick();
      t.eq('つなぎを外したあとは、数えない', tr.counts.place, 4);
    }

    // ---- 数えない操作・まとめて数える操作・入れかえ・順番
    {
      const g = mkGame();
      const tr = new OpsTracker({ now: () => 0 });
      g.place(0, idOf('Ⅰ'), { source: 'player' }); await tick();       // つなぐ前の変化は、数えない
      tr.attach(g);
      g.place(1, idOf('Ⅳ'), { source: 'demo' }); await tick();
      g.placeMany([{ slot: 2, id: idOf('Ⅴ') }, { slot: 3, id: idOf('Ⅵm') }], { source: 'preset' }); await tick();
      g.setBoard([idOf('Ⅰ'), null, null, null, null, null, null, null], { source: 'device' }); await tick();
      g.remove(0, { source: 'device' }); await tick();
      t.eq('プレイヤーの操作でないもの（デモ・プリセット・実機の盤）は、数えない', [tr.counts.place, tr.counts.move, tr.counts.remove], [0, 0, 0]);
      g.place(0, idOf('Ⅰ')); await tick(); g.place(1, idOf('Ⅳ')); await tick();
      g.swap(0, 1); await tick();
      t.eq('ほかの駒との入れかえは、動かす', [tr.counts.place, tr.counts.move, tr.counts.remove], [2, 1, 0]);
      g.place(0, idOf('Ⅴ')); await tick();
      t.eq('駒のあるマスに置きかえるのは、置く', [tr.counts.place, tr.counts.move, tr.counts.remove], [3, 1, 0]);
      g.remove(7); await tick();
      t.eq('空きのマスを外そうとしても、数えない（何も起きない）', tr.counts.remove, 0);
      g.remove(1); await tick();
      t.eq('外す', [tr.counts.remove, tr.done], [1, true]);
      // 順番を問わない: 外す → 置く → 動かす
      const g2 = mkGame(); const tr2 = new OpsTracker({ now: () => 0 }); tr2.attach(g2);
      g2.place(0, idOf('Ⅰ')); await tick(); g2.remove(0); await tick(); g2.place(0, idOf('Ⅰ')); await tick(); g2.place(1, idOf('Ⅳ')); await tick(); g2.place(2, idOf('Ⅴ')); await tick(); g2.move(0, 6); await tick();
      t.eq('順番は問わない（置く → 外す → 置く・置く・置く → 動かす）で、そろう', [tr2.counts.place, tr2.counts.move, tr2.counts.remove, tr2.done], [4, 1, 1, true]);
      // 分割（前半・後半）: 調査の盤は、分けられない
      t.eq('調査の盤では、駒のあるマスの左右に重ねても、分割にならない（置きかえになる）', (() => { const g3 = mkGame(); g3.place(0, idOf('Ⅰ')); g3.placeAt(0, 'L', idOf('Ⅳ')); return [g3.isSplit(0), g3.board[0] === idOf('Ⅳ')]; })(), [false, true]);
      // 同じ一瞬の「置く」を 2回: 1回ずつ数える
      const g4 = mkGame(); const tr4 = new OpsTracker({ now: () => 0 }); tr4.attach(g4);
      g4.place(0, idOf('Ⅰ')); await tick(); g4.place(1, idOf('Ⅰ')); await tick();
      t.eq('同じ駒を 2回置いても、2回と数える（べつの操作）', tr4.counts.place, 2);
      // 練習のやり直し
      tr4.reset();
      t.eq('reset で、数を 0 に戻す', [tr4.counts, tr4.done], [{ place: 0, move: 0, remove: 0 }, false]);
    }

    // ---- 参加者に見せる文
    t.eq('案内の文: 操作の練習・「練習」・約2分・図なし（2026-12-31: 見本の駒を、練習だと思って何度も押していた）・ボタンは「練習を始める」', ((x) => [x.big, x.title, x.time, x.art === undefined, x.button, TEXTS.PHASE_WHERE.pre_ops, TEXTS.PHASE_LABEL.pre_ops])(TEXTS.PHASE_TEXT.pre_ops), ['練習', '操作の練習', '約2分', true, '練習を始める ▶', '練習', '操作の練習']);
    t.eq('残っているのに「できた！ 次へ」を押したときの文: 残っている手順の名前', [TEXTS.OPS_TEXT.rest(['動かす', '外す']), TEXTS.OPS_TEXT.rest(['外す'])], ['まだ「動かす」「外す」が残っています。', 'まだ「外す」が残っています。']);
    t.ok('案内の文: 点や正解は出ません（練習なのでどの駒でもよい）・技・ヒント・得点を、約束しない', (() => { const s = TEXTS.PHASE_TEXT.pre_ops.paras.join(''); return /点や正解は出ません/.test(s) && /どの駒でも/.test(s) && !/技|ヒント|得点|コード進行を作る/.test(s); })());
    t.eq('練習の帯の手順の文は、「置く」「動かす」「外す」の 3つ（OPS_ORDER と同じ）', [Object.keys(TEXTS.OPS_TEXT.steps), OPS_ORDER.every((k) => TEXTS.OPS_TEXT.steps[k] && TEXTS.OPS_TEXT.steps[k].label && TEXTS.OPS_TEXT.steps[k].how)], [OPS_ORDER, true]);
    t.ok('練習の文: 「どう押すか」が書いてある（置く = 押して選ぶ・ドラッグ / 動かす = ドラッグ / 外す = マスの外へ）', /押/.test(TEXTS.OPS_TEXT.steps.place.how) && /ドラッグ/.test(TEXTS.OPS_TEXT.steps.move.how) && /外/.test(TEXTS.OPS_TEXT.steps.remove.how) && /マスの外/.test(TEXTS.OPS_TEXT.steps.remove.how));
    t.ok('練習の文: 終わったあとの文は「事前テスト」へ進むこと・途中でやめる文は 2回押しの言い方', /事前テスト/.test(TEXTS.OPS_TEXT.allDone) && /もう一度押す/.test(TEXTS.OPS_TEXT.giveConfirm) && TEXTS.OPS_TEXT.give === '練習をここで終わる');
    t.ok('練習の手順は、練習の画面の帯にだけ書く（案内のページに、同じ手順をもう一度書かない。2026-12-29）', TEXTS.OPS_TEXT.points === undefined);
    t.ok('練習の文の読点: 1つの文に 2つまで・短い文（22文字より短い）に付けない', (() => { const all = [TEXTS.OPS_TEXT.goal, TEXTS.OPS_TEXT.allDone, ...Object.values(TEXTS.OPS_TEXT.steps).map((x) => x.how), ...TEXTS.PHASE_TEXT.pre_ops.paras].flatMap((s) => s.split(/(?<=[。！？])/).filter(Boolean)); return all.every((x) => (x.match(/、/g) || []).length <= 2 && !(/、/.test(x) && x.length < 22)); })());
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
    t.ok('同意の文の版が、c9- で始まる（2026-12-31: 静かで音を出せる場所の確認を足した・時間の目安を2人の実測から直した）', /^c9-\d{4}-\d{2}-\d{2}$/.test(TEXTS.CONSENT_VERSION));
    t.ok('同意の文: 18歳以上・静かで音を出せる場所・同意の 3つのチェック・「協力する」「協力しない」（やめる、ではなく、何が起きるか分かる言い方）', TEXTS.CONSENT.checks.length === 3 && /18歳/.test(TEXTS.CONSENT.checks[0]) && /静かな場所で音を出せます/.test(TEXTS.CONSENT.checks[1]) && /同意します/.test(TEXTS.CONSENT.checks[2]) && TEXTS.CONSENT.agree === '協力する' && TEXTS.CONSENT.decline === '協力しない');
    t.ok('静かな場所で・音を出して、を、始める前（同意の確認・番号のページ）・学習の案内・続きの画面で言う（2026-12-31 のご指摘）', /静かな場所/.test(TEXTS.NUMBER_PAGE.place) && /テレビや音楽を消して/.test(TEXTS.NUMBER_PAGE.place) && /イヤホン/.test(TEXTS.NUMBER_PAGE.paras.join('')) && /試しに音を鳴らす/.test(TEXTS.NUMBER_PAGE.soundFirst) && /静かな場所/.test(TEXTS.PHASE_TEXT.learn_theory.paras.join('')) && /静かで音を出せる場所/.test(TEXTS.RESUME.para('x')));
    t.ok('同意の文: 記録しないもの（名前・顔・声・映像）・やめられること・参加者番号', TEXTS.CONSENT.notRecorded.join('').includes('名前・顔・声・映像') && /いつでもやめられて/.test(TEXTS.CONSENT.summary.join('')) && /不利なことはありません/.test(TEXTS.CONSENT.summary.join('')) && /参加者番号/.test(TEXTS.CONSENT.summary.join('')) && /個人が分からない形/.test(TEXTS.CONSENT.summary.join('')) && TEXTS.CONSENT.free === undefined);
    t.ok('同意の文: 「記録するもの」に、記録の先頭の行に入るもの（日時・端末とブラウザの種類・画面の大きさ）と、操作・答えが書いてある', ['日時', '端末', 'ブラウザの種類', '画面の大きさ', '画面の操作', '答え'].every((w) => TEXTS.CONSENT.recorded.join('').includes(w)));
    t.eq('同意の文: 流れの表は 7段で、上の進み具合（STEP_LABELS）と同じ名前・同じ順番・それぞれ、時間の目安', [TEXTS.CONSENT.flow.map((s) => s.t), TEXTS.CONSENT.flow.every((s) => s.t && s.d && /^約\d+分$/.test(s.m))], [STEP_LABELS, true]);
    t.ok('流れの帯の時間の合計は、1時間半〜2時間のあいだ（2人の実測から直した見積り）・文の見出しも「全部で1時間半〜2時間」', (() => { const m = TEXTS.CONSENT.flow.reduce((a, s) => a + Number(s.m.match(/\d+/)[0]), 0); return m >= 90 && m <= 120 && /1時間半〜2時間/.test(TEXTS.CONSENT.flowTitle); })());
    // 扉と案内（2026-12-29 のご指摘「新しい段階に進んだとき、それを分かりやすく伝える工夫を強めて」）
    const PT = TEXTS.PHASE_TEXT, withPage = Object.keys(PT).filter((k) => PT[k].button);
    t.eq('扉は、説明・結果・自由に遊ぶ・終わり のほかの、全部の段階（14）・案内のページは 11（アンケートの 3つは、扉だけ）', [Object.keys(PT).sort().join(), withPage.length], [PHASES.filter((p) => !['intro', 'result', 'free', 'end'].includes(p)).sort().join(), 11]);
    t.ok('扉の言葉と、画面の色（kindOf）が合っている: テスト = 事前テスト・事後テスト / 学習 = 学習', Object.entries(PT).every(([k, x]) => (kindOf(k) === 'test') === /テスト$/.test(x.big) && (kindOf(k) === 'learn') === (x.big === '学習')), Object.entries(PT).map(([k, x]) => `${k} ${kindOf(k)} ${x.big}`).join(' / '));
    t.ok('ボタンに、何が始まるかを書く: 「テストを始める」は、テストだけ・学習のボタンには、テストと書かない', withPage.every((k) => (kindOf(k) === 'test') === (PT[k].button === 'テストを始める ▶')) && new Set(withPage.filter((k) => kindOf(k) !== 'test').map((k) => PT[k].button)).size === 5);
    t.ok('事前テストは 1/3〜3/3・事後テストも 1/3〜3/3・学習は 1/3〜3/3（確認クイズは、理論の基礎と同じ 1/3）', ['pre_prac', 'pre_test', 'pre_build'].every((k, i) => PT[k].n === `${i + 1}/3`) && ['post_prac', 'post_test', 'post_build'].every((k, i) => PT[k].n === `${i + 1}/3`) && ['learn_theory', 'learn_tutorial', 'free_compose'].every((k, i) => PT[k].n === `${i + 1}/3`) && PT.mid.n === '1/3');
    t.ok('扉のひとことは、短い（24文字以下・読点なし・1文か2文）', Object.values(PT).every((x) => x.line.length <= 24 && !/、/.test(x.line) && x.line.endsWith('。')), Object.values(PT).filter((x) => x.line.length > 24).map((x) => x.line).join());
    // 2026-12-29 のご指摘「『正解も間違いもありません』は遠回しで分かりづらく、『正解』や『間違い』が2秒ちょっとだけチラッと出てくるので、一瞬『これからテストが始まるのかな？』と思ってしまう」→ 扉は、その段階のことだけを、短く言い切る
    const door = (x) => `${x.big} ${x.title} ${x.line}`;
    t.eq('学習・練習・アンケートの扉に、テスト・正解・間違いと書かない（打ち消しの文でも、その言葉だけが目に残る）', Object.entries(PT).filter(([k, x]) => kindOf(k) !== 'test' && /テスト|正解|間違/.test(door(x))).map(([k, x]) => `${k}: ${door(x)}`), []);
    t.ok('アンケートの扉は、「アンケート」と「〜についてのアンケートです。」（2026-12-29 のご指定「端的に示して」）', ['bg', 'selfpost', 'post_survey'].every((k) => PT[k].big === 'アンケート' && /アンケートです。$/.test(PT[k].line) && !PT[k].paras));
    t.ok('テストの扉は、テストだと分かる（大きな字に「テスト」）・学習に入る扉は「ここからは学習です。」', ['pre_prac', 'pre_test', 'pre_build', 'post_prac', 'post_test', 'post_build'].every((k) => /テスト$/.test(PT[k].big)) && PT.learn_theory.line === 'ここからは学習です。' && /学習です。$/.test(PT.learn_tutorial.line));
    t.ok('自由に作る時間がテストでないことは、案内のページと、画面の帯に書く（扉には書かない）', /テストではない/.test(PT.free_compose.paras.join('')) && /テストではありません/.test(TEXTS.COMPOSE_TEXT.note));
    t.ok('自由に作る時間は、テスト「コード進行を作る」と、題・ひとこと・目標・ボタンが違う', PT.free_compose.title !== PT.post_build.title && PT.free_compose.button !== PT.post_build.button && !/得点の高い/.test(PT.free_compose.paras.join('') + TEXTS.COMPOSE_TEXT.note) && !/次へ/.test(TEXTS.COMPOSE_TEXT.next));
    t.eq('見出しの札は「事後テスト 1/3」の形（扉と同じ言葉）', [TEXTS.PHASE_WHERE.post_prac, TEXTS.PHASE_WHERE.free_compose, TEXTS.PHASE_WHERE.selfpost, TEXTS.PHASE_WHERE.pre_build], ['事後テスト 1/3', '学習 3/3', 'アンケート', '事前テスト 3/3']);
    t.eq('番号のページの、画面の色の説明: 色の名前を、文字でも書く（2026-12-29 のご指定）', TEXTS.NUMBER_PAGE.kinds, [['test', '知識・実技テスト', '（白色）'], ['learn', '学習・練習・アンケートなど', '（黒色）']]);
    t.ok('実技（メロディ）の案内: 分からなければ勘でよい・見る 2つの数（メロディに合うか・コード進行の得点）・時間は10分まで・手順は事前と事後で同じ3つ（1つ目に「帯を押すとそこから」）・事後は「事前テストとは別のメロディ」', /勘で大丈夫/.test(PT.pre_prac.paras.join('')) && ['pre_prac', 'post_prac'].every((k) => /10分たったら、そこまでに置いた駒で数えます/.test(PT[k].paras.join('')) && PT[k].time === '最大10分' && /帯を押すとそこから/.test(PT[k].steps[0]) && /「メロディに合うか」と「コード進行の得点」の2つを見ます。/.test(PT[k].paras.join('')) && PT[k].steps.length === 3 && /できた！ 次へ/.test(PT[k].steps[2])) && PT.pre_prac.steps.join() === PT.post_prac.steps.join() && /別のメロディ/.test(PT.post_prac.paras[0]) && !/別のメロディ/.test(PT.pre_prac.paras.join('')));
    t.ok('実技（コード進行を作る）の案内: 課題の文は、事前と事後で同じ・得点は終わってから・事前は「思いつくまま」・事後は「チュートリアルの前にやった課題と同じ」・時間は10分まで・「条件」は出さない', ['pre_build', 'post_build'].every((k) => /時間は10分までです/.test(PT[k].paras.join('')) && PT[k].time === '最大10分' && /駒を並べて、なるべく得点の高いコード進行を作ってください。得点は終わってから出ます。/.test(PT[k].paras.join(''))) && /思いつくまま/.test(PT.pre_build.paras.join('')) && /チュートリアルの前にやった課題と同じ/.test(PT.post_build.paras.join('')) && !/条件/.test(PT.pre_build.paras.join('') + PT.post_build.paras.join('')));
    t.ok('テストの案内: 結果と答え合わせが出ること・続けて4問のきまり（事前・事後とも、文に1回だけ）・「分からない」を選んでよいこと（見本の図）', ['pre_test', 'post_test'].every((k) => { const x = TEXTS.PHASE_TEXT[k].paras.join(''); return /結果と答え合わせ/.test(x) && (x.match(/続けて4問/g) || []).length === 1; }) && /分からないとき/.test(TEXTS.TEST_TEXT.sample.dkNote) && TEXTS.TEST_TEXT.points === undefined);
    t.ok('「ここで終わる」だけの言い方は、もう使わない（押すと何が起きるか分かる言い方: 「難しいので ここでテストを終わる」「難しいので この課題を終わる」「ここで調査を終わる」）', TEXTS.TEST_TEXT.stopBtn === '難しいので ここでテストを終わる' && TEXTS.RESULT_TEXT.endBtn === 'ここで調査を終わる' && !JSON.stringify(TEXTS).match(/"ここで終わる"/));
    t.ok('テストの画面に、終わり方の説明の文がある（「難しくて分からなくなったら…その後の問題は出ません」）', /難しくて分からなくなったら/.test(TEXTS.TEST_TEXT.stopNote) && /出ません/.test(TEXTS.TEST_TEXT.stopNote));
    t.ok('案内のページに、図の名前（art）と、時間の目安がある（操作の練習だけは、文だけ）', withPage.every((k) => (k === 'pre_ops' ? PT[k].art === undefined : typeof PT[k].art === 'string' && PT[k].art) && /(約|最大)\d+分/.test(PT[k].time)));
    t.ok('チュートリアルの案内は、8ステージ', /8ステージ/.test(PT.learn_tutorial.time));
    t.ok('自由に作る: 約 4分・習った技を試す・好きなように・この後に最後のテスト（事後テスト）があること・終われる時刻の文', /4分/.test(PT.free_compose.time) && /習った技/.test(PT.free_compose.line) && /好きなように/.test(PT.free_compose.paras.join('')) && /事後テスト/.test(PT.free_compose.paras.join('')) && TEXTS.COMPOSE_TEXT.wait('3:00').includes('3:00'));
    t.ok('途中でやめる仕方: 3つの手順（閉じる・同じリンクを開く・自分の番号の続きから始める）・同じ端末で', TEXTS.PAUSE_NOTICE.steps.length === 3 && /続きから始める/.test(TEXTS.PAUSE_NOTICE.steps[2]) && /番号/.test(TEXTS.PAUSE_NOTICE.steps[2]) && /同じ端末/.test(TEXTS.PAUSE_NOTICE.notes[0]));
    t.ok('再開の文に、番号・日時・今の段階の名前が入る・「P105 の続きから始める」・違う人は「新しく始める（別の人）」（1枚の QR を何人かが使うので）', TEXTS.RESUME.para('12月23日 10:00').includes('12月23日 10:00') && TEXTS.RESUME.stage('アンケート').includes('アンケート') && TEXTS.RESUME.tag('P105').includes('P105') && TEXTS.RESUME.cont('P105') === 'P105 の続きから始める' && /別の人/.test(TEXTS.RESUME.fresh) && TEXTS.RESUME.freshNote('P105').includes('P105') && Object.keys(TEXTS.PHASE_LABEL).sort().join() === [...PHASES].sort().join());
    t.ok('前の人が最後まで終えているときの文: 前の人の番号・次の人は「新しく始める」', TEXTS.RESUME_DONE.para('P105', '1月7日 10:00').includes('P105') && /新しく始める/.test(TEXTS.RESUME_DONE.para('P105', 'x')) && TEXTS.RESUME_DONE.fresh === '新しく始める' && TEXTS.RESUME_DONE.cont('P105').includes('P105'));
    t.ok('別の人の続きが残っているときの文: 今回の番号・残っている番号・「新しく始める」がすすめる方・消えるのは、前の人の続き', (() => { const r = TEXTS.RESUME_OTHER; return r.tag('P92').includes('P92') && r.para('P91', '12月29日 10:00').includes('P91') && r.para('P91', '12月29日 10:00').includes('12月29日 10:00') && /新しく始める/.test(r.para('P91', 'x')) && r.fresh === '新しく始める' && r.cont('P91') === 'P91 の続きから始める' && r.freshNote('P91').includes('P91 の続き'); })());
    t.ok('テストの結果の文: 事前も、答え合わせを出す（2026-12-23 のご了承）・級のピラミッド: 1級が一番上（最高）', /今は覚えなくて大丈夫/.test(TEXTS.TEST_RESULT.pre.note) && TEXTS.TEST_RESULT.reviewTitle === '答え合わせ' && /1級が一番上（最高）/.test(TEXTS.TEST_RESULT.pyramidCaption) && TEXTS.TEST_RESULT.pyramidTop === '最高');
    t.ok('実技の結果の文: 「合っている」とは何か（コードの音の例・ぶつかる）・重く見る音（長い音・拍の頭）・もう1つの数「コード進行の得点」はゲームの採点で、同じコードだけなら 0点・◎ と ○ の数 = 合った場所', (() => { const h = TEXTS.PRAC_RESULT.help; const s = Array.isArray(h) ? h.join('').replace(/\u00a0/g, ' ') : ''; return h.length === 2 && /ド・ミ・ソ/.test(s) && /ぶつかっ/.test(s) && /長い音や拍の頭の音/.test(s) && /ゲームの採点/.test(h[1]) && /同じコードだけを並べると0点/.test(h[1]) && TEXTS.PRAC_RESULT.progBig === 'コード進行の得点' && TEXTS.PRAC_RESULT.progUnit === '点' && /◎ と ○ の数/.test(TEXTS.PRAC_RESULT.bigNote) && TEXTS.PRAC_RESULT.big === 'メロディに合った場所'; })());
    t.ok('実技の結果の文: 使われなくなった「つながり」の説明は、残してあるだけ（見出しは「メロディに合った場所」）', /つながり/.test(TEXTS.PRAC_RESULT.helpLink));
    t.ok('結果の文に、古い数え方の言い方が残っていない（「4つの条件」「条件のうち」「和音の中」「コードの中」）', !/4つの条件|条件のうち|和音の中|コードの中/.test(JSON.stringify(TEXTS)), (JSON.stringify(TEXTS).match(/.{0,12}(4つの条件|条件のうち|和音の中|コードの中).{0,12}/) || [''])[0]);
    t.ok('コード進行を作る結果の文: 得点・見つけた技（条件・答えの一例は、ない）・比べる相手は「チュートリアルの前」（この課題は、理論の基礎の後にやるので「学ぶ前」ではない）', TEXTS.BUILD_RESULT.big === '得点' && TEXTS.BUILD_RESULT.unit === '点' && TEXTS.BUILD_RESULT.techsHead === '見つけた技' && TEXTS.BUILD_RESULT.exampleHead === undefined && /同じ課題をもう一度/.test(TEXTS.BUILD_RESULT.pre.note) && /チュートリアルの前/.test(TEXTS.BUILD_RESULT.pre.lead + TEXTS.BUILD_RESULT.compareHead) && !/学ぶ前/.test(JSON.stringify(TEXTS.BUILD_RESULT)));
    t.ok('記録の送り先の文: 自動で送られる・合言葉がない・設定', /自動で送られます/.test(TEXTS.REC_STATUS.cloud) && /合言葉/.test(TEXTS.REC_STATUS.file) && TEXTS.REC_STATUS.keyBtn === '設定する');
  }
}
