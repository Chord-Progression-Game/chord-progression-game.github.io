#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第15弾 4回目（2026-12-01 夜）の画面のテスト。振動（スマホの手ごたえ）を、本物の Chrome で、ユーザーと同じ道すじで確かめる。
  ゼミの指摘①「コマを動かすとスマホが振動」。Android の Chrome などの navigator.vibrate だけ。iPhone（Safari）には、この仕組みがない。
  ※ Chrome が、にせの navigator.vibrate に置きかえてある（呼び出しの中身を記録する）。本物の Android の端末では、まだ、確かめていない
  ① Android（指で遊ぶ端末・vibrate あり）: 駒を置く = 軽いコツ / 技が決まる = 着地（初めてなら、余韻つき）/ 先頭のドミナント「？」= にぶい2回 / 駒をはずす = 短いコツ
  ② 指・マウスの操作のときだけ: プリセット・デモ・実機の盤・復元では、震えない / 技・「？」も、操作の直後だけ
  ③ 音量のメニューに「振動」の ON / OFF が出る（使えるときだけ）。OFF にすると震えない・保存されて、読み込み直しても同じ・「進み具合をリセット」でも残る
  ④ 本物の指の操作（トレイの駒を押して、盤を押す）でも、震える
  ⑤ ブラウザが止めた（vibrate が false）・例外を出しても、エラーにならず、遊べる
  ⑥ パソコン（指で遊ぶ端末でない）: 震えない・設定の行も出ない / iPhone（vibrate がない）: 同じ・エラーなし
  ⑦ iPhone の実験（URL に ?haptics=ios。非公式）: vibrate がなくても使える・見えないスイッチが、震えの回数だけ切りかわる・設定の行に「実験中」と出る（パソコンでは、付けても使えない）
実行:  python3 tools/host_tests/test_round17_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, open_game, slot_xy, center  # noqa: E402

ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
PLACE, REMOVE, WARN, TRICK, FIRST, CLEAR, TEST = [12], [10], [38, 56, 38], [12, 36, 34], [12, 36, 34, 60, 22], [16, 44, 16, 44, 70], [24]


def gesture(ch):
    """ 本物の指の操作（タップ）を1回。画面の左はしの、何もない所（3D の背景）を押す。iPhone の実験は、指の操作の中で、震えを出すため """
    ch.tap(3, int(ch.eval("window.innerHeight") / 2))
    time.sleep(0.25)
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


# にせの navigator.vibrate: 引数を __vib に記録する。ret = 戻り値（false = ブラウザが止めた）
STUB = """(() => { window.__vib = []; Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: (p) => { window.__vib.push(Array.isArray(p) ? p.slice() : p); return %s; } }); })()"""


def stub(ch, ret="true"):
    ch.eval(STUB % ret)


def vib(ch):
    return jeval(ch, "window.__vib")


def start_free(ch):
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.6)


def put(ch, slot, name, extra=""):
    ch.eval("__app.game.place(%d, __app.table.byName(%r).id%s)" % (slot, name, extra))
    time.sleep(0.45)


def open_volume(ch):
    ch.eval("document.querySelector('#btn-sound').click()")
    time.sleep(0.25)


def close_volume(ch):
    ch.eval("__app.volumeMenu.close()")
    time.sleep(0.1)


def scenario_android(ch, port):
    open_game(ch, port)
    start_free(ch)
    stub(ch)
    ok("① Android: 指で遊ぶ端末と判定・振動が使える", ch.eval("document.body.classList.contains('is-touch') && __app.haptics.supported === true"), ch.eval("[document.body.className, __app.haptics.supported]"))
    # --- 駒を置く・外す
    put(ch, 0, "ⅣM7")
    check("① ⅣM7 を 1番へ: 軽いコツ（12ミリ秒）", vib(ch), [PLACE])
    put(ch, 2, "Ⅰ")                                                   # 3番（1番とのあいだは空き）: 技にならない置き方
    check("① Ⅰ を 3番へ: もう1回、軽いコツ", vib(ch), [PLACE, PLACE])
    ch.eval("__app.game.remove(2)")
    time.sleep(0.45)
    check("① 駒をはずす: 短いコツ（10ミリ秒）", vib(ch)[-1], REMOVE)
    # --- 技が決まる（王道進行。はじめての技なので、余韻つき）
    put(ch, 1, "Ⅴ7")                                                  # ⅣM7 → Ⅴ7 は、Ⅴ7 が最後の駒のあいだ、ドミナント終止が決まる（初めての技）
    ok("① ⅣM7 → Ⅴ7（ドミナント終止）: 初めての技の震え（着地 + 余韻）が出る", FIRST in vib(ch), str(vib(ch)))
    put(ch, 2, "Ⅲm7")
    ch.eval("window.__vib.length = 0")
    put(ch, 3, "Ⅵm7")
    calls = vib(ch)
    ok("① 技が決まった（王道進行）: 駒を置いたコツのあとに、着地の震え（初めての技は、余韻つき）が出る", calls[:1] == [PLACE] and FIRST in calls and WARN not in calls, str(calls))
    ok("① 着地の震えは、駒を置いたコツより、あとに出る（上書きされない）", calls.index(FIRST) > 0, str(calls))
    # --- 2回目の技（図鑑に載っている技）は、余韻なし
    ch.eval("__app.game.clear()")
    time.sleep(0.5)
    ch.eval("window.__vib.length = 0")
    put(ch, 0, "ⅣM7")
    put(ch, 1, "Ⅴ7")
    put(ch, 2, "Ⅲm7")
    ch.eval("window.__vib.length = 0")
    put(ch, 3, "Ⅵm7")
    calls = vib(ch)
    ok("① 2回目の王道進行: 余韻のない着地の震え（12・36・34）", TRICK in calls and FIRST not in calls, str(calls))
    # --- 先頭のドミナント「？」
    ch.eval("__app.game.clear()")
    time.sleep(0.5)
    ch.eval("window.__vib.length = 0")
    put(ch, 0, "Ⅴ7")
    calls = vib(ch)
    ok("① 1番の Ⅴ7（「？」）: 駒を置いたコツのあとに、にぶい2回（38・56・38）", calls[:1] == [PLACE] and calls[-1] == WARN, str(calls))
    # --- 指・マウスの操作でないとき（プリセット・デモ・実機の盤・復元）は、震えない
    ch.eval("__app.game.clear()")
    time.sleep(0.6)
    ch.eval("window.__vib.length = 0")
    ch.eval("(() => { const t = __app.table; __app.game.placeMany([[0, t.byName('ⅣM7').id], [1, t.byName('Ⅴ7').id], [2, t.byName('Ⅲm7').id], [3, t.byName('Ⅵm7').id]].map(([slot, id]) => ({ slot, id })), { source: 'preset' }); })()")
    time.sleep(0.5)
    check("② プリセットのまとめ置き（王道進行が決まる）: 震えない", vib(ch), [])
    ch.eval("__app.game.setBoard([null, null, null, null, null, null, null, null], { source: 'device' })")
    time.sleep(0.4)
    ch.eval("(() => { const t = __app.table; __app.game.setBoard([t.byName('Ⅱm7').id, t.byName('Ⅴ7').id, t.byName('ⅠM7').id, t.byName('Ⅵm7').id, null, null, null, null], { source: 'device' }); })()")
    time.sleep(0.5)
    check("② 実機の盤（source = device）: 震えない", vib(ch), [])
    put(ch, 4, "Ⅳ", ", { source: 'demo' }")
    put(ch, 5, "Ⅴ", ", { source: 'restore' }")
    check("② デモ・復元: 震えない", vib(ch), [])
    # --- 音量のメニュー: 振動の ON / OFF
    open_volume(ch)
    r = jeval(ch, "(() => { const b = document.querySelector('#vm-haptics'); if (!b) return null; const bb = b.getBoundingClientRect(), m = document.querySelector('#volmenu'), mb = m.getBoundingClientRect(); return { text: b.textContent, pressed: b.getAttribute('aria-pressed'), h: bb.height, w: bb.width, inside: bb.left >= mb.left - 0.5 && bb.right <= mb.right + 0.5, noScroll: m.scrollWidth <= m.clientWidth + 1, label: !!document.querySelector('.vm-hapticsrow .vm-label') && document.querySelector('.vm-hapticsrow .vm-label').textContent }; })()")
    ok("③ 音量のメニューに「振動」の行がある（ON・押されている）", r is not None and r["text"] == "ON" and r["pressed"] == "true" and r["label"] == "振動", str(r))
    ok("③ 振動のボタンは、指で押せる大きさ（高さ 28px 以上）・メニューの幅に収まる（はみ出さない）", r is not None and r["h"] >= 28 and r["inside"] and r["noScroll"], str(r))
    ok("③ 「ためす」ボタンがある（ON のあいだは押せる・押しやすい大きさ）", jeval(ch, "(() => { const b = document.querySelector('#vm-haptics-test'); return !!b && !b.disabled && b.getBoundingClientRect().height >= 28; })()") is True, "")
    ch.eval("window.__vib.length = 0")
    ch.eval("document.querySelector('#vm-haptics-test').click()")
    time.sleep(0.3)
    check("③ 「ためす」: 3回の震え（ステージクリアと同じ。16・44・16・44・70）が出る", vib(ch), [CLEAR])
    ch.eval("window.__vib.length = 0")
    ch.eval("document.querySelector('#vm-haptics').click()")
    time.sleep(0.3)
    ok("③ OFF にすると、「ためす」は押せない", jeval(ch, "document.querySelector('#vm-haptics-test').disabled") is True, "")
    r = jeval(ch, "[document.querySelector('#vm-haptics').textContent, document.querySelector('#vm-haptics').getAttribute('aria-pressed'), __app.save.haptics, __app.haptics.enabled, JSON.parse(localStorage.getItem('chordlines.v1')).haptics]")
    check("③ OFF にする: ボタン・設定・保存が、OFF になる", r, ["OFF", "false", False, False, False])
    check("③ OFF にしたとき、震えているのを止める（vibrate(0)）", vib(ch), [0])
    close_volume(ch)
    ch.eval("__app.game.clear()")
    time.sleep(0.5)
    ch.eval("window.__vib.length = 0")
    put(ch, 0, "ⅣM7")
    check("③ OFF のあいだは、駒を置いても、震えない", vib(ch), [])
    open_volume(ch)
    ch.eval("document.querySelector('#vm-haptics').click()")
    time.sleep(0.3)
    check("③ ON にもどす: 1回、確かめの震え（24ミリ秒）", vib(ch), [TEST])
    r = jeval(ch, "[document.querySelector('#vm-haptics').textContent, __app.save.haptics]")
    check("③ ON にもどした: ボタンも ON", r, ["ON", True])
    # --- 読み込み直しても、同じ（OFF にして、保存したものが、残る）
    ch.eval("document.querySelector('#vm-haptics').click()")        # OFF
    time.sleep(0.3)
    close_volume(ch)
    open_game(ch, port)
    stub(ch)
    check("③ 読み込み直し: 保存した OFF が、残る", ch.eval("[__app.save.haptics, __app.haptics.enabled].join()"), "false,false")
    open_volume(ch)
    check("③ 読み込み直し: ボタンの文字も OFF", ch.eval("document.querySelector('#vm-haptics').textContent"), "OFF")
    close_volume(ch)
    # --- 「進み具合をリセット」でも、設定は残る
    ch.eval("window.confirm = () => true; document.querySelector('#btn-reset').click()")
    time.sleep(0.6)
    ch.wait_for("__app.state === 'title'", timeout=20)
    check("③ 「進み具合をリセット」: 振動の設定（OFF）は、残る（保存も）", ch.eval("[__app.save.haptics, JSON.parse(localStorage.getItem('chordlines.v1')).haptics].join()"), "false,false")
    # --- 本物の指の操作（トレイの駒を押して、盤を押す）でも、震える
    start_free(ch)
    ch.eval("__app.save.haptics = true; __app.haptics.setEnabled(true)")
    stub(ch)
    cid = ch.eval("__app.table.byName('Ⅰ').id")
    c = center(ch, '.pc[data-id="%d"]' % cid)
    ok("④ トレイに、Ⅰ の駒が見えている", c is not None, str(c))
    if c:
        ch.tap(c[0], c[1])
        time.sleep(0.4)
        x, y = slot_xy(ch, 2)
        ch.tap(x, y)
        time.sleep(0.6)
        placed = ch.eval("__app.game.board[2] === __app.table.byName('Ⅰ').id")
        ok("④ 指で、トレイの駒 → 盤の3番の順に押すと、駒が置かれる", placed is True, str(placed))
        calls = vib(ch)
        ok("④ そのとき、軽いコツで震える", PLACE in calls, str(calls))
    # --- ブラウザが止めた（false）・例外: エラーにならず、遊べる
    stub(ch, "false")
    before = ch.eval("__app.haptics.count")
    put(ch, 4, "Ⅳ")
    ok("⑤ ブラウザが止めた（vibrate が false）: エラーにならず、駒は置かれる・震えた回数に数えない", ch.eval("__app.game.board[4] === __app.table.byName('Ⅳ').id") is True and ch.eval("__app.haptics.count") == before and len(vib(ch)) >= 1, str([before, ch.eval("__app.haptics.count"), vib(ch)]))
    ch.eval("Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: () => { throw new Error('NotAllowedError'); } })")
    put(ch, 5, "Ⅴ")
    ok("⑤ vibrate が例外: エラーにならず、駒は置かれる", ch.eval("__app.game.board[5] === __app.table.byName('Ⅴ').id") is True, "")
    check("Android ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_pc(ch, port):
    open_game(ch, port)
    start_free(ch)
    stub(ch)                                                          # パソコンの Chrome にも、vibrate はある（ふるえる装置がない）
    ok("⑥ パソコン: 指で遊ぶ端末ではない → 振動は使えない", ch.eval("__app.haptics.supported === false && !document.body.classList.contains('is-touch')"), ch.eval("[__app.haptics.supported, document.body.className]"))
    put(ch, 0, "ⅣM7")
    put(ch, 1, "Ⅴ7")
    put(ch, 2, "Ⅲm7")
    put(ch, 3, "Ⅵm7")
    check("⑥ パソコン: 駒を置いても、技が決まっても、vibrate は呼ばれない", vib(ch), [])
    open_volume(ch)
    check("⑥ パソコン: 音量のメニューに、振動の行が出ない", ch.eval("!!document.querySelector('#vm-haptics') || !!document.querySelector('.vm-hapticsrow')"), False)
    check("⑥ パソコン: 音量のバーは、これまでどおり（全体・ドラム・バッキングの3本）", ch.eval("document.querySelectorAll('#volmenu .vm-slider').length"), 3)
    check("パソコン ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_iphone(ch, port):
    open_game(ch, port)
    start_free(ch)
    ch.eval("Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: undefined })")       # iPhone（Safari）: navigator.vibrate がない
    ok("⑥ iPhone: vibrate がない → 振動は使えない", ch.eval("__app.haptics.supported === false && typeof navigator.vibrate === 'undefined'"), ch.eval("[__app.haptics.supported, typeof navigator.vibrate]"))
    put(ch, 0, "ⅣM7")
    put(ch, 1, "Ⅴ7")
    put(ch, 2, "Ⅲm7")
    put(ch, 3, "Ⅵm7")
    ok("⑥ iPhone: 駒を置いても、技が決まっても、エラーにならず、遊べる", ch.eval("__app.game.board.slice(0, 4).every((x) => x !== null)") is True, "")
    open_volume(ch)
    check("⑥ iPhone: 音量のメニューに、振動の行が出ない（使えないものは、見せない）", ch.eval("!!document.querySelector('#vm-haptics')"), False)
    ok("⑥ iPhone: 音量のメニューは、ふつうに開いて、3本のバーがある", ch.eval("document.querySelectorAll('#volmenu .vm-slider').length") == 3, "")
    check("iPhone ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def open_game_q(ch, port, query):
    ch.open("http://127.0.0.1:%d/index.html%s" % (port, query))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)


def scenario_ios_experiment(ch, port):
    open_game_q(ch, port, "?haptics=ios")
    start_free(ch)
    ch.eval("Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: undefined })")       # iPhone（Safari）: navigator.vibrate がない
    ok("⑦ iPhone の実験（?haptics=ios）: vibrate がなくても、使える（mode = ios）", ch.eval("__app.haptics.mode") == "ios" and ch.eval("__app.haptics.supported") is True, str(ch.eval("[__app.haptics.mode, __app.haptics.supported]")))
    ok("⑦ 見えないスイッチが、1つある（画面のすみ・ごく小さく・ほぼ透明・押せない）", ch.eval("(() => { const i = document.querySelector('label[aria-hidden=\"true\"] input[switch]'); if (!i) return false; const r = i.parentElement.getBoundingClientRect(), cs = getComputedStyle(i.parentElement); return r.width <= 4 && r.left >= -1 && parseFloat(cs.opacity) < 0.05 && cs.pointerEvents === 'none'; })()") is True, "")
    ch.eval("window.__ticks = 0; document.querySelector('label[aria-hidden=\"true\"] input[switch]').addEventListener('change', () => window.__ticks++)")
    put(ch, 0, "ⅣM7")
    check("⑦ 駒を置いても、指の操作の外（プログラムが置いた）なので、すぐには、切りかわらない（ためておく）", ch.eval("window.__ticks"), 0)
    ok("⑦ ためてある（1つ）", ch.eval("__app.haptics.ios.stats().pending") == 1, str(ch.eval("__app.haptics.ios.stats()")))
    gesture(ch)
    check("⑦ 次の、本物の指の操作（タップ）の中で、1回、切りかわる（軽いコツ）", ch.eval("window.__ticks"), 1)
    put(ch, 1, "Ⅴ7")                                                  # ドミナント終止: コツ + 着地（初めての技なら、余韻つき）。操作の外なので、ためる
    gesture(ch)
    time.sleep(0.4)
    ticks = ch.eval("window.__ticks")
    ok("⑦ 技が決まった: 駒を置いたコツ（1回）+ 着地（2回以上）が、次の指の操作で出る（合計 4回以上）", ticks >= 4, str(ticks))
    # --- 本物の道すじ: 駒を押して選ぶ → 置きたい場所を押す（指の操作の中で、置かれて、同じ操作の中で、震える）
    ch.eval("__app.game.clear()")
    time.sleep(0.6)
    ch.eval("window.__ticks = 0")
    sel = ch.eval("(() => { const p = [...document.querySelectorAll('#tray .pc')].find((e) => e.dataset.id && __app.table.byId(Number(e.dataset.id)).name === 'Ⅰ'); return p ? p.dataset.id : null; })()")
    x, y = center(ch, "#tray .pc[data-id=\"%s\"]" % sel)
    ch.tap(x, y)
    time.sleep(0.3)
    sx, sy = slot_xy(ch, 2)
    ch.tap(sx, sy)
    time.sleep(0.5)
    ok("⑦ 本物の指の操作（駒を押す → 場所を押す）で、置かれて、スイッチが切りかわる（1回以上）", ch.eval("__app.game.board[2] !== null") is True and ch.eval("window.__ticks") >= 1, str([ch.eval("__app.game.board[2]"), ch.eval("window.__ticks")]))
    open_volume(ch)
    r = jeval(ch, "(() => { const b = document.querySelector('#vm-haptics'), n = document.querySelector('.vm-hapticsrow .vm-note'); return b ? { text: b.textContent, note: n ? n.textContent : '' } : null; })()")
    ok("⑦ 音量のメニューに、振動の行がある・「実験中」と出る・確認ページへのリンクがある", r is not None and r["text"] == "ON" and "実験中" in r["note"] and ch.eval("(document.querySelector('.vm-hapticsrow a.vm-link') || {}).getAttribute && document.querySelector('.vm-hapticsrow a.vm-link').getAttribute('href')") == "./haptics-test.html", str(r))
    ch.eval("window.__ticks = 0")
    tx, ty = center(ch, "#vm-haptics-test")
    ch.tap(tx, ty)                                                     # 本物の指のタップ（プログラムの click() は、指の操作として、数えない）
    time.sleep(0.6)
    check("⑦ 「ためす」（ボタンを指で押した操作の中）: 3回、切りかわる（16・44・16・44・70 = 3つの震え）", ch.eval("window.__ticks"), 3)
    ch.eval("document.querySelector('#vm-haptics').click()")        # OFF
    time.sleep(0.3)
    close_volume(ch)
    ch.eval("window.__ticks = 0")
    put(ch, 2, "Ⅲm7")
    check("⑦ OFF にすると、切りかわらない", ch.eval("window.__ticks"), 0)
    check("iPhone（実験）ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_pc_ios_param(ch, port):
    open_game_q(ch, port, "?haptics=ios")
    start_free(ch)
    ch.eval("Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: undefined })")
    ok("⑦ パソコンに ?haptics=ios を付けても、使えない（指で遊ぶ端末でない）", ch.eval("__app.haptics.supported === false && __app.haptics.mode === null"), str(ch.eval("[__app.haptics.mode, __app.haptics.supported]")))
    check("パソコン（?haptics=ios）ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def main():
    if not chrome_available():
        print("test_round17_ui: Chrome がないので省略")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=412, height=915, mobile=True, dpr=2.6, touch=True, ua=ANDROID) as ch:
            scenario_android(ch, port)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_pc(ch, port)
            scenario_pc_ios_param(ch, port)
        with ChromeSession(width=390, height=844, mobile=True, dpr=3, touch=True, ua=IPHONE) as ch:
            scenario_iphone(ch, port)
            scenario_ios_experiment(ch, port)
    finally:
        srv.shutdown()
    print("test_round17_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
