#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第28弾（2026-12-08 のご指摘: 「増5度も追加・足りない部分・UI/UX の徹底的なデバッグ」）: 「音楽理論の基礎」の直し。本物の Chrome・本物のマウス・指・キーで確かめる。
  ① 増5度（増・減の1枚。ほかは test_round27_ui.py）: 用語集に 増4度・増5度・オクターブ がある・文の中の青い下線から、説明が開く
  ② オクターブ（足りなかった基本の言葉）: 第1章の1枚目の文・「長・短・完全」の1枚の※
  ③ 5度の1枚（第4章）に、増5度（aug）の※
  ④ キーボード: Tab は、カードの中だけで回る（うしろの画面に逃げない）・閉じると、「知る」のボタンにもどる・aria-modal
  ⑤ 音が止まっていても、鍵盤を押した瞬間に、再開する（戻って最初の1回が、鳴らなかった）
  ⑥ 下の点・閉じるボタン: 見た目は小さいまま、指で押せる当たりが広い
  ⑦ 小さい文字が、読める大きさになった（音程の表の「半音N」・鍵盤の文字・黒鍵の名前）
実行:  python3 tools/host_tests/test_round28_ui.py
Chrome がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, click, open_game  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
fails = 0
checks = 0


def check(name, got, want):
    global fails, checks
    checks += 1
    if got == want:
        print("  ok  " + name)
    else:
        fails += 1
        print("FAIL " + name + ": got " + json.dumps(got, ensure_ascii=False) + " want " + json.dumps(want, ensure_ascii=False))


def ok(name, cond, info=""):
    global fails, checks
    checks += 1
    if cond:
        print("  ok  " + name)
    else:
        fails += 1
        print("FAIL " + name + ("" if info == "" else ": " + str(info)))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def pos(ch, sel):
    return jeval(ch, "(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()" % json.dumps(sel))


def mclick(ch, sel, wait=0.25):
    p = pos(ch, sel)
    if not p:
        ok("見つかる: " + sel, False)
        return False
    click(ch, p[0], p[1])
    time.sleep(wait)
    return True


SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); }; en.__spy = 1; return 1; })()"""


def calls(ch):
    return jeval(ch, "__app.engine.__calls")


def go(ch, cid, i, wait=0.5):
    ch.eval("__app.theory.start(%r, %d)" % (cid, i))
    time.sleep(wait)


def tab(ch, shift=False):
    """ 本物の Tab キー（フォーカスが動く。windowsVirtualKeyCode が要る）"""
    ch.cdp.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Tab", "code": "Tab", "windowsVirtualKeyCode": 9, "nativeVirtualKeyCode": 9, "modifiers": 8 if shift else 0})
    ch.cdp.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Tab", "code": "Tab", "windowsVirtualKeyCode": 9, "nativeVirtualKeyCode": 9, "modifiers": 8 if shift else 0})


def popup_text(ch):
    return ch.eval("(document.querySelector('#gl-layer .gl-pop') || { textContent: '' }).textContent")


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval(SPY)
        # ---- ② オクターブ ----
        go(ch, "c1", 1)
        txt = ch.eval("document.querySelector('#theory .th-text').textContent")
        ok("② 第1章 音名の1枚: 「ド から次の ド までの距離が『オクターブ』です」", "『オクターブ』です" in txt and "次の ド までの距離" in txt, txt)
        check("② 『オクターブ』は、青い下線の用語", jeval(ch, "[...document.querySelectorAll('#theory .th-text .gl-term')].map((e) => e.textContent).filter((t) => t.includes('オクターブ'))"), ["オクターブ"])
        ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].find((e) => e.textContent.includes('オクターブ')).click()"); time.sleep(0.4)
        ok("② 『オクターブ』を押すと、説明が開く（8度・半音12つ）", "8度" in popup_text(ch) and "半音12つ" in popup_text(ch), popup_text(ch))
        ch.eval("document.querySelector('#gl-layer').click()"); time.sleep(0.2)
        go(ch, "c1", 7)
        check("② 「長・短・完全」の1枚: 本文が言っているので、※は重ねない（0）", jeval(ch, "document.querySelectorAll('#theory .th-notes li').length"), 0)
        # ---- ① 増4度・増5度の用語 ----
        go(ch, "c1", 8)
        check("① 増・減の1枚の文: 『減5度』『増5度』『増4度』が、青い下線の用語（同じ言葉は、1枚に1回だけ。2026-12-29）", jeval(ch, "[...new Set([...document.querySelectorAll('#theory .th-text .gl-term')].map((e) => e.textContent).filter((t) => /[減増][45]度/.test(t)))].sort()"), ["増4度", "増5度", "減5度"])
        ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].find((e) => e.textContent === '増5度').click()"); time.sleep(0.4)
        ok("① 『増5度』を押すと、説明が開く（半音8つ・短6度）。コード（aug）の話は、まだしない", all(x in popup_text(ch) for x in ("半音8つ", "短6度")) and "aug" not in popup_text(ch) and "コード" not in popup_text(ch), popup_text(ch))
        ch.eval("document.querySelector('#gl-layer').click()"); time.sleep(0.2)
        ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].find((e) => e.textContent === '増4度').click()"); time.sleep(0.4)
        ok("① 『増4度』を押すと、説明が開く（半音6つ・減5度）", "半音6つ" in popup_text(ch) and "減5度" in popup_text(ch), popup_text(ch))
        ch.eval("document.querySelector('#gl-layer').click()"); time.sleep(0.2)
        # ---- ③ 第4章の5度の1枚 ----
        go(ch, "c4", 4)
        check("③ 第4章「Ⅶ だけは特別」: ※は、名前の読み方の1つだけ（aug は、あとの「発展」の1枚ではじめて出す）", jeval(ch, "(() => { const li = [...document.querySelectorAll('#theory .th-notes li')].map((e) => e.textContent); return [li.length, li.join('').includes('フラットフィフス'), /aug|オーグメント/.test(li.join(''))]; })()"), [1, True, False])
        # ---- ④ Tab ----
        check("④ カードに、aria-modal がある", ch.eval("document.querySelector('#theory .th-card').getAttribute('aria-modal')"), "true")
        go(ch, "c1", 3)
        ch.eval("document.querySelector('#th-next').focus()")
        outside = 0
        seen = set()
        for _ in range(45):
            tab(ch)
            time.sleep(0.02)
            a = ch.eval("(() => { const e = document.activeElement; return e && e.closest('#theory .th-card') ? (e.id || e.className || e.tagName) : '__outside__'; })()")
            seen.add(a)
            if a == "__outside__":
                outside += 1
        check("④ Tab を 45回: フォーカスは、いつも、カードの中（うしろの画面に出ない）", outside, 0)
        ok("④ Tab で、カードの中のボタンを、いくつも通る（5つ以上）", len(seen) >= 5, sorted(seen))
        outside = 0
        for _ in range(45):
            tab(ch, True)
            time.sleep(0.02)
            a = ch.eval("(() => { const e = document.activeElement; return e && e.closest('#theory .th-card') ? 1 : 0; })()")
            if a != 1:
                outside += 1
        check("④ Shift+Tab を 45回: フォーカスは、いつも、カードの中", outside, 0)
        go(ch, "c1", 1)
        ch.eval("__app.theory.home()"); time.sleep(0.4)
        outside = 0
        for _ in range(20):
            tab(ch)
            time.sleep(0.02)
            if ch.eval("document.activeElement && document.activeElement.closest('#theory .th-card') ? 1 : 0") != 1:
                outside += 1
        check("④ 目次の画面でも、Tab は、カードの中だけで回る", outside, 0)
        ch.eval("document.querySelector('#th-close').click()"); time.sleep(0.6)
        check("④ 閉じると、タイトルの「知る」のボタンに、フォーカスが戻る", ch.eval("(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.act) || ''"), "theory")
        # ---- ⑤ 音が止まっていても、押した瞬間に再開する ----
        ch.eval("__app.theory.open({ chapter: 'c1', index: 1 })"); time.sleep(0.6)
        ch.eval("__app.engine.ctx.suspend()"); time.sleep(0.3)
        check("⑤ （準備）音の状態は、止まっている", ch.eval("__app.engine.ctx.state"), "suspended")
        n0 = len(calls(ch))
        mclick(ch, '#theory .tk-key[data-midi="60"]', 0.5)
        ok("⑤ 止まっていても、鍵盤を押すと、音を鳴らす指示が出る（戻って最初の1回も）", len(calls(ch)) == n0 + 1 and calls(ch)[-1] == [60], calls(ch)[n0:])
        check("⑤ そして、音の状態は、動いている（再開した）", ch.eval("__app.engine.ctx.state"), "running")
        # ---- ⑥⑦ 大きさ ----
        go(ch, "c1", 8)
        r = jeval(ch, "(() => { const f = (s) => [...document.querySelectorAll(s)].map((e) => parseFloat(getComputedStyle(e).fontSize)); return { cell: f('#theory .iv-cell small'), lb: f('#theory .tk-key .lb') }; })()")
        ok("⑦ パソコン: 音程の表の「半音N」は 10.5px 以上・鍵盤の文字も 11px 以上", min(r["cell"]) >= 10.5 and min(r["lb"]) >= 11, r)
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c1', index: 5 })"); time.sleep(0.7)
        ch.eval(SPY)
        # ---- ⑥ 下の点: 当たりが広い ----
        info = jeval(ch, """(() => { const d = [...document.querySelectorAll('#theory .th-dot')]; const out = [];
          for (const [j, e] of d.entries()) { const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const hit = (x, y) => { const t = document.elementFromPoint(x, y); return t === e; };
            out.push({ j, w: Math.round(r.width), h: Math.round(r.height), left: hit(cx - 9, cy), right: hit(cx + 9, cy), up: hit(cx, cy - 12), down: hit(cx, cy + 12) }); }
          return out; })()""")
        ok("⑥ %s: 下の点（%d個）は、見た目は小さい（幅 14px 以下）" % (label, len(info)), len(info) == 10 and all(x["w"] <= 14 for x in info), info[:2])
        bad = [x["j"] for x in info if not (x["left"] and x["right"] and x["up"] and x["down"])]
        ok("⑥ %s: どの点も、左右 9px・上下 12px 離れたところを押しても、その点に当たる（指で押せる）" % label, bad == [], bad)
        # 指で、点の少しはずれたところを押して、もどる
        p = jeval(ch, "(() => { const e = document.querySelectorAll('#theory .th-dot')[1]; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
        ch.tap(p[0] + 8, p[1] + 10); time.sleep(0.5)
        check("⑥ %s: 点の少し右下を指で押しても、その1枚（2枚目）に戻れる" % label, jeval(ch, "__app.theory.index"), 1)
        # 閉じるボタン
        r = jeval(ch, "(() => { const b = document.querySelector('#th-close').getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })()")
        ok("⑥ %s: 閉じるボタンは、指で押せる大きさ（32px 以上）" % label, min(r) >= 32, r)
        # ---- ⑦ 小さい文字 ----
        go(ch, "c1", 8)
        r = jeval(ch, "(() => { const f = (s) => [...document.querySelectorAll(s)].map((e) => parseFloat(getComputedStyle(e).fontSize)); return { cell: f('#theory .iv-cell small'), lb: f('#theory .tk-key .lb') }; })()")
        ok("⑦ %s: 音程の表の「半音N」は 10px 以上・鍵盤の文字も 10px 以上" % label, min(r["cell"]) >= 10 and min(r["lb"]) >= 10, r)
        go(ch, "c1", 5)
        r = jeval(ch, "[...document.querySelectorAll('#theory .tk-bname')].map((e) => parseFloat(getComputedStyle(e).fontSize))")
        ok("⑦ %s: 黒鍵の名前（C♯ / D♭）は 10px 以上" % label, len(r) >= 1 and min(r) >= 10, r)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def main():
    global fails, checks
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    srv, port = serve()
    try:
        run_pc(port)
        run_phone(port, 402, 874, "スマホ縦（402×874）")
        run_phone(port, 375, 667, "小さいスマホ縦（375×667）")
        run_phone(port, 844, 390, "スマホ横（844×390）")
    finally:
        srv.shutdown()
    print("test_round28_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
