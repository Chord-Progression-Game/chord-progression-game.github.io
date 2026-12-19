// 調査モードの画面（説明・同意・質問・テスト・結果）。画面の部品だけ。何を出すかは、game/study/controller.js が決める。
//   ・1つの枠（上: 題と進み具合 / 中: 本文。スクロール / 下: ボタン）に、1ページずつ出す。スマホの縦・横でも、下のボタンは、いつも見える
//   ・テスト・質問の文は、ふつうの文字だけで出す（用語の青い下線・説明のポップアップは、使わない。答えのヒントになるため）
//   ・文は、game/study/texts.js・質問は game/study/survey.js
import { h, clear } from './dom.js';
import { STEP_LABELS, stepOf } from '../game/study/flow.js';
import { CONSENT, NUMBER_PAGE, RESUME, RESULT_TEXT, MODE_LABEL } from '../game/study/texts.js';
import { GMSI_CREDIT, GROUP_NAMES, missingAnswers } from '../game/study/survey.js';
import { levelName } from '../game/study/scoring.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of kids) if (c !== null && c !== undefined) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
const paras = (list, cls = 'st-p') => (list || []).map((t) => h('p', { class: cls }, t));
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);

export class StudyScreens {
  constructor({ root, mode = 'pilot', onEvent = () => {} }) {
    this.root = root; this.mode = mode; this.onEvent = onEvent;
    this.pid = ''; this.phase = 'intro';
    this._keys = null;
  }

  setIdentity({ pid, mode }) { if (pid !== undefined) this.pid = pid; if (mode) this.mode = mode; this._refreshTop(); }
  setPhase(phase) { this.phase = phase; this._refreshTop(); }

  // ---------------------------------------------------------------- 枠
  _top() {
    const cur = stepOf(this.phase);
    return h('header', { class: 'st-top' },
      h('b', { class: 'st-brand' }, 'CHORD LINES'), h('span', { class: 'st-title' }, '学習調査'), h('span', { class: 'st-mode', title: '調査の種類' }, MODE_LABEL[this.mode] || ''),
      h('ol', { class: 'st-steps', 'aria-label': '進み具合' }, ...STEP_LABELS.map((s, i) => h('li', { class: i < cur ? 'done' : i === cur ? 'on' : '', 'aria-current': i === cur ? 'step' : null }, s))),
      h('span', { class: 'st-pid' }, this.pid ? `参加者番号 ${this.pid}` : ''), this.pid ? h('span', { class: 'st-rec', title: '操作・答え・かかった時間を、記録しています（名前・声・映像は、記録しません）' }, '● 記録中') : null);
  }
  _refreshTop() {
    const old = this.root.querySelector('.st-top');
    if (old) old.replaceWith(this._top());
  }

  // 1ページを出す。body = 本文の部品の配列 / actions = [{ label, primary, disabled, onClick, id }]
  frame({ body = [], actions = [], wide = false, cls = '' } = {}) {
    this._offKeys();
    const main = h('main', { class: 'st-main' }, h('div', { class: `st-card${wide ? ' wide' : ''}${cls ? ' ' + cls : ''}` }, ...body));
    const foot = h('footer', { class: 'st-foot' }, h('div', { class: 'st-actions' }, ...actions.map((a) => this._btn(a))));
    clear(this.root).append(h('div', { class: 'st-wrap', dataset: { phase: this.phase, mode: this.mode } }, this._top(), main, foot));
    main.scrollTop = 0;
    return { main, foot, card: main.firstChild };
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
  hide() { this._offKeys(); clear(this.root); }

  // ---------------------------------------------------------------- 説明のページ（段階のはじめの案内・ひとこと）
  page({ title, tag = '', paras: ps = [], notes = [], actions = [], extra = [] }) {
    return this.frame({ body: [h('h2', { class: 'st-h' }, title), tag ? h('p', { class: 'st-tag' }, tag) : null, ...paras(ps), ...extra, ...paras(notes, 'st-note')], actions });
  }

  // ---------------------------------------------------------------- 説明と同意
  consent({ onAgree, onDecline }) {
    const C = CONSENT;
    const checks = C.checks.map((t, i) => h('label', { class: 'st-check' }, h('input', { type: 'checkbox', id: `st-consent-${i}`, onchange: () => sync() }), h('span', {}, t)));
    const list = (arr, cls = 'st-list') => h('ul', { class: cls }, ...arr.map((t) => h('li', {}, t)));
    const sync = () => this.setDisabled('st-agree', !checks.every((l) => l.querySelector('input').checked));
    const f = this.frame({
      cls: 'consent',
      body: [h('h2', { class: 'st-h' }, C.title, h('small', {}, C.sub)), ...paras(C.lead),
        h('h3', { class: 'st-h3' }, C.flowTitle), h('ol', { class: 'st-list num' }, ...C.flow.map((t) => h('li', {}, t))), h('p', { class: 'st-note' }, C.flowNote),
        h('h3', { class: 'st-h3' }, C.recordedTitle), list(C.recorded), h('p', { class: 'st-note' }, C.recordedNote),
        h('h3', { class: 'st-h3' }, C.useTitle), list(C.use),
        h('h3', { class: 'st-h3' }, C.freeTitle), list(C.free),
        h('div', { class: 'st-checks' }, ...checks)],
      actions: [{ label: C.decline, quiet: true, id: 'st-decline', onClick: () => onDecline() }, { label: C.agree, primary: true, id: 'st-agree', disabled: true, onClick: () => onAgree() }],
    });
    return f;
  }

  // 参加者番号のページ（同意のあと。音が出ることを確かめる）
  numberPage({ pid, onSound, onNext }) {
    const N = NUMBER_PAGE;
    const status = h('p', { class: 'st-note st-soundok', role: 'status' }, '');
    return this.frame({
      body: [h('h2', { class: 'st-h' }, N.title), h('p', { class: 'st-p' }, N.lead), h('div', { class: 'st-pidbig', id: 'st-pidbig' }, pid), ...paras(N.paras),
        h('div', { class: 'st-soundrow' }, h('button', { type: 'button', class: 'st-btn', id: 'st-sound', onclick: () => { const ok = onSound(); status.textContent = ok ? N.soundOk : N.soundNg; } }, N.soundBtn), status)],
      actions: [{ label: N.next, primary: true, id: 'st-next', onClick: () => onNext() }],
    });
  }

  // 前回の続き
  resume({ when, pid, onContinue, onFresh }) {
    return this.frame({
      body: [h('h2', { class: 'st-h' }, RESUME.title), h('p', { class: 'st-p' }, RESUME.para(when)), h('p', { class: 'st-note' }, `参加者番号 ${pid}`), h('p', { class: 'st-note' }, RESUME.freshNote)],
      actions: [{ label: RESUME.fresh, quiet: true, id: 'st-fresh', onClick: () => onFresh() }, { label: RESUME.cont, primary: true, id: 'st-continue', onClick: () => onContinue() }],
    });
  }

  // ---------------------------------------------------------------- 質問のページ
  // questions: survey.js の質問 / answers: いまの答え（書きかえる）/ credit: Gold-MSI の出典を出すか
  form({ title, intro = '', credit = false, questions, answers, submitLabel = 'つぎへ ▶', onSubmit, onBack = null, extra = [] }) {
    const ans = answers;
    const nodes = questions.map((q) => this._question(q, ans));
    const msg = h('p', { class: 'st-warn hidden', role: 'alert' }, 'まだ答えていない質問があります。');
    const submit = () => {
      const miss = missingAnswers(questions, ans);
      this.root.querySelectorAll('.st-q').forEach((el) => el.classList.toggle('missing', miss.includes(el.dataset.q)));
      msg.classList.toggle('hidden', miss.length === 0);
      if (miss.length) { const el = this.root.querySelector(`.st-q[data-q="${miss[0]}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' }); return; }
      onSubmit(ans);
    };
    return this.frame({
      wide: true, cls: 'form',
      body: [h('h2', { class: 'st-h' }, title), intro ? h('p', { class: 'st-p' }, intro) : null, msg, ...nodes, credit ? h('p', { class: 'st-credit' }, GMSI_CREDIT) : null, ...extra],
      actions: [onBack ? { label: '◀ もどる', quiet: true, id: 'st-back', onClick: () => onBack() } : null, { label: submitLabel, primary: true, id: 'st-submit', onClick: submit }].filter(Boolean),
    });
  }

  _question(q, ans) {
    const wrap = h('div', { class: `st-q t-${q.type}`, role: 'group', 'aria-labelledby': `st-qt-${q.id}`, dataset: { q: q.id } }, h('p', { class: 'st-qtext', id: `st-qt-${q.id}` }, q.text));
    const miss = () => wrap.classList.remove('missing');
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

  // ---------------------------------------------------------------- テスト（1問ずつ。答え合わせは出さない）
  // view = items.js の presentItem の結果 / onNext(選んだ選択肢の番号 or null) / selected: 前に選んでいた番号（もどったとき）
  quiz({ index, total, view, tag = '', onNext }) {
    let chosen;                                                                  // undefined = まだ / null = わからない / 数 = もとの選択肢の番号
    const buttons = [];
    const mark = () => buttons.forEach((b) => b.classList.toggle('on', b.dataset.idx === String(chosen === null ? -1 : chosen)));
    const pick = (v) => { chosen = v; mark(); this.setDisabled('st-next', false); };
    const optBtn = (o, k) => { const b = h('button', { type: 'button', class: 'st-opt', dataset: { idx: String(o.idx), pos: String(k) }, 'aria-pressed': 'false', onclick: () => pick(o.idx) }, h('i', {}, String(k + 1)), h('span', {}, o.text)); buttons.push(b); return b; };
    const dk = h('button', { type: 'button', class: 'st-opt dk', dataset: { idx: '-1', pos: String(view.options.length) }, onclick: () => pick(null) }, h('i', {}, '？'), h('span', {}, view.dontKnow)); buttons.push(dk);
    const f = this.frame({
      cls: 'quiz',
      body: [h('div', { class: 'st-qhead' }, h('b', { class: 'st-qno' }, `${index + 1} / ${total}`), h('span', { class: 'st-tag' }, tag), h('span', { class: 'st-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(index + 1) }, h('i', { style: { width: `${pct(index, total)}%` } }))),
        h('p', { class: 'st-stem', id: 'st-stem' }, view.stem), h('div', { class: 'st-opts', role: 'group' }, ...view.options.map(optBtn), dk)],
      actions: [{ label: index + 1 < total ? 'つぎへ ▶' : 'おわり ▶', primary: true, id: 'st-next', disabled: true, onClick: () => { if (chosen !== undefined) onNext(chosen); } }],
    });
    this._onKeys((e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) { const k = +e.key - 1; if (k < view.options.length) { pick(view.options[k].idx); e.preventDefault(); } else if (k === view.options.length) { pick(null); e.preventDefault(); } }
      else if (e.key === 'Enter' && chosen !== undefined && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); onNext(chosen); }
    });
    return f;
  }

  // 問題の一覧（正解つき。開発用 ?dev=1 のパネルから。問題・答えの確認のため。参加者には出さない）
  itemsPage({ bank, onBack }) {
    const groups = [['A', 'A 形（事前・事後のどちらか。順番は参加者番号で入れかえ）', bank.sets.range1], ['B', 'B 形（A 形の、もう一方）', bank.sets.range1], ['C', 'C 形（学習の途中の、短いテスト）', bank.sets.mid]];
    const body = [h('h2', { class: 'st-h' }, '問題の一覧（正解つき）', h('small', {}, `開発用・参加者には出ません ／ 問題集 ${bank.version}`)),
      h('p', { class: 'st-note' }, '◎ が正解です。画面では、選択肢の順番が、人ごとに入れかわります。A 形と B 形は、同じ単元・同じレベルで、問題も答えも別です。')];
    for (const [form, label, tpls] of groups) {
      body.push(h('h3', { class: 'st-h3' }, label));
      body.push(h('ol', { class: 'st-items' }, ...tpls.map((t) => bank.items.find((i) => i.tpl === t && i.form === form)).filter(Boolean).map((i) => h('li', {},
        h('span', { class: 'meta' }, `${i.ch} ／ ${i.topic} ／ レベル ${i.level}`), h('b', {}, i.stem),
        h('ul', {}, ...i.options.map((o, k) => h('li', { class: k === i.answer ? 'ans' : '' }, `${k === i.answer ? '◎' : '・'} ${o}`)))))));
    }
    return this.frame({ wide: true, cls: 'items', body, actions: [{ label: '◀ もどる', primary: true, id: 'st-items-back', onClick: onBack }] });
  }

  // ---------------------------------------------------------------- 結果（成長カード）
  result({ summary: s, mode, onFree, onEnd, free = true }) {
    const T = RESULT_TEXT;
    const have = s.pre.answered > 0 && s.post.answered > 0;
    const diff = s.diff;
    const gainText = !have ? '' : diff > 0 ? `${diff}問 ふえました` : diff === 0 ? '同じでした' : `${-diff}問 へりました（問題が、ちがうので、ゆれもあります）`;
    const scores = h('div', { class: 'st-scores' },
      h('div', { class: 'st-score' }, h('small', {}, '学ぶ前'), h('b', {}, String(s.pre.correct)), h('span', {}, `/ ${s.pre.total}問`)),
      h('div', { class: 'st-arrow', 'aria-hidden': 'true' }, '→'),
      h('div', { class: 'st-score post' }, h('small', {}, '学んだあと'), h('b', {}, String(s.post.correct)), h('span', {}, `/ ${s.post.total}問`)));
    const gain = have ? h('div', { class: `st-gain${diff > 0 ? ' up' : ''}` }, h('b', {}, diff > 0 ? `+${diff}` : diff === 0 ? '±0' : String(diff)), h('span', {}, gainText)) : null;
    const level = mode === 'main' && have ? h('div', { class: 'st-level' }, h('small', {}, 'コード力'), h('b', {}, levelName(s.level.pre)), h('i', {}, '→'), h('b', { class: 'post' }, levelName(s.level.post))) : null;
    // 成長の曲線（学ぶ前 → 途中 → 学んだあと。% で）
    const pts = [['学ぶ前', pct(s.pre.correct, s.pre.total), s.pre.answered > 0], ['途中', pct(s.mid.correct, s.mid.total), s.mid.answered > 0], ['学んだあと', pct(s.post.correct, s.post.total), s.post.answered > 0]];
    const W = 300, H = 120, x = (i) => 40 + i * 110, y = (v) => 100 - v * 0.8;
    const curve = svg('svg', { class: 'st-curve', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '成長の曲線（正答の割合）' },
      svg('line', { x1: 20, y1: 100, x2: 290, y2: 100, class: 'ax' }), svg('line', { x1: 20, y1: 20, x2: 290, y2: 20, class: 'ax dash' }),
      svg('polyline', { class: 'ln', points: pts.filter((p) => p[2]).map((p, _, a) => `${x(pts.indexOf(p))},${y(p[1])}`).join(' ') }),
      ...pts.flatMap((p, i) => (p[2] ? [svg('circle', { cx: x(i), cy: y(p[1]), r: 5, class: 'pt' }), svg('text', { x: x(i), y: y(p[1]) - 10, 'text-anchor': 'middle', class: 'v' }, `${p[1]}%`)] : [])),
      ...pts.map((p, i) => svg('text', { x: x(i), y: 116, 'text-anchor': 'middle', class: 'l' }, p[0])));
    const chapters = h('div', { class: 'st-chs' }, ...s.byChapter.map((c) => h('div', { class: 'st-ch' },
      h('span', { class: 'n' }, c.name), h('span', { class: 'b' }, h('i', { class: 'pre', style: { width: `${pct(c.pre.correct, c.pre.total)}%` } }), h('i', { class: 'post', style: { width: `${pct(c.post.correct, c.post.total)}%` } })),
      h('span', { class: 'c' }, `${c.pre.correct}/${c.pre.total} → ${c.post.correct}/${c.post.total}`))));
    const prac = s.practical.pre && s.practical.post ? h('div', { class: 'st-row' }, h('b', {}, 'メロディにコードをつける'), h('span', {}, `ぶつかる場所 ${s.practical.pre.clash}か所 → ${s.practical.post.clash}か所`)) : null;
    const sf = s.self.pre && s.self.post ? h('div', { class: 'st-row' }, h('b', {}, '自信（コード進行を並べる）'), h('span', {}, `${s.self.pre.S1} → ${s.self.post.S1}（7段階）`)) : null;
    const tm = h('div', { class: 'st-row' }, h('b', {}, '学習にかかった時間'), h('span', {}, `音楽理論の基礎 ${Math.round(s.minutes.theory)}分 ／ チュートリアル ${Math.round(s.minutes.tutorial)}分`));
    const obs = mode === 'pilot' ? h('details', { class: 'st-obs' }, h('summary', {}, '観察する人向けの情報（パイロットだけ）'),
      h('p', {}, `形: ${s.forms.pre} → ${s.forms.post} ／ メロディ: ${s.melodies.pre} → ${s.melodies.post} ／ 問題集 ${s.bank}`),
      h('p', {}, `途中のテスト ${s.mid.correct}/${s.mid.total} ／ 音楽的訓練の点 ${s.mt === null ? '—' : s.mt}（7〜49）／ 区分 ${s.group ? GROUP_NAMES[s.group] : '決まっていません'} ／ 使いやすさ（SUS）${s.sus === null ? '—' : s.sus}`),
      h('p', {}, `ゲイン ${s.gain === null ? '—' : Math.round(s.gain * 100) / 100} ／ 全体 ${Math.round(s.minutes.total)}分`)) : null;
    const status = h('p', { class: 'st-note st-send', id: 'st-send', role: 'status' }, T.sending);
    const lead = mode === 'pilot' ? T.freeLeadPilot : T.freeLead;
    const f = this.frame({
      wide: true, cls: 'result',
      body: [h('h2', { class: 'st-h' }, T.title), h('p', { class: 'st-p' }, T.lead), scores, gain, level, h('div', { class: 'st-plot' }, curve, h('p', { class: 'st-note' }, T.noteMid)), chapters, prac, prac ? h('p', { class: 'st-note' }, T.notePrac) : null, sf, tm, obs, status,
        free ? h('p', { class: 'st-p st-freelead' }, lead) : null],
      actions: [{ label: T.endBtn, quiet: true, id: 'st-end', onClick: () => onEnd() }, free ? { label: T.freeBtn, primary: true, id: 'st-free', onClick: () => onFree() } : null].filter(Boolean),
    });
    return { ...f, status };
  }

  setSendStatus(kind) {
    const el = this.root.querySelector('#st-send');
    if (!el) return;
    el.textContent = kind === 'sent' ? RESULT_TEXT.sent : kind === 'unsent' ? RESULT_TEXT.unsent : kind === 'file' ? RESULT_TEXT.file : RESULT_TEXT.sending;
    el.dataset.state = kind;
  }
}

// 開発用の、段階へ移るパネル（?dev=1）。参加者には、出さない
export function mountDevPanel({ phases, onJump, onFill, onItems = null, getPhase }) {
  const old = document.getElementById('study-dev');
  if (old) old.remove();
  const sel = h('select', { id: 'study-dev-select', 'aria-label': '段階' }, ...phases.map((p) => h('option', { value: p }, p)));
  const box = h('div', { id: 'study-dev', title: '開発用（?dev=1）。調査の段階へ移る' },
    h('b', {}, '調査（開発用）'), sel,
    h('button', { type: 'button', id: 'study-dev-go', onclick: () => onJump(sel.value) }, '移る'),
    h('button', { type: 'button', id: 'study-dev-fill', onclick: () => onFill() }, 'デモの答えを入れる'),
    onItems ? h('button', { type: 'button', id: 'study-dev-items', onclick: () => onItems() }, '問題一覧（正解つき）') : null,
    h('span', { id: 'study-dev-now' }, ''));
  document.body.append(box);
  const sync = () => { const p = getPhase(); const now = document.getElementById('study-dev-now'); if (now) now.textContent = p || ''; };
  setInterval(sync, 700);
  return box;
}
