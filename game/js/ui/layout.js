// 画面の大きさ・向きの判定と、スマホ向けの配置の補助（2026-11-23）。game/css/mobile.css と、同じ条件で動く。
//   縦持ち = 幅 900px 以下で、高さ 521px 以上（iPhone・iPad の縦持ち）。または、幅 900px 以下の縦長（高さ 520px 以下でも。2026-12-03: 文字を大きくした iPhone の 317×516 が、横持ちになっていた）/
//   横持ち = 高さ 520px 以下で、幅 1000px 以下の、横長（iPhone など）。PC の窓を細くしても、この配置になる
import { $ } from './dom.js';

export const PHONE_QUERY = '(max-width: 900px) and (min-height: 521px), (max-width: 900px) and (orientation: portrait), (max-height: 520px) and (max-width: 1000px) and (orientation: landscape)';
export const isPhone = () => window.matchMedia(PHONE_QUERY).matches;
export const isPortraitPhone = () => window.matchMedia('(max-width: 900px) and (min-height: 521px), (max-width: 900px) and (orientation: portrait)').matches;
export const isTouchDevice = () => window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0 && /iPhone|iPad|iPod|Android/.test(navigator.userAgent);

// 上のバーの、横になぞる入れ物（overflow-x: auto）の中に、ふきだし（音のメニュー・音量のメニュー）を置くと、iPhone（Safari）では、入れ物の外が切り取られて、見えなくなる。
// スマホの配置のときだけ、ふきだしを、画面全体（#ui）の直下に移す（PC では、もとの場所 = ボタンのすぐ下のまま）
export function mountPopup(root, home) {
  const ui = $('#ui');
  if (!ui || !home) return;
  if (isPhone()) { if (root.parentElement !== ui) ui.append(root); }
  else if (root.parentElement !== home) home.append(root);
}

const visibleRect = (el) => {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 1 && r.height > 1 ? r : null;
};

// 盤（3D）が、見える範囲: スマホで、上のバー・得点・メロディの帯・手順の帯の下から、トレイの上まで（px）。HUD が出ていないときは null（既定の位置）
// PC（スマホの配置でないとき）: 盤が見える、左右の範囲 { left, right }。左右の説明の欄（ガイド・得点の列）のあいだ。HUD が出ていないときは null
export function boardRegionX() {
  const tb = visibleRect($('#topbar'));
  if (!tb) return null;
  let left = 0, right = window.innerWidth;
  const g = visibleRect($('#guide')), sd = visibleRect($('#side'));
  if (g && g.left < window.innerWidth / 2) left = Math.max(left, g.right + 8);
  if (sd && sd.left > window.innerWidth / 2) right = Math.min(right, sd.left - 8);
  return right - left > 100 ? { left, right } : null;
}

export function boardRegion(portrait = true) {
  const tb = visibleRect($('#topbar')), tw = visibleRect($('#tray-wrap'));
  if (!tb || !tw) return null;
  let top = tb.bottom;
  for (const sel of portrait ? ['#seekbar', '#side .score-card', '#melody-roll', '#step-bar.show'] : ['#seekbar', '#melody-roll']) {      // 横持ちは、得点が、右の列に、手順の帯が、左の上のはしにあるので、盤の上には、かぶらない。シークバーは、どちらでも、盤の上
    const r = visibleRect($(sel));
    if (r) top = Math.max(top, r.bottom + 4);
  }
  const blind = !portrait && document.body.classList.contains('study-blind') ? visibleRect($('#melody-roll')) : null;          // 調査の課題を、横持ちで: 帯は、左の欄。盤は、その右に
  if (blind) top = tb.bottom;
  let bottom = tw.top - 4;
  if (portrait && document.body.classList.contains('guide-open')) {            // ガイドのシート（画面の下から立ちあがる）が開いているあいだは、盤を、そのシートの上に、収める（盤が、シートの下にかくれないように）
    const gd = visibleRect($('#guide'));
    if (gd && gd.top > top + 60) bottom = Math.min(bottom, gd.top - 4);
  }
  const region = { top, bottom };
  if (blind && window.innerWidth - blind.right > 200) { region.left = blind.right + 8; region.right = window.innerWidth - 8; }
  if (!portrait && document.body.classList.contains('guide-open')) {           // 横持ち: ガイドは、左に立つ欄。盤を、その右（得点の列の左）のあいだへ寄せる
    const gd = visibleRect($('#guide')), sd = visibleRect($('#side'));
    if (gd && gd.left < window.innerWidth / 2) {
      const left = gd.right + 8, right = sd && sd.left > window.innerWidth / 2 ? sd.left - 8 : window.innerWidth - 8;
      if (right - left > 200) { region.left = left; region.right = right; }
    }
  }
  return region;
}

// 画面が変わったときに、onChange({ phone, portrait }) を呼ぶ。上のバー・トレイの高さ・得点の下の位置を CSS 変数（--topbar-h・--tray-h・--score-bottom）にも出す（パネルの位置の計算に使う）
export function watchLayout(onChange = () => {}) {
  const root = document.documentElement;
  const update = () => {
    const phone = isPhone(), portrait = isPortraitPhone();
    document.body.classList.toggle('is-phone', phone);
    document.body.classList.toggle('is-touch', isTouchDevice());
    const tb = $('#topbar'), tw = $('#tray-wrap');
    if (tb && tb.offsetHeight) root.style.setProperty('--topbar-h', `${tb.offsetHeight}px`);
    if (tw && tw.offsetHeight) root.style.setProperty('--tray-h', `${tw.offsetHeight}px`);
    const sc = visibleRect($('#side .score-card'));
    if (sc) root.style.setProperty('--score-bottom', `${Math.round(sc.bottom)}px`); else root.style.removeProperty('--score-bottom');
    let stack = sc ? sc.bottom : 0;                                        // 得点・シークバー・メロディの帯・手順の帯のうち、いちばん下（技のスタンプは、この下に出す）
    for (const sel of ['#seekbar', '#melody-roll', '#step-bar.show']) { const r = visibleRect($(sel)); if (r) stack = Math.max(stack, r.bottom); }
    if (stack) root.style.setProperty('--stack-bottom', `${Math.round(stack)}px`); else root.style.removeProperty('--stack-bottom');
    const sk = visibleRect($('#seekbar')), tbr = visibleRect($('#topbar'));
    const rem = parseFloat(getComputedStyle(root).fontSize) || 14;
    const inset = !phone && sk && tbr ? Math.max(0, Math.round(sk.bottom + 0.3 * rem - tbr.bottom - 1.1 * rem)) : 0;       // PC: 3D の盤を、シークバーにかからないぶん（上のバーの下 1.1rem は、もともと、技のラベルの上があく。バーの下 0.3rem + その空きをのぞいた量）下げる
    const labelTop = phone && portrait ? Math.max(stack, tbr ? tbr.bottom : 0) : Math.max(sk ? sk.bottom : 0, tbr ? tbr.bottom : 0, visibleRect($('#melody-roll')) ? visibleRect($('#melody-roll')).bottom : 0);       // 技の名前の札（3D）を出してよい、いちばん上
    onChange({ phone, portrait, region: phone ? boardRegion(portrait) : boardRegionX(), inset, labelTop: labelTop ? labelTop + 0.3 * rem : 0,
      labelBottom: tw && visibleRect(tw) && !document.body.classList.contains('study-blind') ? visibleRect(tw).top - 0.25 * rem : 0 });          // 技の札を出してよい、いちばん下（下のトレイの上）。調査の課題では、札が出ないので、決めない
  };
  const mq = window.matchMedia(PHONE_QUERY);
  if (mq.addEventListener) mq.addEventListener('change', update); else if (mq.addListener) mq.addListener(update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => setTimeout(update, 250));
  if (window.ResizeObserver) {
    // 大きさが変わったときの update は、そのフレームの外（次のフレーム）に回す。update は、観察している部品の大きさに効く値（--tray-h など）を書きかえるので、
    // 観察の通知の中で、そのまま実行すると、「ResizeObserver loop completed with undelivered notifications」のエラーが出ることがある（2026-11-24。横持ちの小さい画面で、ガイドの高さがトレイの高さに依存するため）
    let pending = 0;
    const later = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; update(); }); };
    const ro = new ResizeObserver(later);
    for (const sel of ['#topbar', '#tray-wrap', '#side', '#side .score-card', '#melody-roll', '#step-bar', '#guide', '#seekbar']) { const el = $(sel); if (el) ro.observe(el); }
  }
  update();
  return update;
}
