#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第47弾（2026-12-30。最初の参加者 P102 の観察で分かったこと）を、本物の Chrome・マウス・指で確かめる。
  ① 理論の基礎の1枚目「この画面の使い方」: 青い下線の言葉 → マス（ド・ミ・ソ）→ 「◀ 戻る」を、実際に押すと進む。終わると「次へ」が押せる
  ② 知識テスト: 見本の問題が、本当に押せる（選び直せる・成績に入らない）/ 問題に、音が鳴るだけの鍵盤（音の名前は、画面にも読み上げにも出さない）/ 押すと鳴る・回数が記録に残る / 「分からない」まで1画面に入る
  ③ メロディの帯: 押した所から聴ける・左右になぞると巻き戻し（はなすと、そこから続く）・止めているときは、演奏を始める位置になる / ふだんのメロディのステージでは、押すと理由も出る・なぞったときは出ない
  ④ 課題の時間の上限: 残り時間が出る・残り1分で知らせる・メニューを開いているあいだは止まる・時間が来たら、そこまでの駒で結果が出る（2つの課題とも）/ ふだんのステージには、時間の上限がない
  ⑤ 課題の帯: 題・時間・ボタンが、どの大きさでも、はみ出さず、重ならない
  ⑥ 理論の基礎: ボタン・駒を押した結果（コードの名前・読み方など）が、スマホでも見える所に出る（下に隠れない）
  ⑦ スマホ: 駒を長く押してから動かしても、駒がついてくる（下の駒を盤へ・盤の駒を別のマスへ）。長押しのメニューが出るのは、フリープレイだけ
実行:  python3 tools/host_tests/test_round47_ui.py [use|quiz|seek|limit|fit|seen|hold]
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
from game_driver import serve, center, click, slot_xy  # noqa: E402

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


def press(ch, sel, touch):
    ch.eval("(() => { const e = document.querySelector(%s); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()" % json.dumps(sel))
    time.sleep(0.1)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    (ch.tap if touch else lambda x, y: click(ch, x, y))(c[0], c[1])
    time.sleep(0.12)


def study(ch, q=""):
    ch.open("http://127.0.0.1:%d/index.html?study=main&slides=0&tour=0&hints=0&cloud=off&fresh=1&opener=0&pid=T47%s" % (PORT, q), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(true).then(() => true)")
    ch.wait_for("!!document.querySelector('#st-agree')", timeout=60)


def jump(ch, p, go=True):
    ch.eval("__app.study.devJump(%s); true" % json.dumps(p))
    until(ch, "document.querySelector('#st-go') || document.querySelector('#st-next')")
    if go:
        ch.eval("document.querySelector('#st-go').click()")
        time.sleep(0.35)


def lines(ch, e, cols):
    return jeval(ch, "__app.recorder.lines().filter((l) => l.e === %s).map((l) => [%s])" % (json.dumps(e), ", ".join("l." + c for c in cols)))


# 鳴らした音を書きとめる（エンジンの試聴の出口）
SPY = "(() => { window.__notes = []; const en = __app.engine, f = en.auditionNotes.bind(en); en.auditionNotes = (n, o) => { window.__notes.push([...n]); return f(n, o); }; return true; })()"


def s_use(size):
    touch = size != "Mac"
    with ChromeSession(**SIZES[size]) as ch:
        study(ch)
        ch.eval(SPY)
        jump(ch, "learn_theory")
        until(ch, "__app.theory.isOpen")
        L = "① %s: " % size
        check(L + "最初の1枚は「この画面の使い方」・まだ「次へ」は押せない・1つ目の番号が黄色", jeval(ch, "[document.querySelector('#theory .th-head h3').textContent.replace(/[\\u200b\\ufeff]/g, ''), document.querySelector('#th-next').getAttribute('aria-disabled') || document.querySelector('#th-next').className.includes('locked'), document.querySelector('.tu-row.now').dataset.i]")[0::2], ["この画面の使い方", "0"])
        press(ch, "#theory .tu-try .gl-term", touch)
        ok(L + "青い下線の言葉を押すと、説明が出る", until(ch, "document.querySelector('#gl-layer') && document.body.classList.contains('gl-open')", 2))
        time.sleep(0.35)
        (ch.tap if touch else lambda x, y: click(ch, x, y))(SIZES[size]["width"] / 2, SIZES[size]["height"] - 12)          # どこを押しても閉じる
        until(ch, "!document.body.classList.contains('gl-open')", 2)
        check(L + "1つ目が済んで、2つ目へ", jeval(ch, "[document.querySelectorAll('.tu-row.done').length, document.querySelector('.tu-row.now').dataset.i]"), [1, "1"])
        press(ch, "#theory .tu-cells .iv-cell:nth-child(2)", touch)
        check(L + "マス（ミ）を押すと、E4 が鳴って、3つ目へ", jeval(ch, "[window.__notes.slice(-1)[0], document.querySelector('.tu-row.now').dataset.i, document.querySelector('#th-prev').classList.contains('th-cue')]"), [[64], "2", True])
        press(ch, "#th-prev", touch)
        check(L + "「◀ 戻る」を押すと、3つとも済む（同じ1枚のまま）", jeval(ch, "[document.querySelectorAll('.tu-row.done').length, __app.theory.card ? __app.theory.card.id : document.querySelector('#theory .th-head h3').textContent.replace(/[\\u200b\\ufeff]/g, '')]")[0], 3)
        press(ch, "#th-next", touch)
        check(L + "「次へ」で2枚目「音には名前がある」", ch.eval("document.querySelector('#theory .th-head h3').textContent.replace(/[\\u200b\\ufeff]/g, '')"), "音には名前がある")
        press(ch, "#th-prev", touch)
        check(L + "2枚目の「◀ 戻る」は、前の1枚に戻る", jeval(ch, "[document.querySelector('#theory .th-head h3').textContent.replace(/[\\u200b\\ufeff]/g, ''), document.querySelector('#th-prev').textContent.trim()]"), ["この画面の使い方", "◀ 戻る"])
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])


def s_quiz(size):
    touch = size != "Mac"
    with ChromeSession(**SIZES[size]) as ch:
        study(ch)
        ch.eval(SPY)
        L = "② %s: " % size
        jump(ch, "pre_test", go=False)
        press(ch, ".st-mock .opt:nth-child(3)", touch)
        a = jeval(ch, "[[...document.querySelectorAll('.st-mock .opt')].map((b) => b.classList.contains('on')), document.querySelector('.st-mock .stem').textContent]")
        press(ch, ".st-mock .opt.dk", touch)
        b = jeval(ch, "[...document.querySelectorAll('.st-mock .opt')].map((b) => b.classList.contains('on'))")
        ok(L + "見本の答えを押すと黄色になる・説明が変わる・選び直せる", a[0] == [False, False, True, False, False] and "選び直せます" in a[1] and b == [False, False, False, False, True], (a, b))
        press(ch, ".st-mock .tk-key[data-midi='67']", touch)
        check(L + "見本の鍵盤も鳴る（G4）", jeval(ch, "window.__notes.slice(-1)[0]"), [67])
        ch.eval("document.querySelector('#st-go').click()")
        until(ch, "document.querySelector('#st-stem')")
        k = jeval(ch, "(() => { const r = document.querySelector('.st-card.quiz .tk'), ks = [...r.querySelectorAll('.tk-key')]; return [ks.length, ks.filter((x) => x.classList.contains('black')).length, r.textContent.trim(), [...new Set(ks.map((x) => x.getAttribute('aria-label')))], document.querySelector('.st-keys .st-note').textContent]; })()")
        check(L + "問題に鍵盤（C4〜B5。白 14・黒 10）・音の名前は、画面にも読み上げにも出ない", k[:4], [24, 10, "", ["鍵盤"]])
        for m in (60, 61, 71):
            press(ch, ".st-card.quiz .tk-key[data-midi='%d']" % m, touch)
        check(L + "押した鍵盤の音が鳴る（白鍵・黒鍵）。答えは選ばれない", jeval(ch, "[window.__notes.slice(-3), document.querySelectorAll('.st-opt.on').length]"), [[[60], [61], [71]], 0])
        v = jeval(ch, "(() => { document.querySelector('.st-card').scrollTop = 0; const d = document.querySelector('.st-opt.dk').getBoundingClientRect(), n = document.querySelector('#st-next').getBoundingClientRect(); return [Math.round(d.bottom), Math.round(n.top)]; })()")
        ok(L + "「分からない」まで、1画面に入る（下のボタンの上）", v[0] <= v[1], v)
        press(ch, ".st-opts .st-opt:nth-child(2)", touch)
        press(ch, "#st-next", touch)
        r = lines(ch, "study_answer", ["kind", "keys"])
        check(L + "記録: 見本は答えに入らない・鍵盤を押した回数（3）が残る", r, [["pre", 3]])
        check(L + "次の問題では、数え直し・鍵盤がある", jeval(ch, "[document.querySelector('.st-qno').textContent.trim().startsWith('2'), !!document.querySelector('.st-card.quiz .tk')]"), [True, True])
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])


def grid(ch):
    return jeval(ch, "(() => { const r = document.querySelector('.mr-grid').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })()")


POS = "__app.engine.loopPosAt().pos"


def s_seek(size):
    touch = size != "Mac"
    with ChromeSession(**SIZES[size]) as ch:
        study(ch)
        jump(ch, "pre_prac")
        until(ch, "__app.engine.playing && document.querySelector('.mr-grid')")
        time.sleep(0.7)
        L = "③ %s: " % size
        g = grid(ch)
        at = lambda f: (g[0] + g[2] * f, g[1] + g[3] * 0.4)  # noqa: E731
        x, y = at(0.75)
        if touch:
            ch.touch_event("touchStart", [(x, y)])
        else:
            ch.mouse("mousePressed", x, y)
        time.sleep(0.1)
        hold = jeval(ch, "[__app.engine.scrub ? __app.engine.scrub.pos : null, __app.melodyView.scrubbing, document.querySelector('.mr-grid').classList.contains('is-scrubbing')]")
        ok(L + "帯の 3/4 を押すと、演奏の位置が7番の頭（48マス目）へ・つかんでいる印", hold[0] is not None and abs(hold[0] - 48) < 0.5 and hold[1:] == [True, True], hold)
        x2, y2 = at(0.25)
        for i in range(1, 9):
            q = (x + (x2 - x) * i / 8, y)
            if touch:
                ch.touch_event("touchMove", [q])
            else:
                ch.mouse("mouseMoved", *q)
            time.sleep(0.02)
        mid = jeval(ch, "[__app.engine.scrub ? __app.engine.scrub.pos : null, parseFloat(document.querySelector('.mr-playhead').style.left)]")
        time.sleep(0.05)
        ok(L + "左へなぞると、3番の頭（16マス目）まで巻き戻る・線もついてくる", mid[0] is not None and abs(mid[0] - 16) < 0.6 and abs(jeval(ch, "parseFloat(document.querySelector('.mr-playhead').style.left)") - 25) < 1.5, mid)
        if touch:
            ch.touch_event("touchEnd", [])
        else:
            ch.mouse("mouseReleased", x2, y2)
        time.sleep(0.35)
        p = jeval(ch, "[%s, __app.engine.playing, !!__app.engine.scrub, __app.melodyView.scrubbing]" % POS)
        ok(L + "はなすと、そこから続く（演奏中のまま）", 16 <= p[0] < 22 and p[1:] == [True, False, False], p)
        # 止めているとき: 押した所が、演奏を始める位置
        ch.eval("__app.togglePlay ? __app.togglePlay() : document.querySelector('#btn-play').click()")
        until(ch, "!__app.engine.playing", 2)
        x3, y3 = at(0.5)
        (ch.tap if touch else lambda a, b: click(ch, a, b))(x3, y3)
        time.sleep(0.15)
        p = jeval(ch, "[%s, __app.engine.playing, getComputedStyle(document.querySelector('.mr-playhead')).opacity, parseFloat(document.querySelector('.mr-playhead').style.left)]" % POS)
        ok(L + "演奏を止めているとき: 押した所（5番の頭）が始める位置になる・線が残る", abs(p[0] - 32) < 0.5 and p[1] is False and p[2] == "1" and abs(p[3] - 50) < 1.5, p)
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])
        if size != "Mac":
            return
        # ふだんのメロディのステージ
        ch.open("http://127.0.0.1:%d/index.html" % PORT)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        ch.eval("__app.startStage(window.__melodies[0], 'melody'); true")
        until(ch, "__app.engine.playing && document.querySelector('.mr-grid')")
        ch.eval("__app.game.place(5, __app.table.byName('Ⅰ').id); true")
        time.sleep(0.6)
        ch.eval("window.__why = 0; (() => { const f = __app.hud.showMelodyStep.bind(__app.hud); __app.hud.showMelodyStep = (s) => { window.__why = s.step + 1; return f(s); }; })()")
        g = grid(ch)
        click(ch, *at(5.5 / 8))
        time.sleep(0.2)
        p = jeval(ch, "[window.__why, %s, !!document.querySelector('#mr-time'), !!document.querySelector('.mr-hint')]" % POS)
        ok("③ ふだんのメロディのステージ: 6番を押すと、理由が出て、そこから聴ける・時間の上限はない", p[0] == 6 and 43 <= p[1] < 50 and p[2:] == [False, False], p)
        ch.eval("window.__why = 0")
        x, y = at(0.6)
        ch.mouse("mousePressed", x, y)
        for i in range(1, 6):
            ch.mouse("mouseMoved", x - 40 * i, y)
        ch.mouse("mouseReleased", x - 200, y)
        time.sleep(0.2)
        check("③ ふだんのメロディのステージ: なぞったときは、理由を出さない・つかんだままにならない", jeval(ch, "[window.__why, !!__app.engine.scrub, __app.engine.playing]"), [0, False, True])
        # 曲の例がない技（ドミナントモーション）の詳細に「null」と出ていた（でたらめ操作のテストが見つけた）
        ch.eval("__app.startStage(__free(), 'free'); true"); time.sleep(0.5)
        for i, n in enumerate(["Ⅱm7", "Ⅴ7", "ⅠM7"]):
            ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (i, json.dumps(n)))
        time.sleep(0.3)
        ch.eval("__app.trickDetail.show(__app.game.analysis.instances.find((i) => i.kind === 'dominant_motion')); true")
        time.sleep(0.2)
        ok("技の詳細: 曲の例がない技でも「null」と出ない", ch.eval("!!document.querySelector('.td-card .td-body') && !/null|undefined/.test(document.querySelector('.td-card').textContent)"))
        ch.eval("__app.trickDetail.close(); __app.startStage(window.__melodies[0], 'melody'); true")
        until(ch, "__app.engine.playing && document.querySelector('.mr-grid')")
        time.sleep(0.5)
        x, y = at(0.6)
        ch.mouse("mousePressed", x, y)
        time.sleep(0.05)
        ch.eval("__app.showTitle(); true")
        time.sleep(0.4)
        check("③ つかんだまま画面が切りかわっても、演奏は止まったままにならない", jeval(ch, "[!!__app.engine.scrub, __app.melodyView.scrubbing]"), [False, False])
        ch.mouse("mouseReleased", x, y)
        check("③ ふだんのステージ: JS のエラーなし", jeval(ch, "window.__errors || []"), [])


def s_limit(size):
    touch = size != "Mac"
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&taskms=61500")
        L = "④ %s: " % size
        jump(ch, "pre_prac")
        until(ch, "document.querySelector('#mr-time') && document.querySelector('#mr-time').textContent")
        for i, n in enumerate(["Ⅰ", "Ⅴ"]):
            ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (i, json.dumps(n)))
        ok(L + "残り時間が出る（残り 1:0x）", ch.eval("document.querySelector('#mr-time').textContent").startswith("残り 1:0"), ch.eval("document.querySelector('#mr-time').textContent"))
        ok(L + "残り1分になると、知らせが出て、時間の色が変わる", until(ch, "document.querySelector('#mr-time').classList.contains('low')", 4) and until(ch, "[...document.querySelectorAll('#toasts > *')].some((x) => /残り1分です/.test(x.textContent)) || /残り1分です/.test(document.body.textContent)", 2))
        # メニューを開いているあいだは、止まる
        ch.eval("document.querySelector('#btn-menu') ? document.querySelector('#btn-menu').click() : __app.openPause()")
        until(ch, "__app.state === 'pause'", 2)
        a = ch.eval("__app.study.task.left")
        time.sleep(0.9)
        b = ch.eval("__app.study.task.left")
        ok(L + "メニューを開いているあいだは、時間が止まる", ch.eval("__app.state") == "pause" and a == b, (a, b))
        ch.eval("document.querySelector('#pause [data-act=\"resume\"]').click()")
        until(ch, "__app.state === 'play'", 2)
        ch.eval("__app.study.task.left = 500")
        ok(L + "時間が来ると、結果の画面へ進む", until(ch, "document.querySelector('.pracresult')", 4))
        r = lines(ch, "study_practical", ["kind", "placed", "timeup", "fit"])
        ok(L + "そこまでに置いた 2つで数えた（記録に timeup = 1）", len(r) == 1 and r[0][:3] == ["pre", 2, 1] and r[0][3] <= 2, r)
        ok(L + "結果の画面に「時間になったので…」", "時間になったので、そこまでに置いた駒で数えました" in ch.eval("document.querySelector('.pracresult').textContent.replace(/[\\u200b\\ufeff]/g, '')"))
        # コード進行を作る
        jump(ch, "pre_build")
        until(ch, "document.querySelector('#mr-time') && document.querySelector('#mr-time').textContent")
        if size != "スマホ横":
            ok(L + "コード進行を作る: シークバーが出ている（フリープレイと同じ）・帯の中に収まる", jeval(ch, "(() => { const s = document.querySelector('#seekbar').getBoundingClientRect(), b = document.querySelector('#melody-roll').getBoundingClientRect(), c = document.querySelector('#bv-count').getBoundingClientRect(); return s.height > 10 && s.top >= b.top - 1 && s.bottom <= c.top + 1 && document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2).closest('#seekbar') !== null; })()"))
        for i, n in enumerate(["Ⅱm7", "Ⅴ7", "ⅠM7"]):
            ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (i, json.dumps(n)))
        ch.eval("__app.study.task.left = 400")
        ok(L + "コード進行を作る: 時間が来ると、結果の画面へ", until(ch, "document.querySelector('.buildresult')", 4))
        r = lines(ch, "study_build", ["kind", "placed", "timeup", "complete", "score"])
        ok(L + "コード進行を作る: 3つで採点・timeup = 1", len(r) == 1 and r[0][:4] == ["pre", 3, 1, 0] and r[0][4] > 0, r)
        time.sleep(0.6)
        ok(L + "結果の画面では、時間は数えない", ch.eval("__app.study.task === null && __app.study.taskTimer === null"))
        # 自分で終えたときは、timeup = 0
        jump(ch, "post_prac")
        until(ch, "document.querySelector('#btn-melody-done')")
        for i in range(8):
            ch.eval("__app.game.place(%d, __app.table.byName('Ⅰ').id); true" % i)
        time.sleep(0.4)
        press(ch, "#btn-melody-done", touch)
        until(ch, "document.querySelector('.pracresult')", 4)
        r = lines(ch, "study_practical", ["kind", "placed", "timeup"])
        ok(L + "自分で「できた！ 次へ」を押したとき: timeup = 0・「時間になったので…」は出ない", r[-1] == ["post", 8, 0] and not ch.eval("!!document.querySelector('.st-timeup')"), r)
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])


def s_fit(size):
    with ChromeSession(**SIZES[size]) as ch:
        study(ch)
        L = "⑤ %s: " % size
        for ph in ("pre_prac", "pre_build"):
            jump(ch, ph)
            until(ch, "document.querySelector('#mr-time') && document.querySelector('#mr-time').textContent")
            time.sleep(0.9)
            r = jeval(ch, """(() => { const bad = [], b = document.querySelector('#melody-roll').getBoundingClientRect();
              const els = ['.mr-goal', '.mr-title', '.mr-hint', '#mr-time', '#bv-count', '.bv-note', '#btn-melody-done', '#btn-build-done', '#btn-build-stop', '.mr-grid'].map((s) => [s, document.querySelector('#melody-roll ' + s)]).filter(([, e]) => e && e.offsetParent !== null && e.getBoundingClientRect().width > 0);
              const R = els.map(([s, e]) => [s, e.getBoundingClientRect()]);
              for (const [s, x] of R) { if (x.left < -1 || x.right > innerWidth + 1 || x.top < b.top - 1 || x.bottom > b.bottom + 1) bad.push('はみ出し ' + s); if (s !== '.mr-grid' && x.height > 64) bad.push('縦に折れた ' + s + ' ' + Math.round(x.height)); }
              for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const p = R[i][1], q = R[j][1]; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) bad.push('重なり ' + R[i][0] + ' × ' + R[j][0]); }
              const tr = document.querySelector('#tray-wrap').getBoundingClientRect(); if (innerHeight > innerWidth && tr.top - b.bottom < 100) bad.push('盤の場所が低い ' + Math.round(tr.top - b.bottom));
              return bad; })()""")
            check(L + "%s の帯: はみ出し・縦に折れた文字・重なりなし・盤の場所がある" % ph, r, [])
        jump(ch, "pre_ops")
        check(L + "操作の練習には、時間の上限もシークバーも出さない", jeval(ch, "[document.querySelector('#mr-time') ? document.querySelector('#mr-time').textContent : '', getComputedStyle(document.querySelector('#seekbar')).display]"), ["", "none"])


# 押した結果の欄が、見えている範囲（上に留めた鍵盤の下〜下の欄の上）に入っている。前の作りでは、「駒を押すと、コードが鳴って読み方が出ます」と書いてあるのに、スマホでは読み方が下に隠れていた（2026-12-30）
SEEN = """(() => { const e = document.querySelector('#theory ' + %s), b = document.querySelector('#theory .th-body').getBoundingClientRect(), d = document.querySelector('#theory .th-dock');
  const top = d && getComputedStyle(d).position === 'sticky' ? d.getBoundingClientRect().bottom : b.top, r = e.getBoundingClientRect();
  return [r.height > 0 && r.top >= top - 1 && r.bottom <= b.bottom + 1, Math.round(r.top - top), Math.round(b.bottom - r.bottom)]; })()"""


def s_seen(size):
    with ChromeSession(**SIZES[size]) as ch:
        ch.open("http://127.0.0.1:%d/index.html?cloud=off" % PORT)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        ch.eval("__app.theory.open()")
        time.sleep(0.4)
        for card, btn, res in (("c2-5", ".tw-startnote .chip", ".tw-sn-area"), ("c3-1", ".tw-scale .th-btn.play", ".tw-scaleinfo"), ("c3-3", ".tw-lower .chip[data-d='3']", ".tw-lower .tk-read"), ("c4-2", ".tc-pad:last-child", ".tc-info"),
                               ("c4-3", ".tw-chord .th-btn.play", ".tc-info"), ("c4-4", ".tw-third .swap", ".tc-info"), ("c4-6", ".tl-chip:last-child", ".cl-saybox"), ("c5-1", ".tc-pad:last-child", ".tc-info"), ("c5-3", ".g7-cell", ".tc-info"), ("cfn-2", ".tw-resolve .th-btn", ".iv-panel")):
            ch.eval("(() => { for (const c of __app.theory.chapters) { const i = c.cards.findIndex((k) => k.id === %s); if (i >= 0) { __app.theory.start(c.id, i); return 1; } } return 0; })()" % json.dumps(card))
            time.sleep(0.35)
            press(ch, "#theory " + btn, True)
            seen = until(ch, (SEEN % json.dumps(res)) + "[0]", 2.5)
            ok("⑥ %s: %s のボタンを押すと、結果の欄が見える所に出る" % (size, card), seen, jeval(ch, SEEN % json.dumps(res)))
        check("⑥ %s: JS のエラーなし" % size, jeval(ch, "window.__errors || []"), [])


def hold_drag(ch, x0, y0, x1, y1, hold=0.9, ctx=None):
    """ 指で押して、動かさずに hold 秒待ってから、動かして離す。ctx = 待っている間に contextmenu を出す部品（Android の長押し） """
    ch.touch_event("touchStart", [(x0, y0)])
    time.sleep(hold * 0.7)
    if ctx:
        ch.eval("document.querySelector(%s).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: %f, clientY: %f }))" % (json.dumps(ctx), x0, y0))
    time.sleep(hold * 0.3)
    for i in range(1, 15):
        ch.touch_event("touchMove", [(x0 + (x1 - x0) * i / 14, y0 + (y1 - y0) * i / 14)])
        time.sleep(0.015)
    ch.touch_event("touchEnd", [])
    time.sleep(0.5)


def s_hold(size):
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&dev=1")
        jump(ch, "pre_ops")
        until(ch, "__app.state === 'play'")
        time.sleep(0.9)
        names = lambda: jeval(ch, "__app.game.board.map((x) => (x === null ? null : __app.table.byId(x).name))")          # noqa: E731
        card = lambda n: '#tray .pc[data-id="%d"]' % ch.eval("__app.table.byName(%s).id" % json.dumps(n))                  # noqa: E731
        x, y = center(ch, card("Ⅰ"))
        hold_drag(ch, x, y, *slot_xy(ch, 1))
        check("⑦ %s: 下の駒を、0.9秒押してから盤へ動かすと、置ける" % size, names()[1], "Ⅰ")
        x, y = center(ch, card("Ⅳ"))
        hold_drag(ch, x, y, *slot_xy(ch, 2), ctx=card("Ⅳ"))
        check("⑦ %s: 長押しの間に contextmenu が来ても（Android）、置ける" % size, names()[2], "Ⅳ")
        hold_drag(ch, *slot_xy(ch, 1), *slot_xy(ch, 5))
        check("⑦ %s: 盤の駒を、0.9秒押してから別のマスへ動かすと、動く" % size, [names()[1], names()[5]], [None, "Ⅰ"])
        check("⑦ %s: 長押しのメニューは出ていない・JS のエラーなし" % size, jeval(ch, "[document.querySelector('#chordmenu').classList.contains('hidden'), window.__errors || []]"), [True, []])


def main():
    global PORT
    if not chrome_available():
        print("Chrome がないため省略します")
        return 0
    srv, PORT = serve()
    want = sys.argv[1:]
    jobs = []
    for key, fn, sizes in (("use", s_use, ["Mac", "スマホ縦"]), ("quiz", s_quiz, ["Mac", "スマホ縦", "小さいスマホ", "スマホ横"]), ("seek", s_seek, ["Mac", "スマホ縦"]), ("limit", s_limit, ["Mac", "スマホ縦"]), ("fit", s_fit, ["Mac", "スマホ縦", "小さいスマホ", "スマホ横"]), ("seen", s_seen, ["スマホ縦", "小さいスマホ", "スマホ横"]), ("hold", s_hold, ["スマホ縦"])):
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
    print("test_round47_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
