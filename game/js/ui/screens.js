// 画面の切り替え（起動・タイトル・ステージ選択・メニュー・結果）。
import { $, $$, h, clear } from './dom.js';
import { trickTitle, trickSub, whyShort } from './hud.js';
import { richNodes, seenSet } from './richtext.js';

const NAMES = ['splash', 'title', 'stages', 'hud', 'pause', 'presets', 'studio', 'chordlab', 'trickdetail', 'libimport', 'howto', 'slides', 'theory', 'result', 'study'];

export class Screens {
  constructor() {
    this.current = 'splash';                  // いちばん上に見えている画面（重ねた画面があれば、それ）
    this.base = 'splash';                     // 土台の画面（タイトル・ステージ選択・HUD など）
    this.overlay = null;                      // 重ねた画面（メニュー・結果・編集画面・取り込みなど）
    this.onOverlay = null;                    // 上に重ねる画面（メニュー・結果・編集画面など）が出るとき、呼ぶ（app.js が、スマホのシートを閉じるのに使う）
  }

  // name: 表示する主な画面。overlay: その上に重ねる画面（例: HUD の上に、メニューや結果）
  show(name, overlay = null) {
    for (const n of NAMES) $(`#${n}`).classList.add('hidden');
    $(`#${name}`).classList.remove('hidden');
    if (overlay) $(`#${overlay}`).classList.remove('hidden');
    this.base = name;
    this.overlay = overlay;
    this.current = overlay || name;
    this.sync();
    if (overlay && this.onOverlay) this.onOverlay(overlay);
  }

  // 重ねた画面を閉じる。土台の画面にもどる
  hide(name) {
    $(`#${name}`).classList.add('hidden');
    if (this.overlay === name) { this.overlay = null; this.current = this.base; this.sync(); }
  }

  // CSS が、いまの画面で、見せるもの・隠すものを決められるように、body に書く。
  //   data-screen = 土台の画面（重ねた画面を開いても閉じても、変わらない。例: タイトルの背景では、技のスタンプを出さない）
  //   data-overlay = 重ねた画面（なければ、空）
  sync() {
    document.body.dataset.screen = this.base;
    document.body.dataset.overlay = this.overlay || '';
  }

  // ステージ選択のカード
  buildStageGrid(stages, specials, game, onPick) {
    const grid = clear($('#stage-grid'));
    const nextLocked = stages.findIndex((s, i) => !game.isUnlocked(stages, i));               // まだ開いていないうちの、最初の1つにだけ、開き方を書く（全部の行に同じ文があると、うるさい。2026-12-28）
    stages.forEach((s, i) => {
      const unlocked = game.isUnlocked(stages, i);
      const rec = game.save.cleared[s.id];
      const card = h('button', { class: `stage-card${unlocked ? '' : ' locked'}${rec ? ' cleared' : ''}`, style: { '--c': s.color || '#6c7a96' }, onclick: () => { if (unlocked) onPick(s, 'tutorial'); } },
        h('span', { class: 'no' }, `ステージ ${s.no}`),
        h('span', { class: 'ttl' }, s.title),
        h('span', { class: 'sub' }, s.sub),
        h('span', { class: 'st' }, !unlocked ? (i === nextLocked ? '1つ前をクリアすると開きます' : '') : rec ? `クリア ・ ベスト ${rec.best}` : 'まだ'));
      grid.append(card);
    });
    for (const sp of specials) {
      if (sp.mode === 'melody-menu') {                              // 「メロディにコードをつける」の、入り口（メロディを選ぶ画面へ）
        const done = Object.keys(game.save.melody || {}).length;
        grid.append(h('button', { class: 'stage-card special', dataset: { stage: 'melody-menu' }, style: { '--c': '#6fb7d9' }, onclick: () => onPick(null, 'melody-menu') },
          h('span', { class: 'no' }, 'メロディ'), h('span', { class: 'ttl' }, 'メロディーにコードをつける'), h('span', { class: 'sub' }, '流れるメロディーに和音を合わせる'),
          h('span', { class: 'st' }, done ? `${done}つ 挑戦済み` : 'メロディを選ぶ')));
        continue;
      }
      const bestKey = sp.mode === 'challenge' ? game.save.best.challenge : game.save.best.free;
      grid.append(h('button', { class: 'stage-card special', style: { '--c': sp.mode === 'challenge' ? '#e2573c' : '#86c79a' }, onclick: () => onPick(sp.stage, sp.mode) },
        h('span', { class: 'no' }, sp.mode === 'challenge' ? '90秒' : '自由'),
        h('span', { class: 'ttl' }, sp.stage.title),
        h('span', { class: 'sub' }, sp.stage.sub),
        h('span', { class: 'st' }, bestKey ? `ベスト ${bestKey}` : 'すぐに遊べる')));
    }
  }

  // チャレンジステージのカード（「チャレンジステージ」の画面）。ステージ選択と同じ見た目。前のステージをクリア（提出）すると開く。星・ベストも出す
  buildTrialGrid(stages, game, onPick) {
    const grid = clear($('#stage-grid'));
    const nextLocked = stages.findIndex((s, i) => !game.isTrialUnlocked(stages, i));
    stages.forEach((s, i) => {
      const unlocked = game.isTrialUnlocked(stages, i);
      const rec = (game.save.trial || {})[s.id];
      const stars = rec ? '★'.repeat(rec.stars || 0) + '☆'.repeat(3 - (rec.stars || 0)) : '';
      grid.append(h('button', { class: `stage-card trial${unlocked ? '' : ' locked'}${rec ? ' cleared' : ''}`, dataset: { stage: s.id }, style: { '--c': s.color || '#6c7a96' }, onclick: () => { if (unlocked) onPick(s); } },
        h('span', { class: 'no' }, `チャレンジ ${s.no}`),
        h('span', { class: 'ttl' }, s.title),
        h('span', { class: 'sub' }, s.sub),
        h('span', { class: 'st' }, !unlocked ? (i === nextLocked ? '1つ前をクリアすると開きます' : '') : rec ? `${stars}  ベスト ${rec.best}（ノルマ ${s.norm}）` : `ノルマ ${s.norm}点`)));
    });
  }

  // メロディのステージのカード（「メロディーにコードをつける」の画面）。ステージ選択と同じ見た目。記録（最高得点・星）も出す
  buildMelodyGrid(melodies, game, onPick) {
    const grid = clear($('#stage-grid'));
    melodies.forEach((m) => {
      const rec = (game.save.melody || {})[m.id];
      const stars = rec ? '★'.repeat(rec.stars || 0) + '☆'.repeat(3 - (rec.stars || 0)) : '';
      grid.append(h('button', { class: `stage-card melody${rec ? ' cleared' : ''}`, dataset: { stage: m.id }, style: { '--c': m.color }, onclick: () => onPick(m) },
        h('span', { class: 'no' }, `メロディ ${m.no}`),
        h('span', { class: 'ttl' }, m.title),
        h('span', { class: 'sub' }, m.sub),
        h('span', { class: 'st' }, rec ? `${stars}  ベスト ${rec.best}（相性 ${Math.round((rec.match || 0) * 100)}%）` : 'まだ')));
    });
  }

  // 結果
  // taught: そのステージで学んだ技（種類の集まり）。一覧では、名前と点だけ（説明は、上の文にある）
  showResult({ kicker, title, stars = null, score = null, scoreNote = '', paragraphs = [], extras = [], tricks = [], taught = null, buttons = [] }) {
    $('#result-kicker').textContent = kicker;
    $('#result-title').textContent = title;
    const st = $('#result-stars');
    if (stars === null) st.classList.add('hidden');
    else { st.classList.remove('hidden'); st.innerHTML = [0, 1, 2].map((i) => (i < stars ? '<b>★</b>' : '☆')).join(''); }
    const sc = $('#result-score');
    if (score === null) sc.classList.add('hidden'); else { sc.classList.remove('hidden'); sc.innerHTML = `${score}<small>${scoreNote}</small>`; }
    const body = clear($('#result-body'));
    const seen = seenSet();
    for (const p of paragraphs) body.append(h('p', {}, ...richNodes(p, seen)));         // 用語は、青い下線（タップで説明。この画面で、最初の1回だけ）
    for (const x of extras) body.append(x);                     // 追加の部品（メロディの、ステップごとの結果の表など）
    const box = clear($('#result-tricks'));
    const told = new Set();                                                       // 同じ技・同じ形の説明は、1回だけ（2026-12-30。強進行が3つ決まると、同じ文が3回並んでいた）
    for (const ins of tricks) {
      const sub = trickSub(ins), key = `${ins.kind}|${ins.variant || ''}|${ins.sub || ''}`, skip = (taught && taught.has(ins.kind)) || told.has(key);
      told.add(key);
      box.append(h('div', { class: 'rt', style: { '--c': ins.color } }, h('b', {}, `${trickTitle(ins)}`, sub ? h('small', {}, sub) : null, h('small', { class: 'pt' }, `+${ins.total}`)), h('span', { class: 'ch' }, ins.chords.join(' → ')), skip ? null : h('span', {}, ...richNodes(whyShort(ins), seen))));
    }
    const btns = clear($('#result-btns'));
    btns.dataset.n = String(buttons.length);                                       // 4つのときは、2つずつ並べる（css）
    for (const b of buttons) btns.append(h('button', { class: b.primary ? 'primary' : b.accent ? 'accent' : '', onclick: () => { if (this.overlay === 'result') b.onClick(); } }, b.label));         // 結果の画面が見えているときだけ、効く（閉じたあとの、古いボタンで、状態がこわれないように）
    this.show('hud', 'result');
    const card = $('#result .card'); if (card) card.scrollTop = 0;                 // いつも、いちばん上から（2026-12-28。前の結果で下へ動かした位置が残って、見出しがかくれたまま開いていた）
  }
}
