#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第48弾（2026-12-30。ふだんの遊び〔調査ではない範囲〕の総点検）で直したことを、本物の Chrome・マウス・指で確かめる。
  ① 作りかけの盤がなくならない: 「全部消す」のあとの「元に戻す」・前回のフリープレイの盤を「盤に出す」（分けたマスも）・プリセットを重ねて置いたあとの「元に戻す」
  ② スマホ: フリープレイで駒を長く押すと、名前と読み方のメニューが出る。そのまま指を動かすと、メニューが閉じて駒が持ち上がる。ほかのモードでは、名前と読み方だけ。調査では出ない
  ③ コードの読み方: 駒の説明（マウスを乗せたとき）・右クリックのメニュー・使い方
  ④ 使い方の「遊び方」のページ: タイトルから開いたときは、箱を押すと始まる。遊んでいる途中に開いたときは、押せる形にしない
  ⑤ MENU: フリープレイに「やり直す」を出さない（やり直すステージがない）・タイムアタックは「はじめからやり直す」
  ⑥ タイムアタック: 「自己ベスト更新」は、前の記録をこえたときだけ
  ⑦ 「全ステージを開く」は、押すと「順番に開く形に戻す」に変わる
  ⑧ 調査のリンクは、固定した版（s1230/）へ移る（番号・合言葉は、そのまま渡る）
  ⑨ 結果の画面: ボタンが1行・同じ技の説明は1回・星の条件は ★☆・次の星の点。始まりの通知と「ベスト 0」は出さない
  ⑩ メロディのステージ: シークバーを出さない（帯を押すと、そこから聴ける）・候補の札が帯にかくれない・何番の何がぶつかるかを知らせる・スタンプと通知が盤をかくさない・理由は1音1行
  ⑪ 点の理由の札は、技がのびたとき1行・点のない講評は通知しない・ヒントは条件をこわさない・コードを作る画面（黄色は1つ・下の行の場所・作った駒が見える）
  ⑫ コードを作る画面: 保存しないで閉じると「続きを作る」が出て、音も名前も戻る。窓の中で押して外で離しても（名前の文字を選ぶ・駒を外へ出す・範囲を選ぶ）、窓は閉じない
  ⑭ 入力欄: 案内の文（何を入れるか）が、欄に入りきる（プリセット・メロディの画面・自作コード・遊びの記録の始まり）
  ⑬ パソコン: ⌘M・⌘H・⌘P など、パソコンの操作のキーで、ミュート・ヒント・プリセットが動かない。マウスのホイールで、下の駒の列が横に動く
実行:  python3 tools/host_tests/test_round48_ui.py [board|hold|read|modes|menu|best|frozen|result|melody|score|leave|keys|fields]
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, drag, slot_xy  # noqa: E402

PHONE = dict(mobile=True, touch=True, dpr=2)
SIZES = {"Mac": dict(width=1440, height=757), "スマホ縦": dict(width=390, height=664, **PHONE), "小さいスマホ": dict(width=375, height=553, **PHONE), "スマホ横": dict(width=844, height=390, **PHONE)}
fails = 0
checks = 0
PORT = 0
LOCK = threading.Lock()


def ok(name, cond, info=""):
    global fails, checks
    with LOCK:
        checks += 1
        if not cond:
            fails += 1
            print("FAIL %s %s" % (name, str(info)[:900]))


def check(name, got, want):
    ok(name, got == want, "got %r want %r" % (got, want))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(ch, expr, sec=8.0):
    end = time.time() + sec
    while time.time() < end:
        if ch.eval("!!(%s)" % expr):
            return True
        time.sleep(0.04)
    return False


def press(ch, sel, touch=False):
    ch.eval("(() => { const e = document.querySelector(%s); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()" % json.dumps(sel))
    time.sleep(0.1)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    (ch.tap if touch else lambda x, y: click(ch, x, y))(c[0], c[1])
    time.sleep(0.15)


def load(ch, q=""):
    ch.open("http://127.0.0.1:%d/index.html%s" % (PORT, q))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(true).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=60)


def play(ch, mode="free", stage="__free()"):
    ch.eval("__app.startStage(%s, '%s'); true" % (stage, mode))
    until(ch, "__app.state === 'play'")
    time.sleep(0.8)


def names(ch):
    return jeval(ch, "__app.game.board.map((x) => (x === null ? null : __app.table.byId(x).name))")


def halves(ch):
    return jeval(ch, "__app.game.split.map((x) => (x === null || x === undefined ? null : __app.table.byId(x).name))")


def put(ch, **slots):
    for k, n in slots.items():
        ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (int(k[1:]), json.dumps(n)))
        time.sleep(0.06)


def toast(ch):
    return jeval(ch, "[...document.querySelectorAll('.toast.has-action')].map((e) => [e.querySelector('span').textContent, e.querySelector('button').textContent])")


TOAST = ".toast.has-action:last-child button"
CARD = "'#tray .pc[data-id=\"' + __app.table.byName(%s).id + '\"]'"


def card(ch, name):
    """下の駒のカードを、見える所まで動かして、その場所を指す文字（セレクター）を返す"""
    sel = ch.eval(CARD % json.dumps(name))
    ch.eval("document.querySelector(%s).scrollIntoView({ block: 'nearest', inline: 'center' }); true" % json.dumps(sel))
    time.sleep(0.25)
    return sel


# ---------------------------------------------------------------- ① 盤がなくならない
def s_board(size):
    touch = "スマホ" in size
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch)
        check("① %s: 初めてのフリープレイでは、前回の盤の知らせは出ない" % size, toast(ch), [])
        put(ch, s0="Ⅱm7")
        press(ch, "#btn-clear", touch)
        check("① %s: 駒が1つだけのときは、「元に戻す」を出さない（置き直すほうが早い）" % size, [names(ch), toast(ch)], [[None] * 8, []])
        put(ch, s0="Ⅱm7", s1="Ⅴ7", s2="ⅠM7")
        put(ch, s3="Ⅵm7")
        ch.eval("__app.game.placeAt(3, 'R', __app.table.byName('Ⅵ7').id); true")
        time.sleep(0.3)
        before = [names(ch), halves(ch)]
        ok("① %s: 準備: 4番のマスが、前半と後半に分かれている" % size, before[1][3] is not None, before)
        press(ch, "#btn-clear", touch)
        check("① %s: 「全部消す」で盤が空になり、「元に戻す」が出る" % size, [names(ch), toast(ch)], [[None] * 8, [["盤を空にしました", "元に戻す"]]])
        r = jeval(ch, "(() => { const b = document.querySelector('%s').getBoundingClientRect(), t = document.querySelector('.toast.has-action').getBoundingClientRect(); return [b.height, b.width, t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight, document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2).closest('button') === document.querySelector('%s')]; })()" % (TOAST, TOAST))
        ok("① %s: 知らせのボタンは、画面の中にあって、ほかの部品にかくれず、押せる大きさ" % size, r[0] >= (28 if touch else 20) and r[1] >= 40 and r[2] and r[3], r)
        press(ch, TOAST, touch)
        time.sleep(0.3)
        check("① %s: 「元に戻す」で、分けたマスも、そのままもどる・知らせは消える" % size, [[names(ch), halves(ch)], toast(ch)], [before, []])
        # 前回の盤
        ch.eval("__app.showTitle(); true")
        until(ch, "__app.state === 'title'")
        time.sleep(0.3)
        play(ch)
        check("① %s: フリープレイを始めなおすと、盤は空・「前回の盤が残っています」が出る" % size, [names(ch), toast(ch)], [[None] * 8, [["前回の盤が残っています", "盤に出す"]]])
        press(ch, TOAST, touch)
        time.sleep(0.3)
        check("① %s: 「盤に出す」で、前回の盤（分けたマスも）が出る" % size, [names(ch), halves(ch)], before)
        ch.eval("__app.game.place(5, __app.table.byName('Ⅳ').id); true")
        time.sleep(0.2)
        load(ch)
        play(ch)
        check("① %s: ページを開き直しても残っている（最後にさわった盤）" % size, toast(ch), [["前回の盤が残っています", "盤に出す"]])
        press(ch, TOAST, touch)
        time.sleep(0.3)
        check("① %s: 開き直したあとの「盤に出す」" % size, [names(ch)[:6], halves(ch)[3]], [before[0][:4] + [None, "Ⅳ"], before[1][3]])
        # プリセットを重ねて置く
        b2 = [names(ch), halves(ch)]
        ch.eval("__app.save.presets = [{ id: 'p1', name: 'テスト', chords: ['Ⅰ', 'Ⅳ'], at: 0 }]; true")
        ch.eval("__app.presetMenu.onApply(__app.save.presets[0], 0); true")
        time.sleep(0.3)
        t = toast(ch)
        ok("① %s: 並べてある所にプリセットを置くと、「元に戻す」が出る" % size, len(t) == 1 and t[0][1] == "元に戻す" and names(ch)[:2] == ["Ⅰ", "Ⅳ"], [t, names(ch)])
        press(ch, TOAST, touch)
        time.sleep(0.3)
        check("① %s: 「元に戻す」で、プリセットを置く前の盤にもどる" % size, [names(ch), halves(ch)], b2)
        # ほかのモードに移ったあとは、もどさない
        press(ch, "#btn-clear", touch)
        ch.eval("window.__btn = document.querySelector('%s'); true" % TOAST)
        play(ch, "challenge", "__challenge()")
        ch.eval("__btn && __btn.click(); true")
        check("① %s: 別のモードに移ったあとに押しても、盤を書きかえない" % size, names(ch), [None] * 8)
        # 進み具合のリセットで消える
        play(ch)
        put(ch, s0="Ⅱm7", s1="Ⅴ7")
        ok("① %s: 覚えている盤は、保存の中にある" % size, jeval(ch, "__app.save.freeBoard && __app.save.freeBoard.chords.slice(0, 2)") == ["Ⅱm7", "Ⅴ7"])
        ch.eval("window.confirm = () => true; document.querySelector('#btn-reset').click(); true")
        time.sleep(0.3)
        check("① %s: 「進み具合をリセット」で、前回の盤も消える" % size, jeval(ch, "__app.save.freeBoard || null"), None)
        check("① %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ② 長押し
def s_hold(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch)
        menu = lambda: jeval(ch, "(() => { const m = document.querySelector('#chordmenu'); return m.classList.contains('hidden') ? null : { t: m.querySelector('.cm-title').textContent, n: m.querySelectorAll('.cm-item').length }; })()")          # noqa: E731
        x, y = center(ch, card(ch, "Ⅴ7"))
        ch.touch_event("touchStart", [(x, y)])
        time.sleep(0.75)
        m = menu()
        ok("② %s: フリープレイで長く押すと、名前と読み方・自作コードを作る、のメニューが出る" % size, m and "Ⅴ7（G7）" in m["t"] and "ご セブンス（ジー セブンス）" in m["t"] and m["n"] == 1, m)
        r = jeval(ch, "(() => { const b = document.querySelector('#chordmenu').getBoundingClientRect(); return [b.left >= 0, b.right <= innerWidth, b.top >= 0, b.bottom <= innerHeight]; })()")
        check("② %s: メニューは、画面の中" % size, r, [True] * 4)
        ch.touch_event("touchMove", [(x + 5, y - 4)])
        time.sleep(0.1)
        ok("② %s: 指のふるえでは、消えない" % size, menu() is not None)
        x1, y1 = slot_xy(ch, 1)
        for i in range(1, 13):
            ch.touch_event("touchMove", [(x + (x1 - x) * i / 12, y + (y1 - y) * i / 12)])
            time.sleep(0.015)
        ok("② %s: そのまま動かすと、メニューが閉じる" % size, menu() is None)
        ch.touch_event("touchEnd", [])
        time.sleep(0.4)
        check("② %s: 離した所に、駒が置ける" % size, names(ch)[1], "Ⅴ7")
        x, y = slot_xy(ch, 1)                                                 # 盤の駒も
        ch.touch_event("touchStart", [(x, y)])
        time.sleep(0.75)
        ok("② %s: 盤の駒でも、メニューが出る" % size, menu() is not None)
        ch.touch_event("touchEnd", [])
        time.sleep(0.7)
        ok("② %s: 指を離しても、メニューは残る（中のボタンを押すため）・駒は、そのまま" % size, menu() is not None and names(ch)[1] == "Ⅴ7", [menu(), names(ch)])
        ch.tap(*slot_xy(ch, 6))
        time.sleep(0.4)
        ok("② %s: 外を押すと閉じる（駒は増えない）" % size, menu() is None and names(ch).count(None) == 7, [menu(), names(ch)])
        # チュートリアル: 名前と読み方だけ
        play(ch, "tutorial", "__stages[1]")
        x, y = center(ch, card(ch, "Ⅳ"))
        ch.touch_event("touchStart", [(x, y)])
        time.sleep(0.75)
        m = menu()
        ch.touch_event("touchEnd", [])
        time.sleep(0.3)
        ok("② %s: チュートリアルでは、名前と読み方だけ（ボタンなし）" % size, m and "よん（エフ）" in m["t"] and m["n"] == 0, m)
        check("② %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ③ 読み方
def s_read(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch)
        got = jeval(ch, "['Ⅰ', 'Ⅱm7', 'Ⅶm7-5', '→'].map((n) => { const c = __app.table.byName(n); return c ? document.querySelector('#tray .pc[data-id=\"' + c.id + '\"]').title.split('\\n')[0] : null; })")
        ok("③ %s: 駒にマウスを乗せると、読み方が出る" % size, got[0] == "C（シー）" and "ディー マイナーセブンス" in got[1] and "ビー マイナーセブンス フラットフィフス" in got[2] and "もう一度鳴らします" in got[3], got)
        bad = jeval(ch, "[...document.querySelectorAll('#tray .pc')].filter((e) => !/（.+）|もう一度/.test(e.title.split('\\n')[0])).map((e) => e.title)")
        check("③ %s: 全部の駒に、読み方がある" % size, bad, [])
        x, y = center(ch, card(ch, "Ⅶm7-5"))
        ch.cdp.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "right", "clickCount": 1})
        ch.cdp.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "right", "clickCount": 1})
        time.sleep(0.3)
        t = ch.eval("document.querySelector('#chordmenu .cm-title').textContent")
        ok("③ %s: 右クリックのメニューにも、読み方" % size, "読み方: なな マイナーセブンス フラットフィフス（ビー マイナーセブンス フラットフィフス）" in t, t)
        check("③ %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ④ 使い方の「遊び方」
def s_modes(size):
    touch = "スマホ" in size
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        acts = {"theory": "__app.state === 'theory'", "melody": "__app.state === 'stages'", "trials": "__app.state === 'stages'", "free": "__app.state === 'play' && __app.game.mode === 'free'", "challenge": "__app.state === 'play' && __app.game.mode === 'challenge'"}
        ch.eval("__app.howto.open(__app.howto.pages.length - 1); true")
        time.sleep(0.5)
        got = jeval(ch, "[...document.querySelectorAll('#howto .ht-modes .m')].map((e) => [e.tagName, e.dataset.act])")
        ok("④ %s: タイトルから開いたとき: 箱は、全部押せるボタン" % size, got and all(t == "BUTTON" and a for t, a in got), got)
        menu = jeval(ch, "[...document.querySelectorAll('#title .menu button[data-act]')].map((b) => b.dataset.act)")
        ok("④ %s: 箱の行き先は、全部タイトルのメニューにある" % size, all(a in menu for _, a in got), [got, menu])
        for _, a in got:
            ch.eval("__app.showTitle(); true")
            until(ch, "__app.state === 'title'")
            ch.eval("__app.howto.open(__app.howto.pages.length - 1); true")
            time.sleep(0.4)
            press(ch, "#howto .ht-modes .m[data-act=\"%s\"]" % a, touch)
            time.sleep(0.6)
            ok("④ %s: 「%s」の箱を押すと、使い方が閉じて始まる" % (size, a), jeval(ch, "!__app.howto.isOpen && __app.state !== 'title' && (%s)" % acts.get(a, "true")), jeval(ch, "[__app.state, __app.game.mode]"))
            if ch.eval("__app.theory && __app.theory.isOpen"):
                ch.eval("__app.theory.close(); true")
                time.sleep(0.3)
        play(ch)
        ch.eval("__app.howto.open(__app.howto.pages.length - 1); true")
        time.sleep(0.4)
        got = jeval(ch, "[...document.querySelectorAll('#howto .ht-modes .m')].map((e) => e.tagName)")
        ok("④ %s: 遊んでいる途中に開いたとき: 押せる形にしない（遊びかけがなくなるため）" % size, got and set(got) == {"DIV"}, got)
        check("④ %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑤ MENU・⑦ 全ステージを開く
def s_menu(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        lab = lambda: jeval(ch, "(() => { const b = document.querySelector('#pause [data-act=restart]'); return b.classList.contains('hidden') ? '' : b.textContent; })()")          # noqa: E731
        want = {"free": "", "challenge": "はじめからやり直す", "tutorial": "このステージをやり直す", "trial": "このステージをやり直す", "melody": "このステージをやり直す"}
        for mode, st in (("free", "__free()"), ("challenge", "__challenge()"), ("tutorial", "__stages[1]"), ("trial", "__trials[0]"), ("melody", "__melodies[0]")):
            play(ch, mode, st)
            press(ch, "#btn-menu", "スマホ" in size)
            until(ch, "__app.state === 'pause'")
            check("⑤ %s: %s の MENU の「やり直す」" % (size, mode), lab(), want[mode])
            ch.eval("document.querySelector('#pause [data-act=resume]').click(); true")
            time.sleep(0.2)
        ch.eval("__app.showTitle(); true")
        until(ch, "__app.state === 'title'")
        a = ch.eval("document.querySelector('#btn-unlock').textContent")
        ch.eval("document.querySelector('#btn-unlock').click(); true")
        b = ch.eval("document.querySelector('#btn-unlock').textContent")
        ch.eval("document.querySelector('#btn-unlock').click(); true")
        check("⑦ %s: 「全ステージを開く」は、押すたびに、いまできることに変わる" % size, [a, b, ch.eval("document.querySelector('#btn-unlock').textContent")], ["全ステージを開く", "順番に開く形に戻す", "全ステージを開く"])
        check("⑤ %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑥ タイムアタックの自己ベスト
def s_best(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        note = lambda: ch.eval("document.querySelector('#result-score').textContent")          # noqa: E731
        for i, (chords, want) in enumerate(((["Ⅱm7", "Ⅴ7", "ⅠM7"], "自己ベスト更新"), (["Ⅱm7", "Ⅴ7", "ⅠM7"], "ベスト "), (["Ⅴ7", "Ⅰ"], "ベスト "), (["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"], None))):
            play(ch, "challenge", "__challenge()")
            best = ch.eval("__app.save.best.challenge || 0")
            for s, c in enumerate(chords):
                ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (s, json.dumps(c)))
                time.sleep(0.08)
            ch.eval("__app.game.timeLeft = 0.15; true")
            until(ch, "!document.querySelector('#result').classList.contains('hidden')")
            time.sleep(0.2)
            sc = ch.eval("__app.lastChallenge.score")
            want = want or ("自己ベスト更新" if sc > best else "ベスト ")
            ok("⑥ %s: %d回目（得点 %s・前のベスト %s）は「%s」" % (size, i + 1, sc, best, want), want in note(), note())
        play(ch, "challenge", "__challenge()")
        put(ch, _0="Ⅱm7", _1="Ⅴ7", _2="ⅠM7")
        top = ch.eval("__app.game.analysis.score.total")
        ch.eval("__app.game.remove(2); __app.game.remove(1); true")
        ch.eval("__app.game.timeLeft = 0.15; true")
        until(ch, "__app.state === 'result'")
        check("⑥ %s: 終わる前に盤をくずしても、結果の得点も、下の技の一覧も、一番高かったときのもの（盤には技が残っていない）" % size,
              jeval(ch, "[__app.lastChallenge.score, document.querySelectorAll('#result-tricks .rt').length > 0, __app.game.analysis.instances.length]"), [top, True, 0])
        play(ch, "challenge", "__challenge()")
        put(ch, _0="Ⅱm7", _1="Ⅴ7", _2="ⅠM7")
        left = lambda: ch.eval("__app.game.timeLeft")          # noqa: E731
        a = left()
        time.sleep(0.7)
        ok("⑥ %s: 盤が見えているときは、残り時間が減る" % size, a - left() > 0.3, [a, left()])
        for name, op, cl in (("使い方", "__app.howto.open()", "__app.howto.close()"), ("技の詳細", "__app.trickDetail.show(__app.game.analysis.instances[0])", "__app.trickDetail.close()"), ("MENU", "document.querySelector('#btn-menu').click()", "document.querySelector('#pause [data-act=resume]').click()")):
            ch.eval(op + "; true")
            time.sleep(0.15)
            hid = ch.eval("__app.state !== 'play'")
            a = left()
            time.sleep(0.7)
            ok("⑥ %s: 盤が隠れる画面（%s）を開いている間は、残り時間が減らない" % (size, name), hid and abs(a - left()) < 0.02, [hid, a, left()])
            ch.eval(cl + "; true")
            time.sleep(0.15)
            a = left()
            time.sleep(0.5)
            ok("⑥ %s: 閉じると、また減る（%s）" % (size, name), a - left() > 0.2, [a, left()])
        check("⑥ %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑧ 調査のリンク → 固定した版
def s_frozen(size):
    with ChromeSession(**SIZES[size]) as ch:
        base = "http://127.0.0.1:%d/" % PORT
        ch.eval("location.href = %s; true" % json.dumps(base + "index.html?study=pilot&k=test-key&pid=T48&frozen=1#x"))
        ok("⑧ %s: 調査のリンクは、固定した版のフォルダへ移る（番号・合言葉・# のあとも、そのまま）" % size, until(ch, "location.href === %s" % json.dumps(base + "s1230/?study=pilot&k=test-key&pid=T48&frozen=1#x"), 10), ch.eval("location.href"))
        ch.open(base + "index.html?study=pilot&pid=T48&cloud=off&fresh=1", auto_query=False)
        ch.wait_for("window.__ready === true", timeout=60)
        ok("⑧ %s: 手もとの版では、移らない（公開ページだけ）" % size, "s1230" not in ch.eval("location.href"), ch.eval("location.href"))
        ch.open(base + "index.html?frozen=1")
        ch.wait_for("window.__ready === true", timeout=60)
        ok("⑧ %s: 調査でないページは、移らない" % size, "s1230" not in ch.eval("location.href"), ch.eval("location.href"))


# ---------------------------------------------------------------- ⑨ 結果の画面（ボタン・同じ説明・星の条件）と、始まりの通知・ベスト
BTNS = """(() => { const box = document.querySelector('#result-btns'); return [...box.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(b);
  return { t: b.textContent, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), lines: new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size, over: b.scrollWidth > b.clientWidth + 1 }; }); })()"""


def s_result(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        phone = size != "Mac"
        play(ch, "melody", "__melodies[0]")
        time.sleep(0.5)
        check("⑨ %s: メロディのステージの始まりに、通知を出さない" % size, ch.eval("document.querySelectorAll('#toasts .toast').length"), 0)
        check("⑨ %s: 記録がないとき「ベスト 0」と出さない" % size, ch.eval("document.querySelector('#score-best').textContent"), "")
        put(ch, _0="Ⅰ", _1="Ⅵm", _2="Ⅳ", _3="Ⅴ", _4="Ⅰ", _5="Ⅳ", _6="Ⅴ", _7="Ⅰ")
        time.sleep(0.4)
        press(ch, "#btn-melody-done", phone)
        ok("⑨ %s: 採点の結果が出る" % size, until(ch, "__app.state === 'result'"))
        time.sleep(0.4)
        b = jeval(ch, BTNS)
        ok("⑨ %s: 結果の4つのボタンは、どれも1行で、はみ出さない" % size, len(b) == 4 and all(x["lines"] == 1 and not x["over"] for x in b), b)
        if size == "スマホ縦":
            ok("⑨ %s: 1つ目と4つ目は1行ぜんぶ・真ん中の2つは横に並ぶ" % size, b[1]["y"] == b[2]["y"] and b[0]["w"] > b[1]["w"] * 1.7 and b[3]["w"] > b[1]["w"] * 1.7, b)
        else:
            ok("⑨ %s: 4つのボタンは、2つずつ並ぶ（同じ幅）" % size, b[0]["y"] == b[1]["y"] and b[2]["y"] == b[3]["y"] and b[0]["y"] < b[2]["y"] and max(x["w"] for x in b) - min(x["w"] for x in b) < 4, b)
        desc = jeval(ch, "[...document.querySelectorAll('#result-tricks .rt')].map((r) => [...r.querySelectorAll(':scope > span:not(.ch)')].map((s) => s.textContent).join(''))")
        said = [d for d in desc if d]
        ok("⑨ %s: 同じ技の説明を、くり返さない（説明のある行 %d / 技 %d）" % (size, len(said), len(desc)), len(said) == len(set(said)) and 0 < len(said) < len(desc), desc)
        conds = jeval(ch, "[...document.querySelectorAll('.mr-conds > div')].map((d) => [d.querySelector('i').textContent, d.querySelector('span').textContent])")
        ok("⑨ %s: 星の条件は ★ と ☆ で示す・数と単位のあいだに空きがない" % size, len(conds) == 3 and all(c[0] in ("★", "☆") for c in conds) and not any("% " in c[1] or "点 " in c[1] or "星1" in c[1] for c in conds), conds)
        press(ch, "#result-btns button:nth-child(2)", phone)
        ok("⑨ %s: 記録ができたら、得点の横に「ベスト」が出る" % size, ch.eval("document.querySelector('#score-best').textContent").startswith("ベスト "), ch.eval("document.querySelector('#score-best').textContent"))
        for mode, stage in (("trial", "__trials[0]"), ("challenge", "__challenge()")):
            play(ch, mode, stage)
            time.sleep(0.4)
            check("⑨ %s %s: 始まりに、通知を出さない（やることは、ガイドと目標の文にある）" % (size, mode), ch.eval("document.querySelectorAll('#toasts .toast:not(.gone)').length"), 0)
        put(ch, _0="Ⅱm7", _1="Ⅴ7", _2="ⅠM7")
        ch.eval("__app.game.timeLeft = 0.05")
        ok("⑨ %s: タイムアタックの結果に「次の星は」と、その点が出る" % size, until(ch, "__app.state === 'result'") and "次の星は600点です" in ch.eval("document.querySelector('#result-body').textContent"), ch.eval("document.querySelector('#result-body').textContent"))
        check("⑨ %s: JS のエラーがない" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑩ メロディのステージ（シークバーを出さない・帯を押すと、そこから聴ける・候補の札・スタンプ・通知の場所）
def s_melody(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch, "?hints=1")
        phone = size != "Mac"
        play(ch, "melody", "__melodies[0]")
        time.sleep(0.6)
        check("⑩ %s: シークバーを出さない（帯が、同じはたらき）" % size, ch.eval("getComputedStyle(document.querySelector('#seekbar')).display"), "none")
        put(ch, _0="Ⅰ")
        time.sleep(0.9)
        r = jeval(ch, "(() => { const roll = document.querySelector('#melody-roll').getBoundingClientRect(); return { roll: roll.bottom, ghosts: __app.scene.ghostRects().map((g) => Math.round(g[1])) }; })()")
        ok("⑩ %s: 候補の札が、メロディの帯にかくれない" % size, len(r["ghosts"]) > 0 and all(g >= r["roll"] - 3 for g in r["ghosts"]), r)
        c = center(ch, '#melody-roll .mr-col[data-step="4"]')
        (ch.tap if phone else lambda x, y: click(ch, x, y))(c[0], c[1])
        time.sleep(0.12)
        pos = ch.eval("__app.engine.loopPosAt().pos")
        ok("⑩ %s: 帯の5番を押すと、5番から聴ける（32〜44マス）: %.1f" % (size, pos), 31 <= pos <= 44)
        ch.eval("document.querySelectorAll('#toasts .toast').forEach((t) => t.remove())")
        put(ch, _1="Ⅴ7")
        time.sleep(0.5)
        check("⑩ %s: メロディとぶつかる駒を置くと、何番の何がぶつかるかを、文で知らせる" % size, ch.eval("[...document.querySelectorAll('#toasts .toast')].map((t) => t.textContent).join('|')"), "2番の Ⅴ7 はメロディとぶつかります")
        b = jeval(ch, """(() => { const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
          const st = document.querySelector('#stamp-layer .stamp'), to = document.querySelector('#toasts .toast'), ps = [0, 1, 4, 5].map((k) => { const p = __app.scene.slotToScreen(k, 0.2); return [Math.round(p.x), Math.round(p.y)]; });
          return { stamp: st ? box(st) : null, toast: box(to), slots: ps }; })()""")
        inside = lambda q, p: q and q[0] <= p[0] <= q[2] and q[1] <= p[1] <= q[3]                # noqa: E731
        if size == "スマホ横":
            ok("⑩ %s: 技のスタンプも通知も、小さい盤のマスにかからない" % size, not any(inside(b["stamp"], p) or inside(b["toast"], p) for p in b["slots"]), b)
        elif phone:
            ok("⑩ %s: 技のスタンプは、置いた駒と候補の札にかからない" % size, not any(inside(b["stamp"], p) for p in b["slots"]), b)
        c = center(ch, '#melody-roll .mr-col[data-step="1"]')
        (ch.tap if phone else lambda x, y: click(ch, x, y))(c[0], c[1])
        time.sleep(0.3)
        why = ch.eval("document.querySelector('#why-text').innerText")
        ok("⑩ %s: 理由の欄は、1音1行（です・ます）" % size, len([x for x in why.split("\n") if x.strip()]) >= 3 and "合っている音と合わない音があります" in why and "コードの音「シ」の半音上でぶつかります" in why.replace("\u200b", "").replace("\ufeff", ""), why)
        check("⑩ %s: JS のエラーがない" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑪ 点の理由の札・講評の通知・条件を壊さないヒント・作ったコードの場所・編集の下の行
def s_score(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch, "?hints=1")
        phone = size != "Mac"
        play(ch)
        lines = "[...document.querySelectorAll('#score-fx .fx-line')].map((x) => x.textContent)"
        for k, n in enumerate(["ⅣM7", "Ⅲ7", "Ⅵm7"]):
            put(ch, **{"_%d" % k: n})
        time.sleep(0.5)
        ch.eval("__app.scorefx.clear()")
        put(ch, _3="Ⅰ7")
        time.sleep(0.4)
        got = jeval(ch, lines)
        ok("⑪ %s: 丸サ進行がのびたとき、札は「のびた」の1行（「なくなった」と2行にならない）" % size, any("丸サ" in x and "のびた" in x and "+" in x for x in got) and not any("なくなった" in x for x in got), got)
        for k, n in enumerate(["Ⅳ", "Ⅴ7", "Ⅰ", "Ⅵm"]):
            put(ch, **{"_%d" % (k + 4): n})
        time.sleep(0.4)
        check("⑪ %s: 点のない講評（ループのつなぎ目など）は、通知しない" % size, ch.eval("[...document.querySelectorAll('#toasts .toast')].filter((t) => t.textContent.includes('ジャッジ')).length"), 0)
        play(ch, "trial", "__trials[0]")
        ch.eval("__app.game.setHints(true)")
        put(ch, _0="Ⅱm", _1="Ⅴ7", _2="ⅠM7", _3="Ⅱm", _4="Ⅴ7")
        n5 = ch.eval("(() => { const s = __app.game.suggestions; return s ? s.primary.length + s.advanced.length : 0; })()")
        put(ch, _5="ⅠM7")
        n6 = ch.eval("(() => { const s = __app.game.suggestions; return s ? s.primary.length + s.advanced.length : 0; })()")
        ok("⑪ %s: 「駒は6つまで」のステージ: 5つのあとは候補が出る・6つ置いたら出ない（%s → %s）" % (size, n5, n6), n5 > 0 and n6 == 0)
        # コードを作る
        play(ch)
        press(ch, "#btn-chord-new", phone)
        ok("⑪ %s: コードを作る画面が開く" % size, until(ch, "__app.state === 'chordlab'"))
        time.sleep(0.3)
        check("⑪ %s: 黄色のボタン（次に押すもの）は1つだけ" % size, ch.eval("[...document.querySelectorAll('#chordlab button.primary')].filter((b) => b.offsetParent).length"), 1)
        ok("⑪ %s: 形の見本は、「輪」もふくめて、どれも絵が見える" % size, ch.eval("(() => { const i = document.querySelector('.cl-shape i[data-shape=\"ring\"]'); const c = getComputedStyle(i); return c.borderTopColor !== 'rgba(0, 0, 0, 0)' && parseFloat(c.borderTopWidth) > 2; })()"))
        if phone:
            for f in (0.0, 0.35, 0.7, 1.0):
                ch.eval("(() => { const c = document.querySelector('#chordlab .card'); c.scrollTop = (c.scrollHeight - c.clientHeight) * %s; })()" % f)
                time.sleep(0.1)
                g = jeval(ch, "(() => { const r = document.querySelector('#chordlab .cl-foot').getBoundingClientRect(), c = document.querySelector('#chordlab .card').getBoundingClientRect(); return [Math.round(r.bottom), Math.round(c.bottom)]; })()")
                ok("⑪ %s: 下の「コードを追加する」の行は、どこまで動かしても画面の下（%d%%）" % (size, f * 100), abs(g[0] - g[1]) <= 3, g)
        ch.eval("[60, 64, 67, 71].forEach((m) => { if (!__app.chordLab.s.notes.includes(m)) __app.chordLab.addNote(m); }); true")
        time.sleep(0.3)
        press(ch, "#cl-save", phone)
        ok("⑪ %s: 追加すると、遊ぶ画面に戻る" % size, until(ch, "__app.state === 'play'"))
        time.sleep(0.5)
        g = jeval(ch, "(() => { const c = document.querySelector('#tray .pc.custom').getBoundingClientRect(); return [Math.round(c.left), Math.round(c.right), innerWidth]; })()")
        ok("⑪ %s: 作った駒が見える所まで、下の駒の列が動く" % size, g[0] >= 0 and g[1] <= g[2], g)
        check("⑪ %s: JS のエラーがない" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑫ 作りかけのコード・窓の中で押して外で離す
def s_leave(size):
    phone = size != "Mac"
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch)
        shown = lambda sel: ch.eval("!document.querySelector(%s).classList.contains('hidden')" % json.dumps(sel))          # noqa: E731
        out = lambda sel: jeval(ch, "(() => { const r = document.querySelector(%s).getBoundingClientRect(); return [r.left - 24, r.top + r.height / 2]; })()" % json.dumps(sel))          # noqa: E731
        press(ch, "#btn-chord-new", phone)
        until(ch, "__app.state === 'chordlab'")
        press(ch, "#cl-close-top", phone)
        until(ch, "__app.state === 'play'")
        check("⑫ %s: 何も置かずに閉じたときは、何も出ない" % size, toast(ch), [])
        press(ch, "#btn-chord-new", phone)
        until(ch, "__app.state === 'chordlab'")
        ch.eval("[60, 64, 67, 71, 74].forEach((m) => { if (!__app.chordLab.s.notes.includes(m)) __app.chordLab.addNote(m); }); true")
        time.sleep(0.3)
        was = jeval(ch, "[__app.chordLab.s.notes, __app.chordLab.s.symbol]")
        if not phone:
            x, y = center(ch, "#cl-symbol")
            ox, oy = out("#chordlab .card")
            drag(ch, x, y, ox, y)
            time.sleep(0.2)
            ok("⑫ %s: 名前の文字を選んで、窓の外で離しても、閉じない" % size, shown("#chordlab"))
            click(ch, ox, oy)
            time.sleep(0.2)
            ok("⑫ %s: 窓の外を押すと、これまでどおり閉じる" % size, not shown("#chordlab"))
        else:
            press(ch, "#cl-close-top", phone)
        until(ch, "__app.state === 'play'")
        time.sleep(0.3)
        check("⑫ %s: 保存しないで閉じると、「続きを作る」が出る" % size, toast(ch), [["保存しないで閉じました", "続きを作る"]])
        press(ch, TOAST, phone)
        ok("⑫ %s: 押すと、編集の画面にもどる" % size, until(ch, "__app.state === 'chordlab'"))
        check("⑫ %s: 音も名前も、そのまま残っている" % size, jeval(ch, "[__app.chordLab.s.notes, __app.chordLab.s.symbol]"), was)
        press(ch, "#cl-close-top", phone)
        until(ch, "__app.state === 'play'")
        time.sleep(0.2)
        check("⑫ %s: 続きを開いて、何も変えずに閉じても、まだ保存していないので、また出る" % size, toast(ch)[-1:], [["保存しないで閉じました", "続きを作る"]])
        press(ch, TOAST, phone)
        until(ch, "__app.state === 'chordlab'")
        ch.eval("document.querySelectorAll('.toast').forEach((t) => t.remove()); true")
        press(ch, "#cl-save", phone)
        until(ch, "__app.state === 'play'")
        time.sleep(0.2)
        check("⑫ %s: 追加したときは出ない・コードが1つ増える" % size, [toast(ch), ch.eval("document.querySelectorAll('#tray .pc.custom').length")], [[], 1])
        if not phone:
            put(ch, _0="Ⅱm7", _1="Ⅴ7", _2="ⅠM7")
            press(ch, "#btn-presets")
            until(ch, "__app.state === 'presets'")
            time.sleep(0.2)
            x, y = center(ch, "#presets .pm-cell")
            ox, oy = out("#presets .card")
            drag(ch, x, y, ox, y)
            time.sleep(0.2)
            ok("⑫ %s: プリセット: 範囲を選ぶドラッグを、窓の外で離しても、閉じない" % size, shown("#presets"))
            click(ch, ox, oy)
            time.sleep(0.3)
            ok("⑫ %s: プリセット: 窓の外を押すと閉じる" % size, not shown("#presets"))
            ch.eval("__app.showTitle(); true")
            until(ch, "__app.state === 'title'")
            n = ch.eval("(() => { const c = __app.theory.chapters ? __app.theory.chapters.find((x) => x.id === 'c6') : null; return c ? c.cards.findIndex((k) => k.id === 'c6-5') : 4; })()")
            ch.eval("__app.theory.open(); __app.theory.start('c6', %d); true" % n)
            until(ch, "!!document.querySelector('#theory .tp-pick')")
            time.sleep(0.3)
            press(ch, '#theory .tp-pick[data-chord="Ⅰ"]')
            x, y = center(ch, '#theory .tp-slot[data-i="0"]')
            ox, oy = out("#theory .card")
            drag(ch, x, y, ox, y)
            time.sleep(0.3)
            check("⑫ %s: 理論の基礎: マスの駒を、窓の外まで出して離すと、駒は外れて、窓は閉じない" % size, [shown("#theory"), ch.eval("document.querySelectorAll('#theory .tp-slot.has').length")], [True, 0])
        check("⑫ %s: JS のエラーがない" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑬ パソコンのキーとホイール
def s_keys(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch)
        st = lambda: jeval(ch, "[!!__app.muted, !!__app.game.hintsOn, !!__app.presetMenu.isOpen, __app.state]")          # noqa: E731
        was = st()
        for k in "mhp":
            for mod in (4, 2):                                        # 4 = ⌘・2 = Ctrl
                ch.key(k, "Key" + k.upper(), mod)
                time.sleep(0.05)
        time.sleep(0.2)
        check("⑬ %s: ⌘・Ctrl と一緒に押した M・H・P では、何も変わらない" % size, st(), was)
        ch.key("m", "KeyM")
        ch.key("h", "KeyH")
        time.sleep(0.2)
        check("⑬ %s: M・H だけなら、これまでどおり、ミュート・ヒントが切りかわる" % size, st()[:2], [not was[0], not was[1]])
        x, y = center(ch, "#tray")
        wheel = lambda dy: (ch.cdp.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": x, "y": y, "deltaX": 0, "deltaY": dy}), time.sleep(0.35))          # noqa: E731
        pos = lambda: ch.eval("document.querySelector('#tray').scrollLeft")          # noqa: E731
        ch.eval("document.querySelector('#tray').scrollLeft = 0; true")
        wheel(400)
        a = pos()
        wheel(-2000)
        ok("⑬ %s: ホイールを回すと、下の駒の列が横に動く（下へ → 右・上へ → 左）: %d → %d" % (size, a, pos()), a >= 200 and pos() == 0)
        check("⑬ %s: JS のエラーがない" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑭ 入力欄の案内の文
FIELDS = """[...document.querySelectorAll('input[placeholder], textarea[placeholder]')].filter((e) => e.offsetParent).map((e) => {
  const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d'); c.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily;
  return [Math.round(c.measureText(e.placeholder).width), Math.round(e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)), e.placeholder]; })"""


def s_fields(size):
    with ChromeSession(**SIZES[size]) as ch:
        load(ch)
        play(ch, "free", "__free()")
        put(ch, _0="Ⅱm7", _1="Ⅴ7", _2="ⅠM7")
        for name, op in (("プリセット", "document.querySelector('#btn-presets').click()"), ("メロディ", "document.querySelector('#btn-studio').click()"), ("自作コード", "__app.chordLab.openNew()")):
            ch.eval(op + "; true")
            time.sleep(0.5)
            f = jeval(ch, FIELDS)
            ok("⑭ %s %s: 名前の欄の案内の文が、欄に入りきる" % (size, name), len(f) >= 1 and all(w <= room for w, room, _ in f), f)
            ch.key("Escape", "Escape")
            ok("⑭ %s %s: 閉じる" % (size, name), until(ch, "__app.state === 'play'", 3))
        ch.open("http://127.0.0.1:%d/index.html?rec=1&k=testtesttest&cloud=off" % PORT)
        ch.wait_for("window.__ready === true", timeout=60)
        time.sleep(0.4)
        f = jeval(ch, FIELDS)
        ok("⑭ %s 遊びの記録: 呼び名の欄の案内の文が、欄に入りきる" % size, len(f) == 1 and all(w <= room for w, room, _ in f), f)


def main():
    global PORT
    if not chrome_available():
        print("Chrome がないため省略します")
        return 0
    srv, PORT = serve()
    want = sys.argv[1:]
    jobs = []
    for key, fn, sizes in (("board", s_board, ["Mac", "スマホ縦", "スマホ横"]), ("hold", s_hold, ["スマホ縦", "スマホ横"]), ("read", s_read, ["Mac"]), ("modes", s_modes, ["Mac", "スマホ縦"]), ("menu", s_menu, ["Mac", "スマホ縦"]), ("best", s_best, ["Mac"]), ("frozen", s_frozen, ["Mac"]), ("result", s_result, ["Mac", "スマホ縦", "スマホ横"]), ("melody", s_melody, ["Mac", "スマホ縦", "スマホ横"]), ("score", s_score, ["Mac", "スマホ縦", "スマホ横"]), ("leave", s_leave, ["Mac", "スマホ縦"]), ("keys", s_keys, ["Mac"]), ("fields", s_fields, ["Mac", "スマホ縦", "小さいスマホ", "スマホ横"])):
        if not want or key in want:
            jobs += [(key, fn, s) for s in sizes]
    q = list(jobs)

    def worker():
        while True:
            with LOCK:
                if not q:
                    return
                key, fn, size = q.pop(0)
            try:
                fn(size)
            except Exception as e:  # noqa: BLE001
                ok("%s %s: 例外" % (key, size), False, repr(e))

    ts = [threading.Thread(target=worker) for _ in range(2)]                    # 2つずつ並べて回す
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    srv.shutdown()
    print("test_round48_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
