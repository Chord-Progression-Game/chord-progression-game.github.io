#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第33弾（2026-12-17 のゼミのご指摘）: 「音楽理論の基礎」の直し。本物の Chrome・本物のマウス・指で確かめる。
  ① 鍵盤を上に留める: スクロールして下の説明・クイズを見ているあいだも、鍵盤を押せる（鍵盤のある 28枚 すべて）
  ② 「つぎへ」の誤タップ: 縦持ちのスマホでは、進み具合の点（四角）が、上の欄の下にある。下の欄は「◀」と「つぎへ」だけ。「つぎへ」の上の帯に、点の当たりがない
     （直す前は、点の当たりが「つぎへ」の上の縁に 1.5px 食いこみ、その上の帯が、点の当たりでふさがっていた）
  ③ 本文は 1文ずつ行を分ける・先頭の1文だけ太い（活字が苦手な人が見ると、字の塊に圧倒される）
  ④ チュートリアルの説明（スライド）も、同じ: 縦持ちのスマホでは、点が上の欄の下・本文は 1文ずつ
実行:  python3 tools/host_tests/test_round33_ui.py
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


SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); }; en.__spy = 1; return 1; })()"""


def calls(ch):
    return jeval(ch, "__app.engine.__calls")


# 鍵盤のある 28枚（theory_course.js の図の種類から）。ページの中で、全カードを順に開いて調べる
CARD_SCAN = r"""
(async () => {
  const m = await import('/js/game/theory_course.js');
  const out = [];
  for (const c of m.CHAPTERS) for (const [i, k] of c.cards.entries()) {
    __app.theory.start(c.id, i);
    await new Promise((r) => setTimeout(r, 30));
    const body = document.querySelector('#theory .th-body');
    const dock = body.querySelector(':scope > .th-dock');
    const keyInArt = document.querySelectorAll('#theory .th-art .tk').length;
    const kb = dock ? dock.querySelector('.tk') : null;
    const scrolls = body.scrollHeight > body.clientHeight + 4;
    let pinned = null, kbVisible = null;
    if (dock && scrolls) {
      body.scrollTop = body.scrollHeight;
      await new Promise((r) => setTimeout(r, 40));
      const br = body.getBoundingClientRect(), dr = dock.getBoundingClientRect(), kr = kb.getBoundingClientRect();
      pinned = Math.abs(dr.top - br.top) <= 1.5;
      kbVisible = kr.top >= br.top - 1 && kr.bottom <= br.bottom + 1 && kr.height > 20;
      body.scrollTop = 0;
    }
    const br0 = body.getBoundingClientRect();
    out.push({ id: k.id, hasDock: !!dock, first: !!dock && body.firstElementChild === dock, keyInArt, scrolls, pinned, kbVisible,
      dockH: dock ? Math.round(dock.getBoundingClientRect().height) : 0, bodyH: Math.round(body.clientHeight), pos: dock ? getComputedStyle(dock).position : '' });
  }
  return JSON.stringify(out);
})()
"""

# 1枚ごとに「押せるもの」を、全部押す（かっこ・札が、あとから出るか、を確かめる）。かっこ・札を使わない図として、段をなくした鍵盤に、かっこ・札が出たら、まちがい
PRESS_SCAN = r"""
(async () => {
  const m = await import('/js/game/theory_course.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const bad = [];
  for (const c of m.CHAPTERS) for (const [i, k] of c.cards.entries()) {
    __app.theory.start(c.id, i);
    await sleep(40);
    const body = document.querySelector('#theory .th-body');
    const dock = body.querySelector(':scope > .th-dock');
    if (!dock) continue;
    const els = [...body.querySelectorAll('.tk-key, .th-art button')].filter((b) => !b.disabled && !b.classList.contains('gl-term'));
    for (const b of els) { try { b.click(); } catch (e) { /* 何もしない */ } await sleep(4); }
    const top = dock.querySelectorAll('.tk-top > *').length, tags = dock.querySelectorAll('.tk-tags > *').length;
    if ((dock.classList.contains('no-top') && top > 0) || (dock.classList.contains('no-tags') && tags > 0)) bad.push([k.id, dock.className, top, tags]);
  }
  return JSON.stringify(bad);
})()
"""


def scan_cards(ch):
    return json.loads(ch.eval(CARD_SCAN))


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval(SPY)
        rows = scan_cards(ch)
        kbc = [r for r in rows if r["hasDock"]]
        check("① パソコン: 鍵盤を上に留めるカードは 27枚（c2-5「始める音を変えてみる」だけは、選ぶたびに鍵盤を作りなおす図なので、留めない）", [len(kbc), [r["id"] for r in rows if r["keyInArt"] > 0 and not r["hasDock"]]], [27, ["c2-5"]])
        check("① パソコン: 鍵盤は、図の中ではなく、本文の入れ物の先頭（.th-dock）にある（図の中に鍵盤が残るのは、c2-5 だけ）", [r["id"] for r in rows if r["keyInArt"] > 0], ["c2-5"])
        check("① パソコン: 28枚とも、上に留める入れ物が、本文の入れ物の最初の子", [r["id"] for r in kbc if not r["first"]], [])
        sc = [r for r in kbc if r["scrolls"]]
        ok("① パソコン: スクロールするカード（%d枚）では、いちばん下まで動かしても、鍵盤は、上に貼りついて、見えている" % len(sc), len(sc) >= 3 and all(r["pinned"] and r["kbVisible"] for r in sc), [r for r in sc if not (r["pinned"] and r["kbVisible"])])
        ok("① パソコン: スクロールするカードでは、留めた鍵盤の高さは、本文の入れ物の 4割以下（パソコンのカードは、中身に合わせて高さが変わるので、スクロールするカード = 高さが上限のものだけ）", all(r["dockH"] <= r["bodyH"] * 0.4 for r in sc), [(r["id"], r["dockH"], r["bodyH"]) for r in sc if r["dockH"] > r["bodyH"] * 0.4])
        # 「始める音」の図（c2-5）は、鍵盤を留めない。選ぶと、鍵盤が図の中に出て、枠は伸びない
        ch.eval("__app.theory.start('c2', 4)"); time.sleep(0.5)
        h0 = jeval(ch, "document.querySelector('#theory .tw-startnote').getBoundingClientRect().height")
        ch.eval("document.querySelector('#theory .tw-startnote button[data-t]').click()"); time.sleep(0.5)
        r5 = jeval(ch, "(() => ({ h: document.querySelector('#theory .tw-startnote').getBoundingClientRect().height, inWidget: document.querySelectorAll('#theory .tw-startnote .tk').length, dock: document.querySelectorAll('#theory .th-dock').length }))()")
        ok("① パソコン: 「始める音」の図は、選んでも、枠が伸びない（%dpx → %dpx）・鍵盤は、図の中にある・上に留める入れ物は、ない" % (h0, r5["h"]), abs(r5["h"] - h0) <= 1 and r5["inWidget"] == 1 and r5["dock"] == 0, [h0, r5])
        # スクロールしたあとで、鍵盤を押すと、音が鳴る（クイズのある第4章 3枚目）
        ch.eval("__app.theory.start('c4', 2)"); time.sleep(0.5)
        ch.eval("document.querySelector('#theory .th-body').scrollTop = 9999"); time.sleep(0.3)
        n0 = len(calls(ch))
        p = jeval(ch, "(() => { const e = document.querySelector('#theory .tk-key[data-midi=\"64\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * 0.75]; })()")
        click(ch, p[0], p[1]); time.sleep(0.4)
        ok("① パソコン: 下までスクロールしたまま、鍵盤（E）を押すと、音が鳴る", len(calls(ch)) == n0 + 1 and calls(ch)[-1] == [64], calls(ch)[n0:])
        # 下のクイズに答えながら、鍵盤も押せる（鍵盤が、クイズの上に、かぶっていない）
        q = jeval(ch, "(() => { const d = document.querySelector('#theory .th-dock').getBoundingClientRect(); const o = [...document.querySelectorAll('#theory .tq-opt')].map((e) => e.getBoundingClientRect()); return { dockBottom: d.bottom, opts: o.map((r) => [Math.round(r.top), Math.round(r.bottom)]) }; })()")
        ok("① パソコン: スクロールしたとき、クイズの答えのボタンは、鍵盤の下に出る（かぶらない）", all(o[0] >= q["dockBottom"] - 1 for o in q["opts"]), q)
        # 上のかっこ・下の札を使わない図は、その段をなくす（使う図は、押しても、動かない）
        bad = json.loads(ch.eval(PRESS_SCAN))
        check("① パソコン: かっこ・札を使わないとして、段をなくした鍵盤に、全部押しても、かっこ・札は出ない（使っているのに、一覧にない図はない）", bad, [])
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label, portrait=True):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c1', index: 3 })"); time.sleep(0.7)
        ch.eval(SPY)
        if portrait:
            # ---- ② 下の点と「つぎへ」----
            where = jeval(ch, "(() => { const d = document.querySelector('#theory .th-dots'); return [d.parentElement.classList.contains('th-card'), d.classList.contains('top'), !!document.querySelector('#theory .th-foot .th-dots'), [...document.querySelector('#theory .th-foot').children].map((e) => e.id || e.className)]; })()")
            check("② %s: 進み具合の点は、上の欄の下（カードの直下）にある。下の欄の中には、ない" % label, where[:3], [True, True, False])
            check("② %s: 下の欄は、「◀」・状態の文・「つぎへ」だけ" % label, where[3], ["th-prev", "th-task", "th-next"])
            band = jeval(ch, """(() => { const nb = document.querySelector('#th-next').getBoundingClientRect(); const bad = [];
              for (let dy = -34; dy <= 2; dy += 2) for (let k = 0; k <= 20; k++) { const x = nb.left + (nb.width - 2) * (k / 20) + 1, y = nb.top + dy; const t = document.elementFromPoint(x, y); if (t && t.classList.contains('th-dot')) bad.push([Math.round(dy), Math.round(x)]); }
              const top1 = document.elementFromPoint(nb.left + nb.width / 2, nb.top + 1); return { bad: bad.length, top: top1 && top1.id, h: Math.round(nb.height) }; })()""")
            check("② %s: 「つぎへ」の上 34px から、上の縁までの帯に、点の当たりが、まったくない（直す前: 点が、ふさいでいた）" % label, band["bad"], 0)
            check("② %s: 「つぎへ」の上の縁を押すと、「つぎへ」に当たる" % label, band["top"], "th-next")
            ok("② %s: 「つぎへ」は、指で押しやすい高さ（40px 以上）" % label, band["h"] >= 40, band)
            # 「つぎへ」の上の縁を、指で押すと、押せない合図（理由）が出る。点には、当たらない（1枚目の課題が残っているカード）
            ch.eval("__app.theory.start('c1', 3)"); time.sleep(0.5)
            idx0 = jeval(ch, "__app.theory.index")
            nb = jeval(ch, "(() => { const b = document.querySelector('#th-next').getBoundingClientRect(); return [b.left + b.width / 2, b.top + 3]; })()")
            ch.tap(nb[0], nb[1]); time.sleep(0.5)
            ok("② %s: 「つぎへ」の上の縁を指で押しても、点に当たって、べつの1枚に飛ばない（課題が残っているので、とどまり、理由が出る）" % label, jeval(ch, "__app.theory.index") == idx0 and jeval(ch, "!!document.querySelector('#theory .th-lockmsg.show')"), jeval(ch, "__app.theory.index"))
            # 上へ移した点も、指で押せる（もどる）
            p = jeval(ch, "(() => { const e = document.querySelectorAll('#theory .th-dot')[1]; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
            ch.tap(p[0], p[1]); time.sleep(0.5)
            check("② %s: 上へ移した点（2つ目）を指で押すと、その1枚（2枚目）にもどれる" % label, jeval(ch, "__app.theory.index"), 1)
            dots_info = jeval(ch, "(() => { const d = [...document.querySelectorAll('#theory .th-dot')].map((e) => e.getBoundingClientRect()); const hdr = document.querySelector('#theory .th-head').getBoundingClientRect(); return { n: d.length, minGap: Math.round(Math.min(...d.slice(1).map((r, i) => r.left - d[i].right))), below: d.every((r) => r.top >= hdr.bottom - 1) }; })()")
            ok("② %s: 点（%d個）は、上の欄の下に並ぶ・となりの点と 8px 以上あいている（見た目の四角どうし）" % (label, dots_info["n"]), dots_info["below"] and dots_info["minGap"] >= 8, dots_info)
        # ---- ① 鍵盤を上に留める ----
        rows = scan_cards(ch)
        kbc = [r for r in rows if r["hasDock"]]
        check("① %s: 鍵盤を留める 27枚 すべてで、鍵盤は、先頭の入れ物にある・図の中には残らない（c2-5 は、留めない）" % label, [len(kbc), [r["id"] for r in rows if r["keyInArt"] > 0 and r["id"] != "c2-5"]], [27, []])
        if portrait:
            sc = [r for r in kbc if r["scrolls"]]
            ok("① %s: スクロールするカード（%d枚）では、下までスクロールしても、鍵盤は、上に貼りついて、見えている" % (label, len(sc)), len(sc) >= 5 and all(r["pinned"] and r["kbVisible"] for r in sc), [r for r in sc if not (r["pinned"] and r["kbVisible"])][:3])
            worst = max(kbc, key=lambda r: r["dockH"] / max(1, r["bodyH"]))
            ok("① %s: 留めた鍵盤は、本文の入れ物の 5割以下（いちばん大きいのは %s: %d / %d px）" % (label, worst["id"], worst["dockH"], worst["bodyH"]), all(r["dockH"] <= r["bodyH"] * 0.5 for r in kbc), [(r["id"], r["dockH"], r["bodyH"]) for r in kbc if r["dockH"] > r["bodyH"] * 0.5])
            # 下までスクロールしたまま、指で鍵盤を押すと、音が鳴る
            ch.eval("__app.theory.start('c4', 2)"); time.sleep(0.5)
            ch.eval("document.querySelector('#theory .th-body').scrollTop = 9999"); time.sleep(0.3)
            n0 = len(calls(ch))
            p = jeval(ch, "(() => { const e = document.querySelector('#theory .tk-key[data-midi=\"64\"]'); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height * 0.8]; })()")
            ch.tap(p[0], p[1]); time.sleep(0.4)
            ok("① %s: 下までスクロールしたまま、指で鍵盤（E）を押すと、音が鳴る" % label, len(calls(ch)) == n0 + 1 and calls(ch)[-1] == [64], calls(ch)[n0:])
            # クイズに答えると（スクロールしたまま）、鍵盤は、見えたまま
            vis = jeval(ch, "(() => { const b = document.querySelector('#theory .th-body').getBoundingClientRect(), k = document.querySelector('#theory .th-dock .tk').getBoundingClientRect(); return k.top >= b.top - 1 && k.bottom <= b.bottom + 1; })()")
            ok("① %s: 下の問題を見ているあいだも、鍵盤が、見えている" % label, vis)
        else:
            ok("① %s（横持ち）: 鍵盤は、右の段の先頭。留めない（高さが足りない）" % label, all(r["pos"] == "static" for r in kbc), [(r["id"], r["pos"]) for r in kbc if r["pos"] != "static"][:3])
            where = jeval(ch, "(() => { const d = document.querySelector('#theory .th-dots'); return [d.parentElement.classList.contains('th-foot'), d.classList.contains('top')]; })()")
            check("② %s（横持ち）: 点は、下の欄の中（横一列）のまま" % label, where, [True, False])
            gap = jeval(ch, "(() => { const d = [...document.querySelectorAll('#theory .th-dot')].map((e) => e.getBoundingClientRect()); const nx = document.querySelector('#th-next').getBoundingClientRect(); const last = d[d.length - 1]; return Math.round(nx.left - last.right); })()")
            ok("② %s（横持ち）: いちばん右の点から「つぎへ」まで、50px 以上はなれている（%dpx）" % (label, gap), gap >= 50, gap)
        # ---- ③ 本文は 1文ずつ ----
        ch.eval("__app.theory.start('c4', 2)"); time.sleep(0.4)
        t3 = jeval(ch, """(() => { const p = document.querySelector('#theory .th-text'); const s = [...p.querySelectorAll(':scope > .s')];
          const wt = (e) => Number(getComputedStyle(e).fontWeight); return { n: s.length, lead: s[0] && s[0].classList.contains('lead'), joined: s.map((e) => e.textContent).join('') === p.textContent, blocks: s.every((e) => getComputedStyle(e).display === 'block'), w0: wt(s[0]), w1: wt(s[1]) }; })()""")
        ok("③ %s: 本文は、1文ずつ分かれて（%d文）・先頭だけ「要点」・文字は、足りない・増えない" % (label, t3["n"]), t3["n"] >= 3 and t3["lead"] and t3["joined"] and t3["blocks"], t3)
        ok("③ %s: 先頭の1文は太く（%d）・あとの文は、それより細い（%d）" % (label, t3["w0"], t3["w1"]), t3["w0"] >= 700 and t3["w1"] < t3["w0"], t3)
        ch.eval("__app.theory.start('c1', 8)"); time.sleep(0.4)       # 第1章のまとめ（9枚目）
        t4 = jeval(ch, "(() => { const li = [...document.querySelectorAll('#theory .th-summary li')]; return { n: li.length, split: li.every((e) => e.querySelector(':scope > .s.lead')), joined: li.every((e) => [...e.querySelectorAll(':scope > .s')].map((x) => x.textContent).join('') === e.textContent) }; })()")
        ok("③ %s: まとめの1行も、1文ずつ（先頭が要点）・文字は、増えない" % label, t4["n"] >= 3 and t4["split"] and t4["joined"], t4)
        # 横にはみ出さない
        ch.eval("__app.theory.start('c4', 4)"); time.sleep(0.4)
        over = jeval(ch, "(() => { const c = document.querySelector('#theory .th-card'); const b = c.querySelector('.th-body'); return b.scrollWidth > b.clientWidth + 1 || c.scrollWidth > c.clientWidth + 1; })()")
        ok("%s: 横にはみ出さない" % label, not over)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def run_slides(port, w, h, label, portrait=True):
    """チュートリアルの説明（スライド）: 縦持ちのスマホでは、進み具合の点が、上の欄の下。「つぎへ」の上の帯に点がない。本文は 1文ずつ・先頭が太い"""
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=False, query="?slides=1")
        time.sleep(0.6)
        ch.eval("(() => { const st = __stages.find((s) => s.id === 't01'); __app.startStage(st, 'tutorial'); return true; })()")
        ch.wait_for("__app.slides && __app.slides.isOpen", timeout=20)
        time.sleep(0.5)
        txt = jeval(ch, "document.querySelector('#slides .sl-text').textContent")
        units = jeval(ch, "(() => { const p = document.querySelector('#slides .sl-text'); const u = [...p.querySelectorAll(':scope > .l')]; const wt = (e) => Number(getComputedStyle(e).fontWeight); return { n: u.length, lead: u.filter((e) => e.classList.contains('lead')).length, first: u[0] && u[0].classList.contains('lead'), joined: u.map((e) => e.textContent).join('') === p.textContent, w0: wt(u[0]), w1: wt(u[1]) }; })()")
        ok("④ %s: スライドの本文は、1文ずつ分かれて（%d文）・先頭だけ要点・つなげると、もとの文と同じ" % (label, units["n"]), units["n"] >= 3 and units["lead"] == 1 and units["first"] and units["joined"], units)
        ok("④ %s: 先頭の1文は太く（%d）・あとの文は、それより細い（%d）" % (label, units["w0"], units["w1"]), units["w0"] >= 700 and units["w1"] < units["w0"], units)
        ok("④ %s: t01 の1枚目の文は、ご指定のとおり（文字は、増えない・減らない）" % label, txt.startswith("Ⅴ7 は「早く家（Ⅰ）に帰りたい」ようなそわそわした響きです。そのあとに Ⅰ を置くと「ほっ」と安心します。これが『Ⅴ-Ⅰ終止』。曲の「おしまい」によく使われます。"), txt)
        if portrait:
            where = jeval(ch, "(() => { const d = document.querySelector('#slides .sl-dots'); return [d.parentElement.classList.contains('sl-card'), d.classList.contains('top'), !!document.querySelector('#slides .sl-foot .sl-dots')]; })()")
            check("④ %s: スライドの点は、上の欄の下（カードの直下）にある。下の欄の中には、ない" % label, where, [True, True, False])
            band = jeval(ch, """(() => { const nb = document.querySelector('#sl-next').getBoundingClientRect(); let bad = 0;
              for (let dy = -34; dy <= 2; dy += 2) for (let k = 0; k <= 20; k++) { const x = nb.left + (nb.width - 2) * (k / 20) + 1, y = nb.top + dy; const t = document.elementFromPoint(x, y); if (t && t.classList.contains('sl-dot')) bad++; }
              const t1 = document.elementFromPoint(nb.left + nb.width / 2, nb.top + 1); return { bad, top: t1 && t1.id, h: Math.round(nb.height) }; })()""")
            check("④ %s: スライドの「つぎへ」の上 34px から、上の縁までの帯に、点の当たりがない" % label, band["bad"], 0)
            check("④ %s: 「つぎへ」の上の縁を押すと、「つぎへ」に当たる" % label, band["top"], "sl-next")
            ok("④ %s: 「つぎへ」は、指で押しやすい高さ（40px 以上）" % label, band["h"] >= 40, band)
            nb = jeval(ch, "(() => { const b = document.querySelector('#sl-next').getBoundingClientRect(); return [b.left + b.width / 2, b.top + 3]; })()")
            ch.tap(nb[0], nb[1]); time.sleep(0.5)
            check("④ %s: 「つぎへ」の上の縁を指で押すと、つぎの1枚（2 / 4）に進む（点に当たって、飛ばない）" % label, jeval(ch, "document.querySelector('.sl-count').textContent"), "2 / 4")
            p = jeval(ch, "(() => { const e = document.querySelectorAll('#slides .sl-dot')[0]; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
            ch.tap(p[0], p[1]); time.sleep(0.5)
            check("④ %s: 上へ移した点（1つ目）を指で押すと、1枚目にもどれる" % label, jeval(ch, "document.querySelector('.sl-count').textContent"), "1 / 4")
        else:
            where = jeval(ch, "(() => { const d = document.querySelector('#slides .sl-dots'); return [d.parentElement.classList.contains('sl-foot'), d.classList.contains('top')]; })()")
            check("④ %s（横持ち）: スライドの点は、下の欄の中（横一列）のまま" % label, where, [True, False])
        over = jeval(ch, "(() => { const c = document.querySelector('#slides .sl-card'); const b = c.querySelector('.sl-body'); return b.scrollWidth > b.clientWidth + 1 || c.scrollWidth > c.clientWidth + 1; })()")
        ok("④ %s: 横にはみ出さない" % label, not over)
        check("JS のエラーなし（スライド・%s）" % label, jeval(ch, "window.__errors"), [])


def run_rotate(port):
    """カードを開いたまま、縦 → 横 → 縦 に向きを変える: 点は、縦では上の欄の下・横では下の欄の中に、置きなおされる"""
    with ChromeSession(width=390, height=844, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=False)
        time.sleep(0.6)
        ch.eval("__app.theory.open({ chapter: 'c1', index: 3 })"); time.sleep(0.6)
        where = "(() => { const d = document.querySelector('#theory .th-dots'); return d.parentElement.classList.contains('th-card') ? 'top' : d.parentElement.classList.contains('th-foot') ? 'foot' : '?'; })()"
        check("向きを変える: はじめ（縦）は、上の欄の下", jeval(ch, where), "top")
        ch.cdp.call("Emulation.setDeviceMetricsOverride", {"width": 844, "height": 390, "deviceScaleFactor": 3, "mobile": True, "screenOrientation": {"type": "landscapePrimary", "angle": 90}})
        time.sleep(0.8)
        check("向きを変える: 横にすると、下の欄の中にもどる", jeval(ch, where), "foot")
        ch.cdp.call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 3, "mobile": True, "screenOrientation": {"type": "portraitPrimary", "angle": 0}})
        time.sleep(0.8)
        check("向きを変える: 縦にもどすと、また上の欄の下", jeval(ch, where), "top")
        ok("向きを変えたあとも、点は1つだけ（ふえない）・押せる", jeval(ch, "document.querySelectorAll('#theory .th-dot').length") == 9)
        check("JS のエラーなし（向きを変える）", jeval(ch, "window.__errors"), [])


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
        run_phone(port, 320, 568, "とても小さい縦（320×568）")
        run_phone(port, 317, 516, "縦長・低い（317×516）")
        run_phone(port, 844, 390, "スマホ横（844×390）", portrait=False)
        run_phone(port, 667, 375, "小さいスマホ横（667×375）", portrait=False)
        run_slides(port, 402, 874, "スマホ縦（402×874）")
        run_slides(port, 375, 667, "小さいスマホ縦（375×667）")
        run_slides(port, 317, 516, "縦長・低い（317×516）")
        run_slides(port, 844, 390, "スマホ横（844×390）", portrait=False)
        run_rotate(port)
    finally:
        srv.shutdown()
    print("test_round33_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
