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
    """html を、いろいろな幅の箱に入れて、行ごとの文字を集める。戻り値: {幅: [行の文字列, …]}"""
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
          m.richInto(p, '8番まで行ったら、また1番にもどります（ループ）。');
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
        rich = ch.eval("""(async () => { const m = await import('/js/ui/richtext.js'); const p = document.createElement('p'); m.richInto(p, '8番まで行ったら、また1番にもどります（ループ）。この文の「ループ」など、タップすると用語の説明が出ます。'); return p.innerHTML; })().then(String)""")
        widths = list(range(150, 421, 5))
        res = sweep_lines(ch, rich, widths)
        bad = [(w, [ln for ln in lns if ln and ln[0] in BAD_START]) for w, lns in res.items()]
        bad = [(w, b) for w, b in bad if b]
        ok("① 用語のあとの「）」「。」が、行の先頭に離れない（幅 150〜420px）", not bad, str(bad[:3]))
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
            q = "study=pilot&pid=T3600&k=%s&cloud=%s&slides=0&tour=0&fresh=1&dev=1" % (KEY, mock.url)
            ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, q), auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=60)
            time.sleep(0.5)
            ch.eval("(() => { document.querySelector('#st-consent-0').click(); document.querySelector('#st-consent-1').click(); document.querySelector('#st-agree').click(); })()")
            time.sleep(0.6)
            # ② 数の範囲
            ch.eval("__app.study.devJump('learn_theory')")
            ok("② 学習（1）の案内が出る", until(lambda: "音楽理論の基礎" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''")))
            check("② 「第1〜4章」は、.nb（折り返さない）の中", jeval(ch, "[...document.querySelectorAll('.st-p .nb')].map((e) => e.textContent)"), ["第1〜4章"])
            html = ch.eval("document.querySelector('.st-p').innerHTML")
            widths = list(range(150, 341, 5))
            res = sweep_lines(ch, html, widths)
            split = [w for w, lns in res.items() if not any("第1〜4章" in ln for ln in lns)]
            ok("② 「第1〜4章」が、2行に割れる幅がない（150〜340px）", not split, str(split[:5]))
            # ④ 文の直し
            ch.eval("__app.study.devJump('free_compose')")
            ok("④ 自由につくる: 「画面の右に」をやめた（スマホは、右に出ない）", until(lambda: "自由につくる" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''")))
            txt = ch.eval("document.querySelector('.st-main').textContent")
            ok("④ 「画面の右」の言い方が、案内にない", "画面の右" not in txt, txt[:200])
            ch.eval("__app.study.devJump('pre_build')")
            until(lambda: "コード進行をつくる" in ch.eval("document.querySelector('.st-h') ? document.querySelector('.st-h').textContent : ''"))
            ch.eval("document.querySelector('#st-go').click()")
            ok("④ 課題の画面: 目標の文に「下の」がない・途中でやめるボタンは「この課題を終わる」", until(lambda: ch.eval("!!document.querySelector('#btn-build-stop')")))
            time.sleep(0.5)
            check("④ ボタンの文", ch.eval("document.querySelector('#btn-build-stop').textContent"), "むずかしいので この課題を終わる")
            goal = ch.eval("(document.querySelector('#goal-text') || {}).textContent || ''")
            ok("④ 目標の文に「下の4つの条件」がない", "下の4つの条件" not in goal, goal)
            ok("④ 帯（条件の欄）が、画面の中に収まる（横にはみ出さない）", ch.eval("(() => { const r = document.querySelector('#melody-roll').getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; })()"))
            ok("④ 「この課題を終わる」が、帯の中（画面の外ではない）", ch.eval("(() => { const r = document.querySelector('#btn-build-stop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.width > 0 && r.height >= 24; })()"))
            # ③ 結果の「3 → 7」と「+4」
            ch.eval("__app.study.devFill(); __app.study.devJump('post_prac')")
            ok("③ 学んだあとの実技の結果が出る", until(lambda: ch.eval("document.querySelectorAll('.st-cmpline').length") >= 1))
            same = jeval(ch, """[...document.querySelectorAll('.st-cmpline')].map((l) => { const b = l.querySelector('.val b'), e = l.querySelector('.val em'); if (!b || !e) return null; const rb = b.getBoundingClientRect(), re = e.getBoundingClientRect(), c = (re.top + re.bottom) / 2; return c >= rb.top - 1 && c <= rb.bottom + 1; })""")
            ok("③ 「3 → 7」と「+4」は、同じ行に並ぶ（%s）" % same, same and all(x is True for x in same))
            ok("③ 比べる行は、横にはみ出さない", ch.eval("[...document.querySelectorAll('.st-cmpline')].every((l) => l.getBoundingClientRect().right <= innerWidth + 1)"))
            ch.eval("__app.study.devJump('post_test')")
            until(lambda: ch.eval("document.querySelectorAll('.st-cmpline').length") >= 1)
            same2 = jeval(ch, """[...document.querySelectorAll('.st-cmpline')].map((l) => { const b = l.querySelector('.val b'), e = l.querySelector('.val em'); if (!e) return true; const rb = b.getBoundingClientRect(), re = e.getBoundingClientRect(), c = (re.top + re.bottom) / 2; return c >= rb.top - 1 && c <= rb.bottom + 1; })""")
            ok("③ テストの結果も、数と増減が、同じ行（%s）" % same2, all(x is True for x in same2))
    finally:
        mock.stop()


if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    try:
        scenario_glossary()
        scenario_study_phone()
    finally:
        srv.shutdown()
    print("test_round36_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
