#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第15弾 3回目（2026-12-01 夜）の画面のテスト。入口の作り直し: 先に聴かせて、あとで名前をつける・理論の助け ON/OFF。本物の Chrome で、ユーザーと同じ道すじで確かめる。
  ご指定（12/1）: 初学者に、感覚的で楽しい学習体験を。言葉をやさしくしすぎない（用語は言いかえない）。物語は入れない。入口で、初心者モード・経験者モードに分けない。
  ① チュートリアルの案内の、いちばん上に、「▶ お手本を聴く」。押すと、演奏が止まって、お手本の和音が順に鳴る（1ステップ = 2拍）。終わると、演奏がもとにもどる。もう一度押すと、止まる
  ② 目標の文は、先に聴こえ方・あとに用語（『』）。決まったとき、「決まった！ この…が『用語』」と、名前が出る
  ③ 技の詳細に「▶ 聴く」。その技の和音が、順に鳴る
  ④ 理論の助け ON/OFF: OFF のとき、用語の説明（右の「理由」・「オリジナル」・フリープレイのガイドの文）が、かくれる。チュートリアルの案内は、かくれない。保存されて、読み込み直しても同じ
  ⑤ スマホ（縦）: 案内のシートに「▶ お手本を聴く」・目標の文が、画面に収まる
実行:  python3 tools/host_tests/test_round16_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, open_game  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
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


SPY = """(() => { const e = __app.engine, orig = e.audition.bind(e); window.__aud = [];
  e.audition = (id, when, dur, bus) => { window.__aud.push([__app.table.byId(id).name, +(when - e.ctx.currentTime).toFixed(2), +dur.toFixed(2)]); return orig(id, when, dur, bus); }; })()"""


def scenario_audio(ch, port):
    open_game(ch, port, audio=True)
    ch.eval("__app.startStage(__stages[1], 'tutorial')")        # t01 Ⅴ-Ⅰ終止
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.8)
    ch.eval(SPY)
    first = jeval(ch, "[...document.querySelector('#guide-body').children[0].querySelectorAll('button')].map((b) => [b.id, b.textContent.trim()])")
    check("PC ① 案内の、一番上に「▶ 説明のスライドを見る」と「▶ お手本を聴く」が並ぶ（2026-12-01 夜: 説明は、スライドに）", first, [["btn-slides", "▶ 説明のスライドを見る"], ["btn-listen", "▶ お手本を聴く"]])
    goal = ch.eval("document.querySelector('#goal-text').textContent")
    ok("PC ② 目標の文は、先に聴こえ方・あとに用語（『Ⅴ-Ⅰ終止』）。用語は、言いかえない", goal.index("ほっ") < goal.index("『Ⅴ-Ⅰ終止』") and "ⅣM7・Ⅴ7・Ⅰ" in goal, goal)
    # 演奏をつけて（駒を置くと、演奏が始まる）、聴く
    ch.eval("__app.game.place(0, __app.table.byName('Ⅰ').id)")
    ch.wait_for("__app.engine.playing", timeout=20)
    ch.eval("document.querySelector('#btn-listen').click()")
    time.sleep(0.3)
    st = jeval(ch, "[__app.example, __app.engine.playing, document.querySelector('#btn-listen').classList.contains('on')]")
    check("PC ① 押すと、演奏が止まって、聴いている状態（ボタンが光る）", st, [True, False, True])
    aud = jeval(ch, "window.__aud")
    check("PC ① お手本の和音（ⅣM7・Ⅴ7・Ⅰ）が、順に・1ステップ（2拍 = 1.2秒）ごとに", [a[0] for a in aud], ["ⅣM7", "Ⅴ7", "Ⅰ"])
    gaps = [round(aud[i + 1][1] - aud[i][1], 1) for i in range(len(aud) - 1)]
    check("PC ① 和音の間隔は、1.2秒（BPM 100 の 2拍）", gaps, [1.2, 1.2])
    ok("PC ① 和音の長さは、ステップの長さに近い（1.1秒〜1.2秒。普通の試聴は 1.1秒で、演奏中は短くなる）", all(1.1 <= a[2] <= 1.2 for a in aud), str(aud))
    time.sleep(4.2)
    st = jeval(ch, "[__app.example, __app.engine.playing, document.querySelector('#btn-listen').classList.contains('on')]")
    check("PC ① 聴き終わると、演奏が、元に戻る（聴く前は、演奏中）", st, [False, True, False])
    # もう一度押すと、止まる
    ch.eval("window.__aud.length = 0; document.querySelector('#btn-listen').click()")
    time.sleep(0.5)
    ch.eval("document.querySelector('#btn-listen').click()")
    time.sleep(0.4)
    st = jeval(ch, "[__app.example, __app.engine.playing]")
    check("PC ① 聴いている途中で、もう一度押すと、止まる（演奏は、元に戻る）", st, [False, True])
    # ミュート中: 鳴らさず、知らせる
    ch.eval("window.__aud.length = 0; __app.muted = true")
    ch.eval("document.querySelector('#btn-listen').click()")
    time.sleep(0.4)
    r = jeval(ch, "[window.__aud.length, __app.example, [...document.querySelectorAll('#toasts .toast')].some((e) => /ミュート/.test(e.textContent))]")
    check("PC ① ミュート中は、鳴らさず、「音がミュートです」と知らせる", r, [0, False, True])
    ch.eval("__app.muted = false")
    # 演奏ボタンで、お手本を止める
    ch.eval("document.querySelector('#btn-listen').click()")
    time.sleep(0.4)
    ch.key(" ", "Space")
    time.sleep(0.4)
    r = jeval(ch, "[__app.example, document.querySelector('#btn-listen').classList.contains('on')]")
    check("PC ① 聴いている途中で、スペース（演奏ボタン）: お手本は止まる（演奏は、そのまま始まる）", r + [jeval(ch, "__app.engine.playing")], [False, False, True])
    # 決まったとき: 名前が出る
    ch.eval("(() => { const G = __app.game, t = __app.table; G.clear(); G.place(1, t.byName('ⅣM7').id); G.place(2, t.byName('Ⅴ7').id); G.place(3, t.byName('Ⅰ').id); })()")
    time.sleep(1.2)
    done = ch.eval("document.querySelector('#goal-text').textContent")
    ok("PC ② 決まったとき、「決まった！ この「ほっ」と着地する終わり方が『Ⅴ-Ⅰ終止』」と、名前が出る", done.startswith("✓ 決まった！") and "『Ⅴ-Ⅰ終止』" in done, done)
    # ③ 技の詳細の「▶ 聴く」
    ch.eval("window.__aud.length = 0")
    ch.eval("[...document.querySelectorAll('#trick-list li.clickable')][0].click()")
    time.sleep(0.8)
    has = ch.eval("!!document.querySelector('#td-listen')")
    ok("PC ③ 技の詳細に、「▶ 聴く」", has)
    if has:
        ch.eval("document.querySelector('#td-listen').click()")
        time.sleep(0.5)
        aud = jeval(ch, "window.__aud")
        ok("PC ③ 押すと、その技の和音が、順に鳴る（2つ以上）", len(aud) >= 2 and all(a[0] for a in aud), str(aud))
        ch.wait_for("!__app.example", timeout=12)
        time.sleep(0.3)
        check("PC ③ 聴き終わると、状態が戻る（詳細は開いたまま・演奏は、続く）", jeval(ch, "[__app.example, __app.state, __app.engine.playing]"), [False, "trickdetail", True])
        ch.eval("document.querySelector('#td-close').click()")
        time.sleep(0.4)
    check("PC ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_help(ch, port):
    open_game(ch, port)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.6)
    check("PC ④ はじめは、理論の助け ON（ボタンの文字・body）", jeval(ch, "[document.querySelector('#btn-help').textContent, document.body.classList.contains('help-off')]"), ["理論の助け ON", False])
    ch.eval("(() => { const G = __app.game, t = __app.table; G.clear(); ['Ⅰ', 'Ⅱm7', 'Ⅴ7', 'Ⅵm7'].forEach((n, i) => G.place(i, t.byName(n).id)); })()")
    time.sleep(1.0)
    vis = lambda sel: ch.eval("(() => { const e = document.querySelector(%r); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; })()" % sel)
    ok("PC ④ ON: 「理由」の欄・フリープレイのガイドの文が、見える", vis('#why') and vis('#guide .ht'))
    ch.eval("document.querySelector('#btn-help').click()")
    time.sleep(0.3)
    check("PC ④ 押すと、OFF（ボタンの文字・body・aria-pressed）", jeval(ch, "[document.querySelector('#btn-help').textContent, document.body.classList.contains('help-off'), document.querySelector('#btn-help').getAttribute('aria-pressed')]"), ["理論の助け OFF", True, "false"])
    ok("PC ④ OFF: 「理由」の欄・フリープレイのガイドの文が、かくれる。得点・技の一覧は、見える", not vis('#why') and not vis('#guide .ht') and vis('#trick-list') and vis('#score-num'))
    check("PC ④ OFF は、保存される", jeval(ch, "JSON.parse(localStorage.getItem('chordlines.v1') || '{}').help"), False)
    # 読み込み直しても、OFF のまま
    ch.open("http://127.0.0.1:%d/index.html" % port)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.5)
    check("PC ④ 読み込み直しても、OFF のまま", jeval(ch, "[document.querySelector('#btn-help').textContent, document.body.classList.contains('help-off')]"), ["理論の助け OFF", True])
    # チュートリアルの案内は、OFF でも、見える
    ch.eval("__app.startStage(__stages[1], 'tutorial')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.6)
    ok("PC ④ OFF でも、チュートリアルの案内（「▶ お手本を聴く」・「▶ 説明のスライドを見る」）は、見える", vis('#btn-listen') and vis('#btn-slides'))
    ch.eval("document.querySelector('#btn-help').click()")
    time.sleep(0.3)
    check("PC ④ もう一度押すと、ON に戻る", jeval(ch, "[document.querySelector('#btn-help').textContent, document.body.classList.contains('help-off'), JSON.parse(localStorage.getItem('chordlines.v1') || '{}').help]"), ["理論の助け ON", False, True])
    check("PC ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_phone(ch, port):
    open_game(ch, port)
    ch.eval("__app.startStage(__stages[1], 'tutorial')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(1.0)
    vw = ch.eval("window.innerWidth")
    r = jeval(ch, "(() => { const g = document.querySelector('#goal-chip').getBoundingClientRect(), b = document.querySelector('#btn-listen'); const bb = b ? b.getBoundingClientRect() : null; return [g.left, g.right, g.height, bb ? [bb.left, bb.right, bb.height] : null, getComputedStyle(document.querySelector('#guide')).visibility]; })()")
    ok("スマホ縦 ⑤ 目標の文が、画面の幅に収まる（はみ出さない）", r[0] >= 0 and r[1] <= vw + 1, str(r))
    # 2026-12-01 夜: スマホのチュートリアルは、ガイドの欄（シート）をやめて、説明のスライドにした。「▶ お手本を聴く」は、スライドの下にある
    ch.eval("__app.slides.open(__stages[1])")
    time.sleep(0.5)
    b = jeval(ch, "(() => { const e = document.querySelector('#sl-listen'); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.right, r.height, r.bottom <= window.innerHeight]; })()")
    ok("スマホ縦 ⑤ 説明のスライドの下に「▶ お手本を聴く」がある。指で押せる高さ（28px 以上）・画面の中", b is not None and b[2] >= 28 and b[0] >= 0 and b[1] <= vw + 1 and b[3], str(b))
    ch.eval("__app.slides.close()")
    check("スマホ縦 ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def main():
    if not chrome_available():
        print("test_round16_ui: Chrome がないので省略")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=1280, height=720) as ch:
            scenario_audio(ch, port)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_help(ch, port)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_phone(ch, port)
    finally:
        srv.shutdown()
    print("test_round16_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
