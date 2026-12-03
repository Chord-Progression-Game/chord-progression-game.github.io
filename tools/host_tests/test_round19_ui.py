#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第17弾（2026-12-01 夜）の画面のテスト。ユーザーの追加の依頼を、ユーザーと同じ道すじ（本物のマウス・指）で確かめる。
  ① iPhone の振動: 本物のスイッチ（<input type="checkbox" switch>）を、ほぼ透明にして、駒・盤にかぶせる（ユーザーの iPhone で、確認ページの C・D だけ効いた）。
     駒を指でさわる・駒を選んで盤をさわって置く、のとき、スイッチが切りかわる（= iOS なら触覚が出る）。ふだんの操作（選ぶ・置く・ダブルタップ・なぞって置く・長押し）は、これまでどおり
     ※ Chrome には switch がないので、ふつうのチェックボックスとして切りかわる。触覚そのものは、本物の iPhone でしか確かめられない
  ② ヒントは、はじめから ON（保存される。?hints=0 で、OFF から始められる）。ただし、チュートリアルは OFF から（2026-12-02 のご指定）
  ③ チュートリアルの説明（スライド）は、クリアずみのステージでも、始まるたびに開く。スマホは、全面ではなく、ポップアップ（うしろの操作する画面が、暗い背景で見える）
  ④ 用語の青い下線 → タップで説明のポップアップ → どこかをタップで消える（うしろのボタンは、押されない）。※（新しい用語の説明）。全部の出現・全モードの全画面（ガイド・目標・理由・結果・チャレンジステージ・メロディ・使い方。2026-12-02）
  ⑤ 弱進行: Ⅳ → Ⅰ だけでクリア（Ⅱm は、いらない）。フレーズの終わりでも、プラガル終止と重ねて決まる
実行:  python3 tools/host_tests/test_round19_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, open_game  # noqa: E402

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1"
ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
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


def cid(ch, name):
    return ch.eval("__app.table.byName(%r).id" % name)


def card_xy(ch, c):
    ch.eval("(() => { const c = document.querySelector('#tray .pc[data-id=\"%d\"]'); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest' }); })()" % c)
    time.sleep(0.2)
    return center(ch, '#tray .pc[data-id="%d"]' % c)


def start_free(ch):
    ch.eval("__app.startStage(__free(), 'free')")
    time.sleep(0.9)


def hide_vibrate(ch):
    """ 本物の iPhone（Safari）には、navigator.vibrate がない。Chrome のスマホ表示にはあるので、読み込む前に、消す """
    ch.cdp.call("Page.addScriptToEvaluateOnNewDocument", {"source": "try { delete Navigator.prototype.vibrate; } catch (e) {}"})


def hx(ch):
    return jeval(ch, "__app.iosLayer ? __app.iosLayer.stats() : null")


# ---------------------------------------------------------------- ① iPhone の振動のスイッチ
def scenario_iphone(ch, port, label):
    hide_vibrate(ch)
    open_game(ch, port, audio=False)
    start_free(ch)
    check("%s: 振動の仕組みは、iPhone のスイッチ（ios-touch）" % label, ch.eval("__app.haptics.mode"), "ios-touch")
    n_cards = ch.eval("document.querySelectorAll('#tray .pc').length")
    n_sw = ch.eval("document.querySelectorAll('#tray .pc > input.hx-sw').length")
    ok("%s: 下の駒には、スイッチを置かない（%d枚。iPhone のスイッチは、横になぞる指を奪って、トレイが動かなかった。2026-12-03）" % (label, n_cards), n_cards > 10 and n_sw == 0, [n_cards, n_sw])
    ok("%s: 駒の上を指で押すと、指の先は駒そのもの（入力の部品ではない）" % label, ch.eval("""(() => { const c = document.querySelector('#tray .pc'), r = c.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!el && el.tagName !== 'INPUT' && !!el.closest('.pc'); })()"""))
    ok("%s: 盤のスイッチは、ほぼ透明（0.004。目に見えない）・支援技術には見せない・switch 属性つき" % label, ch.eval("""(() => { const s = document.querySelector('input.hx-board');
        return !!s && parseFloat(getComputedStyle(s).opacity) > 0 && parseFloat(getComputedStyle(s).opacity) <= 0.005 && s.getAttribute('aria-hidden') === 'true' && s.hasAttribute('switch') && s.type === 'checkbox'; })()"""))
    ok("%s: 盤のスイッチは、あるが、ふだんは、さわれない（キャンバスが、盤の上の操作を受ける）" % label, ch.eval("""(() => { const b = document.querySelector('input.hx-board'); if (!b) return false; const p = __app.scene.slotToScreen(2, 0.4); const el = document.elementFromPoint(p.x, p.y);
        return getComputedStyle(b).pointerEvents === 'none' && el === document.querySelector('#gl') && !b.classList.contains('on'); })()"""))
    # --- 駒を指でさわる: 選ばれる + スイッチが切りかわる（= 触覚）+ 盤のスイッチが、さわれるようになる
    v7 = cid(ch, "Ⅴ7")
    x, y = card_xy(ch, v7)
    ch.tap(x, y); time.sleep(0.4)
    check("%s: 駒をタップ → 選ばれる（これまでどおり）" % label, ch.eval("[__app.input.armed, __app.game.board.every((v) => v === null)]"), [v7, True])
    st = hx(ch)
    check("%s: 駒を選んだだけでは、スイッチは切りかわらない（駒にスイッチはない）" % label, [st["card"], st["board"]], [0, 0])
    ok("%s: 駒を選んだので、盤のスイッチが、さわれる" % label, st["active"] and ch.eval("""(() => { const p = __app.scene.slotToScreen(2, 0.4); const el = document.elementFromPoint(p.x, p.y); return el && el.classList.contains('hx-board'); })()"""))
    # --- 盤をタップ: 置かれる + スイッチが切りかわる
    sx, sy = ch.eval("(() => { const p = __app.scene.slotToScreen(2, 0.4); return [p.x, p.y]; })()")
    ch.tap(sx, sy); time.sleep(0.5)
    check("%s: 盤をタップ → 3番に置かれる・選びは、おわる" % label, ch.eval("[__app.game.board[2], __app.input.armed]"), [v7, None])
    check("%s: 盤のスイッチが、1回、切りかわった（置いた指が、さわった = 触覚）" % label, [hx(ch)["card"], hx(ch)["board"]], [0, 1])
    time.sleep(0.5)
    ok("%s: 置いたあと、盤のスイッチは、さわれなくなる（ふだんの操作にもどる）" % label, not hx(ch)["active"] and ch.eval("""(() => { const p = __app.scene.slotToScreen(5, 0.4); return document.elementFromPoint(p.x, p.y) === document.querySelector('#gl'); })()"""))
    # --- 同じ駒をもう一度さわると、選びが、はずれる
    ch.eval("__app.game.clear()"); time.sleep(0.2)
    ch.tap(x, y); time.sleep(0.4)
    ch.tap(x, y); time.sleep(0.4)
    check("%s: 同じ駒を2回タップ → 選びが、はずれる" % label, ch.eval("__app.input.armed"), None)
    # --- ダブルタップ: 盤の次の場所に置く
    ch.eval("__app.game.clear(); __app.input.cancel()"); time.sleep(0.3)
    for name in ("Ⅰ", "Ⅵm"):
        px, py = card_xy(ch, cid(ch, name))
        ch.tap(px, py); time.sleep(0.08); ch.tap(px, py); time.sleep(0.45)
    check("%s: ダブルタップ → 1番・2番に、順に置かれる" % label, ch.eval("JSON.stringify(__app.game.board.slice(0, 3))"), json.dumps([cid(ch, "Ⅰ"), cid(ch, "Ⅵm"), None]).replace(" ", ""))
    # --- 上へなぞって持ち上げて置く（なぞる指は、クリックにならないので、スイッチは、切りかわらない）。縦持ちだけ（横持ちは、盤が斜め上にあって、ブラウザが、横のスクロールに取る。これまでの設計）
    if ch.eval("window.innerHeight > window.innerWidth"):
        ch.eval("__app.game.clear(); __app.input.cancel()"); time.sleep(0.3)
        before = hx(ch)
        px, py = card_xy(ch, cid(ch, "Ⅳ"))
        ch.touch_drag(px, py, sx, sy, steps=14); time.sleep(0.6)
        check("%s: なぞって、盤まで持ち上げて離す → 置ける" % label, ch.eval("__app.game.board[2]"), cid(ch, "Ⅳ"))
        check("%s: なぞる操作では、スイッチは、切りかわらない" % label, [hx(ch)["card"], hx(ch)["board"]], [before["card"], before["board"]])
    # --- 横になぞると、トレイが動く（駒は選ばれない）
    ch.eval("document.querySelector('#tray').scrollLeft = 0; __app.input.cancel()"); time.sleep(0.2)
    px, py = center(ch, '#tray .pc[data-id="%d"]' % cid(ch, "Ⅰ"))
    sl0 = ch.eval("document.querySelector('#tray').scrollLeft")
    ch.touch_drag(px + 120, py, px - 160, py, steps=14); time.sleep(0.6)
    check("%s: 横になぞる → トレイが動く・駒は選ばれない" % label, ch.eval("[document.querySelector('#tray').scrollLeft > %d + 40, __app.input.armed]" % sl0), [True, None])
    # --- 長押し: メニュー
    ch.eval("__app.game.clear(); __app.input.cancel()"); time.sleep(0.2)
    px, py = card_xy(ch, cid(ch, "Ⅴ7"))
    ch.touch_event("touchStart", [(px, py)]); time.sleep(0.75); ch.touch_event("touchEnd", []); time.sleep(0.4)
    check("%s: 長押し → メニューが出る・駒は選ばれない" % label, ch.eval("[!document.querySelector('#chordmenu').classList.contains('hidden'), __app.input.armed]"), [True, None])
    ch.eval("__app.chordMenu.close()"); time.sleep(0.2)
    # --- 音量のメニュー: 「ここをさわる」（指で直接さわる）
    ch.eval("document.querySelector('#btn-sound').scrollIntoView({ inline: 'center', block: 'nearest' })"); time.sleep(0.3)
    ch.tap(*center(ch, '#btn-sound')); time.sleep(0.6)
    ok("%s: 音量のメニューに、「振動」の行・「ここをさわる」（スイッチつき）が出る" % label, ch.eval("""(() => { const p = document.querySelector('#vm-haptics-test'); return !!p && p.classList.contains('vm-hx-pad') && !!p.querySelector('input.hx-sw') && p.textContent.includes('ここをさわる'); })()"""))
    ch.eval("document.querySelector('#vm-haptics-test').scrollIntoView({ block: 'center' })"); time.sleep(0.3)
    px, py = center(ch, '#vm-haptics-test')
    p0 = hx(ch)["pad"]
    ch.tap(px, py); time.sleep(0.3)
    check("%s: 「ここをさわる」を指でさわる → スイッチが切りかわる" % label, hx(ch)["pad"], p0 + 1)
    # --- 設定の「振動」を OFF → スイッチは、すべて消える（うまく動かないときの、逃げ道）
    ch.eval("document.querySelector('#vm-haptics').scrollIntoView({ block: 'center' })"); time.sleep(0.3)
    ch.tap(*center(ch, '#vm-haptics')); time.sleep(0.4)
    ok("%s: 「振動」OFF → スイッチは、すべて、見えなくなる（hx-off）" % label, ch.eval("document.body.classList.contains('hx-off') && [...document.querySelectorAll('.hx-sw')].every((s) => getComputedStyle(s).display === 'none')"))
    ch.eval("document.querySelector('#vm-haptics').scrollIntoView({ block: 'center' })"); time.sleep(0.3)
    ch.tap(*center(ch, '#vm-haptics')); time.sleep(0.4)
    ok("%s: 「振動」ON → もどる" % label, ch.eval("!document.body.classList.contains('hx-off') && document.querySelectorAll('.hx-sw').length > 0 && [...document.querySelectorAll('.hx-sw')].every((s) => getComputedStyle(s).display !== 'none')"))
    # --- 駒を作りなおしても（ステージを変えても）、スイッチは、ある
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't01'), 'tutorial')"); time.sleep(0.9)
    n_cards = ch.eval("document.querySelectorAll('#tray .pc').length")
    check("%s: チュートリアルの駒にも、スイッチは置かない" % label, [ch.eval("document.querySelectorAll('#tray .pc > input.hx-sw').length"), n_cards > 3], [0, True])
    ok("%s: 横にはみ出さない" % label, ch.eval("document.documentElement.scrollWidth <= window.innerWidth + 1"))


def scenario_no_switch(ch, port, label, query="", want_mode=None, ios=False):
    if ios:
        hide_vibrate(ch)
    open_game(ch, port, audio=False, query=query)
    start_free(ch)
    check("%s: スイッチは、置かない（駒・盤）" % label, ch.eval("[document.querySelectorAll('.hx-sw').length, !!__app.iosLayer]"), [0, False])
    if want_mode is not None:
        check("%s: 振動の仕組み" % label, ch.eval("__app.haptics.mode"), want_mode)


# ---------------------------------------------------------------- ② ヒントは、はじめから ON
def scenario_hints(ch, port):
    ch.open("http://127.0.0.1:%d/index.html?slides=0&tour=0" % port, auto_query=False)                 # hints= を付けない: 本物の、はじめの状態
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("localStorage.removeItem('chordlines.v1')")
    ch.open("http://127.0.0.1:%d/index.html?slides=0&tour=0" % port, auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    start_free(ch)
    check("ヒント: はじめから ON（フリープレイ）・上のボタンも ON", ch.eval("[__app.game.hintsOn, document.querySelector('#hint-state').textContent]"), [True, "ON"])
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't01'), 'tutorial')"); time.sleep(0.9)
    check("ヒント: チュートリアルは、OFF から（2026-12-02 のご指定。ほかのモードは、ON）", ch.eval("[__app.game.hintsOn, document.querySelector('#hint-state').textContent]"), [False, "OFF"])
    click(ch, *center(ch, '#btn-hint')); time.sleep(0.4)
    check("ヒント: チュートリアルで ON にしても、好み（ほかのモードの、はじめの状態）は、変わらない・保存も、変わらない", ch.eval("[__app.game.hintsOn, __app.hintsPref, __app.save.hints]"), [True, True, True])
    click(ch, *center(ch, '#btn-hint')); time.sleep(0.3)
    check("ヒント: チュートリアルで OFF にしても、好みは、変わらない（フリープレイは、ON のまま）", ch.eval("[__app.game.hintsOn, __app.hintsPref, __app.save.hints]"), [False, True, True])
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't00'), 'tutorial')"); time.sleep(0.7)
    check("ヒント: 最初のステージ（技の判定なし）では、候補は出ない", ch.eval("[__app.game.hintsOn, __app.game.suggestions]"), [False, None])
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.6)
    ch.eval("__app.game.place(0, __app.table.byName('Ⅳ').id)"); time.sleep(0.5)
    ok("ヒント: 駒を1つ置くと、次の候補の札（3Dの透けた札）が出る", ch.eval("__app.scene.ghosts.length") > 0)
    click(ch, *center(ch, '#btn-hint')); time.sleep(0.4)
    check("ヒント: 上の「ヒント」を押すと、OFF（候補は、消える）", ch.eval("[__app.game.hintsOn, __app.scene.ghosts.length]"), [False, 0])
    ch.open("http://127.0.0.1:%d/index.html?slides=0&tour=0" % port, auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    start_free(ch)
    check("ヒント: OFF にした好みは、読み込み直しても、残る", ch.eval("[__app.game.hintsOn, __app.save.hints]"), [False, False])
    click(ch, *center(ch, '#btn-hint')); time.sleep(0.4)
    check("ヒント: もういちど押すと ON にもどり、その好みも、保存される", ch.eval("[__app.game.hintsOn, JSON.parse(localStorage.getItem('chordlines.v1')).hints]"), [True, True])
    ch.open("http://127.0.0.1:%d/index.html?slides=0&hints=0&tour=0" % port, auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    start_free(ch)
    check("ヒント: ?hints=0 なら、OFF から始まる（テスト用）。好みは、書きかえない", ch.eval("[__app.game.hintsOn, __app.save.hints]"), [False, True])


# ---------------------------------------------------------------- ③ スライド: クリアずみでも出る・スマホはポップアップ
def scenario_slides(ch, port, label, phone):
    open_game(ch, port, audio=False, query="?slides=1")
    ch.eval("__app.save.cleared.t02 = true; __app.save.cleared.t01 = true")
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't02'), 'tutorial')"); time.sleep(1.0)
    check("%s: クリアずみの t02 でも、始まりに、説明が開く（状態 slides）" % label, ch.eval("[__app.state, __app.slides.isOpen, document.querySelector('.sl-card').dataset.stage]"), ["slides", True, "t02"])
    r = jeval(ch, "(() => { const c = document.querySelector('.sl-card').getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height, W: window.innerWidth, H: window.innerHeight }; })()")
    if phone:
        ok("%s: スマホでも、全面ではなく、ポップアップ（左右に、すきまがある・うしろの画面が見える）" % label, r["x"] >= 4 and r["x"] + r["w"] <= r["W"] - 4 and r["w"] < r["W"], r)
        ok("%s: 縦にも、画面の中におさまる（上下にすきま）" % label, r["y"] >= 4 and r["y"] + r["h"] <= r["H"] - 4, r)
        bg = ch.eval("getComputedStyle(document.querySelector('#slides')).backgroundColor")
        ok("%s: うしろは、すきとおった暗い背景（alpha が 1 より小さい）" % label, bg.startswith("rgba(") and float(bg.split(",")[-1].strip(" )")) < 1, bg)
        el = ch.eval("(() => { const e = document.elementFromPoint(3, window.innerHeight / 2); return e && e.id; })()")
        check("%s: カードの外（端）を押すと、背景（#slides）。うしろの画面は、押せない" % label, el, "slides")
    else:
        ok("%s: パソコンは、これまでどおり、まん中のポップアップ" % label, r["x"] > 100 and r["w"] < r["W"] - 200, r)
    ok("%s: 「つぎへ ▶」が、画面の中" % label, jeval(ch, "(() => { const b = document.querySelector('#sl-next').getBoundingClientRect(); return b.bottom <= window.innerHeight && b.right <= window.innerWidth && b.top >= 0; })()"))
    # --- 2枚目: 用語の青い下線・※
    ch.eval("__app.slides.go(1)"); time.sleep(0.4)
    terms = jeval(ch, "[...document.querySelectorAll('.sl-text .gl-term')].map((b) => [b.dataset.gl, b.textContent])")
    check("%s: 2枚目の青い下線の用語（ルート・完全4度・完全5度・弱進行）" % label, [t[0] for t in terms], ["root", "p4", "p5", "weak"])
    ok("%s: 用語は、青（--link）で下線つき" % label, ch.eval("""(() => { const b = document.querySelector('.sl-text .gl-term'); const cs = getComputedStyle(b); const p = document.createElement('i'); p.style.color = 'var(--link)'; document.body.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return cs.color === c && cs.textDecorationLine.includes('underline'); })()"""))
    ok("%s: ※の説明が、2つ（完全4度・完全5度）出る" % label, ch.eval("[...document.querySelectorAll('.sl-notes-ref li')].map((l) => l.textContent).join('|')").count("※") == 2)
    # --- 用語をタップ → ポップアップ。どこかをタップで消える（うしろの「つぎへ」は、押されない）
    tx, ty = jeval(ch, "(() => { const r = document.querySelectorAll('.sl-text .gl-term')[1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    if phone:
        ch.tap(tx, ty)
    else:
        click(ch, tx, ty)
    time.sleep(0.5)
    check("%s: 用語（完全4度）を押す → 説明のポップアップ" % label, ch.eval("[__app.glossary.isOpen, __app.glossary.id, document.querySelector('.gl-pop .gl-name').textContent.startsWith('完全4度')]"), [True, "p4", True])
    pr = jeval(ch, "(() => { const r = document.querySelector('.gl-pop').getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom, window.innerWidth, window.innerHeight]; })()")
    ok("%s: ポップアップは、画面の中" % label, pr[0] >= 0 and pr[1] >= 0 and pr[2] <= pr[4] and pr[3] <= pr[5], pr)
    ok("%s: 説明に、C から数えた例（C から F・半音5つぶん。英語の音名）がある" % label, "C から F" in ch.eval("document.querySelector('.gl-pop .gl-short').textContent") and "半音5つ" in ch.eval("document.querySelector('.gl-pop .gl-short').textContent"))
    nx, ny = center(ch, '#sl-next')
    if phone:
        ch.tap(nx, ny)
    else:
        click(ch, nx, ny)
    time.sleep(0.5)
    check("%s: 「つぎへ」の位置を押す → ポップアップが閉じるだけ（スライドは、進まない）" % label, ch.eval("[__app.glossary.isOpen, __app.slides.index, document.body.classList.contains('gl-open')]"), [False, 1, False])
    if phone:
        ch.tap(nx, ny)
    else:
        click(ch, nx, ny)
    time.sleep(0.4)
    check("%s: もう一度押すと、ふつうに、つぎへ" % label, ch.eval("__app.slides.index"), 2)
    if not phone:
        # --- Esc: ポップアップだけ閉じる（スライドは、開いたまま）
        ch.eval("__app.slides.go(1)"); time.sleep(0.3)
        tx, ty = jeval(ch, "(() => { const r = document.querySelectorAll('.sl-text .gl-term')[0].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
        click(ch, tx, ty); time.sleep(0.4)
        ch.key("Escape"); time.sleep(0.3)
        check("%s: Esc → ポップアップだけ閉じる（スライドは、開いたまま）" % label, ch.eval("[__app.glossary.isOpen, __app.slides.isOpen]"), [False, True])
        click(ch, tx, ty); time.sleep(0.4)
        ch.key("ArrowRight"); time.sleep(0.3)
        check("%s: ポップアップが開いているとき、→ キーは、ポップアップを閉じるだけ（スライドは、進まない）" % label, ch.eval("[__app.glossary.isOpen, __app.slides.index]"), [False, 1])
    # --- 閉じたあと、ふつうに遊べる
    ch.eval("__app.slides.close()"); time.sleep(0.4)
    check("%s: 閉じると、遊ぶ画面にもどる（状態 play）" % label, ch.eval("[__app.state, __app.glossary.isOpen]"), ["play", False])
    # --- ステージを選び直しても、また、開く（クリアずみのまま）
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't01'), 'tutorial')"); time.sleep(1.0)
    check("%s: クリアずみの t01 でも、また、開く" % label, ch.eval("[__app.state, document.querySelector('.sl-card').dataset.stage]"), ["slides", "t01"])
    ch.eval("__app.slides.close()"); time.sleep(0.3)
    # --- 全スライドで、用語の文字は、つながったまま・※は、用語集にある
    r = jeval(ch, "(() => { const bad = []; for (const st of __stages.filter((s) => /^t\\d+$/.test(s.id))) { __app.slides.open(st, { index: 0 }); const n = __app.slides.count; for (let i = 0; i < n; i++) { __app.slides.go(i); const el = document.querySelector('.sl-text'); const src = __app.slides.slidesOf(st)[i].text; if (el.textContent !== src) bad.push([st.id, i]); const c = document.querySelector('.sl-card').getBoundingClientRect(); if (c.right > window.innerWidth + 1 || c.bottom > window.innerHeight + 1 || c.left < -1 || c.top < -1) bad.push([st.id, i, 'はみ出し']); } __app.slides.close(); } return bad; })()")
    check("%s: 全ステージ・全スライド: 文字は、用語に分けても、もとの文と同じ・カードは画面の中" % label, r, [])


# ---------------------------------------------------------------- ⑤ 弱進行
def scenario_weak(ch, port):
    open_game(ch, port, audio=False)
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't02'), 'tutorial')"); time.sleep(0.9)
    check("弱進行（チュートリアル）: 手順は、2つだけ（1番に Ⅳ・2番に Ⅰ）・Ⅱm は、駒にない", ch.eval("[[...document.querySelectorAll('#guide-body .steps .step')].map((e) => e.querySelector(':scope > span:last-child').textContent.replace(/^\\d+/, '')), !!document.querySelector('#tray .pc[data-id=\"%d\"]')]" % cid(ch, "Ⅱm")), [["番に「Ⅳ」を置こう", "番に「Ⅰ」を置こう"], False])
    ch.eval("__app.game.place(0, __app.table.byName('Ⅳ').id)"); time.sleep(0.3)
    ch.eval("__app.game.place(1, __app.table.byName('Ⅰ').id)"); time.sleep(0.8)
    check("弱進行（チュートリアル）: Ⅳ → Ⅰ だけで、クリア（Ⅰ のあとの Ⅱm は、いらない）", ch.eval("__app.game.cleared"), True)
    ks = ch.eval("JSON.stringify(__app.game.analysis.instances.map((i) => i.id + (i.overlay ? '(重ね)' : '')))")
    check("弱進行: Ⅳ → Ⅰ（いちばん最後）= プラガル終止 + 重ねた弱進行（2つの技）", json.loads(ks), ["plagal", "weak(重ね)"])
    ch.eval("document.querySelector('#result') && 0")
    time.sleep(0.2)


# ---------------------------------------------------------------- ④ 用語の青い下線: 全部の出現・全モードの全画面（2026-12-02 のご回答）
def scenario_terms_everywhere(ch, port):
    open_game(ch, port, audio=False)
    def terms(sel):
        return ch.eval("document.querySelectorAll(%r).length" % (sel + " .gl-term"))
    # --- フリープレイのガイド（操作の説明）
    ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.9)
    ok("フリープレイ: 左のガイドの文にも、用語の青い下線がある（ループなど）", terms('#guide-body') >= 1, terms('#guide-body'))
    # --- 理由の欄（技の説明）: 用語の青い下線 → クリックで説明
    ch.eval("(() => { const t = __app.table, g = __app.game; g.place(1, t.byName('Ⅳ').id); g.place(2, t.byName('Ⅴ7').id); g.place(3, t.byName('Ⅰ').id); return true; })()")
    time.sleep(1.0)
    ok("理由の欄（Ⅴ-Ⅰ終止の説明）にも、用語の青い下線がある（終止・正格終止・フレーズ）", terms('#why-text') >= 2, terms('#why-text'))
    ch.eval("__app.scorefx.clear()"); time.sleep(0.2)
    ch.eval("document.querySelector('#why').scrollIntoView({ block: 'center' })"); time.sleep(0.3)          # 技の一覧が長いと、「理由」の欄は、右の列の、下にある。見える所までスクロールして、さわる
    x, y = center(ch, '#why-text .gl-term')
    click(ch, x, y); time.sleep(0.4)
    check("理由の欄の用語を押す → 説明のポップアップ（右の欄の中でも、押せる）", ch.eval("[__app.glossary.isOpen, !!document.querySelector('.gl-pop .gl-short')]"), [True, True])
    click(ch, 640, 300); time.sleep(0.3)
    check("どこかを押すと、閉じる", ch.eval("__app.glossary.isOpen"), False)
    # --- 強進行も、重ねて数える（Ⅴ7 → Ⅰ = Ⅴ-Ⅰ終止 + 強進行）。右の技の一覧にも、2行出る
    check("Ⅳ → Ⅴ7 → Ⅰ: 右の「技」の一覧に、Ⅴ-Ⅰ終止と、ドミナントモーション（強進行）の、2行", ch.eval("JSON.stringify((() => { const t = [...document.querySelectorAll('#trick-list li.clickable')].map((li) => li.textContent); return [t.length, /Ⅴ-Ⅰ終止/.test(t[0]), /ドミナントモーション/.test(t[1]), /強進行/.test(t[1])]; })())"), "[2,true,true,true]")
    ch.eval("__app.game.clear()"); time.sleep(0.3)
    # --- チュートリアル: 目標の文（上の帯）・結果の画面の文
    ch.eval("__app.startStage(__stages.find((s) => s.id === 't02'), 'tutorial')"); time.sleep(0.9)
    ok("チュートリアル（t02）: 上の目標の文の『弱進行』が、青い下線", terms('#goal-text') >= 1, terms('#goal-text'))
    x, y = center(ch, '#goal-text .gl-term')
    click(ch, x, y); time.sleep(0.4)
    check("目標の文の用語を押す → 説明（弱進行）", ch.eval("[__app.glossary.isOpen, __app.glossary.id]"), [True, "weak"])
    click(ch, 640, 300); time.sleep(0.3)
    ch.eval("__app.clearDelayOverride = 200")
    ch.eval("__app.game.place(0, __app.table.byName('Ⅳ').id)"); time.sleep(0.2)
    ch.eval("__app.game.place(1, __app.table.byName('Ⅰ').id)")
    try:
        ch.wait_for("!document.querySelector('#result').classList.contains('hidden')", timeout=15)
    except TimeoutError:
        pass
    time.sleep(0.4)
    ok("クリアの画面の文（アーメン終止・変格終止など）にも、用語の青い下線", terms('#result-body') >= 1, terms('#result-body'))
    ch.eval("__app.showTitle()"); time.sleep(0.5)
    # --- チャレンジステージ: 説明・条件の文
    ch.eval("__app.startStage(__trials[0], 'trial')"); time.sleep(0.9)
    ok("チャレンジステージ: 説明の文にも、用語の青い下線がある（ドミナントモーション・強進行など）", terms('#guide-body') >= 1, terms('#guide-body'))
    ch.eval("__app.showTitle()"); time.sleep(0.5)
    # --- メロディのステージ: 説明・ポイント（テンション・アヴォイドなど）
    ch.eval("__app.startStage(__melodies[1], 'melody')"); time.sleep(1.0)
    ok("メロディのステージ: 説明・ポイントにも、用語の青い下線がある（テンション・アヴォイドなど）", terms('#guide-body') >= 2, terms('#guide-body'))
    ch.eval("__app.showTitle()"); time.sleep(0.5)
    # --- 使い方・技の詳細
    ch.eval("__app.howto.open(1)"); time.sleep(0.4)
    ok("使い方の画面（2ページ目 = コードの名前の読み方）にも、用語の青い下線がある", terms('.ht-card') >= 2, terms('.ht-card'))
    ch.eval("__app.howto.close()"); time.sleep(0.3)
    check("ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")



def main():
    if not chrome_available():
        print("（第17弾の画面のテストは、Chrome が見つからないので省略）")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=IPHONE) as ch:
            scenario_iphone(ch, port, "iPhone・縦")
        with ChromeSession(width=844, height=390, mobile=True, dpr=2, touch=True, ua=IPHONE) as ch:
            scenario_iphone(ch, port, "iPhone・横")
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=ANDROID) as ch:
            scenario_no_switch(ch, port, "Android", want_mode="vibrate")
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=IPHONE) as ch:
            scenario_no_switch(ch, port, "iPhone（?haptics=0）", query="?haptics=0", want_mode=None, ios=True)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_no_switch(ch, port, "パソコン", want_mode=None)
            scenario_hints(ch, port)
            scenario_weak(ch, port)
            scenario_terms_everywhere(ch, port)
            scenario_slides(ch, port, "パソコン", phone=False)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=IPHONE) as ch:
            scenario_slides(ch, port, "iPhone・縦", phone=True)
        with ChromeSession(width=844, height=390, mobile=True, dpr=2, touch=True, ua=IPHONE) as ch:
            scenario_slides(ch, port, "iPhone・横", phone=True)
        with ChromeSession(width=375, height=667, mobile=True, dpr=2, touch=True, ua=ANDROID) as ch:
            scenario_slides(ch, port, "小さいスマホ", phone=True)
    finally:
        srv.shutdown()
    print("test_round19_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
