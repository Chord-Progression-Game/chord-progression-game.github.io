#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第37弾（2026-12-23）: 試遊のご指摘（2回目）への対応と、見た目の磨きこみを、本物の Chrome で確かめる。
  ① 用語（青い下線）は、ふつうの文字（<span role=button>）: 行の終わりで、かっこ・句点だけが次の行に離れない（以前の <button> は、離れた）・Enter / スペースでも開く
  ② 数の範囲（第1〜4章・1〜8番）は、途中で行が変わらない（.nb）
  ③ 学んだあとの結果: 「3 → 7」と「+4」が、同じ行に並ぶ（スマホ 375px）
  ④ 文の直し: 「むずかしいので この課題を終わる」・「画面の右に」「下の4つの条件」をやめた（スマホにない言い方）
実行:  python3 tools/host_tests/test_round36_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, open_game  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
KEY = "StudyKey2026x"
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
        print("FAIL %s %s" % (name, info))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(fn, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.12)
    return False


# 行の先頭に来てはいけない文字（かっこを閉じる・句点・読点）
JS_LINES = r"""
((el) => {
  const lines = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let cur = null, curTop = null, h = 0;
  while (walker.nextNode()) {
    const n = walker.currentNode, t = n.textContent;
    for (let i = 0; i < t.length; i++) {
      const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1);
      const rc = r.getClientRects();
      if (!rc.length) continue;
      const top = rc[0].top;
      if (curTop === null || top > curTop + rc[0].height * 0.6) { cur = { text: '' }; lines.push(cur); curTop = top; h = rc[0].height; }
      cur.text += t[i];
    }
  }
  return lines.map((l) => l.text);
})
"""

BAD_START = "）。、」』"


def sweep_lines(ch, html, widths, style="font-size:16px;line-height:1.7;", before=""):
    """html を、色々な幅の箱に入れて、行ごとの文字を集める。戻り値: {幅: [行の文字列, …]}"""
    ch.eval("""(() => {
      const old = document.getElementById('__sw'); if (old) old.remove();
      const box = document.createElement('div'); box.id = '__sw'; box.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#000;color:#fff;font-family:inherit;%s';
      document.body.appendChild(box);
    })()""" % style)
    res = {}
    for w in widths:
        res[w] = jeval(ch, """(() => {
          const box = document.getElementById('__sw'); box.style.width = '%dpx'; box.innerHTML = %s;
          return (%s)(box);
        })()""" % (w, json.dumps(html, ensure_ascii=False), JS_LINES))
    ch.eval("document.getElementById('__sw').remove()")
    return res


def scenario_glossary():
    """① 用語は span role=button。行の終わりで、かっこ・句点だけが離れない。Enter・スペースで開く"""
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, PORT, audio=False)
        ch.eval("""(async () => {
          const m = await import('/js/ui/richtext.js');
          const p = document.createElement('p'); p.id = '__t'; p.style.cssText = 'position:fixed;left:20px;top:300px;width:420px;font-size:16px;z-index:99998;background:#111;color:#eee;padding:8px';
          document.body.appendChild(p);
          m.richInto(p, '8番まで行ったら、また1番に戻ります（ループ）。');
          return true;
        })().then(() => true)""")
        time.sleep(0.4)
        info = jeval(ch, "(() => { const t = document.querySelector('#__t .gl-term'); return t ? [t.tagName, t.getAttribute('role'), t.getAttribute('tabindex'), t.dataset.gl, getComputedStyle(t).whiteSpace] : null; })()")
        check("① 用語は、<span role=button tabindex=0>（<button> ではない）・折り返さない", info, ["SPAN", "button", "0", "loop", "nowrap"])
        check("① 画面の中に、<button class=gl-term> は、ない", ch.eval("document.querySelectorAll('button.gl-term').length"), 0)
        # フォーカス → Enter
        ch.eval("document.querySelector('#__t .gl-term').focus()")
        ch.key("Enter") if hasattr(ch, "key") else None
        ok("① フォーカスして Enter を押すと、説明が出る", until(lambda: ch.eval("!document.querySelector('#gl-layer').classList.contains('hidden')")), "")
        check("① 説明は、その用語（loop）", ch.eval("document.querySelector('#gl-layer .gl-pop') ? document.querySelector('#gl-layer .gl-pop').dataset.gl : null"), "loop")
        ch.key("Escape") if hasattr(ch, "key") else None
        ok("① どれかのキーで、閉じる", until(lambda: ch.eval("document.querySelector('#gl-layer').classList.contains('hidden')")))
        ch.eval("document.querySelector('#__t .gl-term').focus()")
        ch.key(" ") if hasattr(ch, "key") else None
        ok("① スペースでも、説明が出る", until(lambda: ch.eval("!document.querySelector('#gl-layer').classList.contains('hidden')")))
        ch.key("Escape") if hasattr(ch, "key") else None
        until(lambda: ch.eval("document.querySelector('#gl-layer').classList.contains('hidden')"))
        # マウスでも
        x, y = center(ch, "#__t .gl-term")
        click(ch, x, y)
        ok("① マウスで押しても、説明が出る", until(lambda: ch.eval("!document.querySelector('#gl-layer').classList.contains('hidden')")))
        ch.key("Escape") if hasattr(ch, "key") else None
        until(lambda: ch.eval("document.querySelector('#gl-layer').classList.contains('hidden')"))
        ch.eval("document.getElementById('__t').remove()")

        # 行の終わりの判定: いろいろな幅で、かっこ・句点が、行の先頭に来ない
        rich = ch.eval("""(async () => { const m = await import('/js/ui/richtext.js'); const p = document.createElement('p'); m.richInto(p, '8番まで行ったら、また1番に戻ります（ループ）。この文の「ループ」など、タップすると用語の説明が出ます。'); return p.innerHTML; })().then(String)""")
        widths = list(range(150, 421, 5))
        res = sweep_lines(ch, rich, widths)
        bad = [(w, [ln for ln in lns if ln and ln[0] in BAD_START]) for w, lns in res.items()]
        bad = [(w, b) for w, b in bad if b]
        ok("① 用語の後の「）」「。」が、行の先頭に離れない（幅 150〜420px）", not bad, str(bad[:3]))
        # 原因の確認: 以前の作り（<button>）では、同じ幅の掃引で、離れる幅がある（見つからなくても、失敗にはしない）
        old_html = rich.replace('<span role="button" tabindex="0" class="gl-term"', '<button type="button" class="gl-term"').replace("</span>", "</span>")
        old_html = old_html.replace('class="gl-term" data-gl="loop" aria-haspopup="dialog" title="タップで、用語の説明">ループ</span>', 'class="gl-term" data-gl="loop">ループ</button>')
        ch.eval("""(() => { const s = document.createElement('style'); s.id = '__oldbtn'; s.textContent = 'button.gl-term { display:inline; border:0; background:none; padding:0; font:inherit; color:#7db3ff; text-decoration:underline; white-space: normal; }'; document.head.appendChild(s); })()""")
        res_old = sweep_lines(ch, old_html, widths)
        bad_old = [w for w, lns in res_old.items() if any(ln and ln[0] in BAD_START for ln in lns)]
        print("  情報: 以前の <button> の作りで、「）」「。」が行の先頭に離れた幅: %d か所（新しい作りは 0）" % len(bad_old))


def scenario_study_phone():
    """②③④ 調査の画面（スマホ 375×667）"""
    mock = MockFirebase(secret="R36u")
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    try:
        with ChromeSession(width=375, height=667, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            q = "study=pilot&pid=T3600&k=%s&cloud=%s&slides=0&tour=0&opener=0&fresh=1&dev=1" % (KEY, mock.url)
            ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, q), auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=60)
            time.sleep(0.5)
            ch.eval("(() => { document.querySelector('#st-consent-0').click(); document.querySelector('#st-consent-1').click(); document.querySelector('#st-consent-2').click(); document.querySelector('#st-agree').click(); })()")
            time.sleep(0.6)
            # ② 数の範囲
            ch.eval("__app.study.devJump('learn_theory')")
            ok("② 学習（1）の案内が出る", until(lambda: "音楽理論の基礎" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''")))
            check("② 「第1〜4章」は、.nb（折り返さない）の中", jeval(ch, "[...document.querySelectorAll('.st-p .nb')].map((e) => e.textContent).filter((t) => /章/.test(t))"), ["第1〜4章"])
            html = ch.eval("document.querySelector('.st-p').innerHTML")
            widths = list(range(150, 341, 5))
            res = sweep_lines(ch, html, widths)
            split = [w for w, lns in res.items() if not any("第1〜4章" in ln for ln in lns)]
            ok("② 「第1〜4章」が、2行に割れる幅がない（150〜340px）", not split, str(split[:5]))
            # ② の続き: 手順の一覧（.st-points li は display:flex）に、数の範囲の部品を直接入れると、文が 3つの flex 項目に割れて、すき間があく（2026-12-23 に、Notion 用の画像で見つけた）
            ch.eval("__app.study.devJump('pre_build')")
            until(lambda: ch.eval("document.querySelectorAll('.st-points li').length") >= 2)
            check("② 課題の案内の手順: どの項目も、中身は 1つのかたまり（すき間があかない）", jeval(ch, "[...document.querySelectorAll('.st-points li')].map((li) => li.childNodes.length)"), [1, 1])
            gap = jeval(ch, "(() => { const li = [...document.querySelectorAll('.st-points li')][0]; const sp = li.querySelector('span'); const r = document.createRange(); r.selectNodeContents(sp); const rc = [...r.getClientRects()]; return rc.length ? Math.round(rc[0].left - li.getBoundingClientRect().left) : -1; })()")
            ok("② 手順の 1つ目: 文は、数字の丸のすぐ右から始まる（左のすき間 %spx）" % gap, 0 < gap < 60, str(gap))
            ch.eval("__app.study.devJump('pre_prac')")
            until(lambda: ch.eval("document.querySelectorAll('.st-points li').length") >= 3)
            check("② メロディの課題の案内の手順も、同じ", jeval(ch, "[...document.querySelectorAll('.st-points li')].map((li) => li.childNodes.length)"), [1, 1, 1])
            # ④ 文の直し
            ch.eval("__app.study.devJump('free_compose')")
            ok("④ 自由に作る: 「画面の右に」をやめた（スマホは、右に出ない）", until(lambda: "自由に作る" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''")))
            txt = ch.eval("document.querySelector('.st-main').textContent")
            ok("④ 「画面の右」の言い方が、案内にない", "画面の右" not in txt, txt[:200])
            ch.eval("__app.study.devJump('pre_build')")
            until(lambda: "コード進行を作る" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''"))
            ch.eval("document.querySelector('#st-go').click()")
            ok("④ 課題の画面: 目標の文に「下の」がない・途中でやめるボタンは「この課題を終わる」", until(lambda: ch.eval("!!document.querySelector('#btn-build-stop')")))
            time.sleep(0.5)
            check("④ ボタンの文", ch.eval("document.querySelector('#btn-build-stop').textContent"), "難しいので この課題を終わる")
            goal = ch.eval("(document.querySelector('#goal-text') || {}).textContent || ''")
            ok("④ 目標の文に「下の4つの条件」がない", "下の4つの条件" not in goal, goal)
            ok("④ 帯（条件の欄）が、画面の中に収まる（横にはみ出さない）", ch.eval("(() => { const r = document.querySelector('#melody-roll').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; })()"))
            ok("④ 「この課題を終わる」が、帯の中（画面の外ではない）", ch.eval("(() => { const r = document.querySelector('#btn-build-stop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0 && r.height >= 24; })()"))
            # ③ 結果の「3 → 7」と「+4」
            ch.eval("__app.study.devFill(); __app.study.devJump('post_prac')")
            ok("③ 学んだ後の実技の結果が出る", until(lambda: ch.eval("document.querySelectorAll('.st-cmpline').length") >= 1))
            same = jeval(ch, """[...document.querySelectorAll('.st-cmpline')].map((l) => { const b = l.querySelector('.val b'), e = l.querySelector('.val em'); if (!b || !e) return null; const rb = b.getBoundingClientRect(), re = e.getBoundingClientRect(), c = (re.top + re.bottom) / 2; return c >= rb.top - 1 && c <= rb.bottom + 1; })""")
            ok("③ 「3 → 7」と「+4」は、同じ行に並ぶ（%s）" % same, same and all(x is True for x in same))
            ok("③ 比べる行は、横にはみ出さない", ch.eval("[...document.querySelectorAll('.st-cmpline')].every((l) => l.getBoundingClientRect().right <= innerWidth + 1)"))
            ch.eval("__app.study.devJump('post_test')")
            until(lambda: ch.eval("document.querySelectorAll('.st-cmpline').length") >= 1)
            same2 = jeval(ch, """[...document.querySelectorAll('.st-cmpline')].map((l) => { const b = l.querySelector('.val b'), e = l.querySelector('.val em'); if (!e) return true; const rb = b.getBoundingClientRect(), re = e.getBoundingClientRect(), c = (re.top + re.bottom) / 2; return c >= rb.top - 1 && c <= rb.bottom + 1; })""")
            ok("③ テストの結果も、数と増減が、同じ行（%s）" % same2, all(x is True for x in same2))
    finally:
        mock.stop()


def scenario_ghost_over_piece():
    """⑤ ヒントの候補の札が、置いてある駒に被っていても、駒の上を押したら、駒を動かせる（候補は、置かない）。2026-12-23 のご指摘"""
    for label, kw in (("PC", dict(width=1280, height=800)), ("スマホ縦", dict(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA))):
        with ChromeSession(**kw) as ch:
            open_game(ch, PORT, audio=False, query="?hints=1")
            ch.eval("__app.startStage(__free(), 'free')")
            time.sleep(1.2)
            # 前の列の 3つ・次の場所 = 5番。候補の札が、置いてある駒の上に重なる並べかた
            for k, name in enumerate(["ⅠM7", "Ⅵm7", "Ⅱm7", "Ⅴ7", "ⅠM7"]):
                ch.eval("__app.game.place(%d, __app.table.byName(%r).id, { source: 'player' })" % (k, name))
            time.sleep(1.6)
            n_ghost = int(ch.eval("__app.scene.ghosts.length"))
            ok("⑤ %s: ヒントの候補の札が出ている（%d 枚）" % (label, n_ghost), n_ghost >= 2)
            # いまは、手前の段の札は、駒の名前にかからない場所に並ぶ（2026-12-28）。重なったときの決まり（駒が先）を確かめるために、1枚を、5番の駒の上へずらす
            ch.eval("(() => { const g = __app.scene.ghosts[0]; g.base.x = -2.64; g.sprite.position.x = -2.64; g.sprite.updateMatrixWorld(true); })()"); time.sleep(0.2)
            # 札と駒が、画面で重なる点を、探す
            pt = jeval(ch, """(() => {
              const sc = __app.scene, r = sc.canvas.getBoundingClientRect();
              for (let y = r.top + 20; y < r.bottom - 20; y += 4) for (let x = r.left + 20; x < r.right - 20; x += 4) {
                if (sc.pickGhost(x, y) && sc.pickPieceSlot(x, y) >= 0) return { x, y, slot: sc.pickPieceSlot(x, y) };
              }
              return null;
            })()""")
            ok("⑤ %s: 札と駒が、画面で重なる場所がある（原因の場面）" % label, pt is not None)
            if pt is None:
                continue
            before = jeval(ch, "__app.game.board.slice()")
            x, y, slot = pt["x"], pt["y"], pt["slot"]
            # 押して、少し動かして、はなす（クリックではなく、ドラッグ）。候補は、置かれない
            if kw.get("touch"):
                ch.touch_drag(x, y, x + 18, y + 18, steps=6, hold=0.0)
            else:
                ch.mouse("mousePressed", x, y); ch.mouse("mouseMoved", x + 10, y + 10); ch.mouse("mouseMoved", x + 20, y + 20); ch.mouse("mouseReleased", x + 20, y + 20, buttons=0)
            time.sleep(0.5)
            after = jeval(ch, "__app.game.board.slice()")
            changed = [i for i in range(8) if before[i] != after[i]]
            ok("⑤ %s: 重なっている所を押しても、候補の駒は置かれない（盤の変わった場所: %s）" % (label, changed), all(before[i] is not None for i in changed if i != slot) or changed == [] or changed == [slot], str(changed))
            ok("⑤ %s: 6番（次の場所）に、勝手に駒が置かれていない" % label, after[5] is None, str(after))


def scenario_overlap_taps():
    """⑥ 指が重なる押しかた（前の指がまだ触れているうちに、次の指でさわる）でも、鍵盤・ボタンの押しが、落ちない・前と取り違えない。2026-12-23 のご指摘
       （以前は、click が1つも出なくて、押しが落ちた）。ふつうの1本指の押しは、1回だけ数える（二重にしない）"""
    with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        open_game(ch, PORT, audio=False)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval("__app.theory.start('c2', 1)"); time.sleep(0.8)          # 第2章の 2枚目: スケールを、1音ずつ、鍵盤で組み立てる
        tp = lambda i, x, y: {"x": x, "y": y, "id": i, "radiusX": 8, "radiusY": 8, "force": 1}
        call = lambda t, pts: ch.cdp.call("Input.dispatchTouchEvent", {"type": t, "touchPoints": pts})
        key = lambda m: jeval(ch, "(() => { const e = document.querySelector('#theory .tk-key[data-midi=\"%d\"]'); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.8]; })()" % m)

        def overlapped(a, b):          # 指1 で a を押す → 指2 で b を押す（指1は、まだ触れている）→ 指1 を離す → 指2 を離す
            pa, pb = key(a), key(b)
            call("touchStart", [tp(0, *pa)]); time.sleep(0.04)
            call("touchStart", [tp(0, *pa), tp(1, *pb)]); time.sleep(0.04)
            call("touchEnd", [tp(0, *pa)]); time.sleep(0.04)          # 指1 を、先に離す（ふつうの、指を代わる代わるの押しかた）
            call("touchEnd", [tp(1, *pb)]); time.sleep(0.25)
        overlapped(60, 62)                                              # C → D
        check("⑥ 指が重なる押し（C → D）: 2つとも、順に数えられた（印が 2つ）", ch.eval("document.querySelectorAll('#theory .tk-key.on').length"), 2)
        overlapped(64, 65)                                              # E → F
        check("⑥ 続けて（E → F）: 4つ", ch.eval("document.querySelectorAll('#theory .tk-key.on').length"), 4)
        msg = ch.eval("document.querySelector('#theory .tw-build .tk-read').textContent")
        ok("⑥ 「前の音より、右の鍵盤を押してね」（前と同じ鍵盤と数えた印）が出ていない", "前の音より" not in msg, msg)
        # 1本指の押しは、1回だけ（二重にしない）
        for m in (67, 69):
            p = key(m); ch.tap(p[0], p[1]); time.sleep(0.2)
        check("⑥ 1本指で G → A: 6つ（二重に数えない）", ch.eval("document.querySelectorAll('#theory .tk-key.on').length"), 6)

        # 本物の click が、前に押した鍵盤へ、あとから届いても（iPhone で起きる疑い）、二重に数えない・次の鍵盤の押しは、そのまま数える
        ch.eval("__app.theory.start('c2', 1)"); time.sleep(0.8)
        overlapped(60, 62)                                              # C → D（指を重ねる）
        pc, pe = key(60), key(64)
        ch.click(pc[0], pc[1]); time.sleep(0.15)                      # 本物の click が、前の鍵盤（C）へ、遅れて届いたまねをする
        check("⑥ 前の鍵盤（C）への、遅れた本物の click は、無視する（印は 2つのまま）", ch.eval("document.querySelectorAll('#theory .tk-key.on').length"), 2)
        msg = ch.eval("document.querySelector('#theory .tw-build .tk-read').textContent")
        ok("⑥ 同じ鍵盤を押した、という印（前の音より…）が出ていない", "前の音より" not in msg, msg)
        ch.click(pe[0], pe[1]); time.sleep(0.2)                       # すぐ続けて、次の鍵盤（E）を、マウスで押す（無視する時間の、まだ中）: 前の鍵盤だけを無視して、E は、ふつうに数える
        check("⑥ 同じ時間の中でも、次の鍵盤（E）の押しは、ふつうに数える（3つ）", ch.eval("document.querySelectorAll('#theory .tk-key.on').length"), 3)

        # ボタン: 「3番目（E）を 半音下げる」など
        ch.eval("__app.theory.start('c3', 2)"); time.sleep(0.8)
        btns = lambda: jeval(ch, "[...document.querySelectorAll('#theory .tw-lower button.chip[data-d]')].map((b) => b.textContent)")
        ctr = lambda i: jeval(ch, "(() => { const e = document.querySelectorAll('#theory .tw-lower button.chip[data-d]')[%d]; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()" % i)
        c0 = ctr(0)
        c1 = ctr(1)
        call("touchStart", [tp(0, *c0)]); time.sleep(0.04)
        call("touchStart", [tp(0, *c0), tp(1, *c1)]); time.sleep(0.04)
        call("touchEnd", [tp(0, *c0)]); time.sleep(0.04)
        call("touchEnd", [tp(1, *c1)]); time.sleep(0.3)
        lab = btns()
        ok("⑥ ボタンを、指を重ねて 2つ押す: どちらも「元に戻す」になる（前のボタンを、もう一度押した扱いにならない）", "元に戻す" in lab[0] and "元に戻す" in lab[1] and "半音下げる" in lab[2], str(lab))
        c2 = ctr(2); ch.tap(c2[0], c2[1]); time.sleep(0.3)
        lab = btns()
        ok("⑥ 3つ目を 1本指で押すと、3つとも「元に戻す」（1回だけ切りかわる）", all("元に戻す" in x for x in lab), str(lab))
        c0 = ctr(0); ch.tap(c0[0], c0[1]); time.sleep(0.3)
        lab = btns()
        ok("⑥ もう一度押すと、元に戻る（二重に切りかわらない）", "半音下げる" in lab[0] and "元に戻す" in lab[1], str(lab))


if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    try:
        scenario_glossary()
        scenario_study_phone()
        scenario_ghost_over_piece()
        scenario_overlap_taps()
    finally:
        srv.shutdown()
    print("test_round36_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
