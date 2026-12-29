#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第32弾（2026-12-12）: 「ソフトウェアプロトタイプの完成」。ご承認（後で決めること 1・2・3・6・9）の実装を、本物の Chrome・マウス・指で確かめる。
  ① 機能の案内: 遊ぶ画面は6つ（盤・駒・演奏・得点・ヒント・MENU）。シークバー・音色・音量は「便利な機能」（tips）に分けた
     ・はじめてのとき: 遊ぶ画面 6つ（フリープレイは +4）。便利な機能は、1つ以上クリアしたあとのステージの始まり・フリープレイの2回目から、はじめてだけ出る
     ・MENU の「機能の案内」: 全部（便利な機能も）
  ② タイトル: はじめての人にだけ、「音楽理論の基礎」を黄色い枠で強調 +「はじめての人は、ここから」（選ぶ画面は出さない）。基礎を開く・クリアする・遊ぶ画面の案内を見ると、消える
  ③ t00（はじめに）の条件つき短縮: 理論コースの第4章まで終えた人には、度数・コードの名前の2枚を省く。「くわしい説明も見る」で、全部にもどせる（本物の画面・指）
  ④ 同時接続（Firebase の無料枠は 100）: 記録の参加者のページ（?rec）は、公開ライブラリの、つなぎっぱなしを開かない / タブが隠れたら閉じ、見えたら、つなぎ直す
実行:  python3 tools/host_tests/test_round32_ui.py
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
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402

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
        print("FAIL %s %s" % (name, info))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(fn, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if fn():
            return True
        time.sleep(0.15)
    return False


def open_page(ch, query, begin=True):
    ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, query), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    if begin:
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        time.sleep(0.5)


def tour_titles(ch, tap_xy=None, limit=30):
    """ 案内を、最後まで、次へで進めて、出てきた見出しの並びを返す """
    seen = []
    for _ in range(limit):
        if not ch.eval("__app.coach.isOpen"):
            break
        seen.append(ch.eval("document.querySelector('.cm-title').textContent"))
        ch.eval("__app.coach.next()")
        time.sleep(0.25)
    return seen


# ---------------------------------------------------------------- ① 機能の案内
def scenario_tours():
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, "tour=1&slides=0&cloud=off", begin=False)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        ch.eval("__app.coach.end('skip')")                                   # タイトルの案内は、飛ばす
        # チュートリアル（説明のスライドは、?slides=0 で自動では開かない）: はじめての、遊ぶ画面の案内
        ch.eval("__app.startStage(__stages[0], 'tutorial')")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        check("① 初めてのステージ: 遊ぶ画面の案内（id）", ch.eval("__app.coach.id"), "play")
        seen = tour_titles(ch)
        check("① 遊ぶ画面の案内は、使う順の6つ（盤・駒・演奏・得点・ヒント・MENU）", seen, ["盤", "駒", "演奏", "得点", "ヒント", "MENU"])
        ok("① 見た案内は、保存される（play）。便利な機能は、まだ（tips なし）", jeval(ch, "(() => { const t = JSON.parse(localStorage.getItem('chordlines.v1')).tours; return [t.play === true, !!t.tips]; })()") == [True, False])
        # クリアする前の、別のステージの始まり: 便利な機能は、出ない
        ch.eval("__app.startStage(__stages[1], 'tutorial')")
        time.sleep(1.8)
        check("① 1つもクリアしていない間は、便利な機能は、出ない", ch.eval("__app.coach.isOpen"), False)
        check("① 案内の一覧（チュートリアル・まだクリアなし）", jeval(ch, "__app.tourIdsFor('tutorial')"), ["play"])
        check("① 案内の一覧（フリープレイ・基本を見ていない: free だけ → play は見たので free と tips）", jeval(ch, "__app.tourIdsFor('free')"), ["play", "free"])
        # 1つクリアしたことにする → 次のステージの始まりに、便利な機能
        ch.eval("(() => { const s = JSON.parse(localStorage.getItem('chordlines.v1')); s.cleared = { t00: { best: 1 } }; localStorage.setItem('chordlines.v1', JSON.stringify(s)); })()")
        ch.eval("window.__stale = true; location.reload()")
        ch.wait_for("window.__stale === undefined && window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        time.sleep(0.4)
        check("① 1つ以上クリアして、遊ぶ画面の案内を見たあと: 便利な機能が加わる（チュートリアル）", jeval(ch, "__app.tourIdsFor('tutorial')"), ["play", "tips"])
        ch.eval("__app.startStage(__stages[1], 'tutorial')")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        check("① 次のステージの始まりに、便利な機能の案内が出る", ch.eval("__app.coach.id"), "tips")
        seen = tour_titles(ch)
        check("① 便利な機能は、3つ（シークバー・音色・音量）", seen, ["シークバー", "音色", "音量"])
        ok("① 見た便利な機能は、保存される", jeval(ch, "(() => { const t = JSON.parse(localStorage.getItem('chordlines.v1')).tours; return [t.play === true, t.tips === true]; })()") == [True, True])
        ch.eval("__app.startStage(__stages[1], 'tutorial')")
        time.sleep(1.8)
        check("① 便利な機能を見たあと: 次のステージの始まりに、もう案内は出ない", ch.eval("__app.coach.isOpen"), False)
        # フリープレイ: はじめては、遊ぶ画面 + フリープレイ（基本を、まだ見ていないとき）
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, "tour=1&slides=0&cloud=off", begin=False)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        ch.eval("__app.coach.end('skip')")
        ch.eval("__app.startStage(__free(), 'free')")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        check("① 初めてのフリープレイ: 遊ぶ画面 + フリープレイ（便利な機能は、まだ）", ch.eval("__app.coach.id"), "play+free")
        seen = tour_titles(ch)
        check("① その案内は、6 + 4 = 10", seen, ["盤", "駒", "演奏", "得点", "ヒント", "MENU", "プリセット", "メロディ", "コードを作る", "場所を分ける"])
        check("① 2回目のフリープレイからは、便利な機能が加わる", jeval(ch, "__app.tourIdsFor('free')"), ["play", "free", "tips"])
        ch.eval("__app.startStage(__free(), 'free')")
        ch.wait_for("__app.coach.isOpen", timeout=10)
        check("① 2回目のフリープレイの始まりに、便利な機能が出る", ch.eval("__app.coach.id"), "tips")
        tour_titles(ch)
        # MENU の「機能の案内」: 全部
        ch.eval("document.querySelector('#btn-menu').click()"); time.sleep(0.5)
        ch.eval("document.querySelector('#pause [data-act=tour]').click()"); time.sleep(0.8)
        check("① MENU の「機能の案内」: 全部（遊ぶ画面・フリープレイ・便利な機能）", ch.eval("__app.coach.id"), "play+free+tips")
        seen = tour_titles(ch)
        check("① その全部は、6 + 4 + 3 = 13（見出しの並び）", seen, ["盤", "駒", "演奏", "得点", "ヒント", "MENU", "プリセット", "メロディ", "コードを作る", "場所を分ける", "シークバー", "音色", "音量"])
        check("JS のエラーなし（案内）", jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ② タイトルの「ここから」
def scenario_title():
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, "tour=0&slides=0&cloud=off")
        st = jeval(ch, "(() => { const b = document.querySelector('#title .menu button[data-act=theory]'), h = b.querySelector('.menu-hint'); const r = b.getBoundingClientRect(), vh = innerHeight; return { first: b.classList.contains('first'), hint: h ? h.textContent : null, others: [...document.querySelectorAll('#title .menu button')].filter((x) => x !== b && x.classList.contains('first')).length, inView: r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= innerWidth, border: getComputedStyle(b).boxShadow }; })()")
        ok("② 初めての人: 「音楽理論の基礎」が強調される（黄色い枠）+「初めての人は、ここから」・ほかのボタンは、強調しない・画面の中", st["first"] and st["hint"] == "初めての人は、ここから" and st["others"] == 0 and st["inView"] and st["border"] != "none", str(st))
        ok("② 所要時間は、書かない（まだ測っていない。パイロットで測ってから）", not any(ch in (st["hint"] or "") for ch in "分時間"), st["hint"])
        # 目次だけ開いても、まだ消えない。基礎の1枚目を開くと、消える
        ch.eval("__app.theory.open()"); time.sleep(0.7)
        ch.eval("__app.theory.close()"); time.sleep(0.6)
        check("② 目次を開いただけでは、強調は、まだ消えない", ch.eval("document.querySelector('#title .menu button[data-act=theory]').classList.contains('first')"), True)
        ch.eval("__app.theory.open()"); time.sleep(0.5)
        ch.eval("__app.theory.start('c1', 1)"); time.sleep(0.7)
        ch.eval("__app.theory.close()"); time.sleep(0.6)
        check("② 基礎の1枚目を開いた後、タイトルに戻ると、強調は消える", jeval(ch, "[document.querySelector('#title .menu button[data-act=theory]').classList.contains('first'), !!document.querySelector('.menu-hint')]"), [False, False])
        # 読み込み直しても、消えたまま
        ch.eval("window.__stale = true; location.reload()")
        ch.wait_for("window.__stale === undefined && window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60); time.sleep(0.4)
        check("② 読み込み直しても、消えたまま", ch.eval("document.querySelector('#title .menu button[data-act=theory]').classList.contains('first')"), False)
        check("JS のエラーなし（タイトル）", jeval(ch, "window.__errors || []"), [])
    # 遊ぶ画面の案内を見た人も、消える（チュートリアルから始めた人）
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, "tour=0&slides=0&cloud=off")
        ch.eval("(() => { const s = JSON.parse(localStorage.getItem('chordlines.v1') || '{}'); s.tours = { play: true }; localStorage.setItem('chordlines.v1', JSON.stringify(s)); })()")
        ch.eval("window.__stale = true; location.reload()")
        ch.wait_for("window.__stale === undefined && window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60); time.sleep(0.4)
        check("② 遊ぶ画面の案内を見た人にも、強調は、出ない", ch.eval("document.querySelector('#title .menu button[data-act=theory]').classList.contains('first')"), False)
    # スマホ縦: はじめての強調が、画面の中・文字が切れない
    with ChromeSession(width=390, height=844, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_page(ch, "tour=0&slides=0&cloud=off")
        st = jeval(ch, "(() => { const b = document.querySelector('#title .menu button[data-act=theory]'), h = b.querySelector('.menu-hint'); const r = b.getBoundingClientRect(), hr = h.getBoundingClientRect(); return { inView: r.left >= 0 && r.right <= innerWidth + 1, hintInView: hr.left >= 0 && hr.right <= innerWidth + 1 && hr.width > 20, first: b.classList.contains('first') }; })()")
        ok("② スマホ縦: 強調された「音楽理論の基礎」と、ひとことが、画面の幅に入る", st["first"] and st["inView"] and st["hintInView"], str(st))


# ---------------------------------------------------------------- ③ t00 の条件つき短縮
def scenario_t00():
    # 基礎を終えていない人: 7枚
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, "tour=0&slides=1&cloud=off")
        ch.eval("__app.startStage(__stages[0], 'tutorial')")
        ch.wait_for("__app.slides.isOpen", timeout=10)
        check("③ 基礎を終えていない人: t00 は、7枚（セブンスの1枚を足した。2026-12-30）・「くわしい説明も見る」は、出ない", jeval(ch, "[__app.slides.count, !!document.querySelector('#sl-full'), document.querySelector('.sl-count').textContent]"), [7, False, "1 / 7"])
    # 第4章まで終えた人: 5枚 + 「くわしい説明も見る」（本物のクリック・指）
    for label, kw, tap in (("PC", {}, False), ("スマホ縦", dict(width=390, height=844, mobile=True, dpr=3, touch=True, ua=UA), True)):
        kw2 = dict(kw)
        w, h = kw2.pop("width", 1280), kw2.pop("height", 800)
        with ChromeSession(width=w, height=h, **kw2) as ch:
            open_page(ch, "tour=0&slides=1&cloud=off", begin=False)
            ch.eval("(() => { const s = JSON.parse(localStorage.getItem('chordlines.v1') || '{}'); s.theory = { done: { c1: true, c2: true, c3: true, c4: true }, last: {}, tasks: {} }; localStorage.setItem('chordlines.v1', JSON.stringify(s)); })()")
            ch.eval("window.__stale = true; location.reload()")
            ch.wait_for("window.__stale === undefined && window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(true).then(() => true)")
            ch.wait_for("__app.state === 'title'", timeout=60); time.sleep(0.4)
            ch.eval("__app.startStage(__stages[0], 'tutorial')")
            ch.wait_for("__app.slides.isOpen", timeout=10)
            check("③ %s: 第4章まで終えた人: t00 は、5枚（度数・コードの名前を省く）" % label, jeval(ch, "[__app.slides.count, document.querySelector('.sl-count').textContent]"), [5, "1 / 5"])
            texts = []
            for _ in range(5):
                texts.append(ch.eval("document.querySelector('.sl-text').textContent")[:12])
                ch.eval("__app.slides.next()") if len(texts) < 5 else None
                time.sleep(0.15)
            ok("③ %s: 5枚の中に、度数（ディグリー）・コードの名前の説明は、ない。コードの種類の性格の説明は、ある" % label, not any("度数（ディグリー）" in x or "コードの名前" in x for x in texts) and any("コードの種類" in x for x in texts), json.dumps(texts, ensure_ascii=False))
            ch.eval("__app.slides.go(1)"); time.sleep(0.2)
            ok("③ %s: 省いた説明の手前（2枚目）に、省いたことの案内・「くわしい説明も見る」のボタンが、画面の中" % label,
               jeval(ch, "(() => { const n = document.querySelector('.sl-trimnote'), b = document.querySelector('#sl-full'); if (!n || !b) return false; const r = b.getBoundingClientRect(); return n.textContent.includes('第4章で習った') && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.height >= 24; })()") is True)
            x, y = center(ch, "#sl-full")
            (ch.tap if tap else lambda a, b: click(ch, a, b))(x, y)
            time.sleep(0.4)
            check("③ %s: 「くわしい説明も見る」を押すと、全部（7枚）・省いていた1枚目（度数）へ移る" % label,
                  jeval(ch, "[__app.slides.count, __app.slides.index, document.querySelector('.sl-text').textContent.includes('度数（ディグリー）'), !!document.querySelector('#sl-full')]"), [7, 2, True, False])
            ch.eval("__app.slides.close()"); time.sleep(0.3)
            ch.eval("document.querySelector('#btn-guide-toggle') && 0; __app.startStage(__stages[0], 'tutorial')")
            ch.wait_for("__app.slides.isOpen", timeout=10)
            check("③ %s: 開き直すと、また 5枚" % label, ch.eval("__app.slides.count"), 5)
            check("JS のエラーなし（t00・%s）" % label, jeval(ch, "window.__errors || []"), [])
            # 基礎を終えた人でも、t01 以降は、そのまま
            ch.eval("__app.slides.close()")
            ch.eval("__app.startStage(__stages[1], 'tutorial')")
            ch.wait_for("__app.slides.isOpen", timeout=10)
            check("③ %s: t01 は、いつもどおり 4枚（ご指定の4枚）・「くわしい説明も見る」なし" % label, jeval(ch, "[__app.slides.count, !!document.querySelector('#sl-full')]"), [4, False])


# ---------------------------------------------------------------- ④ 同時接続
def scenario_connections(mock):
    # ページが、Firebase（にせもの）に、つなぎっぱなしを、いくつ開いたか。mock の SSE 接続数で見る
    cfg = "cloud=%s" % mock.url
    with ChromeSession(width=1280, height=800) as ch:
        # ふつうの参加（?rec なし）: つなぎっぱなしを開く
        ch.open("http://127.0.0.1:%d/index.html?%s&tour=0&slides=0" % (PORT, cfg), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        ok("④ 普通のページ: 公開ライブラリを受け取る（cloud が動いている）", until(lambda: ch.eval("__app.cloud.enabled === true && !!__app.cloud._es")), "")
        ch.eval("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
        time.sleep(0.4)
        check("④ タブが隠れると、つなぎっぱなしを閉じる（paused・_es なし）", jeval(ch, "[__app.cloud.paused, __app.cloud._es === null]"), [True, True])
        n0 = ch.eval("__app.cloud.received")
        time.sleep(0.6)
        ch.eval("Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'))")
        ok("④ タブが見えたら、つなぎ直して、1回読む（paused でなくなる・_es がある）", until(lambda: ch.eval("!__app.cloud.paused && !!__app.cloud._es")) and ch.eval("__app.cloud.received") >= n0)
        check("JS のエラーなし（接続）", jeval(ch, "window.__errors || []"), [])
    with ChromeSession(width=1280, height=800) as ch:
        # 記録の参加者（?rec）: つなぎっぱなしを開かない・読まない
        ch.open("http://127.0.0.1:%d/index.html?rec=novice&pid=T32&%s&tour=0&slides=0" % (PORT, cfg), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'title'", timeout=60)
        time.sleep(1.5)
        check("④ 記録の参加者（?rec）: 公開ライブラリは、受け取らない（cloud は、動かない・つなぎっぱなしなし）", jeval(ch, "[__app.cloud.enabled, __app.cloud._es === null, __app.cloud.state]"), [False, True, "off"])
        check("④ 記録の参加者: ゲームは、普通に動く（タイトルまで進めた）", ch.eval("__app.state"), "title")


if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    mock = MockFirebase(secret="R32")
    try:
        scenario_tours()
        scenario_title()
        scenario_t00()
        scenario_connections(mock)
    finally:
        srv.shutdown()
        mock.stop()
    print("test_round32_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
