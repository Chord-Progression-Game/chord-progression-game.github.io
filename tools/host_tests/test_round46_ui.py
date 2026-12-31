#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第46弾（2026-12-29 夜。スマホで最初から最後まで通したあとの、2回目のご指摘）を、本物の Chrome・マウス・指で確かめる。
  ① 切り替わり方: 「次へ」を押すと、前の画面のまま扉がフェードインして、画面いっぱいに出きってから後ろが替わり、フェードアウトすると次の画面になっている（1コマずつ調べる）。
     続けて2回押しても、1つしか進まない。調査のページ → 質問・課題の結果 → テスト・理論の基礎 → クイズ・自由な時間 → 質問・操作の練習 → テスト・チュートリアルの最後 → 自由な時間 の6通り
  ② アンケートの扉: 「アンケート」と「〜についてのアンケートです。」だけ（「テスト」「正解」「間違い」の言葉を出さない）・約3秒
  ③ 自由に作る時間: 残り3分になったら終われる。それまでは、ボタンに「残り3分から終われます」
  ④ メロディの課題の結果: 「合った場所」と「コード進行の得点」の2つ（全部同じコードなら 8/8 でも 0点）
  ⑤ 理論の基礎の上の欄: 章の名前・1枚の題が切れない（調査で「第3章 色々」と切れていた）
  ⑥ 指で押したとき、画面ぜんぶが青く光らない（Android）
  文の折れ方は test_safari_ui.py（Safari と同じエンジン）、問題の選択肢は game/test/study.test.js が調べる
実行:  python3 tools/host_tests/test_round46_ui.py [switch|ask|compose|axes|head|tap]
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1"
PHONE = dict(mobile=True, touch=True, dpr=2, ua=UA)
SIZES = {"Mac": dict(width=1440, height=740), "スマホ縦": dict(width=402, height=654, **PHONE), "小さいスマホ": dict(width=317, height=516, **PHONE), "スマホ横": dict(width=874, height=292, **PHONE)}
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


def until(ch, expr, sec=20.0):
    end = time.time() + sec
    while time.time() < end:
        if ch.eval("!!(%s)" % expr):
            return True
        time.sleep(0.04)
    return False


def press(ch, sel, touch, times=1):
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()" % sel)
    time.sleep(0.08)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    for _ in range(times):                                                  # 同じ場所を、続けて押す（2回目は、出はじめた扉が受ける）
        (ch.tap if touch else lambda x, y: click(ch, x, y))(c[0], c[1])
        time.sleep(0.03)


def begin(ch, q):
    ch.open("http://127.0.0.1:%d/index.html?study=main&slides=0&tour=0&hints=0&cloud=off&fresh=1&%s" % (PORT, q), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'study'", timeout=60)
    until(ch, "document.querySelector('#st-agree')")


def agree(ch, touch):
    for s in ("#st-consent-0", "#st-consent-1", "#st-consent-2", "#st-agree"):
        press(ch, s, touch)
    until(ch, "document.querySelector('#st-pidbig')")


def door_over(ch, sec=6):
    return until(ch, "!document.querySelector('#study-opener')", sec)


def jump(ch, p):
    ch.eval("__app.study.devJump(%r); true" % p)
    time.sleep(0.1)
    door_over(ch)
    until(ch, "document.querySelector('#st-go') || document.querySelector('#st-next') || document.querySelector('.st-form') || document.querySelector('.st-card')", 4)


def place(ch, names):
    for i, n in enumerate(names):
        if n:
            ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (i, json.dumps(n)))
    time.sleep(0.35)


# 1コマごとに、扉の濃さと、後ろの画面が何かを書きとめる
FILM = """(() => { const rec = []; let on = true;
  const behind = () => { const w = document.querySelector('#study .st-wrap'); const t = w && w.querySelector('.st-h, .st-stem, .st-qtext');
    return [document.body.dataset.screen || '', __app.state, __app.theory && __app.theory.isOpen ? 'theory' : '', w ? w.dataset.phase : '', t ? t.textContent.replace(/[\\u200b\\ufeff]/g, '') : ''].join(' | '); };
  const step = () => { if (!on) return; const o = document.querySelector('#study-opener'), d = o && o.querySelector('.st-door'); rec.push([Math.round(performance.now()), o ? 1 : 0, d ? +(+getComputedStyle(d).opacity).toFixed(3) : 0, o && o.classList.contains('out') ? 1 : 0, behind()]); requestAnimationFrame(step); };
  window.__film = { rec, behind, stop() { on = false; } }; requestAnimationFrame(step); return true; })()"""


def filmed(ch, name, sel, touch, want_phase, times=2):
    """sel を押して（times 回続けて）、扉が消えるまでを1コマずつ調べる"""
    n0 = ch.eval("__app.recorder.lines().filter((l) => l.e === 'study_phase').length")
    ch.eval(FILM)
    time.sleep(0.15)
    before = ch.eval("window.__film.behind()")
    press(ch, sel, touch, times)
    came = until(ch, "document.querySelector('#study-opener')", 3)
    door_over(ch, 7)
    time.sleep(0.15)
    ch.eval("window.__film.stop(); true")
    after = ch.eval("window.__film.behind()")
    rec = jeval(ch, "window.__film.rec")
    first = next((i for i, r in enumerate(rec) if r[1]), None)
    if not came or first is None:
        ok("①%s: 扉が出る" % name, False, [came, len(rec)])
        return
    fade_in = [r for r in rec if r[1] and not r[3] and r[2] < 0.995]
    out = [r for r in rec if r[1] and r[3]]
    ok("①%s: 押すと、前の画面のまま扉がフェードインする（途中のコマが4つ以上・そのあいだ後ろは前の画面）" % name, len([r for r in fade_in if r[2] > 0]) >= 4 and all(r[4] == before for r in fade_in), [len(fade_in), before, sorted({r[4] for r in fade_in})])
    ok("①%s: 扉が出る前に、画面が替わらない" % name, all(r[4] == before for r in rec[:first]), sorted({r[4] for r in rec[:first]}))
    ok("①%s: 画面いっぱいに出きってから替わり、消えはじめるときには、もう次の画面" % name, after != before and len(out) >= 4 and all(r[4] == after for r in out), [before, after, sorted({r[4] for r in out})])
    hold = (out[0][0] - rec[first][0]) / 1000 if out else 0
    ok("①%s: 扉は、約3秒出ている" % name, 2.85 <= hold <= 3.6, round(hold, 2))
    phases = jeval(ch, "__app.recorder.lines().filter((l) => l.e === 'study_phase').map((l) => l.phase)")[n0:]
    check("①%s: 続けて%d回押しても、進むのは1つだけ" % (name, times), [phases, ch.eval("__app.study.phase")], [[want_phase], want_phase])


def scenario_switch(size):
    kw = SIZES[size]
    touch = bool(kw.get("touch"))
    with ChromeSession(**kw) as ch:
        begin(ch, "pid=T4601&skipms=1000&composemin=600")
        agree(ch, touch)
        press(ch, "#st-sound", touch); time.sleep(0.2)
        filmed(ch, " %s・番号のページ → アンケート" % size, "#st-next", touch, "bg")
        # 操作の練習（とちゅうでやめる = 2回押し）→ 事前テスト
        jump(ch, "pre_ops"); press(ch, "#st-go", touch); until(ch, "__app.state === 'play'"); time.sleep(0.8)
        ch.eval("[...document.querySelectorAll('#melody-roll button')].find((e) => e.textContent.includes('練習をここで終わる')).id = 't46-give'; true")
        press(ch, "#t46-give", touch); time.sleep(0.4)
        filmed(ch, " %s・操作の練習 → 事前テスト" % size, "#t46-give", touch, "pre_prac", 1)
        # メロディの課題の結果 → 知識テスト
        press(ch, "#st-go", touch); until(ch, "__app.state === 'play'"); time.sleep(0.8)
        place(ch, ["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ", "Ⅳ", "Ⅴ", "Ⅰ"])
        press(ch, "#btn-melody-done", touch); until(ch, "document.querySelector('.st-pstrip')"); time.sleep(0.3)
        ok("①%s: 課題の画面から結果へは、扉を出さない" % size, not ch.eval("!!document.querySelector('#study-opener')"))
        filmed(ch, " %s・課題の結果 → 知識テスト" % size, "#st-next", touch, "pre_test")
        ch.eval("__app.study.devFill(); true")
        # 理論の基礎の最後の1枚 → クイズ
        jump(ch, "learn_theory"); press(ch, "#st-go", touch); until(ch, "__app.theory.isOpen"); time.sleep(0.4)
        ch.eval("__app.theory.start('c4', __app.theory.chapters[3].cards.length - 1); true"); time.sleep(0.4)
        filmed(ch, " %s・理論の基礎 → クイズ" % size, "#th-next", touch, "mid")
        # チュートリアルの最後のステージ → 自由な時間
        ch.eval("__app.clearDelayOverride = 300; __app.study.state.tutorialIndex = 7; true")
        jump(ch, "learn_tutorial"); press(ch, "#st-go", touch); until(ch, "__app.state === 'play' && __app.game.stage.id === 't07'"); time.sleep(0.8)
        sol = jeval(ch, "__app.game.stage.solution")
        for i, n in sol:
            ch.eval("__app.game.place(%d, __app.table.byName(%s).id); true" % (i, json.dumps(n)))
        until(ch, "document.querySelector('#result-btns button.primary') && document.querySelector('#result-btns button.primary').getClientRects().length", 12); time.sleep(0.5)
        filmed(ch, " %s・チュートリアルの最後 → 自由な時間" % size, "#result-btns button.primary", touch, "free_compose")
        # 自由な時間 → アンケート
        press(ch, "#st-go", touch); until(ch, "__app.state === 'play'"); until(ch, "!document.querySelector('#btn-clear-next').disabled", 5); time.sleep(0.4)
        filmed(ch, " %s・自由な時間 → アンケート" % size, "#btn-clear-next", touch, "selfpost")
        check("①%s: 自由な時間が終わったら、ゲームの画面は残らない" % size, jeval(ch, "[__app.state, document.body.classList.contains('study-compose')]"), ["study", False])
        check("①%s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ② アンケートの扉
def scenario_ask():
    with ChromeSession(**SIZES["スマホ縦"]) as ch:
        begin(ch, "pid=T4602&dev=1")
        got, ms = [], []
        for p in ("bg", "selfpost", "post_survey"):
            ch.eval("__app.study.devJump(%r); true" % p); time.sleep(0.6)
            got.append(jeval(ch, "[...document.querySelectorAll('#study-opener p')].map((e) => e.textContent.replace(/[\\u200b\\ufeff]/g, ''))"))
            door_over(ch)
        check("② アンケートの扉は、2行だけ", got, [["アンケート", "音楽の経験についてのアンケートです。"], ["アンケート", "今の気持ちについてのアンケートです。"], ["アンケート", "感想についてのアンケートです。"]])
        ok("② 「テスト」「正解」「間違い」「問題」の言葉を出さない", not any(w in "".join(sum(got, [])) for w in ("テスト", "正解", "間違", "問題", "答え")), got)
        ms = jeval(ch, "__app.recorder.lines().filter((l) => l.e === 'study_opener' && l.how === 'auto').map((l) => l.ms)")
        ok("② 押さなければ、3秒たってから消えはじめる", len(ms) == 3 and all(2980 <= m <= 3600 for m in ms), ms)


# ---------------------------------------------------------------- ③ 自由に作る時間
def scenario_compose():
    for size in ("スマホ縦", "Mac"):
        kw = SIZES[size]; touch = bool(kw.get("touch"))
        with ChromeSession(**kw) as ch:
            begin(ch, "pid=T4603&opener=0")
            jump(ch, "free_compose")
            press(ch, "#st-go", touch); until(ch, "__app.state === 'play'"); time.sleep(0.7)
            bar = "(() => { const b = document.querySelector('#btn-clear-next'), r = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(b); const t = g.getBoundingClientRect(); return [b.textContent.trim(), b.disabled, r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && t.left >= r.left && t.right <= r.right, document.querySelector('#clear-bar').textContent]; })()"
            a = jeval(ch, bar)
            ok("③ %s: 始まり: 「残り3分から終われます」（押せない）・残り 4:00" % size, a[0] == "残り3分から終われます" and a[1] and a[2] and ("残り 4:0" in a[3] or "残り 3:5" in a[3]), a)
            ch.eval("__app.study.composing.t0 -= 57500; true"); time.sleep(0.7)
            b = jeval(ch, bar)
            ok("③ %s: 残り3分になる前は、まだ押せない" % size, b[1] and b[0] == a[0], b)
            ch.eval("__app.study.composing.t0 -= 2500; true"); time.sleep(0.8)
            c = jeval(ch, bar)
            ok("③ %s: 残り3分になったら「この時間を終わる ▶」が押せる" % size, c[0] == "この時間を終わる ▶" and not c[1] and c[2] and ("残り 2:5" in c[3] or "残り 3:0" in c[3]), c)
            press(ch, "#btn-clear-next", touch)
            check("③ %s: 押すと、次（アンケート）へ" % size, [until(ch, "__app.study.phase === 'selfpost'", 4), jeval(ch, "window.__errors || []")], [True, []])


# ---------------------------------------------------------------- ④ メロディの課題の、2つの数
def scenario_axes():
    for size in ("スマホ縦", "Mac"):
        kw = SIZES[size]; touch = bool(kw.get("touch"))
        with ChromeSession(**kw) as ch:
            begin(ch, "pid=T4604&opener=0")
            out = {}
            for kind, names in (("pre", ["Ⅱm"] * 8), ("post", ["Ⅳ", "Ⅴ", "Ⅲm", "Ⅵm", "Ⅱm", "Ⅴ", "Ⅰ", "Ⅰ"])):
                jump(ch, kind + "_prac"); press(ch, "#st-go", touch); until(ch, "__app.state === 'play'"); time.sleep(0.7)
                ok("④ %s・%s: 置いている最中は、点を出さない" % (size, kind), not ch.eval("[...document.querySelectorAll('#scorebox, #tricks, .fx-card, .stamp')].some((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.05)"))
                place(ch, names)
                press(ch, "#btn-melody-done", touch); until(ch, "document.querySelector('.st-pstrip')"); time.sleep(0.2)
                out[kind] = jeval(ch, "[[...document.querySelectorAll('.st-scores .st-score')].map((e) => [e.querySelector('small').textContent, e.querySelector('b').textContent]), __app.study.state.practical.%s.score, document.querySelector('.st-main').scrollWidth - document.querySelector('.st-main').clientWidth, document.querySelector('.st-main').textContent.replace(/[\\u200b\\ufeff]/g, '')]" % kind)
            a, b = out["pre"], out["post"]
            check("④ %s: 全部 Ⅱm: 合った場所は多くても、コード進行の得点は 0点" % size, [[x[0] for x in a[0]], a[0][1][1], a[1]], [["メロディに合った場所", "コード進行の得点"], "0", 0])
            ok("④ %s: 合うコードで進行になっていれば、両方高い（8か所・800点以上）" % size, b[0][0][1] == "8" and int(b[0][1][1]) >= 800 and b[1] == int(b[0][1][1]), b[:2])
            ok("④ %s: 説明にも、2つのことが書いてある・技の名前は出さない（事後の課題のヒントになるため）" % size, "同じコードだけを並べると0点" in a[3] and "コードとぶつかって" in a[3] and not any(w in b[3] for w in ("王道進行", "ツーファイブワン")), b[3][:200])
            ok("④ %s: 事後は、学ぶ前と今を2つとも比べられる" % size, b[3].count("学ぶ前") >= 2 and "合った場所" in b[3] and "得点" in b[3], b[3][:300])
            ok("④ %s: 横にはみ出さない・エラーなし" % size, a[2] <= 0 and b[2] <= 0 and jeval(ch, "window.__errors || []") == [], [a[2], b[2]])


# ---------------------------------------------------------------- ⑤ 理論の基礎の上の欄
HEAD = """(() => { const h = document.querySelector('#theory .th-head'), out = [], H = h.getBoundingClientRect();
  for (const e of h.querySelectorAll('*')) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || !e.getClientRects().length) continue;
    const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); let p = e, cut = 0;
    while (p && p !== h.parentElement) { const b = p.getBoundingClientRect(); if (getComputedStyle(p).overflowX !== 'visible' || p === h) cut = Math.max(cut, r.right - b.right, b.left - r.left, r.bottom - b.bottom - 2); p = p.parentElement; }
    if (cut > 1) out.push([e.textContent, Math.round(cut)]); }
  return out.concat(H.right > innerWidth + 0.5 ? [['欄がはみ出す', Math.round(H.right)]] : []); })()"""


def scenario_head(size, dev):
    kw = SIZES[size]; touch = bool(kw.get("touch"))
    with ChromeSession(**kw) as ch:
        begin(ch, "pid=T4605&opener=0" + ("&dev=1" if dev else ""))
        jump(ch, "learn_theory"); press(ch, "#st-go", touch); until(ch, "__app.theory.isOpen"); time.sleep(0.3)
        n = jeval(ch, "__app.theory.chapters.map((c) => [c.id, c.cards.length, c.title])")
        bad, seen = [], set()
        for cid, k, title in n:
            for i in range(k):
                ch.eval("__app.theory.start(%r, %d); true" % (cid, i)); time.sleep(0.02)
                bad += [[cid, i] + x for x in jeval(ch, HEAD)]
            seen.add(title in ch.eval("document.querySelector('#theory .th-head').textContent.replace(/[\\u200b\\ufeff]/g, '')"))
        check("⑤ %s%s: 理論の基礎の%d枚で、章の名前・題・ボタンが切れない（章の名前は全部出る）" % (size, "・開発用" if dev else "", sum(x[1] for x in n)), [bad, seen], [[], {True}])


# ---------------------------------------------------------------- ⑥ 指で押したときの光り方
def scenario_tap():
    with ChromeSession(**SIZES["スマホ縦"]) as ch:
        begin(ch, "pid=T4606&opener=0")
        r = jeval(ch, "['html', '#slides', '#theory', '#study', '#ui', '#howto'].map((s) => { const e = document.querySelector(s); return [s, e ? getComputedStyle(e).webkitTapHighlightColor : 'なし']; })")
        ok("⑥ 窓ぜんぶは、押しても光らない（透明）", all(x[1] in ("rgba(0, 0, 0, 0)", "transparent", "なし") for x in r) and sum(x[1] != "なし" for x in r) >= 5, r)
        b = jeval(ch, "getComputedStyle(document.querySelector('#st-agree')).webkitTapHighlightColor")
        check("⑥ ボタンは、うすい茶色（青にしない）", b, "rgba(120, 110, 90, 0.3)")


def main():
    global PORT
    parts = {"switch": [lambda: scenario_switch("Mac"), lambda: scenario_switch("スマホ縦")], "ask": [scenario_ask], "compose": [scenario_compose], "axes": [scenario_axes],
             "head": [lambda: (scenario_head("スマホ縦", False), scenario_head("小さいスマホ", True)), lambda: (scenario_head("スマホ横", True), scenario_head("Mac", False))], "tap": [scenario_tap]}
    only = [a for a in sys.argv[1:] if a in parts] or list(parts)
    if not chrome_available():
        print("test_round46_ui: Chrome がないので、省略")
        return 0
    srv, PORT = serve()
    errs = []
    try:
        for name in only:
            t0 = time.time()

            def run(fn):
                try:
                    fn()
                except Exception as e:          # noqa: BLE001 別の並びで動いている検査を、止めない
                    errs.append("%s: %r" % (name, e))
            ts = [threading.Thread(target=run, args=(f,)) for f in parts[name]]
            for t in ts:
                t.start()
            for t in ts:
                t.join()
            if len(only) < len(parts) or os.environ.get("TIMES"):
                print("  （%s %.0f秒）" % (name, time.time() - t0))
    finally:
        srv.shutdown()
    for e in errs:
        ok("途中で止まった", False, e)
    print("test_round46_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
