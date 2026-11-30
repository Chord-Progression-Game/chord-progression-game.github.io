#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
駒の上の3Dの人型（2026-12-01）の画面のテスト。本物の Chrome で、ユーザーと同じ道すじ（駒を置く・外す・分割する）で確かめる。
  ① 盤に駒を置くと、駒の上に、その駒の性格の姿勢の人型が立つ（働き・種類で決まる。ご指定の割り当て）
  ② 偽終止が決まると、その最後の駒の人型が「考える人」になり、決まらなくなると、もとの姿勢にもどる
  ③ 分割したマスの駒は、半分の大きさの人型
  ④ 姿勢の切りかえが、なめらかに終わる（数が有限・目標に届く）
  ⑤ 下の駒のカードも、同じ姿勢の人型の絵（data-pose・小さな絵の CSS）。凡例は、形ではなく色だけ
  ⑥ 形を自分で選んだ自作コード・「→」は、これまでどおりの形（人型なし）
  ⑦ ?figures=0 で、これまでの形（球・立方体・三角錐・ひし形）にもどる。setFigures で、盤を作り直さずに切りかえられる
  ⑧ スマホ（縦）でも、人型が出て、エラーがない
  ※ 見た目の良し悪しは、画像を見て確かめる（tools/game_lab/figure_sheet.py・scratchpad のスクリプト）
実行:  python3 tools/host_tests/test_figures_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve  # noqa: E402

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


def open_free(ch, port, query=""):
    ch.open("http://127.0.0.1:%d/index.html%s" % (port, ("?" + query) if query else ""))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.5)


def put(ch, names):
    # 「→」は、t.byName では引けないので、くり返しの駒の ID（t.repeatId）で置く
    ch.eval("(() => { const G = __app.game, t = __app.table; G.clear(); %s })()" % " ".join(("G.place(%d, t.repeatId);" % i) if n == "→" else ("G.place(%d, t.byName(%r).id);" % (i, n)) for i, n in enumerate(names) if n))
    time.sleep(0.4)


def poses(ch):
    return jeval(ch, "__app.scene.pieces.map((p) => p && p.group.userData.figure ? p.group.userData.figure.name : (p ? '(形)' : null))")


EXPECT = {"Ⅰ": "hips", "Ⅱm7": "arabesque", "Ⅴ7": "surprise", "Ⅵm7": "think", "ⅣM7": "arabesque", "Ⅲ7": "surprise", "Ⅵm": "think", "Ⅴsus47": "armsup",
          "Ⅵ♭M7": "leap", "Ⅶ♭7": "dive", "Ⅳm7": "cool", "Ⅵ": "pray", "Ⅶm7-5": "tiptoe", "Ⅴ#dim7": "sneak", "Ⅱ♭7": "handstand"}


def scenario_pc(ch, port, label):
    open_free(ch, port)
    check(label + " 人型を使っている（既定）・body.figures", jeval(ch, "[__app.scene.figuresOn, document.body.classList.contains('figures')]"), [True, True])
    # ① 駒の性格どおりの姿勢（8つ + 8つ）
    first = ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅴsus47", "Ⅱ♭7", "Ⅵ♭M7", "Ⅶ♭7", "Ⅵ"]
    put(ch, first)
    check(label + " ① 盤の人型の姿勢（ⅣM7 Ⅲ7 Ⅵm7 Ⅴsus47 / Ⅱ♭7 Ⅵ♭M7 Ⅶ♭7 Ⅵ）", poses(ch), [EXPECT[n] for n in first])
    second = ["Ⅳm7", "Ⅶm7-5", "Ⅴ#dim7", "Ⅰ", "Ⅱm7", "Ⅴ7", "Ⅵm", "Ⅴsus47"]
    put(ch, second)
    check(label + " ① 盤の人型の姿勢（2組目）", poses(ch), [EXPECT[n] for n in second])
    ok(label + " ① 人型は、駒の上（板の天面）に立つ。大きさは、立った姿の高さの 1.16 倍（2026-12-01: 少しだけ大きく）", jeval(ch, "__app.scene.pieces.every((p) => { const f = p.group.userData.figure; return f.group.position.y > 0.2 && f.group.position.y < 0.24 && Math.abs(f.group.scale.x - 1.16) < 1e-9; })"))
    ok(label + " ① 人型の位置（板のうしろ寄り）: 文字（手前）にかぶらない", jeval(ch, "__app.scene.pieces.every((p) => p.group.userData.figure.group.position.z < 0)"))
    # ② 偽終止（Ⅴ7 → Ⅵm7 をフレーズの終わりに）: 最後の駒が「考える人」
    put(ch, ["Ⅰ", "Ⅱm7", "Ⅴ7", "Ⅵm7"])
    ids = jeval(ch, "__app.game.analysis.instances.map((i) => i.kind)")
    ok(label + " ② 偽終止が決まっている", "deceptive_cadence" in ids, str(ids))
    check(label + " ② 偽終止の最後の駒（4番）が、考える人。ほかは、駒の姿勢", poses(ch)[:4], ["hips", "arabesque", "surprise", "think"])
    ch.eval("__app.game.remove(2)")
    time.sleep(0.4)
    check(label + " ② Ⅴ7 を外して、偽終止が消えても、4番の人型は、考える人のまま（Ⅵm 系は、一律で考える人。2026-12-01 のご指定）", poses(ch)[:4], ["hips", "arabesque", None, "think"])
    # ピカルディ終止（…Ⅴ7 → Ⅵ）は、駒そのものが「手を合わせる」
    put(ch, ["Ⅰ", "Ⅱm7", "Ⅴ7", "Ⅵ"])
    check(label + " ② ピカルディ終止の最後の駒（Ⅵ）は、手を合わせる", poses(ch)[3], "pray")
    # ③ 分割したマス: 前半・後半の人型が、半分の大きさ
    put(ch, ["Ⅰ", "Ⅴ7"])
    ch.eval("(() => { const G = __app.game, t = __app.table; G.placeAt(1, 'R', t.byName('Ⅳm7').id); })()")
    time.sleep(0.5)
    sc = jeval(ch, "(() => { const a = __app.scene.pieces[1], b = __app.scene.pieces2[1]; return [a && a.group.userData.figure && +a.group.userData.figure.group.scale.x.toFixed(2), b && b.group.userData.figure && +b.group.userData.figure.group.scale.x.toFixed(2), a && a.group.userData.figure && a.group.userData.figure.name, b && b.group.userData.figure && b.group.userData.figure.name]; })()")
    check(label + " ③ 分割したマス: 前半・後半の人型は、半分の大きさ（0.55 × 1.16 = 0.64）・それぞれの駒の姿勢", sc, [0.64, 0.64, "surprise", "cool"])
    # ④ 姿勢の切りかえ
    put(ch, ["Ⅰ"])
    r = jeval(ch, """(() => { const f = __app.scene.pieces[0].group.userData.figure; f.setPose('handstand'); let n = 0; while (n < 400) { f.update(1 / 60, n / 60, 0); n++; const c = f.cur, g = f.target; if (Object.keys(c).every((k) => Math.abs(c[k] - g[k]) < 1e-3)) break; }
      const p = f.body.position; return [n < 400, Number.isFinite(p.x) && Number.isFinite(p.y), f.name, +n]; })()""")
    ok(label + " ④ 姿勢の切りかえ: 7秒より前に、目標の姿勢に届く（逆立ちへ）・位置が有限", r[0] and r[1] and r[2] == "handstand", str(r))
    ok(label + " ④ 切りかえは、なめらか（1秒以内で終わる = 60 コマ + 余裕）", r[3] <= 120, str(r))
    # ⑤ 下の駒のカード
    time.sleep(1.0)
    cards = jeval(ch, "[...document.querySelectorAll('#tray .pc')].map((e) => [e.dataset.id, e.dataset.pose || ''])")
    byname = {}
    for cid, pose in cards:
        nm = jeval(ch, "__app.table.byId(%s).name" % cid)
        byname[nm] = pose
    ok(label + " ⑤ 下の駒のカードに、姿勢（data-pose）が付く（31駒すべて。「→」はなし）", all(byname.get(n) == w for n, w in EXPECT.items() if n in byname) and len(byname) > 20, str({k: v for k, v in byname.items() if EXPECT.get(k) != v}))
    css = jeval(ch, "(() => { const s = document.getElementById('pose-icons'); return s ? s.textContent.split('\\n').length : 0; })()")
    check(label + " ⑤ 小さな絵の CSS が、13 姿勢ぶん入る", css, 13)
    ok(label + " ⑤ 小さな絵が、実際に使われている（--fig の値）", jeval(ch, "(() => { const e = document.querySelector('#tray .pc[data-pose=\"hips\"] .ic'); return !!e && getComputedStyle(e).getPropertyValue('--fig').includes('data:image/png'); })()"))
    check(label + " ⑤ 凡例の、形（丸・四角・三角・ひし形）は、色だけの四角に", jeval(ch, "[...document.querySelectorAll('.legend .lg')].map((e) => [getComputedStyle(e).clipPath, getComputedStyle(e).borderRadius])"), [["none", "2px"]] * 4)
    # ⑤b 手足は、つけ根から先へ細くなる（ひざに段がない。2026-12-01）: もものひざ側の半径 = すねのひざ側の半径（2つの球が、ぴったり重なる）
    r = jeval(ch, """(() => { const f = __app.scene.pieces[0].group.userData.figure, g = (m) => { m.geometry.computeBoundingBox(); return m.geometry.boundingBox; };
      const t = g(f.m.tA), s = g(f.m.sA), len = (m) => m.geometry.parameters ? m.geometry.parameters.length : null;
      // ローカルの y: もも = 中心の間の長さ L の、+y 側（ひざ）の球の半径 = t.max.y - L/2 / すね = −y 側（ひざ）の球の半径 = −(s.min.y + L/2)
      const Lt = 0.215, Ls = 0.20;
      return [+(t.max.y - Lt / 2).toFixed(4), +(-(s.min.y + Ls / 2)).toFixed(4), +(-(t.min.y + Lt / 2)).toFixed(4), +(s.max.y - Ls / 2).toFixed(4)]; })()""")
    check(label + " ⑤b ひざ: もものひざ側の半径 = すねのひざ側の半径（0.054）。つけ根（0.066）より細く、足首（0.043）へ、さらに細く", r, [0.054, 0.054, 0.066, 0.043])
    # ⑤c 「→」の駒に、前のコマの人型の、うすい影（半透明の絵）。前が空きなら出ない・前の駒が変わると、影の姿勢も変わる
    put(ch, ["Ⅰ", "→", "Ⅱm7", "→", "→", None, "Ⅴ7", "→"])
    time.sleep(1.0)
    gh = jeval(ch, "__app.scene.pieces.map((p) => p && p.group.userData.ghost ? [p.group.userData.ghostPose, p.group.userData.ghost.visible] : null)")
    check(label + " ⑤c 「→」の影: 1番（Ⅰ）→ 腰に手 / 3番（Ⅱm7）→ 片足 / 4・5番は、そのまた前をたどる / 8番（Ⅴ7 のあと）→ 手を上げて片ひざ。空きの先（6番）・駒のない所は、なし", [gh[1], gh[3], gh[4], gh[7], gh[0], gh[2], gh[5], gh[6]], [["hips", True], ["arabesque", True], ["arabesque", True], ["surprise", True], None, None, None, None])
    ok(label + " ⑤c 影は、半透明の絵の板（人型のメッシュではない）・材質の絵は、みんなで使いまわす", jeval(ch, "(() => { const a = __app.scene.pieces[1].group.userData.ghostPlane, b = __app.scene.pieces[3].group.userData.ghostPlane; return a.material.transparent === true && a.material.opacity < 0.6 && a.material.depthWrite === false && a.material.userData.keepMap === true && a.material.map !== b.material.map; })()"))
    put(ch, ["Ⅱm7", "→"])
    time.sleep(0.5)
    check(label + " ⑤c 前の駒を変えると、影の姿勢も変わる（Ⅱm7 のあとの → は、片足）", jeval(ch, "__app.scene.pieces[1].group.userData.ghostPose"), "arabesque")
    ch.eval("(() => { const G = __app.game, t = __app.table; G.place(0, t.byName('Ⅴ7').id); })()")
    time.sleep(0.6)
    check(label + " ⑤c Ⅴ7 に置きかえると、影は、手を上げて片ひざ", jeval(ch, "__app.scene.pieces[1].group.userData.ghostPose"), "surprise")
    ch.eval("__app.game.remove(0)")
    time.sleep(0.6)
    check(label + " ⑤c 前の駒を外す（先頭の → の前は、空き）と、影が消える（休み）", jeval(ch, "__app.scene.pieces[1].group.userData.ghost.visible"), False)
    # ⑤d ヒントの札に、人型の小さな絵（左に）。絵を入れた札は、文字だけの札より、横に広い
    ch.eval("(() => { const G = __app.game, t = __app.table; G.clear(); G.place(0, t.byName('ⅣM7').id); G.setHints(true); })()")
    time.sleep(1.0)
    n = jeval(ch, "__app.scene.ghosts.length")
    ok(label + " ⑤d ヒントの札が出る", n >= 3, str(n))
    wide = jeval(ch, "(() => { const g = __app.scene.ghosts[0]; return g.sprite.scale.x / g.sprite.scale.y; })()")
    ch.eval("__app.scene.figuresOn = false; __app.game.setHints(false); __app.game.setHints(true);")
    time.sleep(0.8)
    plain = jeval(ch, "(() => { const g = __app.scene.ghosts[0]; return g.sprite.scale.x / g.sprite.scale.y; })()")
    ch.eval("__app.scene.figuresOn = true; __app.game.setHints(false); __app.game.setHints(true);")
    time.sleep(0.8)
    ok(label + " ⑤d ヒントの札: 人型の絵が入ると、同じ文字の札より、横に広い（%.2f > %.2f）" % (wide, plain), wide > plain + 0.15)
    ch.eval("__app.game.setHints(false)")
    # ⑥ 形を選んだ自作コード・「→」は、人型なし
    r = jeval(ch, """(() => { const sc = __app.scene, t = __app.table;
      const fake = { id: 9999, name: 'テスト', symbol: 'X', fn: 'T', shape: 'star', type: 'maj', rootPc: 0, semitones: [0, 4, 7], isRepeat: false, color: '#e9b93f' };
      sc.setPiece(5, fake, { animate: false }); sc.setPiece(6, t.byId(t.repeatId), { animate: false });
      const a = sc.pieces[5].group.userData, b = sc.pieces[6].group.userData; return [!!a.figure, !!b.figure, a.shape.type, b.shape.type]; })()""")
    check(label + " ⑥ 形を選んだ自作コード・「→」は、人型の駒ではない（星・矢印の形。「→」には、影の板だけ）", r[:2], [False, False])
    # ⑥b 形を自分で選んだ自作コードの次の「→」には、人型の影を出さない（その駒は、人型でなく、選んだ形で出ているので）。作りなおし（refreshFigures）のあとも、影が出る
    r = jeval(ch, """(() => { const sc = __app.scene, t = __app.table;
      const fake = { id: 9999, name: 'テスト', symbol: 'X', fn: 'T', shape: 'star', type: 'maj', rootPc: 0, semitones: [0, 4, 7], isRepeat: false, color: '#e9b93f' };
      sc.setPiece(5, fake, { animate: false }); sc.setPiece(6, t.byId(t.repeatId), { animate: false }); sc.refreshFigures();
      const a = sc.pieces[6].group.userData; const shapeGhost = !!(a.ghost && a.ghost.visible);
      sc.setPiece(5, t.byName('ⅣM7'), { animate: false }); sc.refreshFigures();
      const b = sc.pieces[6].group.userData; return [shapeGhost, !!(b.ghost && b.ghost.visible), b.ghostPose]; })()""")
    check(label + " ⑥b 形を選んだ自作コードの「→」: 影なし / ふつうの駒（ⅣM7）に置きかえて作りなおすと、影が出る（片足）", r, [False, True, "arabesque"])
    # ⑦ setFigures で切りかえ
    put(ch, ["Ⅰ", "Ⅲ7", "ⅣM7"])
    ch.eval("__app.scene.setFigures(false)")
    time.sleep(0.3)
    check(label + " ⑦ 人型を切ると、盤の駒は、これまでの形（人型なし）", poses(ch)[:3], ["(形)", "(形)", "(形)"])
    ch.eval("__app.scene.setFigures(true)")
    time.sleep(0.3)
    check(label + " ⑦ 人型を入れると、同じ並びの駒に、人型がもどる", poses(ch)[:3], ["hips", "surprise", "arabesque"])
    check(label + " ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_off(ch, port, label):
    open_free(ch, port, "figures=0")
    check(label + " ⑦ ?figures=0: 人型を使わない・body.figures なし", jeval(ch, "[__app.scene.figuresOn, document.body.classList.contains('figures')]"), [False, False])
    put(ch, ["Ⅰ", "Ⅳ", "Ⅴ7", "Ⅱ♭M7"])
    check(label + " ⑦ ?figures=0: 盤の駒は、これまでの形", poses(ch)[:4], ["(形)"] * 4)
    time.sleep(0.8)
    check(label + " ⑦ ?figures=0: 下の駒のカードに、姿勢なし・小さな絵の CSS なし", jeval(ch, "[document.querySelectorAll('#tray .pc[data-pose]').length, !!document.getElementById('pose-icons')]"), [0, False])
    check(label + " ⑦ ?figures=0: 凡例は、これまでの形（丸が円）", jeval(ch, "getComputedStyle(document.querySelector('.legend .lg.T')).borderRadius"), "50%")
    check(label + " ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_phone(ch, port, label):
    open_free(ch, port)
    put(ch, ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅴsus47", "Ⅱ♭7", "Ⅵ♭M7", "Ⅶ♭7", "Ⅵ"])
    first = ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅴsus47", "Ⅱ♭7", "Ⅵ♭M7", "Ⅶ♭7", "Ⅵ"]
    check(label + " 人型が立つ", poses(ch), [EXPECT[n] for n in first])
    ok(label + " スマホは、面を粗く（detail low）", jeval(ch, "__app.scene.light === true"))
    time.sleep(1.2)
    ok(label + " 下の駒のカードに、姿勢が付く", jeval(ch, "document.querySelectorAll('#tray .pc[data-pose]').length > 20"))
    check(label + " ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def main():
    if not chrome_available():
        print("test_figures_ui: Chrome がないので省略")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=1280, height=720) as ch:
            scenario_pc(ch, port, "PC")
        with ChromeSession(width=1280, height=720) as ch:
            scenario_off(ch, port, "PC")
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_phone(ch, port, "スマホ縦")
    finally:
        srv.shutdown()
    print("test_figures_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
