#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第50弾（2026-12-31。2人目の参加者の観察で分かったこと）を、本物の Chrome・マウス・指で確かめる。
  ① 理論の基礎: まだ終わっていないことが、いつも下の欄に「残り …」で出る。押せない「次へ」を押すと、一覧が出て、まだ押していない所に黄色の枠が付く（2人目が、何が残っているのか分からずに止まった2枚を、同じ順で操作する）/ クイズの答えが分かる枠は、付けない
  ② 調査で通す1枚: テストにもチュートリアルにも出てこない「増・減」「移動ドと固定ド」を通さない（まとめの文からも外す）。ふだんの「音楽理論の基礎」には、これまでどおりある
  ③ 静かな場所で、音を出して: 同意の確認・番号のページ（音を1回鳴らすまで「次へ」は進まない。鳴らせなくても、行き止まりにはならない）・学習の案内・続きの画面
  ④ 操作の練習: 手順が残っているうちに「できた！ 次へ」を押すと、残っている手順が文で出る。終えると進める
実行:  python3 tools/host_tests/test_round50_ui.py [rest|skip|quiet|ops]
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
from game_driver import serve, center, click, slot_xy, drag_piece_to_slot, move_board_piece  # noqa: E402

PHONE = dict(mobile=True, touch=True, dpr=2)
SIZES = {"Mac": dict(width=1440, height=757), "スマホ縦": dict(width=402, height=654, **PHONE), "小さいスマホ": dict(width=317, height=516, **PHONE), "スマホ横": dict(width=844, height=390, **PHONE)}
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


def study(ch, q="", consent=True):
    """consent=True: 同意のページまで（まだ、印を付けていない）"""
    ch.open("http://127.0.0.1:%d/index.html?study=main&slides=0&tour=0&hints=0&cloud=off&opener=0%s" % (PORT, q), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(true).then(() => true)")
    ch.wait_for("!!document.querySelector(%s)" % json.dumps("#st-agree" if consent else "#st-continue"), timeout=60)


def jump(ch, p, go=True):
    ch.eval("__app.study.devJump(%s); true" % json.dumps(p))
    until(ch, "document.querySelector('#st-go') || document.querySelector('#st-next')")
    if go:
        ch.eval("document.querySelector('#st-go').click()")
        time.sleep(0.35)


PLAIN = "((e) => e ? e.textContent.replace(/[\\u200b\\ufeff]/g, '').replace(/\\u00a0/g, ' ').trim() : null)"


def text(ch, sel):
    return ch.eval("%s(document.querySelector(%s))" % (PLAIN, json.dumps(sel)))


def card(ch):
    return ch.eval("document.querySelector('#theory .th-card').dataset.card")


def start(ch, chap, cid):
    ch.eval("(() => { const T = __app.theory, c = T.chapters.find((x) => x.id === %s); T.start(c.id, c.cards.findIndex((x) => x.id === %s)); return true; })()" % (json.dumps(chap), json.dumps(cid)))
    time.sleep(0.35)


# 押せない「次へ」を押したあとの、一覧の札: [見えているか, 見出し, 行, 札がカードの中か, 札と「次へ」が重ならないか]
MSG = """(() => { const P = %s; const m = document.querySelector('#theory .th-lockmsg'), c = document.querySelector('#theory .th-card').getBoundingClientRect(), n = document.querySelector('#th-next').getBoundingClientRect();
  if (!m) return null; const r = m.getBoundingClientRect(); return { show: m.classList.contains('show'), head: P(m.querySelector('b')), rows: [...m.querySelectorAll('li')].map(P), inside: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1 && r.left >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, clear: r.right <= n.left + 1 || r.left >= n.right - 1 || r.bottom <= n.top + 1 || r.top >= n.bottom - 1, font: parseFloat(getComputedStyle(m).fontSize) }; })()""" % PLAIN
# 黄色の枠が付いている所（上の「◀ 戻る」以外）
CUES = "[...document.querySelectorAll('#theory .th-body .th-cue')].map(%s)" % PLAIN
SEEN = "((sel) => { const e = document.querySelector(sel), b = document.querySelector('#theory .th-body').getBoundingClientRect(); if (!e) return false; const r = e.getBoundingClientRect(); return r.bottom > b.top + 2 && r.top < b.bottom - 2; })"


# ---------------------------------------------------------------- ① 何が残っているか
def s_rest(size):
    touch = size != "Mac"
    L = "① %s: " % size
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&fresh=1&pid=T5001")
        jump(ch, "learn_theory")
        until(ch, "__app.theory.isOpen")
        check(L + "最初の1枚は「この画面の使い方」・下の欄に「残り」と、まだ押していない最初のこと", [card(ch), text(ch, "#theory .th-task").startswith("残り"), "青い" in text(ch, "#theory .th-task")], ["c1-0", True, True])
        # 2人目の操作: 青い言葉を押さずに、マスを押して「次へ」
        press(ch, "#theory .tu-cells .iv-cell:nth-child(1)", touch)
        press(ch, "#th-next", touch)
        time.sleep(0.5)
        m = jeval(ch, MSG)
        ok(L + "マスだけ押して「次へ」: 進まずに「まだ終わっていないこと」の一覧が出る（青い下線の言葉・戻る）", card(ch) == "c1-0" and m and m["show"] and m["head"] == "まだ終わっていないこと" and any("青い" in r for r in m["rows"]), [card(ch), m])
        ok(L + "一覧は、カードと画面の中・「次へ」に重ならない・文字は 13px 以上", m and m["inside"] and m["clear"] and m["font"] >= 13, m)
        ok(L + "まだ押していない青い言葉に、黄色の枠が付く・見える所にある", ch.eval("document.querySelector('#theory .tu-try .gl-term').classList.contains('th-cue')") and ch.eval("%s('#theory .tu-try .gl-term')" % SEEN), jeval(ch, CUES))
        press(ch, "#theory .tu-try .gl-term", touch)
        check(L + "その言葉を押すと: 説明が開く・黄色の枠と一覧が消える", [until(ch, "document.body.classList.contains('gl-open')", 2), ch.eval("!!document.querySelector('#theory .tu-try .gl-term.th-cue')"), jeval(ch, MSG)["show"]], [True, False, False])
        time.sleep(0.35)
        (ch.tap if touch else lambda x, y: click(ch, x, y))(SIZES[size]["width"] / 2, SIZES[size]["height"] - 10)
        until(ch, "!document.body.classList.contains('gl-open')", 2)
        for sel in ("#theory .tu-cells .iv-cell:nth-child(2)", "#th-prev"):
            if text(ch, "#theory .th-task") != "✓ できました":
                press(ch, sel, touch)
        check(L + "全部終えると「✓ できました」・「次へ」が押せる", [text(ch, "#theory .th-task"), ch.eval("document.querySelector('#th-next').getAttribute('aria-disabled')")], ["✓ できました", "false"])
        press(ch, "#th-next", touch)
        check(L + "「次へ」で2枚目", card(ch), "c1-1")
        # 2人目が止まった、もう1枚: 3つのメジャーコードを押したあと、下のマイナーコードに気づかない
        start(ch, "c4", "c4-11")
        for d in (1, 4, 5):
            press(ch, '#theory .mm-pad[data-deg="%d"]' % d, touch)
        t = text(ch, "#theory .th-task")
        ok(L + "メジャーコードを3つ押したあと: 下の欄に「マイナーコード」と「クイズ」が残っていると出る（メジャーコードは、もう出ない）", "マイナー" in t and "クイズ" in t and "メジャー" not in t, t)
        press(ch, "#th-next", touch)
        time.sleep(0.6)
        m = jeval(ch, MSG)
        ok(L + "押せない「次へ」: 一覧に、マイナーコード3つと、クイズの残りの数", card(ch) == "c4-11" and m["show"] and len(m["rows"]) == 2 and "マイナー" in m["rows"][0] and "クイズ" in m["rows"][1] and m["inside"], m)
        check(L + "どれがマイナーかは、この1枚の問題なので、答えになる枠は付けない（図ぜんぶが光る）", jeval(ch, "[document.querySelectorAll('#theory .th-body .th-cue').length, document.querySelector('#theory .tw-majmin').classList.contains('nudge')]"), [0, True])
        ok(L + "その場所が、見える所にある", ch.eval("%s('#theory .mm-pad[data-deg=\"2\"]')" % SEEN))
        press(ch, '#theory .mm-pad[data-deg="2"]', touch)
        ok(L + "1つ押すと、下の欄の数が減る（あと2つ）", "マイナーコードを2つ" in text(ch, "#theory .th-task"), text(ch, "#theory .th-task"))
        # 答えのない図（全部を1回ずつ押す）では、まだ押していないものだけに枠
        start(ch, "c4", "c4-2")
        for d in (1, 2, 4):
            press(ch, '#theory .tc-pad[data-deg="%d"]' % d, touch)
        press(ch, "#th-next", touch)
        time.sleep(0.5)
        check(L + "全部を1回ずつ押す図: 黄色の枠は、まだ押していない 3・5・6・7番だけ", jeval(ch, "[...document.querySelectorAll('#theory .th-body .th-cue')].map((e) => e.dataset.deg)"), ["3", "5", "6", "7"])
        press(ch, '#theory .tc-pad[data-deg="3"]', touch)
        check(L + "1つ押すと、その枠だけ消える", jeval(ch, "[...document.querySelectorAll('#theory .th-body .th-cue')].map((e) => e.dataset.deg)"), ["5", "6", "7"])
        # 下の欄を押しても、同じ場所が光る
        start(ch, "c4", "c4-2")
        ok(L + "下の欄は、押せる（残っている場所が光る）", text(ch, "#theory .th-task").startswith("残り") or text(ch, "#theory .th-task").startswith("▼"))
        ch.eval("document.querySelector('#theory .th-body').scrollTop = 0")
        press(ch, "#theory .th-task", touch)
        time.sleep(0.5)
        ok(L + "下の欄を押すと、まだの所に黄色の枠", ch.eval("document.querySelectorAll('#theory .th-body .th-cue').length") >= 1 or ch.eval("document.querySelectorAll('#theory .tw.nudge').length") >= 1)
        ev = jeval(ch, "__app.recorder.lines().filter((l) => l.e === 'th_locked' || l.e === 'th_rest').map((l) => [l.e, l.card, l.left || ''])")
        ok(L + "記録に、どの1枚で・何が残っていたかが入る", ["th_locked", "c1-0"] in [e[:2] for e in ev] and any(e[0] == "th_locked" and e[1] == "c4-11" and "マイナー" in e[2] for e in ev) and any(e[0] == "th_rest" for e in ev), ev)
        # 通す1枚、全部: 下の欄の文が、はみ出さない・下の欄の高さが変わらない・「残り」に、必ず中身がある
        rows = jeval(ch, """(() => { const T = __app.theory, out = []; for (const k of Object.keys(T.store.tasks)) delete T.store.tasks[k];
          for (const c of T.chapters) for (let i = 0; i < c.cards.length; i++) { T.start(c.id, i); const b = document.querySelector('.th-task'), f = document.querySelector('.th-foot').getBoundingClientRect(), n = document.querySelector('#th-next').getBoundingClientRect(), r = b.getBoundingClientRect();
            out.push({ id: c.cards[i].id, none: b.classList.contains('none'), span: b.querySelector('span') ? b.querySelector('span').textContent : '', over: b.scrollWidth - b.clientWidth, foot: Math.round(f.height), nx: [Math.round(n.top), Math.round(n.bottom)].join(), hit: r.width > 0 && !(r.right <= n.left + 1 || r.left >= n.right - 1 || r.bottom <= n.top + 1 || r.top >= n.bottom - 1), left: T.rest().length, locked: document.querySelector('#th-next').classList.contains('locked') }); }
          return out; })()""")
        check(L + "通す%d枚の全部で: 下の欄の文が、はみ出さない・「次へ」に重ならない" % len(rows), [r["id"] for r in rows if r["over"] > 0 or r["hit"]], [])
        check(L + "課題のある1枚では、必ず「残り」の中身と一覧がある・課題のない1枚は、止めない", [r["id"] for r in rows if (r["locked"] and (not r["span"] or not r["left"])) or (r["none"] and r["locked"])], [])
        check(L + "課題のある1枚の下の欄の高さは、どれも同じ・「次へ」の高さは、課題のない1枚もふくめて同じ", [len({r["foot"] for r in rows if not r["none"]}), len({r["nx"] for r in rows})], [1, 1])
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ② 調査で通さない2枚
def s_skip(size):
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&fresh=1&pid=T5002")
        jump(ch, "learn_theory")
        until(ch, "__app.theory.isOpen")
        ids = jeval(ch, "__app.theory.chapters.flatMap((c) => c.cards.map((k) => k.id))")
        check("② 調査で通すのは 31枚（増・減・移動ドと固定ド・dim と aug は、通さない）", [len(ids), [k for k in ("c1-9", "c2-6", "c4-8") if k in ids]], [31, []])
        sm = jeval(ch, "__app.theory.chapters.map((c) => c.cards.filter((k) => k.summary).flatMap((k) => k.summary).join(' '))")
        check("② まとめにも、通していない1枚の言葉が残っていない", [w for w in ("『減』", "『増』", "固定ド", "移動ド", "（発展）") if any(w in s for s in sm)], [])
        dots = jeval(ch, "__app.theory.chapters.map((c) => { __app.theory.start(c.id, 0); return [c.cards.length, document.querySelectorAll('#theory .th-dot').length]; })")
        ok("② 進み具合の点の数も、通す枚数と同じ", all(a == b for a, b in dots), dots)
        # ふだんの「音楽理論の基礎」には、ある
        ch.open("http://127.0.0.1:%d/index.html?cloud=off&tour=0&slides=0" % PORT, auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        ch.eval("__app.theory.open(); true")
        until(ch, "__app.theory.isOpen")
        ids = jeval(ch, "__app.theory.chapters.flatMap((c) => c.cards.map((k) => k.id))")
        sm = " ".join(jeval(ch, "__app.theory.chapters.map((c) => c.cards.filter((k) => k.summary).flatMap((k) => k.summary).join(' '))"))
        check("② ふだんの「音楽理論の基礎」には、3枚ともある・まとめも、これまでどおり", [[k for k in ("c1-9", "c2-6", "c4-8") if k in ids], "『減』" in sm and "移動ド" in sm], [["c1-9", "c2-6", "c4-8"], True])
        ok("② ふだんの目次にも「静かで音を出せる場所がおすすめ」", "静かで音を出せる場所" in (text(ch, "#theory .th-soundhint") or ""), text(ch, "#theory .th-soundhint"))


# ---------------------------------------------------------------- ③ 静かな場所で、音を出して
def s_quiet(size):
    touch = size != "Mac"
    L = "③ %s: " % size
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&fresh=1&pid=T5003")
        checks_ = jeval(ch, "[...document.querySelectorAll('.st-check')].map(%s)" % PLAIN)
        check(L + "同意の確認は3つ・そのうち1つが「静かな場所で音を出せます」", [len(checks_), sum("静かな場所で音を出せます" in c for c in checks_)], [3, 1])
        press(ch, "#st-consent-0", touch); press(ch, "#st-consent-2", touch)
        check(L + "静かな場所の確認に印がないと、始められない", ch.eval("document.querySelector('#st-agree').disabled"), True)
        press(ch, "#st-consent-1", touch); press(ch, "#st-agree", touch)
        until(ch, "document.querySelector('#st-sound')")
        time.sleep(0.3)
        vis = "((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(), m = document.querySelector('.st-main').getBoundingClientRect(); return r.top >= m.top - 1 && r.bottom <= m.bottom + 1; })"
        ok(L + "番号のページ: 「テレビや音楽を消して、静かな場所で」が、スクロールしなくても見える", "テレビや音楽を消して、静かな場所で" in text(ch, ".st-place .st-lead") and ch.eval("%s('.st-place .st-lead')" % vis), text(ch, ".st-place"))
        if size != "小さいスマホ":                                   # 317×516（LINE の中のブラウザなど）では、音のボタンは少し下。「次へ」を押すと、そこまで動く（下で確かめる）
            ok(L + "番号のページ: 音のボタンも、スクロールしなくても見える", ch.eval("%s('#st-sound')" % vis))
        check(L + "黄色のボタンは「試しに音を鳴らす」だけ（「次へ」は、まだ灰色）", jeval(ch, "[[...document.querySelectorAll('#study .st-btn.primary')].filter((b) => b.getAttribute('aria-disabled') !== 'true').map((b) => b.id), document.querySelector('#st-next').getAttribute('aria-disabled')]"), [["st-sound"], "true"])
        press(ch, "#st-next", touch)
        time.sleep(0.3)
        ok(L + "音を鳴らす前に「次へ」: 進まずに、先に押すものを知らせる・そのボタンと文が、見える所にある", ch.eval("__app.study.phase") == "intro" and "先に「試しに音を鳴らす」を押してください" in text(ch, ".st-soundok") and ch.eval("%s('#st-sound') && %s('.st-soundok')" % (vis, vis)), [ch.eval("__app.study.phase"), text(ch, ".st-soundok")])
        press(ch, "#st-sound", touch)
        time.sleep(0.2)
        check(L + "1回鳴らすと「次へ」が黄色になる・記録に残る", jeval(ch, "[document.querySelector('#st-next').getAttribute('aria-disabled') === 'true', [...document.querySelectorAll('#study .st-btn.primary')].map((b) => b.id), __app.recorder.lines().filter((l) => l.e === 'study_sound').map((l) => l.ok)]"), [False, ["st-next"], [1]])
        press(ch, "#st-next", touch)
        ok(L + "次へ進む（アンケート）", until(ch, "__app.study.phase === 'bg'"))
        jump(ch, "learn_theory", go=False)
        ok(L + "学習の案内にも「テレビや音楽は消して、静かな場所で」", "テレビや音楽は消して、静かな場所で" in text(ch, ".st-card"), text(ch, ".st-card")[:200])
        study(ch, "&pid=T5003", consent=False)
        ok(L + "続きの画面にも「静かで音を出せる場所で」", "静かで音を出せる場所で" in text(ch, ".st-card"), text(ch, ".st-card")[:200])
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])
        # 音を鳴らせない端末でも、行き止まりにならない
        study(ch, "&fresh=1&pid=T5004")
        ch.eval("__app.study.host.soundCheck = () => false; true")
        for i in range(3):
            press(ch, "#st-consent-%d" % i, touch)
        press(ch, "#st-agree", touch)
        until(ch, "document.querySelector('#st-sound')")
        press(ch, "#st-sound", touch)
        ok(L + "鳴らせなかったとき: 確かめることが出る", "鳴らせませんでした" in text(ch, ".st-soundok"), text(ch, ".st-soundok"))
        press(ch, "#st-next", touch)
        ok(L + "鳴らせなかったときも、1回押せば進める", until(ch, "__app.study.phase === 'bg'"))


# ---------------------------------------------------------------- ④ 操作の練習: まだ残っている手順
def s_ops(size):
    touch = size != "Mac"
    L = "④ %s: " % size
    with ChromeSession(**SIZES[size]) as ch:
        study(ch, "&fresh=1&pid=T5005")
        jump(ch, "pre_ops", go=False)
        check(L + "案内のページに、押せない見本の駒を出さない", jeval(ch, "[document.querySelectorAll('.st-card .sl-pc, .st-card .pz, .st-card .sl-cell').length, document.querySelector('#st-go').textContent]"), [0, "練習を始める ▶"])
        press(ch, "#st-go", touch)
        until(ch, "__app.state === 'play' && __app.study.ops")
        time.sleep(0.8)
        press(ch, "#btn-build-done", touch)
        check(L + "何もしないで「できた！ 次へ」: 残っている3つの手順と、今の手順のやり方", [ch.eval("__app.study.phase"), text(ch, "#bv-note").startswith("まだ「置く」「動かす」「外す」が残っています。")], ["pre_ops", True])
        for k, n in enumerate(("Ⅰ", "Ⅳ", "Ⅴ")):
            if touch:
                cid = ch.eval("__app.table.byName(%s).id" % json.dumps(n))
                press(ch, '.pc[data-id="%d"]' % cid, True)
                x, y = slot_xy(ch, k)
                ch.tap(x, y)
                time.sleep(0.3)
            else:
                drag_piece_to_slot(ch, n, k)
                time.sleep(0.25)
        check(L + "3つ置いた", jeval(ch, "__app.study.ops.tracker.counts"), {"place": 3, "move": 0, "remove": 0})
        press(ch, "#btn-build-done", touch)
        got = text(ch, "#bv-note")
        check(L + "置いただけで「できた！ 次へ」: 「動かす」「外す」が残っていると出る・その2つの札が光る・進まない", [got, jeval(ch, "[...document.querySelectorAll('.bv-step.nudge')].map((e) => e.dataset.step)"), ch.eval("__app.study.phase")], ["まだ「動かす」「外す」が残っています。置いた駒を別のマスへドラッグします。", ["move", "remove"], "pre_ops"])
        r = jeval(ch, "(() => { const n = document.querySelector('#bv-note'), r = n.getBoundingClientRect(), b = document.querySelector('#melody-roll').getBoundingClientRect(); return [getComputedStyle(n).display !== 'none', r.left >= b.left - 1 && r.right <= b.right + 1 && r.bottom <= b.bottom + 1, n.scrollWidth - n.clientWidth <= 1]; })()")
        check(L + "その文が見える・帯からはみ出さない", r, [True, True, True])
        a, b = slot_xy(ch, 0), slot_xy(ch, 5)
        (ch.touch_drag(a[0], a[1], b[0], b[1]) if touch else move_board_piece(ch, 0, b))
        time.sleep(0.4)
        press(ch, "#btn-build-done", touch)
        check(L + "動かしたあと: 残りは「外す」だけ", text(ch, "#bv-note"), "まだ「外す」が残っています。駒をマスの外へドラッグして離すと外れます。")
        a, c = slot_xy(ch, 5), center(ch, "#tray-wrap")
        (ch.touch_drag(a[0], a[1], c[0], c[1]) if touch else move_board_piece(ch, 5, c))
        time.sleep(0.4)
        check(L + "3つとも終えると、押せる", jeval(ch, "[document.querySelector('#btn-build-done').getAttribute('aria-disabled'), document.querySelector('#bv-note').textContent.includes('大丈夫')]"), ["false", True])
        press(ch, "#btn-build-done", touch)
        ok(L + "次の段階（事前テスト）へ進む", until(ch, "__app.study.phase === 'pre_prac'"), ch.eval("__app.study.phase"))
        check(L + "練習を終えた記録（置く 3・動かす 1・外す 1）", jeval(ch, "(({ complete, place, move, remove }) => [complete, place, move, remove])(__app.study.state.ops)"), [1, 3, 1, 1])
        check(L + "JS のエラーなし", jeval(ch, "window.__errors || []"), [])


def main():
    global PORT
    if not chrome_available():
        print("Chrome がないため省略します")
        return 0
    srv, PORT = serve()
    want = sys.argv[1:]
    jobs = []
    for key, fn, sizes in (("rest", s_rest, list(SIZES)), ("skip", s_skip, ["Mac"]), ("quiet", s_quiet, list(SIZES)), ("ops", s_ops, list(SIZES))):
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
    print("test_round50_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
