// 使い方の画面（操作と機能の説明）。タイトルの「使い方」・上のバーの「？」・? キーで開く。
//   文字だけの説明（ガイド）のかわりに、絵（動く図）で見せる。ページごとに、図 + 短い文。◀ ▶・矢印キーで進む。Esc で閉じる。
//   図は、HTML と CSS だけ（画像ファイルなし）。色は、ゲームの駒の色（トニック = 黄・サブドミナント = 青・ドミナント = 赤）。動きは、css/howto.css。
//   画面の部品だけ。開く・閉じるときの状態は、呼ぶ側（app.js）が決める（取り込みの画面と同じやり方）。
import { h, clear } from './dom.js';
import { buildArt, chip, pieceCard } from './slideart.js';
import { richNodes } from './richtext.js';
import { FIGURE_INFO } from '../core/figuremap.js';
import { pieceEl } from './piece.js';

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
const art = (...kids) => h('div', { class: 'ht-art' }, ...kids);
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
    h('div', { class: 'tx' }, h('b', {}, f.feel), h('small', {}, f.name), f.ex.length ? null : h('small', { class: 'nx' }, 'aug など（自作コード）')));
}));

// ---- ページ ----
//   title: 見出し / lead: 1行の説明 / art: 図を作る関数 / notes: 短い説明（3つまで）
export const HOWTO_PAGES = [
  {
    id: 'intro', title: 'コードをならべて、技にする',
    lead: '下の駒（コード）を、上の8つの場所にならべます。つながりが「技」になると、点が入ります。',
    art: () => art(
      board({ 1: ['Ⅱm7', 'SD'], 2: ['Ⅴ7', 'D'], 3: ['ⅠM7', 'T'], 4: ['Ⅵm7', 'T'] }, { extra: [h('div', { class: 'ht-brace', style: { '--from': 1, '--span': 3 } }, tag('ツーファイブワン +460', 'trick')), h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('偽終止 +173', 'trick'))] }),
      row(tag('得点 750', 'num'), tag('COMBO ×1.15', 'num'), tag('種類 2', 'num')),                      // 数字は、実際の判定の結果（Ⅱm7 Ⅴ7 ⅠM7 Ⅵm7）。2026-12-01 夜に、実際の判定とそろえた
      tray([['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ7', 'D'], ['Ⅵm', 'T'], ['Ⅱm7', 'SD'], ['ⅠM7', 'T']])),
    notes: ['ならべた駒は、1番から8番まで、くり返し演奏されます。', '技が決まるたびに、得点とコンボがふえます。', '決まった技は、右の「図鑑」に集まります。'],
  },
  {
    id: 'names', title: 'コードの名前の読み方',
    lead: '駒の名前は、2つあります。上のローマ数字は「度数」・下のアルファベットは「コードの名前」です。',
    art: () => art(
      buildArt({ kind: 'scale', hi: [1, 4, 5, 6] }),
      row(...[['Ⅰ', 'C', 'T'], ['Ⅳ', 'F', 'SD'], ['Ⅴ', 'G', 'D'], ['Ⅵm', 'Am', 'T']].map(([a, b, fn]) => pc2(a, b, fn))),
      row(tag('上のローマ数字 = 度数'), tag('下のアルファベット = コードの名前（Key = C）'))),
    notes: ['上のローマ数字（度数）: キーのスケールの何番目の音を、コードの土台（ルート）にするか。キーが C なら Ⅰ = C・Ⅱ = D・Ⅲ = E・Ⅳ = F・Ⅴ = G・Ⅵ = A・Ⅶ = B。♭がつくと、半音下です（♭Ⅵ = A♭）。',
      '下のアルファベット（コードの名前）: いまのキー（C）での名前です。キーが変わると、アルファベットだけ変わって、ローマ数字は変わりません。曲の「形」は、ローマ数字で見ます。',
      'コードの種類と、性格: Ⅰ = 安定・すっきり（ⅠM7 も、同じ仲間）・m = 暗い（マイナー）・7 = 緊張する（セブンス）・M7 = おしゃれで浮遊感のある（メジャーセブンス。Ⅰ の人型の「安定・すっきり」とは、別の色づけ）・sus4 = 宙ぶらりん・dim = 不安定・aug = ふわふわ・♭5 = 5度の音が半音下。',
      '青い下線の言葉は、タップすると、用語の説明が出ます（どこかをタップすると消えます）。'],
  },
  {
    id: 'poses', title: '駒の人型（ポーズ）の意味',
    lead: '駒の上の白い人型は、そのコードの「性格」を、ポーズで表しています。色は「働き」です（黄 = 安定・青 = 広がり・赤 = 緊張・紫 = 色づけ）。',
    art: (ctx) => art(poseGrid(ctx)),
    notes: ['ポーズの言葉は、聴いたときの感じの目安です。同じコードでも、前後のつながりで聞こえ方は変わります。',
      'Ⅵm 系は「考える人」。Ⅴ7 のあとに置くと、Ⅰ に行くと思わせて外す『偽終止』になります。',
      'ゲームの中の人型も、同じポーズです。迷ったら、このページで、確かめてください。'],
  },
  {
    id: 'place', title: '駒をおく',
    lead: '置きかたは3つ。やりやすいものを使ってください。',
    art: () => art(
      h('div', { class: 'ht-stage' },
        board({ 1: ['Ⅰ', 'T'], 2: 'target' }),
        h('div', { class: 'ht-gap' }),
        tray([['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ7', 'D'], ['Ⅵm', 'T'], ['Ⅱm7', 'SD']]),
        h('div', { class: 'ht-fly' }, card('Ⅴ7', 'D'))),
      row(tag('① ドラッグ'), tag('② 押す → 押す'), tag('③ ダブルクリック'))),
    notes: ['① 駒をつかんで、場所までドラッグして、はなします。', '② 駒を押して、置きたい場所を押します（スマホはこちらが楽です）。', '③ 下の駒をダブルクリック（2回タップ）すると、盤のいちばん右の駒の、つぎの場所に置かれます。置いた駒は、持ち上げて動かす・盤の外に出すと、はずれます。'],
  },
  {
    id: 'rest', title: '「→」と、休み',
    lead: '「→」は、前と同じ和音を、もう一度鳴らします。空きの場所は、休みです。',
    art: () => art(
      board({ 1: ['Ⅰ', 'T'], 2: ['→', 'R'], 3: 'rest', 4: ['Ⅳ', 'SD'] }, { cols: 4 }),
      h('div', { class: 'ht-wave' }, h('span', { class: 'long' }, 'Ⅰ を2回（2マス）'), h('span', { class: 'gap' }, '休み'), h('span', { class: 'one' }, 'Ⅳ'))),
    notes: ['「→」の駒は、すぐ左と同じ和音を、つぎのマスで、もう一度鳴らします（同じ和音が続きます）。', '空きの場所は、和音が鳴らない休み。ドラムは、そのまま鳴ります。空きのすぐあとの「→」も、休みです。', '同じ駒を2つ続けても、「→」と同じ扱いで、点は同じです。'],
  },
  {
    id: 'play', title: '演奏と、ループ',
    lead: 'スペースキーで、演奏のオン・オフ。1番から8番まで進んで、また1番にもどります。',
    art: () => art(
      board({ 1: ['Ⅰ', 'T'], 2: ['Ⅵm', 'T'], 3: ['Ⅳ', 'SD'], 4: ['Ⅴ7', 'D'], 5: ['Ⅰ', 'T'], 6: ['Ⅵm', 'T'], 7: ['Ⅳ', 'SD'], 8: ['Ⅴ7', 'D'] }, { run: true }),
      h('div', { class: 'ht-loop' }, h('span', {}, '8番のあとは、1番へ（ループ）')),
      row(tag('スペース = 演奏', 'num'), tag('BPM 120', 'num'), tag('1マス = 2拍', 'num')),
      seekArt()),
    notes: ['上のバーの下の「シークバー」は、演奏といっしょに動きます。つかんで左へ動かすと巻き戻し・右へ動かすと早送りです。動かしているあいだは、巻き戻しの音が鳴ります。はなすと、そこから続きます。演奏を止めているときも動かせて、演奏ボタンを押すと、その位置から始まります。', '上の「− ＋」で、速さ（BPM）を変えられます。8番から1番へのつながり（ループのつなぎ目）も、技になります。', 'チュートリアルは、駒が4つ以内なら、4マスでループします。'],
  },
  {
    id: 'trick', title: '技と、得点',
    lead: '名前のついたつながりが「技」。ならべるほど、組み合わせるほど、点がふえます。',
    art: () => art(
      board({ 1: ['Ⅵm', 'T'], 2: ['Ⅳ', 'SD'], 3: ['Ⅴ7', 'D'], 4: ['Ⅰ', 'T'] }, { extra: [
        h('div', { class: 'ht-brace', style: { '--from': 1, '--span': 3 } }, tag('小室進行 +276', 'trick')),
        h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('Ⅴ-Ⅰ終止 +115', 'trick')),
        h('div', { class: 'ht-brace', style: { '--from': 3, '--span': 2 } }, tag('強進行 +115', 'trick'))] }),            // 数字は、実際の判定の結果（Ⅵm Ⅳ Ⅴ7 Ⅰ。どれも ×1.15。Ⅴ-Ⅰ終止の中の強進行も、重ねて数える。2026-12-02）。2026-12-01 夜に直した（以前は、Ⅳ → Ⅴ7 を、ドミナントモーションとしていた = 誤り。Ⅳ → Ⅴ7 は、全音上がるので、強進行ではない）
      row(tag('技がつながる = COMBO ×1.15', 'num'), tag('種類がふえる = ボーナス', 'num'))),
    notes: ['盤の上の技の名前・右の「技」の一覧を押すと、くわしい説明と、その進行が使われている曲が出ます。', '同じ技のくり返しは、点が下がります。ちがう技をつなぐと、コンボと種類で、点がふえます。', '名前のつかないつながりも、耳に馴染むものは加点、進行感のないものは減点（ジャッジ）。'],
  },
  {
    id: 'hint', title: 'ヒント',
    lead: '次に置く場所に、候補の札が出ます。札を押すと、その駒が置かれます。',
    art: () => art(
      h('div', { class: 'ht-stage ghosts' },
        board({ 1: ['Ⅰ', 'T'], 2: ['Ⅵm', 'T'], 3: ['Ⅳ', 'SD'], 4: 'target' }),
        h('div', { class: 'ht-ghosts' },
          h('div', { class: 'g2' }, h('span', { class: 'ht-ghost' }, 'Ⅱm7'), h('span', { class: 'ht-ghost' }, 'Ⅳm7'), h('em', {}, '発展')),
          h('div', { class: 'g1' }, h('span', { class: 'ht-ghost on' }, 'Ⅰ'), h('span', { class: 'ht-ghost on' }, 'Ⅴ7'), h('em', {}, 'おすすめ'))))),
    notes: ['「ヒント」ボタン（H キー）で、オン・オフ。', '濃い札は、おすすめ（技が決まる・いつもの流れ）。うすい札は、発展（変わった続き。新しい発見）。', '下の駒にも、「おすすめ」「発展」の印が出ます。駒にマウスを乗せると、理由が見られます。'],
  },
  {
    id: 'split', title: '1つの場所を、前半と後半に',
    lead: '駒のある場所の、左がわ・右がわに別の駒を重ねると、1拍ずつの2つのコードになります。',
    art: () => art(
      h('div', { class: 'ht-split' },
        h('div', { class: 'ht-bigcell' }, pc('Ⅱm7', 'SD'), pc('Ⅴ7', 'D'), h('em', { class: 'a' }, '前半 1拍'), h('em', { class: 'b' }, '後半 1拍')),
        h('div', { class: 'ht-zones' },
          h('div', { class: 'z l' }, h('b', {}, '左がわ'), h('span', {}, '前半に')),
          h('div', { class: 'z m' }, h('b', {}, 'まん中'), h('span', {}, '置きかえ')),
          h('div', { class: 'z r' }, h('b', {}, '右がわ'), h('span', {}, '後半に'))))),
    notes: ['はずすときは、はずしたい側の駒を、持ち上げます。', 'フリープレイ・タイムアタック・チャレンジステージで使えます（実機の盤では、使えません）。', '分けたこと自体は、採点されません。技の判定は、前半・後半を、それぞれ1つのコードとして見ます。'],
  },
  {
    id: 'tray', title: '下の駒と、自作コード',
    lead: '駒は、むずかしさ（Lv.）の順にならんでいます。自分のコードも作れます。',
    art: () => art(
      h('div', { class: 'ht-lv' },
        ...[['Lv.1', [['Ⅰ', 'T'], ['Ⅳ', 'SD'], ['Ⅴ', 'D'], ['Ⅵm', 'T']]], ['Lv.2', [['ⅠM7', 'T'], ['Ⅱm', 'SD'], ['Ⅴ7', 'D']]], ['Lv.3', [['Ⅱm7', 'SD'], ['Ⅲ7', 'D']]], ['…', []]].map(([lv, ps]) => h('div', { class: 'col' }, h('b', {}, lv), ...ps.map(([n, fn]) => card(n, fn)))),
        h('div', { class: 'col mine' }, h('b', {}, '自作'), h('span', { class: 'ht-plus' }, '＋'))),
      h('div', { class: 'ht-roll' }, ...[[6, 4, 1], [6, 3, 0], [6, 2, 0], [6, 1, 0], [52, 3, 1], [52, 2, 0], [52, 1, 0], [52, 0, 0]].map(([x, r, root]) => h('i', { class: root ? 'root' : '', style: { '--x': x, '--r': r } })), h('span', {}, '音を置いて、コードを作る'))),
    notes: ['「＋」か、駒を右クリック（スマホは長押し）で、コードの編集画面が開きます（フリープレイ）。', '自作したコードも、技・ジャッジ・ヒントの対象になります。', 'コードの難しさの加点は、技に使った駒にだけ、つきます。'],
  },
  {
    id: 'bar', title: '上のバーの道具',
    lead: '音・プリセット・メロディは、上のバーから。',
    art: () => art(
      h('div', { class: 'ht-bar' }, tag('ヒント ON', 'on'), tag('☆ プリセット'), tag('♪ メロディ'), tag('♪ ピアノ ▾', 'on'), tag('音 50%')),
      h('div', { class: 'ht-menu' },
        ...[['音色', 'ピアノ'], ['ビート', '8ビート'], ['バッキング', 'ロング'], ['和音のつなぎ方', 'スムーズ（中）']].map(([k, v]) => h('div', { class: 'r' }, h('em', {}, k), h('b', {}, '◀  ', v, '  ▶'))))),
    notes: ['♪（音色）: 音色・ビート・バッキング・和音のつなぎ方を選びます。スムーズにすると、前の和音から、音の動きが少なくなるようにつなぎます。', '音: 全体・ドラム・バッキングの音量とミュート（M キー）。☆ プリセット: 気に入った進行の保存と呼び出し。', '♪ メロディ: メロディを自動でつけたり、書いたりできます（フリープレイ）。'],
  },
  {
    id: 'modes', title: 'あそびかた',
    lead: 'タイトルから、遊びかたを選びます。',
    art: () => art(
      h('div', { class: 'ht-modes' },
        ...[['知る', '音楽理論の基礎', '音の名前から、コード進行まで'], ['学ぶ', 'チュートリアル', '技をひとつずつ'], ['選ぶ', 'チュートリアルを選ぶ', '好きな技から練習'], ['合わせる', 'メロディーにコードをつける', 'メロディに和音を'], ['挑む', 'チャレンジステージ', '条件を守って、ノルマへ'], ['遊ぶ', 'フリープレイ', '全部の駒で自由に'], ['競う', 'タイムアタック', '90秒で高得点']].map(([a, b, c]) => h('div', { class: 'm' }, h('b', {}, a), h('span', {}, b, h('em', {}, c)))))),
    notes: ['はじめてなら、「知る」（音楽理論の基礎）で基礎を学んでから、「学ぶ」（チュートリアル）へ。技の見つけかたを、ひとつずつ覚えられます。', '実機（駒を読み取る盤）をつなぐと、本物の駒を置いて遊べます（パソコンで、ブリッジを動かしているとき）。', 'この説明は、いつでも、タイトルの「使い方」か、上のバーの「？」から見られます。'],
  },
];

export class HowTo {
  constructor({ root, onOpen = () => {}, onClose = () => {}, canOpen = () => true, pages = HOWTO_PAGES, getContext = () => ({}) }) {
    Object.assign(this, { root, onOpen, onClose, canOpen, pages, getContext });
    this.isOpen = false;
    this.index = 0;
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });          // 外側（暗いところ）をクリックしても、閉じる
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
    const card = h('div', { class: 'card ht-card', role: 'dialog', 'aria-label': '使い方', dataset: { page: p.id } },
      h('div', { class: 'ht-head' }, h('b', {}, '使い方'), h('h3', {}, p.title), h('span', { class: 'ht-count' }, `${this.index + 1} / ${this.pages.length}`),
        h('button', { class: 'chip', id: 'ht-close', onclick: () => this.close() }, '閉じる')),
      h('div', { class: 'ht-body' },
        h('p', { class: 'ht-lead' }, ...richNodes(p.lead)),                          // 用語は、青い下線（タップで説明）。全部の出現（richtext.js の LINK_ALL）
        p.art(ctx),
        h('ul', { class: 'ht-notes' }, ...p.notes.map((n) => h('li', {}, ...richNodes(n))))),
      h('div', { class: 'ht-foot' },
        h('button', { class: 'chip', id: 'ht-prev', disabled: this.index === 0, onclick: () => this.go(this.index - 1) }, '◀ まえ'),
        h('div', { class: 'ht-dots' }, ...this.pages.map((q, k) => h('button', { class: `ht-dot${k === this.index ? ' on' : ''}`, 'aria-label': `${k + 1}ページ: ${q.title}`, onclick: () => this.go(k) }))),
        h('button', { class: `chip${last ? ' primary' : ''}`, id: 'ht-next', onclick: () => (last ? this.close() : this.go(this.index + 1)) }, last ? '閉じる' : 'つぎ ▶')));
    clear(this.root).append(card);
    const body = card.querySelector('.ht-body'); if (body) body.scrollTop = 0;
  }
}
