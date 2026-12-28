#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第15弾（2026-12-01 夜）の画面のテスト。点が動いた理由の見せ方を、本物の Chrome で、ユーザーと同じ道すじ（駒を置く・外す・まとめて消す）で確かめる。
  ご指摘: 「点数に納得感が欲しい」= 知らない間にゲームが進む・何で点が取れたのか、そして下がったのかが、体験の中で分からない。
  ① 駒を置くと、その駒の頭の上に、「+点数 理由」の札が出る（技・ジャッジ・コンボなど。差の大きい順）。合計は、合計点の差と合う
  ② 駒を外すと、「−点数 なくなった」の札が出る（赤）
  ③ 右の「技」の欄の足し算が、合計と合う（種類ボーナス・高度なコードの行がある）
  ④ まとめて消す・プリセットで置く: 札は出ず、得点の横に、増減だけ（プリセットは、増減も出さない）
  ⑤ 札は、3枚まで・同じ駒の札は置きかわる・3.8秒で消える・ステージが変わると消える・札の層は、盤の操作の邪魔をしない（pointer-events: none）。札そのものは、クリック・タップで消せる（auto。2026-12-01 夜）
  ⑥ 演奏が技の範囲を通るあいだ、その技の行と、3D の囲みが、光る（hold）
  ⑦ スマホ（縦）: 札が、画面に収まる・上のバーにかからない
  ⑧ 札の技の名前は、切られない（長い名前は折り返す。「（…）」はひとかたまり）・札は、下の道具の行（演奏 ON・全部消す…）にかからない。PC・スマホの縦・横
実行:  python3 tools/host_tests/test_round15_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import re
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


def start_free(ch):
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.6)


def put(ch, slot, name):
    ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (slot, name))
    time.sleep(0.45)


def cards(ch):
    return jeval(ch, "[...document.querySelectorAll('#score-fx .fx-card')].map((e) => ({ slot: e.dataset.slot, cls: e.className, text: e.textContent, lines: [...e.querySelectorAll('.fx-line')].map((l) => [l.querySelector('.pt').textContent, l.querySelector('.nm').textContent, l.querySelector('.nt') ? l.querySelector('.nt').textContent : '']), total: e.querySelector('.fx-total b') ? e.querySelector('.fx-total b').textContent : null, rect: (() => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })(), pe: getComputedStyle(e).pointerEvents }))")


def num(s):
    s = s.replace("−", "-").replace("+", "").strip()
    return 0 if s in ("—", "") else int(s)


def total_now(ch):
    return ch.eval("__app.game.analysis.score.total")


def scenario(ch, port, label, phone=False):
    open_game(ch, port)
    start_free(ch)
    check(label + " ページのエラー（始め）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")
    check(label + " ① 札の置き場がある", ch.eval("!!document.getElementById('score-fx')"), True)
    # ① 技にならない駒を1つ置いても、点は動かない（札なし）
    put(ch, 0, "Ⅰ")
    check(label + " ① 点が動かない駒（Ⅰ）では、札を出さない", [len(cards(ch)), ch.eval("document.querySelector('#score-delta').classList.contains('show')")], [0, False])
    put(ch, 1, "Ⅱm7")
    # ① Ⅱm7 → Ⅴ7（ツーファイブ = 強進行）で、点が動く
    before = total_now(ch)
    put(ch, 2, "Ⅴ7")
    after = total_now(ch)
    cs = cards(ch)
    check(label + " ① Ⅴ7 を置くと、札が1枚（2番目 = 3番の駒の上）", [len(cs), cs[0]["slot"] if cs else None], [1, "2"])
    c = cs[0]
    ok(label + " ① 札の先頭は、技の行（+の点・ドミナントモーション）", c["lines"][0][0].startswith("+") and "ドミナントモーション" in c["lines"][0][1], str(c["lines"]))
    ok(label + " ① 札の合計（または1行だけなら、その行）= 合計点の差（%d → %d）" % (before, after), num(c["total"] if c["total"] else c["lines"][0][0]) == after - before, str(c))
    ok(label + " ① 札は、「+」の枠（accent）・クリック・タップで消せる（札は pointer-events: auto）。札の層は、盤の操作の邪魔をしない（none）", "pos" in c["cls"].split() and c["pe"] == "auto" and ch.eval("getComputedStyle(document.querySelector('#score-fx')).pointerEvents") == "none", c["cls"] + " " + c["pe"])
    sx = jeval(ch, "__app.scene.slotToScreen(2, 1.85).x")
    cx = (c["rect"][0] + c["rect"][2]) / 2
    ok(label + " ① 札は、その駒の真上（横のずれ 80px 以内。画面の端で寄せたときを除く）", abs(cx - sx) < 80 or c["rect"][0] <= 9 or c["rect"][2] >= ch.eval("window.innerWidth") - 9, "札 %.0f 駒 %.0f" % (cx, sx))
    vw, vh = ch.eval("window.innerWidth"), ch.eval("window.innerHeight")
    ok(label + " ① 札は、画面に収まる", c["rect"][0] >= 0 and c["rect"][2] <= vw and c["rect"][1] >= 0 and c["rect"][3] <= vh, str(c["rect"]))
    bar_bottom = jeval(ch, "(() => { const b = document.getElementById('seekbar') || document.getElementById('topbar'); return b ? b.getBoundingClientRect().bottom : 0; })()")
    ok(label + " ① 札は、上のバー・シークバーの下", c["rect"][1] >= bar_bottom - 1, "札の上 %.0f バーの下 %.0f" % (c["rect"][1], bar_bottom))
    ok(label + " ① 得点の横に、増減（+%d）が出る" % (after - before), ch.eval("document.querySelector('#score-delta').classList.contains('show')") and num(ch.eval("document.querySelector('#score-delta').textContent")) == after - before)

    # ② 外す → 赤い札（なくなった）
    time.sleep(0.3)
    before = total_now(ch)
    ch.eval("__app.game.remove(2)")
    time.sleep(0.5)
    after = total_now(ch)
    cs = cards(ch)
    c = cs[-1] if cs else None
    ok(label + " ② 外すと、札が出て、赤い枠（neg）・先頭の行が、マイナスで「なくなった」", c is not None and "neg" in c["cls"].split() and c["lines"][0][0].startswith("−") and c["lines"][0][2] == "なくなった", str(c))
    ok(label + " ② 外したときの札の合計 = 合計点の差（%d → %d）" % (before, after), c is not None and num(c["total"] if c["total"] else c["lines"][0][0]) == after - before, str(c))
    ok(label + " ② 札は、同じ駒の前の札を置きかえる（3番の駒の札は、1枚）", len([x for x in cs if x["slot"] == "2"]) == 1)

    # ③ 右の欄の足し算 = 合計
    ch.eval("__app.game.clear()")
    time.sleep(0.4)
    for i, n in enumerate(["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅴm7", "Ⅰ7"]):
        ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (i, n))
    time.sleep(0.8)
    rows = jeval(ch, "[...document.querySelectorAll('#trick-list li:not(.empty)')].map((l) => [l.className, l.querySelector('.nm') ? l.querySelector('.nm').firstChild.textContent : '', l.querySelector('.pt') ? l.querySelector('.pt').textContent : ''])")
    s = sum(num(r[2]) for r in rows)
    raw = ch.eval("__app.game.analysis.score.raw")
    ok(label + " ③ 右の欄の行の足し算（%d）= 0点で切る前の合計（%d）。以前は、種類ボーナス・高度なコードの行がなく、合わなかった" % (s, raw), s == raw, str(rows))
    ok(label + " ③ 種類ボーナスの行がある（技が2種類以上のとき）", any("種類ボーナス" in r[1] for r in rows) or ch.eval("__app.game.analysis.score.kinds") < 2, str(rows))
    ok(label + " ③ 高度なコードの行がある（Lv.3 以上の駒が技に使われているとき）", any("高度なコード" in r[1] for r in rows) or ch.eval("__app.game.analysis.score.levelBonus") == 0, str(rows))

    # ④ まとめて消す: 札は出ず、得点の横に、増減（−）だけ
    time.sleep(4.8)
    check(label + " ⑤ 札は、3.8秒+で、全部消える", len(cards(ch)), 0)
    before = total_now(ch)
    ch.eval("__app.game.clear()")
    time.sleep(0.5)
    check(label + " ④ まとめて消す: 札は出ない", len(cards(ch)), 0)
    ok(label + " ④ まとめて消す: 得点の横に、−%d" % before, num(ch.eval("document.querySelector('#score-delta').textContent")) == -before and ch.eval("document.querySelector('#score-delta').classList.contains('neg')"), ch.eval("document.querySelector('#score-delta').textContent"))
    # ④ プリセットのまとめ置き: 札も増減も出さない
    time.sleep(2.0)
    ch.eval("(() => { const t = __app.table; __app.game.placeMany([[0, t.byName('ⅣM7').id], [1, t.byName('Ⅴ7').id], [2, t.byName('Ⅲm7').id], [3, t.byName('Ⅵm7').id]].map(([slot, id]) => ({ slot, id })), { source: 'preset' }); })()")
    time.sleep(0.6)
    check(label + " ④ プリセットのまとめ置き: 札も、増減も、出さない", [len(cards(ch)), ch.eval("document.querySelector('#score-delta').classList.contains('show')")], [0, False])

    # ⑤ いつも1枚（2026-12-28。前の札は「今の盤」の点ではなくなっている）・置きかわる・ステージで消える
    ch.eval("__app.game.clear()")
    time.sleep(0.4)
    ch.eval("__app.scorefx.dropOverlapped = false")          # 1枚だけ・置きかわる、の確認は、重なり消し（下の ⑤b）を切って行う
    ch.eval("""(() => { const d = (p) => ({ total: p, from: 0, to: p, clipped: false, items: [{ key: 'k' + p, kind: 'trick', label: 'テスト' + p, points: p, note: '', change: 'new', color: '#e9b93f', source: null }] });
      [0, 1, 2, 3, 4].forEach((s) => __app.scorefx.show(d(10 + s), s)); })()""")
    time.sleep(0.4)
    cs = cards(ch)
    check(label + " ⑤ 札は、いつも1枚（続けて5つ出しても、最後の1枚だけ）", [len(cs), sorted(c["slot"] for c in cs)], [1, ["4"]])
    ch.eval("""(() => { const d = { total: 99, from: 0, to: 99, clipped: false, items: [{ key: 'z', kind: 'trick', label: '置きかわり', points: 99, note: '', change: 'new', color: null, source: null }] }; __app.scorefx.show(d, 3); })()""")
    time.sleep(0.3)
    cs = cards(ch)
    check(label + " ⑤ 別の駒の札が出ると、置きかわる（1枚のまま）", [len(cs), [c for c in cs if c["slot"] == "3"][0]["lines"][0][1]], [1, "置きかわり"])
    # ⑤b つづけて置いて、札が重なるとき: 新しい札が、前の札を消す（最新の操作の理由が、読める）
    ch.eval("__app.scorefx.clear(); __app.scorefx.dropOverlapped = true")
    ch.eval("""(() => { const d = (p) => ({ total: p, from: 0, to: p, clipped: false, items: [{ key: 'k' + p, kind: 'trick', label: 'テスト' + p, points: p, note: '', change: 'new', color: null, source: null }] });
      __app.scorefx.show(d(31), 1); __app.scorefx.show(d(32), 2); })()""")
    time.sleep(0.3)
    cs = cards(ch)
    ok(label + " ⑤b となり合う駒（2番・3番）に、続けて札を出すと、重なる前の札（2番）は消える（読めなくなる札を、残さない）", [c["slot"] for c in cs] == ["2"] or (len(cs) == 2 and not (min(cs[0]["rect"][2], cs[1]["rect"][2]) - max(cs[0]["rect"][0], cs[1]["rect"][0]) > 0.5 and min(cs[0]["rect"][3], cs[1]["rect"][3]) - max(cs[0]["rect"][1], cs[1]["rect"][1]) > 0.5)), str([(c["slot"], c["rect"]) for c in cs]))
    ch.eval("__app.startStage(__free(), 'free')")
    time.sleep(0.8)
    check(label + " ⑤ ステージが変わると、札は消える", len(cards(ch)), 0)
    check(label + " ページのエラー（終わり）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_labels(ch, port, label):
    """ ⑧ 札の技の名前は、切られない・かっこの部分は、ひとかたまり・札は、下の道具の行（演奏 ON・全部消す…）にかからない（2026-12-01 夜。最後の見た目の確認で見つけた） """
    open_game(ch, port)
    start_free(ch)
    for slot, name in [(0, "Ⅱm7"), (1, "Ⅴ7"), (2, "ⅠM7")]:
        put(ch, slot, name)
    r = jeval(ch, "(() => { const c = document.querySelector('#score-fx .fx-card'); if (!c) return null; const nms = [...c.querySelectorAll('.fx-line .nm')].map((n) => ({ text: n.textContent, clipped: n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1, ellipsis: getComputedStyle(n).textOverflow === 'ellipsis', varText: n.querySelector('.nm-var') ? n.querySelector('.nm-var').textContent : null })); return { nms, bottom: c.getBoundingClientRect().bottom, wrapTop: document.getElementById('tray-wrap').getBoundingClientRect().top }; })()")
    ok(label + " ⑧ 札の技の名前は、切られない（省略の「…」なし・はみ出してかくれることもない）", r is not None and all(not n["clipped"] and not n["ellipsis"] for n in r["nms"]), str(r))
    if label == "PC":
        ok(label + " ⑧ 「ドミナントモーション（ツーファイブワン）」が、全部、読める（かっこの部分は、ひとかたまり。文字は、そのまま）", r is not None and any(n["text"] == "ドミナントモーション（ツーファイブワン）" and n["varText"] == "（ツーファイブワン）" for n in r["nms"]), str(r))
    else:
        ok(label + " ⑧ スマホは、短い名前で出る（「ツーファイブワン」。細い帯に入る）", r is not None and any(n["text"] == "ツーファイブワン" for n in r["nms"]), str(r))
    ok(label + " ⑧ 札は、下の道具の行（演奏 ON・全部消す…）とトレイに、かからない", r is not None and r["bottom"] <= r["wrapTop"] - 3, str(r))
    put(ch, 5, "Ⅳ")
    put(ch, 6, "Ⅴ7")
    r2 = jeval(ch, "(() => ({ cards: [...document.querySelectorAll('#score-fx .fx-card')].map((c) => c.getBoundingClientRect().bottom), wrapTop: document.getElementById('tray-wrap').getBoundingClientRect().top }))()")
    ok(label + " ⑧ 下の段（6番・7番）に置いたときの札も、下の道具の行・トレイにかからない", len(r2["cards"]) >= 1 and all(b <= r2["wrapTop"] - 3 for b in r2["cards"]), str(r2))
    check(label + " ページのエラー（⑧）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_play(ch, port):
    open_game(ch, port, audio=True)
    start_free(ch)
    for i, n in enumerate(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"]):
        ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (i, n))
        time.sleep(0.2)
    time.sleep(0.6)
    key = ch.eval("(() => { const i = __app.game.analysis.instances.find((x) => x.kind === 'oudou'); return i ? i.id + '|' + i.startPos + '|' + i.endPos + '|' + (i.variant || '') : null; })()")
    ok("PC(音あり) ⑥ 王道進行が決まっている", key is not None, str(key))
    # フリープレイは、駒を置くと、演奏が始まる（「演奏 ON」）。スペースで始めると、止めてしまう
    ch.wait_for("!!__app.engine && __app.engine.playing && __app.engine.ctx.state === 'running'", timeout=20)
    seen = False
    for _ in range(80):
        r = jeval(ch, "[[...document.querySelectorAll('#trick-list li.playing')].map((l) => l.dataset.key), (() => { const e = __app.scene.enclosures.get(%r); return e ? e.hold : null; })()]" % key)
        if key in r[0] and r[1] is True:
            seen = True
            break
        time.sleep(0.1)
    ok("PC(音あり) ⑥ 演奏が、王道進行の範囲を通っている間、右の欄の行（.playing）と、3D の囲み（hold）が、光る", seen)
    ch.key(" ", "Space")
    time.sleep(0.6)
    r = jeval(ch, "[document.querySelectorAll('#trick-list li.playing').length, [...__app.scene.enclosures.values()].some((e) => e.hold)]")
    check("PC(音あり) ⑥ 演奏を止めると、光りは、全て消える", r, [0, False])
    check("PC(音あり) ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def main():
    if not chrome_available():
        print("test_round15_ui: Chrome がないので省略")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=1280, height=720) as ch:
            scenario(ch, port, "PC")
        with ChromeSession(width=1280, height=720) as ch:
            scenario_play(ch, port)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario(ch, port, "スマホ縦", phone=True)
            scenario_labels(ch, port, "スマホ縦")
        with ChromeSession(width=1280, height=720) as ch:
            scenario_labels(ch, port, "PC")
        with ChromeSession(width=844, height=390, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_labels(ch, port, "スマホ横")
    finally:
        srv.shutdown()
    print("test_round15_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
