#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第43弾（2026-12-28。1人目の参加者の前の、見た目・使いやすさの総点検）で直したことが、もどらないようにする検査。本物の Chrome・マウス・指で確かめる。
  ご依頼: 「デザイン面やUX・UI面・体験の流れなどのブラッシュアップとデバッグを細かく徹底的に」「変更したことによって見た目が壊れないよう」「AIっぽく見えるデザインにしたくない」
  ⓪ ファイル: 画面の文字に、絵文字・英語の小見出し（STAGE CLEAR など）・「つぎへ」（「次へ」に統一）がない / マウスを乗せたときの色（:hover）は、指で押す端末では効かない
  ① 盤の場所: 盤の8つの場所が、左のガイド・右の得点の欄・下の駒・上のバーに隠れない（フリープレイ・チュートリアル・調査の課題）
  ② 札: 盤の上の技の札が、下の駒の欄や、上のバーに隠れない・札どうしが重ならない / 点の理由の札は、いつも1枚・盤にかけない（スマホ）/ メロディのスマホでは出さない
  ③ クリア: 結果は、いちばん上から見える・技の名前が1つずつの行・用語が文の中にある / 「次へ」の欄は、盤にも駒にもかからない
  ④ 説明のスライド・理論の基礎・使い方: 「次へ」の位置が、どの1枚でも同じ・まとまりの途中で行が変わらない・1行目が見出しにくっつかない
  ⑤ 調査の画面: 同意は1画面・下のボタンの位置が同じ・「パイロット」「本番」の文字が出ない・スマホの上の欄は2段まで・終わりの画面に「記録中」「中断の仕方」が出ない
  ⑥ 指: 用語の説明が、開いた瞬間に閉じない・「盤の場所をタップすると置けます」は、置いたら消える・左下の印が、最初の駒を隠さない
実行:  python3 tools/host_tests/test_round43_ui.py [static|macgame|macstudy|phonegame|phonestudy|land]
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import glob
import io
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, drag, slot_xy  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
fails = 0
checks = 0
PORT = 0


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
        print("FAIL %s %s" % (name, str(info)[:700]))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(fn, timeout=15.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    return False


def press(ch, sel, touch):
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()" % sel)
    time.sleep(0.1)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    if touch:
        ch.tap(c[0], c[1])
    else:
        click(ch, c[0], c[1])
    time.sleep(0.15)


# ---------------------------------------------------------------- ⓪ ファイルの検査（Chrome なし）
def displayed_js(src):
    """ JavaScript から、コメントを除いた文字（文字列の中の // は残す） """
    out, i, n, q = [], 0, len(src), None
    while i < n:
        c = src[i]
        if q:
            out.append(c)
            if c == "\\":
                out.append(src[i + 1:i + 2]); i += 2; continue
            if c == q:
                q = None
            i += 1; continue
        if c in "'\"`":
            q = c; out.append(c); i += 1; continue
        if c == "/" and src[i + 1:i + 2] == "/":
            j = src.find("\n", i); i = n if j < 0 else j; continue
        if c == "/" and src[i + 1:i + 2] == "*":
            j = src.find("*/", i); i = n if j < 0 else j + 2; continue
        out.append(c); i += 1
    return "".join(out)


def scenario_static():
    files = [p for p in sorted(glob.glob(os.path.join(ROOT, "game", "js", "**", "*.js"), recursive=True)) if not p.endswith("dev.js")]
    texts = {os.path.relpath(p, ROOT): displayed_js(io.open(p, encoding="utf-8").read()) for p in files}
    html = io.open(os.path.join(ROOT, "game", "index.html"), encoding="utf-8").read()
    texts["game/index.html"] = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    emoji = re.compile("[\U0001F000-\U0001FAFF\u231A\u231B\u23E9-\u23FF\u2728\u2B50\u2705\u274C\u2757\u26A0\u2764]")
    check("⓪ 画面の文字に、絵文字がない", [(p, m.group(0)) for p, t in texts.items() for m in emoji.finditer(t)][:5], [])
    old = re.compile("つぎへ|つぎの|つぎは|つぎ ▶|◀ まえ")
    check("⓪ 「次へ」に、そろっている（「つぎへ」「つぎの」が残っていない）", [(p, t[max(0, m.start() - 12):m.end() + 12]) for p, t in texts.items() for m in old.finditer(t)][:5], [])
    eng = re.compile(r"STAGE CLEAR|CHALLENGE CLEAR|TIME UP|NEW BEST|FREE PLAY|TIME ATTACK|'STAGE |`STAGE |'BASICS'|'LEVEL ")
    check("⓪ 小さな英語の見出しがない", [(p, m.group(0)) for p, t in texts.items() for m in eng.finditer(t)][:5], [])
    bad = []
    for p in sorted(glob.glob(os.path.join(ROOT, "game", "css", "*.css"))):
        s = re.sub(r"/\*.*?\*/", "", io.open(p, encoding="utf-8").read(), flags=re.S)
        stack = []
        for m in re.finditer(r"([^{}]*)([{}])", s):
            if m.group(2) == "{":
                sel = m.group(1).strip(); stack.append(sel)
                if ":hover" in sel and not any("hover: hover" in x for x in stack):
                    bad.append((os.path.basename(p), sel[:70]))
            elif stack:
                stack.pop()
    check("⓪ :hover は、マウスのある端末だけで効く（指で押したあと、色が残らない）", bad[:5], [])


# ---------------------------------------------------------------- 画面を測る部品
#   盤の場所（板の四角）・人型の頭まで・まわりの部品の四角
BOARD = r"""(() => {
  const s = __app.scene, out = { cells: [], vw: innerWidth, vh: innerHeight };
  for (let k = 0; k < 8; k++) { const p = [[-0.67, -0.67], [0.67, -0.67], [-0.67, 0.67], [0.67, 0.67]].map(([x, z]) => s.slotToScreen(k, 0.05, z, x)); out.cells.push([Math.min(...p.map((q) => q.x)), Math.min(...p.map((q) => q.y)), Math.max(...p.map((q) => q.x)), Math.max(...p.map((q) => q.y))]); }
  out.cellW = Math.min(...out.cells.map((c) => c[2] - c[0]));
  const R = (sel) => { const e = document.querySelector(sel); if (!e || getComputedStyle(e).display === 'none' || getComputedStyle(e).visibility === 'hidden') return null; const r = e.getBoundingClientRect(); return r.width && r.height ? [r.left, r.top, r.right, r.bottom] : null; };
  Object.assign(out, { guide: R('#guide'), side: R('#side'), tray: R('#tray-wrap'), top: R('#topbar'), seek: R('#seekbar'), roll: R('#melody-roll'), clear: R('#clear-bar'), cards: [...document.querySelectorAll('#tray .pc')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter((r) => r[2] > 0 && r[0] < innerWidth && r[2] - r[0] > 5) });
  return out; })()"""
LABELS = r"""(() => { const s = __app.scene, L = [];
  for (const e of s.enclosures.values()) { if (e.dying || !e.show || !e.label.visible) continue; const r = s.labelScreenRect(e.instance); if (r) L.push({ n: e.instance.name, minor: !!e.minor, box: [r.x - r.w / 2, r.y - r.h / 2, r.x + r.w / 2, r.y + r.h / 2] }); }
  return { L, tray: document.getElementById('tray-wrap').getBoundingClientRect().top, top: s.labelTop }; })()"""


def hit(a, b, pad=0.0):
    """ 2つの四角 [左, 上, 右, 下] の、重なりの面積（pad だけ、内がわで見る） """
    if not a or not b:
        return 0
    w = min(a[2], b[2]) - max(a[0], b[0]) - pad
    h = min(a[3], b[3]) - max(a[1], b[1]) - pad
    return w * h if w > 0 and h > 0 else 0


def board_clear(ch, name, min_cell):
    """ 盤の8つの場所が、まわりの部品に隠れていない・押せる大きさ """
    b = jeval(ch, BOARD)
    for part in ("guide", "side", "tray", "top", "roll"):
        over = [i + 1 for i, c in enumerate(b["cells"]) if hit(c, b[part], 2)]
        check("① %s: 盤の場所が、%s に隠れない" % (name, {"guide": "左のガイド", "side": "右の得点の欄", "tray": "下の駒の欄", "top": "上のバー", "roll": "メロディ・課題の帯"}[part]), over, [])
    ok("① %s: 盤の場所が、画面の中にある・1つの幅が %dpx 以上" % (name, min_cell), all(c[0] >= 0 and c[2] <= b["vw"] and c[1] >= 0 and c[3] <= b["vh"] for c in b["cells"]) and b["cellW"] >= min_cell, "幅 %.0f %s" % (b["cellW"], [[round(v) for v in c] for c in b["cells"]]))
    return b


def labels_clear(ch, name):
    r = jeval(ch, LABELS)
    ok("② %s: 盤の上の技の札が、下の駒の欄にも、上のバーにも、隠れない" % name, all(x["box"][3] <= r["tray"] + 1 and x["box"][1] >= r["top"] - 3 for x in r["L"]), r)
    pairs = [(r["L"][i]["n"], r["L"][j]["n"]) for i in range(len(r["L"])) for j in range(i + 1, len(r["L"])) if hit(r["L"][i]["box"], r["L"][j]["box"], 3)]
    check("② %s: 技の札どうしが、重ならない" % name, pairs, [])
    return r


def place(ch, names, start=0, wait=0.22):
    for k, n in enumerate(names):
        ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (start + k, n))
        time.sleep(wait)


def open_page(ch, query, state="title"):
    ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, query))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === %r" % state, timeout=60)
    time.sleep(0.5)


FREE = [["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"], ["Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"]]
CARDS = "[...document.querySelectorAll('#score-fx .fx-card')].filter((e) => !e.classList.contains('out') && !e.classList.contains('gone')).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })"


# かくれている（show = false）囲みが、駒を外したとき（4番 = Ⅲm7 → Ⅵm7 の強進行と、Ⅵm7 → Ⅱm7 につながる駒）に、いちばん濃くなった値
FLASH = """(() => {
  const s = __app.scene, hid = [...s.enclosures.values()].filter((e) => !e.show && !e.dying);
  const now = () => Math.max(0, ...hid.map((e) => Math.max(e.label.material.opacity, ...e.frames.map((f) => f.material.opacity))));
  const before = now(); let most = 0, died = 0; const t0 = performance.now();
  __app.game.remove(3);
  return new Promise((ok) => { const f = () => { died = Math.max(died, hid.filter((e) => e.dying).length); most = Math.max(most, now()); if (performance.now() - t0 < 500) requestAnimationFrame(f); else ok(JSON.stringify({ n: died, before, most })); }; f(); });
})()"""


# 点の理由の札が出た瞬間の、札・上の技の帯・置いた駒（板と人型の頭まで）の四角。帯は、出てくる動きの途中でなく、落ち着いた場所で見る
CARD_LOG = r"""(() => { window.__C = []; const s = __app.scorefx, o = s.show.bind(s);
  s.show = (d, slot) => { const c = o(d, slot); if (!c) return c; const r = c.getBoundingClientRect(), st = document.querySelector('#stamp-layer .stamp:not(.gone)'), L = document.querySelector('#stamp-layer').getBoundingClientRect();
    window.__C.push({ slot, card: [r.left, r.top, r.right, r.bottom], own: s._slotRect(slot), side: ['side', 'guide'].map((id) => { const q = document.getElementById(id).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; }), tray: document.getElementById('tray-wrap').getBoundingClientRect().top,
      stamp: st ? [L.left + st.offsetLeft, L.top + st.offsetTop, L.left + st.offsetLeft + st.offsetWidth, L.top + st.offsetTop + st.offsetHeight] : null }); return c; }; return 1; })()"""
FULL = [["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7", "Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"], ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅴm7", "Ⅰ7", "ⅣM7", "Ⅴ7", "Ⅰ"], ["Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅵm7", "Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅵm7"]]


# 手前の段の駒の名前（板の手前の面）に、ヒントの候補の札が、かかっているもの: [[何番の駒, 札の和音], …]。先に、札の枚数
NAMES = r"""(() => { const s = __app.scene, gs = s.ghostRects(), over = [];
  for (let i = 4; i < 8; i++) { if (__app.game.board[i] === null) continue; const a = s.slotToScreen(i, 0.3, -0.15, -0.55), b = s.slotToScreen(i, 0.3, 0.45, 0.55), r = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
    gs.forEach((q, k) => { if (Math.min(r[2], q[2]) - Math.max(r[0], q[0]) > 2 && Math.min(r[3], q[3]) - Math.max(r[1], q[1]) > 2) over.push([i + 1, __app.table.byId(s.ghosts[k].id).name]); }); }
  const c = s.canvas.getBoundingClientRect(); return { n: gs.length, first: s.ghosts.filter((g) => g.tier === 1).length, over, out: gs.filter((q) => q[2] > c.right || q[0] < c.left).length, slot: s.ghostSlot + 1 }; })()"""


def names_clear(ch, name):                                                                                     # スマホの盤には「おすすめ」の札だけを出す（「発展」は、下の駒の列の印だけ。第44弾）
    g = jeval(ch, NAMES); few = g["first"] if name.startswith("スマホ") else 2
    ok("② %s（%d番）: 候補の札が %d枚出ていて（おすすめ %d枚）、となりの駒の名前にも、画面の外にも、かからない" % (name, g["slot"], g["n"], g["first"]), g["n"] >= few and g["first"] >= 1 and not g["over"] and g["out"] == 0, g)


def cards_ok(ch, name, hints):
    """ 8つ全部を置いていくあいだ、点の理由の札が、技の帯・左右の欄・置いたばかりの駒を、かくさない（盤がいっぱいのときも） """
    ch.eval("__app.startFree ? __app.startFree() : __app.showTitle()"); ch.eval("document.querySelector('#title [data-act=free]').click()"); until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.5)
    ch.eval("__app.game.setHints(%s)" % ("true" if hints else "false")); ch.eval(CARD_LOG); n = 0; bad = {"帯": [], "左右の欄・下の駒": [], "置いた駒": []}
    for b, row in enumerate(FULL):
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); time.sleep(0.5); ch.eval("window.__C.length = 0")
        place(ch, row, 0, 0.5)
        for c in jeval(ch, "window.__C"):
            n += 1; own = c["own"]; area = (own[2] - own[0]) * (own[3] - own[1])
            if hit(c["card"], c["stamp"], 1): bad["帯"].append((b, c["slot"] + 1))
            if any(hit(c["card"], q, 1) for q in c["side"]) or c["card"][3] > c["tray"]: bad["左右の欄・下の駒"].append((b, c["slot"] + 1))
            if hit(c["card"], own) > area * 0.2: bad["置いた駒"].append((b, c["slot"] + 1, round(hit(c["card"], own) / area, 2)))
    ok("② %s: 点の理由の札が、%d枚出た（確かめた数）" % (name, n), n >= 18, n)
    for k, v in bad.items():
        check("② %s: 点の理由の札が、%sをかくさない" % (name, k), v, [])


def makes_way(ch, name):
    """ 点の理由の札が、次に置くマスにかかっているとき、次の駒を「選んで押す」「ドラッグして落とす」のどちらでも、1回で置ける。
        札が残ったままだと、押しても札が消えるだけ・札の上で離すと「盤の外」になって、置けない（逆の確かめで、置けないことも見る） """
    cover = "(() => { const c = __app.scorefx.cards[0]; if (!c) return 0; const m = __app.scene.slotToScreen(%d, 0.05), b = c.box; return +(m.x > b.l && m.x < b.r && m.y > b.t && m.y < b.b); })()"

    def once(how, n):
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); time.sleep(0.4)
        place(ch, FULL[0][:n], 0, 0.15); until(lambda: ch.eval(cover % n), 1.0)
        cov, cid = ch.eval(cover % n), ch.eval("__app.table.byName(%r).id" % FULL[0][n])
        to = jeval(ch, "(() => { const m = __app.scene.slotToScreen(%d, 0.05); return [m.x, m.y]; })()" % n)          # 札がかかっている、マスの真ん中（slot_xy は、少し上 = 札の外になることがある）
        p = center(ch, '#tray .pc[data-id="%d"]' % cid)
        if how == "押す":
            click(ch, p[0], p[1]); time.sleep(0.12); click(ch, to[0], to[1])
        else:
            drag(ch, p[0], p[1], to[0], to[1])
        time.sleep(0.25)
        return [bool(cov), ch.eval("__app.game.board[%d]" % n) == cid]
    got = {how: [once(how, n) for n in (5, 6)] for how in ("押す", "ドラッグ")}
    ok("② %s: 確かめた場面では、点の理由の札が、次のマスの真ん中にかかっている" % name, all(c for v in got.values() for c, _ in v), got)
    check("② %s: 札が次のマスにかかっていても、次の駒は、押す・ドラッグとも1回で置ける" % name, {h: [p for _, p in v] for h, v in got.items()}, {"押す": [True, True], "ドラッグ": [True, True]})
    ch.eval("window.__op = __app.input.onPlacing; __app.input.onPlacing = null; window.__ms = __app.scorefx.ms; __app.scorefx.ms = 60000"); rev = once("ドラッグ", 5)          # 札が、時間で消えないようにしてから（負荷が高いと、置く前に消える）
    ch.eval("__app.input.onPlacing = window.__op; __app.scorefx.ms = window.__ms; __app.input.cancel(); __app.scorefx.clear()")
    check("② %s: （逆の確かめ）札を引っこめないと、札の上では置けない" % name, rev, [True, False])


# ---------------------------------------------------------------- パソコン: 遊ぶ画面
def scenario_macgame():
    with ChromeSession(width=1440, height=740) as ch:
        open_page(ch, "fresh=1")
        press(ch, "#title [data-act=free]", False)
        until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.6)
        board_clear(ch, "Mac・フリープレイ（タイトルから）", 100)
        most, stamp_hit = 0, 0
        for a, row in enumerate(FREE):
            for k, n in enumerate(row):
                place(ch, [n], a * 4 + k, 0.3)
                cs = jeval(ch, CARDS); most = max(most, len(cs))
                st = jeval(ch, "(() => { const s = document.querySelector('#stamp-layer .stamp'); if (!s) return null; const r = s.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
                stamp_hit += sum(1 for c in cs if hit(c, st, 2))
            time.sleep(0.8)
            labels_clear(ch, "Mac・フリープレイ %dつ" % (a * 4 + 4))
        check("② Mac: 点の理由の札は、いつも1枚まで", most, 1)
        check("② Mac: 点の理由の札が、技の札（上に出る帯）に重ならない", stamp_hit, 0)
        time.sleep(4.2)
        r = labels_clear(ch, "Mac・フリープレイ 8つ・4秒後")
        check("② Mac: 重ねて数えた技の札は、少したったら消える（名前のついた技だけが残る）", [x["n"] for x in r["L"] if x["minor"]], [])
        ok("② Mac: 名前のついた進行の札は、残っている（Ⅳ-Ⅴ-Ⅲ-Ⅵ進行・ツーファイブワン）", any("Ⅳ-Ⅴ-Ⅲ-Ⅵ" in x["n"] for x in r["L"]) and len(r["L"]) >= 2, r["L"])
        # かくれている小さな技の囲み: 駒を外して消えるときに、一瞬だけ光らない（演奏を止めて、かくれきってから、1つ外す）
        ch.eval("document.querySelector('#btn-play').click()"); until(lambda: not ch.eval("__app.engine.playing")); time.sleep(1.2)
        fl = json.loads(ch.eval(FLASH))
        ok("② Mac: かくれている小さな技の囲みと札は、駒を外して消えるときにも出ない", fl["n"] >= 1 and fl["before"] < 0.03 and fl["most"] < 0.05, fl)
        ch.eval("document.querySelector('#btn-play').click()"); until(lambda: ch.eval("__app.engine.playing"))
        cards_ok(ch, "Mac・ヒントなし", False)
        makes_way(ch, "Mac・ヒントなし")
        # ヒントの候補の札（手前の段）: 左のマスに置いた駒の名前に、かぶらない（6番の候補は、右に入りきる）
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); ch.eval("__app.game.setHints(true)"); place(ch, FULL[0][:5], 0, 0.2); time.sleep(0.6)
        g = jeval(ch, "({ own: __app.scorefx._slotRect(4, false), g: __app.scene.ghostRects() })")
        ok("② Mac・ヒントあり: 6番の候補の札が、5番の駒にかぶらない", len(g["g"]) >= 3 and all(hit(x, g["own"], 16) == 0 for x in g["g"]), g)          # 16px まで: 板は台形に見えるので、四角の右はしは、奥の角
        # 7番・8番が次のとき: 右に入りきらない分は、絵を外す・少し小さくする・後ろの候補から減らす。となりの駒の名前の上には、1枚もかからない
        place(ch, [FULL[0][5]], 5, 0.4); time.sleep(0.5); names_clear(ch, "Mac・ヒントあり")
        place(ch, [FULL[0][6]], 6, 0.4); time.sleep(0.5); names_clear(ch, "Mac・ヒントあり")
        # 奥の段: 技の名前の札が、次の「おすすめ」の候補の札を隠さない（1〜3番で技が決まり、4番の候補が3枚並ぶとき。札は、囲みの左のほうへよける）
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); place(ch, ["Ⅱm7", "Ⅴ7", "ⅠM7"], 0, 0.3); time.sleep(0.7)
        def hint_label():
            g = jeval(ch, "({ g: __app.scene.ghostRects().filter((_, i) => __app.scene.ghosts[i].tier === 1) })")["g"]; lab = [x for x in jeval(ch, LABELS)["L"] if not x["minor"]]
            return len(g) >= 3 and len(lab) == 1 and all(hit(x, lab[0]["box"], 2) == 0 for x in g), [g, lab]
        until(lambda: hint_label()[0], 3.0)                                       # 札は、よける場所まで、なめらかに動く。着くまで待つ
        ok("② Mac・ヒントあり: 技の名前の札（ツーファイブワン）が、4番のおすすめの候補を隠さない", *hint_label())
        cards_ok(ch, "Mac・ヒントあり", True)
        # 上の技の帯: 次の駒で、その技が盤からなくなったら、帯も引っこむ（得点は減ったのに「ドミナント終止 +100」が残らない）
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); ch.eval("__app.game.setHints(false)"); time.sleep(0.3)
        place(ch, ["ⅣM7", "Ⅴ7"], 0, 0.35); st1 = ch.eval("(document.querySelector('#stamp-layer .stamp') || {}).textContent || ''")
        STAMP = "(document.querySelector('#stamp-layer .stamp') || {}).textContent || ''"
        place(ch, ["Ⅲm7"], 2, 0.4); until(lambda: ch.eval(STAMP) == "", 1.5); st2 = ch.eval(STAMP)          # 帯は 0.15秒で消えてから外れる（ふつうに消えるのは、2秒以上あと）
        ok("② Mac: 技が決まると、上に帯が出る（ドミナント終止）", "ドミナント終止" in st1, st1)
        check("② Mac: その技がなくなったら、帯も残らない", st2, "")
        place(ch, ["Ⅵm7"], 3, 0.35)
        ok("② Mac: 次の技が決まったら、その帯が出る（王道進行）", "王道進行" in ch.eval("(document.querySelector('#stamp-layer .stamp') || {}).textContent || ''"))
        # メロディのステージ: 帯のボタンが、押せる
        ch.eval("__app.startStage(__melodies[0], 'melody')"); time.sleep(1.4)
        place(ch, ["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"]); cs = []
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ7", "Ⅰ"]):
            place(ch, [n], 4 + k, 0.3); cs += jeval(ch, CARDS)
        labels_clear(ch, "Mac・メロディのステージ 8つ")
        btn = jeval(ch, "(() => { const r = document.querySelector('#btn-melody-done').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()")
        roll = jeval(ch, BOARD)["roll"]
        check("② Mac・メロディ: 点の理由の札が、「できた！ 採点する」と、メロディの帯に重ならない", [sum(1 for c in cs if hit(c, btn)), sum(1 for c in cs if hit(c, roll, 2))], [0, 0])
        # チュートリアル: 目標の技が決まる → 理由が見える → 結果 → 盤面を見る
        ch.eval("__app.clearDelayOverride = 60000; __app.startStage(__stages[1], 'tutorial')"); time.sleep(1.4)
        board_clear(ch, "Mac・チュートリアル", 100)
        for s, n in jeval(ch, "__app.game.stage.solution"):
            place(ch, [n], s, 0.3)
        time.sleep(0.6)
        w = jeval(ch, "(() => { const e = document.querySelector('#why'), n = document.querySelector('#why-name').getBoundingClientRect(), t = document.querySelector('#why-text').getBoundingClientRect(); return { on: !e.classList.contains('hidden'), n: n.bottom, t: t.top, vh: innerHeight, gap: e.closest('#side') ? e.closest('#side').getBoundingClientRect().bottom : innerHeight }; })()")
        ok("② Mac: 技が決まったとき、右の「理由」の見出しと、文の始まりが、画面の中に見える", w["on"] and w["n"] <= w["gap"] and w["t"] <= w["gap"] - 12, w)
        ch.eval("__app.clearDelayOverride = 300; __app.startStage(__stages[1], 'tutorial')"); time.sleep(1.0)
        for s, n in jeval(ch, "__app.game.stage.solution"):
            place(ch, [n], s, 0.3)
        until(lambda: ch.eval("__app.state") == "result"); time.sleep(0.5)
        res = jeval(ch, """(() => { const c = document.querySelector('#result .card'), rt = [...c.querySelectorAll('#result-tricks .rt')].map((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; });
          return { top: c.scrollTop, rt, terms: [...c.querySelectorAll('.gl-term')].map((e) => getComputedStyle(e).display), primary: c.querySelectorAll('button.primary').length }; })()""")
        check("③ Mac・クリアの結果: いちばん上から見える（途中まで動いていない）", res["top"], 0)
        ok("③ Mac・クリアの結果: 見つけた技が、1つずつの行に分かれている", len(res["rt"]) >= 2 and all(res["rt"][i + 1][0] >= res["rt"][i][1] - 1 for i in range(len(res["rt"]) - 1)), res["rt"])
        ok("③ Mac・クリアの結果: 用語は、文の中にある（用語だけの行に、ならない）", len(res["terms"]) >= 1 and set(res["terms"]) == {"inline"}, res["terms"])
        check("③ Mac・クリアの結果: 黄色のボタンは1つ", res["primary"], 1)
        press(ch, "#result-btns button:nth-child(2)", False); time.sleep(0.5)
        clear_bar_ok(ch, "Mac")
        # 選ぶ画面: 「1つ前をクリアすると開きます」は、1か所だけ
        for fn, what in (("showStages", "チュートリアルを選ぶ"), ("showTrials", "チャレンジステージを選ぶ")):
            if ch.eval("typeof __app.%s === 'function'" % fn):
                ch.eval("__app.%s()" % fn); time.sleep(0.4)
                check("③ %s: 鍵の説明は、次に開く1か所だけ" % what, ch.eval("[...document.querySelectorAll('#stage-grid .stage-card .st')].filter((e) => /1つ前/.test(e.textContent)).length"), 1)
        # 使い方
        ch.eval("__app.showTitle()"); time.sleep(0.4)
        howto_ok(ch, "Mac")
        check("Mac: JS のエラー", jeval(ch, "window.__errors || []"), [])


def clear_bar_ok(ch, name):
    b = jeval(ch, BOARD)
    tools = jeval(ch, "[...document.querySelectorAll('#tray-tools .chip')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }).filter((r) => r[2] - r[0] > 0)")
    c = b["clear"]
    ok("③ %s: 「次へ」の欄が出る・画面の中" % name, c is not None and c[0] >= 0 and c[2] <= b["vw"] and c[3] <= b["vh"], c)
    check("③ %s: 「次へ」の中のステージの名前が、ボタンの文字と同じ色（黄色の上の灰色にならない）" % name, jeval(ch, "(() => { const b = document.querySelector('#btn-clear-next'); return [...b.querySelectorAll('.nx')].filter((e) => getComputedStyle(e).color !== getComputedStyle(b).color).length; })()"), 0)
    check("③ %s: 「次へ」の欄が、盤の場所・下の駒・ほかのボタンにかからない" % name, [[i + 1 for i, q in enumerate(b["cells"]) if hit(q, c, 2)], sum(1 for q in b["cards"] if hit(q, c, 2)), sum(1 for q in tools if hit(q, c, 2))], [[], 0, 0])


SPLIT = "[...document.querySelectorAll(%r)].filter((e) => e.getClientRects().length && new Set([...e.getClientRects()].map((r) => Math.round(r.top / 6))).size > 1).map((e) => e.textContent.slice(0, 24))"


def howto_ok(ch, name):
    ch.eval("__app.howto.open(0)"); time.sleep(0.3)
    bad = []
    for i in range(12):
        ch.eval("__app.howto.close(); __app.howto.open(%d)" % i); time.sleep(0.12)
        r = jeval(ch, """(() => { const a = document.querySelector('#howto .ht-art'), b = document.querySelector('#howto .ht-body'), l = document.querySelector('#howto .ht-lead'), hd = document.querySelector('#howto .ht-head').getBoundingClientRect();
          const g = document.createRange(); g.selectNodeContents(l); return { ax: a.scrollWidth - a.clientWidth, bx: b.scrollWidth - b.clientWidth, gap: g.getBoundingClientRect().top - hd.bottom, split: %s, key: [...document.querySelectorAll('#howto .gl-term')].some((e) => e.nextSibling && /^（?H キー/.test(e.textContent + (e.nextSibling.textContent || ''))) }; })()""" % (SPLIT % "#howto .nb"))
        if r["ax"] > 0 or r["bx"] > 0 or r["gap"] < 7 or r["split"] or r["key"]:
            bad.append((i + 1, r))
    check("④ %s・使い方 12ページ: 図がはみ出さない・1行目が見出しの線にくっつかない・まとまりの途中で行が変わらない" % name, bad, [])
    ch.eval("__app.howto.open(7)"); time.sleep(0.2)
    check("④ %s・使い方: 「H キー」の「キー」は、用語（曲のキー）のリンクにしない" % name, ch.eval("[...document.querySelectorAll('#howto .ht-notes li')].filter((e) => /H キー/.test(e.textContent)).every((e) => ![...e.querySelectorAll('.gl-term')].some((t) => t.textContent === 'キー'))"), True)
    ch.eval("__app.howto.close()"); time.sleep(0.2)


# ---------------------------------------------------------------- 調査（パソコン・スマホ）
STUDY = "study=pilot&pid=T8043&cloud=off&fresh=1&skipms=1000&composemin=800&opener=0"


def jump(ch, p):
    ch.eval("__app.study.devJump(%r)" % p)
    until(lambda: ch.eval("__app.study.phase") == p); time.sleep(0.35)


def foot(ch):
    return jeval(ch, "(() => { const f = document.querySelector('.st-foot').getBoundingClientRect(); return Math.round(f.top); })()")


# 絵の見えている部品（透明・かくれているものは除く）が、絵の場所の、上・下・左・右から、何 px 出ているか（出ていなければ 0）
ART_OUT = """((art) => { if (!art) return 0; const a = art.getBoundingClientRect(); let o = 0;
  art.querySelectorAll('*').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return; for (let p = e; p && p !== art; p = p.parentElement) { const s = getComputedStyle(p); if (s.visibility === 'hidden' || +s.opacity === 0) return; }
    o = Math.max(o, a.top - r.top, r.bottom - a.bottom, a.left - r.left, r.right - a.right); }); return Math.round(o * 10) / 10; })"""


# 行の頭が、「は・が・を・に・も・と…」だけで始まっている所（前の言葉と離れている。例:「（A → E）／もルートが」「『音程』／といいます」）
LINE_HEAD = r"""((sel) => { const out = [], inl = (e) => /^(inline|contents)$/.test(getComputedStyle(e).display);
  for (const root of document.querySelectorAll(sel)) for (const el of [root, ...root.querySelectorAll('*')]) {
    if (inl(el) || el.closest('svg,[aria-hidden="true"]')) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.whiteSpace === 'nowrap' || /flex|grid/.test(cs.display)) continue;
    let s = ''; const pos = [], r = document.createRange(); let n;
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (t) => { for (let p = t.parentElement; p && p !== el; p = p.parentElement) if (!inl(p)) return NodeFilter.FILTER_REJECT; return NodeFilter.FILTER_ACCEPT; } });
    while ((n = tw.nextNode())) for (let i = 0; i < n.data.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getClientRects(), q = b[b.length - 1]; s += n.data[i]; pos.push(q && q.width > 0 ? q.bottom : null); }
    let last = null; for (let i = 0; i < pos.length; i++) { if (pos[i] === null) continue; if (last !== null && pos[i] - last > 6) { const m = /^(?:にも|には|では|でも|とは|から|まで|より|です|という|など|は|が|を|に|で|と|の|も|へ|や)/.exec(s.slice(i)), prev = s.slice(0, i).trimEnd().slice(-1); if (m && prev && !/[ぁ-ん、。・：:（(「『]/.test(prev)) out.push(s.slice(Math.max(0, i - 10), i) + '／' + s.slice(i, i + 8)); } last = pos[i]; } }
  return out; })"""


def scan_slides(ch, name, overflow):
    rows = json.loads(ch.eval("""(async () => { const S = __app.slides, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
      for (const st of __stages) { if (!S.hasSlides(st)) continue; S.close(); S.open(st, { index: 0 }); S.full = true; S.render();
        for (let i = 0; i < S.count; i++) { S.go(i); await wait(18); const b = document.querySelector('#slides .sl-body'), n = document.querySelector('#sl-next').getBoundingClientRect(); out.push({ id: st.id, i: i + 1, y: b.scrollHeight - b.clientHeight, pos: Math.round(n.top), art: %s(document.querySelector('#slides .sl-art')), head: %s('#slides .sl-body'), split: %s }); } }
      S.close(); return JSON.stringify(out); })()""" % (ART_OUT, LINE_HEAD, SPLIT % "#slides .nb")))
    check("④ %s・説明のスライド（%d枚）: 「次へ」の高さが、どの1枚でも同じ" % (name, len(rows)), len(set(r["pos"] for r in rows)), 1)
    check("④ %s・説明のスライド: 絵が、絵の場所からはみ出さない（題の線・下の文に重ならない）" % name, [(r["id"], r["i"], r["art"]) for r in rows if r["art"] > 1], [])
    check("④ %s・説明のスライド: まとまりの途中で、行が変わらない" % name, [(r["id"], r["i"], r["split"]) for r in rows if r["split"]], [])
    check("④ %s・説明のスライド: 行の頭が「も」「に」「と」などだけで始まらない" % name, [(r["id"], r["i"], r["head"]) for r in rows if r["head"]], [])
    if overflow is not None:
        check("④ %s・説明のスライド: 縦にあふれない" % name, [(r["id"], r["i"], r["y"]) for r in rows if r["y"] > overflow], [])
    return rows


def scan_theory(ch, name):
    rows = json.loads(ch.eval("""(async () => { const T = __app.theory, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
      for (const c of T.chapters) for (let i = 0; i < c.cards.length; i++) { T.start(c.id, i); await wait(30); const b = document.querySelector('#theory .th-body'), n = document.querySelector('#theory #th-next').getBoundingClientRect(); out.push({ id: c.id, i: i + 1, y: b.scrollHeight - b.clientHeight, x: b.scrollWidth - b.clientWidth, pos: Math.round(n.top), head: %s('#theory .th-body'), split: %s }); }
      return JSON.stringify(out); })()""" % (LINE_HEAD, SPLIT % "#theory .nb")))
    check("④ %s・理論の基礎（%d枚）: 「次へ」の高さが、どの1枚でも同じ" % (name, len(rows)), len(set(r["pos"] for r in rows)), 1)
    check("④ %s・理論の基礎: まとまりの途中で、行が変わらない・横にはみ出さない" % name, [(r["id"], r["i"], r["split"], r["x"]) for r in rows if r["split"] or r["x"] > 0], [])
    check("④ %s・理論の基礎: 行の頭が「も」「に」「と」などだけで始まらない" % name, [(r["id"], r["i"], r["head"]) for r in rows if r["head"]], [])
    return rows


def warn_ok(ch, name, touch):
    """ 質問のページ: 答えずに「次へ」を押すと、赤い知らせと印が出る。全部答えたら、知らせも消えて（以前は残っていた）、次のページへ進める """
    vis = "(() => { const e = document.querySelector('.st-warn'); return e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; })()"
    n = ch.eval("document.querySelectorAll('.st-q').length")
    a0 = ch.eval(vis); press(ch, "#st-submit", touch); time.sleep(0.3)
    a1 = [ch.eval(vis), ch.eval("document.querySelectorAll('.st-q.missing').length")]
    ch.eval("document.querySelectorAll('.st-q').forEach((q, i) => { if (i) q.querySelectorAll('input')[1].click(); })"); time.sleep(0.1)
    a2 = [ch.eval(vis), ch.eval("document.querySelectorAll('.st-q.missing').length")]
    ch.eval("document.querySelector('.st-q input').click()"); time.sleep(0.1)
    a3 = [ch.eval(vis), ch.eval("document.querySelectorAll('.st-q.missing').length")]
    check("⑤ %s・質問: 答えずに進むと知らせが出る → 1つ残っているあいだは残る → 全部答えたら消える" % name, [a0, a1, a2, a3], [False, [True, n], [True, 1], [False, 0]])
    press(ch, "#st-submit", touch); time.sleep(0.3)
    ok("⑤ %s・質問: 全部答えたら、次のページへ進む" % name, "2/2" in ch.eval("(document.querySelector('.st-where .st-kind') || {}).textContent || ''"), ch.eval("document.querySelector('.st-main').innerText.slice(0, 80)"))


def scenario_macstudy():
    with ChromeSession(width=1440, height=740) as ch:
        open_page(ch, STUDY, "study")
        r = jeval(ch, "(() => { const m = document.querySelector('.st-main'); return { over: m.scrollHeight - m.clientHeight, txt: document.body.innerText }; })()")
        ok("⑤ Mac・同意: スクロールせずに、全部見える", r["over"] <= 1, r["over"])
        check("⑤ 横になぞって端まで行っても、ブラウザの「前のページへ戻る」が働かない（画面ぜんぶ = none・下の駒の列 = contain）", jeval(ch, "[getComputedStyle(document.documentElement).overscrollBehaviorX, getComputedStyle(document.querySelector('#tray')).overscrollBehaviorX]"), ["none", "contain"])
        check("⑤ 参加者に見える文字に、「パイロット」「本番」が出ない（同意）", [w for w in ("パイロット", "本番") if w in r["txt"]], [])
        tops = {"同意": foot(ch)}
        for c in ("#st-consent-0", "#st-consent-1", "#st-consent-2", "#st-agree"):
            press(ch, c, False)
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')")); time.sleep(0.3); tops["参加者番号"] = foot(ch)
        press(ch, "#st-sound", False); press(ch, "#st-next", False); until(lambda: ch.eval("__app.study.phase") == "bg"); time.sleep(0.3); tops["アンケート 1/2"] = foot(ch)
        check("⑤ 質問の空欄（＿＿）が、途中で切れない", ch.eval("[...document.querySelectorAll('.st-q .nb, .st-qtext .nb')].filter((e) => /＿/.test(e.textContent) && new Set([...e.getClientRects()].map((r) => Math.round(r.top / 6))).size > 1).length"), 0)
        warn_ok(ch, "Mac", False)
        for p, nm in (("pre_ops", "操作の練習"), ("pre_prac", "メロディ"), ("pre_test", "知識テスト"), ("learn_theory", "理論"), ("mid", "確認クイズ"), ("pre_build", "作る課題"), ("learn_tutorial", "チュートリアル"), ("free_compose", "自由に作る")):
            jump(ch, p); tops[nm] = foot(ch)
        ok("⑤ Mac・調査の画面: 下のボタンの欄の高さが、どの画面でも同じ", max(tops.values()) - min(tops.values()) <= 2, tops)
        # 課題の画面: 盤が大きく見える
        for p, nm in (("pre_ops", "操作の練習"), ("pre_prac", "メロディ"), ("pre_build", "作る課題")):
            jump(ch, p); press(ch, "#st-go", False); until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.3)
            board_clear(ch, "Mac・調査の%s" % nm, 100)
        jump(ch, "learn_tutorial"); press(ch, "#st-go", False); until(lambda: ch.eval("__app.state") == "slides")
        scan_slides(ch, "Mac", 1)
        jump(ch, "learn_theory"); press(ch, "#st-go", False); until(lambda: ch.eval("__app.theory.isOpen")); time.sleep(0.4)
        rows = scan_theory(ch, "Mac")
        long = [(r["id"], r["i"], r["y"]) for r in rows if r["y"] > 1]
        ok("④ Mac・理論の基礎: スクロールがいるのは、1枚まで（音程の表）", len(long) <= 1, long)
        # 終わりの画面
        ch.eval("__app.study.devFill()"); jump(ch, "free"); until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.6)
        press(ch, "#btn-clear-next", False); until(lambda: ch.eval("__app.study.phase") == "end"); time.sleep(0.8)
        t = ch.eval("(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let s = '', n; while ((n = w.nextNode())) { const e = n.parentElement, c = getComputedStyle(e); if (e.getClientRects().length && c.visibility !== 'hidden' && !['SCRIPT', 'STYLE'].includes(e.tagName)) s += n.nodeValue; } return s; })()")
        check("⑤ 終わりの画面に、「記録中」「中断の仕方」「パイロット」が出ない", [w for w in ("記録中", "中断の仕方", "パイロット") if w in t], [])
        check("Mac・調査: JS のエラー", jeval(ch, "window.__errors || []"), [])


def scenario_phonegame():
    with ChromeSession(width=402, height=654, dpr=2, mobile=True, touch=True, ua=UA) as ch:
        open_page(ch, "fresh=1")
        press(ch, "#title [data-act=free]", True); until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.5)
        board_clear(ch, "スマホ縦・フリープレイ", 55)
        # 「盤の場所をタップすると置けます」は、置いたら消える
        pc = ch.eval("(() => { const e = document.querySelector('#tray .pc'); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, Number(e.dataset.id)]; })()")
        ch.tap(pc[0], pc[1]); time.sleep(0.3)
        n0 = ch.eval("[...document.querySelectorAll('#toasts .toast')].filter((e) => /盤の場所/.test(e.textContent)).length")
        ch.tap(*slot_xy(ch, 0)); time.sleep(0.35)
        r = jeval(ch, "[__app.game.board[0], [...document.querySelectorAll('#toasts .toast')].filter((e) => /盤の場所/.test(e.textContent)).length]")
        check("⑥ スマホ: 駒を選ぶと「盤の場所をタップ…」が出る → 置いたら、すぐ消える", [n0, r[0] == int(pc[2]), r[1]], [1, True, 0])
        ch.eval("__app.game.clear()"); time.sleep(0.3)
        most, over = 0, 0
        for k, n in enumerate(FREE[0] + FREE[1]):
            place(ch, [n], k, 0.3); cs = jeval(ch, CARDS); most = max(most, len(cs)); b = jeval(ch, BOARD)
            over += sum(1 for c in cs for q in b["cells"] if hit(c, q, 1))
        check("② スマホ縦: 点の理由の札は、いつも1枚まで・盤の場所に、まったくかからない", [most, over], [1, 0])
        labels_clear(ch, "スマホ縦・フリープレイ 8つ")
        # ヒントの候補の札（手前の段）: 6番・7番・8番が次のとき、となりの駒の名前にかからない
        ch.eval("__app.scorefx.clear(); for (let i = 0; i < 8; i++) __app.game.remove(i, { source: 'preset' })"); ch.eval("__app.game.setHints(true)"); place(ch, FULL[0][:5], 0, 0.2); time.sleep(0.5); names_clear(ch, "スマホ縦・ヒントあり")
        place(ch, [FULL[0][5]], 5, 0.4); time.sleep(0.5); names_clear(ch, "スマホ縦・ヒントあり")
        place(ch, [FULL[0][6]], 6, 0.4); time.sleep(0.5); names_clear(ch, "スマホ縦・ヒントあり"); ch.eval("__app.game.setHints(false)")
        # メロディ: 札は出さない（帯に同じ点が出る）
        ch.eval("__app.startStage(__melodies[0], 'melody')"); time.sleep(1.4); seen = 0
        for k, n in enumerate(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ"]):
            place(ch, [n], k, 0.3); seen += len(jeval(ch, "[...document.querySelectorAll('#score-fx .fx-card')].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none' && getComputedStyle(e.parentElement).display !== 'none').map((e) => 1)"))
        check("② スマホ縦・メロディ: 点の理由の札は、出さない（帯に、同じ点と記号が出る）", seen, 0)
        board_clear(ch, "スマホ縦・メロディ", 40)
        # チャレンジステージの帯
        ch.eval("__app.startStage(__trials[0], 'trial')"); time.sleep(1.0)
        ok("③ スマホ縦・チャレンジステージ: 帯の先頭に、よけいな数字がつかない", ch.eval("document.querySelector('#step-bar').textContent").startswith("条件"), ch.eval("document.querySelector('#step-bar').textContent"))
        # クリアのあとの「次へ」の欄
        ch.eval("__app.clearDelayOverride = 300; __app.startStage(__stages[1], 'tutorial')"); time.sleep(1.2)
        for s, n in jeval(ch, "__app.game.stage.solution"):
            place(ch, [n], s, 0.3)
        until(lambda: ch.eval("__app.state") == "result"); time.sleep(0.5)
        check("③ スマホ縦・クリアの結果: いちばん上から見える", ch.eval("document.querySelector('#result .card').scrollTop"), 0)
        press(ch, "#result-btns button:nth-child(2)", True); time.sleep(0.6)
        clear_bar_ok(ch, "スマホ縦")
        ch.eval("__app.showTitle()"); time.sleep(0.4)
        howto_ok(ch, "スマホ縦")
        check("スマホ縦: JS のエラー", jeval(ch, "window.__errors || []"), [])


def scenario_phonestudy():
    with ChromeSession(width=402, height=654, dpr=2, mobile=True, touch=True, ua=UA) as ch:
        open_page(ch, STUDY, "study")
        h = {"同意": ch.eval("document.querySelector('.st-top').getBoundingClientRect().height")}
        for p in ("bg", "pre_ops", "pre_test"):
            jump(ch, p); h[p] = ch.eval("document.querySelector('.st-top').getBoundingClientRect().height")
            if p == "bg":
                warn_ok(ch, "スマホ縦", True)
        ok("⑤ スマホ縦・調査: 上の欄は、2段まで（100px 以下）", max(h.values()) <= 100, h)
        for p, nm in (("pre_ops", "操作の練習"), ("pre_prac", "メロディ"), ("pre_build", "作る課題")):
            jump(ch, p); press(ch, "#st-go", True); until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.3)
            board_clear(ch, "スマホ縦・調査の%s" % nm, 50)
            r = jeval(ch, "(() => { const b = document.querySelector('#rec-badge'); if (!b || getComputedStyle(b).display === 'none') return null; const r = b.getBoundingClientRect(); const n = [...document.querySelectorAll('#tray .pc .nm')].map((e) => e.getBoundingClientRect()).filter((q) => q.width && q.left < innerWidth); return { w: Math.round(r.width), h: Math.round(r.height), hit: n.filter((q) => Math.min(q.right, r.right) - Math.max(q.left, r.left) > 0 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 0).length, pe: getComputedStyle(b).pointerEvents }; })()")
            ok("⑥ スマホ縦・調査の%s: 左下の記録の印は、小さい点だけ・駒の名前を隠さない・指を受けない" % nm, r is None or (r["w"] <= 26 and r["h"] <= 26 and r["hit"] == 0 and r["pe"] == "none"), r)
        # 用語の説明: 指で開いて、そのまま開いている。どこかをタップで閉じる
        jump(ch, "learn_theory"); press(ch, "#st-go", True); until(lambda: ch.eval("__app.theory.isOpen")); time.sleep(0.4)
        scan_theory(ch, "スマホ縦")
        ch.eval("__app.theory.start('c1', 7)"); time.sleep(0.4)
        press(ch, "#theory .th-text .gl-term", True); time.sleep(0.6)
        a = ch.eval("document.querySelectorAll('.gl-pop').length")
        ch.tap(200, 60); time.sleep(0.4)
        check("⑥ スマホ縦: 用語をタップすると、説明が開いたまま（開いた瞬間に閉じない）→ どこかをタップで閉じる", [a, ch.eval("document.body.classList.contains('gl-open')")], [1, False])
        jump(ch, "learn_tutorial"); press(ch, "#st-go", True); until(lambda: ch.eval("__app.state") == "slides")
        scan_slides(ch, "スマホ縦", 1)
        # 自由に作る: 「次へ」の欄が、盤・駒にかからない
        ch.eval("__app.study.devFill()"); jump(ch, "free_compose"); press(ch, "#st-go", True); until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.3)
        clear_bar_ok(ch, "スマホ縦・自由に作る")
        board_clear(ch, "スマホ縦・自由に作る", 50)
        check("スマホ縦・調査: JS のエラー", jeval(ch, "window.__errors || []"), [])


def scenario_land():
    with ChromeSession(width=844, height=390, dpr=2, mobile=True, touch=True, ua=UA) as ch:
        open_page(ch, STUDY, "study")
        for p, nm in (("pre_ops", "操作の練習"), ("pre_prac", "メロディ"), ("pre_build", "作る課題")):
            jump(ch, p); press(ch, "#st-go", True); until(lambda: ch.eval("__app.state") == "play"); time.sleep(1.3)
            board_clear(ch, "スマホ横・調査の%s" % nm, 40)          # 以前は、帯が上にあって、マスが 20px しかなかった
        jump(ch, "learn_tutorial"); press(ch, "#st-go", True); until(lambda: ch.eval("__app.state") == "slides")
        scan_slides(ch, "スマホ横", None)
        open_page(ch, "fresh=1")
        ch.eval("__app.clearDelayOverride = 300; __app.startStage(__stages[1], 'tutorial')"); time.sleep(1.3)
        over = 0
        for s, n in jeval(ch, "__app.game.stage.solution"):
            place(ch, [n], s, 0.3); b = jeval(ch, BOARD); over += sum(1 for c in jeval(ch, CARDS) for q in b["cells"] if hit(c, q, 1))
        check("② スマホ横: 点の理由の札が、盤の場所にかからない", over, 0)
        until(lambda: ch.eval("__app.state") == "result"); time.sleep(0.4)
        ch.eval("document.querySelector('#result-btns button:nth-child(2)').click()"); time.sleep(0.6)
        clear_bar_ok(ch, "スマホ横")
        check("スマホ横: JS のエラー", jeval(ch, "window.__errors || []"), [])


def main():
    global PORT
    only = sys.argv[1:] or ["static", "macgame", "macstudy", "phonegame", "phonestudy", "land"]
    if "static" in only:
        scenario_static()
    if not chrome_available():
        print("test_round43_ui: Chrome がないので、画面の検査は省略（checks=%d fails=%d）" % (checks, fails))
        return 1 if fails else 0
    srv, PORT = serve()
    try:
        for name, fn in (("macgame", scenario_macgame), ("macstudy", scenario_macstudy), ("phonegame", scenario_phonegame), ("phonestudy", scenario_phonestudy), ("land", scenario_land)):
            if name in only:
                t0 = time.time(); fn()
                if len(only) < 6 or os.environ.get("TIMES"):
                    print("  （%s %.0f秒）" % (name, time.time() - t0))
    finally:
        srv.shutdown()
    print("test_round43_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
