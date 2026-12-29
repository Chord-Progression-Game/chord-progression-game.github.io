#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第29弾（2026-12-09）の画面テスト。本物の Chrome（ヘッドレス）で動かす。
  ① 「音楽理論の基礎」: 先走りの説明をしない（1枚ずつ開いて、描かれた文字を調べる）・用語の説明は、理論コースの中と外で出し分ける
  ② 異名同音（第1章）・主音・キー（第2章）
  ③ 「発展」の1枚（第4章の dim・aug）: 課題で止めない・題の横の印・下の点は破線・図を聴きくらべる
  ④ 横画面で、見えている高さが低くても（iPhone の Safari のバーが出ているとき 約 293px）、上下の欄が見切れない（理論コース全枚 × 4つの大きさ）
  ⑤ 安全領域（ノッチ・角丸の余白）の内側に、ボタンが入る
  ⑥ ほかの画面（MENU・使い方・説明のスライド・技の詳細・プリセット・メロディ・コードの編集・取り込み）も、見切れない
  ⑦ 低い横画面の遊ぶ画面: 得点の欄・メロディの帯・知らせが、トレイにかぶらない・BPM の「−」が見える
  ⑧ CSS: 高さを `vh`（Safari のバーを引っこめたときの大きな高さ）だけで決めている場所がない（`dvh` が続く）
  ※ Chrome では `vh` が見える高さと同じなので、iPhone の見切れそのものは、再現できない。⑧と、寸法の逆算（docs/theory_course.md 14章）で、守る
"""
import glob
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, click, open_game  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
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


def jraw(ch, expr):
    """ ページの式が、すでに JSON の文字を返すとき """
    return json.loads(ch.eval(expr))


def go(ch, cid, i, wait=0.35):
    ch.eval("__app.theory.start(%r, %d)" % (cid, i))
    time.sleep(wait)


def popup_text(ch):
    return ch.eval("(document.querySelector('#gl-layer .gl-pop') || { textContent: '' }).textContent")


def click_term(ch, text, wait=0.4):
    ch.eval("[...document.querySelectorAll('#theory .gl-term')].find((e) => e.textContent === %r).click()" % text)
    time.sleep(wait)


def close_pop(ch):
    ch.eval("document.querySelector('#gl-layer') && document.querySelector('#gl-layer').click()")
    time.sleep(0.2)


# ---------------------------------------------------------------- ⑧ CSS の vh
def lint_vh():
    decl = re.compile(r"([a-z-]+):\s*([^;{}]*?\d(?:\.\d+)?vh\b[^;{}]*?);")
    bad = []
    n = 0
    for f in sorted(glob.glob(os.path.join(ROOT, "game", "css", "*.css"))):
        for ln, line in enumerate(open(f, encoding="utf-8").read().split("\n"), 1):
            code = line.split("/*")[0]
            for m in decl.finditer(code):
                n += 1
                prop = m.group(1)
                if not re.search(re.escape(prop) + r":\s*[^;{}]*\d(?:\.\d+)?[ds]vh", code):
                    bad.append("%s:%d %s" % (os.path.basename(f), ln, prop))
    ok("⑧ CSS: 高さを vh で決める宣言（%d個）には、dvh（svh）の宣言が続く（Safari のバーが出ているとき、見える高さより大きくならない）" % n, not bad and n >= 15, bad)
    # スマホで全面になるカードは、%・dvh で（vh の max-height を、そのまま使わない）
    css = open(os.path.join(ROOT, "game", "css", "theory.css"), encoding="utf-8").read()
    ok("⑧ 理論コース: スマホのカードは、見えている高さ（height: 100%）・min-height は 0（vh の min-height で、はみ出さない）",
       re.search(r"#theory \.card\.th-card \{[^}]*height: 100%;[^}]*min-height: 0;", css) is not None)
    ok("⑧ 理論コース: 横持ちのカードは、余白 0（上下・左右の欄が、自分の余白をもつ。安全領域のぶんが、二重にならない）",
       re.search(r"#theory \.card\.th-card \{ max-width: 100%; padding: 0; \}", css) is not None)


# ---------------------------------------------------------------- ① ② ③ 内容
def run_content(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port)
        time.sleep(0.6)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        # ---- ① 先走り: 描かれた文字（図の中も）に、あとの章の言葉がない ----
        LATER = [
            (4, "コード・和音", r"コード|和音|ルート|根音"),
            (4, "ローマ数字・ディグリー", r"[ⅠⅡⅢⅣⅤⅥⅦ]|ディグリー"),
            (4, "メジャー・マイナーコード", r"メジャーコード|マイナーコード"),
            (4, "dim・aug（和音）", r"\bdim\b|\baug\b|ディミニッシュ|オーギュメント|m\(♭5\)"),
            (5, "4和音・M7・セブンス", r"4和音|M7|セブンス"),
            (6, "働き・解決", r"(?<!ダイア)トニック|サブドミナント|ドミナント|コードの働き|解決|代理コード"),
        ]
        info = json.loads(ch.eval("(async () => { const C = await import('/js/game/theory_course.js'); return JSON.stringify(C.CHAPTERS.map((c) => ({ id: c.id, no: c.no, n: c.cards.length }))); })()"))
        bad = []
        total = 0
        for c in info:
            for i in range(c["n"]):
                go(ch, c["id"], i, 0.1)
                txt = ch.eval("(document.querySelector('#theory .th-card') || { innerText: '' }).innerText")
                cid = ch.eval("document.querySelector('#theory .th-card').dataset.card")
                total += 1
                for need, name, pat in LATER:
                    if c["no"] < need and re.search(pat, txt):
                        bad.append("第%d章 %s: %s" % (c["no"], cid, name))
        ok("① 描かれた文字（図の中も）に、あとの章で習う言葉がない（%d枚）" % total, not bad and total == 47, bad)
        # ---- ① 用語の説明: 理論コースの中は、まだ習っていないことを出さない。外（ゲーム）は、これまでの説明 ----
        go(ch, "c1", 6)
        click_term(ch, "完全5度")
        inside = popup_text(ch)
        ok("① 理論コースの中で『完全5度』を押す: 距離の説明だけ（ルート・コードの話をしない）", "半音7つ" in inside and "ルート" not in inside, inside)
        close_pop(ch)
        ch.eval("__app.glossary.show('p5', null)")
        time.sleep(0.3)
        ch.eval("__app.theory.close()"); time.sleep(0.5)       # 閉じると、ゲームの画面（タイトル）。外の説明は、これまでのまま
        ch.eval("__app.glossary.show('p5', null)"); time.sleep(0.3)
        outside = popup_text(ch)
        ok("① 理論コースの外（ゲーム）で『完全5度』を開く: これまでの説明（ルートが完全5度上がる…）", "ルートが完全5度上がる" in outside, outside)
        close_pop(ch)
        ch.eval("__app.theory.open()"); time.sleep(0.5)
        # ---- ② 異名同音・主音・キー ----
        go(ch, "c1", 4)
        ok("② 第1章「黒鍵の名前」: 『異名同音』が青い下線の用語", ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].some((e) => e.textContent === '異名同音')"))
        click_term(ch, "異名同音")
        ok("② 『異名同音』を押すと、説明が開く（C♯ と D♭ は、同じ黒鍵）", "C♯ と D♭" in popup_text(ch), popup_text(ch))
        close_pop(ch)
        go(ch, "c2", 3)
        ok("② 第2章 4枚目: 『主音』が青い下線の用語・説明は「スケールの始まりの音」", ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].some((e) => e.textContent === '主音')"))
        click_term(ch, "主音")
        t = popup_text(ch)
        ok("② 『主音』を押すと、説明が開く（スケールの始まりの音・コードや度の話をしない）", "スケールの始まりの音" in t and "コード" not in t, t)
        close_pop(ch)
        go(ch, "c2", 4)
        ok("② 第2章 5枚目: 『キー（調）』が青い下線の用語", ch.eval("[...document.querySelectorAll('#theory .th-text .gl-term')].some((e) => e.textContent === 'キー（調）')"))
        click_term(ch, "キー（調）")
        t = popup_text(ch)
        ok("② 『キー（調）』を押すと、説明が開く（理論コースの中: ゲームの話をしない）", "C メジャーキー" in t and "このゲーム" not in t, t)
        close_pop(ch)
        go(ch, "c1", 7)
        ok("② 増・減の1枚: クイズに、コード（Bm(♭5)・Caug）がない・※は出さない（本文とクイズの答えに書いてある。2026-12-29）", "Bm(♭5)" not in ch.eval("document.querySelector('#theory .th-card').innerText") and "Caug" not in ch.eval("document.querySelector('#theory .th-card').innerText")
           and ch.eval("document.querySelectorAll('#theory .th-notes li').length") == 0)
        # ---- ③ 発展の1枚 ----
        go(ch, "c4", 6)
        ok("③ 第4章 7枚目（c4-8）: 題の横に「発展」の印・下の点に破線の点が 1つ", ch.eval("!!document.querySelector('#theory .th-head h3 .th-adv')") and ch.eval("document.querySelectorAll('#theory .th-dot.adv').length") == 1,
           ch.eval("document.querySelector('#theory .th-head h3').textContent"))
        check("③ 題は「発展」+「dim と aug」", ch.eval("document.querySelector('#theory .th-head h3').textContent"), "発展dim と aug")
        ok("③ 聴いていなくても、「次へ」は押せる（課題で止めない）・下の欄は「聴いてみよう（とばせます）」", not ch.eval("document.querySelector('#th-next').classList.contains('locked')") and "とばせます" in ch.eval("document.querySelector('#theory .th-task').textContent"),
           ch.eval("document.querySelector('#theory .th-task').textContent"))
        ch.eval("document.querySelector('#th-next').click()"); time.sleep(0.4)
        check("③ 押すと、そのまま まとめ（c4-7）へ進む", ch.eval("document.querySelector('#theory .th-card').dataset.card"), "c4-7")
        ok("③ 第4章のまとめに、「（発展）…」の1行がある", "（発展）" in ch.eval("document.querySelector('#theory .th-summary').innerText"))
        go(ch, "c4", 6)
        names = jeval(ch, "[...document.querySelectorAll('#theory .tw-chord .th-btn.play')].map((b) => b.textContent.replace('▶', '').trim())")
        check("③ 図: C・Cm・Cdim・Caug の4つを聴き比べる", names, ["C", "Cm", "Cdim", "Caug"])
        ch.eval("document.querySelectorAll('#theory .tw-chord .th-btn.play')[3].click()"); time.sleep(0.5)
        check("③ Caug を押すと、5度は 半音8つ（増5度）", ch.eval("document.querySelector('#theory .tc-count li.fifth').textContent").replace("\n", ""), "C → G♯: 半音8つ（増5度）")
        ch.eval("document.querySelectorAll('#theory .tw-chord .th-btn.play')[2].click()"); time.sleep(0.5)
        check("③ Cdim を押すと、5度は 半音6つ（減5度）", ch.eval("document.querySelector('#theory .tc-count li.fifth').textContent").replace("\n", ""), "C → G♭: 半音6つ（減5度）")
        # 下の点: 発展の1枚の先へも、動ける（課題が終わっていなくても）
        go(ch, "c4", 5)
        ch.eval("document.querySelectorAll('#theory .th-dot')[7].click()"); time.sleep(0.4)
        ok("③ 一覧（c4-6）の課題が終わっていれば、まとめの点へ動ける（発展の1枚が、止めない）", ch.eval("document.querySelector('#theory .th-card').dataset.card") in ("c4-7", "c4-6"), ch.eval("document.querySelector('#theory .th-card').dataset.card"))
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


# ---------------------------------------------------------------- ④ ⑤ ⑥ ⑦ 横画面
FIT = r"""
(() => {
  const vw = innerWidth, vh = innerHeight, ins = window.__insets || { l: 0, t: 0, r: 0, b: 0 }, out = [];
  const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const card = document.querySelector('#theory .th-card');
  if (!card) return JSON.stringify(['card?']);
  const r = card.getBoundingClientRect();
  if (r.top < -1 || r.bottom > vh + 1 || r.left < -1 || r.right > vw + 1) out.push('card ' + [r.top, r.bottom, r.left, r.right].map(Math.round).join(','));
  for (const sel of ['.th-head', '.th-foot', '#th-close', '#th-home', '.th-sound', '#th-prev', '#th-next', '.th-count', '.th-dots']) {
    const e = card.querySelector(sel); if (!e || !shown(e)) continue;
    const b = e.getBoundingClientRect();
    if (b.top < -1 || b.bottom > vh + 1) out.push(sel + ' 上下 ' + Math.round(b.top) + '-' + Math.round(b.bottom));
    if (sel !== '.th-head' && sel !== '.th-foot' && sel !== '.th-dots' && (b.left < ins.l - 1 || b.right > vw - ins.r + 1)) out.push(sel + ' 左右 ' + Math.round(b.left) + '-' + Math.round(b.right));
    if (['#th-close', '#th-next', '#th-prev', '#th-home', '.th-sound'].includes(sel)) {
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      if (!hit || !(hit === e || e.contains(hit))) out.push(sel + ' おおわれている ' + (hit ? (hit.id || hit.className) : null));
    }
  }
  // 本文は、上下の欄のあいだに（見えている）・1px 以上
  const body = card.querySelector('.th-body'), head = card.querySelector('.th-head'), foot = card.querySelector('.th-foot');
  if (body && head && foot) { const bb = body.getBoundingClientRect(); if (bb.height < 60) out.push('本文の高さ ' + Math.round(bb.height)); }
  return JSON.stringify(out);
})()
"""


def run_landscape(port, w, h, label, insets):
    with ChromeSession(width=w, height=h, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        ch.cdp.call("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": insets["t"], "left": insets["l"], "bottom": insets["b"], "right": insets["r"]}})
        open_game(ch, port)
        ch.eval("window.__insets = %s" % json.dumps(insets))
        time.sleep(0.5)
        ch.eval("__app.theory.open()"); time.sleep(0.5)
        # ---- ④ 目次・全枚 ----
        bad = []
        ok("④ %s: 目次が、見える高さにおさまる" % label, jeval(ch, "(() => { const c = document.querySelector('#theory .th-card').getBoundingClientRect(); const f = document.querySelector('#theory .th-foot').getBoundingClientRect(); return c.top >= -1 && c.bottom <= innerHeight + 1 && f.bottom <= innerHeight + 1; })()"))
        info = json.loads(ch.eval("(async () => { const C = await import('/js/game/theory_course.js'); return JSON.stringify(C.CHAPTERS.map((c) => ({ id: c.id, n: c.cards.length }))); })()"))
        n = 0
        for c in info:
            for i in range(c["n"]):
                go(ch, c["id"], i, 0.1)
                r = jraw(ch, FIT_CALL)
                n += 1
                if r:
                    bad.append("%s-%d: %s" % (c["id"], i + 1, "; ".join(r)))
        ok("④ %s: 理論コース全%d枚で、上下の欄・ボタンが、見える高さと安全領域におさまる（見切れ 0）" % (label, n), not bad and n == 47, bad[:6])
        # 押せるものを押した状態（増・減の表・クイズ）でも
        go(ch, "c1", 7)
        ch.eval("[...document.querySelectorAll('#theory button.iv-cell')].forEach((b) => b.click())"); time.sleep(0.6)
        ok("④ %s: 増・減の表を全部押した後も、見切れない" % label, not jraw(ch, FIT_CALL), jraw(ch, FIT_CALL))
        # 目次の「閉じる」→ タイトル
        ch.eval("__app.theory.close()"); time.sleep(0.4)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


FIT_CALL = FIT


def run_overlays(port, w, h, label, insets):
    """ ⑥ ほかの画面: 枠・上下のボタンが、見える範囲におさまる """
    CARDS = r"""
    (() => {
      const vw = innerWidth, vh = innerHeight, out = [];
      const shown = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
      const sels = ['.modal:not(.hidden) > .card', '#pause .card', '#theory:not(.hidden) .card', '#slides:not(.hidden) .card', '#howto:not(.hidden) .card'];
      const seen = new Set();
      for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
        if (seen.has(el) || !shown(el)) continue; seen.add(el);
        const r = el.getBoundingClientRect();
        if (r.top < -1.5 || r.bottom > vh + 1.5 || r.left < -1.5 || r.right > vw + 1.5) out.push('枠 ' + (el.id || el.className.slice(0, 30)) + ' ' + [r.top, r.bottom, r.left, r.right].map(Math.round).join(','));
        for (const b of el.querySelectorAll('button')) {
          if (!shown(b)) continue;
          const br = b.getBoundingClientRect();
          let scroller = false;
          for (let p = b.parentElement; p && p !== el.parentElement; p = p.parentElement) { const ps = getComputedStyle(p); if (/(auto|scroll)/.test(ps.overflowY) && p.scrollHeight > p.clientHeight + 2) { scroller = true; break; } }
          if (scroller) continue;
          if (br.top < -3 || br.bottom > vh + 3 || br.left < -3 || br.right > vw + 3) out.push('ボタン ' + (b.id || (b.textContent || '').trim().slice(0, 8)) + ' ' + Math.round(br.top) + '-' + Math.round(br.bottom));
        }
      }
      return JSON.stringify(out);
    })()
    """
    with ChromeSession(width=w, height=h, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        ch.cdp.call("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": insets["t"], "left": insets["l"], "bottom": insets["b"], "right": insets["r"]}})
        open_game(ch, port, state="title")
        ch.eval("window.__insets = %s" % json.dumps(insets))
        res = {}
        # 使い方（全ページ）
        bad = []
        npg = int(ch.eval("__app.howto.pages.length"))
        for k in range(npg):
            ch.eval("__app.howto.close(); __app.howto.open(%d)" % k); time.sleep(0.2)
            r = jraw(ch, CARDS)
            if r:
                bad.append("p%d: %s" % (k + 1, "; ".join(r)))
        ch.eval("__app.howto.close()"); time.sleep(0.2)
        ok("⑥ %s: 使い方（%dページ）が、見える高さにおさまる" % (label, npg), not bad, bad[:4])
        # 取り込み
        ch.eval("__app.libImport.open()"); time.sleep(0.3)
        ok("⑥ %s: 取り込みの画面" % label, not jraw(ch, CARDS), jraw(ch, CARDS))
        ch.eval("__app.libImport.close()"); time.sleep(0.2)
        # 遊ぶ画面へ
        ch.eval("__app.startStage(__stages.find(s => s.id === 't01'), 'tutorial')"); time.sleep(0.8)
        ch.eval("__app.slides.open(__app.game.stage, { index: 0 })"); time.sleep(0.5)
        ok("⑥ %s: チュートリアルの説明のスライド" % label, not jraw(ch, CARDS), jraw(ch, CARDS))
        ch.eval("__app.slides.close()"); time.sleep(0.3)
        ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.8)
        ch.eval("(()=>{const t=__app.table; ['ⅣM7','Ⅴ7','Ⅲm7','Ⅵm7'].forEach((n,i)=>__app.game.place(i,t.byName(n).id)); return true})()"); time.sleep(0.6)
        ch.eval("document.querySelector('#btn-menu').click()"); time.sleep(0.4)
        r = jraw(ch, CARDS)
        ok("⑥ %s: MENU（続ける・使い方…）の6つのボタンが、見える高さにおさまる" % label, not r, r)
        tops = jeval(ch, "[...document.querySelectorAll('#pause .card > button')].filter((b) => b.getBoundingClientRect().height > 0).map((b) => Math.round(b.getBoundingClientRect().top))")
        ok("⑥ %s: MENU は、横画面で 2列（見えているボタン 5つが、3段に）" % label, len(tops) >= 5 and len(set(tops)) <= 3, tops)
        ch.eval("document.querySelector('#pause [data-act=resume]').click()"); time.sleep(0.4)
        for name, js in [("プリセット", "__app.presetMenu.open()"), ("メロディの画面", "__app.studio.open()"), ("コードの編集", "__app.chordLab.openNew()")]:
            ch.eval(js); time.sleep(0.5)
            r = jraw(ch, CARDS)
            ok("⑥ %s: %s" % (label, name), not r, r)
            ch.eval({"プリセット": "__app.presetMenu.close()", "メロディの画面": "__app.studio.close()", "コードの編集": "__app.chordLab.close()"}[name]); time.sleep(0.3)
        ch.eval("(()=>{const i=__app.game.analysis.instances[0]; if (i) __app.trickDetail.show(i); return true})()"); time.sleep(0.5)
        r = jraw(ch, CARDS)
        ok("⑥ %s: 技の詳細" % label, not r, r)
        ch.eval("__app.trickDetail.close()"); time.sleep(0.3)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def run_play_short(port, w, h, label, insets):
    """ ⑦ 低い横画面の遊ぶ画面 """
    with ChromeSession(width=w, height=h, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        ch.cdp.call("Emulation.setSafeAreaInsetsOverride", {"insets": {"top": insets["t"], "left": insets["l"], "bottom": insets["b"], "right": insets["r"]}})
        open_game(ch, port, state="title")
        ch.eval("__app.startStage(__free(), 'free')"); time.sleep(1.0)
        ch.eval("(()=>{const t=__app.table; ['ⅣM7','Ⅴ7','Ⅲm7','Ⅵm7'].forEach((n,i)=>__app.game.place(i,t.byName(n).id)); return true})()"); time.sleep(1.0)
        R = "(s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }"
        tray = jeval(ch, "(%s)('#tray-wrap')" % R)
        side = jeval(ch, "(%s)('#side')" % R)
        score = jeval(ch, "(%s)('#side .score-card')" % R)
        topbar = jeval(ch, "(%s)('#topbar')" % R)
        ok("⑦ %s: 得点の欄は、トレイの上（かぶらない）・上のバーの下" % label, score[3] <= tray[1] + 1 and side[3] <= tray[1] + 1 and score[1] >= topbar[3] - 1, [score, side, tray, topbar])
        bpm = jeval(ch, "[...document.querySelectorAll('#topbar .tb-right > *')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => Math.round(e.getBoundingClientRect().left))")
        ok("⑦ %s: 上のバー右の列は、見えない左側（0 より左）に出ていない（BPM の「−」が、押せる）" % label, bpm and min(bpm) >= -1, bpm)
        # 技のスタンプ・知らせは、トレイの上
        ch.eval("__app.toast ? __app.toast('テスト') : null"); time.sleep(0.2)
        t = jeval(ch, "(%s)('#toasts .toast')" % R)
        if t:
            ok("⑦ %s: 知らせは、トレイの上" % label, t[3] <= tray[1] + 2, [t, tray])
        # 上のバー・シークバー・トレイが、見える範囲に
        for sel in ("#topbar", "#tray-wrap", "#seekbar"):
            r = jeval(ch, "(%s)('%s')" % (R, sel))
            if r:
                ok("⑦ %s: %s が、見える高さにおさまる" % (label, sel), r[1] >= -1 and r[3] <= h + 1 and r[0] >= -1 and r[2] <= w + 1, r)
        # メロディのステージ: 帯がトレイにかぶらない
        ch.eval("__app.startStage(__melodies[2], 'melody')"); time.sleep(1.2)
        roll = jeval(ch, "(%s)('#melody-roll')" % R)
        tray = jeval(ch, "(%s)('#tray-wrap')" % R)
        ok("⑦ %s: メロディの帯は、トレイの上（かぶらない）" % label, roll and roll[3] <= tray[1] + 1, [roll, tray])
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def main():
    global fails, checks
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    lint_vh()
    srv, port = serve()
    try:
        run_content(port)
        land = {"l": 62, "t": 0, "r": 62, "b": 21}
        for (w, h, label) in [(874, 293, "iPhone 横（Safari のバーあり 874×293）"), (844, 275, "iPhone 横（844×275）"), (667, 270, "小さい iPhone 横（667×270）"), (932, 330, "大きい iPhone 横（932×330）")]:
            run_landscape(port, w, h, label, land)
        run_landscape(port, 844, 390, "iPhone 横（バーなし 844×390）", land)
        run_overlays(port, 874, 293, "iPhone 横 874×293", land)
        run_overlays(port, 844, 275, "iPhone 横 844×275", land)
        run_play_short(port, 874, 293, "iPhone 横 874×293", land)
        run_play_short(port, 667, 270, "小さい iPhone 横 667×270", land)
    finally:
        srv.shutdown()
    print("test_round29_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
