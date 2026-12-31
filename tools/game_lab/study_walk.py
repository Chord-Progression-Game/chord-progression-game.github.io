#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
調査モード（?study=main）を、参加者と同じ道すじで、本物の Chrome で最初から最後まで歩いて、全部の画面を撮る。見た目の点検用（2026-12-28 の総点検で使った）。
  使い方（どこからでも）:
    python3 tools/game_lab/study_walk.py mac 出力フォルダ                 全部（約8分）
    python3 tools/game_lab/study_walk.py iphone 出力フォルダ intro,pre     一部だけ
  画面の大きさ: mac（1440×740 = 13インチの Mac の Chrome）・wide・macsmall・iphone（402×654）・tall・se・land（横持ち）・ipad
  部分: intro（同意〜操作の練習）・pre（事前テスト）・items（もう一方の問題・途中のテスト）・thA thB（理論の基礎）・build（作る課題）・tutA tutB（チュートリアル）・after（自由に作る〜終わり）・resume（続きから）
  出るもの: 番号つきの PNG と、自動で見つけた候補の一覧（最後に表示。同じものは「×回数」）
    brk = 言葉の途中・助詞の前で行が変わっている ／ contrast = 文字と背景の差が小さい（3 未満） ／ cut・off = 切れている・画面の外 ／ orphan = 最後の行が2文字以下 ／ JS のエラー
  自動の候補は、目で見て決める（まちがいも混ざる）。重なり・見た目の良し悪しは、画像を見ないと分からない。
  記録は送らない（cloud=off・参加者番号 T8000）。
"""
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools", "host_tests"))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from chrome_driver import ChromeSession                                                     # noqa: E402
from game_driver import serve, center, click, drag_piece_to_slot, slot_xy, move_board_piece  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
SIZES = {
    "mac": dict(width=1440, height=740),
    "wide": dict(width=1920, height=960),
    "macsmall": dict(width=1280, height=660),
    "iphone": dict(width=402, height=654, dpr=2, mobile=True, touch=True, ua=UA),
    "tall": dict(width=402, height=790, dpr=2, mobile=True, touch=True, ua=UA),
    "se": dict(width=375, height=553, dpr=2, mobile=True, touch=True, ua=UA),
    "land": dict(width=874, height=330, dpr=2, mobile=True, touch=True, ua=UA),
    "ipad": dict(width=1024, height=690, dpr=1, mobile=True, touch=True, ua=UA.replace("iPhone;", "iPad;")),
}
PLACES = "#study .st-main, #study-notice, #melody-roll, #coach, #guide, #why, #slides .card, #theory .th-card, #result .card, #topbar, #step-bar, #side, #score-fx, #clear-bar, #toasts, .gl-pop, #howto .card, #pause .card, .seekbar"          # 折り返しを見る場所
BREAKS_JS = r"""// 行の折れが、言葉（Intl.Segmenter の単語）の途中に入っている所を探す。window.__breaks(ルートの CSS) → [[要素, 前6字, 後6字], …]
window.__breaks = (sel) => { const seg = new Intl.Segmenter('ja', { granularity: 'word' }), out = [];
  const roots = [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
  const isInline = (e) => /^(inline|contents|ruby)$/.test(getComputedStyle(e).display);
  for (const root of roots) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (isInline(el) || el.closest('svg,canvas,[aria-hidden="true"]')) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.whiteSpace === 'nowrap') continue;
    if (![...el.childNodes].some((n) => (n.nodeType === 3 && n.data.trim()) || (n.nodeType === 1 && isInline(n) && n.textContent.trim()))) continue;
    if (cs.display.includes('flex') || cs.display.includes('grid')) continue;
    let s = ''; const pos = []; const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => { let p = n.parentElement; while (p && p !== el) { if (!isInline(p)) return NodeFilter.FILTER_REJECT; p = p.parentElement; } return NodeFilter.FILTER_ACCEPT; } });
    const r = document.createRange(); let n; while ((n = tw.nextNode())) { for (let i = 0; i < n.data.length; i++) { if (/[\u200b\u2060]/.test(n.data[i])) continue; r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects(); const q = b[b.length - 1]; s += n.data[i]; pos.push(q && q.width > 0 ? q.bottom : null); } }
    if (!s.trim()) continue; const segs = [...seg.segment(s)]; let last = null, lastI = -1; const brk = [];
    for (let i = 0; i < pos.length; i++) { if (pos[i] === null) continue; if (last !== null && pos[i] - last > 6) brk.push(i); last = pos[i]; lastI = i; }
    for (const b of brk) { const g = segs.find((x) => x.index < b && x.index + x.segment.length > b); const tail = s.slice(b).trim();
      const orphan = brk[brk.length - 1] === b && tail.length <= 2 && s.trim().length > 8;
      const pm = /^(?:にも|には|では|でも|とは|から|まで|より|です|だけ|という|など|は|が|を|に|で|と|の|も|へ|や)/.exec(s.slice(b)); const prev = s.slice(0, b).replace(/\s+$/, '').slice(-1); const part = pm && prev && !/[ぁ-ん、。・：:（(「『\n]/.test(prev) && !/\n\s*$/.test(s.slice(0, b));
      if (part && !g && !orphan) out.push([(el.className && String(el.className).split(' ')[0]) || el.tagName, s.slice(Math.max(0, b - 9), b) + '／' + s.slice(b, b + 9), '助詞「' + pm[0] + '」が行の頭']);
      if (g || orphan) out.push([(el.className && String(el.className).split(' ')[0]) || el.tagName, s.slice(Math.max(0, b - 9), b) + '／' + s.slice(b, b + 9), g ? '「' + g.segment + '」の途中' : '最後の' + tail.length + '字だけ']); }
  } return out; };"""
AUDIT = r"""(() => {
  const out = [];
  const vis = (e) => { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const seen = new Set();
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const t = n.textContent.trim(); if (!t) continue;
    const e = n.parentElement; if (!e || !vis(e)) continue;
    let p = e, ok = true; while (p && p !== document.body) { if (!vis(p) && getComputedStyle(p).display !== 'contents') { ok = false; break; } p = p.parentElement; }
    if (!ok) continue;
    const cs = getComputedStyle(e), fs = parseFloat(cs.fontSize);
    const rg = document.createRange(); rg.selectNodeContents(n);
    const rects = [...rg.getClientRects()].filter((r) => r.width > 0);
    if (!rects.length) continue;
    if (fs < 10.5) { const k = 'S' + e.className + fs; if (!seen.has(k)) { seen.add(k); out.push(['small', Math.round(fs * 10) / 10, t.slice(0, 24), (e.className || e.tagName) + '']); } }
    // 切れ: overflow hidden で中身がはみ出し
    if (e.scrollWidth > e.clientWidth + 2 && cs.overflowX !== 'visible' && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll' && e.clientWidth > 0) out.push(['cut', e.scrollWidth - e.clientWidth, t.slice(0, 24), (e.className || e.tagName) + '']);
    for (const r of rects) if (r.right > innerWidth + 1 || r.left < -1) { let sc = e, scr = false; while (sc) { const o = getComputedStyle(sc).overflowX; if (o === 'auto' || o === 'scroll') { scr = true; break; } sc = sc.parentElement; } if (!scr) { out.push(['off', Math.round(r.right - innerWidth), t.slice(0, 24), (e.className || e.tagName) + '']); break; } }
  }
  // 孤立行（最後の行が 2文字以下）
  for (const e of document.querySelectorAll('p, li, .st-p, .th-line, h1, h2, h3, button, .sl-text')) {
    if (!vis(e) || e.children.length > 12) continue;
    const rg = document.createRange(); rg.selectNodeContents(e);
    const tops = {}; for (const r of rg.getClientRects()) { if (r.width < 1) continue; const k = Math.round((r.top + r.height / 2) / 6); let f = null; for (const q of Object.keys(tops)) if (Math.abs(q - k) <= 1) f = q; const kk = f === null ? k : f; tops[kk] = (tops[kk] || 0) + r.width; }
    const ks = Object.keys(tops).map(Number).sort((a, b) => a - b); if (ks.length < 2) continue;
    const fs = parseFloat(getComputedStyle(e).fontSize), last = tops[ks[ks.length - 1]];
    if (last < fs * 2.2) out.push(['orphan', Math.round(last / fs * 10) / 10, e.textContent.trim().slice(-26), (e.className || e.tagName) + '']);
  }
  return out;
})()"""


CONTRAST = r"""(() => { const out = [], seen = new Set();
  const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) { const k = /color\(srgb ([^)]+)\)/.exec(c); if (!k) return null; const v = k[1].split(/[\s/]+/).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v.length > 3 ? v[3] : 1]; } const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] * t + b[i] * (1 - t));
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const t = n.data.trim(); if (!t) continue; const e = n.parentElement; const r0 = document.createRange(); r0.selectNodeContents(n); const r = r0.getBoundingClientRect();
    if (r.width < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const cx = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)); const top = document.elementFromPoint(cx, cy);
    if (top && !(top === e || e.contains(top) || top.contains(e))) continue;                       // 上に、ほかの画面が重なっている（暗い背景の下）は、見ない
    let op = 1, bg = null, hidden = false; const chain = []; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' && p === e) hidden = true; if (s.display === 'none') hidden = true; op *= +s.opacity; chain.push(s); }
    if (hidden || op < 0.05 || e.closest('.pz')) continue; const dis = e.closest('[disabled], .disabled, .locked, [aria-disabled="true"]');
    let acc = null, alpha = 0; for (const s of chain) { const c = parse(s.backgroundColor); if (s.backgroundImage !== 'none') { acc = null; alpha = 1; break; } if (!c || c[3] === 0) continue; if (!acc) { acc = c.slice(0, 3); alpha = c[3]; } else { acc = mix(acc, c, alpha); alpha = alpha + c[3] * (1 - alpha); } if (alpha > 0.97) break; }
    if (!acc || alpha < 0.6) continue; const col = parse(getComputedStyle(e).color); if (!col) continue; const fg = mix(col, acc, col[3] * op); const L1 = lum(fg), L2 = lum(acc), k = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const fs = parseFloat(getComputedStyle(e).fontSize); if (k < (dis ? 1.8 : 3)) { const key = (e.id || e.className) + '|' + t.slice(0, 10); if (seen.has(key)) continue; seen.add(key); out.push(['contrast', Math.round(k * 100) / 100, t.slice(0, 26), String(e.id || e.className || e.tagName).slice(0, 40) + (dis ? '(押せない)' : ''), Math.round(fs * 10) / 10]); } }
  return out; })()"""


class Walk:
    def __init__(self, ch, port, out, touch):
        self.ch, self.port, self.out, self.touch = ch, port, out, touch
        self.n = 0
        self.log = []
        os.makedirs(out, exist_ok=True)

    def je(self, e):
        return json.loads(self.ch.eval("JSON.stringify(%s)" % e))

    def shot(self, name, wait=0.25):
        time.sleep(wait)
        self.n += 1
        fn = "%03d_%s.png" % (self.n, name)
        self.ch.screenshot(os.path.join(self.out, fn))
        try:
            a = self.je(AUDIT)
            a = (a or []) + (self.je(CONTRAST) or [])
            self.ch.eval(BREAKS_JS + "; true")
            a += [["brk"] + x for x in (self.je("window.__breaks('%s')" % PLACES) or [])]
        except Exception as e:
            a = [["err", str(e)[:80]]]
        errs = self.je("window.__errors || []")
        self.log.append({"f": fn, "audit": a, "errors": errs})
        return fn

    def scroll_shots(self, name, sel=".st-main", wait=0.25):
        """中身が長いページは、画面の高さぶんずつ全部撮る"""
        info = self.je("(() => { const e = document.querySelector(%r); return e ? [e.scrollHeight, e.clientHeight] : null; })()" % sel)
        self.shot(name, wait)
        if not info:
            return
        sh, chh = info
        y = 0
        k = 2
        while y + chh < sh - 4 and k < 9:
            y = min(y + int(chh * 0.86), sh - chh)
            self.ch.eval("document.querySelector(%r).scrollTop = %d" % (sel, y))
            self.shot("%s_s%d" % (name, k), 0.15)
            k += 1
        self.ch.eval("document.querySelector(%r).scrollTop = 0" % sel)

    def press(self, sel, wait=0.15):
        ch = self.ch
        ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center' }); })()" % sel)
        time.sleep(0.06)
        c = center(ch, sel)
        if not c:
            raise RuntimeError("見つかりません: " + sel)
        if self.touch:
            ch.tap(c[0], c[1])
        else:
            click(ch, c[0], c[1])
        time.sleep(wait)

    def until(self, expr, timeout=15):
        t0 = time.time()
        while time.time() - t0 < timeout:
            try:
                if self.ch.eval(expr):
                    return True
            except Exception:
                pass
            time.sleep(0.1)
        print("  !! 待ちきれない:", expr)
        return False

    def phase(self, p):
        return self.until("__app.study && __app.study.phase === %r" % p)

    def open(self, q, audio=True):
        ch = self.ch
        ch.open("http://127.0.0.1:%d/index.html?%s" % (self.port, q), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)

    def jump(self, p):
        self.ch.eval("__app.study.devJump(%r)" % p)
        self.phase(p)
        time.sleep(0.3)

    def place(self, names, start=0):
        for k, n in enumerate(names):
            if n:
                self.ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (start + k, n))
        time.sleep(0.4)


def fill(w, first=True):
    qs = w.je("[...document.querySelectorAll('.st-q')].map(q => [q.dataset.q, q.className, q.querySelectorAll('input').length])")
    for q, cls, n in qs:
        if "t-text" in cls:
            continue
        k = min(2, n - 1)
        if "t-likert" in cls:
            w.press('.st-q[data-q="%s"] .st-pt:nth-child(%d)' % (q, k + 1), 0.03)
        else:
            w.press('.st-q[data-q="%s"] label:nth-of-type(%d)' % (q, k + 1), 0.03)


BASE = "study=main&pid=%s&cloud=off&fresh=1&skipms=1000&composemin=800&opener=0"          # 扉（段階の始まりの題）は、doors で、まとめて撮る


def part_intro(w):
    w.open(BASE % "T8000")
    w.shot("splash", 0.6)
    w.press("#btn-start", 0.2)
    w.shot("splash_loading", 0.05)
    w.until("__app.state === 'study'", 60)
    w.scroll_shots("consent", wait=0.5)
    w.press("#st-consent-0"); w.press("#st-consent-1"); w.press("#st-consent-2")
    w.shot("consent_checked")
    w.press("#st-agree")
    w.until("!!document.querySelector('#st-pidbig')")
    w.scroll_shots("pid", wait=0.5)
    w.press("#st-sound"); w.shot("pid_sound")
    w.press("#st-pause"); w.shot("pause_notice"); w.press("#st-notice-ok")
    w.press("#st-next"); w.phase("bg")
    w.scroll_shots("bg1", wait=0.4)
    w.press("#st-submit"); w.shot("bg1_missing")
    fill(w); w.shot("bg1_filled")
    w.press("#st-submit"); w.scroll_shots("bg2", wait=0.4)
    fill(w); w.press("#st-submit"); w.phase("pre_ops")
    w.scroll_shots("ops_intro", wait=0.5)
    w.press("#st-go"); w.until("__app.state === 'play'")
    w.shot("ops_empty", 1.2)
    if w.touch:
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ"]):
            cid = w.ch.eval("__app.table.byName(%r).id" % n)
            w.press('.pc[data-id="%d"]' % cid)
            if k == 0:
                w.shot("ops_armed")
            x, y = slot_xy(w.ch, k); w.ch.tap(x, y); time.sleep(0.25)
            if k == 0:
                w.shot("ops_1")
    else:
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ"]):
            drag_piece_to_slot(w.ch, n, k); time.sleep(0.2)
            if k == 0:
                w.shot("ops_1")
    w.shot("ops_3", 0.6)
    x0, y0 = slot_xy(w.ch, 0); x1, y1 = slot_xy(w.ch, 5)
    if w.touch:
        w.ch.touch_drag(x0, y0, x1, y1)
    else:
        move_board_piece(w.ch, 0, (x1, y1))
    w.shot("ops_moved", 0.6)
    c = center(w.ch, "#tray-wrap"); x0, y0 = slot_xy(w.ch, 5)
    if w.touch:
        w.ch.touch_drag(x0, y0, c[0], c[1])
    else:
        move_board_piece(w.ch, 5, c)
    w.shot("ops_done", 0.6)
    w.press("#btn-build-done"); w.phase("pre_prac")


def part_pre(w):
    if w.ch.eval("!window.__app || !__app.study || __app.study.phase !== 'pre_prac'"):
        w.open(BASE % "T8000"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.jump("pre_prac")
    w.scroll_shots("prac_intro", wait=0.6)
    w.press("#st-go"); w.until("__app.state === 'play'"); w.shot("prac_empty", 1.4)
    if w.touch:
        cid = w.ch.eval("__app.table.byName('Ⅰ').id"); w.press('.pc[data-id="%d"]' % cid); x, y = slot_xy(w.ch, 0); w.ch.tap(x, y)
    else:
        drag_piece_to_slot(w.ch, "Ⅰ", 0)
    w.shot("prac_1", 0.5)
    w.place(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ", "Ⅳ", "Ⅴ", "Ⅰ"]); w.shot("prac_8", 0.6)
    w.press("#btn-melody-done"); w.until("!!document.querySelector('.st-pstrip')")
    w.scroll_shots("prac_result", wait=0.5)
    w.press("#st-next"); w.phase("pre_test")
    w.scroll_shots("test_intro", wait=0.5)
    w.press("#st-go")
    n = 0
    while w.ch.eval("!!document.querySelector('#st-stem')") and n < 12:
        w.shot("q%02d" % (n + 1), 0.15)
        w.press('.st-opt[data-idx="%s"]' % ("0" if n < 5 else "-1" if n % 2 else "1"))
        if n == 0:
            w.shot("q01_picked")
        if n == 1:
            w.press("#st-stop"); w.shot("q_stop_armed"); time.sleep(3.6); w.press('.st-opt[data-idx="0"]')
        w.press("#st-next"); n += 1
        time.sleep(0.1)
    w.until("!!document.querySelector('.st-skill')")
    w.scroll_shots("test_result", wait=0.5)
    w.press("#st-next"); w.phase("learn_theory")
    w.scroll_shots("theory_intro", wait=0.5)


def part_items(w):
    """B 形（もう一方）の問題の画面も、全部"""
    w.open(BASE % "T8001"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.jump("pre_test")
    w.press("#st-go")
    for n in range(12):
        w.shot("B_q%02d" % (n + 1), 0.15)
        w.press('.st-opt[data-idx="0"]'); w.press("#st-next"); time.sleep(0.1)
    w.jump("mid"); w.scroll_shots("mid_intro"); w.press("#st-go")
    for n in range(4):
        w.shot("mid_q%d" % (n + 1), 0.15)
        w.press('.st-opt[data-idx="%s"]' % ("0" if n % 2 else "1")); w.press("#st-next"); time.sleep(0.1)
    w.until("!!document.querySelector('.st-review')"); w.scroll_shots("mid_result")


def part_tutA(w):
    part_tutorial(w, 0, 3)


def part_tutB(w):
    part_tutorial(w, 3, 8)


def part_theory(w, only=None):
    w.open(BASE % "T8000"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.jump("learn_theory")
    w.press("#st-go"); w.until("__app.theory.isOpen"); time.sleep(0.5)
    chs = w.je("__app.theory.chapters.map(c => [c.id, c.cards.length])")
    for cid, n in chs:
        if only and cid not in only:
            continue
        for i in range(n):
            w.ch.eval("__app.theory.start(%r, %d)" % (cid, i))
            w.scroll_shots("th_%s_%d" % (cid, i + 1), sel=".th-body", wait=0.35)


def part_thA(w):
    part_theory(w, ("c1", "c2"))


def part_thB(w):
    part_theory(w, ("c3", "c4"))


def part_build(w):
    w.open(BASE % "T8000"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.jump("pre_build")
    w.scroll_shots("build_intro", wait=0.5)
    w.press("#st-go"); w.until("__app.state === 'play'"); w.shot("build_empty", 1.4)
    w.place(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"]); w.shot("build_4", 0.5)
    w.place(["Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"], 4); w.shot("build_8", 0.6)
    w.press("#btn-build-stop"); w.shot("build_stop_armed"); time.sleep(3.6)
    w.press("#btn-build-done"); w.until("!!document.querySelector('.st-bchips')"); w.scroll_shots("build_result", wait=0.5)


def part_tutorial(w, lo=0, hi=8):
    w.open(BASE % "T8000"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60)
    w.jump("learn_tutorial")
    w.ch.eval("__app.study.state.tutorialIndex = %d" % lo)
    w.scroll_shots("tut_intro", wait=0.5)
    w.press("#st-go"); w.until("__app.state === 'slides' || __app.state === 'play'")
    for s in range(lo, hi):
        time.sleep(0.6)
        sid = w.ch.eval("__app.game.stage.id")
        k = 1
        while w.ch.eval("__app.slides && __app.slides.isOpen") and k < 12:
            w.scroll_shots("%s_slide%d" % (sid, k), sel=".sl-body", wait=0.3)
            nx = w.ch.eval("(() => { const b = document.querySelector('#slides .sl-next, #sl-next'); return b ? (b.id ? '#' + b.id : '#slides .sl-next') : null; })()")
            if not nx:
                w.ch.key("ArrowRight")
            else:
                w.press(nx)
            k += 1
            time.sleep(0.2)
        w.until("__app.state === 'play'")
        w.shot("%s_play" % sid, 1.0)
        # 機能の案内（はじめてのとき）
        c = 0
        while w.ch.eval("__app.coach && __app.coach.isOpen") and c < 12:
            w.shot("%s_coach%d" % (sid, c + 1), 0.4)
            w.ch.key("Enter")
            c += 1
            time.sleep(0.25)
        if c:
            w.shot("%s_play_after_coach" % sid, 0.5)
        names = w.je("(__app.game.stage.solution || [])")
        w.ch.eval("__app.clearDelayOverride = 2600")
        for j, it in enumerate(names):
            try:
                slot, nm = it[0], it[1]
                w.ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (slot, nm))
            except Exception as e:
                print("  place", sid, it, e)
            time.sleep(0.25)
            if j == 0:
                w.shot("%s_place1" % sid, 0.3)
        w.shot("%s_goal" % sid, 0.5)
        w.shot("%s_goal2" % sid, 1.3)
        if not w.until("__app.state === 'result'", 12):
            w.shot("%s_noresult" % sid)
            w.ch.eval("__app.study.stageNext(__app.game.stage)")
            continue
        w.scroll_shots("%s_clear" % sid, sel="#result .card", wait=0.6)
        if s == 0:
            w.press("#result-btns button:nth-child(2)"); w.shot("%s_clearbar" % sid, 0.6)
            w.press("#btn-clear-next")
        else:
            w.press("#result-btns button:nth-child(1)")
        time.sleep(0.4)


def part_after(w):
    w.open(BASE % "T8000"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60)
    w.ch.eval("__app.study.devFill()")
    w.jump("free_compose"); w.scroll_shots("compose_intro", wait=0.5)
    w.press("#st-go"); w.until("__app.state === 'play'"); w.shot("compose_empty", 1.4)
    c = 0
    while w.ch.eval("__app.coach && __app.coach.isOpen") and c < 12:
        w.shot("compose_coach%d" % (c + 1), 0.4); w.ch.key("Enter"); c += 1; time.sleep(0.25)
    w.place(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"]); w.shot("compose_4", 0.6); w.shot("compose_4b", 1.6)
    w.place(["Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"], 4); w.shot("compose_8", 0.8); w.shot("compose_8b", 3.0)
    w.press("#btn-menu"); w.shot("compose_menu", 0.5); w.press("#pause [data-act=resume]")
    w.jump("selfpost"); w.scroll_shots("selfpost")
    w.ch.eval("__app.study.state.practical.post = null; __app.study.state.build.post = null; __app.study.state.answers.post = {}; __app.study.state.tests.post = null;")
    w.jump("post_prac"); w.scroll_shots("postprac_intro")
    w.press("#st-go"); w.until("__app.state === 'play'"); w.shot("postprac_empty", 1.2)
    w.place(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ", "Ⅳ", "Ⅴ", "Ⅰ"]); w.press("#btn-melody-done"); w.until("!!document.querySelector('.st-pstrip')"); w.scroll_shots("postprac_result", wait=0.5)
    w.press("#st-next"); w.phase("post_test"); w.scroll_shots("posttest_intro")
    w.press("#st-go")
    n = 0
    while w.ch.eval("!!document.querySelector('#st-stem')") and n < 12:
        w.press('.st-opt[data-idx="%s"]' % ("0" if n not in (6, 9) else "1")); w.press("#st-next"); n += 1; time.sleep(0.08)
    w.until("!!document.querySelector('.st-skill')"); w.scroll_shots("posttest_result", wait=0.5)
    w.press("#st-next"); w.phase("post_build"); w.scroll_shots("postbuild_intro")
    w.press("#st-go"); w.until("__app.state === 'play'"); time.sleep(0.8)
    w.place(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7", "Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"]); w.press("#btn-build-done"); w.until("!!document.querySelector('.st-bchips')"); w.scroll_shots("postbuild_result", wait=0.5)
    w.press("#st-next"); w.phase("post_survey"); w.scroll_shots("post_survey", wait=0.4)
    fill(w); w.press("#st-submit"); w.phase("result"); w.scroll_shots("result", wait=0.8)
    w.press("#st-free"); w.phase("free"); w.shot("free", 1.5); w.shot("free2", 3.0)
    w.jump("end"); w.shot("end", 1.2)


def part_resume(w):
    w.open("study=main&pid=T8000&cloud=off&fresh=1&opener=0"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.jump("learn_theory")
    w.open("study=main&pid=T8000&cloud=off&opener=0"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60); w.shot("resume", 0.6)


def part_doors(w):
    """段階の始まりの扉（いま何の時間か。約3秒で消える）"""
    w.open(BASE.replace("&opener=0", "") % "T8002"); w.ch.eval("__app.begin(true).then(() => true)"); w.until("__app.state === 'study'", 60)
    for p in ("bg", "pre_ops", "pre_prac", "pre_test", "learn_theory", "mid", "pre_build", "learn_tutorial", "free_compose", "selfpost", "post_prac", "post_test", "post_build", "post_survey"):
        w.jump(p); w.shot("door_%s" % p, 0.5)


PARTS = {"doors": part_doors, "thA": part_thA, "thB": part_thB, "tutA": part_tutA, "tutB": part_tutB, "intro": part_intro, "pre": part_pre, "items": part_items, "theory": part_theory, "build": part_build, "tutorial": part_tutorial, "after": part_after, "resume": part_resume}

SKIP_ORPHAN = ("tk-key", "tc-pad", "sl-deg", "tp-pick", "fm-pick", "cl-shape")          # 度数と名前を2行に書くボタン（最後の行が短いのは、わざと）


def report(log):
    seen = {}
    for r in log:
        for a in r["audit"] or []:
            if a[0] in ("brk", "contrast", "cut", "off", "err") or (a[0] == "orphan" and not any(x in str(a[3]) for x in SKIP_ORPHAN)):
                seen.setdefault(json.dumps(a, ensure_ascii=False), []).append(r["f"][:-4])
        for e in r["errors"] or []:
            seen.setdefault("JS のエラー " + str(e)[:200], []).append(r["f"][:-4])
    print("候補 %d 件" % len(seen))
    for k, v in sorted(seen.items()):
        print("  %s | %s ×%d" % (k, v[0], len(v)))


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in SIZES:
        print(__doc__)
        return 2
    size, out = sys.argv[1], sys.argv[2]
    parts = sys.argv[3].split(",") if len(sys.argv) > 3 else ["doors", "intro", "pre", "items", "thA", "thB", "build", "tutA", "tutB", "after", "resume"]
    _, port = serve()
    kw = SIZES[size]
    with ChromeSession(**kw) as ch:
        w = Walk(ch, port, out, bool(kw.get("touch")))
        for p in parts:
            t0 = time.time()
            PARTS[p](w)
            print("%s %s: %d秒・ここまで %d枚" % (size, p, time.time() - t0, w.n), flush=True)
        report(w.log)
    return 0


if __name__ == "__main__":
    sys.exit(main())
