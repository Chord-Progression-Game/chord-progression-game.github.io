// ゲーム中の画面（HUD）: 駒のトレイ・得点・技の一覧・案内・スタンプ・タイマーなど。
//   ゲームの状態は持たない。呼ばれた内容を、画面に出すだけ。
import { $, h, clear } from './dom.js';
import { FN_NAMES } from '../render/scene.js';
import { TRICKS, instanceKey } from '../core/tricks.js';
import { VERDICT } from '../core/melody.js';
import { legendEl } from './melodyview.js';
import { isPhone } from './layout.js';
import { poseForChord } from '../core/figuremap.js';
import { readingOf } from '../core/theory.js';
import { listExtras, shortTitle, shortSub } from '../core/scorediff.js';
import { slidesFor } from '../game/tutorial_slides.js';
import { richNodes, richInto, plainNodes, seenSet, nameParts } from './richtext.js';
import { pieceEl } from './piece.js';
import { splitSentences, gist } from './sentences.js';
// ガイドの手順の、置く駒の絵（文に駒の名前があるので、読み上げでは飛ばす）
const stepPiece = (chord) => { const el = pieceEl(chord, { cls: 'step-pz' }); el.setAttribute('aria-hidden', 'true'); return el; };

// 技の札（スタンプ）は、出てから少しのあいだ、クリックを受けない（2026-12-03）。
//   盤をタップして駒を置くと、技が決まって、札が、指の下（盤の上の段）に出ることがある。そのタップのクリックが、出たばかりの札に当たって、
//   置いただけなのに、技の説明の画面が開いていた（スマホの縦の短い画面で再現）。わざと札を押すのは、出てから 0.45秒より、あと
export const STAMP_CLICK_GUARD_MS = 450;

// 技の表示名: 「王道進行」のように、よく知られた名前があれば、それを大きく。「？」（小節の頭の Ⅴ）は、「？ 小節頭のⅤ」
export function trickTitle(ins) { return ins.warn ? `？ ${ins.title}` : (ins.sub && !ins.variant ? ins.sub : ins.name); }
export function trickSub(ins) { return ins.warn ? '' : (ins.variant || (ins.sub ? ins.name : '')); }
// 右の「理由」の欄・結果の一覧に出す、技の説明の要点（全文は「くわしく」= 技の詳細）。ジャッジの講評・メロディには詳細の画面がないので、全文を出す（2026-12-29: 1画面の文を減らす）
export function whyShort(ins) {
  const k = TRICKS[ins.kind];
  if (ins.warn) return ins.short || ins.reason;
  if (!k) return ins.reason;
  const all = splitSentences(ins.reason), seam = ins.seam ? all.pop().trim() : '';                    // ループのつなぎ目の技: 最後の「ループして、…決まりました」も残す
  const text = k.short && !(ins.variant && k.variants && k.variants[ins.variant]) ? k.short : gist(all.join(''));
  return seam ? `${text} ${seam}` : text;
}
const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);

// メロディの、1つのステップの結果を、「理由」の欄（setWhy）に出せる形にする
function melodyStepWhy(st) {
  const v = VERDICT[st.verdict] || VERDICT.rest;
  const color = st.verdict === 'bad' ? '#e0674d' : st.verdict === 'mixed' ? '#d9b24c' : st.verdict === 'missing' || st.verdict === 'rest' ? '#aaa393' : '#86c79a';
  const head = st.chord ? `${st.step + 1}番の ${st.chord}: ${v.text}\n` : '';
  return { id: `melody|step|${st.step}`, kind: 'melody', variant: null, sub: null, startPos: st.step, endPos: st.step, endFirst: st.step,
    name: `メロディ ${st.step + 1}番`, title: `メロディ ${st.step + 1}番`, color, reason: `${head}${st.text}` };
}

// 駒のカードの絵を、盤の上の人型（3D）と同じ姿勢の絵にするか（app.js が、人型を使うときに入れる。形を選んだ自作コードと「→」は、これまでどおりの形）
let POSE_ICONS = false;
export function enablePoseIcons(on) { POSE_ICONS = !!on; }

// 駒にマウスを乗せたときの文: コードの名前と読み方・働き（・ヒントの理由）。読み方は、教えないと読めない（2026-12-30。1人目の観察）
export function cardTitle(c, reason = '') {
  if (c.isRepeat) return ['前と同じコードをもう一度鳴らします', reason].filter(Boolean).join('\n');
  const say = readingOf(c.symbol);
  return [`${c.symbol}${say ? `（${say}）` : ''}`, `${FN_NAMES[c.fn] || ''}${c.custom ? '・自作' : c.edited ? '・編集済み' : ''}`, reason].filter(Boolean).join('\n');
}

// 駒のカード1枚（トレイ・ドラッグ中の影・編集画面の見本）。自作コード・編集したコードは、選んだ色・形で出す
export function cardEl(c) {
  const len = [...c.name].length;
  const sym = c.isRepeat ? '前と同じ' : c.symbol;
  const style = c.color ? { '--c': c.color } : null;
  const pose = POSE_ICONS && !c.shape && !c.isRepeat ? poseForChord(c) : null;
  return h('div', { class: `pc${c.custom ? ' custom' : ''}${c.edited ? ' edited' : ''}`, dataset: c.shape ? { id: String(c.id), fn: c.fn, shape: c.shape } : (pose ? { id: String(c.id), fn: c.fn, pose } : { id: String(c.id), fn: c.fn }), style,
    title: cardTitle(c) },
    h('div', { class: 'ic' }),
    h('div', { class: `nm${len >= 9 ? ' xxlong' : len >= 7 ? ' xlong' : len >= 4 ? ' long' : ''}` }, c.name),
    h('div', { class: `sy${[...sym].length >= 9 ? ' long' : ''}` }, sym),
    h('div', { class: 'lv' }, c.isRepeat ? [] : c.level === null || c.level === undefined ? h('em', {}, c.custom ? '自作' : '') : [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= c.level ? 'on' : '' }))),
    h('div', { class: 'tag' }, ''));
}

export class HUD {
  constructor({ table, save }) {
    this.table = table;
    this.save = save;
    this.el = {
      tray: $('#tray'), trickList: $('#trick-list'), scoreNum: $('#score-num'), scoreDelta: $('#score-delta'), combo: $('#combo-chip'), variety: $('#variety-chip'), best: $('#score-best'),
      guideBody: $('#guide-body'), guideTitle: $('#guide-title'), guide: $('#guide'), stamp: $('#stamp-layer'), toasts: $('#toasts'),
      stageNo: $('#stage-no'), stageTitle: $('#stage-title'), goalChip: $('#goal-chip'), goalText: $('#goal-text'),
      bpm: $('#bpm-num'), timer: $('#timer'), timerNum: $('#timer-num'), collection: $('#collection'), collectionCount: $('#collection-count'),
      orig: $('#orig'), why: $('#why'), whyName: $('#why-name'), whyText: $('#why-text'), whyMore: $('#why-more'), stepBar: $('#step-bar'),
    };
    this.onAddChord = null;                                   // 「＋」（トレイの、新しいコードをつくる）を押したとき（app.js が決める）
    this.onListen = null;                                     // 「▶ お手本を聴く」を押したとき（app.js が決める。(和音の名前の並び, { bpm }) を渡す）
    this.onTrialDone = null;                                  // チャレンジステージの「提出する」を押したとき（app.js が決める）
    this.trialBox = null; this.trialNorm = null; this.trialBtn = null;
    this.onOpenDetail = null;                                // 技の詳細を開く（app.js が決める）。引数: 技（instance）か「？」
    this.onSlides = null;                                    // チュートリアルの説明（スライド）を開く（app.js が決める）
    this._whyIns = null;
    this.el.whyMore.addEventListener('click', () => { if (this._whyIns && this.onOpenDetail) this.onOpenDetail(this._whyIns); });
    this.shownScore = 0; this.targetScore = 0; this._scoreAnim = 0;
    this.stage = null; this.mode = 'free';
    this.cards = new Map();
    if (window.ResizeObserver) new ResizeObserver(() => this.syncTrayPan()).observe(this.el.tray);          // 画面の幅が変わったとき（向き・遊ぶ画面が出たとき）
    // パソコン: マウスのホイール（縦）で、下の駒の列を横に動かす（2026-12-30。以前は、ホイールを回しても動かず、細い帯をつかむしかなかった）
    this.el.tray.addEventListener('wheel', (e) => {
      const t = this.el.tray;
      if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX) || t.scrollWidth <= t.clientWidth + 1) return;          // 横の動き（トラックパッド）・拡大は、ブラウザにまかせる
      t.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 32 : 1); e.preventDefault();
    }, { passive: false });
  }

  // ---------- ステージの見出し・目標 ----------
  setStage(stage, mode) {
    this.stage = stage; this.mode = mode;
    const e = this.el;
    e.stageNo.textContent = mode === 'tutorial' ? `ステージ ${stage.no}` : mode === 'trial' ? `チャレンジ ${stage.no}` : mode === 'melody' ? `メロディ ${stage.no}` : '';          // フリープレイ・タイムアタックは、題名だけ（調査モードでは、「学習 2/3」などの、いまどこか）
    e.stageTitle.textContent = stage.title;
    e.goalChip.style.setProperty('--c', stage.color || '#66ffcc');
    e.goalChip.classList.remove('done');
    richInto(e.goalText, stage.goalText || '');                                   // 用語（『…』・用語集の言葉）は、青い下線（タップで説明。全モード・全画面）
    e.goalChip.classList.toggle('hidden', !stage.goalText);
    e.guideTitle.textContent = stage.title;
    this.setTimerVisible(mode === 'challenge');
    this._buildGuideBody();
    this.setWhy(null);
    this.setScore(0, true);
    this.setBest(mode === 'free' ? this.save.best.free : mode === 'challenge' ? this.save.best.challenge : mode === 'melody' ? ((this.save.melody || {})[stage.id] || {}).best : mode === 'trial' ? ((this.save.trial || {})[stage.id] || {}).best : 0);
  }
  setBest(n) { this.el.best.textContent = n > 0 ? `ベスト ${n}` : ''; }                 // まだ記録がないとき（0）は、出さない

  setGoalDone(done) { if (!this.stage || !this.stage.goalText) return; this.el.goalChip.classList.toggle('done', !!done); richInto(this.el.goalText, done ? `✓ ${this.stage.doneText || this.stage.goalText.replace('を決めよう', 'が決まった！').replace('を置いてみよう', '')}` : this.stage.goalText); }

  _buildGuideBody() {
    const s = this.stage, body = clear(this.el.guideBody);
    const seen = seenSet(), R = (t) => richNodes(t, seen);                          // 文の中の用語は、青い下線（タップで説明。この欄で、最初の1回だけ）
    if (this.mode === 'tutorial') {
      const hasSlides = slidesFor(s.id).length > 0;
      const btns = h('div', { class: 'guide-btns' }); body.append(btns);
      if (hasSlides) btns.append(this._slidesButton());                                                                // 説明は、絵つきのスライドで、1枚ずつ（いつでも、もういちど見られる）。長い文は、ここに並べない
      if (s.solution && s.solution.length) btns.append(this._listenButton(s.solution.map((x) => x[1]), s.bpm));        // 先に聴いてから、組み立てる（先に聴かせて、あとで名前をつける）
      if (!hasSlides) for (const p of s.intro) body.append(h('p', {}, ...R(p)));
      this.stepBox = h('div', { class: 'steps' });
      body.append(this.stepBox);
      body.append(h('div', { class: 'note' }, '分からなくなったら右上の「ヒント」を押すと、次の候補がうっすら出ます。'));
    } else if (this.mode === 'trial') {
      // チャレンジステージ: 条件の一覧（守れているものに ✓）・ノルマ・「提出する」ボタン。条件の一覧は setTrial が作る（案内の欄 stepBox は使わない）
      for (const p of s.intro) body.append(h('p', {}, ...R(p)));
      this.stepBox = null;
      this.trialNorm = h('div', { class: 'trial-norm' });
      this.trialBox = h('div', { class: 'steps trial-rules' });
      this.trialBtn = h('button', { class: 'chip primary', id: 'btn-trial-done', disabled: true, onclick: () => { if (this.onTrialDone) this.onTrialDone(); } }, 'できた！ 提出する');
      body.append(this.trialNorm, this.trialBox, this.trialBtn,
        h('div', { class: 'note' }, `★★ ${s.stars[1]}点 ／ ★★★ ${s.stars[2]}点`));
    } else if (this.mode === 'challenge') {
      body.append(h('p', {}, ...R('最初の駒を置くと90秒が始まります。技を決めて得点をのばそう。')), h('p', {}, ...R('何度でも組み替えられます。90秒の間で一番高かった得点が記録になります。')),
        h('div', { class: 'note' }, `★ ${s.stars[0]}点 ／ ★★ ${s.stars[1]}点 ／ ★★★ ${s.stars[2]}点`));
      this.stepBox = h('div', { class: 'steps' }); body.append(this.stepBox);
    } else if (this.mode === 'melody') {
      for (const p of s.intro) body.append(h('p', {}, ...R(p)));
      body.append(legendEl(h));
      for (const t of s.tips || []) body.append(h('div', { class: 'note tip' }, ...R(`ポイント: ${t}`)));
      body.append(h('div', { class: 'note' }, ...R('置き終わったら、帯の「できた！ 採点する」を押そう。得点は、コード進行の点とメロディとの相性の点の合計です。')));
      this.stepBox = h('div', { class: 'steps' }); body.append(this.stepBox);
    } else {
      const ht = (t) => h('p', { class: 'ht' }, ...R(t));                                  // ht: 理論の助けを OFF にすると、かくす文（操作・機能の説明）。細かい操作は「使い方」にある（ここに全部は並べない。2026-12-29）
      body.append(ht(`${isPhone() ? '下の駒を押してから、置きたい場所を押そう。' : '駒をドラッグして盤に置こう。'}1番から順に鳴って、8番の次は1番に戻ります（ループ）。`), ht(`つながりが技になると、名前と点が出ます。技は${Object.keys(TRICKS).length}種類。`),
        ht(`置いた駒はドラッグで動かせます。${isPhone() ? '盤の外へ出すと' : 'ダブルクリックで'}外せます。`), ht('ほかの操作（マスを分ける・メロディ・保存など）は上の「？」で見られます。'));
      this.stepBox = h('div', { class: 'steps' }); body.append(this.stepBox);
    }
  }

  // 「▶ 説明のスライドを見る」: チュートリアルの説明（絵つき・1枚ずつ）を、開く。黄色は、見出しの「ガイド ▶」だけ（2026-12-28。黄色のボタンが2つ並んで、いまやる手順より目立っていた）
  _slidesButton() {
    return h('button', { class: 'chip guide-slides-btn', id: 'btn-slides', title: 'このステージの説明を絵つきのスライドで見る', onclick: () => { if (this.onSlides) this.onSlides(); } },
      h('b', {}, '▶'), ' 説明のスライドを見る');
  }

  // 「▶ お手本を聴く」: 先に聴いてから、組み立てる（2026-12-01 夜。ご指定: 初学者に、感覚的で楽しい学習体験を。先に聴かせて、あとで名前をつける）
  _listenButton(names, bpm) {
    return h('button', { class: 'chip listen', id: 'btn-listen', title: 'このステージのお手本（目標の和音の並び）を先に聴く', onclick: () => { if (this.onListen) this.onListen(names, { bpm }); } },
      h('b', {}, '▶'), ' お手本を聴く');
  }

  // 聴いているあいだ、「▶ お手本を聴く」の見た目を変える
  setListening(on) { for (const b of document.querySelectorAll('.chip.listen, #td-listen')) b.classList.toggle('on', !!on); }

  // 理論の助け（用語の説明を、出す・かくす）。ボタンの文字と、body の印
  setHelp(on) {
    document.body.classList.toggle('help-off', !on);
    const b = document.getElementById('btn-help');
    if (b) { b.textContent = on ? '理論の助け ON' : '理論の助け OFF'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.classList.toggle('off', !on); }
  }

  // スマホ: チュートリアル（・プリセットの案内）の、いま置くところを、上の細い帯に出す
  _renderStepBar(guide) {
    const bar = this.el.stepBar;
    if (!bar || this.mode === 'trial') return;                 // チャレンジステージの帯は、setTrial が出す
    const on = !!(guide && guide.active && guide.steps && guide.steps.length);
    bar.classList.toggle('show', on);
    document.body.classList.toggle('step-bar-on', on);
    if (!on) return;
    const next = guide.next;
    bar.classList.toggle('done', !next);
    clear(bar).append(...(next ? [] : [h('span', { class: 'n' }, '✓')]), h('span', { class: 'sb-text' }, next ? next.text : '全部置けました！'));          // 手順の番号は、出さない（「1 1番に…」と、場所の番号と並んで、読みまちがえる。2026-12-29）
  }

  // チャレンジステージ: 条件・ノルマの、いまの様子を出す（案内の欄・上のバー・スマホの細い帯・「提出する」ボタン）
  setTrial(st) {
    if (this.mode !== 'trial' || !st) return;
    if (this.trialNorm) clear(this.trialNorm).append(h('b', {}, `ノルマ ${st.norm}点`), h('span', { class: st.normOk ? 'ok' : '' }, `今 ${st.score}点${st.normOk ? ' ✓' : ''}`));
    if (this.trialBox) {
      clear(this.trialBox);
      st.rules.forEach((r, i) => this.trialBox.append(h('div', { class: `step${r.ok ? ' done' : ''}` },
        h('span', { class: 'n' }, r.ok ? '✓' : String(i + 1)), h('span', {}, r.text, r.now && !r.ok ? h('small', {}, r.now) : null))));
    }
    if (this.trialBtn) this.trialBtn.disabled = !st.ready;
    const chip = this.el.goalChip;                                // 上のバー（PC）: 条件の数・得点
    chip.classList.remove('hidden'); chip.classList.toggle('done', st.ready);
    this.el.goalText.textContent = st.ready ? '✓ 条件がそろいました' : `条件 ${st.okCount}/${st.rules.length} ・ 得点 ${st.score} / ノルマ ${st.norm}`;
    const bar = this.el.stepBar;                                  // スマホ: 上の細い帯
    if (bar) {
      bar.classList.add('show'); bar.classList.toggle('done', st.ready);
      document.body.classList.add('step-bar-on');
      const parts = [st.ready ? h('span', { class: 'n' }, '✓') : '',                        // 満たした条件の数は、となりの「条件 1/2」に出ている（以前は、頭にも「1」が付いて、二重だった）
        h('span', { class: 'sb-text' }, st.ready ? '条件そろい・ノルマ達成！' : `条件 ${st.okCount}/${st.rules.length} ・ 得点 ${st.score}/${st.norm}`)];
      if (st.ready) parts.push(h('button', { class: 'chip primary sb-btn', id: 'btn-trial-done-bar', onclick: () => { if (this.onTrialDone) this.onTrialDone(); } }, '提出する'));
      clear(bar).append(...parts);                                // （Element.append に null を渡すと、「null」という文字が入る。h() は、null を飛ばすが、直接の append は、飛ばさない）
    }
  }

  setGuide(guide) {
    this._renderStepBar(guide);
    if (!this.stepBox) return;
    clear(this.stepBox);
    if (!guide.active) return;
    if (guide.label) {                                   // プリセットの案内（実機の盤のとき）
      this.stepBox.append(h('div', { class: 'note' }, `${guide.label}を実機の盤に置こう。`),
        h('button', { class: 'chip', id: 'btn-preset-guide-cancel', onclick: () => this.onPresetGuideCancel && this.onPresetGuideCancel() }, '案内をやめる'));
    }
    guide.steps.forEach((st, i) => {
      const cls = st.done ? 'step done' : (guide.next === st ? 'step now' : 'step');
      const chord = st.id !== undefined && st.id !== null ? this.table.byId(st.id) : null;                         // 置く駒の絵（3D の駒。2026-12-04 のご指定）
      this.stepBox.append(h('div', { class: cls }, h('span', { class: 'n' }, st.done ? '✓' : String(i + 1)), chord ? stepPiece(chord) : null, h('span', {}, st.text)));
    });
  }

  // ---------- 駒のトレイ ----------
  //   grouped: Lv. の段ごとに、見出しを出す（自作コード（Lv. 未設定）は、「自作」の段）。addButton: 自作の段のおわりに、「＋」（新しいコードをつくる）を出す（フリープレイだけ）
  buildTray(ids, { grouped = false, addButton = false } = {}) {
    const tray = clear(this.el.tray);
    this.cards.clear();
    let lastGroup = null, added = false;
    const groupOf = (c) => (c.isRepeat ? 'rep' : c.level === null || c.level === undefined ? 'my' : c.level);
    const sep = (label) => tray.append(h('div', { class: 'sep' }, label));
    const addCard = () => {
      if (added) return;
      added = true;
      if (grouped && lastGroup !== 'my') { sep('自作'); lastGroup = 'my'; }
      tray.append(h('button', { class: 'pcadd', id: 'btn-chord-add', title: '新しいコードを作る（ピアノロールのような画面で、音を置いて作ります）', onclick: () => { if (this.onAddChord) this.onAddChord(); } },
        h('div', { class: 'plus' }, '＋'), h('div', { class: 'nm' }, '作る'), h('div', { class: 'sy' }, 'コードを追加')));
    };
    for (const id of ids) {
      const c = this.table.byId(id);
      if (!c) continue;
      if (addButton && c.isRepeat) addCard();                                           // 「→」（つなぎ）の前に、「＋」
      const g = groupOf(c);
      if (grouped && g !== lastGroup) {
        sep(c.isRepeat ? 'つなぎ' : g === 'my' ? '自作' : `Lv.${c.level}`);
        lastGroup = g;
      }
      const card = this.makeCard(id);
      if (this.onCard) this.onCard(card);                                              // 駒を作ったときの知らせ（以前は、iPhone の振動のスイッチを足していた。2026-12-03 から使っていない: app.js のコメント）
      tray.append(card);
      this.cards.set(id, card);
    }
    if (addButton) addCard();
    this.syncTrayPan(); requestAnimationFrame(() => this.syncTrayPan());          // 駒を並べた時点では、遊ぶ画面がまだ出ていないことがある（幅 0）。出てから、もう一度
  }

  // 下の駒が、全部見えているか（なぞって動かす列がないか）。全部見えているときは、指でどの向きに引いても、駒が持ち上がる（css の #tray.fits。横になぞる動きを、ブラウザに渡さない）
  //   2026-12-29: スマホで、駒を斜め（ほぼ横）に引くと、動かす列がないのに「横になぞった」と受け取られて、駒が持ち上がらなかった
  //   少しだけはみ出すとき（6〜7個。1つを 48px より狭くしないで入るとき）は、幅を少し詰めて、全部見えるようにする（css の #tray.snug。スマホの縦持ちだけ）。以前は、右端の駒が、半分かくれていた
  syncTrayPan() {
    const t = this.el.tray, w = t.clientWidth, n = this.cards.size;
    t.classList.remove('fits', 'snug');
    if (!w) return;                                                               // 画面に出ていない: なぞって動かせるままにしておく
    if (t.scrollWidth > w + 1 && n <= 8 && (w - 6 - 4 * (n - 1)) / n >= 48) t.classList.add('snug');
    t.classList.toggle('fits', t.scrollWidth <= w + 1);
  }

  // 駒のカード1枚（トレイにも、ドラッグ中の影にも使う）
  makeCard(id) { return cardEl(this.table.byId(id)); }

  // ヒント・案内の印を、カードに付ける
  markTray({ primary = [], advanced = [], guide = null, reasons = new Map() } = {}) {
    for (const [id, card] of this.cards) {
      const c = this.table.byId(id);
      if (!c) continue;                                     // 削除した自作コードの駒（トレイを作りなおす前）は、さわらない
      card.classList.remove('hint1', 'hint2', 'guide');
      card.removeAttribute('data-why');
      const tag = card.querySelector('.tag');
      card.title = cardTitle(c, reasons.get(id) || '');
      if (guide === id) { card.classList.add('guide'); tag.textContent = 'これを置こう'; }
      else if (primary.includes(id)) { card.classList.add('hint1'); tag.textContent = 'おすすめ'; }
      else if (advanced.includes(id)) { card.classList.add('hint2'); tag.textContent = '発展'; }
    }
    const key = `${guide}|${primary.join(',')}`;
    if (key !== this._markKey) { this._markKey = key; this._scrollToMarked(); }
  }

  _scrollToMarked() {
    const first = this.el.tray.querySelector('.pc.guide') || this.el.tray.querySelector('.pc.hint1');
    if (!first) return;
    const t = this.el.tray.getBoundingClientRect(), c = first.getBoundingClientRect();
    if (c.left < t.left + 8 || c.right > t.right - 8) first.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  setArmed(id) { for (const [cid, card] of this.cards) card.classList.toggle('armed', cid === id); }

  // ---------- 得点・技の一覧 ----------
  setScore(total, instant = false) {
    this.targetScore = total;
    if (instant) { this.shownScore = total; this.el.scoreNum.textContent = String(total); return; }
    if (this._scoreAnim) return;
    const step = () => {
      const diff = this.targetScore - this.shownScore;
      if (Math.abs(diff) < 2) { this.shownScore = this.targetScore; this.el.scoreNum.textContent = String(this.shownScore); this._scoreAnim = 0; return; }
      this.shownScore += diff * 0.22;
      this.el.scoreNum.textContent = String(Math.round(this.shownScore));
      this._scoreAnim = requestAnimationFrame(step);
    };
    this._scoreAnim = requestAnimationFrame(step);
    this.el.scoreNum.classList.add('bump');
    setTimeout(() => this.el.scoreNum.classList.remove('bump'), 160);
  }

  // 大きな得点の横に、今回の増減（+260 など）を、少しのあいだ出す。駒の頭の上の札（ui/scorefx.js）と、合計（得点）を、目で結べるように
  showDelta(total) {
    const el = this.el.scoreDelta;
    if (!el || !total) return;
    el.textContent = total < 0 ? `−${-total}` : `+${total}`;
    el.classList.toggle('neg', total < 0);
    el.classList.add('show');
    clearTimeout(this._deltaT);
    this._deltaT = setTimeout(() => el.classList.remove('show'), 1700);
  }

  // 演奏の位置が、いま通っている技（instanceKey の集合）の行を、光らせる。null で、すべて消す
  setPlaying(keys) {
    for (const li of this.el.trickList.children) li.classList.toggle('playing', !!(keys && li.dataset.key && keys.has(li.dataset.key)));
  }

  setAnalysis(result) {
    const e = this.el;
    this.setScore(result.score.total);
    const maxMult = Math.max(1, ...result.instances.map((i) => i.comboMult || 1));
    e.combo.textContent = `コンボ ×${maxMult}`;
    e.variety.textContent = `種類 ${result.score.varietyKinds ?? result.score.kinds}`;
    const oddities = result.oddities || [];
    const critiques = result.critiques || [];
    const melodyWhys = result.melody ? result.melody.steps.map(melodyStepWhy) : [];
    if (this._whyKey && ![...result.instances, ...oddities, ...critiques, ...melodyWhys].some((i) => instanceKey(i) === this._whyKey)) this.setWhy(null);     // 説明していた技が、盤からなくなった
    if (this._stampKey && ![...result.instances, ...oddities].some((i) => instanceKey(i) === this._stampKey)) this._leaveStamp();          // 上に出ている技の帯も、引っこめる（なくなった技の「+100」が、残っていた）
    const list = clear(e.trickList);
    // ジャッジ（講評）の加点・減点
    const sg = result.score.senseGood || 0, sb = result.score.senseBad || 0;
    const chip = $('#sense-chip');
    if (chip) { chip.classList.toggle('hidden', !sg && !sb); chip.textContent = `ジャッジ ${sg ? `+${sg}` : ''}${sg && sb ? ' ' : ''}${sb ? `−${sb}` : ''}`; }
    const mc = $('#melody-chip');                                                  // メロディのステージ: メロディとの相性の点
    if (mc) {
      const m = result.melody;
      mc.classList.toggle('hidden', !m);
      if (m) { mc.textContent = `メロディ ${signed(m.total)}`; mc.classList.toggle('good', m.match >= 0.8); mc.classList.toggle('bad', m.scored > 0 && m.sumPoints < 0); }
    }
    if (!result.instances.length && !oddities.length && !critiques.length) {
      list.append(h('li', { class: 'empty' }, 'まだ技は決まっていません。駒を並べてつなげてみよう。'));
    }
    for (const ins of result.instances) {
      const sub = trickSub(ins);
      list.append(h('li', { class: 'clickable', dataset: { key: instanceKey(ins) }, style: { '--c': ins.color }, title: 'クリックでこの技の詳しい説明（使われている曲など）', onclick: () => this.openDetail(ins) },
        h('div', { class: 'nm' }, trickTitle(ins), sub ? h('small', {}, sub) : null, h('small', { style: { color: 'var(--faint)' } }, `${ins.seam ? 'ループ ' : ''}${ins.chords.join(' → ')}`)),
        h('div', { class: 'pt' }, `+${ins.total}`)));
    }
    // 「？」: 冒頭（1番）のドミナント系の駒（Ⅴ・Ⅲ7・Ⅰ7 など）。技にならず、100点の減点
    for (const o of oddities) {
      list.append(h('li', { class: 'warn clickable', dataset: { key: instanceKey(o) }, style: { '--c': o.color }, title: 'クリックで「？」の説明', onclick: () => this.openDetail(o) },
        h('div', { class: 'nm' }, trickTitle(o), h('small', { style: { color: 'var(--faint)' } }, `${o.chords[0]}（${o.startPos + 1}番）`)),
        h('div', { class: 'pt' }, signed(o.total))));
    }
    // ジャッジの講評: 名前のついた技にならなくても、耳に馴染む並びは加点・進行感のない並びは減点（理由は、行にマウスを置くか、「理由」の欄に出る）
    for (const c of critiques) {
      list.append(h('li', { class: `sense ${c.kind}${c.group ? ` ${c.group}` : ''}`, dataset: { key: c.id }, style: { '--c': c.color }, title: c.reason, onclick: () => { this.setWhy(c); this.revealWhy(); } },
        h('div', { class: 'nm' }, ...nameParts(c.name), h('small', { style: { color: 'var(--faint)' } }, c.chords.join(' → '))),
        h('div', { class: 'pt' }, c.points === 0 ? '—' : signed(c.points))));
    }
    // 足し算の、足りない行（2026-12-01 夜）: 種類ボーナス・高度なコード・ジャッジの上限。以前は、一覧の合計と、得点が合わなかった（例: 一覧 661・得点 742）
    const EXTRA_TITLE = { variety: '技の種類が1つ増えるごとに、技の点が 5% 増えます（ドミナントモーション・弱進行・パッシング・ディミニッシュなどの局所的な技は 2%）', level: '技に使われた難しい駒（Lv.2〜5）のボーナス', sensecap: 'ジャッジの加点は +320・減点は −160 までです' };
    for (const x of listExtras(result)) {
      list.append(h('li', { class: 'extra', dataset: { key: x.key }, title: EXTRA_TITLE[x.key] || (x.key === 'variety' ? '' : '') },
        h('div', { class: 'nm' }, x.label),
        h('div', { class: 'pt' }, signed(x.points))));
    }
    // 技にならなかったつながり（オリジナルの動き）
    const un = result.unclaimed.slice(0, 3);
    if (un.length) {
      clear(e.orig).append(h('b', {}, 'オリジナル'), ...plainNodes(' 技にならなかったつながりです（点には入りません）'), h('br'),
        ...un.flatMap((u) => [`${u.from} → ${u.to}`, h('span', { style: { color: 'var(--faint)' } }, `（${u.tags.join('・')}）`), h('br')]));
      e.orig.classList.remove('hidden');
    } else e.orig.classList.add('hidden');
  }

  setCollection(items) {
    const box = clear(this.el.collection);
    for (const it of items) box.append(h('div', { class: `col-dot${it.found ? ' found' : ''}`, style: { '--c': it.color }, title: `${it.sub && it.kind !== 'oudou' ? it.sub : it.name}${it.found ? '' : '（まだ）'}` }, String(it.no)));
    this.el.collectionCount.textContent = `${items.filter((i) => i.found).length} / ${items.length}`;
    $('#side').classList.toggle('no-found', !items.some((i) => i.found));                                // 図鑑は、1つ見つけてから出す（空の四角を27個並べない。2026-12-29）
  }

  // ---------- スタンプ・通知 ----------
  // 出ている帯を、すぐに（0.15秒で）引っこめる
  _leaveStamp() {
    this._stampKey = null;
    for (const el of this.el.stamp.children) { el.classList.add('gone'); setTimeout(() => el.remove(), 170); }
  }
  showStamp(ins, first) {
    const layer = this.el.stamp;
    while (layer.children.length >= 1) layer.removeChild(layer.firstChild);       // 新しい技のスタンプが、前のを置き換える
    const sub = shortSub(ins), title = shortTitle(ins);
    const born = performance.now();
    const el = h('div', { class: 'stamp', style: { '--c': ins.color }, title: 'クリックで、この技の詳しい説明', onclick: () => { if (performance.now() - born >= STAMP_CLICK_GUARD_MS) this.openDetail(ins); } },
      first ? h('div', { class: 'kicker' }, '初めて') : null,
      h('div', { class: `name${[...title].length >= 9 ? ' long' : ''}` }, title),
      h('div', { class: 'meta' }, sub ? h('span', { class: 'sub var' }, sub) : null,
        h('span', { class: 'pts' }, `+${ins.total}`), ins.comboMult > 1 ? h('span', { class: 'sub' }, `コンボ ×${ins.comboMult}`) : null));
    layer.append(el); this._stampKey = instanceKey(ins);
    setTimeout(() => el.remove(), 3000);
    this.setWhy(ins);
  }

  // 「？」のスタンプ（小節の頭の Ⅴ）。技のスタンプより、地味に・小さく出す
  showOddity(o) {
    const layer = this.el.stamp;
    while (layer.children.length >= 1) layer.removeChild(layer.firstChild);
    const born = performance.now();
    const el = h('div', { class: 'stamp warn', style: { '--c': o.color }, title: 'クリックで「？」の説明', onclick: () => { if (performance.now() - born >= STAMP_CLICK_GUARD_MS) this.openDetail(o); } },
      h('div', { class: 'name' }, '？'),
      h('div', { class: 'meta' }, h('span', { class: 'sub' }, `${o.startPos + 1}番の ${o.chords[0]}（冒頭のドミナント）`), h('span', { class: 'pts neg' }, signed(o.total))));
    layer.append(el); this._stampKey = instanceKey(o);
    setTimeout(() => el.remove(), 3000);
    this.setWhy(o);
  }

  clearStamps() { this._stampKey = null; this.el.stamp.replaceChildren(); }

  // 最後に決まった技の「なぜ」を、右の列に残す（盤からその技がなくなったら、消す）
  openDetail(ins) { if (this.onOpenDetail) this.onOpenDetail(ins); }

  setWhy(ins) {
    const e = this.el;
    this._whyKey = ins ? instanceKey(ins) : null;
    this._whyIns = ins || null;
    e.why.classList.toggle('hidden', !ins);
    if (!ins) return;
    e.whyMore.classList.toggle('hidden', !(ins.warn || TRICKS[ins.kind]));             // 技（と「？」）だけ、詳しい説明がある（ジャッジの講評・メロディには、ない）
    const sub = trickSub(ins);
    e.why.style.setProperty('--c', ins.color);
    clear(e.whyName).append(trickTitle(ins), sub ? h('span', { class: 'nb' }, `（${sub}）`) : '');
    richInto(e.whyText, whyShort(ins));                                              // 理由・メロディの聞こえ方の説明にも、用語の青い下線
    e.why.style.animation = 'none'; void e.why.offsetWidth; e.why.style.animation = '';     // 新しい技のたびに、すべり込ませる
  }

  // メロディの帯の、1つのステップ（列）をクリックしたとき: そのステップの、聞こえ方の理由を、「理由」の欄に出す
  showMelodyStep(stepResult) { if (stepResult) { this.setWhy(melodyStepWhy(stepResult)); this.revealWhy(); } }

  // 「理由」の欄が、右の列の、見えていないところにあるとき（技の一覧が長いとき）は、見えるところまで、スクロールする
  revealWhy() { requestAnimationFrame(() => { try { this.el.why.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 何もしない */ } }); }

  // action: { label, onClick } = 知らせの中の、押せるボタン（「元に戻す」など）。ボタンつきは、読んで押せるように、長めに出す（ms）
  toast(text, { action = null, ms = action ? 7000 : 3000 } = {}) {
    const el = h('div', { class: `toast${action ? ' has-action' : ''}`, style: action ? { animationDuration: `${ms}ms` } : {} }, action ? h('span', {}, text) : text,
      action ? h('button', { type: 'button', onclick: () => { el.remove(); action.onClick(); } }, action.label) : null);
    const box = this.el.toasts, max = isPhone() ? 2 : 4;            // 知らせが重なって、盤をおおわないように、スマホでは、2つまで（古いものから消す）
    while (box.children.length >= max) box.firstChild.remove();
    box.append(el);
    setTimeout(() => el.remove(), ms + 100);
    return el;                                                   // 用がすんだら、呼んだ側が、先に消せる
  }

  clearToasts() { this.el.toasts.replaceChildren(); }                // 画面を切りかえるとき: 前の画面の知らせを残さない

  setBpm(bpm) { this.el.bpm.textContent = String(bpm); }
  setTimerVisible(on) { this.el.timer.classList.toggle('hidden', !on); }
  setTimer(left) { this.el.timerNum.textContent = String(left); this.el.timer.classList.toggle('low', left <= 10); }
  setToggle(btnId, on, labelId) { const b = $(btnId); b.classList.toggle('on', !!on); if (labelId) $(labelId).textContent = on ? 'ON' : 'OFF'; }
}

export { TRICKS };
