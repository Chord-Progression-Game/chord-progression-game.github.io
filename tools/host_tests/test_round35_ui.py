#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第35弾（2026-12-22）: 技の詳細に、曲の YouTube の動画を埋め込む（ご提案「音源やメロディをそのまま流すのは出来ないにしろ、YouTube の動画を埋め込むくらいはできるのでは」）。
  ① 技の詳細の曲の一覧: 動画のある曲に「▶ 動画」・ない曲に「YouTube で探す ↗」（別のタブ・noopener）
  ② 「▶ 動画」を押すと、その曲の下に、YouTube の埋め込み（youtube-nocookie.com）が出る・自動再生・1本だけ（別の曲を押すと、前のは閉じる）・「とじる」・もう一度押すと閉じる
  ③ 動画を見ているあいだは、ゲームの演奏を止める・閉じたら、もとにもどす・詳細の画面を閉じると、動画も消える
  ④ 押すまでは、YouTube へ、何も読みにいかない（iframe がない）
  ⑤ スマホ（縦・横）でも、一覧と再生画面が、横にはみ出さない・ボタンは、指で押せる大きさ
  ※ 本物の YouTube へは、つながない（テストの Chrome で、YouTube への通信を止める）。動画の ID が、公式の動画かは、tools/game_lab/verify_song_videos.py --songs（本物の oEmbed）で確かめる
実行:  python3 tools/host_tests/test_round35_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, open_game  # noqa: E402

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


def until(fn, timeout=10.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    return False


def block_youtube(ch):
    """テストの Chrome から、YouTube への通信を止める（動画そのものは、読まない）。止めた URL の数を数える"""
    ch.cdp.call("Network.enable", {})
    ch.cdp.call("Network.setBlockedURLs", {"urls": ["*youtube-nocookie.com*", "*youtube.com*", "*ytimg.com*", "*googlevideo.com*"]})


def open_oudou_detail(ch):
    ch.eval("__app.game.clear(); [['ⅣM7', 0], ['Ⅴ7', 1], ['Ⅲm7', 2], ['Ⅵm7', 3]].forEach(([n, i]) => __app.game.place(i, __app.table.byName(n).id))")
    time.sleep(0.6)
    idx = ch.eval("__app.game.analysis.instances.findIndex((i) => i.kind === 'oudou')")
    ok("王道進行の技が、決まっている", idx is not None and idx >= 0)
    ch.eval("__app.scorefx.clear(); __app.trickDetail.show(__app.game.analysis.instances[%d])" % idx)
    until(lambda: ch.eval("!!document.querySelector('#td-songs')"))
    time.sleep(0.3)


def scenario_pc():
    with ChromeSession(width=1280, height=800) as ch:
        block_youtube(ch)
        open_game(ch, PORT, audio=True, state="title", query="?slides=0&tour=0&cloud=off&hints=0")
        ch.eval("__app.startStage(window.__free(), 'free')")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        open_oudou_detail(ch)
        check("技の詳細（王道進行）が開いている", ch.eval("[__app.state, document.querySelector('#td-name').textContent.slice(0, 4)]"), ["trickdetail", "王道進行"])
        songs = jeval(ch, "[...document.querySelectorAll('#td-songs li')].map((li) => ({ t: li.querySelector('.st').textContent, yt: li.dataset.yt, play: !!li.querySelector('button.yt-play'), find: li.querySelector('a.yt-find') ? li.querySelector('a.yt-find').getAttribute('href') : null }))")
        ok("曲が 8つ・動画のある曲は「▶ 動画」・ない曲は「YouTube で探す」", len(songs) == 8 and all((s["play"] and s.get("yt")) or (s["find"] and not s.get("yt")) for s in songs), str(songs))
        yo = next(s for s in songs if s["t"] == "ロビンソン")
        check("ロビンソン: 動画 51CH3dPaWXc（スピッツの公式チャンネル）", [yo.get("yt"), yo["play"]], ["51CH3dPaWXc", True])
        no = [s for s in songs if not s.get("yt")]
        ok("動画のない曲（夜に駆ける・B'z・KEYTALK など）: 探すリンクは、YouTube の検索（曲名 + アーティスト名）", len(no) >= 1 and all(s["find"].startswith("https://www.youtube.com/results?search_query=") for s in no), str(no))
        check("探すリンク: 別のタブ・noopener（ゲームのページを、動かさない）", ch.eval("(() => { const a = document.querySelector('#td-songs a.yt-find'); return [a.target, a.rel]; })()"), ["_blank", "noopener noreferrer"])
        ok("説明の文: 「▶ 動画」を押すと、YouTube の公式の動画を、ここで再生します", "公式の動画を、ここで再生します" in ch.eval("document.querySelector('.td-body').textContent"))
        # ④ 押すまでは、iframe がない
        check("④ 押すまでは、YouTube の再生画面（iframe）は、ない", ch.eval("document.querySelectorAll('#trickdetail iframe').length"), 0)
        # ③ 演奏は、ふつうは、動いている
        ch.eval("__app.engine.start()"); time.sleep(0.4)
        check("演奏中（動画を押す前）", ch.eval("__app.engine.playing"), True)
        # ② 「▶ 動画」（下のほうの曲は、先に、画面の中へ）
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"]').scrollIntoView({ block: 'center' })")
        time.sleep(0.2)
        c = center(ch, "#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play")
        click(ch, c[0], c[1]); time.sleep(0.5)
        fr = jeval(ch, "(() => { const f = document.querySelector('#trickdetail iframe'); return f ? { src: f.src, allow: f.allow, ref: f.referrerPolicy, n: document.querySelectorAll('#trickdetail iframe').length, title: f.title } : null; })()")
        ok("② 押すと、その曲の下に、YouTube の再生画面（iframe）が、1つだけ出る", fr is not None and fr["n"] == 1, str(fr))
        check("② 埋め込みの URL: youtube-nocookie.com・その動画・自動再生・関連動画は同じチャンネル", [fr["src"].startswith("https://www.youtube-nocookie.com/embed/51CH3dPaWXc?"), "autoplay=1" in fr["src"], "rel=0" in fr["src"]], [True, True, True])
        ok("② 再生に必要な許可（autoplay・全画面）・参照元の送りかた", "autoplay" in fr["allow"] and "fullscreen" in fr["allow"] and fr["ref"] == "strict-origin-when-cross-origin", str(fr))
        check("② 再生画面は、その曲の行の中・ボタンは「押されている」状態", ch.eval("(() => { const li = document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"]'); return [!!li.querySelector('iframe'), li.classList.contains('playing'), li.querySelector('.yt-play').getAttribute('aria-pressed')]; })()"), [True, True, "true"])
        ok("② 「YouTube で開く」のリンク・「とじる」ボタンがある", ch.eval("!!document.querySelector('.td-ytbar a[href*=\"watch?v=51CH3dPaWXc\"]') && !!document.querySelector('.td-ytbar .yt-close')"))
        # ③ ゲームの演奏は、止まる
        check("③ 動画を見ているあいだ、ゲームの演奏は、止まる", ch.eval("__app.engine.playing"), False)
        # 別の曲を押す → 前のは閉じる・1本だけ
        c = center(ch, "#td-songs li[data-yt=\"EqVoCfSwfUY\"] button.yt-play")
        ch.eval("document.querySelector('#td-songs li[data-yt=\"EqVoCfSwfUY\"]').scrollIntoView({ block: 'center' })")
        c = center(ch, "#td-songs li[data-yt=\"EqVoCfSwfUY\"] button.yt-play")
        click(ch, c[0], c[1]); time.sleep(0.4)
        check("別の曲（瞳をとじて）を押すと、前の動画は閉じて、1本だけ", ch.eval("[document.querySelectorAll('#trickdetail iframe').length, document.querySelector('#trickdetail iframe').src.includes('EqVoCfSwfUY'), !!document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"] iframe')]"), [1, True, False])
        check("演奏は、止まったまま", ch.eval("__app.engine.playing"), False)
        # 「とじる」
        c = center(ch, ".td-ytbar .yt-close")
        click(ch, c[0], c[1]); time.sleep(0.4)
        check("「とじる」: 再生画面が消える・演奏が、もとにもどる", ch.eval("[document.querySelectorAll('#trickdetail iframe').length, __app.engine.playing]"), [0, True])
        # もう一度押す → 開く・もう一度 → 閉じる
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play').click()"); time.sleep(0.3)
        check("もう一度押すと、また開く", ch.eval("document.querySelectorAll('#trickdetail iframe').length"), 1)
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play').click()"); time.sleep(0.3)
        check("同じボタンを、もう一度押すと、閉じる", ch.eval("document.querySelectorAll('#trickdetail iframe').length"), 0)
        # 詳細の画面を閉じると、動画も消える・演奏がもどる
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play').click()"); time.sleep(0.3)
        check("動画を開いたまま、Esc で詳細を閉じる: 遊ぶ画面にもどる・演奏がもどる・iframe は、残らない", (ch.key("Escape"), time.sleep(0.4), jeval(ch, "[__app.state, __app.engine.playing, document.querySelectorAll('iframe').length]"))[2], ["play", True, 0])
        # 演奏していなかったときは、動画を閉じても、勝手に演奏を始めない
        ch.eval("__app.engine.stop()"); time.sleep(0.2)
        open_oudou_detail(ch)
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play').click()"); time.sleep(0.3)
        ch.eval("document.querySelector('.td-ytbar .yt-close').click()"); time.sleep(0.3)
        check("止めていたときは、動画を閉じても、勝手に演奏を始めない", ch.eval("__app.engine.playing"), False)
        check("JS のエラーが、ない", jeval(ch, "window.__errors"), [])


def scenario_phone(w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        block_youtube(ch)
        open_game(ch, PORT, audio=False, state="title", query="?slides=0&tour=0&cloud=off&hints=0")
        ch.eval("__app.startStage(window.__free(), 'free')")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        open_oudou_detail(ch)
        r = jeval(ch, "(() => { const b = document.querySelector('.td-body'); const li = document.querySelector('#td-songs li[data-yt]'); const bt = li.querySelector('button.yt-play').getBoundingClientRect(); return { ovx: b.scrollWidth - b.clientWidth, btnH: Math.round(bt.height), btnR: bt.right <= innerWidth, liOvx: li.scrollWidth - li.clientWidth }; })()")
        ok("⑤ %s: 曲の一覧が、横にはみ出さない・「▶ 動画」が、画面の中・指で押せる高さ（30px 以上）" % label, r["ovx"] <= 1 and r["liOvx"] <= 1 and r["btnR"] and r["btnH"] >= 30, str(r))
        ch.eval("document.querySelector('#td-songs li[data-yt=\"51CH3dPaWXc\"]').scrollIntoView({ block: 'center' })")
        time.sleep(0.2)
        c = center(ch, "#td-songs li[data-yt=\"51CH3dPaWXc\"] button.yt-play")
        ch.tap(c[0], c[1]); time.sleep(0.5)
        r2 = jeval(ch, "(() => { const f = document.querySelector('#trickdetail iframe'); if (!f) return null; const q = f.getBoundingClientRect(); const b = document.querySelector('.td-body'); return { w: Math.round(q.width), h: Math.round(q.height), right: q.right <= innerWidth + 1, ovx: b.scrollWidth - b.clientWidth, ratio: Math.round(q.width / q.height * 100) / 100 }; })()")
        ok("⑤ %s: 指で押すと、再生画面が出る・画面の中に入る（16:9）・横にはみ出さない" % label, r2 is not None and r2["right"] and r2["ovx"] <= 1 and abs(r2["ratio"] - 1.78) < 0.05, str(r2))
        ok("⑤ %s: 「とじる」「YouTube で開く」が、指で押せる高さ（28px 以上）" % label, ch.eval("[...document.querySelectorAll('.td-ytbar .yt-close, .td-ytbar a')].every((e) => e.getBoundingClientRect().height >= 28)"))
        check("⑤ %s: JS のエラーが、ない" % label, jeval(ch, "window.__errors"), [])


if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    try:
        scenario_pc()
        scenario_phone(390, 844, "スマホ縦")
        scenario_phone(844, 390, "スマホ横")
    finally:
        srv.shutdown()
    print("test_round35_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
