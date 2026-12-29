#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第16弾（2026-12-01 夜）の画面のテスト。ユーザーの追加の依頼を、ユーザーと同じ道すじ（本物のマウス・指）で確かめる。
  ① チュートリアルの説明（スライド）: ステージの始まりに、1枚ずつ、絵つきで出る（クリアずみのステージでも、毎回。?slides=0 で、自動では開かない）/
     「次へ ▶」・「◀」・矢印キー・点・Esc・「とじる」・外を押して閉じる / 最後の1枚は「▶ はじめる」/ 閉じたら、ふつうに遊べる
  ② 「ガイド」を押すと、いつでも、もういちど見られる / 「ガイド」は、黄色（差し色）でハイライト（スマホは上のバーの「ガイド」・パソコンは、左の欄の「ガイド ▶」と「▶ 説明のスライドを見る」）
  ③ 全ステージ・全スライドが、画面からはみ出さない（パソコン・スマホ縦・スマホ横）。スマホは、ポップアップ（全面ではない。2026-12-01 夜のご指定）
  ④ 使い方に、「コードの名前の読み方」のページがある
  ⑤ 点の札（点が動いた理由）: クリック・タップで、すぐに消える（下の盤には、さわらない）/ スマホは、小さく、盤の絵にかけない
  ⑥ ヒントの札の人型は、それぞれのコードの姿勢（以前は、すべて「カッコつける」）
  ⑦ 人型: 頭が、少し大きい・胴は、逆三角形でない・肩は、胴の脇にうずまり、前へ寄せすぎない（2026-12-01 夜）
実行:  python3 tools/host_tests/test_round18_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click  # noqa: E402

ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36"
fails = 0
checks = 0
T01 = ["Ⅴ7 は「早く家（Ⅰ）に帰りたい」ようなそわそわした響きです。その後に Ⅰ を置くと「ほっ」と安心します。これが『Ⅴ-Ⅰ終止』。曲の「おしまい」によく使われます。",
       "ⅣM7 → Ⅴ7 → Ⅰ と並べてみよう（2〜4番）。終止になるのは後ろの2つ（Ⅴ7 → Ⅰ）です。ⅣM7 は Ⅴ7 へ向かう流れを作る前ふりです。",
       "終止はフレーズの終わり（4番か8番。または一番最後）で決まります。Ⅰ を4番に置こう。",
       "※ Ⅴ や Ⅲ7・Ⅰ7 などの「ドミナント」を冒頭（1番）に置くと「？」になって減点されます。「次へ進みたい」響きなので、始まりには向きません。"]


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


def open_q(ch, port, query="", audio=False):
    ch.open("http://127.0.0.1:%d/index.html%s" % (port, query))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(%s).then(() => true)" % ("true" if audio else "false"))
    ch.wait_for("__app.state === 'title'", timeout=90)
    time.sleep(0.4)


def start_tutorial(ch, sid):
    ch.eval("(() => { const st = __stages.find((s) => s.id === %r); __app.startStage(st, 'tutorial'); return true; })()" % sid)
    time.sleep(0.9)


def press(ch, selector, touch):
    x, y = center(ch, selector)
    if touch:
        ch.tap(x, y)
    else:
        click(ch, x, y)
    time.sleep(0.4)


def state(ch):
    return jeval(ch, "[__app.state, document.body.dataset.overlay, document.body.dataset.screen, !document.querySelector('#slides').classList.contains('hidden'), __app.slides.isOpen]")


def counter(ch):
    return ch.eval("(document.querySelector('.sl-count') || {}).textContent || ''")


def slide_text(ch):
    return ch.eval("(document.querySelector('.sl-text') || {}).textContent || ''")


ACCENT = "(() => { const p = document.createElement('i'); p.style.background = 'var(--accent)'; document.body.appendChild(p); const c = getComputedStyle(p).backgroundColor; p.remove(); return c; })()"


def scenario_slides(ch, port, label, touch):
    open_q(ch, port, "?slides=1")
    # --- ステージの始まりに、自動で開く（まだクリアしていない t01）
    start_tutorial(ch, "t01")
    check("%s: t01 を始めると、説明が開く（状態 slides・重ね slides・土台 hud）" % label, state(ch), ["slides", "slides", "hud", True, True])
    check("%s: 1枚目・「1 / 4」・ステージ t01" % label, ch.eval("JSON.stringify([document.querySelector('.sl-count').textContent, document.querySelector('.sl-card').dataset.stage])"), '["1 / 4","t01"]')
    check("%s: 1枚目の文は、ご指定のとおり" % label, slide_text(ch), T01[0])
    ok("%s: 1枚目の絵: 人型（そわそわ）・ひとこと・矢印・家" % label, ch.eval("!!document.querySelector('.sl-story .sl-say') && !!document.querySelector('.sl-story .sl-arrow') && !!document.querySelector('.sl-story .sl-house svg') && !!document.querySelector('.sl-story .sl-chip[data-chord=\"Ⅴ7\"]')"))
    ok("%s: 人型の絵（駒の上の人型と同じ姿勢。2026-12-04 から、3D の駒の絵）が出ている" % label, ch.eval("(() => { const p = document.querySelector('.sl-story .sl-chip.pz[data-pose]'); const i = p ? p.querySelector('img') : document.querySelector('.sl-story img.sl-fig'); const pose = p ? p.dataset.pose : i && i.dataset.pose; return !!i && pose === 'surprise' && i.complete && i.naturalWidth > 10; })()"))
    ok("%s: 遊ぶ画面の上に重なる（盤の操作・演奏は、うしろ）" % label, ch.eval("document.querySelector('#slides').getBoundingClientRect().width >= window.innerWidth - 2"))
    # --- 次へ・まえへ
    press(ch, "#sl-next", touch)
    check("%s: 「次へ ▶」で 2 / 4" % label, counter(ch), "2 / 4")
    check("%s: 2枚目の文（ご指定）" % label, slide_text(ch), T01[1])
    ok("%s: 2枚目の絵は、盤（2・3・4番に ⅣM7・Ⅴ7・Ⅰ）・かっこ（前ふり・Ⅴ-Ⅰ終止）" % label, ch.eval("document.querySelectorAll('.sl-cell.has').length === 3 && document.querySelectorAll('.sl-brace').length === 2 && document.querySelector('.sl-cell[data-slot=\"3\"] .sl-chip').dataset.chord === 'Ⅴ7'"))
    press(ch, "#sl-prev", touch)
    check("%s: 「◀」で 1 / 4" % label, counter(ch), "1 / 4")
    ok("%s: 1枚目は「◀」が押せない" % label, ch.eval("document.querySelector('#sl-prev').disabled"))
    if not touch:
        ch.key("ArrowRight"); time.sleep(0.2)
        check("%s: → キーで 2 / 4" % label, counter(ch), "2 / 4")
        ch.key("ArrowLeft"); time.sleep(0.2)
        check("%s: ← キーで 1 / 4" % label, counter(ch), "1 / 4")
    press(ch, ".sl-dot:nth-child(3)", touch)
    check("%s: 点（3つ目）を押すと 3 / 4" % label, counter(ch), "3 / 4")
    check("%s: 3枚目の文（ご指定）" % label, slide_text(ch), T01[2])
    ok("%s: 3枚目の絵: フレーズの終わりの旗が、4番と8番" % label, ch.eval("!!document.querySelector('.sl-cell[data-slot=\"4\"] .sl-flag') && !!document.querySelector('.sl-cell[data-slot=\"8\"] .sl-flag.at-r')"))
    press(ch, "#sl-next", touch)
    check("%s: 4枚目の文（ご指定）" % label, slide_text(ch), T01[3])
    ok("%s: 4枚目の絵: 1番の Ⅴ7 に「？ −100」" % label, ch.eval("(document.querySelector('.sl-cell[data-slot=\"1\"] .sl-badge') || {}).textContent === '？ −100'"))
    check("%s: 最後の1枚は、ボタンが「▶ 始める」・案内の文が出る" % label, ch.eval("JSON.stringify([document.querySelector('#sl-next').textContent, !!document.querySelector('.sl-lastnote')])"), '["▶ 始める",true]')
    press(ch, "#sl-next", touch)
    check("%s: 「▶ 始める」で閉じる（状態 play・重ねなし・隠れる）" % label, state(ch), ["play", "", "hud", False, False])
    # --- 閉じたら、ふつうに遊べる（盤の操作）
    ch.eval("__app.game.place(1, __app.table.byName('ⅣM7').id)")
    time.sleep(0.3)
    ok("%s: 閉じた後、駒を置ける" % label, ch.eval("__app.game.board[1] !== null"))
    ok("%s: 閉じた後、遊ぶ画面の上に、説明の層は、残らない（盤を押せる）" % label, ch.eval("(() => { const r = document.querySelector('#slides').getBoundingClientRect(); const e = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2); return !e || !e.closest('#slides'); })()"))

    # --- 「ガイド」: 黄色（差し色）・押すと、いつでも、もういちど
    accent = ch.eval(ACCENT)
    if touch:
        ok("%s: スマホの「ガイド」ボタンは、黄色（差し色）" % label, ch.eval("getComputedStyle(document.querySelector('#btn-guide-toggle')).backgroundColor") == accent, accent)
        ok("%s: 「ガイド」は、押しやすい大きさ（高さ 30px 以上）" % label, ch.eval("document.querySelector('#btn-guide-toggle').getBoundingClientRect().height") >= 30)
        press(ch, "#btn-guide-toggle", touch)
    else:
        ok("%s: 左の欄の「ガイド ▶」は、黄色（差し色）。「▶ 説明のスライドを見る」は、見えていて、黄色ではない（黄色のボタンが、同じ欄に2つ並ばない）" % label, ch.eval("getComputedStyle(document.querySelector('#guide-label')).backgroundColor") == accent and ch.eval("getComputedStyle(document.querySelector('#btn-slides')).backgroundColor") != accent and ch.eval("document.querySelector('#btn-slides').getBoundingClientRect().height") > 20, accent)
        ok("%s: 左の欄に、長い説明の文（intro）は、並ばない（スライドに任せる）" % label, ch.eval("document.querySelectorAll('#guide-body > p').length") == 0)
        press(ch, "#btn-slides", touch)
    check("%s: 「ガイド」で、もう一度開く（1 / 4）" % label, [state(ch)[0], counter(ch)], ["slides", "1 / 4"])
    # --- 閉じかた
    if not touch:
        ch.key("?"); time.sleep(0.3)
        check("%s: 説明が開いている間、? キーで、使い方は、重ならない" % label, ch.eval("[__app.howto.isOpen, __app.state]"), [False, "slides"] if False else [False, "slides"])
        ch.key("Escape"); time.sleep(0.4)
        check("%s: Esc で閉じる（メニューが、一緒に開かない）" % label, state(ch), ["play", "", "hud", False, False])
        press(ch, "#btn-guide-toggle" if touch else "#guide-label", touch)
        check("%s: 左の欄の「ガイド ▶」でも、開く" % label, state(ch)[0], "slides")
        click(ch, 6, 6); time.sleep(0.4)
        check("%s: 外（暗いところ）を押して閉じる" % label, state(ch), ["play", "", "hud", False, False])
    else:
        press(ch, "#sl-close", touch)
        check("%s: 「✕ 閉じる」で閉じる" % label, state(ch), ["play", "", "hud", False, False])
    ok("%s: 閉じた後、演奏は止まっていない" % label, ch.eval("__app.playing === true"))

    # --- 自動で開く条件
    ch.eval("__app.save.cleared.t01 = true")
    start_tutorial(ch, "t01")
    check("%s: クリアずみのステージでも、始まりに、必ず開く（2026-12-01 夜のご指定。以前は、開かなかった）" % label, state(ch)[0], "slides")
    ok("%s: クリアずみでも、「ガイド」は、黄色のまま" % label, ch.eval("document.body.classList.contains('has-slides')"))
    ch.eval("__app.slides.close()")
    time.sleep(0.3)
    ch.eval("__app.save.cleared.t01 = false")
    start_tutorial(ch, "t02")
    check("%s: まだのステージ（t02）も、自動で開く（1 / 5）" % label, [state(ch)[0], counter(ch)], ["slides", "1 / 5"])
    ch.eval("__app.slides.close()")
    time.sleep(0.3)
    ch.eval("__app.startStage(__free(), 'free')")
    time.sleep(0.8)
    check("%s: フリープレイは、開かない・「ガイド」は、黄色にならない" % label, [state(ch)[0], ch.eval("document.body.classList.contains('has-slides')")], ["play", False])
    check("%s: ページのエラー" % label, ch.eval("JSON.stringify(window.__errors || [])"), "[]")
    # --- ?slides=0: 開かない
    open_q(ch, port, "?slides=0")
    start_tutorial(ch, "t01")
    check("%s: ?slides=0 では、自動で開かない（「ガイド」で、開ける）" % label, state(ch)[0], "play")
    ch.eval("document.querySelector('#btn-slides') && document.querySelector('#btn-slides').click()")
    time.sleep(0.3)
    check("%s: ?slides=0 でも、「ガイド」を押せば、開く" % label, state(ch)[0], "slides")


def scenario_all_slides(ch, port, label, vertical_fit):
    """ 全ステージ・全スライドが、画面からはみ出さない（横）/ 縦にも、おさまる（パソコン・スマホ縦）"""
    open_q(ch, port, "?slides=1")
    rows = jeval(ch, """(() => {
      const out = [];
      for (const st of __stages) {
        __app.startStage(st, 'tutorial');
        const n = __app.slides.count;
        for (let i = 0; i < n; i++) {
          __app.slides.go(i);
          const card = document.querySelector('.sl-card').getBoundingClientRect();
          const body = document.querySelector('.sl-body'), art = document.querySelector('.sl-art').getBoundingClientRect();
          let over = 0;
          for (const el of document.querySelectorAll('.sl-art *')) { const r = el.getBoundingClientRect(); if (r.width === 0) continue; over = Math.max(over, art.left - r.left, r.right - art.right); }
          const next = document.querySelector('#sl-next').getBoundingClientRect(), text = document.querySelector('.sl-text').getBoundingClientRect();
          out.push({ id: st.id, i: i + 1, cw: Math.round(card.width), ch: Math.round(card.height), bodyX: body.scrollWidth - body.clientWidth, bodyY: body.scrollHeight - body.clientHeight, over: Math.round(over), nextBottom: Math.round(next.bottom), nextTop: Math.round(next.top), textW: Math.round(text.width), art: art.height, imgs: document.querySelectorAll('.sl-art img').length });
        }
        __app.slides.close();
      }
      return out;
    })()""")
    vw, vh = jeval(ch, "[window.innerWidth, window.innerHeight]")
    ok("%s: 全部で 14 ステージ・45枚以上を調べた" % label, len(rows) >= 45, str(len(rows)))
    bad_x = [r for r in rows if r["bodyX"] > 1 or r["over"] > 2]
    ok("%s: どの絵も、横にはみ出さない%s" % (label, "" if not bad_x else "（" + ", ".join("%s#%d" % (r["id"], r["i"]) for r in bad_x[:6]) + "）"), not bad_x, str(bad_x[:3]))
    bad_btn = [r for r in rows if r["nextBottom"] > vh + 1 or r["nextTop"] < 0]
    ok("%s: 「次へ ▶」は、いつも、画面の中" % label, not bad_btn, str(bad_btn[:3]))
    if vertical_fit:
        bad_y = [r for r in rows if r["bodyY"] > 2]
        ok("%s: 縦にも、おさまる（スクロールしなくて、読める）%s" % (label, "" if not bad_y else "（" + ", ".join("%s#%d(+%d)" % (r["id"], r["i"], r["bodyY"]) for r in bad_y[:8]) + "）"), not bad_y, str(bad_y[:3]))
    if label.startswith("スマホ"):
        ok("%s: 説明は、ポップアップ（全面ではない。左右・上下に、すきまがある = うしろの画面が、暗い背景で見える）" % label, all(r["cw"] <= vw - 8 and r["ch"] <= vh - 8 for r in rows), str(rows[0]))
        ok("%s: ポップアップは、画面の幅の 75%% 以上（読める大きさ）" % label, all(r["cw"] >= vw * 0.75 for r in rows), str(rows[0]))
    ok("%s: 人型の絵が、どこかに出ている（人型を使う場面がある）" % label, sum(r["imgs"] for r in rows) >= 20, str(sum(r["imgs"] for r in rows)))
    check("%s: ページのエラー（全スライド）" % label, ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_howto_names(ch, port, label):
    open_q(ch, port, "?slides=0")
    ch.eval("__app.howto.open(1)")
    time.sleep(0.4)
    check("%s: 使い方の2ページ目は、「コードの名前の読み方」" % label, ch.eval("document.querySelector('.ht-card h3').textContent"), "コードの名前の読み方")
    check("%s: 図: 度数（Ⅰ〜Ⅶ・ドレミ）7つ・2段の駒4つ（Ⅰ/C・Ⅳ/F・Ⅴ7/G7・Ⅵm/Am）" % label, ch.eval("JSON.stringify([document.querySelectorAll('.ht-art .sl-deg').length, [...document.querySelectorAll('.ht-art .ht-pc.two')].map((e) => e.textContent)])"), '[7,["ⅠC","ⅣF","Ⅴ7G7","ⅥmAm"]]')
    check("%s: 説明は3つ（度数とキー・コードの種類と性格・青い下線の用語と読み方）" % label, ch.eval("document.querySelectorAll('.ht-notes li').length"), 3)
    check("%s: 全ページは 12 / 2 ページ目 = 「2 / 12」" % label, ch.eval("document.querySelector('.ht-count').textContent"), "2 / 12")
    ch.eval("__app.howto.close()")


def scenario_cards(ch, port, label, touch, phone, landscape=False):
    open_q(ch, port, "")
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(1.0)
    ch.eval("__app.game.place(0, __app.table.byName('Ⅱm7').id)"); time.sleep(0.3)
    ch.eval("__app.game.place(1, __app.table.byName('Ⅴ7').id)"); time.sleep(0.5)
    n = ch.eval("document.querySelectorAll('#score-fx .fx-card').length")
    ok("%s: 駒を置くと、点の札が出る" % label, n >= 1, str(n))
    info = jeval(ch, """(() => { const c = document.querySelector('#score-fx .fx-card'), r = c.getBoundingClientRect(), br = __app.scorefx._boardRect(), tray = document.getElementById('tray-wrap').getBoundingClientRect();
      const ox = Math.max(0, Math.min(r.right, br.r) - Math.max(r.left, br.l)), oy = Math.max(0, Math.min(r.bottom, br.b) - Math.max(r.top, br.t));
      return { w: Math.round(r.width), h: Math.round(r.height), fs: parseFloat(getComputedStyle(c).fontSize), overBoard: Math.round(ox * oy / (r.width * r.height) * 100), bottom: Math.round(r.bottom), trayTop: Math.round(tray.top), left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth }; })()""")
    if phone:
        # 2026-12-28: 縦持ちは、盤の下の細い帯（1〜2行）。横持ちは、小さい札。どちらも、盤の絵に、まったくかけない
        if landscape:
            ok("%s: 札は、小さい（幅 170px 以下・高さ 90px 以下・文字 11px 以下）" % label, info["w"] <= 170 and info["h"] <= 90 and info["fs"] <= 11.0, str(info))
        else:
            ok("%s: 札は、盤の下の細い帯（高さ 60px 以下・文字 11.5px 以下）" % label, info["h"] <= 60 and info["fs"] <= 11.5, str(info))
        ok("%s: 札は、盤の絵にかけない（重なり 0）" % label, info["overBoard"] == 0, str(info))
        ok("%s: 札は、下の駒のトレイにも、画面の外にも、かけない" % label, info["bottom"] <= info["trayTop"] and info["left"] >= 0 and info["right"] <= info["vw"], str(info))
    else:
        ok("%s: パソコンの札は、これまでどおりの大きさ（幅 200px 以上・文字 10.5px 以上）" % label, info["w"] >= 200 and info["fs"] >= 10.5, str(info))
    # --- 札を押すと、すぐに消える（下の盤には、さわらない）
    before = jeval(ch, "__app.game.board")
    ch.eval("document.querySelector('#tray .pc[data-id=\"%d\"]')" % 0) if False else None
    # 駒を1つ選んで（クリックで選ぶ）から、札を押す: 札の下の盤に、置かれてしまわないこと
    sel = ch.eval("(() => { const p = [...document.querySelectorAll('#tray .pc')].find((e) => e.dataset.id && __app.table.byId(Number(e.dataset.id)) && __app.table.byId(Number(e.dataset.id)).name === 'Ⅳ'); return p ? p.dataset.id : null; })()")
    press(ch, "#tray .pc[data-id=\"%s\"]" % sel, touch)
    armed = ch.eval("__app.input.armed")
    ok("%s: 駒（Ⅳ）を選んだ（クリックで選ぶ）" % label, armed is not None, str(armed))
    ch.eval("window.__card = document.querySelector('#score-fx .fx-card')")
    cards_before = ch.eval("document.querySelectorAll('#score-fx .fx-card').length")
    x, y = center(ch, "#score-fx .fx-card")
    if touch:
        ch.tap(x, y)
    else:
        click(ch, x, y)
    time.sleep(0.25)
    check("%s: 押した札は、すぐ（0.25秒以内）に、消える（DOM から外れる）" % label, ch.eval("document.contains(window.__card)"), False)
    check("%s: ほかの札は、消えない（押した1枚だけ）" % label, ch.eval("document.querySelectorAll('#score-fx .fx-card').length"), cards_before - 1)
    check("%s: 札を押しても、下の盤には、駒が置かれない" % label, jeval(ch, "__app.game.board"), before)
    ok("%s: 選んである駒は、そのまま（選び直さなくてよい）" % label, ch.eval("__app.input.armed") == armed, str(ch.eval("__app.input.armed")))
    ch.eval("__app.input.cancel()")
    # 札のないところは、ふつうに盤を押せる
    ch.eval("__app.game.place(2, __app.table.byName('ⅠM7').id)"); time.sleep(0.5)
    ok("%s: 次の札も出る（消した後も、普通に動く）" % label, ch.eval("document.querySelectorAll('#score-fx .fx-card').length") >= 1)
    check("%s: ページのエラー" % label, ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_hint_poses(ch, port):
    open_q(ch, port, "")
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(1.0)
    ch.wait_for("window.__app.scene.poseIcons && Object.keys(__app.scene.poseIcons).length >= 10", timeout=20)
    time.sleep(0.5)
    ch.eval("__app.game.setHints(true)"); time.sleep(0.3)
    ch.eval("__app.game.place(0, __app.table.byName('ⅣM7').id)"); time.sleep(0.8)
    rows = jeval(ch, "__app.scene.ghosts.map((g) => ({ id: g.id, pose: g.pose }))")
    ok("ヒントの札が、5つ以上出ている", len(rows) >= 5, str(rows))
    expect = ch.eval("(async () => { const m = await import('./js/core/figuremap.js'); return JSON.stringify(__app.scene.ghosts.map((g) => m.poseForChord(__app.table.byId(g.id)))); })()")
    check("ヒントの札の人型は、それぞれのコードの姿勢（以前は、全て cool）", [r["pose"] for r in rows], json.loads(expect))
    poses = set(r["pose"] for r in rows)
    ok("姿勢は、3種類以上（全て同じではない）: %s" % sorted(poses), len(poses) >= 3 and poses != {"cool"}, str(poses))
    ok("Ⅴ7 の札は surprise（ドミナント7th）・Ⅰ の札は hips（トニック）", ch.eval("(() => { const g = (n) => __app.scene.ghosts.find((x) => x.id === __app.table.byName(n).id); const a = g('Ⅴ7'), b = g('Ⅰ'); return !!a && a.pose === 'surprise' && (!b || b.pose === 'hips'); })()"))
    check("ページのエラー（ヒントの札）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_figure(ch, port):
    open_q(ch, port, "")
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.8)
    ch.eval("__app.game.place(0, __app.table.byName('Ⅰ').id)"); time.sleep(0.5)
    r = jeval(ch, """(() => { const f = __app.scene.pieces[0].group.userData.figure; return { yoke: !!(f.m.yA || f.m.yB || f.m.nk), head: f.m.head.geometry.parameters.radius, torsoR: f.m.torso.geometry.parameters.radius, torsoX: f.m.torso.scale.x }; })()""")
    ok("人型に、肩の管（首のつけ根 → 肩）は、ない（2026-12-01 夜: 肩を、胴の脇にうずめて、腕が、胴から、直接、出る）", not r["yoke"], str(r))
    ok("頭の半径は、0.105 より大きい（以前は 0.098）", r["head"] > 0.105, str(r))
    ok("胴は、普通のカプセル（腰から胸まで、同じ太さ。逆三角形にしない）・半径 0.09 以下・前向きの幅は 1.4 倍まで（がっちりして見えない）", r["torsoR"] <= 0.09 and 1.0 < r["torsoX"] <= 1.4, str(r))
    # 肩は、胴の脇（胴の半幅より、外に出すぎない）・前向きの姿勢では、肩の奥行き（z）は、胴の真横（0）
    sh = json.loads(ch.eval("""import('./js/core/figuredata.js').then((m) => { const out = {}; for (const n of ['hips', 'armsup', 'pray']) { const s = m.solve(m.poseVector(n)); out[n] = { x: Math.abs(s.A.o[0]), zA: s.zA, zB: s.zB }; } out.torsoHalf = m.DIM.torsoR * (0.6 + 0.75); out.sr = m.DIM.shoulderR; return JSON.stringify(out); })"""))
    ok("肩の位置（胴の軸から）は、胴の半幅より内側（肩の球の中心が、胴の脇にうずまる）", all(sh[n]["x"] < sh["torsoHalf"] for n in ("hips", "armsup", "pray")), str(sh))
    ok("前向きの姿勢（腰に手・両手を上げる・手を合わせる）では、肩の奥行きは 0（腕は、胴から、真横に出る。前へ寄せすぎない）", all(abs(sh[n]["zA"]) < 0.005 and abs(sh[n]["zB"]) < 0.005 for n in ("hips", "armsup", "pray")), str(sh))


def main():
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    srv, port = serve()
    try:
        with ChromeSession(width=1280, height=800) as ch:
            scenario_slides(ch, port, "PC", False)
            scenario_all_slides(ch, port, "PC", True)
            scenario_howto_names(ch, port, "PC")
        with ChromeSession(width=1280, height=720) as ch:
            scenario_cards(ch, port, "PC の札", False, False)
            scenario_hint_poses(ch, port)
            scenario_figure(ch, port)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=ANDROID) as ch:
            scenario_slides(ch, port, "スマホ縦", True)
            scenario_all_slides(ch, port, "スマホ縦", True)
            scenario_howto_names(ch, port, "スマホ縦")
            scenario_cards(ch, port, "スマホ縦の札", True, True)
        with ChromeSession(width=844, height=390, mobile=True, dpr=2, touch=True, ua=ANDROID) as ch:
            scenario_slides(ch, port, "スマホ横", True)
            scenario_all_slides(ch, port, "スマホ横", False)
            scenario_cards(ch, port, "スマホ横の札", True, True, landscape=True)
        with ChromeSession(width=375, height=667, mobile=True, dpr=2, touch=True, ua=ANDROID) as ch:
            scenario_all_slides(ch, port, "スマホ縦（小）", True)
            scenario_cards(ch, port, "スマホ縦（小）の札", True, True)
    finally:
        srv.shutdown()
    print("test_round18_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
