#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第22弾（2026-12-03）: 被験者2人のフィードバックと、届いた遊びの記録から見つけた不具合の、再発防止のテスト。本物の Chrome・本物の指（タッチ）の操作で確かめる。
  ① iPhone: 下の駒の列を横になぞると、列が動く（駒をつかまない）。
       原因の再現: iPhone のスイッチ（<input type=checkbox switch>）は、横に動く指を、つまみの操作として受け取る（WebKit）。Chrome のスイッチは受け取らないので、
       ここでは、「スイッチの上の touchmove を止める」まねを入れて、iPhone と同じ条件にする。駒にスイッチを重ねていた以前の作りでは、列が動かず、駒をつかむ（失敗する）ことも、確かめる
  ② スマホの縦の短い画面（390×664 = iPhone の Safari・LINE の見える広さ）のメロディのモード: 駒を置いても、盤が暗くならない
       （霧が、カメラの距離に合わせて、盤より奥にある・カメラが引きすぎない・点の欄の高さが変わらない・帯の見出しが1行・「メロディ +N」の札は出さない）
       パソコン（1280×720）の霧は、これまでと同じ（20〜40）
  ③ 技の札（スタンプ）: 出た直後のクリック（盤をタップして置いた指の click）では、技の説明を開かない。少しあとに押せば、開く
  ④ スライド: 黒鍵の位置（白鍵の境目）・印のついた黒鍵が、となりの印の白鍵と同じ色でない（裏コード）・最初のスライドに、本物の青い下線の言葉・
       「上のローマ数字」の言い方・下の駒の図が、ゲームの駒と同じ見た目（人型の絵つき）・ドレミの図をタップすると、その音が鳴る
  ⑤ 使い方に「駒の人型（ポーズ）の意味」のページ（13の姿勢・絵・例の駒）。スマホで、はみ出さない
  ⑥ チュートリアルのクリアの結果: 「盤面を見る・編集する」が、黄色のふち
  ⑦ 縦長で、高さ 520 以下の画面（ご本人の iPhone 317×516）: 縦持ちの配置になる（右の列が盤を覆わない）・メロディのモードでも盤の場所が残る
実行:  python3 tools/host_tests/test_round22_ui.py
Chrome がなければ、省略する（終了コード 0）。
"""
import json
import os
import struct
import sys
import tempfile
import time
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, open_game  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
fails = 0
checks = 0


def check(name, got, want):
    global fails, checks
    checks += 1
    if got != want:
        fails += 1
        print("FAIL %s: got %r want %r" % (name, got, want))


def ok(name, cond, info=""):
    global fails, checks
    checks += 1
    if not cond:
        fails += 1
        print("FAIL %s %s" % (name, info))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def iphone(ch):
    """ 本物の iPhone（Safari）と同じ条件: navigator.vibrate がない（振動は、盤のスイッチ）+ スイッチの上で、横に動く指を、スイッチが受け取る（WebKit のまね） """
    ch.cdp.call("Page.addScriptToEvaluateOnNewDocument", {"source": """try { delete Navigator.prototype.vibrate; } catch (e) {}
      document.addEventListener('touchmove', (e) => { const t = e.target; if (t && t.matches && t.matches('input[type=checkbox][switch]')) e.preventDefault(); }, { passive: false, capture: true });"""})


def cid(ch, name):
    return ch.eval("__app.table.byName(%s).id" % json.dumps(name))


def card_rect(ch, c):
    return jeval(ch, "(() => { const el = document.querySelector('#tray .pc[data-id=\"%d\"]'); el.scrollIntoView({ inline: 'nearest', block: 'nearest' }); const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; })()" % c)


def mean_lum(png_path, box):
    """ スクリーンショットの、四角の中の明るさ（0〜255）。PNG を自前で読む（追加のソフトなし） """
    data = open(png_path, "rb").read()
    pos, chunks, w, h, bpp = 8, [], 0, 0, 3
    while pos < len(data):
        ln = struct.unpack(">I", data[pos:pos + 4])[0]
        typ, body = data[pos + 4:pos + 8], data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b"IHDR":
            w, h, bd, ct = struct.unpack(">IIBB", body[:10])
            bpp = 3 if ct == 2 else 4
        elif typ == b"IDAT":
            chunks.append(body)
    raw = zlib.decompress(b"".join(chunks))
    stride = w * bpp
    rows, prev, i = [], bytearray(stride), 0
    for _ in range(h):
        f = raw[i]
        line = bytearray(raw[i + 1:i + 1 + stride])
        i += 1 + stride
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            b = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        rows.append(line)
        prev = line
    x0, y0, x1, y1 = [int(v) for v in box]
    s = n = 0
    for y in range(max(0, y0), min(h, y1), 2):
        r = rows[y]
        for x in range(max(0, x0), min(w, x1), 2):
            s += 0.2126 * r[x * bpp] + 0.7152 * r[x * bpp + 1] + 0.0722 * r[x * bpp + 2]
            n += 1
    return s / max(1, n)


# ---------------------------------------------------------------- ① iPhone: トレイの横スワイプ
def scenario_swipe(ch, port):
    iphone(ch)
    open_game(ch, port)
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(1.0)
    check("① iPhone: 振動は、盤のスイッチ（ios-touch）", ch.eval("__app.haptics.mode"), "ios-touch")
    check("① 下の駒の列には、スイッチがない", ch.eval("document.querySelectorAll('#tray input.hx-sw').length"), 0)
    # 直したあと: 駒の上から、横になぞる → 列が動く・駒はつかまない・選ばれない
    ch.eval("document.querySelector('#tray').scrollLeft = 0; __app.input.cancel()"); time.sleep(0.2)
    x, y, w = card_rect(ch, cid(ch, "Ⅳ"))
    sl0 = ch.eval("document.querySelector('#tray').scrollLeft")
    ch.touch_event("touchStart", [(x + 100, y)])
    grabbed = False
    for k in range(1, 15):
        ch.touch_event("touchMove", [(x + 100 - k * 18, y)]); time.sleep(0.012)
        grabbed = grabbed or bool(ch.eval("!!__app.input.drag"))
    ch.touch_event("touchEnd", []); time.sleep(0.5)
    sl1 = ch.eval("document.querySelector('#tray').scrollLeft")
    check("① 横になぞる → 列が動く・駒をつかまない・選ばれない", [sl1 > sl0 + 40, grabbed, ch.eval("__app.input.armed")], [True, False, None])
    # 原因の再現: 以前の作り（駒の上に、スイッチを重ねる）では、同じ指の動きで、列が動かず、駒をつかむ
    ch.eval("document.querySelector('#tray').scrollLeft = 0; __app.input.cancel()"); time.sleep(0.2)
    c = cid(ch, "Ⅰ")
    ch.eval("__app.iosLayer.decorateCard(document.querySelector('#tray .pc[data-id=\"%d\"]'))" % c)
    x, y, w = card_rect(ch, c)
    sl0 = ch.eval("document.querySelector('#tray').scrollLeft")
    ch.touch_event("touchStart", [(x, y)])
    grabbed = False
    for k in range(1, 15):
        ch.touch_event("touchMove", [(x + k * 14, y)]); time.sleep(0.012)
        grabbed = grabbed or bool(ch.eval("!!__app.input.drag"))
    ch.touch_event("touchEnd", []); time.sleep(0.5)
    sl1 = ch.eval("document.querySelector('#tray').scrollLeft")
    check("① 原因の再現: 駒にスイッチを重ねると（以前の作り）、横になぞっても列が動かず、駒をつかむ", [abs(sl1 - sl0) < 5, grabbed], [True, True])
    ch.eval("document.querySelectorAll('#tray input.hx-sw').forEach((s) => s.remove()); __app.input.cancel()"); time.sleep(0.2)
    # 置くときの振動: 駒をタップ（選ぶ）→ 盤をタップ（置く）= 盤のスイッチが、1回切りかわる
    b0 = jeval(ch, "__app.iosLayer.stats()")
    x, y, w = card_rect(ch, cid(ch, "Ⅴ7"))
    ch.tap(x, y); time.sleep(0.4)
    sx, sy = jeval(ch, "(() => { const p = __app.scene.slotToScreen(2, 0.3); return [p.x, p.y]; })()")
    ch.tap(sx, sy); time.sleep(0.6)
    b1 = jeval(ch, "__app.iosLayer.stats()")
    check("① 駒をタップ → 盤をタップ: 置ける・盤のスイッチが1回切りかわる（= 置いたときの触覚）", [ch.eval("__app.game.board[2]") == cid(ch, "Ⅴ7"), b1["board"] - b0["board"], b1["card"] - b0["card"]], [True, 1, 0])
    # 上へなぞって持ち上げて置く（縦の動きは、列のスクロールにならない）
    ch.eval("__app.game.clear(); __app.input.cancel()"); time.sleep(0.3)
    x, y, w = card_rect(ch, cid(ch, "Ⅳ"))
    ch.touch_drag(x, y, sx, sy, steps=14); time.sleep(0.6)
    check("① 上へなぞって、盤まで持ち上げる → 置ける", ch.eval("__app.game.board[2]"), cid(ch, "Ⅳ"))
    check("ページのエラー（①）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


# ---------------------------------------------------------------- ② メロディのモード（縦の短い画面）: 盤が暗くならない
FOG = """(() => { const s = __app.scene, eye = s.camDist * Math.hypot(0.74, 0.62); return { cam: s.camDist, eye, near: s.scene.fog.near, far: s.scene.fog.far }; })()"""


def scenario_melody_dark(ch, port, tmp):
    iphone(ch)
    open_game(ch, port, audio=True)
    ch.eval("__app.startStage(__melodies[0], 'melody')"); time.sleep(2.0)
    card = lambda: jeval(ch, "(() => { const r = document.querySelector('#side .score-card').getBoundingClientRect(); const t = document.querySelector('#btn-side-toggle').getBoundingClientRect(); const n = document.querySelector('.score-num').getBoundingClientRect(); return [Math.round(r.height), Math.round(t.top - r.top), Math.round(n.top - r.top)]; })()")  # noqa: E731
    h0 = card()
    f0 = jeval(ch, FOG)
    seq = ["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"]
    opened = []
    for i, n in enumerate(seq):
        x, y, w = card_rect(ch, cid(ch, n))
        ch.tap(x, y); time.sleep(0.35)
        sx, sy = jeval(ch, "(() => { const p = __app.scene.slotToScreen(%d, 0.2); return [p.x, p.y]; })()" % i)
        ch.tap(sx, sy); time.sleep(0.9)
        st = ch.eval("__app.state")
        if st != "play":
            opened.append([n, st]); ch.key("Escape"); time.sleep(0.4)
    check("② 駒を4つ、指で置けた・置いた指で、技の説明が勝手に開かない（盤の上の段に出た札へのゴーストクリック）", [ch.eval("JSON.stringify(__app.game.board.slice(0, 4))"), opened], [json.dumps([cid(ch, n) for n in seq]).replace(" ", ""), []])
    h1 = card()
    f1 = jeval(ch, FOG)
    ok("② 点の欄の高さが変わらない（「+150」などが出ても、「技 ▾」が2行目に落ちない）", abs(h1[0] - h0[0]) <= 2 and h1[1] <= h1[0] * 0.5, str([h0, h1]))
    ok("② カメラが引きすぎない（盤の幅に合わせた距離のまま: 34 未満。以前は、駒を置くと 48 まで引いて、霧に沈んだ）", f1["cam"] < 34 and abs(f1["cam"] - f0["cam"]) < 2.5, str([f0, f1]))
    ok("② 霧は、盤より奥（カメラから盤のまん中まで + 5 より先）で始まる", f1["near"] > f1["eye"] + 5 and f1["far"] > f1["near"] + 10, str(f1))
    check("② メロディのモードでは、点の欄の「メロディ +N」の札を出さない（帯に同じ点がある）", ch.eval("getComputedStyle(document.querySelector('#melody-chip')).display"), "none")
    ok("② メロディの帯: 題名は出さない（上のバーと同じ）・見出しは1行（44px 以下）", ch.eval("getComputedStyle(document.querySelector('.mr-title')).display === 'none' && document.querySelector('.mr-head').getBoundingClientRect().height <= 44"), str(jeval(ch, "document.querySelector('.mr-head').getBoundingClientRect().height")))
    # 盤（置いた4つの駒）の明るさ: 霧に沈むと、背景の色（明るさ 約18）になる
    time.sleep(3.2)
    shot = os.path.join(tmp, "melody_664.png")
    ch.screenshot(shot)
    a = jeval(ch, "(() => { const p = __app.scene.slotToScreen(0, 0.15), q = __app.scene.slotToScreen(3, 0.15); return [p.x, p.y, q.x, q.y]; })()")
    dpr = ch.eval("window.devicePixelRatio")
    box = [min(a[0], a[2]) * dpr, (min(a[1], a[3]) - 12) * dpr, max(a[0], a[2]) * dpr, (max(a[1], a[3]) + 12) * dpr]
    lum = mean_lum(shot, box)
    ok("② 置いた駒が、はっきり見える（明るさ 45 より上。霧に沈むと 約18）", lum > 45, "lum=%.1f box=%s" % (lum, [round(v) for v in box]))
    check("ページのエラー（②）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_pc_fog(ch, port):
    open_game(ch, port)
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.8)
    f = jeval(ch, FOG)
    check("② パソコン（1280×720）の霧は、これまでと同じ（20〜40）・カメラの距離 12.6", [round(f["near"], 2), round(f["far"], 2), round(f["cam"], 2)], [20.0, 40.0, 12.6])


# ---------------------------------------------------------------- ③ 技の札: 出た直後のクリックでは、説明を開かない
def scenario_stamp(ch, port):
    iphone(ch)
    open_game(ch, port)
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(1.0)
    ch.eval("__app.game.place(2, %d)" % cid(ch, "Ⅴ7")); time.sleep(0.3)
    ch.eval("__app.game.place(3, %d)" % cid(ch, "Ⅰ")); time.sleep(0.15)
    r = jeval(ch, "(() => { const s = document.querySelector('#stamp-layer .stamp'); if (!s) return null; const b = s.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
    ok("③ 技が決まると、札が出る", r is not None)
    if r:
        ch.tap(r[0], r[1]); time.sleep(0.4)
        check("③ 出た直後（0.45秒以内）の札へのタップでは、技の説明を開かない（盤をタップして置いた指の click が、出たばかりの札に当たる問題）", ch.eval("__app.state"), "play")
        r2 = jeval(ch, "(() => { const s = document.querySelector('#stamp-layer .stamp'); if (!s) return null; const b = s.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
        if r2:
            # 駒を選んでいるあいだは、札は指を受けない（下の盤へ通す）: 札が盤の上にかぶっていても、置こうとしたタップで、説明は開かない
            x, y, w = card_rect(ch, cid(ch, "Ⅳ"))
            ch.tap(x, y); time.sleep(0.3)
            armed = ch.eval("__app.input.armed")
            ch.tap(r2[0], r2[1]); time.sleep(0.5)
            check("③ 駒を選んでいる間は、札の上をタップしても、技の説明は開かない（札が、置こうとしたタップを横取りしない）", [armed, ch.eval("__app.state"), ch.eval("__app.input.armed")], [cid(ch, "Ⅳ"), "play", cid(ch, "Ⅳ")])
            # 2026-12-28: スマホの札は、得点の欄の右に出る。盤の上（駒の板・人型）には、かからない
            over = jeval(ch, "(() => { const s = document.querySelector('#stamp-layer .stamp'); if (!s) return 0; const b = s.getBoundingClientRect(), r = __app.scorefx._boardRect(); return Math.max(0, Math.min(b.right, r.r) - Math.max(b.left, r.l)) * Math.max(0, Math.min(b.bottom, r.b) - Math.max(b.top, r.t)); })()")
            check("③ 技の札は、盤の上にかからない", round(over), 0)
            ch.eval("__app.input.cancel()"); time.sleep(0.6)
            ch.eval("__app.game.place(5, %d)" % cid(ch, "Ⅴ7")); time.sleep(0.15)
            ch.eval("__app.game.place(6, %d)" % cid(ch, "Ⅰ")); time.sleep(0.8)
            r3 = jeval(ch, "(() => { const s = document.querySelector('#stamp-layer .stamp'); if (!s) return null; const b = s.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
            if r3:
                ch.tap(r3[0], r3[1]); time.sleep(0.5)
                check("③ 駒を選んでいないとき、少しあとに札を押すと、技の説明が開く（これまでどおり）", ch.eval("__app.state"), "trickdetail")


# ---------------------------------------------------------------- ④ スライド
def open_slides(ch, stage_id, index):
    ch.eval("__app.startStage(__stages.find((s) => s.id === %r), 'tutorial')" % stage_id); time.sleep(0.6)
    ch.eval("__app.slides.open(__app.game.stage, { index: %d })" % index); time.sleep(0.5)


def scenario_slides(ch, port, label, touch=False):
    open_game(ch, port, audio=True)
    # 黒鍵の位置（裏コード t10 の2枚目: レ → レ♭ → ド）
    open_slides(ch, "t10", 1)
    keys = jeval(ch, """(() => { const row = document.querySelector('.sl-keyrow'); if (!row) return null; const R = row.getBoundingClientRect();
      const whites = [...row.querySelectorAll('.sl-key:not(.black)')].map((k) => k.getBoundingClientRect());
      const blacks = [...row.querySelectorAll('.sl-key.black')].map((k) => { const b = k.getBoundingClientRect(); return { pc: +k.dataset.pc, cx: b.left + b.width / 2, bg: getComputedStyle(k).backgroundColor, on: k.classList.contains('on') }; });
      const d = row.querySelector('.sl-key[data-pc="2"]');
      return { ww: whites[0].width, bounds: whites.map((w) => w.right), blacks, dOn: d.classList.contains('on'), dBg: getComputedStyle(d).backgroundColor }; })()""")
    ok("%s ④ 鍵盤の図がある" % label, keys is not None)
    if keys:
        want = {1: 0, 3: 1, 6: 3, 8: 4, 10: 5}            # 黒鍵 → 左の白鍵の番号（その右はしが、境目）
        offs = {b["pc"]: round((b["cx"] - keys["bounds"][want[b["pc"]]]) / keys["ww"], 2) for b in keys["blacks"]}
        ok("%s ④ 黒鍵のまん中が、白鍵の境目の近く（白鍵の幅の 25%% 以内。以前は 0.7 本ぶん右）" % label, all(abs(v) <= 0.25 for v in offs.values()), str(offs))
        b1 = [b for b in keys["blacks"] if b["pc"] == 1][0]
        ok("%s ④ 裏コード: 印のついたレ♭（黒鍵）は、印のついたレ（白鍵）と、違う色（同じ黄色で、消えて見えた）" % label, b1["on"] and keys["dOn"] and b1["bg"] != keys["dBg"], str([b1, keys["dBg"]]))
    ch.eval("__app.slides.close()"); time.sleep(0.3)
    # はじめに（t00）
    open_slides(ch, "t00", 0)
    ok("%s ④ 最初のスライドに、本物の青い下線の言葉（ループ）がある" % label, ch.eval("[...document.querySelectorAll('#slides .sl-text .gl-term')].some((e) => e.textContent.includes('ループ'))"))
    ch.eval("__app.slides.go(1)"); time.sleep(0.3)
    n = jeval(ch, "[document.querySelectorAll('#slides .sl-pcard').length, document.querySelectorAll('#slides .sl-pcard .ic img').length]")
    check("%s ④ 下の駒の図: ゲームの駒と同じ見た目（4つ・人型の絵つき）" % label, n, [4, 4])
    ch.eval("__app.slides.go(2)"); time.sleep(0.3)
    ok("%s ④ 度数の言い方: 「駒の上のローマ数字」（「上の段」ではない）" % label, ch.eval("(() => { const t = document.querySelector('#slides .sl-text').textContent; return t.includes('上のローマ数字') && !t.includes('上の段'); })()"))
    ch.eval("window.__notes = []; __app.engine.auditionNotes = (notes) => { window.__notes.push(notes); }")
    x, y = center(ch, '#slides .sl-deg[data-deg="5"]')
    (ch.tap if touch else (lambda a, b: click(ch, a, b)))(x, y); time.sleep(0.3)
    check("%s ④ ドレミの図: Ⅴ（ソ）をタップ → ソ（MIDI 67）が鳴る" % label, jeval(ch, "window.__notes"), [[67]])
    ok("%s ④ スライドが、はみ出さない（横）" % label, ch.eval("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    ch.eval("__app.slides.close()"); time.sleep(0.3)
    check("ページのエラー（④ %s）" % label, ch.eval("JSON.stringify(window.__errors || [])"), "[]")


# ---------------------------------------------------------------- ⑤ 使い方: 駒の人型の意味
def scenario_poses(ch, port, label):
    open_game(ch, port)
    ch.eval("__app.howto.open(2)"); time.sleep(0.5)
    r = jeval(ch, """(() => { const c = document.querySelector('.ht-card'); return { page: c && c.dataset.page, tiles: document.querySelectorAll('.ht-pose').length, imgs: [...document.querySelectorAll('.ht-pose')].filter((t) => t.querySelector('img')).length,
      chips: document.querySelectorAll('.ht-pose .ex .sl-chip').length, words: [...document.querySelectorAll('.ht-pose .tx > b')].every((b) => b.textContent.length >= 3) }; })()""")
    check("%s ⑤ 使い方の3ページ目は「駒の人型（ポーズ）の意味」・13の姿勢・絵（例の 3D の駒か、人型の絵）・ひとこと" % label, [r["page"], r["tiles"], r["imgs"], r["words"]], ["poses", 13, 13, True])
    ok("%s ⑤ 例の駒（ゲームの色）がつく" % label, r["chips"] >= 14, str(r))
    ok("%s ⑤ 横にはみ出さない" % label, ch.eval("(() => { const c = document.querySelector('.ht-card'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && c.getBoundingClientRect().right <= window.innerWidth + 1; })()"))
    ch.eval("__app.howto.close()"); time.sleep(0.3)


# ---------------------------------------------------------------- ⑥ 結果: 「盤面を見る・編集する」が黄色のふち
def scenario_result(ch, port):
    open_game(ch, port)
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't00'), 'tutorial')"); time.sleep(0.6)
    for i, n in enumerate(["Ⅰ", "Ⅵm", "Ⅳ"]):
        ch.eval("__app.game.place(%d, %d)" % (i, cid(ch, n))); time.sleep(0.2)
    ch.wait_for("__app.state === 'result'", timeout=20)
    r = jeval(ch, "(() => { const b = [...document.querySelectorAll('#result-btns button')].find((x) => x.textContent.includes('盤面を見る')); return b ? [b.className, getComputedStyle(b).borderTopColor] : null; })()")
    ok("⑥ 「盤面を見る・編集する」は、黄色のふち（accent）", r is not None and r[0] == "accent", str(r))


# ---------------------------------------------------------------- ⑦ 縦長で、高さ 520 以下の画面（ご本人の iPhone: 文字を大きくした表示 317×516）
LAYOUT = """(() => { const s = __app.scene, a = s.slotToScreen(0, 0), b = s.slotToScreen(7, 0), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  const side = document.querySelector('#side').getBoundingClientRect(), meta = document.querySelector('.score-meta');
  const pills = [...meta.querySelectorAll('.pill')].filter((p) => getComputedStyle(p).display !== 'none').map((p) => p.getBoundingClientRect());
  const m = meta.getBoundingClientRect();
  return { portrait: s.phonePortrait === true, phone: document.body.classList.contains('is-phone'), region: s.region ? Math.round(s.region.bottom - s.region.top) : 0,
    sideOverBoard: side.left < cx && side.right > cx && side.top < cy && side.bottom > cy, pillsInside: pills.every((r) => r.bottom <= m.bottom + 1 && r.top >= m.top - 1), cam: s.camDist }; })()"""


def scenario_short_portrait(ch, port):
    open_game(ch, port)
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(1.0)
    for i, n in enumerate(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"]):
        ch.eval("__app.game.place(%d, %d)" % (i, cid(ch, n))); time.sleep(0.15)
    time.sleep(1.0)
    r = jeval(ch, LAYOUT)
    check("⑦ 317×516（縦長・高さ 520 以下）: 縦持ちの配置（以前は、横持ちの配置で、右の列が盤を覆った）", [r["phone"], r["portrait"], r["sideOverBoard"]], [True, True, False])
    ok("⑦ フリープレイ: 盤の場所が十分（150px 以上）・点の欄の小さな札が、欄の中に収まる", r["region"] >= 150 and r["pillsInside"], str(r))
    ch.eval("__app.startStage(__melodies[0], 'melody')"); time.sleep(1.0)
    for i, n in enumerate(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"]):
        ch.eval("__app.game.place(%d, %d)" % (i, cid(ch, n))); time.sleep(0.15)
    time.sleep(1.0)
    r = jeval(ch, LAYOUT)
    ok("⑦ メロディのモード: 盤の場所が残る（90px 以上。以前は 14px）・カメラが引きすぎない（45 未満）", r["region"] >= 90 and r["cam"] < 45 and not r["sideOverBoard"], str(r))
    check("ページのエラー（⑦）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def main():
    if not chrome_available():
        print("test_round22_ui: Chrome がないので省略")
        return 0
    tmp = tempfile.mkdtemp()
    srv, port = serve()
    try:
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_swipe(ch, port)
        with ChromeSession(width=390, height=664, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_melody_dark(ch, port, tmp)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_pc_fog(ch, port)
        with ChromeSession(width=390, height=664, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_stamp(ch, port)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_slides(ch, port, "PC")
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_slides(ch, port, "スマホ縦", touch=True)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_poses(ch, port, "スマホ縦")
        with ChromeSession(width=317, height=516, mobile=True, dpr=3, touch=True, ua=UA) as ch:
            scenario_short_portrait(ch, port)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_poses(ch, port, "PC")
            scenario_result(ch, port)
    finally:
        srv.shutdown()
    print("test_round22_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
