// 使い方の画面（操作と機能の説明）。タイトルの「使い方」・上のバーの「？」・? キーで開く。
//   文字だけの説明（ガイド）のかわりに、絵（動く図）で見せる。ページごとに、図 + 短い文。◀ ▶・矢印キーで進む。Esc で閉じる。
//   図は、HTML と CSS だけ（画像ファイルなし）。色は、ゲームの駒の色（トニック = 黄・サブドミナント = 青・ドミナント = 赤）。動きは、css/howto.css。
//   画面の部品だけ。開く・閉じるときの状態は、呼ぶ側（app.js）が決める（取り込みの画面と同じやり方）。
import { h, clear, onBackdrop } from './dom.js';
import { buildArt, chip, pieceCard, pressable } from './slideart.js';
import { richNodes, plainNodes, seenSet } from './richtext.js';
import { FIGURE_INFO } from '../core/figuremap.js';
import { pieceEl } from './piece.js';
import { readingOf } from '../core/theory.js';

// ---- 図の部品 ----
// 駒: 3D の駒の絵（盤の駒と同じ見た目。2026-12-04 のご指定）。駒の表は、ページを描くときに受けとる（render の getContext）。表にない名前は、働きの色の四角
let TABLE = null, CTX = null;
const pc = (name, fn = 'T', cls = '') => {
  const c = TABLE && TABLE.byName ? TABLE.byName(name) : null;
  return c ? pieceEl(c, { symbol: '', cls: `ht-pc ${cls}` }) : h('span', { class: `ht-pc ${fn} ${cls}` }, name);
};
const cell = (n, content = null, cls = '', i = n - 1) => h('div', { class: `ht-cell ${cls}`, style: { '--i': i } }, h('i', {}, n), content);
// 8つの場所（盤）。items: { 番号(1〜): [名前, 働き] または 'target'（空きの目印）または null }
const board = (items = {}, { run = false, cols = 8, extra = [] } = {}) => h('div', { class: `ht-board${run ? ' run' : ''}`, style: { '--cols': cols } },
  ...Array.from({ length: cols }, (_, k) => {
    const it = items[k + 1];
    if (Array.isArray(it)) return cell(k + 1, pc(it[0], it[1], it[2] || ''));
    if (it === 'target') return cell(k + 1, null, 'target');
    return cell(k + 1, null, it === 'rest' ? 'rest' : 'empty');
  }), ...extra);
// 2段の駒（上 = 度数・下 = コードの名前）
const pc2 = (top, bottom, fn = 'T') => {
  const c = TABLE && TABLE.byName ? TABLE.byName(top) : null;
  return c ? pieceEl(c, { symbol: bottom, cls: 'ht-pc two' }) : h('span', { class: `ht-pc ${fn} two` }, h('b', {}, top), h('small', {}, bottom));
};
// 下の駒の列（ゲームのトレイと同じ、カードの見た目。盤の上の駒は 3D の駒の絵 = pc）
const card = (n, fn) => (CTX && CTX.table ? pieceCard(CTX, n) : pc(n, fn));
const tray = (names) => h('div', { class: 'ht-tray' }, ...names.map(([n, fn]) => card(n, fn)));
const tag = (text, cls = '') => h('span', { class: `ht-tag ${cls}` }, text);
const row = (...kids) => h('div', { class: 'ht-row' }, ...kids);
const art = (...kids) => pressable(h('div', { class: 'ht-art' }, ...kids), CTX || {});          // 図の中の駒も、押すと鳴る
// シークバーの図（演奏の位置。8つの区切り + 動く線 + 巻き戻しのしるし）
const seekArt = () => h('div', { class: 'ht-seek' },
  h('div', { class: 'ht-seek-track' }, ...Array.from({ length: 8 }, (_, i) => h('i', {}, String(i + 1))), h('span', { class: 'ht-seek-fill' }), h('span', { class: 'ht-seek-thumb' }, h('em', {}, '◀◀'))),
  h('div', { class: 'ht-seek-cap' }, 'つかんで動かす = 巻き戻し・早送り'));

// 駒の人型（ポーズ）の一覧（2026-12-03。被験者の指摘「3Dモデルのポーズが、どのイメージを表しているのか、いつでも見たい」）。
//   ctx = { icons（姿勢 → 絵の URL）, table（駒の表。例の駒の色）}。絵がまだ作られていないときは、絵なし（文字だけ）
const POSE_ORDER = ['hips', 'think', 'arabesque', 'surprise', 'armsup', 'tiptoe', 'sneak', 'cool', 'leap', 'dive', 'handstand', 'pray', 'cartwheel'];
// 例の駒（3D の駒の絵。人型は、そのポーズ）+ ひとこと。例の駒がないポーズ（aug など）は、人型の絵だけ（2026-12-05: 人型の絵と、駒の上の人型が、2つ並んでいたのをやめた）
const poseGrid = (ctx = {}) => h('div', { class: 'ht-poses' }, ...POSE_ORDER.map((pose) => {
  const f = FIGURE_INFO[pose], url = ctx.icons && ctx.icons[pose];
  return h('div', { class: 'ht-pose', dataset: { pose } },
    h('div', { class: 'ex' }, ...(f.ex.length ? f.ex.slice(0, 2).map((n) => chip(ctx, n)) : [h('span', { class: 'ic' }, url ? h('img', { src: url, alt: '', draggable: 'false' }) : null)])),
    h('div', { class: 'tx' }, h('b', {}, f.feel), h('small', {}, ...plainNodes(f.name)), f.ex.length ? null : h('small', { class: 'nx' }, 'aug など（自作コード）')));
}));

// ---- ページ ----
//   title: 見出し / lead: 1行の説明 / art: 図を作る関数 / notes: 短い説明（3つまで）
export const HOWTO_PAGES = [
  {
    id: 'intro', title: 'コードを並べて技にする',
    lead: '下の駒（コード）を上の8つの場所に並べます。つながりが「技」になると点が入ります。',
    art: () => art(
      board({ 1: ['Ⅱm7', 'SD'], 2: ['Ⅴ7', 'D'], 3: ['ⅠM7', 'T'], 4: ['Ⅵm7', 'T'] }, { extra: [h('div', { class: 'ht-brace', style: { '--from': 1, '--span': 3 } }, tag('ツーファイブワン +460', 'trick')), h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('偽終止 +173', 'trick'))] }),
      row(tag('得点 750', 'num'), tag('コンボ ×1.15', 'num'), tag('種類 2', 'num')),                      // 数字は、実際の判定の結果（Ⅱm7 Ⅴ7 ⅠM7 Ⅵm7）。2026-12-01 夜に、実際の判定とそろえた
      tray([['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ7', 'D'], ['Ⅵm', 'T'], ['Ⅱm7', 'SD'], ['ⅠM7', 'T']])),
    notes: ['並べた駒は1番から8番までくり返し演奏されます。', '決まった技は右の「図鑑」に集まります。'],
  },
  {
    id: 'names', title: 'コードの名前の読み方',
    lead: '駒の名前は2つあります。上のローマ数字が「度数」、下のアルファベットが「コードの名前」です。',
    art: () => art(
      buildArt({ kind: 'scale', hi: [1, 4, 5, 6] }),
      h('div', { class: 'ht-row ht-reads' }, ...[['Ⅰ', 'C', 'T'], ['Ⅳ', 'F', 'SD'], ['Ⅴ7', 'G7', 'D'], ['Ⅵm', 'Am', 'T']].map(([a, b, fn]) => h('div', { class: 'ht-read' }, pc2(a, b, fn), h('small', {}, readingOf(a)), h('small', {}, readingOf(b)))))),
    notes: ['度数は、スケールの何番目の音を土台（ルート）にしたコードかを表します。キーが変わっても、ローマ数字は変わりません。',
      '後ろの記号で性格が変わります。m = 暗い・7 = 緊張する・M7（メジャーセブンス）= 浮遊感がある・sus4 = 宙ぶらりん・dim = 不安定。♭ がつくと半音下です。',
      '青い下線の言葉を押すと、説明が出ます。下の駒の読み方は、マウスを乗せる（スマホは長押しする）と出ます。'],
  },
  {
    id: 'poses', title: '駒の人型（ポーズ）の意味',
    lead: '駒の上の白い人型は、そのコードの「性格」をポーズで表しています。色は「働き」です（黄 = 安定・青 = 広がり・赤 = 緊張・紫 = 色づけ）。',
    art: (ctx) => art(poseGrid(ctx)),
    notes: ['ポーズの言葉は、聴いたときの感じの目安です。前後のつながりで聞こえ方は変わります。',
      'Ⅵm 系は「考える人」。Ⅴ7 の後に置くと、Ⅰ に行くと思わせて外す『偽終止』になります。'],
  },
  {
    id: 'place', title: '駒を置く',
    lead: '置き方は3つ。やりやすいものを使ってください。',
    art: () => art(
      h('div', { class: 'ht-stage' },
        board({ 1: ['Ⅰ', 'T'], 2: 'target' }),
        h('div', { class: 'ht-gap' }),
        tray([['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ7', 'D'], ['Ⅵm', 'T'], ['Ⅱm7', 'SD']]),
        h('div', { class: 'ht-fly' }, card('Ⅴ7', 'D')))),
    notes: ['ドラッグ: 駒をつかんで、置きたい場所まで動かします。', '押して選ぶ: 駒を押してから、置きたい場所を押します（スマホはこちらが楽です）。', 'ダブルクリック（2回タップ）: 盤の一番右の駒の次の場所に置かれます。', '置いた駒はドラッグで動かせます。盤の外に出すと外れます。'],
  },
  {
    id: 'rest', title: '「→」と休み',
    lead: '「→」は前と同じ和音をもう一度鳴らします。空きの場所は休みです。',
    art: () => art(
      board({ 1: ['Ⅰ', 'T'], 2: ['→', 'R'], 3: 'rest', 4: ['Ⅳ', 'SD'] }, { cols: 4 }),
      h('div', { class: 'ht-wave' }, h('span', { class: 'long' }, 'Ⅰ を2回（2マス）'), h('span', { class: 'gap' }, '休み'), h('span', { class: 'one' }, 'Ⅳ'))),
    notes: ['休みの間もドラムは鳴ります。空きのすぐ後の「→」も休みです。', '同じ駒を2つ続けたときも「→」と同じ扱いで、点は変わりません。'],
  },
  {
    id: 'play', title: '演奏とループ',
    lead: '「演奏」ボタン（スペースキー）でオン・オフ。1番から8番まで進んで、また1番に戻ります。',
    art: () => art(
      board({ 1: ['Ⅰ', 'T'], 2: ['Ⅵm', 'T'], 3: ['Ⅳ', 'SD'], 4: ['Ⅴ7', 'D'], 5: ['Ⅰ', 'T'], 6: ['Ⅵm', 'T'], 7: ['Ⅳ', 'SD'], 8: ['Ⅴ7', 'D'] }, { run: true }),
      h('div', { class: 'ht-loop' }, h('span', {}, '8番の後は1番へ（ループ）')),
      row(tag('スペース = 演奏', 'num'), tag('BPM 120', 'num'), tag('1マス = 2拍', 'num')),
      seekArt()),
    notes: ['上のバーの下の「シークバー」をつかんで動かすと、演奏の位置を変えられます。止めているときも動かせます。', '上の「− ＋」で速さ（BPM）を変えられます。', '8番から1番へのつながり（ループのつなぎ目）も技になります。'],
  },
  {
    id: 'trick', title: '技と得点',
    lead: '名前のついたつながりが「技」です。技を続けて決めたり、違う技を組み合わせたりすると点が増えます。',
    art: () => art(
      board({ 1: ['Ⅵm', 'T'], 2: ['Ⅳ', 'SD'], 3: ['Ⅴ7', 'D'], 4: ['Ⅰ', 'T'] }, { extra: [
        h('div', { class: 'ht-brace', style: { '--from': 1, '--span': 3 } }, tag('小室進行 +276', 'trick')),
        h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('Ⅴ-Ⅰ終止 +115', 'trick')),
        h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('強進行 +115', 'trick'))] }),            // 数字は、実際の判定の結果（Ⅵm Ⅳ Ⅴ7 Ⅰ。どれも ×1.15。Ⅴ-Ⅰ終止の中の強進行も、重ねて数える。2026-12-02）。2026-12-01 夜に直した（以前は、Ⅳ → Ⅴ7 を、ドミナントモーションとしていた = 誤り。Ⅳ → Ⅴ7 は、全音上がるので、強進行ではない）
      row(tag('技がつながる = コンボ ×1.15', 'num'), tag('種類が増える = ボーナス', 'num'))),
    notes: ['盤の上の技の名前か右の「技」の一覧を押すと、くわしい説明と使われている曲が出ます。', '同じ技をくり返すと点が下がります。違う技をつなぐと、コンボと種類で点が増えます。', '名前のつかないつながりにも加点と減点があります（ジャッジ）。'],
  },
  {
    id: 'hint', title: 'ヒント',
    lead: '次に置く場所に候補の札が出ます。札を押すとその駒が置かれます。',
    art: () => art(
      h('div', { class: 'ht-stage ghosts' },
        board({ 1: ['Ⅰ', 'T'], 2: ['Ⅵm', 'T'], 3: ['Ⅳ', 'SD'], 4: 'target' }),
        h('div', { class: 'ht-ghosts' },
          h('div', { class: 'g2' }, h('span', { class: 'ht-ghost' }, 'Ⅱm7'), h('span', { class: 'ht-ghost' }, 'Ⅳm7'), h('em', {}, '発展')),
          h('div', { class: 'g1' }, h('span', { class: 'ht-ghost on' }, 'Ⅰ'), h('span', { class: 'ht-ghost on' }, 'Ⅴ7'), h('em', {}, 'おすすめ'))))),
    notes: ['「ヒント」ボタン（H キー）でオン・オフ。', '濃い札は「おすすめ」、薄い札は「発展」（変わった続き）です。', '下の駒にも同じ印が出ます（パソコンではマウスを乗せると理由が見られます）。'],
  },
  {
    id: 'split', title: '1つの場所を前半と後半に',
    lead: '駒のある場所の左側か右側に別の駒を重ねると、1拍ずつの2つのコードになります。',
    art: () => art(
      h('div', { class: 'ht-split' },
        h('div', { class: 'ht-bigcell' }, pc('Ⅱm7', 'SD'), pc('Ⅴ7', 'D'), h('em', { class: 'a' }, '前半 1拍'), h('em', { class: 'b' }, '後半 1拍')),
        h('div', { class: 'ht-zones' },
          h('div', { class: 'z l' }, h('b', {}, '左側'), h('span', {}, '前半に')),
          h('div', { class: 'z m' }, h('b', {}, '真ん中'), h('span', {}, '置き換え')),
          h('div', { class: 'z r' }, h('b', {}, '右側'), h('span', {}, '後半に'))))),
    notes: ['外すときは外したい側の駒を盤の外へ出します。', 'フリープレイ・タイムアタック・チャレンジステージで使えます。', '技の判定は、前半と後半をそれぞれ1つのコードとして見ます。'],
  },
  {
    id: 'tray', title: '下の駒と自作コード',
    lead: '駒は難しさ（Lv.）の順に並んでいます。自分のコードも作れます。',
    art: () => art(
      h('div', { class: 'ht-lv' },
        ...[['Lv.1', [['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ', 'D']]], ['Lv.2', [['ⅠM7', 'T'], ['Ⅱm', 'SD'], ['Ⅴ7', 'D']]], ['Lv.3', [['Ⅱm7', 'SD'], ['Ⅲ7', 'D']]], ['…', []]].map(([lv, ps]) => h('div', { class: 'col' }, h('b', {}, lv), ...ps.map(([n, fn]) => card(n, fn)))),
        h('div', { class: 'col mine' }, h('b', {}, '自作'), h('span', { class: 'ht-plus' }, '＋'))),
      h('div', { class: 'ht-roll' }, ...[[4, 4, 1], [4, 3, 0], [4, 2, 0], [4, 1, 0], [37, 3, 1], [37, 2, 0], [37, 1, 0], [37, 0, 0]].map(([x, r, root]) => h('i', { class: root ? 'root' : '', style: { '--x': x, '--r': r } })), h('span', {}, '音を置いてコードを作る'))),
    notes: ['「＋」を押すか駒を右クリック（スマホは長押し）すると、コードの編集画面が開きます（フリープレイ）。', '自作したコードも技・ジャッジ・ヒントの対象になります。', '難しいコードの加点は、技に使った駒にだけつきます。'],
  },
  {
    id: 'bar', title: '上のバーの道具',
    lead: '音・プリセット・メロディは上のバーから。',
    art: () => art(
      h('div', { class: 'ht-bar' }, tag('ヒント ON', 'on'), tag('☆ プリセット'), tag('♪ メロディ'), tag('♪ ピアノ ▾', 'on'), tag('音 50%')),
      h('div', { class: 'ht-menu' },
        ...[['音色', 'ピアノ'], ['ビート', '8ビート'], ['バッキング', 'ロング'], ['和音のつなぎ方', 'スムーズ（中）']].map(([k, v]) => h('div', { class: 'r' }, h('em', {}, k), h('b', {}, '◀  ', v, '  ▶'))))),
    notes: ['♪（音色）: 音色・ビート・バッキング・和音のつなぎ方を選びます。', '音: 全体・ドラム・バッキングの音量とミュート（M キー）。', '☆ プリセット: 気に入った進行の保存と呼び出し（フリープレイ）。', '♪ メロディ: メロディを自動でつけたり、自分で書いたりできます（フリープレイ）。'],
  },
  {
    id: 'modes', title: '遊び方',
    lead: 'タイトルの画面から選びます。',
    art: () => art(
      h('div', { class: 'ht-modes' },
        ...[['知る', '音楽理論の基礎', '音の名前からコード進行まで', 'theory'], ['学ぶ', 'チュートリアル', '技を1つずつ', 'tutorial'], ['選ぶ', 'チュートリアルを選ぶ', '好きな技から練習', 'stages'], ['合わせる', 'メロディーにコードをつける', 'メロディに和音を', 'melody'], ['挑む', 'チャレンジステージ', '条件を守ってノルマへ', 'trial'], ['遊ぶ', 'フリープレイ', '全部の駒で自由に', 'free'], ['競う', 'タイムアタック', '90秒で高得点', 'challenge']]
          .map(([a, b, c, act]) => { const go = CTX && CTX.goMode; return h(go ? 'button' : 'div', { class: `m${go ? ' go' : ''}`, dataset: { act }, onclick: go ? () => go(act) : null }, h('b', {}, a), h('span', {}, b, h('em', {}, c))); }))),
    notes: ['初めてなら「知る」で基礎を学んでから「学ぶ」へ進むのがおすすめです。', 'この説明はタイトルの「使い方」か上のバーの「？」からいつでも見られます。'],
  },
];

// 「駒を置く」の図の、飛んでいく駒: 下の Ⅴ7 の札（3枚目）に重なる所から始めて、2番のマスの真ん中で終える。場所は画面の大きさで変わるので、測って、図の中の割合で入れる
function aimFly(root) {
  const fly = root.querySelector('.ht-fly'), stage = fly && fly.closest('.ht-stage'); if (!stage) return;
  const s = stage.getBoundingClientRect(), from = stage.querySelector('.ht-tray').children[2].getBoundingClientRect(), to = stage.querySelectorAll('.ht-cell')[1].getBoundingClientRect();
  if (!s.width || !s.height) return;
  const set = (k, v) => fly.style.setProperty(k, `${(v * 100).toFixed(2)}%`);
  set('--x0', (from.left - s.left) / s.width); set('--y0', (from.top - s.top) / s.height);
  set('--x1', ((to.left + to.right) / 2 - fly.offsetWidth / 2 - s.left) / s.width); set('--y1', ((to.top + to.bottom) / 2 - fly.offsetHeight / 2 - s.top) / s.height);
}

export class HowTo {
  constructor({ root, onOpen = () => {}, onClose = () => {}, canOpen = () => true, pages = HOWTO_PAGES, getContext = () => ({}) }) {
    Object.assign(this, { root, onOpen, onClose, canOpen, pages, getContext });
    this.isOpen = false;
    this.index = 0;
    onBackdrop(root, () => this.close());          // 外側（暗いところ）をクリックしても、閉じる
    window.addEventListener('resize', () => { if (this.isOpen) aimFly(this.root); });
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.key === 'Escape') { this.close(); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { this.go(this.index + 1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { this.go(this.index - 1); e.preventDefault(); }
    });
  }

  open(index = 0) {
    if (this.isOpen) { this.go(index); return; }
    if (!this.canOpen()) return;                              // ほかの画面（メニュー・編集画面・結果など）が開いているときは、開かない
    this.isOpen = true;
    this.index = Math.max(0, Math.min(this.pages.length - 1, index));
    this.root.classList.remove('hidden');
    this.render();
    this.onOpen();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.root.classList.add('hidden');
    clear(this.root);
    this.onClose();
  }

  go(i) {
    const n = Math.max(0, Math.min(this.pages.length - 1, i));
    if (n === this.index && this.root.firstChild) return;
    this.index = n;
    this.render();
  }

  render() {
    const p = this.pages[this.index], last = this.index === this.pages.length - 1;
    const ctx = this.getContext() || {};
    TABLE = ctx.table || null; CTX = ctx;
    const seen = seenSet();                                      // このページで、もう青くした用語（同じ用語は、最初の1回だけ青くする）
    const card = h('div', { class: 'card ht-card', role: 'dialog', 'aria-label': '使い方', dataset: { page: p.id } },
      h('div', { class: 'ht-head' }, h('b', {}, '使い方'), h('h3', {}, p.title), h('span', { class: 'ht-count' }, `${this.index + 1} / ${this.pages.length}`),
        h('button', { class: 'chip', id: 'ht-close', onclick: () => this.close() }, '閉じる')),
      h('div', { class: 'ht-body' },
        h('p', { class: 'ht-lead' }, ...richNodes(p.lead, seen)),                    // 用語は、青い下線（タップで説明）
        p.art(ctx),
        h('ul', { class: 'ht-notes' }, ...p.notes.map((n) => h('li', {}, ...richNodes(n, seen))))),
      h('div', { class: 'ht-foot' },
        h('button', { class: 'chip', id: 'ht-prev', disabled: this.index === 0, onclick: () => this.go(this.index - 1) }, '◀ 前へ'),
        h('div', { class: 'ht-dots' }, ...this.pages.map((q, k) => h('button', { class: `ht-dot${k === this.index ? ' on' : ''}`, 'aria-label': `${k + 1}ページ: ${q.title}`, onclick: () => this.go(k) }))),
        h('button', { class: 'chip primary', id: 'ht-next', onclick: () => (last ? this.close() : this.go(this.index + 1)) }, last ? '閉じる' : '次へ ▶')));
    clear(this.root).append(card);
    const body = card.querySelector('.ht-body'); if (body) body.scrollTop = 0;
    aimFly(card);
  }
}
