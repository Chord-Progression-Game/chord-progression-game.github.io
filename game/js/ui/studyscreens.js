// 調査モードの画面（説明・同意・質問・テスト・結果）。画面の部品だけ。何を出すかは、game/study/controller.js が決める。
//   ・1つの枠（上: 題と進み具合 / 中: 本文。スクロール / 下: ボタン）に、1ページずつ出す。スマホの縦・横でも、下のボタンは、いつも見える
//   ・テスト・質問の文は、ふつうの文字だけで出す（用語の青い下線・説明のポップアップは、使わない。答えのヒントになるため）
//   ・文は、game/study/texts.js・質問は game/study/survey.js
//   ・2026-12-22: 文だけだと入ってきにくい、というご指摘で、説明のページに図（流れの帯・見本の画面・盤と駒の絵）を足した。
//       「開発用」の枠が、下のボタン・駒をふさいでいた → 枠は、いつも出さない。上の「開発」ボタン（と MENU）から、画面の真ん中に開く（開いているあいだだけ。選んだら閉じる）
//   ・2026-12-28: 1ページ = 左の段（side: 題・短い説明・点数）+ 右の段（body: 図・質問・問題・結果）。パソコンは 2段・スマホは side → body の順に 1段。
//       題と下のボタンの場所は、どのページでも同じ。枠で囲んだ箱・丸い番号・✓ × の絵は、使わない（css/study.css）
import { h, clear } from './dom.js';
import { STEP_LABELS, stepOf } from '../game/study/flow.js';
import { CONSENT, NUMBER_PAGE, RESUME, RESUME_OTHER, RESULT_TEXT, MODE_LABEL, PAUSE_NOTICE, TEST_TEXT, TEST_RESULT, PRAC_RESULT, BUILD_RESULT, REC_STATUS, OPS_TEXT } from '../game/study/texts.js';
import { GMSI_CREDIT, GROUP_NAMES, missingAnswers } from '../game/study/survey.js';
import { levelName, GRADE_TEXT, GRADE_BEST, fitOf } from '../game/study/scoring.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of kids) if (c !== null && c !== undefined) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
// 「1〜8番」「5〜10分」「第1〜4章」のような数の範囲は、途中で行が変わらないようにする（「第1〜」「4章を…」と、2行に割れるのを防ぐ）。文字は、そのまま
//   質問の空らん（＿＿年間 など）も、途中で切れると読めないので、1かたまりにする。とじかっこ・コードの名前のすぐ後の「を・は・と…」も、前と離さない（行の頭に「を」だけが来ない。richtext.js と同じ）
const RANGE = /(\d+月\d+日(?: \d+:\d+)?|第?\d+(?:\.\d+)?[〜~](?:第)?\d+(?:\.\d+)?[章番分問回つ個枚％%]?|[ぁ-ん]{0,2}＿＿(?:年間|時間|種類の|のある|に)?|◎ か ○|半音\d+つ|[A-G][♯♭]?(?:・[A-G][♯♭]?)+(?: ?[はがをにでとのも])?|[A-G][♯♭]? (?:ナチュラル)?(?:メジャー|マイナー)(?:スケール|キー)?|[）」』][ぁ-ん]{1,5}|目安として|(?:[♭♯]?[Ⅰ-Ⅶ]|[A-G])[♭♯]?(?:sus47?|dim7?|M7|m7|m|7)? (?:から|まで|など|は|が|を|に|で|と|の|も|へ))/g;
// 注意: display:flex の入れ物（.st-points li）に直接入れない（文字と部品が別々の flex 項目になり、すき間があく）。span で包む
const nb = (t) => String(t ?? '').split(RANGE).map((x, i) => (i % 2 === 1 ? h('span', { class: 'nb' }, x) : x));
const paras = (list, cls = 'st-p') => (list || []).map((t) => h('p', { class: cls }, ...nb(t)));
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
const MARK = { ok: '○', ng: '×', dk: '？', skip: '—' };
const VMARK = { perfect: '◎', color: '◎', good: '○', mixed: '△', bad: '×', missing: '—', rest: '—' };
const VCLASS = { perfect: 'perfect', color: 'perfect', good: 'good', mixed: 'mixed', bad: 'bad', missing: 'none', rest: 'none' };

// 小さな線の絵（説明の帯で使う）。currentColor で描く
const ICON = {
  close: () => svg('svg', { viewBox: '0 0 48 40', 'aria-hidden': 'true' }, svg('rect', { x: 4, y: 5, width: 40, height: 30, rx: 3 }), svg('line', { x1: 4, y1: 13, x2: 44, y2: 13 }), svg('line', { x1: 18, y1: 20, x2: 30, y2: 30 }), svg('line', { x1: 30, y1: 20, x2: 18, y2: 30 })),
  link: () => svg('svg', { viewBox: '0 0 48 40', 'aria-hidden': 'true' }, svg('rect', { x: 4, y: 5, width: 40, height: 30, rx: 3 }), svg('line', { x1: 4, y1: 13, x2: 44, y2: 13 }), svg('rect', { x: 10, y: 17, width: 28, height: 6, rx: 3 }), svg('path', { d: 'M24 26 L24 33 M20 30 L24 34 L28 30' })),
  play: () => svg('svg', { viewBox: '0 0 48 40', 'aria-hidden': 'true' }, svg('circle', { cx: 24, cy: 20, r: 15 }), svg('path', { d: 'M20 13 L33 20 L20 27 Z', class: 'fill' })),
};

// 「学ぶ前 → いま」の比べる行。数（3 → 7）と増減（+4）は、1かたまりで折り返す（ラベルが長いスマホでも、「+4」だけが次の行に落ちない）
function cmpLine(label, nums, deltaText = null, up = false) {
  return h('div', { class: 'st-cmpline' }, h('span', {}, label), h('div', { class: 'val' }, h('b', {}, nums), deltaText === null ? null : h('em', { class: up ? 'up' : '' }, deltaText)));
}
const deltaOf = (a, b) => (b - a > 0 ? `+${b - a}` : b === a ? '±0' : String(b - a));

export class StudyScreens {
  constructor({ root, mode = 'pilot', onEvent = () => {} }) {
    this.root = root; this.mode = mode; this.onEvent = onEvent;
    this.pid = ''; this.phase = 'intro'; this.dev = false;
    this.hooks = { art: null, recStatus: null, setKey: null, onPause: null, onDev: null };
    this._keys = null;
    this._escNotice = null;
  }

  setHooks(h2) { Object.assign(this.hooks, h2); }
  setDev(on) { this.dev = !!on; this._refreshTop(); }
  setIdentity({ pid, mode }) { if (pid !== undefined) this.pid = pid; if (mode) this.mode = mode; this._refreshTop(); }
  setPhase(phase) { this.phase = phase; this._refreshTop(); }

  // ---------------------------------------------------------------- 枠
  _top() {
    const cur = stepOf(this.phase), going = !!this.pid && this.phase !== 'end';          // 終わりのページでは、「記録中」と「中断の仕方」を出さない
    return h('header', { class: 'st-top' },
      h('b', { class: 'st-brand' }, 'CHORD LINES'), h('span', { class: 'st-title' }, '学習調査'), h('span', { class: 'st-mode', title: '調査の種類' }, MODE_LABEL[this.mode] || ''),
      h('ol', { class: 'st-steps', 'aria-label': '進み具合' }, ...STEP_LABELS.map((s, i) => h('li', { class: i < cur ? 'done' : i === cur ? 'on' : '', 'aria-current': i === cur ? 'step' : null }, s))),
      h('span', { class: 'st-pid' }, this.pid ? h('i', {}, '参加者番号 ') : null, this.pid || ''),
      going ? h('span', { class: 'st-rec', title: '操作・答え・かかった時間を記録しています（名前・声・映像は記録しません）' }, h('i', { 'aria-hidden': 'true' }, '●'), ' 記録中') : null,
      going ? h('button', { type: 'button', class: 'st-mini', id: 'st-pause', title: '途中でやめて、後で続ける仕方', onclick: () => this.hooks.onPause && this.hooks.onPause() }, '中断の仕方') : null,
      this.dev ? h('button', { type: 'button', class: 'st-mini dev', id: 'st-devbtn', title: '開発用（?dev=1）。調査の段階へ移る', onclick: () => this.hooks.onDev && this.hooks.onDev() }, '開発') : null);
  }
  _refreshTop() {
    const old = this.root.querySelector('.st-top');
    if (old) old.replaceWith(this._top());
  }

  // 1ページを出す。side = 左の段（題・短い説明・点数）/ body = 右の段（図・質問・問題・結果）の部品の配列 / actions = [{ label, primary, disabled, onClick, id }]
  //   cls = ページの種類（段の幅が変わる。intro・consent・number・form・quiz・report・items）
  frame({ side = [], body = [], actions = [], cls = '' } = {}) {
    this._offKeys();
    if (!body.length) cls = 'plain';                                             // 文だけのページ（前回の続き・お断り・終わり）: 1段で、ボタンも文の下にそろえる
    const main = h('main', { class: 'st-main' }, h('div', { class: `st-card${cls ? ' ' + cls : ''}` }, h('div', { class: 'st-side' }, ...side), h('div', { class: 'st-body' }, ...body)));
    const foot = h('footer', { class: `st-foot${actions.length ? '' : ' empty'}` }, h('div', { class: 'st-actions' }, ...actions.map((a) => this._btn(a))));
    clear(this.root).append(h('div', { class: `st-wrap${cls ? ' is-' + cls.split(' ')[0] : ''}`, dataset: { phase: this.phase, mode: this.mode } }, this._top(), main, foot));
    main.scrollTop = 0;
    return { main, foot, card: main.firstChild, side: main.querySelector('.st-side'), body: main.querySelector('.st-body') };
  }
  // 学習の画面（理論の基礎・チュートリアル）の、うしろ: 上の進み具合だけ。本文・ボタンは、出さない
  blank() {
    this._offKeys();
    clear(this.root).append(h('div', { class: 'st-wrap blank', dataset: { phase: this.phase, mode: this.mode } }, this._top(), h('main', { class: 'st-main' })));
  }
  _btn(a) {
    const b = h('button', { type: 'button', class: `st-btn${a.primary ? ' primary' : ''}${a.quiet ? ' quiet' : ''}`, id: a.id || null, disabled: a.disabled || null, onclick: () => { if (!b.disabled && a.onClick) a.onClick(b); } }, a.label);
    return b;
  }
  setDisabled(id, off) { const b = this.root.querySelector(`#${id}`); if (b) b.disabled = !!off; }

  _onKeys(fn) { this._offKeys(); this._keys = (e) => fn(e); window.addEventListener('keydown', this._keys, true); }
  _offKeys() { if (this._keys) { window.removeEventListener('keydown', this._keys, true); this._keys = null; } }
  hide() { this._offKeys(); this.closeNotice(); clear(this.root); }

  // ---------------------------------------------------------------- 重ねる小さな画面（中断のしかた・開発用）。画面の真ん中。外を押す・Esc・「もどる」で閉じる。うしろの本文・ボタンは、ふさがない（開いているあいだだけ）
  closeNotice() {
    const old = document.getElementById('study-notice');
    if (old) old.remove();
    if (this._escNotice) { window.removeEventListener('keydown', this._escNotice, true); this._escNotice = null; }
  }
  notice({ title, body = [], buttons = [{ label: '戻る', primary: true }], cls = '' }) {
    this.closeNotice();
    const close = () => this.closeNotice();
    const el = h('div', { id: 'study-notice', class: `st-notice${cls ? ' ' + cls : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onclick: (e) => { if (e.target === el) close(); } },
      h('div', { class: 'st-notice-card' }, h('h3', { class: 'st-h' }, title), ...body,
        h('div', { class: 'st-notice-actions' }, ...buttons.map((b) => h('button', { type: 'button', class: `st-btn${b.primary ? ' primary' : ''}${b.quiet ? ' quiet' : ''}`, id: b.id || null, onclick: () => { close(); if (b.onClick) b.onClick(); } }, b.label)))));
    document.body.append(el);
    this._escNotice = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    window.addEventListener('keydown', this._escNotice, true);
    const first = el.querySelector('button'); if (first && first.focus) first.focus({ preventScroll: true });
    return el;
  }

  // 途中でやめて、あとで続けるしかた
  pauseNotice() {
    const P = PAUSE_NOTICE;
    return this.notice({ title: P.title, cls: 'pause', body: [h('p', { class: 'st-p' }, ...nb(P.lead)), this.stepsStrip(P.steps), ...paras(P.notes, 'st-note')], buttons: [{ label: P.button, primary: true, id: 'st-notice-ok' }] });
  }

  // 開発用: 段階へ移る・デモの答え・問題の一覧
  devDialog({ phases, onJump, onFill, onItems, getPhase }) {
    const sel = h('select', { id: 'study-dev-select', 'aria-label': '段階' }, ...phases.map((p) => h('option', { value: p, selected: p === getPhase() ? true : null }, p)));
    sel.value = getPhase();
    return this.notice({
      title: '調査（開発用）', cls: 'dev',
      body: [h('p', { class: 'st-note' }, `今の段階: ${getPhase()}（?dev=1 のときだけ。参加者には出ません）`), h('div', { class: 'st-devrow' }, sel, h('button', { type: 'button', class: 'st-btn primary', id: 'study-dev-go', onclick: () => { this.closeNotice(); onJump(sel.value); } }, '移る')),
        h('div', { class: 'st-devrow' }, h('button', { type: 'button', class: 'st-btn', id: 'study-dev-fill', onclick: () => { onFill(); } }, 'デモの答えを入れる'), onItems ? h('button', { type: 'button', class: 'st-btn', id: 'study-dev-items', onclick: () => { this.closeNotice(); onItems(); } }, '問題一覧（正解つき）') : null)],
      buttons: [{ label: '閉じる', id: 'study-dev-close', quiet: true }],
    });
  }

  // ---------------------------------------------------------------- 図（説明の画像）
  // 3つくらいの手順を、番号と小さな絵で
  stepsStrip(steps, icons = ['close', 'link', 'play']) {
    return h('ol', { class: 'st-steps3', 'aria-label': '手順' }, ...steps.map((t, i) => h('li', {}, h('span', { class: 'ico' }, (ICON[icons[i]] || ICON.play)()), h('b', {}, `${i + 1}`), h('span', {}, t))));
  }
  // 調査の流れの表（同意のページ）。番号・段階の名前・やること・時間
  flowStrip(list) {
    return h('ol', { class: 'st-flow', 'aria-label': '調査の流れ' }, ...list.map((s, i) => h('li', {}, h('i', {}, String(i + 1)), h('b', {}, s.t), h('span', {}, s.d), h('em', {}, s.m))));
  }
  // 記録するもの・しないもの（同意のページ）
  recordCols() {
    const C = CONSENT;
    return h('div', { class: 'st-reccols' },
      h('div', { class: 'st-recbox yes' }, h('div', { class: 'hd' }, h('b', {}, C.recordedHead)), h('ul', {}, ...C.recorded.map((t) => h('li', {}, t)))),
      h('div', { class: 'st-recbox no' }, h('div', { class: 'hd' }, h('b', {}, C.notRecordedHead)), h('ul', {}, ...C.notRecorded.map((t) => h('li', {}, t)))));
  }
  // 問題の画面の見本（押せない）
  quizMock(withStop = true) {
    const S = TEST_TEXT.sample;
    const pts = TEST_TEXT.points.slice(0, withStop ? 4 : 2);
    return h('div', { class: 'st-ill quiz' },
      h('div', { class: 'st-mock', 'aria-hidden': 'true' }, h('small', { class: 'cap' }, S.cap), h('p', { class: 'stem' }, S.stem),
        h('div', { class: 'opts' }, ...S.options.map((o, i) => h('span', { class: `opt${i === 0 ? ' on' : ''}` }, h('i', {}, String(i + 1)), o)), h('span', { class: 'opt dk' }, h('i', {}, '？'), S.dk, h('em', {}, S.dkNote)))),
      h('ol', { class: 'st-points' }, ...pts.map((t) => h('li', {}, t))));
  }
  // メロディの帯の見本（上の帯。音の高さの印と、音の名前を、8つの区切りに）
  melodyBand() {
    const bars = [[1, 2], [4], [3, 1], [2], [1, 3], [5], [4, 2], [1]];
    const names = ['D E', 'G', 'F D', 'E', 'D F', 'A', 'G E', 'D'];            // 見本の音の名前（実際のメロディとは、ちがう）
    return h('div', { class: 'st-band', 'aria-hidden': 'true' }, h('small', {}, 'メロディ（上の帯）'),
      h('div', { class: 'cols' }, ...bars.map((b, k) => h('div', { class: 'col' }, h('i', {}, String(k + 1)), h('div', { class: 'lane' }, ...b.map((y, j) => h('span', { class: 'note', style: { '--y': y, '--x': j } }))), h('span', { class: 'nm' }, names[k])))));
  }
  // 自由につくる時間の、下のバーの見本
  composeMock() {
    return h('div', { class: 'st-mock st-composemock', 'aria-hidden': 'true' }, h('small', { class: 'cap' }, '画面の下に出るバー'),
      h('div', { class: 'cb' }, h('b', {}, '自由に作る'), h('span', {}, '残り 4:00'), h('em', {}, '次へ ▶')));
  }
  // 説明のページに足す図。name = texts.js の PHASE_TEXT の art
  illustration(name) {
    const art = (spec) => (this.hooks.art ? this.hooks.art(spec) : null);
    if (name === 'quiz') return this.quizMock(true);
    if (name === 'quiz1') return this.quizMock(false);
    if (name === 'practical') {
      const board = art([{ kind: 'board', cells: {}, numbers: true }, { kind: 'tray', names: ['Ⅰ', 'Ⅱm', 'Ⅳ', 'Ⅴ', 'Ⅵm'], label: '下の駒（ほかにもあります）' }]);          // 盤は、空き（課題の答えの手がかりになる並びは、見せない）
      return h('div', { class: 'st-ill practical' }, h('div', { class: 'st-illart' }, this.melodyBand(), board),
        h('ol', { class: 'st-points' }, h('li', {}, 'メロディを聴いて、音の名前を見る（上の帯）'), h('li', {}, h('span', {}, ...nb('合いそうな駒を下から選んで1〜8番へ置く（何度でも置きかえられます）'))), h('li', {}, '8つ置いたら「できた！ 次へ」')));
    }
    if (name === 'ops') {          // 操作の練習: 空きの盤と、下の駒。やること 3つ（置く・動かす・外す）。技・点の話は、しない
      const board = art([{ kind: 'board', cells: {}, numbers: true }, { kind: 'tray', names: ['Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅱm7'], label: '下の駒（ほかにもあります）' }]);
      return h('div', { class: 'st-ill ops' }, h('div', { class: 'st-illart' }, board), h('ol', { class: 'st-points' }, ...OPS_TEXT.points.map((t) => h('li', {}, h('span', {}, ...nb(t))))));
    }
    if (name === 'build') {
      const board = art([{ kind: 'board', cells: {}, numbers: true }, { kind: 'tray', names: ['Ⅰ', 'Ⅳ', 'Ⅴ', 'Ⅵm', 'Ⅱm7'], label: '下の駒（ほかにもあります）' }]);
      return h('div', { class: 'st-ill build' }, h('div', { class: 'st-illart' }, board),
        h('ol', { class: 'st-points' }, h('li', {}, h('span', {}, ...nb('下の駒を1〜8番へ置いて進行を作る（何度でも置きかえられます）'))), h('li', {}, '8つ置いたら「できた！ 次へ」'), h('li', {}, '難しいときは「難しいので この課題を終わる」（2回押します）')));
    }
    if (name === 'compose') {
      const b = art({ kind: 'board', cells: { 2: 'ⅣM7', 3: 'Ⅴ7', 4: 'Ⅰ' }, braces: [[3, 2, 'Ⅴ-Ⅰ終止', 'trick']], numbers: true });          // 囲み = [始まりの番号, いくつ分, 名前]
      return h('div', { class: 'st-ill compose' }, h('div', { class: 'st-illart' }, b), this.composeMock(), h('p', { class: 'st-note' }, '技が決まると点が入ります（上の2つは見本です）'));
    }
    if (name === 'theory') {
      const k = art({ kind: 'keys', hi: [0, 4, 7], order: false, labels: true, caption: '鍵盤を押して、音を聴きながら学びます' });
      return h('div', { class: 'st-ill theory' }, h('div', { class: 'st-illart' }, k));
    }
    if (name === 'tutorial') {
      const b = art({ kind: 'board', cells: { 3: 'Ⅱm7', 4: 'Ⅴ7', 5: 'ⅠM7' }, braces: [[3, 3, 'ツーファイブワン', 'trick']], numbers: true });
      return h('div', { class: 'st-ill tutorial' }, h('div', { class: 'st-illart' }, b), h('p', { class: 'st-note' }, '駒を並べて「技」が決まると点が入ります（見本です）'));
    }
    return h('div', { class: 'st-ill' });
  }

  // ---------------------------------------------------------------- 説明のページ（段階のはじめの案内・ひとこと）
  page({ title, tag = '', paras: ps = [], notes = [], actions = [], extra = [] }) {
    return this.frame({ cls: 'intro', side: [h('h2', { class: 'st-h' }, title), tag ? h('p', { class: 'st-tag' }, tag) : null, ...paras(ps)], body: [...extra, ...paras(notes, 'st-note')], actions });          // 左 = 題と短い説明 / 右 = 図と手順（図があるページ）
  }

  // ---------------------------------------------------------------- 説明と同意
  consent({ onAgree, onDecline }) {
    const C = CONSENT;
    const checks = C.checks.map((t, i) => h('label', { class: 'st-check' }, h('input', { type: 'checkbox', id: `st-consent-${i}`, onchange: () => sync() }), h('span', {}, t)));
    const list = (arr, cls = 'st-list') => h('ul', { class: cls }, ...arr.map((t) => h('li', {}, ...nb(t))));
    const sync = () => this.setDisabled('st-agree', !checks.every((l) => l.querySelector('input').checked));
    const rec = this._recStatus();
    const f = this.frame({
      cls: 'consent',
      side: [h('h2', { class: 'st-h' }, C.title), ...paras(C.lead),
        h('h3', { class: 'st-h3' }, C.flowTitle), this.flowStrip(C.flow), h('p', { class: 'st-note' }, ...nb(C.flowNote))],
      body: [h('h3', { class: 'st-h3' }, C.recordTitle), this.recordCols(), h('div', { class: 'st-notes' }, ...paras(C.recordedNote, 'st-note'), rec),
        list(C.summary, 'st-summary'),
        h('details', { class: 'st-more' }, h('summary', {}, C.moreTitle), list(C.use)),
        h('div', { class: 'st-checks' }, ...checks)],
      actions: [{ label: C.decline, quiet: true, id: 'st-decline', onClick: () => onDecline() }, { label: C.agree, primary: true, id: 'st-agree', disabled: true, onClick: () => onAgree() }],
    });
    return f;
  }

  // 記録の送り先の表示。合言葉つきのリンクなら「自動で送られます」。ないときは、担当者向けの注意と、合言葉の入力欄（設定すると、このリンクでも自動で送られる）
  _recStatus() {
    const R = REC_STATUS;
    const box = h('div', { class: 'st-recstat', id: 'st-recstat', role: 'status', 'aria-live': 'polite' });
    const paint = () => {
      const st = this.hooks.recStatus ? this.hooks.recStatus() : { sink: 'file' };
      box.dataset.sink = st.sink;
      clear(box);
      if (st.sink === 'cloud') box.append(h('p', { class: 'ok' }, R.cloud));
      else if (st.sink === 'bridge') box.append(h('p', { class: 'ok' }, R.bridge));
      else if (st.sink === 'deciding') box.append(h('p', { class: 'wait' }, R.deciding));
      else {
        const input = h('input', { type: 'text', id: 'st-key', class: 'st-keyin', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': R.keyLabel, maxlength: '40' });
        const msg = h('p', { class: 'st-note', id: 'st-keymsg', role: 'status' }, '');
        box.append(h('p', { class: 'warn' }, h('b', {}, `【${R.who}】`), R.file),
          h('div', { class: 'st-keyrow' }, h('label', { for: 'st-key' }, R.keyLabel), input, h('button', { type: 'button', class: 'st-btn', id: 'st-keybtn', onclick: async () => {
            const v = input.value.trim();
            if (!/^[A-Za-z0-9_-]{8,40}$/.test(v)) { msg.textContent = R.keyBad; return; }
            msg.textContent = R.deciding;
            let to = 'file';
            try { to = await (this.hooks.setKey ? this.hooks.setKey(v) : 'file'); } catch (e) { to = 'file'; }
            if (to === 'cloud') { paint(); } else msg.textContent = R.keyNg;
          } }, R.keyBtn)), msg);
      }
    };
    paint();
    let n = 0;                                                                  // 送り先が決まるまで（最初に Firebase の設定を読むあいだ）、表示を更新する
    const timer = setInterval(() => {
      if (!document.body.contains(box) || ++n > 40) { clearInterval(timer); return; }
      const st = this.hooks.recStatus ? this.hooks.recStatus() : { sink: 'file' };
      if (box.dataset.sink === 'deciding' && st.sink !== 'deciding') paint();
    }, 250);
    return box;
  }

  // 参加者番号のページ（同意のあと。音が出ることを確かめる。途中でやめるしかたの図）
  numberPage({ pid, onSound, onNext }) {
    const N = NUMBER_PAGE;
    const status = h('p', { class: 'st-note st-soundok', role: 'status' }, '');
    return this.frame({
      cls: 'number',
      side: [h('h2', { class: 'st-h' }, N.title), h('p', { class: 'st-p' }, ...nb(N.lead)), h('div', { class: 'st-pidbig', id: 'st-pidbig' }, pid)],
      body: [...paras(N.paras),
        h('div', { class: 'st-soundrow' }, h('button', { type: 'button', class: 'st-btn', id: 'st-sound', onclick: () => { const ok = onSound(); status.textContent = ok ? N.soundOk : N.soundNg; } }, N.soundBtn), status),
        h('div', { class: 'st-resumebox' }, h('h3', { class: 'st-h3' }, PAUSE_NOTICE.title), h('p', { class: 'st-note' }, ...nb(PAUSE_NOTICE.lead)), this.stepsStrip(PAUSE_NOTICE.steps), ...paras(PAUSE_NOTICE.notes, 'st-note'))],
      actions: [{ label: N.next, primary: true, id: 'st-next', onClick: () => onNext() }],
    });
  }

  // 前回の続き
  // other: リンクの参加者番号（残っている続きの番号 pid と、ちがうときだけ）
  resume({ when, label = '', pid, other = '', onContinue, onFresh }) {
    if (other) {
      return this.frame({
        cls: 'intro',
        side: [h('h2', { class: 'st-h' }, RESUME_OTHER.title), h('p', { class: 'st-tag' }, RESUME_OTHER.tag(other)), h('p', { class: 'st-p' }, ...nb(RESUME_OTHER.para(pid, when))), h('p', { class: 'st-note' }, ...nb(RESUME_OTHER.freshNote(pid)))],
        actions: [{ label: RESUME_OTHER.cont(pid), quiet: true, id: 'st-continue', onClick: () => onContinue() }, { label: RESUME_OTHER.fresh, primary: true, id: 'st-fresh', onClick: () => onFresh() }],
      });
    }
    return this.frame({
      cls: 'intro',
      side: [h('h2', { class: 'st-h' }, RESUME.title), h('p', { class: 'st-tag' }, `参加者番号 ${pid}`), h('p', { class: 'st-p' }, ...nb(RESUME.para(when, label))), h('p', { class: 'st-note' }, ...nb(RESUME.freshNote))],
      actions: [{ label: RESUME.fresh, quiet: true, id: 'st-fresh', onClick: () => onFresh() }, { label: RESUME.cont, primary: true, id: 'st-continue', onClick: () => onContinue() }],
    });
  }

  // ---------------------------------------------------------------- 質問のページ
  // questions: survey.js の質問 / answers: いまの答え（書きかえる）/ credit: Gold-MSI の出典を出すか
  form({ title, tag = '', intro = '', credit = false, questions, answers, submitLabel = '次へ ▶', onSubmit, onBack = null, extra = [] }) {
    const ans = answers;
    const msg = h('p', { class: 'st-warn hidden', role: 'alert' }, 'まだ答えていない質問があります。赤い文字の質問に答えてください。');
    const answered = () => { if (!this.root.querySelector('.st-q.missing')) msg.classList.add('done'); };          // 赤い印の質問に全部答えたら、知らせを消す（場所は残す。消すと、スマホで下の質問がずれる）
    const nodes = questions.map((q) => this._question(q, ans, answered));
    const submit = () => {
      const miss = missingAnswers(questions, ans);
      this.root.querySelectorAll('.st-q').forEach((el) => el.classList.toggle('missing', miss.includes(el.dataset.q)));
      msg.classList.toggle('hidden', miss.length === 0); msg.classList.remove('done');
      if (miss.length) { const el = this.root.querySelector(`.st-q[data-q="${miss[0]}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); return; }
      onSubmit(ans);
    };
    return this.frame({
      cls: 'form',
      side: [h('h2', { class: 'st-h' }, title), tag ? h('p', { class: 'st-tag' }, tag) : null, intro ? h('p', { class: 'st-p' }, ...nb(intro)) : null, msg],
      body: [...nodes, credit ? h('p', { class: 'st-credit' }, GMSI_CREDIT) : null, ...extra],
      actions: [onBack ? { label: '◀ 戻る', quiet: true, id: 'st-back', onClick: () => onBack() } : null, { label: submitLabel, primary: true, id: 'st-submit', onClick: submit }].filter(Boolean),
    });
  }

  _question(q, ans, onAnswer = () => {}) {
    const wrap = h('div', { class: `st-q t-${q.type}`, role: 'group', 'aria-labelledby': `st-qt-${q.id}`, dataset: { q: q.id } }, h('p', { class: 'st-qtext', id: `st-qt-${q.id}` }, ...nb(q.text)));
    const miss = () => { wrap.classList.remove('missing'); onAnswer(); };
    if (q.type === 'likert') {
      const val = ans[q.id];
      const picked = h('p', { class: 'st-picked', 'aria-live': 'polite' }, q.labels && val ? `選んだ答え: ${q.labels[val - 1]}` : '');
      const row = h('div', { class: `st-likert n${q.n}`, role: 'radiogroup' }, ...Array.from({ length: q.n }, (_, k) => h('label', { class: 'st-pt' },
        h('input', { type: 'radio', name: `q-${q.id}`, value: String(k + 1), checked: val === k + 1 ? true : null, onchange: () => { ans[q.id] = k + 1; picked.textContent = q.labels ? `選んだ答え: ${q.labels[k]}` : ''; miss(); } }), h('span', {}, String(k + 1)))));
      const cap = q.labels
        ? h('div', { class: 'st-cap' }, h('span', {}, `1 ${q.labels[0]}`), h('span', {}, `${Math.ceil(q.n / 2)} ${q.labels[Math.ceil(q.n / 2) - 1]}`), h('span', {}, `${q.n} ${q.labels[q.n - 1]}`))
        : h('div', { class: 'st-cap' }, h('span', {}, `1 ${q.lo}`), q.mid ? h('span', {}, `${Math.ceil(q.n / 2)} ${q.mid}`) : h('span', {}), h('span', {}, `${q.n} ${q.hi}`));
      wrap.append(row, cap, picked);
    } else if (q.type === 'choice') {
      wrap.append(h('div', { class: 'st-chips' }, ...q.options.map((o, k) => h('label', { class: 'st-chip' },
        h('input', { type: 'radio', name: `q-${q.id}`, value: String(k), checked: ans[q.id] === k ? true : null, onchange: () => { ans[q.id] = k; miss(); } }), h('span', {}, o)))));
    } else if (q.type === 'multi') {
      const ex = q.exclusive || [];
      const boxes = q.options.map((o, k) => h('label', { class: 'st-chip' },
        h('input', { type: 'checkbox', name: `q-${q.id}`, value: String(k), checked: Array.isArray(ans[q.id]) && ans[q.id].includes(k) ? true : null, onchange: (ev) => {
          let cur = Array.isArray(ans[q.id]) ? ans[q.id].slice() : [];
          if (ev.target.checked) cur = ex.includes(k) ? [k] : cur.filter((x) => !ex.includes(x)).concat(k); else cur = cur.filter((x) => x !== k);
          ans[q.id] = cur.sort((a, b) => a - b);
          boxes.forEach((lb, j) => { lb.querySelector('input').checked = cur.includes(j); });
          miss();
        } }), h('span', {}, o)));
      wrap.append(h('div', { class: 'st-chips' }, ...boxes));
    } else {
      wrap.append(h('textarea', { class: 'st-text', rows: '3', maxlength: '300', name: `q-${q.id}`, value: ans[q.id] || '', oninput: (ev) => { ans[q.id] = ev.target.value; } }));
      const ta = wrap.querySelector('textarea'); ta.value = ans[q.id] || '';
    }
    return wrap;
  }

  // ---------------------------------------------------------------- テスト（1問ずつ。問題のあいだは、答え合わせを出さない。終わったあとに、結果の画面）
  // view = items.js の presentItem の結果 / onNext(選んだ選択肢の番号 or null) / onStop: 「むずかしいので ここでテストを終わる」（なければ、出さない）
  quiz({ index, total, view, tag = '', onNext, onStop = null }) {
    let chosen;                                                                  // undefined = まだ / null = わからない / 数 = もとの選択肢の番号
    const buttons = [];
    const mark = () => buttons.forEach((b) => b.classList.toggle('on', b.dataset.idx === String(chosen === null ? -1 : chosen)));
    const pick = (v) => { chosen = v; mark(); this.setDisabled('st-next', false); };
    const optBtn = (o, k) => { const b = h('button', { type: 'button', class: 'st-opt', dataset: { idx: String(o.idx), pos: String(k) }, 'aria-pressed': 'false', onclick: () => pick(o.idx) }, h('i', {}, String(k + 1)), h('span', {}, o.text)); buttons.push(b); return b; };
    const dk = h('button', { type: 'button', class: 'st-opt dk', dataset: { idx: '-1', pos: String(view.options.length) }, onclick: () => pick(null) }, h('i', {}, '？'), h('span', {}, view.dontKnow)); buttons.push(dk);
    let stopTimer = null;
    const stopBtn = onStop ? { label: TEST_TEXT.stopBtn, quiet: true, id: 'st-stop', onClick: (b) => {
      if (b.dataset.armed === '1') { clearTimeout(stopTimer); onStop(); return; }
      b.dataset.armed = '1'; b.textContent = TEST_TEXT.stopConfirm; b.classList.add('armed');
      stopTimer = setTimeout(() => { b.dataset.armed = '0'; b.textContent = TEST_TEXT.stopBtn; b.classList.remove('armed'); }, 3500);
    } } : null;
    const f = this.frame({
      cls: 'quiz',
      side: [h('div', { class: 'st-qhead' }, h('b', { class: 'st-qno' }, `${index + 1} / ${total}`), h('span', { class: 'st-tag' }, tag), h('span', { class: 'st-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(index + 1) }, h('i', { style: { width: `${pct(index, total)}%` } })))],
      body: [h('p', { class: 'st-stem', id: 'st-stem' }, ...nb(view.stem)), h('div', { class: 'st-opts', role: 'group' }, ...view.options.map(optBtn), dk),
        onStop && index < 3 ? h('p', { class: 'st-note st-stopnote' }, TEST_TEXT.stopNote) : null],
      actions: [stopBtn, { label: index + 1 < total ? '次へ ▶' : '終わり ▶', primary: true, id: 'st-next', disabled: true, onClick: () => { if (chosen !== undefined) onNext(chosen); } }].filter(Boolean),
    });
    this._onKeys((e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) { const k = +e.key - 1; if (k < view.options.length) { pick(view.options[k].idx); e.preventDefault(); } else if (k === view.options.length) { pick(null); e.preventDefault(); } }
      else if (e.key === 'Enter' && chosen !== undefined && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); onNext(chosen); }
    });
    return f;
  }

  // 級のピラミッド（上へ進むほど高いレベル。1級がいちばん上 = 最高）。now = いまの級 / before = 学ぶ前の級（くらべるとき）
  pyramid({ now, before = null }) {
    const T = TEST_RESULT;
    const same = before !== null && before === now;
    const rows = [1, 2, 3, 4, 5, 6].map((g) => {
      const tags = [];
      if (before !== null && g === before) tags.push(h('span', { class: 'tag was' }, same ? `${T.pyramidBefore}・${T.pyramidNow}` : T.pyramidBefore));
      if (g === now && !same) tags.push(h('span', { class: 'tag now' }, before !== null ? T.pyramidNow : T.pyramidMe));
      return h('li', { class: `t${g}${g === now ? ' now' : ''}${before !== null && g === before ? ' was' : ''}${g === GRADE_BEST ? ' best' : ''}`, dataset: { grade: String(g) } },
        h('div', { class: 'box' }, h('b', {}, `${g}級`), g === GRADE_BEST ? h('em', {}, T.pyramidTop) : null), h('div', { class: 'tags' }, ...tags));
    });
    return h('section', { class: 'st-pyr', 'aria-label': T.pyramidHead }, h('h3', { class: 'st-h3' }, T.pyramidHead), h('ol', { class: 'st-pyr-tiers' }, ...rows), h('p', { class: 'st-note' }, ...nb(T.pyramidCaption)));
  }

  // ---------------------------------------------------------------- テストのあとの、結果の画面（点・級・分野ごと・答え合わせ）
  //   kind: 'pre' | 'mid' | 'post' / score: scoring.scoreResponses の結果 / items: 出題の並び / answers / map: skillMap / grade: 級（途中のテストは null）/ stopped: null | 'rule' | 'user' | 'done'
  //   compare: 事後のとき、事前の { correct, total, grade, map } / reveal: 答え合わせ（正解と理由）を出すか
  testResult({ kind, score, items, answers, map, grade, stopped, compare = null, reveal = false, onNext }) {
    const T = TEST_RESULT[kind];
    const rows = map.filter((r) => r.total > 0);
    const mk = (m) => h('span', { class: `st-mk ${m}` }, MARK[m] || '—');
    const cmpRow = (r) => compare ? (compare.map.find((x) => x.no === r.no) || null) : null;
    const table = h('div', { class: `st-skill${compare ? ' cmp' : ''}`, role: 'table', 'aria-label': T.mapTitle },
      compare ? h('div', { class: 'st-skillhead', role: 'row' }, h('span', {}, ''), h('span', {}, '学ぶ前'), h('span', {}, '学んだ後')) : null,
      ...rows.map((r) => { const c = cmpRow(r); return h('div', { class: 'st-skillrow', role: 'row', dataset: { lv: String(r.no) } }, h('span', { class: 'nm' }, h('i', {}, `Lv.${r.no}`), r.name),
        compare && c ? h('span', { class: 'mks pre' }, ...c.marks.map(mk)) : null, h('span', { class: 'mks' }, ...r.marks.map(mk))); }));
    const legend = h('p', { class: 'st-legend' }, ...TEST_RESULT.legend.map(([m, g, t]) => h('span', {}, h('span', { class: `st-mk ${m}` }, g), t)));
    const big = h('div', { class: 'st-scores one' }, h('div', { class: 'st-score post' }, h('small', {}, kind === 'pre' ? '学ぶ前' : kind === 'mid' ? '短いテスト' : '学んだ後'), h('b', {}, String(score.correct)), h('span', {}, `/ ${score.total}${TEST_RESULT.scoreUnit}`)),
      grade ? h('div', { class: 'st-gradebox' }, h('small', {}, TEST_RESULT.gradeHead), h('b', {}, levelName(grade)), h('span', {}, GRADE_TEXT[grade] || '')) : null);
    const pyr = grade ? this.pyramid({ now: grade, before: compare ? compare.grade : null }) : null;
    const cmp = compare ? h('div', { class: 'st-cmp' }, cmpLine(TEST_RESULT.compareHead, `${compare.correct}${TEST_RESULT.scoreUnit} → ${score.correct}${TEST_RESULT.scoreUnit}`, deltaOf(compare.correct, score.correct), score.correct - compare.correct > 0),
      cmpLine('コード力', `${levelName(compare.grade)} → ${levelName(grade)}`)) : null;
    const stopNote = stopped === 'rule' ? h('p', { class: 'st-note' }, ...nb(TEST_RESULT.stopRule)) : stopped === 'user' ? h('p', { class: 'st-note' }, ...nb(TEST_RESULT.stopUser)) : null;
    let review = null;
    if (reveal) {
      const miss = items.filter((it) => answers[it.id] && !answers[it.id].correct);
      review = h('section', { class: 'st-review' }, h('h3', { class: 'st-h3' }, TEST_RESULT.reviewTitle),
        miss.length ? h('ol', { class: 'st-reviewlist' }, ...miss.map((it) => { const a = answers[it.id], yours = a.choice === null || a.choice === undefined ? '分からない' : it.options[a.choice]; return h('li', {}, h('b', {}, ...nb(it.stem)),
          h('p', {}, h('span', {}, `${TEST_RESULT.yours}: `), yours), h('p', { class: 'ok' }, h('span', {}, `${TEST_RESULT.answer}: `), it.options[it.answer]), it.why ? h('p', { class: 'st-note' }, ...nb(`${TEST_RESULT.point}: ${it.why}`)) : null); }))
          : h('p', { class: 'st-note' }, ...nb(TEST_RESULT.reviewNone)));
    }
    return this.frame({
      cls: 'report testresult',
      side: [h('h2', { class: 'st-h' }, T.title), T.tag ? h('p', { class: 'st-tag' }, T.tag) : null, h('p', { class: 'st-p' }, ...nb(T.lead)), big, cmp],
      body: [pyr, h('h3', { class: 'st-h3' }, TEST_RESULT.mapTitle), table, legend, stopNote, T.note ? h('p', { class: 'st-note' }, ...nb(T.note)) : null, review],
      actions: [{ label: TEST_RESULT.next, primary: true, id: 'st-next', onClick: () => onNext() }],
    });
  }

  // ---------------------------------------------------------------- 実技「メロディにコードをつける」のあとの、結果の画面（合った場所・つながり・8か所の記号）
  //   rec: 保存した実技の記録 / before: 学ぶ前の記録（事後のとき）
  practicalResult({ kind, rec, before = null, onNext }) {
    const T = PRAC_RESULT[kind];
    const fit = fitOf(rec), of = typeof rec.fitOf === 'number' ? rec.fitOf : (rec.notedSteps || 8);
    const hasNat = typeof rec.natural === 'number' && typeof rec.naturalOf === 'number';
    const strip = h('div', { class: 'st-pstrip', role: 'list', 'aria-label': '1〜8番の結果' }, ...(rec.board || []).map((name, k) => { const v = (rec.verdicts || [])[k] || 'none'; return h('div', { class: `st-pcol v-${VCLASS[v] || 'none'}`, role: 'listitem', dataset: { slot: String(k + 1) } }, h('i', {}, String(k + 1)), h('b', {}, name), h('span', { class: 'mk' }, VMARK[v] || '—')); }));
    const legend = h('p', { class: 'st-legend rows' }, ...PRAC_RESULT.legend.map(([v, g, t]) => h('span', { dataset: { v } }, h('span', { class: `st-mk v-${v}` }, g), t)));
    const bf = before ? fitOf(before) : null;
    const big = h('div', { class: 'st-scores one' }, h('div', { class: 'st-score post' }, h('small', {}, PRAC_RESULT.big), h('b', {}, String(fit)), h('span', {}, `/ ${of}`)),
      hasNat ? h('div', { class: 'st-score' }, h('small', {}, PRAC_RESULT.linkBig), h('b', {}, String(rec.natural)), h('span', {}, `/ ${rec.naturalOf}`)) : null);
    const cmp = before ? h('div', { class: 'st-cmp' }, cmpLine(`${PRAC_RESULT.big}（${PRAC_RESULT.before} → ${PRAC_RESULT.now}）`, `${bf} → ${fit}`, deltaOf(bf, fit), fit - bf > 0),
      hasNat && typeof before.natural === 'number' ? cmpLine(`${PRAC_RESULT.linkBig}（${PRAC_RESULT.before} → ${PRAC_RESULT.now}）`, `${before.natural} → ${rec.natural}`, deltaOf(before.natural, rec.natural), rec.natural - before.natural > 0) : null) : null;
    return this.frame({
      cls: 'report pracresult',
      side: [h('h2', { class: 'st-h' }, T.title), T.tag ? h('p', { class: 'st-tag' }, T.tag) : null, h('p', { class: 'st-p' }, ...nb(T.lead)), big, cmp],
      body: [strip, legend, ...paras(PRAC_RESULT.help, 'st-note'), hasNat ? h('p', { class: 'st-note' }, ...nb(PRAC_RESULT.helpLink)) : null, T.note ? h('p', { class: 'st-note' }, ...nb(T.note)) : null],
      actions: [{ label: PRAC_RESULT.next, primary: true, id: 'st-next', onClick: () => onNext() }],
    });
  }

  // ---------------------------------------------------------------- 実技「コード進行を作る」のあとの、結果の画面（得点・見つけた技・あなたの進行）
  //   rec: 保存した記録 { board, score, kinds, techs } / before: 事前の記録（事後のとき）
  buildResult({ kind, rec, before = null, onNext }) {
    const T = BUILD_RESULT[kind];
    const chips = (names) => h('div', { class: 'st-bchips', role: 'list' }, ...Array.from({ length: 8 }, (_, k) => h('span', { class: `bc${names && names[k] ? '' : ' empty'}`, role: 'listitem' }, h('i', {}, String(k + 1)), (names && names[k]) || '—')));
    const big = h('div', { class: 'st-scores one' }, h('div', { class: 'st-score post' }, h('small', {}, BUILD_RESULT.big), h('b', {}, String(rec.score)), h('span', {}, BUILD_RESULT.unit)));
    const cmp = before ? h('div', { class: 'st-cmp' }, cmpLine(`${BUILD_RESULT.big}（${BUILD_RESULT.before} → ${BUILD_RESULT.now}）`, `${before.score}${BUILD_RESULT.unit} → ${rec.score}${BUILD_RESULT.unit}`, deltaOf(before.score, rec.score), rec.score - before.score > 0)) : null;
    const techs = (rec.techs || []);
    const tech = h('section', { class: 'st-techs' }, h('h3', { class: 'st-h3' }, BUILD_RESULT.techsHead), techs.length ? h('div', { class: 'st-tchips' }, ...techs.map((n) => h('span', { class: 'tc' }, n))) : h('p', { class: 'st-note' }, ...nb(BUILD_RESULT.techsNone)));
    return this.frame({
      cls: 'report buildresult',
      side: [h('h2', { class: 'st-h' }, T.title), T.tag ? h('p', { class: 'st-tag' }, T.tag) : null, h('p', { class: 'st-p' }, ...nb(T.lead)), big, cmp],
      body: [h('h3', { class: 'st-h3' }, BUILD_RESULT.mine), chips(rec.board), tech, h('p', { class: 'st-note' }, ...nb(BUILD_RESULT.help)),
        T.note ? h('p', { class: 'st-note' }, ...nb(T.note)) : null],
      actions: [{ label: BUILD_RESULT.next, primary: true, id: 'st-next', onClick: () => onNext() }],
    });
  }

  // 問題の一覧（正解つき。開発用 ?dev=1 から。問題・答えの確認のため。参加者には出さない）
  itemsPage({ bank, onBack }) {
    const tplOf = (form, tpls) => tpls.map((t) => bank.items.find((i) => i.tpl === t && i.form === form)).filter(Boolean);
    const groups = [['A', 'A 形（事前・事後のどちらか。順番は参加者番号で入れかえ。やさしい → 難しい）', tplOf('A', bank.ladder)], ['B', 'B 形（A 形のもう一方）', tplOf('B', bank.ladder)], ['C', 'C 形（学習の途中の短いテスト）', tplOf('C', bank.mid)]];
    const side = [h('h2', { class: 'st-h' }, '問題の一覧（正解つき）', h('small', {}, `開発用・参加者には出ません ／ 問題集 ${bank.version}`))];
    const body = [h('p', { class: 'st-note' }, '◎ が正解です。画面では選択肢の順番が人ごとに入れかわります。A 形と B 形は、同じ単元・同じレベルで、問題も答えも別です。続けて4問正解できなかったら、そこで終わりです（A 形・B 形）。'),
      h('p', { class: 'st-note' }, ...bank.levels.map((L) => h('span', { class: 'st-lvtag' }, `Lv.${L.no} ${L.name}`)))];
    for (const [, label, list] of groups) {
      body.push(h('h3', { class: 'st-h3' }, label));
      body.push(h('ol', { class: 'st-items' }, ...list.map((i) => h('li', {},
        h('span', { class: 'meta' }, `Lv.${i.lv} ／ ${i.ch} ／ ${i.topic}`), h('b', {}, i.stem),
        h('ul', {}, ...i.options.map((o, k) => h('li', { class: k === i.answer ? 'ans' : '' }, `${k === i.answer ? '◎' : '・'} ${o}`))), i.why ? h('p', { class: 'st-note' }, `理由: ${i.why}`) : null))));
    }
    return this.frame({ cls: 'items', side, body, actions: [{ label: '◀ 戻る', primary: true, id: 'st-items-back', onClick: onBack }] });
  }

  // ---------------------------------------------------------------- 結果（成長カード）
  result({ summary: s, mode, onFree, onEnd, free = true }) {
    const T = RESULT_TEXT;
    const have = s.pre.answered > 0 && s.post.answered > 0;
    const diff = s.diff;
    const gainText = !have ? '' : diff > 0 ? '増えました' : diff === 0 ? '同じでした' : '減りました（学ぶ前とは別の問題なので、難しさが違うこともあります）';
    const scores = h('div', { class: 'st-scores' },
      h('div', { class: 'st-score' }, h('small', {}, '学ぶ前'), h('b', {}, String(s.pre.correct)), h('span', {}, `/ ${s.pre.total}問`)),
      h('div', { class: 'st-arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'st-score post' }, h('small', {}, '学んだ後'), h('b', {}, String(s.post.correct)), h('span', {}, `/ ${s.post.total}問`)));
    const gain = have ? h('div', { class: `st-gain${diff > 0 ? ' up' : ''}` }, h('b', {}, diff > 0 ? `+${diff}` : diff === 0 ? '±0' : String(diff).replace('-', '−'), h('small', {}, '問')), h('span', {}, gainText)) : null;
    const level = have && !s.level.post ? h('div', { class: 'st-level' }, h('small', {}, 'コード力'), h('b', {}, levelName(s.level.pre)), h('i', {}, '→'), h('b', { class: 'post' }, levelName(s.level.post))) : null;          // 級のピラミッドが出るときは、重ねて出さない
    const pyr = have && s.level.post ? this.pyramid({ now: s.level.post, before: s.level.pre }) : null;
    // 成長の曲線（学ぶ前 → 途中 → 学んだあと。% で）
    const pts = [['学ぶ前', pct(s.pre.correct, s.pre.total), s.pre.answered > 0], ['途中', pct(s.mid.correct, s.mid.total), s.mid.answered > 0], ['学んだ後', pct(s.post.correct, s.post.total), s.post.answered > 0]];
    const W = 300, H = 120, x = (i) => 40 + i * 110, y = (v) => 100 - v * 0.8;
    const curve = svg('svg', { class: 'st-curve', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '成長の曲線（正答の割合）' },
      svg('line', { x1: 20, y1: 100, x2: 290, y2: 100, class: 'ax' }), svg('line', { x1: 20, y1: 20, x2: 290, y2: 20, class: 'ax dash' }),
      svg('polyline', { class: 'ln', points: pts.filter((p) => p[2]).map((p) => `${x(pts.indexOf(p))},${y(p[1])}`).join(' ') }),
      ...pts.flatMap((p, i) => (p[2] ? [svg('circle', { cx: x(i), cy: y(p[1]), r: 5, class: 'pt' }), svg('text', { x: x(i), y: y(p[1]) - 10, 'text-anchor': 'middle', class: 'v' }, `${p[1]}%`)] : [])),
      ...pts.map((p, i) => svg('text', { x: x(i), y: 116, 'text-anchor': 'middle', class: 'l' }, p[0])));
    const levels = h('div', { class: 'st-chs' }, ...s.byLevel.map((c) => h('div', { class: 'st-ch' },
      h('span', { class: 'n' }, `Lv.${c.no} ${c.short}`), h('span', { class: 'b' }, h('i', { class: 'pre', style: { width: `${pct(c.pre.correct, c.pre.total)}%` } }), h('i', { class: 'post', style: { width: `${pct(c.post.correct, c.post.total)}%` } })),
      h('span', { class: 'c' }, `${c.pre.correct}/${c.pre.total} → ${c.post.correct}/${c.post.total}`))));
    const bs = s.build;
    const build = bs && bs.scorePre !== null && bs.scorePost !== null ? h('div', { class: 'st-row' }, h('b', {}, 'コード進行を作る'), h('span', {}, `得点 ${bs.scorePre}点 → ${bs.scorePost}点`)) : null;
    const pf = s.practical.fitPre, qf = s.practical.fitPost;
    const prac = pf && qf ? h('div', { class: 'st-row' }, h('b', {}, 'メロディにコードをつける'), h('span', {}, `合った場所 ${pf.fit}か所 → ${qf.fit}か所（${qf.of}か所中）`)) : null;
    const nat = pf && qf && pf.natural !== null && qf.natural !== null ? h('div', { class: 'st-row' }, h('b', {}, 'つながりが自然な場所'), h('span', {}, `${pf.natural}か所 → ${qf.natural}か所`)) : null;
    const sf = s.self.pre && s.self.post ? h('div', { class: 'st-row' }, h('b', {}, '自信（コード進行を並べる）'), h('span', {}, `${s.self.pre.S1} → ${s.self.post.S1}（7段階）`)) : null;
    const cp = s.compose ? h('div', { class: 'st-row' }, h('b', {}, '自由に作った進行の最高得点'), h('span', {}, `${s.compose.peak}点（技 ${s.compose.tricks}種類）`)) : null;
    const tm = h('div', { class: 'st-row' }, h('b', {}, '学習にかかった時間'), h('span', {}, ...[`音楽理論の基礎 ${Math.round(s.minutes.theory)}分`, `チュートリアル ${Math.round(s.minutes.tutorial)}分`, `自由に作る ${Math.round(s.minutes.compose)}分`].flatMap((x, i) => (i ? [' ／ ', h('span', { class: 'nb' }, x)] : [h('span', { class: 'nb' }, x)]))));
    const obs = mode === 'pilot' ? h('details', { class: 'st-obs' }, h('summary', {}, '観察する人向けの情報'),
      h('p', {}, `形: ${s.forms.pre} → ${s.forms.post} ／ メロディ: ${s.melodies.pre} → ${s.melodies.post} ／ 問題集 ${s.bank}`),
      h('p', {}, `出した問題: 事前 ${s.tests.pre ? s.tests.pre.reached : '—'}問・事後 ${s.tests.post ? s.tests.post.reached : '—'}問 ／ 途中のテスト ${s.mid.correct}/${s.mid.total} ／ 音楽的訓練の点 ${s.mt === null ? '—' : s.mt}（7〜49）／ 区分 ${s.group ? GROUP_NAMES[s.group] : '決まっていません'}`),
      h('p', {}, `ゲイン ${s.gain === null ? '—' : Math.round(s.gain * 100) / 100} ／ 全体 ${Math.round(s.minutes.total)}分 ／ 級の基準は仮のものです`)) : null;
    const status = h('p', { class: 'st-note st-send', id: 'st-send', role: 'status' }, T.sending);
    const lead = mode === 'pilot' ? T.freeLeadPilot : T.freeLead;
    const f = this.frame({
      cls: 'report result',
      side: [h('h2', { class: 'st-h' }, T.title), h('p', { class: 'st-p' }, ...nb(T.lead)), scores, gain, level],
      body: [pyr, h('section', { class: 'st-plot' }, h('h3', { class: 'st-h3' }, T.plotHead), curve, h('p', { class: 'st-note' }, ...nb(T.noteMid))),
        h('section', {}, h('h3', { class: 'st-h3' }, T.levelsHead), levels),
        h('section', { class: 'st-rows' }, h('h3', { class: 'st-h3' }, T.othersHead), build, prac, nat, sf, cp, tm, (prac || build) ? h('p', { class: 'st-note' }, ...nb(`${T.noteBuild}${T.notePrac}`)) : null), obs, status,
        free ? h('p', { class: 'st-p st-freelead' }, ...nb(lead)) : null],
      actions: [{ label: T.endBtn, quiet: true, id: 'st-end', onClick: () => onEnd() }, free ? { label: T.freeBtn, primary: true, id: 'st-free', onClick: () => onFree() } : null].filter(Boolean),
    });
    return { ...f, status };
  }

  setSendStatus(kind) {
    const el = this.root.querySelector('#st-send');
    if (!el) return;
    el.replaceChildren(...nb(kind === 'sent' ? RESULT_TEXT.sent : kind === 'unsent' ? RESULT_TEXT.unsent : kind === 'file' ? RESULT_TEXT.file : RESULT_TEXT.sending));
    el.dataset.state = kind;
  }
}
