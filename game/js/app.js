// ゲーム全体の組み立て。部品をつなぐだけで、ルールは game/game.js、判定は core/tricks.js にある。
//   流れ: 起動（クリックで音が使える）→ タイトル（背景で、デモが自動で進行を組み立てて鳴らす）
//         → チュートリアル / チュートリアルを選ぶ / メロディーにコードをつける / チャレンジステージ / フリープレイ / タイムアタック（内部の名前は 'challenge'）→ 結果
import { ChordTable } from './core/chords.js';
import { voiceChord, BASE_C_DEFAULT } from './core/voicing.js';
import { SceneManager } from './render/scene.js';
import { AudioEngine, masterGainFor } from './audio/engine.js';
import { Sfx } from './audio/sfx.js';
import { Game } from './game/game.js';
import { STAGES, FREE_STAGE, CHALLENGE_STAGE } from './game/stages.js';
import { TRIAL_STAGES, nextTrialAfter } from './game/trials.js';
import { loadSave, writeSave, resetSave, DEFAULT_MIX } from './game/save.js';
import { HUD, enablePoseIcons } from './ui/hud.js';
import { renderPoseIcons, injectPoseIconCss } from './render/figureicons.js';
import { createRecorder } from './net/recorder.js';
import { Screens } from './ui/screens.js';
import { Input } from './ui/input.js';
import { DeviceLink, bridgeAvailable } from './net/device.js';
import { CloudLibrary, loadCloudConfig } from './net/cloud.js';
import { LibraryLink, mergeUserPatterns, libraryChanges, isUserPatternId } from './net/library.js';
import { decodeShare, sanitizeShared, sanitizeLocal, mergeIntoLibrary, removeFromLibrary } from './net/share.js';
import { LibImport } from './ui/libimport.js';
import { poseForChord } from './core/figuremap.js';
import { readingOf } from './core/theory.js';
import { buildArt } from './ui/slideart.js';          // 調査モードの説明のページの図（盤・駒・鍵盤）
import { SoundMenu } from './ui/soundmenu.js';
import { HowTo } from './ui/howto.js';
import { TutorialSlides } from './ui/tutorialslides.js';
import { trimSlides } from './game/tutorial_slides.js';
import { GlossaryPop } from './ui/glossarypop.js';
import { VolumeMenu } from './ui/volumemenu.js';
import { SeekBar } from './ui/seekbar.js';
import { MelodyView } from './ui/melodyview.js';
import { BuildView } from './ui/buildview.js';                        // 調査モードの課題「コード進行をつくる」の帯（メロディの帯と同じ入れ物）
import { PresetMenu } from './ui/presetmenu.js';
import { PresetStore, placementPlan, applyMelodyPlan } from './game/presets.js';
import { MelodyDoc } from './game/usermelody.js';
import { MelodyStudio } from './ui/melodystudio.js';
import { TrickDetail } from './ui/trickdetail.js';
import { ChordStore } from './game/chordstore.js';
import { ChordLab } from './ui/chordlab.js';
import { ChordMenu } from './ui/chordmenu.js';
import { watchLayout, isPhone, isPortraitPhone, isTouchDevice } from './ui/layout.js';
import { MELODY_STAGES } from './game/melodies.js';
import { VERDICT } from './core/melody.js';
import { INSTRUMENTS, instrumentName } from './audio/instruments.js';
import { setCustomProgressions, instanceKey } from './core/tricks.js';
import { ScoreFx } from './ui/scorefx.js';
import { Haptics, makeIosTicker, makeIosSwitchLayer, isIosDevice } from './ui/haptics.js';
import { scoreDelta } from './core/scorediff.js';
import { $, $$, h } from './ui/dom.js';
import { TheoryCourse } from './ui/theorycourse.js';
import { CoachMarks } from './ui/coachmarks.js';
import { StudyController } from './game/study/controller.js';          // 調査モード（?study=pilot / main）。ふだんの遊びには、何も影響しない
import { modeOf as studyModeOf } from './game/study/flow.js';
import { startPhrases, plainText } from './ui/phrases.js';          // 日本語の文を、言葉の途中で折らない（Safari 用。Chrome は css だけでできる）
import { StudyScreens } from './ui/studyscreens.js';
import { kindLabel } from './ui/kindlabel.js';

// 固有進行は 1番から始める。Ⅴ・Ⅲ7・Ⅰ7 などを 1番（冒頭）に置くと「？」になるので、デモでは避ける
const DEMO_SEQUENCES = [
  { chords: ['ⅣM7', 'Ⅴ7', 'Ⅲm7', 'Ⅵm7'], instrument: 'piano' },                       // 王道進行
  { chords: ['Ⅵm', 'Ⅳ', 'Ⅴ', 'Ⅰ'], instrument: 'drive' },                              // 小室進行 + Ⅴ-Ⅰ終止 のコンボ
  { chords: ['Ⅱm7', 'Ⅴ7', 'ⅠM7', 'Ⅵm7'], instrument: 'epiano' },                        // ツーファイブワン
  { chords: ['ⅣM7', 'Ⅲ7', 'Ⅵm7', 'Ⅴm7', 'Ⅰ7'], instrument: 'strings' },                // 丸サ進行（完全な形）
  { chords: ['Ⅵm', 'Ⅴ', 'Ⅳ', 'Ⅲ7'], instrument: 'guitar' },                            // アンダルシア進行
];

async function main() {
  const [chordsJson, presets] = await Promise.all([fetch('./data/chords.json').then((r) => r.json()), fetch('./data/presets.json').then((r) => r.json()), startPhrases().catch(() => false)]);
  const table = new ChordTable(chordsJson);
  const save = loadSave();
  const melodyDoc = new MelodyDoc((save.userMelody || {}).notes || []);                  // フリープレイの、自分でつくった（自動でつけた）メロディ
  const canvas = $('#gl');
  const scene = new SceneManager(canvas);
  watchLayout(({ phone, portrait, region, inset, labelTop, labelBottom }) => { scene.setPhoneMode(phone, portrait); scene.setBoardRegion(region); scene.setTopInset(inset); scene.setLabelTop(labelTop); scene.setLabelBottom(labelBottom); });          // スマホ（縦持ち・横持ち）: 盤の位置・大きさを、見える場所（上のバー・得点・メロディの帯の下〜トレイの上）のまん中に
  const chordStore = new ChordStore(save, table);                                          // 自作コード・編集したコード（フリープレイだけで見える。table.setMode）
  const game = new Game({ table, presets, save });
  document.body.classList.toggle('figures', scene.figuresOn);                              // 駒の上の人型（?figures=0 で切る）
  enablePoseIcons(scene.figuresOn);                                                         // 下の駒のカードも、同じ姿勢の人型の絵に
  const hud = new HUD({ table, save });
  // 理論の助け（2026-12-01 夜）: 用語の説明（理由・オリジナルの欄・フリープレイのガイドの文）を、出す・かくす。入口で、初心者モード・経験者モードに分けず、ここで、いつでも切りかえる。はじめは ON
  const applyHelp = () => hud.setHelp(save.help !== false);
  applyHelp();
  // 点が動いた理由（2026-12-01 夜）: 駒を置く・外す・動かしたとき、その駒の頭の上に、「+点数 理由」の札（core/scorediff.js が差を計算・ui/scorefx.js が出す）
  const scorefx = new ScoreFx({
    layer: $('#score-fx'), scene, maxCards: 1, maxLines: () => (isPhone() ? 2 : 3), compact: () => isPhone(), occupied: () => game.board.map((id, i) => (id === null || id === undefined ? -1 : i)).filter((i) => i >= 0),         // スマホは、盤が小さいので、札も、小さく・短く（2行 + 残り）。盤の絵にかけない場所に出す（2026-12-01 夜のご指摘）
    minTop: () => Math.max(0, ...['topbar', 'seekbar'].map((id) => { const b = document.getElementById(id), r = b && b.getBoundingClientRect(); return r && r.height ? r.bottom + 4 : 0; })),
    maxBottom: () => { const tray = document.getElementById('tray-wrap') || document.getElementById('tray'); return tray ? tray.getBoundingClientRect().top : window.innerHeight; },       // 下の駒のトレイには、かけない（上の「演奏 ON・全部消す…」の道具の行も、ふくめて）
    avoid: () => {                                                                      // かぶせたくない場所: 技のスタンプ・3D の技の名前の枠
      const out = [];
      const st = document.querySelector('#stamp-layer .stamp:not(.gone)');
      if (st) { const r = st.parentElement.getBoundingClientRect(); out.push([r.left + st.offsetLeft, r.top + st.offsetTop, r.left + st.offsetLeft + st.offsetWidth, r.top + st.offsetTop + st.offsetHeight, 8]); }          // 出てくる動き（6px 上から）の途中でなく、落ち着いた場所で。5つ目 = 重さ（技の帯は、点の理由の札より、先に読むもの。かくさない）
      const cb = document.getElementById('clear-bar');
      if (cb && !cb.classList.contains('hidden')) { const r = cb.getBoundingClientRect(); out.push([r.left - 4, r.top - 4, r.right + 4, r.bottom + 4, 20]); }
      for (const ins of [...game.analysis.instances, ...(game.analysis.oddities || [])]) {
        const r = scene.labelScreenRect(ins);
        if (r) out.push([r.x - r.w / 2, r.y - r.h / 2, r.x + r.w / 2, r.y + r.h / 2]);
      }
      for (const id of ['side', 'guide', 'melody-roll']) {                              // 右の欄（得点・技の一覧）・左のガイドにも、かけない（スマホの横持ちは、盤の左右に、いつも立つ）。メロディの帯にも（「できた！ 採点する」のボタンにかぶっていた）
        const el = document.getElementById(id);
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight) out.push([r.left, r.top, r.right, r.bottom, 20]);
      }
      return out;
    },
  });
  if (scene.figuresOn) setTimeout(() => { const icons = renderPoseIcons(); injectPoseIconCss(icons); scene.setPoseIcons(icons); app.poseIcons = icons; }, 30);       // 小さな絵（下のカード・「→」の駒のうすい影・ヒントの札）は、別の小さな WebGL で、一度だけ作る（最初の表示を待たせない）
  const screens = new Screens();
  const buildView = new BuildView({ root: $('#melody-roll'), onDone: () => finishBuild(true), onGiveUp: () => finishBuild(false) });
  const melodyView = new MelodyView({ root: $('#melody-roll'), table, onPick: (k) => { if (game.analysis && game.analysis.melody) hud.showMelodyStep(game.analysis.melody.steps[k]); }, onDone: () => finishMelody(), seek: { begin: () => seekOps.begin(null, 64), move: (p) => seekOps.move(p), end: (p) => seekOps.end(p) } });          // 帯を押す・なぞると、演奏の位置が動く（シークバーと同じ）
  const hintsParam = new URLSearchParams(location.search).get('hints');            // ?hints=0 / ?hints=1 で、はじめの状態を決める（テスト・動作確認用）。なければ、保存してある好み（はじめは ON）
  const hintsDefault = hintsParam === '0' ? false : hintsParam === '1' ? true : save.hints !== false;
  const app = { clearDelayOverride: null, table, presets, save, scene, game, hud, screens, engine: null, sfx: null, muted: false, hintsPref: hintsDefault, state: 'splash', paused: false, playing: true, demoToken: 0, challengeDone: false, formedAt: new Map(), device: null, marks: { primary: [], advanced: [], guide: null }, melodyView, melodyDoc, chordStore, editPick: false, study: null };
  window.__app = app;
  app.scorefx = scorefx;
  // 振動（2026-12-01 夜）: スマホ（Android の Chrome など）で、駒を置く・技が決まる・「？」が出る・クリアしたときの手ごたえ（ui/haptics.js）。iPhone は、この仕組みがないので、何も起きない（設定の行も出ない）
  //   iPhone（2026-12-01 夜）: ユーザーの iPhone で、「本物のスイッチを、指で直接さわる」方法だけ、触覚があった（確認ページの C・D）。駒・盤に、ほぼ透明な本物のスイッチをかぶせる（ui/haptics.js の makeIosSwitchLayer）。
  //   URL: ?haptics=0 = スイッチを置かない / ?haptics=ios-touch = iPhone でなくても、スイッチを置く（テスト用）/ ?haptics=ios = 前の実験（プログラムから切りかえる。効かない見込み）
  const hapParam = new URLSearchParams(location.search).get('haptics');
  const iosTry = hapParam === 'ios';                                                           // iPhone の触覚の実験（非公式。プログラムから切りかえる方法。docs/haptics.md）
  const iosLayer = hapParam !== '0' && !iosTry && (hapParam === 'ios-touch' || (isIosDevice() && typeof navigator.vibrate !== 'function')) ? makeIosSwitchLayer({ doc: document, win: window }) : null;          // iPhone の Safari には navigator.vibrate がない（あれば、そちらを使う）
  const haptics = new Haptics({ touch: isTouchDevice, enabled: save.haptics !== false, ios: iosTry ? makeIosTicker(document) : null, iosTouch: iosLayer });
  app.haptics = haptics; app.iosLayer = iosLayer;
  { const op = new URLSearchParams(location.search).get('hxop'); if (iosLayer && op !== null && op !== '' && Number.isFinite(Number(op))) document.documentElement.style.setProperty('--hx-op', String(Math.max(0, Math.min(1, Number(op))))); }          // ?hxop=0.02 など: スイッチの透明度を変える（動作確認用。はじめは 0.004 = 見えない）
  // 下の駒（トレイ）には、スイッチを置かない（2026-12-03）。以前は、駒の1つ1つに重ねていたが、iPhone のスイッチは、指の横の動きを「つまみを動かす操作」として受け取るので、
  //   トレイを横になぞってもスクロールせず、ゲームには、駒をつかんで動かしたように届いた（被験者の記録: 横に大きくなぞった操作が 20回以上・トレイは一度も動かず。2人目の「駒をつかんでしまう」）。
  //   振動は、盤のスイッチ（駒を選んだあと、盤をさわって置くとき）と、音量のメニューの「ここをさわる」で出る
  let lastPlayerAt = -1e9;                                                         // プレイヤー（指・マウス）が、最後に、盤の駒を動かした時刻。技・「？」・クリアの震えは、その直後（同じ操作の結果）だけ
  const playerRecently = () => performance.now() - lastPlayerAt < 250;
  app.recorder = createRecorder(app);                                                      // 遊びの記録（開発用）: URL に ?rec=... を付けたときだけ。ふだんは null（docs/play_recording.md）

  const audioOn = () => !!app.engine && app.engine.ctx.state !== 'closed';

  // ============================================================ 音
  // 0.5秒の無音（8ビット・8000Hz）を、くり返す <audio>（iPhone の消音スイッチ対策。startAudio を見る）
  function silentLoop() {
    const n = 4000, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer);
    const w = (o, str) => { for (let i = 0; i < str.length; i++) buf[o + i] = str.charCodeAt(i); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
    dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true);
    buf.fill(128, 44);
    const a = new Audio(URL.createObjectURL(new Blob([buf], { type: 'audio/wav' })));
    a.loop = true; a.volume = 0.01; a.setAttribute('playsinline', '');
    return a;
  }
  async function startAudio() {
    // iPhone: 本体の「消音スイッチ」がオンでも、ゲームの音が鳴るように、音の使い方を「再生」にする（対応していない端末では、何もしない）。
    //   古い iOS 用に、iPhone・iPad だけ、ごく短い無音の <audio> を、くり返し再生する（Web Audio が、消音スイッチの影響を受けなくなると言われている。実機での確認は、まだ）。
    //   ※ 長さのない（データが空の）音を、くり返すと、ブラウザが固まるので、0.5秒ぶんの、ちゃんとした無音を作る
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 何もしない */ }
    if (/iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)) {
      try { app.keepAlive = silentLoop(); app.keepAlive.play().catch(() => {}); } catch (e) { /* 何もしない */ }
    }
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    await ctx.resume();
    // ホーム画面にもどる・画面を消すなどで、止まった音を、もどってきたときに、再開する（iPhone は、止めてしまう）
    const wake = () => { if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {}); if (app.keepAlive && app.keepAlive.paused) app.keepAlive.play().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
    window.addEventListener('pointerdown', wake, { passive: true });
    const engine = new AudioEngine(ctx, table, presets);
    $('#loading').classList.remove('hidden');
    await engine.load('./audio/', (p) => { $('#loading-bar').style.width = `${Math.round(p * 100)}%`; });
    engine.getBoard = () => game.board;
    engine.getSplit = () => game.split;
    engine.wantLoopSteps = wantLoopSteps;
    engine.onStepScheduled = onStepScheduled;
    app.engine = engine; app.sfx = new Sfx(engine);
    applyVolume();                                    // 保存してあった音量を、すぐ反映する
    engine.setVoicing(effectiveVoicing());           // 保存してあった、和音のつなぎ方（ふつう・スムーズ）も
    engine.setBpm(game.stage ? game.stage.bpm : 120);
  }

  // ============================================================ 音色・ビート・バッキング（上のバーの「♪」）
  // 選べるもの = もとからある音色・ビート・バッキング + リズム・コード編集の画面から届いたユーザーのもの。ユーザーが選んだものが、ステージの標準より優先
  const stageDefaults = () => { const st = game.stage || {}; return { instrument: st.instrument || 'piano', drum: st.drumId ?? 2, backing: st.backingId ?? 1 }; };
  function effectiveSound() {
    const sp = save.sound || {}, d = stageDefaults();
    const ok = (list, id) => id === 0 || list.some((p) => p.id === id);
    return {
      instrument: INSTRUMENTS.some((i) => i.id === sp.instrument) ? sp.instrument : d.instrument,
      drum: sp.drum != null && ok(presets.drums, sp.drum) ? sp.drum : d.drum,           // 選んでいたユーザーのパターンが消されたら、標準に戻す
      backing: sp.backing != null && ok(presets.backings, sp.backing) ? sp.backing : d.backing,
    };
  }
  function applySound() {
    const s = effectiveSound();
    if (app.engine) { app.engine.setInstrument(s.instrument); app.engine.setPatterns({ drumId: s.drum, backingId: s.backing }); app.engine.setVoicing(effectiveVoicing()); }
    soundMenu.render();
  }
  // 和音のつなぎ方（ステージの標準はない。ユーザーが選んだものだけ。ふつう / スムーズ（中）/ スムーズ（大））
  const VOICINGS = [
    { id: 'off', name: '普通', desc: 'ルートの高さを決めて、その上に和音を重ねる（いつもの音）' },
    { id: 'mid', name: 'スムーズ（中）', desc: 'ルートが4度・5度で動くときだけ、前の和音から近い音へつなぐ（例: Dm7 → G7 → CM7 = DFAC → DFGB → CEGB）' },
    { id: 'high', name: 'スムーズ（大）', desc: '全部の和音を、内声の動きが一番少なくなるようにつなぐ' },
  ];
  const effectiveVoicing = () => { const v = (save.sound || {}).voicing; return VOICINGS.some((o) => o.id === v) ? v : 'off'; };
  const soundModel = () => {
    const sp = save.sound || {}, e = effectiveSound();
    const opts = (list) => [{ id: 0, name: 'なし' }, ...list.map((p) => ({ id: p.id, name: p.name, user: !!p.user }))];
    return {
      instrument: { value: e.instrument, isStageDefault: sp.instrument == null, options: INSTRUMENTS },
      drum: { value: e.drum, isStageDefault: sp.drum == null, options: opts(presets.drums) },
      backing: { value: e.backing, isStageDefault: sp.backing == null, options: opts(presets.backings) },
      voicing: { value: effectiveVoicing(), isStageDefault: false, options: VOICINGS },
    };
  };
  const soundMenu = new SoundMenu({
    root: $('#soundmenu'), button: $('#btn-soundmenu'), label: $('#sound-menu-label'), getModel: soundModel,
    onPick: (kind, id) => {
      save.sound = Object.assign({ instrument: null, drum: null, backing: null, voicing: 'off' }, save.sound, { [kind]: id }); writeSave(save);
      applySound();
      if (kind === 'instrument' && app.engine && !app.muted) app.engine.audition(table.byName('Ⅰ').id);        // 音色を変えたら、すぐ聴ける
    },
    onReset: () => { save.sound = { instrument: null, drum: null, backing: null, voicing: effectiveVoicing() }; writeSave(save); applySound(); hud.toast('音はステージの標準に戻しました（和音のつなぎ方は、そのまま）'); },
    onImport: () => libImport.open(),                       // 公開ページ: リズム・コード編集の内容の取り込み
  });
  app.soundMenu = soundMenu;

  // リズム・コード編集の画面で、名前をつけて「ゲームに送った」内容（ドラム・バッキング・固有進行）。変わるたびに、すぐ届く
  let libraryFirst = true;
  function applyLibrary(lib, prev) {
    mergeUserPatterns(presets, lib);
    setCustomProgressions(lib.progressions);
    game.refreshAnalysis();
    hud.setCollection(game.collection());
    if (typeof renderTitleCollection === 'function' && app.state === 'title') renderTitleCollection();
    applySound();
    if (libraryFirst) { libraryFirst = false; return; }
    for (const c of libraryChanges(prev, lib).slice(0, 3)) hud.toast(`${c.label}「${c.name}」を${c.isNew ? '受け取りました' : '更新しました'}`);
  }
  // 公開ページ（https）: ブリッジがないので、リズム・コード編集の内容は、リンク・ファイル・貼り付けで「取り込んで」、ブラウザに保存する（net/share.js・ui/libimport.js）
  const chordNames = table.baseList.filter((c) => !c.isRepeat).map((c) => c.name);
  save.library = sanitizeLocal(save.library, chordNames);
  // 公開ライブラリ: リズム・コード編集の画面（自分の Mac）から、全端末へ、リアルタイムで届く、ドラム・バッキング・進行（game/cloud.json に url があるときだけ。net/cloud.js）
  const cloud = new CloudLibrary({ chordNames, onChange: () => { save.cloudRaw = cloud.raw; writeSave(save); app.library.reloadLocal(); if (libImport.isOpen) libImport.renderList(); } });
  cloud.restore(save.cloudRaw);                                          // 前に届いたものを、先に使う（つながらない場所でも、使える）
  app.cloud = cloud;
  document.addEventListener('visibilitychange', () => { if (document.hidden) cloud.pause(); else cloud.resume(); });          // 隠れたタブは、つなぎっぱなしを閉じる（同時接続を、むだに使わない）
  app.library = new LibraryLink({ onChange: applyLibrary, local: () => save.library, cloud: () => cloud.lib });
  async function startCloud() {
    const cfg = await loadCloudConfig();
    if (!cfg) { if (cloud.count()) app.library.reloadLocal(); return; }
    if (bridgeAvailable() && !/^http:/.test(cfg.url)) return;           // ブリッジのある、自分のパソコン: ブリッジのライブラリが本物。公開のものは、使わない（テストの上書きは、127.0.0.1 の http）
    if (bridgeAvailable()) app.library.forceLocal = true;
    // 記録の参加者のページ（?rec・?study）は、公開ライブラリを受け取らない: Firebase の同時接続（無料枠は 100）を使わない・全員、同じ条件で遊ぶ（2026-12-12）
    if (!new URLSearchParams(location.search).has('rec') && !studyModeOf(location.search)) cloud.start(cfg);
    app.library.reloadLocal();
  }

  // 演奏のループの長さ。チュートリアルで、お手本も、置いた駒も、4つの場所（1〜4番）におさまるあいだは、4ステップでループする（5〜8番の空きを待たない）。
  // 5番以降に駒を置くと、次の周回から、8ステップに戻る。フリープレイ・タイムアタック・チャレンジステージ・タイトルは、いつも8ステップ
  function wantLoopSteps() {
    if (game.mode !== 'tutorial' || !game.stage) return 8;
    const need = (game.stage.solution || []).reduce((m, [slot]) => Math.max(m, slot + 1), 0);
    let used = 0;
    game.board.forEach((x, i) => { if (x !== null) used = i + 1; });
    return Math.max(need, used) > 4 ? 8 : 4;
  }

  // ステージの途中で、技の最後のコードが鳴る瞬間に、ごく小さく「きらっ」（技が通った合図）
  function onStepScheduled(info) {
    if (!app.sfx || app.muted) return;
    for (const ins of game.analysis.instances) {
      if (ins.generic || ins.endFirst !== info.step) continue;
      const born = app.formedAt.get(`${ins.id}|${ins.startPos}|${ins.endPos}`) || 0;
      if (performance.now() - born < 2500) continue;
      const c = table.byName(ins.chords[ins.chords.length - 1]);
      if (c) app.sfx.trick(info.time, voiceChord(c, BASE_C_DEFAULT + 12 * app.engine.octave, -1, false).notes, 0.38, false);
    }
  }

  function handleAudioEvent(e) {
    if (e.type === 'step') {
      scene.setPlayhead(e.step);
      scene.glowPiece(e.step, 1);
      const inside = new Set();                                                       // いま、演奏の位置が通っている技（囲みと、右の欄の行を、通っているあいだ、光らせる）
      for (const ins of game.analysis.instances) {
        if (!ins.positions.includes(e.step)) continue;
        inside.add(instanceKey(ins));
        if (!ins.generic && ins.endFirst === e.step) scene.highlightInstance(ins, 1);
      }
      scene.setPlayingInstances(inside); hud.setPlaying(inside);
    } else if (e.type === 'half') scene.glowPiece(e.step, 1, 1);                     // 分割したマスの、2拍目（後半の駒）
    else if (e.type === 'beat') scene.beatPulse(e.beat === 0 ? 1 : 0.55);
    else if (e.type === 'stop') { scene.setPlayhead(-1); scene.setPlayingInstances(null); hud.setPlaying(null); }
  }

  // ============================================================ ゲームのイベント → 画面・音
  // 点が動いた理由を出すための記録: 前の判定・このあいだに動かした駒の位置・プレイヤーの操作でない変化（プリセット・復元・デモなど）があったか
  let fxPrev = null, fxTouched = [], fxSkip = false;
  const fxNote = (e) => { if (e.source === 'player' || e.source === 'device') fxTouched.push(e.slot); else fxSkip = true; };
  function fxAfter(result) {
    const prev = fxPrev; fxPrev = result;
    const touched = fxTouched, skip = fxSkip; fxTouched = []; fxSkip = false;
    if (!prev || skip || !touched.length || game.demoMode || app.state !== 'play') return;     // ステージの始まり・プリセット・デモ・実機の初回の読み込みなど、プレイヤーの操作でない変化は、出さない
    const d = scoreDelta(prev, result);
    if (!d.items.length) return;
    hud.showDelta(d.total);
    if (touched.length <= 2 && !(game.mode === 'melody' && isPortraitPhone())) { const slot = touched[touched.length - 1]; setTimeout(() => { if (app.state === 'play') scorefx.show(d, slot); }, 0); }       // 3つ以上いっぺんに動いたとき（全部消す・まとめて置くなど）は、札は出さず、得点の横の増減だけ。スマホの縦持ちのメロディのモードも、札は出さない（帯と盤で場所がいっぱいで、手前の段のマスを、4秒ふさいでいた。相性の点は帯に、技はスタンプに出る。2026-12-28）。技のスタンプ（このあと、同じ判定の中で出る）を避けて置くために、少しあとに出す
    if (app.recorder) app.recorder.log('fx', { slot: touched[touched.length - 1], n: touched.length, total: d.total, items: d.items.slice(0, 6).map((x) => [x.label, x.points]) });
  }
  game.on('stage', ({ stage }) => {
    fxPrev = null; fxTouched = []; fxSkip = false; scorefx.clear(); stopExample(false);
    for (let i = 0; i < 8; i++) { scene.setPiece(i, null); scene.setPiece2(i, null); }
    scene.setGhosts(null, []); scene.setGuide(null);
    app.marks = { primary: [], advanced: [], guide: null };
    void stage;
  });
  // 盤の駒を、ゲームの状態（前半・後半）から、すべて描き直す。駒の見た目（名前・色・形）が変わったとき（自作コード・編集）に使う。
  //   分割したマスは、前半を半分の大きさにして、後半の駒も、出しなおす（前半だけ描き直すと、正方形にもどって、後半の駒に重なる）
  function redrawPieces() {
    for (let i = 0; i < 8; i++) {
      const id = game.board[i], id2 = game.split[i];
      const first = id !== null && id !== undefined && table.byId(id) ? table.byId(id) : null;
      const second = first && id2 !== null && id2 !== undefined && table.byId(id2) ? table.byId(id2) : null;
      scene.setPiece(i, first, { animate: false, half: !!second });
      scene.setPiece2(i, second, { animate: false });
    }
    scene.refreshFigures();                                                         // 「→」の駒の、うすい影も、作りなおす
  }
  game.on('board', (e) => {
    fxNote(e);
    if (e.source === 'player' && !game.demoMode) { lastPlayerAt = performance.now(); haptics.play(e.id !== null ? 'place' : 'remove'); }       // 指で置く・はずす: 軽い「コツ」
    scene.setPiece(e.slot, e.id !== null ? table.byId(e.id) : null, { animate: e.id !== null && e.source !== 'restore' && !e.slid, half: game.isSplit(e.slot) });
    if (app.sfx && !app.muted && e.source !== 'demo-silent' && e.source !== 'device-sync' && e.source !== 'preset' && e.source !== 'chordbook') { if (e.id !== null) app.sfx.place(); else app.sfx.remove(); }       // プリセットの呼び出しは、まとめて1回だけ鳴らす（applyPreset）
    if (presetMenu.isOpen) presetMenu.refresh();
    if (studio.isOpen) studio.refresh();
    if (e.source === 'device' && e.id !== null) previewPlaced(e.id);                // 実機の盤に駒を置いた: そのコードを、ちょっとだけ聴かせる（演奏中は、小さく）
    if (e.id !== null) { /* ヒントは、そのまま次の判定で更新される */ }
    // タイムアタック（内部の名前は challenge）: 最初の駒を置いたときに、タイマーが始まる（実機の盤に、もともと置いてあった駒の読み込みでは、始めない）
    if (game.mode === 'challenge' && !game.timerRunning && !app.challengeDone && e.id !== null && (e.source === 'player' || e.source === 'device')) { game.startTimer(); hud.toast('スタート！ 90秒'); }
    if (app.device && app.device.live && e.source !== 'device') { /* 実機の盤を見ているときは、画面での操作は無効（トレイも隠している） */ }
  });
  // 分割したマス（前半・後半）の、後半の駒が変わった。前半の駒の大きさ（半分）を、そろえて、後半の駒を出す・取りのぞく
  game.on('split', (e) => {
    fxNote(e);
    if (e.source === 'player' && !game.demoMode) { lastPlayerAt = performance.now(); haptics.play(e.id !== null ? 'place' : 'remove'); }
    const first = game.board[e.slot];
    if (!e.firstChanged && first !== null && first !== undefined) scene.setPiece(e.slot, table.byId(first), { animate: false, half: e.id !== null });
    scene.setPiece2(e.slot, e.id !== null ? table.byId(e.id) : null, { animate: e.id !== null && e.source !== 'restore' && !e.slid });
    if (app.sfx && !app.muted && e.source !== 'demo-silent' && e.source !== 'device-sync' && e.source !== 'preset' && e.source !== 'chordbook') { if (e.id !== null && !e.slid) app.sfx.place(); else if (e.id === null && e.prev !== null && !e.firstChanged) app.sfx.remove(); }
    if (presetMenu.isOpen) presetMenu.refresh();
    if (studio.isOpen) studio.refresh();
  });
  game.on('analysis', ({ result }) => {
    scene.setAnalysis([...result.instances, ...(result.oddities || [])]);         // 「？」（小節の頭の Ⅴ）も、駒を囲んで出す
    hud.setAnalysis(result);
    if (game.mode === 'melody' && result.melody) { melodyView.update(result.melody); melodyView.setDoneEnabled(app.study && app.study.blind ? game.board.every((x) => x !== null) : game.board.some((x) => x !== null)); }          // 調査の実技は、8つ全部に和音を置いてから
    if (game.mode === 'build' && !(game.stage && game.stage.ops)) buildView.setCount(game.board.filter((x) => x !== null).length);          // 調査の課題「コード進行をつくる」: 置いた駒の数（8つそろったら「できた！ つぎへ」）
    if (game.mode === 'free' && app.state === 'play') { const prevBest = save.best.free || 0; if (result.score.total > prevBest) { save.best.free = result.score.total; writeSave(save); hud.setBest(save.best.free); } }
    if (game.mode === 'tutorial') hud.setGoalDone(game.cleared || game.goalMet());
    rememberBoard();
    fxAfter(result);
  });
  let lastTrickAt = 0;                                                              // 技が決まった時刻。同じ瞬間に出たジャッジの講評が、技の「理由」を押しのけないように
  game.on('trick', ({ instance, first }) => { lastTrickAt = performance.now(); celebrate(instance, first); if (playerRecently() && !game.demoMode) haptics.play(first ? 'first' : 'trick'); });       // 技が決まった: 「着地」（初めての技は、余韻つき）
  game.on('oddity', ({ oddity }) => {                                              // 小節の頭の Ⅴ: 技にならず、減点。地味に「？」と知らせる
    if (game.demoMode) return;
    if (playerRecently()) haptics.play('warn');                                      // 「？」: にぶい2回
    scene.glowPiece(oddity.startPos, 0.7); scene.flashScreen('#9aa7c4', 0.12);
    hud.showOddity(oddity);
    if (app.sfx && !app.muted) app.sfx.huh();
  });
  game.on('critique', ({ critique }) => {                                           // ジャッジ（講評）: 新しく出た加点・減点・指摘。知らせて、理由を残す
    if (game.demoMode || app.state !== 'play' || critique.quiet) return;           // quiet: 役に立っていない駒など、通知しない講評（右の「技」の一覧には出る）
    // 点が動いた講評は、駒の頭の上の札（ui/scorefx.js）に出る。点のない講評は、右の「技」の一覧と「理由」の欄に出る。通知で知らせるのは、メロディとぶつかったとき（toast の文がある）だけ（2026-12-30。以前の「ジャッジ: ループのつなぎ目」は、それだけでは意味が分からず、技の札をかくしていた）
    if (critique.toast) hud.toast(critique.toast);
    if (performance.now() - lastTrickAt > 400) hud.setWhy(critique);               // 技（Ⅴ-Ⅰ終止など）が決まった瞬間は、技の理由を残す
    if (critique.kind === 'bad' && app.sfx && !app.muted) app.sfx.huh();
  });
  game.on('hints', (s) => {
    if (!s) { scene.setGhosts(null, []); app.marks.primary = []; app.marks.advanced = []; applyMarks(); return; }
    const items = [...s.primary, ...s.advanced];
    const onBoard = isPhone() && s.primary.length ? s.primary : items;          // スマホの盤は小さいので、「おすすめ」があるときは「発展」の札を盤に出さない（下の駒の列には、これまでどおり両方の印が出る。2026-12-29）
    scene.setGhosts(s.cursor, onBoard.map((c) => ({ ...c, chord: app.table.byId(c.id) })));            // 札の人型の姿勢は、その和音（種類・ルート・働き）から決める。ヒントの項目そのものには、種類もルートもないので、駒の表から引いて渡す（以前は、すべて「カッコつける」になっていた。2026-12-01 夜）
    app.marks.primary = s.primary.map((c) => c.id); app.marks.advanced = s.advanced.map((c) => c.id);
    app.marks.reasons = new Map(items.map((c) => [c.id, c.reason]));
    applyMarks();
    if (items.length && app.sfx && !app.muted && s.primary.length) { /* 無音のまま */ }
  });
  game.on('guide', (g) => {
    hud.setGuide(g);
    scene.setGuide(g.active && g.next ? g.next.slot : null);
    app.marks.guide = g.active && g.next ? g.next.id : null;
    applyMarks();
  });
  game.on('stageClear', ({ stage }) => {
    hud.setGoalDone(true);
    if (playerRecently()) haptics.play('clear');
    if (app.sfx && !app.muted) app.sfx.clear(app.engine.nextBeatTime(0.1));
    scene.flashScreen('#f1ebdd', 0.14);
    app.clearPending = stage;                    // 結果の画面は、盤面を見てもらってから出す（出す時刻 = clearDueAt）。そのあいだに、メニュー・技の詳細・編集画面などを開いても、閉じて遊ぶ画面にもどったときに、まだ出ていなければ出す（returnToPlay）
    app.clearDueAt = performance.now() + clearDelayMs();
    scheduleClearResult();
  });
  game.on('timer', ({ left }) => { hud.setTimer(left); if (left <= 10 && left > 0 && app.sfx && !app.muted) app.sfx.ui(); });
  game.on('challengeEnd', (e) => { app.challengeDone = true; hud.setBest(e.best); showChallengeEnd(e); });
  game.on('melodyEnd', (e) => { hud.setBest(e.best); showMelodyResult(e); });
  game.on('trial', ({ state }) => hud.setTrial(state));
  game.on('trialEnd', (e) => { hud.setBest(e.best); showTrialResult(e); });
  game.on('presetDone', ({ name }) => hud.toast(`プリセット「${name}」を置きました`));

  function applyMarks() { hud.markTray(app.marks); }

  // クリアしてから、結果の画面が出るまでの時間。決まった進行を、だいたい1周ぶん聴いて、盤面を眺められるぶん（5〜10秒。2026-11-23 に、7〜14秒から短くした）
  function clearDelayMs() {
    if (app.clearDelayOverride !== null) return app.clearDelayOverride;
    const sec = app.engine ? wantLoopSteps() * app.engine.stepSeconds() : 6;
    return Math.round(Math.max(5, Math.min(10, sec * 0.7 + 1.6)) * 1000);
  }
  app.clearDelayMs = clearDelayMs;

  // クリアの結果の画面: 出す時刻（clearDueAt）になったとき、遊ぶ画面（play）なら出す。メニュー・技の詳細・プリセット・編集画面などを開いている間は出さず、閉じて遊ぶ画面にもどったとき（returnToPlay）に出す
  //   （以前は、時刻が来たときに別の画面を開いていると、閉じても、結果が出なかった）
  function scheduleClearResult() {
    clearTimeout(app.clearTimer);
    if (!app.clearPending) return;
    app.clearTimer = setTimeout(tryShowClear, Math.max(0, app.clearDueAt - performance.now()));
  }
  function tryShowClear() {
    const stage = app.clearPending;
    if (!stage || game.stage !== stage || !game.cleared) return;
    if (app.state !== 'play') return;
    showStageClear();
  }
  function returnToPlay() {                                // 開いていた画面（メニュー・技の詳細・プリセット・メロディ・編集画面）から、遊ぶ画面にもどる
    app.state = 'play';
    if (app.clearPending && app.clearPending === game.stage) {
      clearTimeout(app.clearTimer);
      if (performance.now() >= app.clearDueAt) app.clearTimer = setTimeout(tryShowClear, 500);          // 出す時刻は、すぎている: すぐ（少しおいて）出す
      else scheduleClearResult();
    }
  }
  // 結果の画面を出す前に、ほかに開いているもの（メニュー・技の詳細・編集画面・音のメニュー・持ち上げた駒・スマホのシート）を、きちんと閉じる
  //   （以前は、結果の画面が、開いていた画面を隠すだけで、その画面は「開いたまま」と覚えられていて、あとで開けなくなった）
  function closeOverlays() {
    soundMenu.close(); volumeMenu.close(); chordMenu.close(); setEditPick(false);
    if (app.input) app.input.cancel();
    if (presetMenu.isOpen) presetMenu.close();
    if (studio.isOpen) studio.close();
    if (chordLab.isOpen) chordLab.close(true);
    if (trickDetail.isOpen) trickDetail.close();
    if (libImport.isOpen) libImport.close();
    if (howto.isOpen) howto.close();
    if (slides.isOpen) slides.close();
    if (theory.isOpen) theory.close(true);                      // 音楽理論の基礎（閉じたことは知らせない: 呼んだ側が、次の画面を出す）
    if (coach.isOpen) coach.end('closed');                      // 機能の案内（見たことにする）
    clearTimeout(app.tourTimer);
    if (app.glossary) app.glossary.hide();
    melodyView.cancelSeek();
    if (app.seekbar) app.seekbar.cancel();                      // シークバーをつかんでいたら、そこではなす（演奏が、止まったままにならないように）
    scorefx.clear(); hud.clearToasts();
    if (app.example) stopExample(false);
    closeSheets();
  }
  function closeSheets() { document.body.classList.remove('side-open', 'guide-open'); syncSheetButtons(); }
  screens.onOverlay = () => { closeSheets(); if (coach.isOpen) coach.end('closed'); };          // メニュー・結果・編集画面などが出るときは、スマホのシート（技の一覧・ガイド）と、機能の案内を閉じる

  // 実機の盤に駒が置かれたときの試聴。ESP32 のブザー（アルペジオ）はやめたので、こちらで、そのコードを鳴らす。
  // 演奏中は、ほかのコードとぶつからないよう、engine.audition が小さく・短くする。続けて置かれたときは、うるさくならないよう間引く
  let lastPreview = 0;
  function previewPlaced(id) {
    if (!app.engine || app.muted) return;
    const now = performance.now();
    if (now - lastPreview < 300) return;
    lastPreview = now;
    app.engine.audition(id);
  }

  // ============================================================ 技が決まった演出
  function celebrate(ins, first) {
    const slot = ins.endFirst;
    const big = ins.points >= 400;
    const minor = !!(ins.overlay || ins.seam);                                       // 重ねて数えた技・ループのつなぎ目の技: 囲みと、点の札だけ。大きな演出は、名前のついた技にとっておく（2026-12-28）
    if (!minor || first) {
      scene.burstAtSlot(slot, ins.color, big ? 40 : 24, big ? 1.2 : 0.9);
      scene.punchCamera(big ? 1 : 0.6);
      scene.flashScreen(ins.color, big ? 0.12 : 0.07);
    }
    ins.positions.forEach((p) => scene.settle(p, ins.color, { grow: 0.14, opacity: 0.8, sec: 0.55 }));
    ins.positions.forEach((p, i) => setTimeout(() => scene.glowPiece(p, 1), i * 80));
    if (!minor || first) hud.showStamp(ins, first);
    app.formedAt.set(`${ins.id}|${ins.startPos}|${ins.endPos}`, performance.now());
    if (first) hud.setCollection(game.collection());
    if (app.sfx && !app.muted) {
      const when = app.engine.nextBeatTime();
      const c = table.byName(ins.chords[ins.chords.length - 1]);
      app.sfx.trick(when, voiceChord(c, BASE_C_DEFAULT + 12 * app.engine.octave, -1, false).notes, 1, big);
      if (ins.comboMult > 1) app.sfx.combo(when + 0.12, Math.round(ins.comboMult * 2));
    }
  }

  // ============================================================ 画面の流れ
  function startStage(stage, mode) {
    closeOverlays();
    stopDemo();
    app.clearPending = null; hideClearBar();
    app.state = 'play'; app.paused = false; app.challengeDone = false; app.demoToken++;
    scene.setShift(0);
    game.demoMode = false;
    hud.clearStamps();
    document.body.classList.remove('side-open'); document.body.classList.toggle('guide-open', isPhone() && (mode === 'trial' || (mode === 'tutorial' && !slides.hasSlides(stage)))); syncSheetButtons();       // スマホ: 技の一覧・ガイドは、しまう（チャレンジステージの始まりだけ、ガイドを開く。チュートリアルは、説明のスライドが開く）
    document.body.classList.toggle('has-slides', mode === 'tutorial' && slides.hasSlides(stage));          // 「ガイド」は、黄色にして、押すと、説明のスライドが開く
    table.setMode(mode === 'free' ? 'user' : 'base');                // 自作コード・編集したコードは、フリープレイだけ（ほかのステージは、もとの駒だけ）
    setEditPick(false); chordMenu.close();
    enterMode(stage, mode);                       // メロディの帯・盤の見え方・メロディの音（メロディのステージだけ）
    hud.setStage(stage, mode);                    // 先に見出しを出す（loadStage が出すイベントを、画面が受けられるように）
    game.loadStage(stage, mode);
    game.setHints(stage.blind ? false : mode === 'tutorial' ? hintsParam === '1' : app.hintsPref);                    // ヒントは、はじめから ON。ただし、チュートリアルは、OFF から（2026-12-02 のご指定。?hints=1 なら、チュートリアルも ON）。上の「ヒント」で、切りかえられる
    hud.buildTray(game.trayIds({ grouped: mode !== 'tutorial' }), { grouped: mode !== 'tutorial', addButton: mode === 'free' });
    $('#btn-chord-edit').classList.toggle('hidden', mode !== 'free'); $('#btn-chord-new').classList.toggle('hidden', mode !== 'free');
    applyMarks();                                  // 案内・ヒントの印は、トレイを作ったあとに付ける
    hud.setCollection(game.collection());
    hud.setBpm(stage.bpm);
    hud.setToggle('#btn-hint', game.hintsOn, '#hint-state');
    if (mode === 'free' && chordStore.levelsMoved) { hud.toast(`自作コード ${chordStore.levelsMoved}つを「自作」の段に移しました（レベルは編集画面で選び直せます）`); chordStore.levelsMoved = 0; }
    if (mode === 'free' && chordStore.migrated) { hud.toast(`以前に編集したコード ${chordStore.migrated}つを新しい自作コードにしました（もとのコードは、もとの形に戻しました）`); chordStore.migrated = 0; }
    if (mode === 'challenge') hud.setTimer(stage.seconds);
    $('#btn-presets').classList.toggle('hidden', mode === 'tutorial' || mode === 'challenge' || mode === 'trial');       // プリセットは、自由に組み立てるとき（フリープレイ・メロディ）だけ
    $('#btn-studio').classList.toggle('hidden', mode !== 'free');                                    // メロディの画面は、フリープレイだけ
    $('#tray-tools .legend').classList.toggle('hidden', mode === 'tutorial');
    $('#guide').classList.toggle('collapsed', false);
    screens.show('hud');
    if (app.engine) {
      app.engine.setBpm(stage.bpm); applySound();
      app.engine.cueSlot = 0;                                                       // 止まっていたときに、シークバーで動かした位置は、ステージを変えたら、はじめにもどす
      if (!app.engine.playing && app.playing) app.engine.start();
    }
    if (mode === 'free' && !app.study) offerLastBoard();
    if (mode === 'tutorial') maybeAutoSlides(stage);                              // チュートリアルの始まり: 説明のスライド（クリアずみでも、毎回。「ガイド」で、いつでも）
    if (!slides.isOpen && !stage.blind && !stage.noTour) scheduleTour(tourIdsFor(mode), 'play');          // はじめてのとき: 遊ぶ画面の機能の案内（フリープレイは、その機能も）。調査の実技では、出さない（使い方の説明になるため）
  }

  // メロディのステージに入る / 出る。帯の表示・盤の見え方（帯のぶん、盤を小さく・下へ）・メロディの音
  function enterMode(stage, mode) {
    const melody = mode === 'melody' && stage.melody;
    const build = mode === 'build';                                                                    // 調査モードの課題「コード進行をつくる」: メロディの帯と同じ場所に、4つの条件を出す
    document.body.classList.toggle('melody-mode', !!melody || build);
    document.body.classList.toggle('build-mode', build);
    document.body.classList.toggle('task-seek', build && !!stage && !stage.ops);          // 調査の課題「コード進行を作る」では、シークバーを出す（操作の練習では、出さない）
    melodyView.hide(); buildView.hide();
    if (melody) melodyView.show(stage); else if (build) buildView.show(stage);
    scene.setView(melody ? (isPortraitPhone() ? {} : { zoom: 1.14, down: stage && stage.blind ? 0.045 : 0.075 }) : {});                 // コード進行を作る課題・操作の練習の帯は、低いので、盤は、ふだんの大きさ・位置のまま（以前は、下に寄って、上が大きく空いていた）
    if (app.engine) app.engine.setMelody(melody ? stage.melody : (mode === 'free' && stage && save.userMelodyOn !== false && melodyDoc.count ? { notes: melodyDoc.notes() } : null));
  }

  function firstOpenTutorial() {
    const i = STAGES.findIndex((s, k) => game.isUnlocked(STAGES, k) && !save.cleared[s.id]);
    return STAGES[i >= 0 ? i : 0];
  }
  function nextStageAfter(stage) {
    const i = STAGES.indexOf(stage);
    return i >= 0 && i + 1 < STAGES.length ? STAGES[i + 1] : null;
  }

  // タイトルの図鑑（技の一覧。見つけた技は、色がつく）
  function renderTitleCollection() {
    const col = $('#collection-title'); col.replaceChildren();
    const items = game.collection();
    for (const it of items) col.append(h('div', { class: `col-dot${it.found ? ' found' : ''}`, style: { '--c': it.color }, title: it.name }, String(it.no)));
    $('#coll-title-count').textContent = `${items.filter((i) => i.found).length} / ${items.length}`;
    $('#collection-title-wrap').classList.toggle('no-found', !items.some((i) => i.found));                 // 1つ見つけてから出す
  }

  function showTitle() {
    closeOverlays();
    app.clearPending = null; hideClearBar();
    app.state = 'title'; app.paused = false; app.demoToken++;
    table.setMode('base'); setEditPick(false); chordMenu.close();
    enterMode(null, 'free');
    hud.clearStamps();
    game.loadStage(FREE_STAGE, 'free'); game.demoMode = true;
    game.setHints(false);
    if (app.engine) { app.engine.setBpm(112); app.engine.setInstrument('piano'); app.engine.setPatterns({ drumId: 2, backingId: 1 }); soundMenu.refreshLabel(); if (!app.engine.playing) app.engine.start(); }
    screens.show('title');
    scene.setShift(isPortraitPhone() ? 0 : -1.9);
    renderTitleCollection();
    renderTitleGuide();
    syncUnlock();
    startDemo();
    scheduleTour('title', 'title');                               // はじめてのとき: タイトルの機能の案内
  }

  // はじめての人にだけ、「音楽理論の基礎」を目立たせる（黄色い枠 +「はじめての人は、ここから」。2026-12-12。ご承認: 後で決めること 3）。
  //   押しつけない（選ぶ画面は出さない）。基礎を1枚でも開く・ステージをクリアする・遊ぶ画面の案内を見ると、消える。所要時間は、まだ測っていないので書かない（パイロットで測ってから）
  function isFirstTimer() {
    const used = (o) => !!o && typeof o === 'object' && Object.keys(o).length > 0;
    const t = save.theory || {};
    return !(used(t.done) || used(t.last) || used(t.tasks) || used(save.cleared) || tourSeen('play'));
  }
  function syncUnlock() { $('#btn-unlock').textContent = save.unlockAll ? '順番に開く形に戻す' : '全ステージを開く'; }
  function renderTitleGuide() {
    const b = $('#title .menu button[data-act="theory"]');
    if (!b) return;
    const first = isFirstTimer();
    b.classList.toggle('first', first);
    const old = b.querySelector('.menu-hint');
    if (first && !old) b.querySelector('span').append(h('i', { class: 'menu-hint' }, '初めての人はここから'));
    else if (!first && old) old.remove();
  }
  app.renderTitleGuide = renderTitleGuide;

  function showStages() {
    closeOverlays();
    stopDemo();
    table.setMode('base');
    enterMode(null, 'free');
    app.clearPending = null; hideClearBar();
    hud.clearStamps();
    game.loadStage(FREE_STAGE, 'free'); game.demoMode = true;        // 盤を空にして、ドラムだけ流しておく
    game.setHints(false);                                           // ヒントの候補が、背景に残らないように（遊ぶときは、startStage が好みどおりに戻す）
    scene.setShift(0);
    $('#stages-title').textContent = 'チュートリアル'; $('#stages-sub').textContent = '好きな技から練習する';
    screens.buildStageGrid(STAGES, [], game, (s, m) => startStage(s, m));                  // フリープレイ・メロディー・チャレンジステージ・タイムアタックは、タイトルのメニューから
    screens.show('stages');
    app.state = 'stages';
  }

  // 「メロディーにコードをつける」: メロディのステージを選ぶ画面（ステージ選択と、同じ画面の部品を使う）
  function showMelodies() {
    closeOverlays();
    stopDemo();
    table.setMode('base');
    enterMode(null, 'free');
    app.clearPending = null; hideClearBar();
    hud.clearStamps();
    game.loadStage(FREE_STAGE, 'free'); game.demoMode = true;
    game.setHints(false);
    scene.setShift(0);
    $('#stages-title').textContent = 'メロディーにコードをつける'; $('#stages-sub').textContent = '流れるメロディーに和音を合わせる';
    screens.buildMelodyGrid(MELODY_STAGES, game, (m) => startStage(m, 'melody'));
    screens.show('stages');
    app.state = 'stages';
  }

  // 「チャレンジステージ」: ステージを選ぶ画面（ステージ選択と、同じ画面の部品を使う）
  function showTrials() {
    closeOverlays();
    stopDemo();
    table.setMode('base');
    enterMode(null, 'free');
    app.clearPending = null; hideClearBar();
    hud.clearStamps();
    game.loadStage(FREE_STAGE, 'free'); game.demoMode = true;
    game.setHints(false);
    scene.setShift(0);
    $('#stages-title').textContent = 'チャレンジステージ'; $('#stages-sub').textContent = '条件を守ってノルマの得点をめざす';
    screens.buildTrialGrid(TRIAL_STAGES, game, (t) => startStage(t, 'trial'));
    screens.show('stages');
    app.state = 'stages';
  }

  function showStageClear() {
    hud.clearStamps();
    app.clearPending = null; clearTimeout(app.clearTimer);
    closeOverlays(); app.state = 'result';
    const stage = game.stage;
    const study = app.study && app.study.active && app.study.phase === 'learn_tutorial';           // 調査の学習中: 「次へ」は、調査の流れ（4ステージのあと、事後の課題へ）
    const next = nextStageAfter(stage);
    const studyNext = study ? app.study.stageNextLabel(stage) : '';
    const upTo = STAGES.slice(0, STAGES.indexOf(stage) + 1).map((s) => s.goal || {});
    const taught = new Set(upTo.flatMap((g) => [g.kind, ...(g.kinds || [])]).filter(Boolean));          // このステージまでに学んだ技: 一覧では、名前と点だけにする（このステージの技の説明は、上の文と同じ。前のステージの技は、もう読んでいる。2026-12-29）
    screens.showResult({
      kicker: 'ステージクリア', title: `${stage.title}`, score: stage.noTricks ? null : game.analysis.score.total, scoreNote: '盤の得点',          // 判定のない最初のステージは、「0 盤の得点」と出ていたので、得点を出さない（2026-12-29）
      paragraphs: stage.outro, tricks: game.analysis.instances, taught,
      buttons: study ? [
        { label: studyNext, primary: true, onClick: () => app.study.stageNext(stage) },
        { label: '盤面を見る・編集する', accent: true, onClick: () => { screens.hide('result'); app.state = 'play'; showClearBar(stage, null, { nextLabel: studyNext }); } },
        { label: 'もう一度', onClick: () => startStage(stage, 'tutorial') },
      ] : [
        { label: next ? `次へ ▶ ${next.title}` : 'フリープレイへ ▶', primary: true, onClick: () => (next ? startStage(next, 'tutorial') : startStage(FREE_STAGE, 'free')) },
        { label: '盤面を見る・編集する', accent: true, onClick: () => { screens.hide('result'); app.state = 'play'; showClearBar(stage, next); } },     // 結果を閉じて、盤面を見たり、いじったりする
        { label: 'もう一度', onClick: () => startStage(stage, 'tutorial') },
        { label: 'チュートリアルを選ぶ', onClick: showStages },
      ],
    });
  }

  // クリア（タイムアタックの終了）のあと、結果を閉じて、盤面を見る・さわっているあいだの、小さな操作の欄（結果をもう一度見る / つぎへ・もう一度）
  //   タイムアタックのときは、記録（得点・ベスト）は、終わった時点のまま、もう変わらない。盤面は、自由にさわれる
  function showClearBar(stage, next, opts = {}) {
    $('#clear-bar-title').textContent = opts.title || 'ステージクリア';
    $('#clear-bar-note').textContent = opts.note || '盤面は自由にさわれます';
    setClearNext(opts.nextLabel || (next ? `次へ ▶ ${next.title}` : 'フリープレイへ ▶'), opts.kind);
    $('#clear-bar').dataset.kind = opts.kind || 'stage';
    $('#clear-bar').classList.remove('hidden');
    app.clearBarStage = stage;
    app.clearBarKind = opts.kind || 'stage';
  }
  // 下のバーの、黄色のボタンの文。ステージの名前（.nx）は、スマホの縦持ちでは、かくす（1行に収める）。自由に作る時間（compose）は、「この時間を｜終わる」「残り3分から｜終われます」の2つのまとまりに分ける（スマホでは、.wd はかくす・.wt は2行に。css/study.css）
  function setClearNext(t, kind = 'stage') {
    const m = kind === 'compose' ? null : /^(.*?▶) (.+)$/.exec(t), w = kind === 'compose' ? /^(.+?(?:を|から))(終わ.*)$/.exec(t) : null, wait = w && w[1].endsWith('から');
    $('#btn-clear-next').replaceChildren(...(m ? [m[1], h('span', { class: 'nx' }, ` ${m[2]}`)] : wait ? [h('span', { class: 'wt' }, w[1]), h('span', { class: 'wt' }, w[2])] : w ? [h('span', { class: 'wd' }, w[1]), w[2]] : [t]));
  }
  function hideClearBar() { $('#clear-bar').classList.add('hidden'); app.clearBarStage = null; app.clearBarKind = null; }

  // 調査モードの課題「コード進行をつくる」: 「できた！ つぎへ」（complete = true）・「むずかしいので この課題を終わる」（false）。調査の進行役が受けとる
  function finishBuild(complete) { if (!app.study) return; if (app.study.building) app.study.buildSubmit(complete); else if (app.study.ops) app.study.opsSubmit(complete); }          // 調査の「操作の練習」も、同じ帯のボタン（できた！ つぎへ・練習をここで終わる）

  // メロディのステージ: 「採点する」を押したあと。コード進行の点 + メロディとの相性の点 + ステップごとの結果
  function finishMelody() {
    if (app.study && app.study.blind) { app.study.practicalSubmit(); return; }          // 調査の実技: 点・正解は出さず、調査の進行役が受けとる
    if (game.mode !== 'melody' || !game.board.some((x) => x !== null)) return;
    hud.clearStamps();
    game.finishMelody();
  }
  function showMelodyResult(e) {
    closeOverlays(); app.state = 'result';
    const m = e.result.melody, sc = e.result.score;
    const idx = MELODY_STAGES.indexOf(e.stage), next = idx >= 0 ? MELODY_STAGES[idx + 1] || null : null;
    const signed = (n) => (n < 0 ? `−${-n}` : `+${n}`);
    const rows = m.steps.map((st) => h('div', { class: `mrr v-${st.verdict}` },
      h('span', { class: 'n' }, `${st.step + 1}番`), h('b', {}, st.chord || '—'), h('span', { class: 'mk' }, (VERDICT[st.verdict] || VERDICT.rest).mark),
      h('span', { class: 'pt' }, st.hasNotes && st.chord ? `${signed(st.points)}${st.bonus ? ` ＋${st.bonus}` : ''}` : ''),
      h('span', { class: 't', title: st.text }, st.brief || st.text)));
    screens.showResult({
      kicker: '採点の結果', title: e.stage.title, stars: e.stars, score: e.score, scoreNote: e.isBest ? '自己ベスト更新' : `ベスト ${e.best}`,
      paragraphs: [`コード進行の点 ${sc.raw < 0 ? `−${-sc.raw}` : sc.raw} ${m.total < 0 ? '−' : '+'} メロディとの相性の点 ${Math.abs(m.total)}（相性 ${Math.round(m.match * 100)}%）= ${e.score}点`, ...e.stage.outro],
      extras: [h('div', { class: 'mr-conds' }, e.conds.map((c) => h('div', { class: c.ok ? 'ok' : '' }, h('i', {}, c.ok ? '★' : '☆'), h('span', {}, c.text)))), h('div', { class: 'mr-result' }, rows), h('div', { class: 'mr-result-note' }, `お手本の一例（${e.par.total}点）: ${e.stage.answer.join(' → ')}　正解は1つではありません。`)],
      tricks: e.result.instances,
      buttons: [
        { label: next ? '次のメロディーへ ▶' : 'メロディーを選ぶ ▶', primary: true, onClick: () => (next ? startStage(next, 'melody') : showMelodies()) },
        { label: '盤面に戻る', onClick: () => { screens.hide('result'); app.state = 'play'; } },
        { label: 'もう一度', onClick: () => startStage(e.stage, 'melody') },
        { label: 'メロディーを選ぶ', onClick: showMelodies },
      ],
    });
  }

  function showChallengeEnd(e) {
    const { score, stars, best, isBest, tricks } = e;
    hud.clearStamps(); closeOverlays(); app.state = 'result';
    app.lastChallenge = e;
    screens.showResult({
      kicker: '時間切れ', title: 'タイムアタック', stars, score, scoreNote: isBest ? '自己ベスト更新' : `ベスト ${best}`,
      paragraphs: [stars === 3 ? '素晴らしい！ 技がしっかり連鎖しています。' : stars >= 1 ? 'いい調子です。技を連鎖させると、コンボで得点がのびます。' : '技を決めるほど、得点がのびます。「ヒント」も使ってみよう。', stars < 3 ? `次の星は${CHALLENGE_STAGE.stars[stars]}点です。` : '', '得点と下の技は、90秒の間で一番高かったときのものです。'].filter(Boolean),
      tricks,
      buttons: [
        { label: 'もう一度', primary: true, onClick: () => startStage(CHALLENGE_STAGE, 'challenge') },
        { label: '盤面を見る・編集する', accent: true, onClick: () => { screens.hide('result'); app.state = 'play'; showClearBar(CHALLENGE_STAGE, null, { kind: 'challenge', title: 'タイムアタック終了', note: '盤面は自由にさわれます（記録は終わったときのまま）', nextLabel: 'もう一度 ▶' }); } },     // 結果を閉じて、盤面を見たり、いじったりする（チュートリアルと同じ）
        { label: 'タイトルへ', onClick: showTitle },
      ],
    });
  }

  // チャレンジステージ: 「提出する」を押した。条件がそろっていて、ノルマ以上ならクリア（結果の画面）。そろっていなければ、何が足りないかを、知らせる
  function finishTrial() {
    if (game.mode !== 'trial' || app.state !== 'play') return;
    const r = game.finishTrial();
    if (r && !r.ok) hud.toast(r.state.allOk ? `ノルマ ${r.state.norm}点まで、あと ${r.state.norm - r.state.score}点です` : 'まだ守れていない条件があります。ガイドの一覧を見てください');
  }
  function showTrialResult(e) {
    closeOverlays(); app.state = 'result'; hud.clearStamps();
    app.lastTrial = e;
    const next = nextTrialAfter(e.stage);
    screens.showResult({
      kicker: 'チャレンジ達成', title: e.stage.title, stars: e.stars, score: e.score, scoreNote: `ノルマ ${e.stage.norm}点 ／ ${e.isBest ? '自己ベスト更新' : `ベスト ${e.best}`}`,
      paragraphs: [`条件を全部守ってノルマの${e.stage.norm}点に届きました。`, e.stars < 3 ? `次の星は${e.stage.stars[e.stars]}点です。` : '星3つです。素晴らしい！', ...e.stage.outro],
      tricks: e.result.instances,
      buttons: [
        { label: next ? `次へ ▶ ${next.title}` : 'チャレンジステージを選ぶ ▶', primary: true, onClick: () => (next ? startStage(next, 'trial') : showTrials()) },
        { label: '盤面を見る・編集する', accent: true, onClick: () => { screens.hide('result'); app.state = 'play'; showClearBar(e.stage, next, { kind: 'trial', title: 'チャレンジ達成', note: '盤面は自由にさわれます（記録は提出したときのまま）', nextLabel: next ? `次へ ▶ ${next.title}` : 'チャレンジステージを選ぶ ▶' }); } },
        { label: 'もう一度', onClick: () => startStage(e.stage, 'trial') },
        { label: 'チャレンジステージを選ぶ', onClick: showTrials },
      ],
    });
  }

  // ============================================================ タイトルの、自動デモ
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function demoLoop(token) {
    let i = 0;
    while (token === app.demoToken && app.state === 'title') {
      if (app.device && app.device.live) { await sleep(500); continue; }            // 実機の盤を見ているあいだは、デモは動かさない
      const demo = DEMO_SEQUENCES[i % DEMO_SEQUENCES.length];
      const seq = demo.chords;
      game.clear({ source: 'demo' });
      if (app.engine) { app.engine.setInstrument(demo.instrument); soundMenu.refreshLabel(); }          // タイトルの背景では、進行ごとに、ちがう音色を鳴らす
      await sleep(900);
      for (let k = 0; k < seq.length; k++) {
        if (token !== app.demoToken || app.state !== 'title') return;
        if (app.device && app.device.live) break;
        game.place(k, table.byName(seq[k]).id, { force: true, source: 'demo' });
        await sleep(1350);
      }
      await sleep(6500);
      i++;
    }
  }
  function startDemo() { app.demoToken++; demoLoop(app.demoToken); }
  function stopDemo() { app.demoToken++; }

  // ============================================================ ボタン
  function bindButtons() {
    $('#btn-start').addEventListener('click', () => begin(true));
    window.addEventListener('keydown', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;               // 名前を入力しているときは、ショートカット（スペース・H・M）を、効かせない
      if (coach.isOpen) return;                                                          // 機能の案内のあいだは、案内が、キーを受ける
      if (e.metaKey || e.ctrlKey || e.altKey) return;                                    // ⌘M（ウィンドウをしまう）・⌘H（隠す）・⌘P（印刷）などは、パソコンの操作。ミュート・ヒント・プリセットを動かさない（2026-12-30）
      if (e.key === 'Enter' && app.state === 'splash') begin(true);
      if (e.key === ' ' && app.state === 'play' && !e.repeat) { e.preventDefault(); togglePlay(); }
      if ((e.key === 'h' || e.key === 'H') && app.state === 'play' && !(app.study && app.study.blind)) toggleHints();          // 調査の実技では、ヒントは、使えない
      if ((e.key === 'm' || e.key === 'M') && app.state !== 'splash') toggleSound();
      if (e.key === '?' && !e.repeat && !howto.isOpen && !(app.study && app.study.blind)) howto.open();                           // 使い方（開けるのは、遊ぶ画面・タイトル・ステージ選択のとき）
      if (e.key === 'Escape' && !e.defaultPrevented) { if (app.state === 'play') openPause(); else if (app.state === 'pause') resumeFromPause(); }
      if ((e.key === 'p' || e.key === 'P') && app.state === 'play' && !$('#btn-presets').classList.contains('hidden')) presetMenu.open();
    });
    $$('#title .menu button').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (a === 'theory') theory.open();
      else if (a === 'tutorial') startStage(firstOpenTutorial(), 'tutorial');
      else if (a === 'stages') showStages();
      else if (a === 'free') startStage(FREE_STAGE, 'free');
      else if (a === 'melody') showMelodies();
      else if (a === 'trial') showTrials();
      else if (a === 'challenge') startStage(CHALLENGE_STAGE, 'challenge');
    }));
    $('#stages .back').addEventListener('click', showTitle);
    $('#btn-import').addEventListener('click', () => libImport.open());
    $('#btn-howto-title').addEventListener('click', () => howto.open());
    $('#btn-howto').addEventListener('click', () => howto.open());
    $('#btn-unlock').addEventListener('click', () => { save.unlockAll = !save.unlockAll; writeSave(save); syncUnlock(); hud.toast(save.unlockAll ? '全ステージを開きました' : '1つずつ順番に開く形に戻しました'); });
    // 進み具合のリセット: クリア・図鑑・ベスト・メロディの記録・音楽理論の基礎の進み具合・機能の案内（はじめての人への吹き出し）を、はじめにもどす（展示で、次の人に、はじめからの案内が出る。2026-12-04 のご指定）
    //   保存の中の、残すもの（keep）以外は、全部消す（以前は Object.assign で上書きしただけで、はじめの形にないキー〈tours・theory〉が残っていた）
    $('#btn-reset').addEventListener('click', () => { if (confirm('進み具合（クリア・図鑑・ベスト・メロディの記録・音楽理論の基礎・機能の案内の表示）を全てリセットしますか？\n（保存したプリセットと、作ったメロディ・自作コード・取り込んだリズムは残ります）')) { const keep = { presets: save.presets, library: save.library, chordbook: save.chordbook, userMelody: save.userMelody, userMelodyOn: save.userMelodyOn, volume: save.volume, volumeSet: save.volumeSet, mix: save.mix, help: save.help, haptics: save.haptics, hints: save.hints }; for (const k of Object.keys(save)) delete save[k]; Object.assign(save, resetSave(), keep); writeSave(save); showTitle(); hud.toast('リセットしました（機能の案内も、もう一度出ます。プリセット・メロディ・自作コード・取り込んだリズムは残してあります）'); } });
    $('#btn-menu').addEventListener('click', openPause);
    $$('#pause [data-act]').forEach((b) => b.addEventListener('click', () => {
      if (app.state !== 'pause') return;                         // メニューが開いているときだけ（見えていないボタンが、押されても、何も起きない）
      const a = b.dataset.act;
      if (a === 'resume') { resumeFromPause(); return; }
      if (a === 'study-skip') { resumeFromPause(); if (app.study) app.study.skipStage(); return; }          // 調査: 詰まったとき（5分たってから出る）
      if (a === 'study-end') { resumeFromPause(); if (app.study) app.study.finishFree(); return; }          // 調査: 自由に遊ぶあと、調査を終わる
      if (a === 'study-pause') { resumeFromPause(); if (app.study) app.study.openPauseInfo(); return; }          // 調査: 途中でやめて、あとで続けるしかた
      if (a === 'study-dev') { resumeFromPause(); if (app.study) app.study.openDev(); return; }          // 調査（?dev=1）: 開発用。段階へ移る
      if (a === 'howto') { resumeFromPause(); howto.open(); return; }
      if (a === 'tour') { resumeFromPause(); startTour(tourIdsAll(game.mode), { force: true }); return; }          // 機能の案内を、もう一度                      // メニューから「使い方」: メニューを閉じて（遊ぶ画面にもどって）、使い方を開く（スマホは、上のバーの「？」が、画面の外にあるので、ここからも）
      screens.hide('pause'); app.paused = false;
      if (a === 'restart') startStage(game.stage, game.mode);
      else if (a === 'stages') (game.mode === 'trial' ? showTrials : game.mode === 'melody' ? showMelodies : showStages)();
      else if (a === 'title') showTitle();
    }));
    $('#btn-clear-result').addEventListener('click', () => {
      if (!app.clearBarStage) return;
      const kind = app.clearBarKind; hideClearBar();
      if (kind === 'challenge' && app.lastChallenge) showChallengeEnd(app.lastChallenge);
      else if (kind === 'trial' && app.lastTrial) showTrialResult(app.lastTrial);
      else showStageClear();
    });
    $('#btn-clear-next').addEventListener('click', () => {
      const st = app.clearBarStage; if (!st) return;
      const kind = app.clearBarKind;
      if (kind === 'compose') { if (app.study && app.study.composing) app.study.composeNext(); return; }          // 調査の学習の3つめ「自由につくる」: 下のバーを閉じるのは、調査の進行役
      if (kind === 'study-free') { if (app.study) app.study.finishFree(); return; }          // 調査の後の自由な時間を終える
      if (app.study && app.study.active && app.study.phase === 'learn_tutorial') { app.study.stageNext(st); return; }          // 調査の学習中（バーは、次のステージを読み込むとき・扉が出てから、調査の進行役が閉じる）
      hideClearBar();
      if (kind === 'challenge') { startStage(CHALLENGE_STAGE, 'challenge'); return; }
      if (kind === 'trial') { const nt = nextTrialAfter(st); if (nt) startStage(nt, 'trial'); else showTrials(); return; }
      const nx = nextStageAfter(st); if (nx) startStage(nx, 'tutorial'); else startStage(FREE_STAGE, 'free');
    });
    $('#bpm-down').addEventListener('click', () => changeBpm(-5));
    $('#bpm-up').addEventListener('click', () => changeBpm(+5));
    $('#btn-hint').addEventListener('click', toggleHints);
    $('#btn-play').addEventListener('click', togglePlay);
    $('#btn-clear').addEventListener('click', clearBoard);
    $('#btn-chord-new').addEventListener('click', () => hud.onAddChord && hud.onAddChord());
    $('#btn-chord-edit').addEventListener('click', () => {
      if (app.state !== 'play' || game.mode !== 'free') return;
      if (app.input && app.input.armed !== null) { const id = app.input.armed; app.input.cancel(); startEdit(id); return; }          // 持ち上げている駒を、投げ入れた
      setEditPick(!app.editPick);
    });
    $('#btn-presets').addEventListener('click', () => { if (app.state === 'play') presetMenu.open(); });
    $('#btn-studio').addEventListener('click', () => { if (app.state === 'play') studio.open(); });
    $('#guide-toggle').addEventListener('click', () => {
      if (isPhone()) { document.body.classList.remove('guide-open'); syncSheetButtons(); return; }               // スマホ: 「−」は、シートをとじる
      const g = $('#guide'); g.classList.toggle('collapsed'); $('#guide-toggle').textContent = g.classList.contains('collapsed') ? '＋' : '−';
    });
    $('#btn-side-toggle').addEventListener('click', () => { document.body.classList.toggle('side-open'); syncSheetButtons(); });
    $('#btn-guide-toggle').addEventListener('click', () => {
      if (document.body.classList.contains('has-slides')) { openSlides(); return; }              // チュートリアル: 「ガイド」を押すと、説明のスライド
      document.body.classList.toggle('guide-open'); syncSheetButtons();
    });
    $('#guide-label').addEventListener('click', () => { if (document.body.classList.contains('has-slides')) openSlides(); });
    window.addEventListener('resize', () => scene.onResize());
  }

  // スマホ: 「技 ▾」「ガイド」ボタンの見た目を、シートの開き閉じにそろえる
  function syncSheetButtons() {
    const b = $('#btn-side-toggle'); if (b) b.textContent = document.body.classList.contains('side-open') ? '技 ▴' : '技 ▾';
    const g = $('#btn-guide-toggle'); if (g) g.classList.toggle('on', document.body.classList.contains('guide-open'));
  }

  // メニューから、ゲームにもどる。メニューを開いている間に、実機の盤の駒が変わっていたら、いまの盤にそろえる。クリアの結果が出そびれていたら、出す
  function resumeFromPause() {
    if (app.state !== 'pause') return;
    screens.hide('pause'); app.paused = false; app.state = 'play';
    if (app.device && app.device.live && app.device.latest) game.setBoard(app.device.latest, { source: 'device-sync' });
    returnToPlay();
  }
  function openPause() {
    if (app.state !== 'play') return;                         // ほかの画面（技の詳細・編集画面・結果など）が開いているときは、開かない
    hud.clearStamps(); app.paused = true;
    const label = { tutorial: 'チュートリアルを選ぶ', trial: 'チャレンジステージを選ぶ', melody: 'メロディーを選ぶ' }[game.mode];        // フリープレイ・タイムアタックには、選ぶ画面がない
    const b = $('#pause-stages'); b.classList.toggle('hidden', !label); if (label) b.textContent = label;
    const re = $('#pause [data-act=restart]'), rl = { free: '', challenge: 'はじめからやり直す' }[game.mode] ?? 'このステージをやり直す';          // フリープレイには、やり直す「ステージ」がない（盤を空にするのは「全部消す」）
    re.classList.toggle('hidden', !rl); if (rl) re.textContent = rl;
    screens.show('hud', 'pause'); app.state = 'pause';
  }
  function changeBpm(d) {
    const bpm = Math.max(50, Math.min(200, (app.engine ? app.engine.bpm : (game.stage ? game.stage.bpm : 120)) + d));
    if (app.engine) app.engine.setBpm(bpm);
    hud.setBpm(bpm);
  }
  function toggleHints() { const on = !game.hintsOn; game.setHints(on); if (game.mode !== 'tutorial') { app.hintsPref = on; if (!hintsParam) { save.hints = on; writeSave(save); } }          // チュートリアルで切りかえても、好み（ほかのモードの、はじめの状態）は、変えない
     hud.setToggle('#btn-hint', game.hintsOn, '#hint-state'); hud.toast(game.hintsOn ? 'ヒント ON: 次に置く候補がうっすら出ます' : 'ヒント OFF'); if (app.sfx && !app.muted && game.hintsOn) app.sfx.hint(); }
  // 音量（全体）とミュート。上のバーの「音」のボタン → 音量のメニュー（バーとミュート）。M キーは、ミュートの ON/OFF
  function applyVolume() {
    if (app.engine) { app.engine.setVolumes({ master: masterGainFor(save.volume, app.muted) }); app.engine.setMix(save.mix); }
    const b = $('#btn-sound'); b.classList.toggle('on', !app.muted);
    $('#sound-state').textContent = app.muted ? 'ミュート' : `${save.volume}%`;
    volumeMenu.refresh();
    if (app.theory) app.theory.syncSound();                    // 音楽理論の基礎の「音: ON / OFF」も、そろえる（M キー・音量のメニューから切りかえたとき）
  }
  function toggleSound() { app.muted = !app.muted; applyVolume(); }
  function setVolume(pct) {
    save.volume = Math.max(0, Math.min(100, Math.round(pct))); save.volumeSet = true;
    if (app.muted && save.volume > 0) app.muted = false;           // ミュート中に、バーを動かしたら、解除する
    applyVolume(); writeSave(save);
  }
  // ドラム・バッキングの音量（0〜100%。はじめは 50% = これまでと同じ大きさ）。ミュート・全体の音量とは別。保存される
  function setMix(kind, pct) {
    save.mix = { ...save.mix, [kind]: Math.max(0, Math.min(100, Math.round(pct))) };
    applyVolume(); writeSave(save);
  }
  function resetMix() { save.mix = { drums: DEFAULT_MIX, backing: DEFAULT_MIX }; applyVolume(); writeSave(save); }
  // 振動の ON / OFF。使えない端末（iPhone など）では、設定の行そのものが出ない。ON にしたとき、1回、震わせて、確かめる
  function toggleHaptics() {
    save.haptics = !haptics.enabled; haptics.setEnabled(save.haptics); writeSave(save);
    if (save.haptics) haptics.play('test');
    volumeMenu.refresh();
  }
  const volumeMenu = new VolumeMenu({
    root: $('#volmenu'), button: $('#btn-sound'), getModel: () => ({ percent: save.volume, muted: app.muted, mix: save.mix, mixDefault: DEFAULT_MIX, haptics: haptics.supported ? { on: haptics.enabled, experimental: haptics.mode === 'ios', touchSwitch: haptics.mode === 'ios-touch', decorate: iosLayer ? (el) => iosLayer.decorateCard(el, 'pad') : null } : null }),
    onVolume: setVolume, onMute: toggleSound, onMix: setMix, onMixReset: resetMix, onHaptics: toggleHaptics, onHapticsTest: () => { haptics.play('clear'); },
    onRelease: (kind) => {                                                                                                // バーをはなしたら、聴いて大きさが分かるように、音を鳴らす
      if (!app.engine || app.muted || save.volume <= 0) return;
      if (kind === 'drums' || kind === 'backing') app.engine.previewMix(kind);                                               // 演奏中は、ほんとうの演奏で聴けるので、鳴らさない
      else app.engine.audition(table.byName('Ⅰ').id);
    },
  });
  app.volumeMenu = volumeMenu;
  applyVolume();                                                                  // 保存してあった音量を、ボタンの文字に出す
  // ============================================================ シークバー（演奏の位置。巻き戻し・早送り。2026-11-25）
  //   上のバーの下の真ん中。演奏に合わせて動く。つかんで動かすと、演奏が止まって、巻き戻しの音だけが鳴る（engine.scrubBegin / scrubTo）。はなすと、その位置から続く（scrubEnd）
  function seekInfo() {
    const en = app.engine;
    if (!en || en.ctx.state !== 'running') return { enabled: false, pos: 0, len: wantLoopSteps() * 8 };
    const p = en.loopPosAt(en.ctx.currentTime - (en.ctx.outputLatency || 0));           // 耳に届いている位置（出力の遅れのぶん、少し前）。演奏を止めているときは、演奏を始める位置
    const v = en.scrub ? en.scrub.v : 0;
    return { enabled: true, pos: p.pos, len: p.len, dir: Math.abs(v) >= 0.5 / en.slotSeconds() ? Math.sign(v) : 0 };      // dir: 通常の演奏の半分以上の速さで動かしているとき、◀◀ ▶▶ を出す
  }
  function followScrub(pos) {                                                         // つかんでいるあいだ、3D の盤の「いま」の印を、つかんでいるステップに（通りすぎた駒は、ひと光り）
    const step = Math.floor(pos / 8);
    if (step === app.scrubStep) return;
    app.scrubStep = step;
    scene.setPlayhead(step); scene.glowPiece(step, 0.7);
  }
  const seekOps = {                                                                    // つかむ・動かす・はなす（シークバーと、メロディの帯で、同じ）
    begin: (shown, len) => !!app.engine && app.engine.ctx.state === 'running' && app.state === 'play' && app.engine.scrubBegin(shown, len),
    move: (pos) => { if (app.engine) { app.engine.scrubTo(pos); followScrub(pos); } },
    end: (pos) => {
      app.scrubStep = -1;
      if (!app.engine) return;
      const slot = app.engine.scrubEnd(pos);
      if (slot !== null && !app.engine.playing) scene.setPlayhead(Math.floor(slot / 8));          // 止まっているとき: 演奏を始める位置の印を、盤に残す（演奏が始まると、ふつうの印にかわる）
    },
  };
  const seekbar = new SeekBar({
    root: $('#seekbar'), onBegin: seekOps.begin, onMove: seekOps.move, onEnd: seekOps.end,
    onKey: ({ delta, to }) => {                                                       // キーボード: ← → で 1ステップ・Home・End
      const en = app.engine;
      if (!en || app.state !== 'play') return;
      const p = en.loopPosAt(en.ctx.currentTime - (en.ctx.outputLatency || 0));
      const target = to !== undefined ? to : Math.round(p.pos / 8) * 8 + delta;
      en.seekTo(((target % p.len) + p.len) % p.len);
    },
  });
  app.seekbar = seekbar; app.scrubStep = -1;
  // お手本を聴く（チュートリアルの「▶ お手本を聴く」・技の詳細の「▶ 聴く」）: 演奏をいったん止めて、和音を、1つずつ、ふつうの大きさで鳴らす。終わったら、演奏をもとにもどす
  //   ・和音は、1ステップ（2拍）ごと。もう一度押すと、止まる
  let exampleTimer = 0, exampleResume = false;
  function stopExample(resume = true) {
    if (!app.example) return;
    clearTimeout(exampleTimer); exampleTimer = 0; app.example = false;
    if (app.engine) app.engine.stop();                                  // 鳴らしかけの和音を、すっと消す
    hud.setListening(false);
    if (resume && exampleResume && app.playing && (app.state === 'play' || app.state === 'trickdetail' || app.state === 'slides') && app.engine) app.engine.start();       // 技の詳細を開いたままでも、演奏はつづいていた（もとにもどす）
    exampleResume = false;
  }
  function playExample(names, { bpm = 100 } = {}) {
    if (!app.engine) return false;
    if (app.example) { stopExample(); return false; }                  // 聴いている途中で、もういちど押すと、止める
    if (app.muted) { hud.toast('ミュート中です。上の「音」で解除してください'); return false; }
    const ids = (names || []).map((n) => table.byName(n)).filter((c) => c && !c.isRepeat).map((c) => c.id);
    if (!ids.length) return false;
    exampleResume = app.engine.playing;
    if (app.engine.playing) app.engine.stop();
    app.engine.stop();                                                  // 聴き比べの音も、ぜんぶ止めてから
    const step = 60 / (bpm || 100) * 2;                                 // 1ステップ = 2拍
    const t0 = app.engine.ctx.currentTime + 0.1;
    ids.forEach((id, k) => app.engine.audition(id, t0 + k * step, step * 0.96));
    app.example = true; hud.setListening(true);
    exampleTimer = setTimeout(() => stopExample(), (ids.length * step + 0.5) * 1000);
    return true;
  }
  app.playExample = playExample; app.stopExample = stopExample;
  hud.onListen = (names, opts) => playExample(names, opts);
  $('#btn-help').addEventListener('click', () => { save.help = save.help === false; writeSave(save); applyHelp(); });

  function togglePlay() {
    if (!app.engine) return;
    if (app.example) stopExample(false);                                              // お手本を聴いている途中で、演奏ボタン・スペース: お手本を止めて、いつもどおり
    melodyView.cancelSeek();
    if (app.seekbar && app.seekbar.dragging) app.seekbar.cancel();                 // シークバーをつかんだまま、スペース・演奏ボタン: つかんだところで、はなしたことにしてから（止まっていたなら、そこから始まる）
    app.playing = !app.engine.playing;
    if (app.playing) app.engine.start(); else app.engine.stop();
    hud.setToggle('#btn-play', app.playing, '#play-state');
  }

  // 「全部消す」: 消したあとに「元に戻す」を出す（押しまちがえて、並べた進行がなくなるのを防ぐ。2026-12-30）
  function clearBoard() {
    const before = boardCopy();
    game.clear();
    if (before.board.filter((x) => x !== null).length < 2 || (app.device && app.device.live)) return;
    toastUndo('盤を空にしました', before);
  }
  const boardCopy = () => ({ board: game.board.slice(), split: game.split.slice() });
  // 「元に戻す」つきの知らせ（全部消す・プリセットを置く）。before = 変える前の盤の写し
  function toastUndo(text, before) {
    const stage = game.stage;
    hud.toast(text, { action: { label: '元に戻す', onClick: () => { if (app.state === 'play' && game.stage === stage && game.restoreBoard(before) && app.sfx && !app.muted) app.sfx.place(); } } });
  }

  // フリープレイの盤（駒が2つ以上のとき）を覚えておいて、次にフリープレイを始めたとき「前回の盤が残っています」と知らせる（2026-12-30。以前は、タイトルへ戻る・ページを閉じると、作りかけの進行がなくなった）
  //   はじまりは、これまでどおり空の盤。出すかどうかは、押した人が決める。「進み具合をリセット」で消える
  function rememberBoard() {
    if (game.mode !== 'free' || game.demoMode || !game.touched || app.study || app.state === 'title' || (app.device && app.device.live)) return;
    const name = (id) => { const c = id === null || id === undefined ? null : table.byId(id); return c ? c.name : null; };
    const chords = game.board.map(name), half = game.split.map(name);
    if (chords.filter(Boolean).length < 2) return;
    save.freeBoard = { chords, half: half.some(Boolean) ? half : null, at: Date.now() };
    writeSave(save);
  }
  function offerLastBoard() {
    const b = save.freeBoard, ok = (l) => Array.isArray(l) && l.length === 8 && l.every((x) => x === null || typeof x === 'string');
    if (!b || !ok(b.chords) || (app.device && app.device.live)) return;
    const plan = placementPlan({ chords: b.chords, half: ok(b.half) ? b.half : undefined }, 0, table);
    if (plan.count < 2) return;
    hud.toast('前回の盤が残っています', { ms: 9000, action: { label: '盤に出す', onClick: () => { if (app.state === 'play' && game.mode === 'free' && game.placeMany(plan.entries, { source: 'preset' }).changed && app.sfx && !app.muted) app.sfx.place(); } } });
  }

  // ============================================================ プリセット（お気に入りの進行の保存・呼び出し）
  const presetStore = new PresetStore(save, table);
  const presetMenu = new PresetMenu({
    root: $('#presets'), table, store: presetStore, getBoard: () => game.board, getSplit: () => game.split, getMelody: () => (game.mode === 'free' ? melodyDoc.notes() : []), isLive: () => !!(app.device && app.device.live), onApply: applyPreset,
    onOpen: () => { if (app.input) app.input.cancel(); app.state = 'presets'; hud.clearStamps(); screens.show('hud', 'presets'); },       // 持ち上げていた駒（クリックで選んだ半透明の駒）は、もどす
    onClose: () => { screens.hide('presets'); returnToPlay(); },
  });
  app.presetMenu = presetMenu; app.presetStore = presetStore;
  hud.onPresetGuideCancel = () => { game.setPresetGuide(null); hud.toast('プリセットの案内をやめました'); };
  // プリセットを、盤に置く（画面の盤のとき）/ 置く駒と場所を案内する（実機の盤のとき）
  function applyPreset(preset, start) {
    const plan = placementPlan(preset, start, table);
    const withMelody = !!plan.melody && game.mode === 'free';                  // メロディつきのプリセットは、フリープレイで、その範囲のメロディも置きかえる
    if (withMelody) melodyDoc.replaceAll(applyMelodyPlan(melodyDoc.notes(), plan));
    if (presetMenu.isLive()) {                                                // 実機の盤を使っているとき: 画面では置けないので、案内する
      game.setPresetGuide(plan.entries, preset.name);
      $('#guide').classList.remove('collapsed'); $('#guide-toggle').textContent = '−';
      hud.toast(`「${preset.name}」を置く案内を出しました（${plan.start + 1}番〜${plan.end + 1}番）${withMelody ? 'メロディは入れました' : ''}`);
      return;
    }
    const before = boardCopy(), replaced = plan.entries.some((e) => before.board[e.slot] !== null);          // 並べてあった駒が置きかわるときは、「元に戻す」を出す（2026-12-30）
    const r = game.placeMany(plan.entries, { source: 'preset' });
    if (r.changed && app.sfx && !app.muted) app.sfx.place();
    const say = (t) => (r.changed && replaced && !withMelody ? toastUndo(t, before) : hud.toast(t));          // メロディつきは、メロディの画面の「戻す」で戻せるので、駒だけを戻す形にはしない
    say(r.changed ? `「${preset.name}」を${plan.start + 1}番〜${plan.end + 1}番に置きました${withMelody ? '（メロディも入れました）' : ''}${r.blocked.length ? `（使えない駒が${r.blocked.length}つありました）` : ''}${plan.missing.length ? `（今はない駒「${plan.missing.join('」「')}」は空きにしました）` : ''}` : `「${preset.name}」はその通りに置いてあります${withMelody ? '（メロディは入れました）' : ''}`);
  }

  // ============================================================ メロディの画面（♪ メロディ。自動でつける・ピアノロールで書く・直す）
  function applyUserMelody() {                                                // フリープレイのとき、メロディの音を、演奏に反映する
    if (!app.engine || game.mode !== 'free' || game.demoMode) return;
    app.engine.setMelody(save.userMelodyOn !== false && melodyDoc.count ? { notes: melodyDoc.notes() } : null);
  }
  let melodySaveTimer = null;
  function flushMelodySave() { clearTimeout(melodySaveTimer); melodySaveTimer = null; save.userMelody = melodyDoc.count ? { notes: melodyDoc.notes(), at: Date.now() } : null; writeSave(save); }
  function refreshStudioChip() { const b = $('#btn-studio'); b.classList.toggle('has', melodyDoc.count > 0); b.title = melodyDoc.count ? `メロディがあります（${melodyDoc.count}音）。クリックで直す・書き足す` : 'メロディを自動でつける・書く・直す（フリープレイ）'; }
  melodyDoc.subscribe(() => {
    applyUserMelody(); refreshStudioChip();
    clearTimeout(melodySaveTimer); melodySaveTimer = setTimeout(flushMelodySave, 300);        // ドラッグの途中で、何度も保存しない
  });
  window.addEventListener('pagehide', () => { if (melodySaveTimer !== null) flushMelodySave(); });
  refreshStudioChip();
  function saveMelodyPreset(name) {                                           // 盤の和音（最初の駒〜最後の駒）と、そのメロディを、いっしょにプリセットへ
    const b = game.board, first = b.findIndex((x) => x !== null);
    if (first < 0) return { ok: false, reason: 'few' };
    let last = 7; while (last > first && b[last] === null) last--;
    return presetStore.add({ name, board: b, split: game.split, from: first, to: last, melody: melodyDoc.notes() });
  }
  const studio = new MelodyStudio({
    root: $('#studio'), table, doc: melodyDoc, getBoard: () => game.board, getSplit: () => game.split,
    audition: (midi, slots) => { const e = app.engine; if (e && !app.muted && e.ctx.state === 'running') e.playLead(midi, e.ctx.currentTime + 0.01, Math.max(0.12, Math.min(0.7, slots * e.slotSeconds() * 0.95))); },
    isPlaying: () => !!(app.engine && app.engine.playing), togglePlay,
    getEnabled: () => save.userMelodyOn !== false, setEnabled: (v) => { save.userMelodyOn = !!v; writeSave(save); applyUserMelody(); },
    onSavePreset: saveMelodyPreset,
    onOpen: () => { if (app.input) app.input.cancel(); app.state = 'studio'; hud.clearStamps(); screens.show('hud', 'studio'); },
    onClose: () => { screens.hide('studio'); returnToPlay(); if (melodySaveTimer !== null) flushMelodySave(); },
  });
  app.studio = studio;

  // ============================================================ 自作コード・編集したコード（フリープレイ）
  //   ・トレイの「＋」→ 新しいコード / 「コードを編集」ボタン・駒の右クリック（長押し）・持ち上げた駒をボタンに投げ入れる → 編集 / ダブルクリック → 盤の次の場所に置く（input.js）
  const chordMenu = new ChordMenu({ root: $('#chordmenu') });
  const chordLab = new ChordLab({
    root: $('#chordlab'), table, store: chordStore,
    audition: (notes, opts) => { if (app.engine && !app.muted) app.engine.auditionNotes(notes, opts); },
    onOpen: () => { if (app.input) app.input.cancel(); setEditPick(false); chordMenu.close(); app.state = 'chordlab'; hud.clearStamps(); screens.show('hud', 'chordlab'); },
    onClose: (draft) => {
      screens.hide('chordlab'); returnToPlay();
      if (draft) hud.toast('保存しないで閉じました', { ms: 9000, action: { label: '続きを作る', onClick: () => { if (app.state === 'play' && game.mode === 'free') chordLab.start(draft); } } });
    },
    onSaved: (change) => {
      const c = table.byId(change.id);
      const label = c ? `「${c.name}（${c.symbol}）」` : '';
      hud.toast(change.type === 'add' ? `自作コード${label}を追加しました（下の${c && c.level !== null && c.level !== undefined ? `Lv.${c.level}` : '「自作」'}の段にあります）` : change.type === 'update' ? `${label}を保存しました` : '自作コードを削除しました');
    },
  });
  app.chordLab = chordLab; app.chordMenu = chordMenu;
  // 自作コード・編集したコードが変わったとき: 盤の駒・トレイ・判定・ヒントを、新しい内容にそろえる
  chordStore.on((change) => {
    if (game.mode !== 'free') return;
    game.refreshAllowed();
    redrawPieces();
    hud.buildTray(game.trayIds(), { grouped: true, addButton: true });
    applyMarks();
    if (change.type === 'add' && app.engine && !app.muted) app.engine.audition(change.id);
    if (change.type === 'add') { const card = document.querySelector(`#tray .pc[data-id="${change.id}"]`); if (card) card.scrollIntoView({ block: 'nearest', inline: 'center' }); }          // 作った駒が見える所まで、下の駒の列を動かす
  });
  hud.onAddChord = () => { if (app.state === 'play' && game.mode === 'free') chordLab.openNew(); };
  function startEdit(id) { if (app.state !== 'play' || game.mode !== 'free') return; setEditPick(false); chordLab.openEdit(id); }
  // 「コードを編集」を押したあと: 編集する駒を、下の一覧か盤の上から選ぶ
  function setEditPick(on) {
    app.editPick = !!on;
    document.body.classList.toggle('edit-pick', app.editPick);
    $('#btn-chord-edit').classList.toggle('on', app.editPick);
    if (on) hud.toast('編集するコードを、下の一覧か盤の上から選んでください（もう一度押すか Esc でやめる）');
  }
  function openChordMenu({ id, x, y, touch = false }) {
    if (app.state !== 'play' || (game.mode !== 'free' && app.study)) return;
    const c = table.byId(id);
    if (!c || c.isRepeat) return;
    const items = game.mode !== 'free' ? [] : [{ label: c.custom ? 'コードを編集' : 'これをもとに自作コードを作る', hint: c.custom ? '' : 'もとのコードはそのまま残ります', onClick: () => startEdit(id) }];          // フリープレイ以外では、名前と読み方だけ（2026-12-30）
    if (c.custom) items.push({ label: 'このコードを削除', danger: true, hint: '盤の上にある同じ駒も外れます', onClick: () => { chordStore.removeCustom(id); hud.toast(`自作コード「${c.name}」を削除しました`); } });
    const say = readingOf(c.name), sayC = readingOf(c.symbol);
    chordMenu.open({ x, y, title: `${c.name}（${c.symbol}）`, sub: say && sayC ? `読み方: ${say}（${sayC}）` : '', items, touch });
  }

  // ============================================================ リズム・コード編集の内容の取り込み（公開ページ。タイトルの「リズムを取り込む」・音のメニューのボタン・リンク（#lib=）から開く）
  const countOf = (r) => ({ drums: r.drums.length, backings: r.backings.length, progressions: r.progressions.length, skipped: r.skipped });
  const libImport = new LibImport({
    root: $('#libimport'), getLibrary: () => save.library, getCloud: () => ({ enabled: cloud.enabled, state: cloud.state, lib: cloud.lib }), canOpen: () => ['play', 'title', 'stages'].includes(app.state) && !howto.isOpen,
    onPreview: (text) => { const d = decodeShare(text); return d.ok ? { ok: true, counts: countOf(sanitizeShared(d.data, chordNames)) } : d; },
    onImport: (text) => {
      const d = decodeShare(text);
      if (!d.ok) return d;
      const inc = sanitizeShared(d.data, chordNames);
      if (!inc.drums.length && !inc.backings.length && !inc.progressions.length) return { ok: false, error: '取り込める内容が、ありませんでした' };
      const m = mergeIntoLibrary(save.library, inc);
      save.library = m.lib; writeSave(save); app.library.reloadLocal();
      return { ok: true, added: m.added, updated: m.updated, full: m.full, skipped: inc.skipped };
    },
    onRemove: (kind, id) => { save.library = removeFromLibrary(save.library, kind, id); writeSave(save); app.library.reloadLocal(); },
    onOpen: () => {
      app.libPrev = app.state;
      if (app.input) app.input.cancel();
      if (app.state === 'play') { app.state = 'libimport'; hud.clearStamps(); screens.show('hud', 'libimport'); }
      else screens.show(app.state === 'stages' ? 'stages' : 'title', 'libimport');          // タイトル・ステージ選択の上に重ねる（状態は、そのまま。タイトルのデモも止まらない）
    },
    onClose: () => { screens.hide('libimport'); if (app.libPrev === 'play') returnToPlay(); },
  });
  app.libImport = libImport;
  // リンク（…/#lib=コード）から開かれたとき: 取り込みの画面を、内容を入れて開く（公開ページだけ）
  function openSharedLink() {
    const hash = location.hash || '';
    if (!app.device.offline || !hash.includes('lib=')) return;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 何もしない */ }
    libImport.open({ text: hash });
  }

  // 説明の図（スライド・使い方）の中の駒を押したとき: そのコードを鳴らす（お手本を聴いている途中なら、止めてから）
  function playPictureChord(name) {
    const c = table.baseByName(name) || table.byName(name);
    if (!c) return false;
    if (app.example) stopExample(true);
    if (app.engine && !app.muted) app.engine.audition(c.id, undefined, 1.2);
    return true;
  }

  // ============================================================ 使い方（動く図で、操作と機能を説明する。タイトルの「使い方」・上のバーの「？」・? キー）
  const howto = new HowTo({
    getContext: () => ({ table, icons: app.poseIcons || {}, poseFor: poseForChord, playChord: playPictureChord,          // 「駒の人型」のページの絵・例の駒・下の駒のカードの人型の絵。playChord: 図の中の駒を押したとき
      goMode: app.state === 'title' ? (act) => { howto.close(); const b = $(`#title .menu button[data-act="${act}"]`); if (b) b.click(); } : null }),          // 「遊び方」のページの箱: タイトルから開いたときは、押すと始められる
    root: $('#howto'), canOpen: () => ['play', 'title', 'stages'].includes(app.state) && !libImport.isOpen && !(app.study && app.study.blind),          // 取り込みの画面が開いているときは、開かない（タイトル・ステージ選択の上には、重ねる画面は1つだけ）
    onOpen: () => {
      app.howtoPrev = app.state;
      if (app.input) app.input.cancel();
      if (!save.howtoSeen) { save.howtoSeen = true; writeSave(save); refreshHowtoMark(); }
      if (app.state === 'play') { app.state = 'howto'; hud.clearStamps(); screens.show('hud', 'howto'); }
      else screens.show(app.state === 'stages' ? 'stages' : 'title', 'howto');          // タイトル・ステージ選択の上に重ねる（状態は、そのまま。タイトルのデモも止まらない）
    },
    onClose: () => { screens.hide('howto'); if (app.howtoPrev === 'play') returnToPlay(); },
  });
  app.howto = howto;
  const refreshHowtoMark = () => $('#btn-howto-title').classList.toggle('attn', !save.howtoSeen);          // はじめてのとき、タイトルの「使い方」に印をつける
  refreshHowtoMark();

  // ============================================================ チュートリアルの説明（スライド。絵つき・1枚ずつ。ステージの始まりと、「ガイド」を押したときに開く）
  const slides = new TutorialSlides({
    root: $('#slides'), canOpen: () => app.state === 'play' && game.mode === 'tutorial',
    trim: (stage, deck) => (stage && stage.id === 't00' ? trimSlides(deck, save.theory && save.theory.done) : deck),          // 理論コースの第4章まで終えた人には、t00 の、度数・コードの名前の説明を省く（「くわしい説明も見る」で、もどせる）
    getContext: () => ({ table, icons: app.poseIcons || {}, poseFor: poseForChord, playChord: playPictureChord, play: (notes) => { if (app.engine) app.engine.auditionNotes(notes, { duration: 0.9 }); } }),          // play: 図のドレミ・鍵盤をタップしたとき、その音を鳴らす
    onOpen: () => {
      app.slidesPrev = app.state;
      if (app.input) app.input.cancel();
      app.state = 'slides'; hud.clearStamps(); scorefx.clear(); screens.show('hud', 'slides');
    },
    onClose: () => { screens.hide('slides'); if (app.example) stopExample(true); if (app.slidesPrev === 'play') { returnToPlay(); scheduleTour(tourIdsFor(game.mode), 'play'); } },          // 説明を閉じたら、はじめてのときだけ、機能の案内
    onListen: (stage) => playExample((stage.solution || []).map((x) => x[1]), { bpm: stage.bpm }),
    numberOf: (stage) => (app.study && app.study.active ? app.study.stageLabel(stage) : ''),          // 調査では「ステージ 1/8」（上のバーの札と、同じ数え方）
  });
  app.slides = slides;
  const slidesAutoOn = new URLSearchParams(location.search).get('slides') !== '0';              // ?slides=0 で、自動で開かない（テスト・動作確認用）
  function openSlides() { if (game.stage && slides.hasSlides(game.stage)) slides.open(game.stage, { index: 0 }); }
  function maybeAutoSlides(stage) { if (slidesAutoOn && slides.hasSlides(stage)) slides.open(stage, { index: 0, auto: true }); }          // クリアずみのステージでも、始まるたびに、必ず開く（2026-12-01 夜のご指定）
  // 用語の説明のポップアップ（青い下線の用語をタップ。ui/glossarypop.js）
  app.glossary = new GlossaryPop({ root: $('#gl-layer') });
  hud.onSlides = openSlides;

  // ============================================================ 音楽理論の基礎（タイトルの「知る」。2026-12-04 のご指定: 基礎を学んでから、チュートリアルへ。2026-12-07 から 7つの章）
  //   開いているあいだは、タイトルの音楽（デモ）を止めて、鍵盤・和音の音だけを鳴らす（ピアノ）。閉じると、タイトルにもどる（デモが、また始まる）
  const theoryAudio = {
    // 音が止まっていたら（画面を消す・ほかのアプリへ移る・電話などで止まる）、押した瞬間に、再開する（2026-12-08 の点検: 戻って最初の1回は、鍵盤を押しても、鳴らなかった）。
    //   止まっているあいだに予約した音は、再開と同時に鳴る
    ok: () => {
      if (!app.engine) return false;
      const c = app.engine.ctx;
      if (c.state === 'suspended' || c.state === 'interrupted') { c.resume().catch(() => {}); return true; }
      return c.state === 'running';
    },
    muted: () => !!app.muted,
    now: () => app.engine.ctx.currentTime,
    play: (notes, { duration = 1, arpeggio = false } = {}) => app.engine.auditionNotes(notes, { duration, arpeggio }),
    at: (notes, when, duration) => app.engine.auditionNotes(notes, { when, duration }),
    stop: () => { if (app.engine) app.engine.silence(); },
    toggleMute: () => { toggleSound(); return !!app.muted; },
  };
  const theory = new TheoryCourse({
    root: $('#theory'), audio: theoryAudio, getSave: () => save, writeSave: () => writeSave(save), getTable: () => table,
    canOpen: () => ['title', 'stages', 'study'].includes(app.state) && !howto.isOpen && !libImport.isOpen && !coach.isOpen,
    onOpen: () => {
      app.theoryPrev = app.state;
      stopDemo();
      if (app.engine) { app.engine.stop(); app.engine.setInstrument('piano'); soundMenu.refreshLabel(); }
      game.clear({ source: 'demo' });
      app.state = 'theory'; hud.clearStamps(); screens.show(app.study && app.study.active ? 'study' : 'title', 'theory');          // 調査の学習中は、調査の画面（#study）の上に開く
    },
    onClose: () => { screens.hide('theory'); showTitle(); const b = $('#title .menu button[data-act="theory"]'); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* 何もしない */ } } },          // 閉じたら、「知る」のボタンにフォーカスを戻す（キーボードで続けられる）
    onTutorial: () => { screens.hide('theory'); startStage(STAGES[0], 'tutorial'); },
    onEvent: (type, data) => { if (app.recorder) app.recorder.log(type, data); },
  });
  app.theory = theory;

  // ============================================================ 機能の案内（コーチマーク。2026-12-04 のご指定: アイビスペイントの簡易チュートリアルのように、初回だけ、ボタンに吹き出しで説明。そのボタンのほかは暗く）
  //   title = タイトルではじめて / play = 遊ぶ画面ではじめて（チュートリアルは、説明のスライドを閉じたあと）/ free = フリープレイではじめて（play のつづき）
  //   どこを押しても、つぎへ。スキップ・Esc で、おわり。見た案内は save.tours に覚える。MENU の「機能の案内」で、もう一度。?tour=0 で、自動では出さない（テスト用）
  const boardRect = () => {
    try {
      const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => scene.slotToScreen(i, 0));
      const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), cell = Math.abs(pts[1].x - pts[0].x) || 40;
      return { left: Math.min(...xs) - cell * 0.55, top: Math.min(...ys) - cell * 0.6, width: Math.max(...xs) - Math.min(...xs) + cell * 1.1, height: Math.max(...ys) - Math.min(...ys) + cell * 1.2 };
    } catch (e) { return null; }
  };
  const TOURS = {
    title: [
      { target: '#title .menu button[data-act="theory"]', title: '音楽理論の基礎', text: '音楽理論が初めてなら、ここから。音の名前からコード進行のしくみまでを、鍵盤をさわりながら学べます。' },
      { target: '#title .menu button[data-act="tutorial"]', title: 'チュートリアル', text: '駒の並べ方と「技」（特徴のあるコードのつながり）を、1つずつ覚えます。' },
      { target: '#title .menu button[data-act="free"]', title: 'フリープレイ', text: '全部の駒を使って、自由にコード進行を作れます。' },
      { target: '#btn-howto-title', title: '使い方', text: '操作や機能の説明は、いつでもここから見られます。' },
    ],
    // 遊ぶ画面の案内は、使う順の6つ（置く → 聴く → 点 → ヒント → MENU）。シークバー・音色・音量は、「便利な機能」（tips）へ分けた（2026-12-12。ご承認: 後で決めること 2。初回に覚えることを減らす）
    play: [
      { target: boardRect, title: '盤', text: 'ここに下の駒（コード）を並べます。1番から順にくり返し演奏されます。', pad: 4 },
      { target: '#tray', title: '駒', text: '駒を押してから、盤の場所を押すと置けます（ドラッグでも置けます）。駒をすばやく2回押すと、次の場所に置かれます。' },
      { target: '#btn-play', title: '演奏', text: '演奏を止める・始める（スペースキーでも）。' },
      { target: '#side .score-card', title: '得点', text: '技が決まると、点が入ります。点が動いた理由は、駒の近くの札と「技」の一覧に出ます。' },
      { target: '#btn-hint', title: 'ヒント', text: '次に置くとよい駒が、盤の上にうっすら出ます。' },
      { target: '#btn-menu', title: 'MENU', text: '使い方・やり直し・タイトルへ戻る・この案内をもう一度見るときは、ここから。' },
    ],
    // 調査の学習の中: 操作の練習のあとなので、初めて出てくるものだけ
    study: [
      { target: '#side .score-card', title: '得点', text: '技が決まると、点が入ります。点が動いた理由は、駒の近くの札と「技」の一覧に出ます。' },
      { target: '#btn-hint', title: 'ヒント', text: '押して ON にすると、次に置くとよい駒が、盤の上にうっすら出ます。' },
      { target: '#btn-menu', title: 'MENU', text: '使い方を見る・やり直す・途中でやめる、はここから。' },
    ],
    // 便利な機能: 最初のクリアのあと（次のステージの始まり）と、フリープレイの、2回目以降の始まりに、はじめてだけ出す
    tips: [
      { target: '#seekbar', title: 'シークバー', text: 'いま演奏している位置です。つかんで動かすと、巻き戻し・早送りができます。' },
      { target: '#btn-soundmenu', title: '音色', text: 'ピアノ・エレピなどの音色、ドラムのビート、伴奏の形を選べます。' },
      { target: '#btn-sound', title: '音量', text: '全体・ドラム・伴奏の音量を変えられます。' },
    ],
    free: [
      { target: '#btn-presets', title: 'プリセット', text: '気に入ったコード進行を保存して、後で呼び出せます。' },
      { target: '#btn-studio', title: 'メロディ', text: 'コード進行に合うメロディを自動でつけたり、自分で書いたりできます。' },
      { target: '#btn-chord-new', title: 'コードを作る', text: '音を選んで自分だけのコードを作れます。' },
      { target: boardRect, title: '場所を分ける', text: '置いてある駒の左側か右側に別の駒を重ねると、1つの場所を前半と後半に分けられます。', pad: 4 },
    ],
  };
  const tourAuto = new URLSearchParams(location.search).get('tour') !== '0';
  const tourSeen = (id) => !!(save.tours && save.tours[id]);
  // ステージの始まりに出す案内の一覧。基本の案内（遊ぶ画面・フリープレイ）を見たあと、「便利な機能」を足す: チュートリアルは、1つ以上クリアしたあと / フリープレイは、2回目から
  function tourIdsFor(mode) {
    const base = mode === 'free' ? ['play', 'free'] : ['play'];
    if (app.study) return mode === 'free' ? ['study', 'free'] : ['study'];                                         // 調査中は、初めて出てくるもの（得点・ヒント・MENU）だけ。盤と駒は、操作の練習と課題で、もう使っている。「便利な機能」（シークバー・音色・音量）も、出さない（学習と関係のない案内を、増やさない。2026-12-29）
    const cleared = Object.keys(save.cleared || {}).length > 0;
    return base.every(tourSeen) && (mode === 'free' || cleared) ? base.concat('tips') : base;
  }
  const tourIdsAll = (mode) => (mode === 'free' ? ['play', 'free', 'tips'] : ['play', 'tips']);          // MENU の「機能の案内」: 全部
  app.tourIdsFor = tourIdsFor;
  function markTours(id) {
    if (!id) return;
    save.tours = { ...(save.tours || {}) };
    for (const k of String(id).split('+')) save.tours[k] = true;
    writeSave(save);
  }
  const coach = new CoachMarks({ root: $('#coach'), onEnd: (id) => markTours(id), onEvent: (type, d) => { if (app.recorder) app.recorder.log(type, d); } });
  app.coach = coach;
  // ids: 案内の名前（配列でつなげる）。force: 見たことがあっても出す（MENU の「機能の案内」）
  function startTour(ids, { force = false } = {}) {
    const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => TOURS[id] && (force || !tourSeen(id)));
    if (!list.length || coach.isOpen || !['play', 'title'].includes(app.state) || screens.overlay) return false;          // 遊ぶ画面・タイトルのときだけ。使い方・取り込みなどが重なっているときも、出さない（タイトルの上の使い方は、state が title のまま。でたらめ操作のテストで見つけた）
    if (app.input) app.input.cancel();
    return coach.start(list.join('+'), list.flatMap((id) => TOURS[id]));
  }
  // はじめてのときだけ、少し待ってから出す（画面が落ち着いてから）。そのとき、ほかの画面が開いていれば出さない（次の機会に）
  function scheduleTour(ids, state) {
    if (!tourAuto) return;
    const list = (Array.isArray(ids) ? ids : [ids]).filter((id) => !tourSeen(id));
    if (!list.length) return;
    clearTimeout(app.tourTimer);
    app.tourTimer = setTimeout(() => {
      if (app.state !== state || coach.isOpen || theory.isOpen || howto.isOpen || libImport.isOpen || slides.isOpen) return;
      if (app.recorder && app.recorder.surveyOpen) return;
      startTour(list);
    }, 900);
  }
  app.startTour = startTour; app.scheduleTour = scheduleTour;

  // ============================================================ 技の詳細（技の枠・「技」の一覧の行・「理由」の「くわしく」を押すと開く）
  let videoResume = false;                       // 動画（YouTube）を見ているあいだは、ゲームの演奏を止める。見終わったら、もとにもどす
  const trickVideo = (on) => {
    if (!app.engine) return;
    if (on) { stopExample(false); videoResume = videoResume || app.engine.playing; app.engine.stop(); }
    else { if (videoResume && app.playing && app.state === 'trickdetail') app.engine.start(); videoResume = false; }
  };
  const trickDetail = new TrickDetail({
    root: $('#trickdetail'),
    onVideo: trickVideo,
    onEvent: (type, data) => { if (app.recorder) app.recorder.log(type, data); },
    onListen: (ins) => playExample(ins.chords, { bpm: app.engine ? app.engine.bpm : 100 }),
    onOpen: () => { if (app.input) app.input.cancel(); app.state = 'trickdetail'; hud.clearStamps(); screens.show('hud', 'trickdetail'); },
    onClose: () => { screens.hide('trickdetail'); returnToPlay(); },
  });
  app.trickDetail = trickDetail;
  hud.onOpenDetail = (ins) => { if (app.state === 'play') trickDetail.show(ins); };

  // ============================================================ 入力・実機
  const input = new Input({ scene, game, hud, table, canvas, audition: (id) => { if (app.engine && !app.muted) app.engine.audition(id); }, sfx: () => (app.muted ? null : app.sfx), enabled: () => app.state === 'play' && !(app.device && app.device.live),
    onLabel: (ins) => hud.openDetail(ins), canInspect: () => app.state === 'play',
    onContext: openChordMenu, canContext: () => app.state === 'play' && (game.mode === 'free' || !app.study), onContextClose: () => chordMenu.close(), isEditPick: () => app.editPick && app.state === 'play', onEditPick: startEdit, onEditPickCancel: () => setEditPick(false), onEditDrop: (id) => { if (game.mode === 'free') startEdit(id); } });
  input.attach();
  if (iosLayer) { input.addSurface(iosLayer.attachBoard(canvas)); input.onArmedChange = (on) => iosLayer.setBoardActive(on); }          // iPhone: 駒を選んだあと、盤をさわって置くとき、スイッチをさわる（振動）
  input.onPlacing = () => scorefx.makeWay();                                        // 次の駒を選んだら、盤にかかっている点の理由の札は、引っこめる（札の上では、駒が置けないため）
  app.input = input;
  game.syncSource = () => (app.device && app.device.live ? app.device.latest : null);      // 実機の盤を見ているときは、ステージが変わっても、置いてある駒を盤に出す
  app.device = new DeviceLink({
    table,
    onBoard: (ids, opts) => { if (['play', 'title', 'pause', 'presets', 'studio', 'trickdetail', 'chordlab', 'libimport', 'result'].includes(app.state)) game.setBoard(ids, { source: opts && opts.sync ? 'device-sync' : 'device' }); },   // sync = 最初に、盤の全体をそろえるとき（試聴は鳴らさない）
    onStatus: (st) => {
      $('#device-state').textContent = st.label; $('#btn-device').classList.toggle('on', st.live);
      document.body.classList.toggle('device-live', st.live);
      const b = $('#btn-device-hud'); b.classList.toggle('on', st.live);
      $('#device-hud-state').textContent = st.live ? '実機' : st.connected && st.esp ? '画面' : '画面';
      b.title = st.live ? '実機の盤の駒で遊んでいます（クリックで画面の盤に切り替え）' : st.connected && st.esp ? '実機の盤があります（クリックで実機の盤に切り替え）' : '実機の盤はつながっていません';
      if (st.live !== app.lastLive) { app.lastLive = st.live; if (st.live) { hud.toast('実機の盤につながりました'); app.input && app.input.cancel(); } }
    },
  });
  app.device.onLibrary = (ev) => app.library.notify(ev);
  if (app.device.offline) document.body.classList.add('web-only');          // 公開ページ（https）: 実機のボタンは隠す（画面の盤だけ）
  $('#btn-device').addEventListener('click', () => { if (app.device.needsBridge) { app.device.connectBridge(); hud.toast('ブリッジを ESP32 につないでいます…'); } else app.device.toggle(); });
  $('#btn-device-hud').addEventListener('click', () => { if (app.device.needsBridge) { app.device.connectBridge(); hud.toast('ブリッジを ESP32 につないでいます…'); } else app.device.toggle(); });

  // ============================================================ 調査モード（?study=pilot / main。docs/study_mode_spec.md）
  //   ふだんの遊びでは、何も作らない。調査の画面（#study）は、ほかの画面の上に出す。ゲームの部品（盤・ステージ・理論の基礎）は、そのまま使う。進行は game/js/game/study/controller.js
  //   調査の保存は、ふだんの遊びとは別（game/js/game/save.js の KEY）。参加者が変わるとき（同意のあと）は、まっさらにもどす
  function showStudyBase() {                                                          // 調査の画面だけを出す（盤・ステージ・演奏は、止める）
    closeOverlays(); stopDemo();
    app.clearPending = null; hideClearBar();
    if (app.input) app.input.cancel();                                                // 駒をつかんだまま、課題の時間が来たとき
    app.state = 'study'; app.paused = false; app.demoToken++;
    table.setMode('base'); setEditPick(false); chordMenu.close();
    enterMode(null, 'free');
    hud.clearStamps();
    game.loadStage(FREE_STAGE, 'free'); game.demoMode = true;
    game.setHints(false);
    if (app.engine) app.engine.stop();
    scene.setShift(0);
    screens.show('study');
  }
  const studyMode = studyModeOf(location.search);
  if (studyMode) {
    const q = new URLSearchParams(location.search), skipms = Number(q.get('skipms'));
    app.study = new StudyController({
      mode: studyMode, app, ui: new StudyScreens({ root: $('#study'), mode: studyMode }), dev: q.get('dev') === '1', urlPid: q.get('pid') || '', openers: q.get('opener') !== '0', skipAfterMs: skipms > 0 ? skipms : undefined,
      composeMs: Number(q.get('composems')) > 0 ? Number(q.get('composems')) : undefined, taskMs: Number(q.get('taskms')) > 0 ? Number(q.get('taskms')) : undefined, composeMinMs: q.get('composemin') !== null && q.get('composemin') !== '' && Number(q.get('composemin')) >= 0 ? Number(q.get('composemin')) : undefined,
      host: {
        showBase: showStudyBase,
        startStage: (st, m) => startStage(st, m),
        taskTime: (text, low) => { melodyView.setTime(text, low); buildView.setTime(text, low); },          // 課題の残り時間
        opsProgress: (snap) => buildView.setOps(snap),          // 操作の練習: 3つの手順の進み具合を、上の帯に出す
        caption: (label, sub = '') => { const el = $('#stage-no'); if (el && label) el.replaceChildren(kindLabel(label), ...(sub ? [h('i', { class: 'sk-sub' }, sub)] : [])); },          // 左上の見出し（「ステージ 2」の場所）を、調査の「いま何の時間か」の札（事後テスト 1/3・学習 2/3 + ステージ 1/8）にする
        openTheory: (o) => theory.openGuided(o),
        art: (spec) => buildArt(spec, { table, icons: app.poseIcons || {}, poseFor: poseForChord, play: (notes) => { if (app.engine && !app.muted) app.engine.auditionNotes(notes, { duration: 0.9 }); } }),          // 説明のページの図（ゲームの駒と同じ見た目の盤・駒・鍵盤）
        playKey: (m) => { if (!app.muted && theoryAudio.ok()) app.engine.auditionNotes([m], { duration: 1 }); },          // 知識テストの鍵盤（音が鳴るだけ）
        recStatus: () => ({ sink: app.recorder ? app.recorder.sink : 'file' }),          // 記録の送り先（cloud = 自動で届く / bridge = このパソコンに保存 / file = 最後にファイルを保存）
        setKey: (k) => (app.recorder ? app.recorder.setKey(k) : Promise.resolve('file')),          // 合言葉を、あとから入れる（合言葉のないリンクのとき）
        resetSave: () => { for (const k of Object.keys(save)) delete save[k]; Object.assign(save, resetSave()); writeSave(save); applyVolume(); applyHelp(); },
        toast: (m) => hud.toast(m),
        // 自由につくる時間の、下のバー（ステージクリアのあとのバーを使う）。のこり時間の文・「つぎへ」が押せるか
        composeBar: {
          show: (o) => showClearBar(game.stage, null, { kind: o.kind || 'compose', title: o.title, note: o.note, nextLabel: o.nextLabel }),          // kind: compose = 自由に作る（学習の3つ目）/ study-free = 調査の後の自由な時間
          note: (t) => { const el = $('#clear-bar-note'); if (el && plainText(el) !== t) el.textContent = t; },
          next: (on) => { const b = $('#btn-clear-next'); if (b) b.disabled = !on; },
          label: (t) => setClearNext(t, 'compose'),          // ボタンの文だけを替える（残り3分になったとき）
          hide: () => { if (app.clearBarKind === 'compose' || app.clearBarKind === 'study-free') hideClearBar(); },
        },
        soundCheck: () => { if (app.muted || !theoryAudio.ok()) return false; const c = table.byName('Ⅰ'); if (!c) return false; app.engine.audition(c.id, undefined, 1.4); return true; },
      },
    });
  }

  // ============================================================ 起動
  async function begin(withAudio) {
    if (app.state !== 'splash') return;
    if (app.recorder && !app.recorder.ready && !app.study) return;                        // 記録つき: 初心者か経験者かを選ぶまで、始めない（調査モードは、同意の画面から始まる）
    if (withAudio) {
      $('#btn-start').classList.add('hidden');
      try { await startAudio(); } catch (e) { console.error(e); hud.toast('音を読み込めませんでした。音なしで続けます'); }
    }
    app.device.start();
    app.library.start();
    startCloud();
    if (app.study) { app.study.start(); return; }                                          // 調査モード: タイトルではなく、説明と同意の画面から
    showTitle();
    openSharedLink();
  }
  app.begin = begin; app.startStage = startStage; app.showTitle = showTitle; app.showStages = showStages;
  window.__stages = STAGES; window.__free = () => FREE_STAGE; window.__challenge = () => CHALLENGE_STAGE; window.__melodies = MELODY_STAGES;
  app.showMelodies = showMelodies; app.showTrials = showTrials; window.__trials = TRIAL_STAGES;
  hud.onTrialDone = finishTrial;

  bindButtons();
  hud.setCollection(game.collection());
  screens.show('splash');
  // 背景に、ゆっくり進む盤を置いておく（起動の画面）
  ['ⅣM7', 'Ⅴ7', 'Ⅲm7', 'Ⅵm7'].forEach((n, i) => scene.setPiece(i, table.byName(n), { animate: false }));
  if (!isPortraitPhone()) { scene.setShift(-1.9); scene.shiftX = -1.9; }          // タイトルと同じ場所（ロゴ・文字の右）に。まん中だと、文字と重なる

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (app.engine && app.engine.ctx.state === 'running') for (const e of app.engine.pollEvents()) handleAudioEvent(e);
    if (app.engine && app.engine.scrub) app.engine.scrubTick(now);                       // シークバーを動かしていない間は、巻き戻しの音を、消していく
    seekbar.update(seekInfo());
    if (!app.paused && (game.mode !== 'challenge' || app.state === 'play')) game.tick(dt);          // タイムアタックの残り時間は、盤が見えているときだけ減る（以前は、MENU では止まるのに、「？」と技の詳細を開いている間は減りつづけた。2026-12-30）
    if (melodyView.visible) {                                                          // メロディの帯の、再生位置の線
      const en = app.engine;
      if (en && en.ctx.state === 'running' && game.mode === 'melody') { const p = en.loopPosAt(en.ctx.currentTime - (en.ctx.outputLatency || 0)); melodyView.setPlayhead(Math.min(1, p.pos / p.len)); }          // 止めているあいだは、演奏を始める位置
      else melodyView.setPlayhead(null);
    }
    if (studio.isOpen) {                                                               // メロディの画面の、再生位置の線
      const en = app.engine;
      studio.setPlayhead(en && en.playing && en.ctx.state === 'running' ? en.loopSlotAt(en.ctx.currentTime - (en.ctx.outputLatency || 0)) / 64 : null);
    }
    { const st = hud.el.stamp.firstElementChild, r = st ? st.getBoundingClientRect() : null; scene.setLabelMask([...(r && r.width ? [[r.left, r.top, r.right, r.bottom]] : []), ...scorefx.cards.map((c) => [c.box.l, c.box.t, c.box.r, c.box.b])]); }        // 技のスタンプ・点の理由の札の下になる、盤の札は、そのあいだだけ、かくす
    scene.render(dt);
    window.__frames = (window.__frames || 0) + 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__ready = true;
}

main().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:10px;top:10px;color:#f88;z-index:99;white-space:pre-wrap">${String(e.stack || e)}</pre>`); window.__error = String(e.stack || e); });
