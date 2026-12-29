#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第30弾（2026-12-09）: 遊びの記録（?rec=…）の画面の直し。本物の Chrome・本物のマウス・指で確かめる。
  ① 選ぶ画面（?rec=1&k=…）に、「遊び終わったら、必ず画面左下の「終わる」を押してください」の案内が、いちばん上（「● 記録用」のすぐ下）に出る
     ・どの大きさの画面（パソコン・スマホの縦・横・ユーザーの iPhone の 317×516・低い横持ち）でも、案内と、「初心者として始める」が、画面の中に入っている
     ・低い画面で、実際に指でタップして、始められる
  ② 種類が決まっているリンク（?rec=novice&pid=…）にも、「はじめる」の上に、同じ案内が出る
  ③ 画面の隅の印（#rec-badge）: 少し半透明・枠は、さわれない（pointer-events: none）・「終わる」のボタンだけ、さわれる
  ④ 印は、下の駒の札に、かからない（2026-12-29 から。スマホ縦 = 駒の列の下・横とパソコン = 列の左）。ガイドの欄には重なるが、枠の下が、そのまま反応する
     （枠をさわれるままにしてみると、反応しなくなる = 以前の不具合を、このテストが見つけられる、ことも確かめる）
  ⑤ 「終わる」は、いつでも押せる（マウス・指）。押すと、最後の質問が出る
  ⑥ QR コードの道具（tools/game_lab/rec_qr.py）: A4 縦・横の PNG（300 dpi）・PDF（A4・1ページ）が作れて、読み取ると、リンクと一致する（macOS だけ）
実行:  python3 tools/host_tests/test_round30_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、⑥ だけ。
"""
import json
import os
import re
import shutil
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402

KEY = "TestKey123abc"
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
HEAD = "遊び終わったら、必ず画面左下の「終わる」を押してください。"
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


def until(fn, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if fn():
            return True
        time.sleep(0.15)
    return False


def phone(w, h, mock_url, query, bottom=0, side=0, desktop=False):
    """ スマホの見え方（iPhone）で開く。bottom = 下の安全領域（0 = Safari のバーが出ている・34 = ホームバーだけ）"""
    kw = {} if desktop else dict(mobile=True, dpr=3, touch=True, ua=UA)
    ch = ChromeSession(width=w, height=h, **kw)
    ch.__enter__()
    if not desktop:
        ch.cdp.call("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": 0, "left": side, "bottom": bottom, "right": side}})
    ch.open("http://127.0.0.1:%d/index.html?%s&cloud=%s" % (PORT, query, mock_url), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    time.sleep(0.5)
    return ch


# ---------------------------------------------------------------- ① 選ぶ画面
START_PROBE = """(() => {
  const vw = innerWidth, vh = innerHeight, box = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height, d: getComputedStyle(e).display }; };
  const gate = document.getElementById('rec-gate');
  return JSON.stringify({ vw, vh, note: box('.rec-endnote'), head: (document.querySelector('.rec-endhead') || {}).textContent || '', body: (document.querySelector('.rec-endbody') || {}).textContent || '',
    nov: box('[data-cohort="novice"]'), exp: box('[data-cohort="expert"]'), pid: box('.rec-pid'), start: box('#btn-start'),
    order: gate ? [...gate.children].map((e) => e.className || e.tagName.toLowerCase() + (e.id ? '#' + e.id : '')) : [], gate: !!gate,
    scrollW: document.getElementById('splash').scrollWidth, clientW: document.getElementById('splash').clientWidth });
})()"""


def inside(b, vw, vh, tol=1):
    return bool(b) and b["l"] >= -tol and b["r"] <= vw + tol and b["t"] >= -tol and b["b"] <= vh + tol


def scenario_gate(mock):
    sizes = [("PC 1280×800", 1280, 800, True, 0, 0), ("スマホ縦 390×844", 390, 844, False, 34, 0), ("スマホ縦 390×664（Safari のバー）", 390, 664, False, 0, 0),
             ("スマホ縦 375×667", 375, 667, False, 0, 0), ("小さいスマホ縦 320×568", 320, 568, False, 0, 0), ("ユーザーの iPhone 317×516", 317, 516, False, 0, 0),
             ("スマホ横 844×390", 844, 390, False, 21, 62), ("スマホ横 667×375", 667, 375, False, 0, 0), ("小さいスマホ横 568×320", 568, 320, False, 0, 0),
             ("低い横持ち 667×270（Safari のバー）", 667, 270, False, 0, 0)]
    for label, w, h, desktop, bottom, side in sizes:
        ch = phone(w, h, mock.url, "rec=1&k=%s&tour=0&slides=0" % KEY, bottom, side, desktop)
        try:
            p = json.loads(ch.eval(START_PROBE))
            ok("① %s: 選ぶ画面と、「終わる」の案内が出る" % label, p["gate"] and p["note"] is not None and p["note"]["d"] == "flex", str(p["note"]))
            check("① %s: 案内の見出し（文）" % label, p["head"], HEAD)
            ok("① %s: 案内の2行目（押すと質問・押さずに閉じると届かない）" % label, "最後の質問" in p["body"] and "押さずに閉じると" in p["body"], p["body"])
            check("① %s: 順番は、「● 記録用」→ 案内 → 説明 → 呼び名 → 選ぶボタン（案内が、一番上）" % label, p["order"][:5], ["b", "rec-endnote", "rec-note", "rec-pid", "rec-pick"])
            ok("① %s: 案内が、画面の中に入っている" % label, inside(p["note"], p["vw"], p["vh"]), str(p["note"]))
            ok("① %s: 「初心者として始める」「経験者として始める」が、スクロールしなくても、画面の中に入っている" % label, inside(p["nov"], p["vw"], p["vh"]) and inside(p["exp"], p["vw"], p["vh"]), "%s / %s / 画面 %sx%s" % (p["nov"], p["exp"], p["vw"], p["vh"]))
            ok("① %s: 起動の画面が、横にスクロールできない" % label, p["scrollW"] <= p["clientW"] + 1, "%s > %s" % (p["scrollW"], p["clientW"]))
            check("① %s: 「始める」は、選ぶまで隠れている" % label, p["start"]["d"], "none")
            if label.startswith(("ユーザーの iPhone", "低い横持ち", "小さいスマホ縦")):
                x, y = center(ch, '[data-cohort="novice"]')
                (ch.click if desktop else ch.tap)(x, y)
                ok("① %s: 実際にタップして、始められる（記録が始まる）" % label, until(lambda: ch.eval("!!(__app.recorder && __app.recorder.ready)")))
                check("① %s: 選ぶと、選ぶ画面が消えて、「始める」が出る" % label, jeval(ch, "[!!document.getElementById('rec-gate'), getComputedStyle(document.getElementById('btn-start')).display !== 'none']"), [False, True])
        finally:
            ch.__exit__(None, None, None)


# ---------------------------------------------------------------- ② 種類が決まっているリンク
def scenario_direct(mock):
    for label, w, h, desktop, bottom in (("PC 1280×800", 1280, 800, True, 0), ("ユーザーの iPhone 317×516", 317, 516, False, 0), ("スマホ縦 390×664", 390, 664, False, 0)):
        ch = phone(w, h, mock.url, "rec=novice&pid=B07&k=%s&tour=0&slides=0" % KEY, bottom, 0, desktop)
        try:
            p = json.loads(ch.eval(START_PROBE))
            ok("② %s: 選ぶ画面は出ない（すぐ始まる）" % label, (not p["gate"]) and ch.eval("!!(__app.recorder && __app.recorder.ready)"))
            check("② %s: 「始める」の上に、同じ案内が出る（見出し）" % label, p["head"], HEAD)
            ok("② %s: 案内が、「始める」より上にある" % label, p["note"] is not None and p["start"] is not None and p["note"]["b"] <= p["start"]["t"] + 1, "%s / %s" % (p["note"], p["start"]))
            ok("② %s: 案内も「始める」も、画面の中に入っている" % label, inside(p["note"], p["vw"], p["vh"]) and inside(p["start"], p["vw"], p["vh"]), "%s / %s / %sx%s" % (p["note"], p["start"], p["vw"], p["vh"]))
            ok("② %s: 案内は、1つだけ" % label, ch.eval("document.querySelectorAll('.rec-endnote').length") == 1)
            # 左下の印と、起動の画面の下の著作者の表示が、重ならない
            ov = jeval(ch, "(() => { const b = document.getElementById('rec-badge').getBoundingClientRect(), c = document.querySelector('#splash .credits').getBoundingClientRect(); return [Math.round(b.top), Math.round(c.bottom)]; })()")
            ok("② %s: 左下の印が、著作者の表示（#splash .credits）にかぶらない" % label, ov[0] >= ov[1] - 1, str(ov))
        finally:
            ch.__exit__(None, None, None)


# ---------------------------------------------------------------- ③ 印の見た目・④ 枠の下が反応する・⑤ 終わる
BADGE_PROBE = """(() => {
  const b = document.getElementById('rec-badge'); if (!b) return null;
  const cs = getComputedStyle(b), r = b.getBoundingClientRect();
  const bg = cs.backgroundColor.match(/[\\d.]+/g).map(Number);
  const btns = [...b.querySelectorAll('button')].filter((e) => !e.hidden).map((e) => { const q = e.getBoundingClientRect(), c = getComputedStyle(e); return { name: e.dataset.rec, l: q.left, t: q.top, r: q.right, b: q.bottom, pe: c.pointerEvents }; });
  return { pe: cs.pointerEvents, opacity: +cs.opacity, bgAlpha: bg.length > 3 ? bg[3] : 1, l: r.left, t: r.top, r: r.right, b: r.bottom, btns, z: cs.zIndex, vw: innerWidth, vh: innerHeight };
})()"""


def free_play(ch):
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.8)


def under_point(ch, x, y):
    """ (x, y) にある、さわれるもの（さわれない枠は、ここに入らない）のまとめ """
    return jeval(ch, "(() => { const e = document.elementFromPoint(%f, %f); if (!e) return null; const c = e.closest('.pc'); return { inBadge: !!e.closest('#rec-badge'), tag: e.tagName.toLowerCase(), card: c ? +c.dataset.id : null, guide: !!e.closest('#guide'), id: e.id || '' }; })()" % (x, y))


# 印の枠にかかっている、下の駒の札（見えている所だけ）・印と駒の列の位置の関係（gap = 印の右から列の左まで・below = 列の駒の下から印の上まで）・いちばん左の駒
HIDE = """(() => { const b = document.getElementById('rec-badge').getBoundingClientRect(), t = document.getElementById('tray').getBoundingClientRect(), pcs = [...document.querySelectorAll('#tray .pc')];
  const on = pcs.filter((c) => { const r = c.getBoundingClientRect(); return Math.min(r.right, t.right, b.right) - Math.max(r.left, t.left, b.left) > 1 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 1; }).map((c) => +c.dataset.id);
  const r = pcs[0].getBoundingClientRect(); return { on, gap: Math.round(t.left - b.right), below: Math.round(b.top - Math.max(...pcs.map((c) => c.getBoundingClientRect().bottom))), first: [r.left + r.width / 2, r.top + r.height / 2, +pcs[0].dataset.id] }; })()"""


def scenario_badge(mock):
    # ---- スマホ縦（Safari のバーが出ていて、下の安全領域が 0）: 以前は、印の枠が、下の駒の一覧にかかっていた
    ch = phone(390, 664, mock.url, "rec=novice&pid=T30&k=%s&tour=0&slides=0" % KEY, bottom=0)
    try:
        free_play(ch)
        b = json.loads(ch.eval("JSON.stringify(%s)" % BADGE_PROBE))
        check("③ 印の枠は、さわれない（pointer-events: none）", b["pe"], "none")
        ok("③ 印は、少し半透明（全体の不透明度 0.5〜0.95）", 0.5 <= b["opacity"] <= 0.95, str(b["opacity"]))
        ok("③ 印の下地は、半透明（透明度 0.7 以下）", b["bgAlpha"] <= 0.7, str(b["bgAlpha"]))
        ok("③ 中のボタンは、さわれる（pointer-events: auto）", b["btns"] and all(x["pe"] == "auto" for x in b["btns"]), str(b["btns"]))
        ok("③ 「終わる」のボタンがある", any(x["name"] == "end" for x in b["btns"]))
        end = [x for x in b["btns"] if x["name"] == "end"][0]
        ok("③ 「終わる」は、指で押せる大きさ（高さ 26px 以上・幅 44px 以上）", end["b"] - end["t"] >= 26 and end["r"] - end["l"] >= 44, "%s×%s" % (end["r"] - end["l"], end["b"] - end["t"]))
        # 印は、下の駒の札（.pc）に、かからない（2026-12-29。以前は、枠の下の駒を、枠ごしに押せるようにしていた。いまは、スマホ縦では駒の列の下・横とパソコンでは列の左に置く）
        for name, left in (("いちばん左", 0), ("途中", 300), ("いちばん右", 99999)):
            ch.eval("document.getElementById('tray').scrollLeft = %d" % left); time.sleep(0.15)
            hd = jeval(ch, HIDE)
            check("④ 印は、下の駒の札（.pc）に、かからない（駒の列を %s に流したとき）" % name, hd["on"], [])
        ok("④ スマホ縦: 印は、駒の列の下にある", hd["below"] >= 0, str(hd))
        ch.eval("document.getElementById('tray').scrollLeft = 0; __app.input.setArmed(null)"); time.sleep(0.15)
        fx, fy, cid = jeval(ch, HIDE)["first"]
        ch.tap(fx, fy); time.sleep(0.3)
        check("④ いちばん左の駒が、指で選べる", ch.eval("__app.input.armed"), int(cid))
        ok("④ 選ばれた駒の札に、印がつく（.pc.armed）", ch.eval("!!document.querySelector('.pc.armed')"))
        ch.eval("__app.input.setArmed(null)"); time.sleep(0.2)
        # ボタンの上は、ボタンが受ける
        ex, ey = (end["l"] + end["r"]) / 2, (end["t"] + end["b"]) / 2
        ue = under_point(ch, ex, ey)
        ok("④ 「終わる」の上は、ボタンが受ける（ほかの部品に、さえぎられない）", ue and ue["inBadge"] and ue["tag"] == "button", str(ue))
        # ---- ⑤ 「終わる」を、指で押す → 最後の質問
        ch.tap(ex, ey)
        ok("⑤ 「終わる」を指で押すと、最後の質問が出る", until(lambda: ch.eval("!!document.getElementById('rec-survey')")))
        ch.eval("document.querySelector('#rec-survey .rs-act button[type=button]').click()")      # もどる
        time.sleep(0.3)
        ok("⑤ 「戻る」で、質問が閉じて、遊びに戻れる", not ch.eval("!!document.getElementById('rec-survey')"))
        # ---- ガイドの欄（スマホの下から出るシート。フリープレイ）の下の、印の枠
        ch.eval("(() => { const g = document.getElementById('guide'); if (getComputedStyle(g).display === 'none') document.getElementById('btn-guide-toggle').click(); return 1; })()")
        time.sleep(0.8)
        ok("④ ガイドの欄（シート）が開く", ch.eval("getComputedStyle(document.getElementById('guide')).display") != "none")
        b2 = json.loads(ch.eval("JSON.stringify(%s)" % BADGE_PROBE))
        ug = under_point(ch, b2["l"] + 16, (b2["t"] + b2["b"]) / 2)
        ok("④ ガイドの欄が開いているとき、印の枠の下は、ガイドの欄（枠が、さえぎらない）", ug and not ug["inBadge"] and ug["guide"], str(ug))
        # 逆の確かめ: 枠が、さわれるままだと、下のガイドには、届かない（第30弾で直した不具合）
        ch.eval("document.getElementById('rec-badge').style.pointerEvents = 'auto'"); time.sleep(0.1)
        ug = under_point(ch, b2["l"] + 16, (b2["t"] + b2["b"]) / 2)
        ok("④（逆の確かめ）枠をさわれるままにすると、ガイドに届かない = このテストは、以前の不具合を見つけられる", ug and ug["inBadge"], str(ug))
        ch.eval("document.getElementById('rec-badge').style.pointerEvents = ''")
    finally:
        ch.__exit__(None, None, None)

    # ---- スマホ縦（ホームバーあり）・スマホ横・パソコン: 印が、画面の中に入り、「終わる」が、いつでも押せる
    for label, w, h, desktop, bottom, side in (("スマホ縦 390×844", 390, 844, False, 34, 0), ("スマホ横 844×390", 844, 390, False, 21, 62), ("ユーザーの iPhone 317×516", 317, 516, False, 0, 0), ("PC 1280×800", 1280, 800, True, 0, 0)):
        ch = phone(w, h, mock.url, "rec=novice&pid=T31&k=%s&tour=0&slides=0" % KEY, bottom, side, desktop)
        try:
            free_play(ch)
            b = json.loads(ch.eval("JSON.stringify(%s)" % BADGE_PROBE))
            ok("③⑤ %s: 印が、画面の中に入っている" % label, b["l"] >= 0 and b["r"] <= b["vw"] and b["b"] <= b["vh"] + 1, str(b))
            end = [x for x in b["btns"] if x["name"] == "end"][0]
            ex, ey = (end["l"] + end["r"]) / 2, (end["t"] + end["b"]) / 2
            ue = under_point(ch, ex, ey)
            ok("⑤ %s: 「終わる」の上は、ボタンが受ける" % label, ue and ue["inBadge"] and ue["tag"] == "button", str(ue))
            row = label.startswith(("スマホ横", "PC"))          # 横に長い画面: 列の左 / 縦: 列の下
            hid = []
            for left in (0, 300, 99999):
                ch.eval("document.getElementById('tray').scrollLeft = %d" % left); time.sleep(0.12)
                hd = jeval(ch, HIDE); hid += hd["on"]
            ok("④ %s: 印は、下の駒の札に、かからない（%s）" % (label, "列の左" if row else "列の下"), not hid and (2 <= hd["gap"] <= 26 if row else hd["below"] >= 0), str((hid, hd)))
            (ch.click if desktop else ch.tap)(ex, ey)
            ok("⑤ %s: 「終わる」を押すと、最後の質問が出る" % label, until(lambda: ch.eval("!!document.getElementById('rec-survey')")))
        finally:
            ch.__exit__(None, None, None)


# ---------------------------------------------------------------- ⑥ QR コードの道具
def scenario_qr():
    import qrcode_min
    import rec_qr
    # 規格どおりに作れていること（Apple の Vision で読めるかは、下で）: 形式情報の検査・誤り訂正の語・形
    url = "https://chord-progression-game.github.io/?rec=1&k=" + KEY
    m = qrcode_min.make_qr(url, "Q")
    check("⑥ QR: 41×41（バージョン 6・誤り訂正 Q）", (len(m), qrcode_min.version_of(m)), (41, 6))
    finder = [[1, 1, 1, 1, 1, 1, 1], [1, 0, 0, 0, 0, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 1, 1, 1, 0, 1], [1, 0, 0, 0, 0, 0, 1], [1, 1, 1, 1, 1, 1, 1]]
    n = len(m)
    for (ox, oy) in ((0, 0), (n - 7, 0), (0, n - 7)):
        check("⑥ QR: 位置検出パターン（3つの角）", [[int(m[oy + y][ox + x]) for x in range(7)] for y in range(7)], finder)
    check("⑥ QR: タイミングパターン（6行め）", [int(m[6][x]) for x in range(8, n - 8)], [1 - (x % 2) for x in range(8, n - 8)])
    check("⑥ QR: いつも黒い点", m[n - 8][8], True)
    # 誤り訂正: データ + 誤り訂正の語は、生成多項式で割り切れる（余り 0）
    cw = qrcode_min._interleave(qrcode_min._encode_bytes(url.encode(), "Q", 6), "Q", 6)
    check("⑥ QR: 全部の語の数（バージョン 6・Q = 172）", len(cw), 172)
    ok("⑥ QR: 規格の表の、データ語の数が、バージョンごとに合っている", all(qrcode_min.data_capacity(v, e) + qrcode_min.BLOCKS[e][v][0] * sum(c for c, _ in qrcode_min.BLOCKS[e][v][1]) == t
                                                         for v, t in ((1, 26), (2, 44), (3, 70), (4, 100), (5, 134), (6, 172), (7, 196), (8, 242), (9, 292), (10, 346)) for e in "LMQH"))
    # 長すぎる文字は、ことわる
    try:
        qrcode_min.make_qr("x" * 400, "H")
        ok("⑥ QR: 長すぎるときは、エラー", False)
    except ValueError:
        ok("⑥ QR: 長すぎるときは、エラー", True)
    # 配置・文言（合言葉は、画像の中だけ。文字には出ない）
    check("⑥ 注意書き: 行を、つなぐと、ご指定の文になる", "".join(rec_qr.NOTE_LINES), rec_qr.NOTE)
    check("⑥ 題", rec_qr.TITLE, "プレイデータ記録用URL")
    check("⑥ リンクの形（初心者か経験者かを選ばせる）", rec_qr.build_url("https://chord-progression-game.github.io", "KEY123456789012"), "https://chord-progression-game.github.io/?rec=1&k=KEY123456789012")
    check("⑥ リンクの形（種類と呼び名つき）", rec_qr.build_url("https://x.example/", "K", "novice", "B01"), "https://x.example/?rec=novice&pid=B01&k=K")
    ok("⑥ 表示用のリンクは、合言葉をかくす", "KEY" not in rec_qr.mask_url("https://x.example/?rec=1&k=KEYabcDEF123456"))
    for key in ("a4p", "a4l"):
        lay = rec_qr.LAYOUTS[key]
        p = rec_qr.positions(m, lay)
        ok("⑥ %s: QR コードが、紙の左右のまん中" % key, abs((p["left"] + p["side"] / 2) - lay["w"] / 2) <= 1, str(p))
        ok("⑥ %s: 黒い点の上下が、紙の中（まわりの余白つきで）" % key, p["top"] >= 0 and p["top"] + p["side"] <= lay["h"], str(p))
        ok("⑥ %s: QR コードが、大きい（紙の短い辺の 60%% 以上）" % key, (n * p["mod"]) >= 0.6 * min(lay["w"], lay["h"]), "%d / %d" % (n * p["mod"], min(lay["w"], lay["h"])))
        ok("⑥ %s: 注意書きと題が、紙のふち 10 mm（118 点）より内がわ" % key, lay["note_right"] >= 118 and lay["note_bottom"] >= 118 and lay["title_top"] >= 118, str(lay))
    check("⑥ A4 の大きさ（300 dpi）", [(rec_qr.LAYOUTS["a4p"]["w"], rec_qr.LAYOUTS["a4p"]["h"]), (rec_qr.LAYOUTS["a4l"]["w"], rec_qr.LAYOUTS["a4l"]["h"])], [(2480, 3508), (3508, 2480)])

    if not chrome_available():
        return
    # 画像・PDF を、実際に作って、読み取る（合言葉は、にせの値。一時フォルダ。macOS の Vision で読めたときだけ、一致を確かめる）
    tmp = tempfile.mkdtemp()
    try:
        cfg = os.path.join(tmp, "rec.json")
        with open(cfg, "w", encoding="utf-8") as f:
            json.dump({"key": KEY, "at": "2026-12-09T00:00:00"}, f)
        out = os.path.join(tmp, "out")
        code = rec_qr.main(["--out-dir", out, "--name", "t", "--rec-config", cfg])
        check("⑥ 道具が、最後まで終わる（読み取りの確認つき）", code, 0)
        for nm, size in (("t_A4_portrait", (2480, 3508)), ("t_A4_landscape", (3508, 2480))):
            png, pdf = os.path.join(out, nm + ".png"), os.path.join(out, nm + ".pdf")
            ok("⑥ %s.png ができる" % nm, os.path.exists(png))
            if os.path.exists(png):
                check("⑥ %s.png の大きさ（300 dpi の A4）" % nm, rec_qr.png_size(png), size)
                check("⑥ %s.png に、300 dpi の情報（印刷ソフトで、実際のサイズにすると A4）" % nm, rec_qr.png_dpi(png), 300)
            ok("⑥ %s.pdf ができる" % nm, os.path.exists(pdf))
            if os.path.exists(pdf):
                pages, sz = rec_qr.pdf_info(pdf)
                want = (210.0, 297.0) if size[0] < size[1] else (297.0, 210.0)
                check("⑥ %s.pdf は、A4 の1ページ" % nm, (pages, abs(sz[0] - want[0]) <= 1 and abs(sz[1] - want[1]) <= 1), (1, True))
                with open(pdf, "rb") as f:
                    raw = f.read()
                ok("⑥ %s.pdf に、合言葉が、文字として入らない（QR コードの中だけ）" % nm, KEY.encode() not in raw)
        got = rec_qr.decode(os.path.join(out, "t_A4_landscape.png"))
        if got is not None:
            check("⑥ 横の PNG を読み取ると、リンクと一致する（白黒反転の QR コード）", got, [url])
        got = rec_qr.decode(os.path.join(out, "t_A4_portrait.pdf"))
        if got is not None:
            check("⑥ 縦の PDF を読み取ると、リンクと一致する", got, [url])
        # 合言葉がないときは、ことわる
        check("⑥ 合言葉がないときは、ことわる（作らない）", rec_qr.main(["--out-dir", out, "--rec-config", os.path.join(tmp, "none.json")]), 1)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


PORT = 0

if __name__ == "__main__":
    scenario_qr()
    if chrome_available():
        mock = MockFirebase(secret="RECSECRET")
        mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
        srv, PORT = serve()
        try:
            scenario_gate(mock)
            scenario_direct(mock)
            scenario_badge(mock)
        finally:
            srv.shutdown()
            mock.stop()
    else:
        print("Chrome がないので、画面のテストは省略")
    print("test_round30_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
