#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
iPhone の Safari と同じ描画エンジン（この Mac の WebKit）で、全部の画面を開いて確かめる（2026-12-29）。
Chrome のテストでは見つからない、Safari だけの不具合があったため:
  ① 文が、言葉の途中で折れない（文節で折る機能が Safari にはない。直し = game/js/ui/phrases.js）
  ② 本文が横に動かない・文字が枠の外へ出ない（理論の基礎・スライド・使い方・タイトルが、横に 13〜42px ずれて動いた）
  ③ 下の駒の札（「これを置こう」）が、左端・右端の駒でも切れない（左端の駒で、いつも 5〜12px 切れていた）
この Mac の Safari は、iPhone（Safari 27.0〜27.2）と折れ方が違う: 27.0〜27.2 には「折らない」と決めた文でも、かっこ・句読点のすぐ後ろで折れる不具合があり、「「／始める」を押すと」「（／上の C から」となっていた（2026-12-29 の2回目のご指摘。この Mac だけで見ていて、見落とした）。
  → この検査は、その折れ方をまねて動かす（?phrases=27。道具の PHRASES）。本物の 27.x と同じ版の WebKit で見る方法は、docs/brushup_2026-12-28.md の 11章。
調べる画面には、体験の外（起動の画面・続きから・お断り・途中でやめる案内・終わり・扉）も入れてある。
  python3 tools/host_tests/test_safari_ui.py              4つの大きさを同時に（約1分）
  python3 tools/host_tests/test_safari_ui.py 402x654      大きさを選ぶ
画面の外の窓で動くので、画面には何も出ない。音は出ない。swiftc がない Mac では、省略する。
"""
import functools
import json
import os
import shutil
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "game_lab"))
import safari_lines as sl  # noqa: E402

SIZES = [("402x654", "iPhone（上下の帯が出ているとき）"), ("317x516", "せまい iPhone"), ("874x293", "iPhone の横持ち"), ("1440x740", "Mac")]
checks = fails = 0
lock = threading.Lock()


def ok(name, cond, info=""):
    global checks, fails
    with lock:
        checks += 1
        if not cond:
            fails += 1
        print("%s %s%s" % ("  ok " if cond else "NG   ", name, "" if cond else "  … " + str(info)[:600]))
        sys.stdout.flush()


# 下の駒の、左端と右端に「これを置こう」を出して、トレイの外に出た px を測る（全ステージ）
TAGS = r"""
const out = [], hud = __app.hud, tray = document.querySelector('#tray');
for (const s of __stages) { __app.startStage(s, 'tutorial'); await new Promise((r) => setTimeout(r, 120)); const ids = [...hud.cards.keys()];
  for (const id of [ids[0], ids[ids.length - 1]]) { hud._markKey = null; hud.markTray({ guide: id }); await new Promise((r) => setTimeout(r, 20)); const card = hud.cards.get(id); tray.scrollLeft = id === ids[0] ? 0 : 9999;
    const t = tray.getBoundingClientRect(), g = card.querySelector('.tag').getBoundingClientRect(), n = Math.round(Math.max(t.left - g.left, g.right - t.right)); if (n > 1 || g.width < 10) out.push(`${s.id} ${card.querySelector('.nm').textContent} ${n}px`); } }
return JSON.stringify(out);
"""


def tags(w, h):
    srv = sl.Server(("127.0.0.1", 0), functools.partial(sl.Files, directory=os.path.join(sl.ROOT, "game")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    pg = sl.Page(w, h)
    try:
        pg.cmd(load="http://127.0.0.1:%d/index.html?slides=0&tour=0&hints=0&cloud=off" % srv.server_port)
        pg.wait("window.__ready && window.__app")
        pg.js("await __app.begin(false)")
        time.sleep(0.6)
        return json.loads(pg.js(TAGS)), pg.get("window.__error || ''")
    finally:
        pg.close()
        srv.shutdown()


def run(size, label):
    w, h = (int(x) for x in size.split("x"))
    try:
        rows, wide, count = sl.collect(w, h, sl.PARTS)
        ok("%s %s: 全部の画面を開いて、文を集めた（%d 画面・折れた文 %d）" % (size, label, count, len(rows)), count > 225 and len(rows) > 20, (count, len(rows)))
        bad = ["%s: %s" % (tag, sl.show(lines, b)) for tag, lines, b in rows if any(not lines[i].startswith("（") for i in b)]          # 「強い／（ぐいっ）」のような、かっこの前は、自然な所
        ok("%s %s: 言葉の途中で折れた文がない" % (size, label), not bad, bad)
        ok("%s %s: 本文が横に動かない・文字が枠の外へ出ない" % (size, label), not wide, wide)
        cut, err = tags(w, h)
        ok("%s %s: 「これを置こう」の札が、端の駒でも切れない（全ステージ）" % (size, label), not cut, cut)
        ok("%s %s: JS のエラーがない" % (size, label), not err, err)
    except Exception as e:  # noqa: BLE001
        ok("%s %s: 最後まで調べられた" % (size, label), False, repr(e))


def main():
    if not shutil.which("swiftc"):
        print("test_safari_ui: 省略（swiftc がない）\ntest_safari_ui: checks=1 fails=0")
        return 0
    sl.build()                                                     # 4つ同時に組み立てないように、先に1回
    sizes = [s for s in SIZES if len(sys.argv) < 2 or s[0] in sys.argv[1:]] or [(a, "") for a in sys.argv[1:]]
    ts = [threading.Thread(target=run, args=s) for s in sizes]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    print("test_safari_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
