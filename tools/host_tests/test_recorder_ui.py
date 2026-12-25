#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
遊びの記録（開発用。URL に ?rec=... を付けたときだけ動く）の画面のテスト。本物の Chrome で、本物のマウス・指の操作で確かめる。
  ① ふだん（?rec なし）は、何も足さない（印・選ぶ画面・記録）
  ② ?rec=1: 始める前に、初心者か経験者かを選ぶまで、始められない（Enter でも）。選ぶと、記録が始まる
  ③ ブリッジから開いたとき（本物の道すじ）: 駒を置く・ヒント・使い方・技・点が、ブリッジのファイル（JSONL）に、時刻つきで残る
  ④ 名前・入力した文字は残らない（キーは「入力中」だけ）。参加者の呼び名は、観察する人が付けたものだけ
  ⑤ 終わりの質問: 答えが残る・そのあとは記録しない・ファイルに書き出す
  ⑥ ブリッジがないとき（公開ページ）: メモリに持つ・「保存」でファイルに書き出す・保存しないまま閉じたら、次に開いたとき、保存を勧める
  ⑦ スマホ（指）でも、動く
  ⑧ 記録の分析（tools/game_lab/analyze_sessions.py）が、この記録を読める
実行:  python3 tools/host_tests/test_recorder_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, drag_piece_to_slot, center, click  # noqa: E402
import rhythm_server  # noqa: E402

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


def load(ch, url, audio=False):
    ch.open(url)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)


def start_game(ch):
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)


def read_jsonl(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(x) for x in f.read().splitlines() if x.strip()]


def bridge_url(port, query):
    return "http://127.0.0.1:%d/game/index.html?%s" % (port, query)


def scenario_off(ch, port):
    load(ch, "http://127.0.0.1:%d/index.html" % port)
    check("① ふだんは、記録しない（recorder なし・印なし・選ぶ画面なし）", jeval(ch, "[__app.recorder, !!document.getElementById('rec-badge'), !!document.getElementById('rec-gate'), document.body.classList.contains('rec-on'), document.body.classList.contains('rec-wait')]"), [None, False, False, False, False])
    start_game(ch)
    check("① ふだんは、そのまま始められる", ch.eval("__app.state"), "title")


def scenario_bridge(ch, port, sessions):
    load(ch, bridge_url(port, "rec=1"))
    check("② ?rec=1: 選ぶ画面が出て、「始める」は隠れている・記録はまだ始まっていない", jeval(ch, "[!!document.getElementById('rec-gate'), getComputedStyle(document.getElementById('btn-start')).display, __app.recorder.ready, document.body.classList.contains('rec-wait')]"), [True, "none", False, True])
    ch.key("Enter")
    time.sleep(0.4)
    check("② 選ぶまで、Enter でも始まらない", ch.eval("__app.state"), "splash")
    ch.eval("document.querySelector('#rec-gate .rec-pid').value = 'B01'")
    x, y = center(ch, '#rec-gate [data-cohort="novice"]')
    click(ch, x, y)
    time.sleep(0.4)
    check("② 初心者を選ぶと、記録が始まる（印が出る・選ぶ画面が消える・「始める」が出る）", jeval(ch, "[__app.recorder.ready, __app.recorder.cohort, __app.recorder.pid, !!document.getElementById('rec-badge'), !!document.getElementById('rec-gate'), getComputedStyle(document.getElementById('btn-start')).display !== 'none']"), [True, "novice", "B01", True, False, True])
    ok("② 印に、種類と呼び名が出る", "初心者 B01" in ch.eval("document.getElementById('rec-badge').textContent"))
    start_game(ch)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.5)
    # 駒を、本物のマウスで置く（ⅣM7 → Ⅲ7 → Ⅵm7 → Ⅰ7 = 丸サ進行）
    for i, n in enumerate(["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅰ7"]):
        drag_piece_to_slot(ch, n, i)
        time.sleep(0.5)
    # ヒント: ボタンを押す
    x, y = center(ch, "#btn-hint")
    click(ch, x, y)
    time.sleep(0.4)
    ch.key("?")
    time.sleep(0.5)
    ch.key("Escape")
    time.sleep(0.5)
    # 入力中の文字は、残らない: 質問の欄に打つ前に、別の入力欄（ガイドなど）はないので、記録の質問を開いて確かめる
    time.sleep(2.6)
    path = os.path.join(sessions, [f for f in os.listdir(sessions) if f.endswith(".jsonl")][0])
    lines = read_jsonl(path)
    by = {}
    for d in lines:
        by.setdefault(d["e"], []).append(d)
    head = by["session"][0]
    check("③ 記録の先頭: 種類・呼び名・画面の大きさ・タッチなし", [head["cohort"], head["pid"], head["w"], head["h"], head["touch"], head["v"]], ["novice", "B01", 1280, 720, False, 1])
    check("③ ファイル名に、種類・呼び名", [("_novice_B01_" in os.path.basename(path)), os.path.basename(path).endswith(".jsonl")], [True, True])
    boards = [d for d in by.get("board", []) if d.get("src") == "player"]
    check("③ 駒を置いた記録: 4つ（ⅣM7・Ⅲ7・Ⅵm7・Ⅰ7）", [d["id"] for d in boards], ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅰ7"])
    check("③ 置いたマス・置く前（なし）", [[d["slot"], d["prev"]] for d in boards], [[0, None], [1, None], [2, None], [3, None]])
    downs = by.get("down", [])
    ok("③ 下の駒を押した（down の対象に .pc）・場所（0〜1 の割合）", any(".pc" in (d.get("el") or "") for d in downs) and all(0 <= d["x"] <= 1 and 0 <= d["y"] <= 1 for d in downs))
    ok("③ ドラッグの途中も、間引いて残る", len(by.get("drag", [])) >= 4)
    sc = by.get("score", [])
    ok("③ 点の記録: 合計・変化・内訳・技（丸サ進行を含む）", sc and sc[-1]["n"] > 0 and any(i[0] == "maru_sa" for i in sc[-1]["inst"]) and sc[-1]["d"] != 0 and len(sc[-1]["s"]) == 6, str(sc[-1:] if sc else None))
    ok("③ 技が決まった記録（丸サ進行）", any(d.get("k") == "maru_sa" for d in by.get("trick", [])))
    ok("③ ヒントを押した（btn-hint）・ヒントの内容", any("btn-hint" in (d.get("el") or "") for d in downs) and any("a" in d for d in by.get("hints", [])))
    states = by.get("st", [])
    ok("③ 画面の変化: タイトル → 遊ぶ画面（state）・使い方の画面（overlay か state）", any(d.get("state") == "play" for d in states) and any(d.get("state") == "howto" or d.get("overlay") == "howto" for d in states), str([d for d in states][:12]))
    ok("③ キー（? と Escape）", {"?", "Escape"} <= {d.get("k") for d in by.get("key", [])})
    ok("③ 時刻（t）が、増えていく順", all(lines[i]["t"] <= lines[i + 1]["t"] for i in range(len(lines) - 1)))
    check("③ 印: ブリッジに保存", "ブリッジに保存" in ch.eval("document.querySelector('#rec-badge .sv').textContent"), True)
    # ⑤ 質問（入力中の文字は、キーとしては残さない）
    ch.eval("window.__dl = null; __app.recorder._download = (lines, name) => { window.__dl = { n: lines.length, name }; };")
    x, y = center(ch, '#rec-badge [data-rec="end"]')
    click(ch, x, y)
    time.sleep(0.4)
    ok("⑤ 質問が出る", ch.eval("!!document.getElementById('rec-survey')"))
    ch.eval("(() => { const t = document.querySelector('#rec-survey textarea[name=lost]'); t.focus(); t.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })); })()")
    ch.eval("(() => { const f = document.getElementById('rec-survey'); f.querySelector('input[name=why][value=\"4\"]').checked = true; f.querySelector('input[name=fun][value=\"5\"]').checked = true; f.querySelector('textarea[name=lost]').value = '点が上がった理由が、分かりにくかった'; f.querySelector('textarea[name=note]').value = '3分ごろ、手が止まった'; })()")
    x, y = center(ch, '#rec-survey button[type="submit"]')
    click(ch, x, y)
    time.sleep(2.8)
    lines = read_jsonl(path)
    by = {}
    for d in lines:
        by.setdefault(d["e"], []).append(d)
    check("⑤ 質問の答えが残る（点の理由 4・楽しさ 5・迷ったところ・観察メモ）", [[d["why"], d["fun"], d["lost"], d["note"]] for d in by.get("survey", [])], [[4, 5, "点が上がった理由が、分かりにくかった", "3分ごろ、手が止まった"]])
    check("⑤ 記録を終えた印（end_rec）が、最後", lines[-1]["e"], "end_rec")
    keys = by.get("key", [])
    ok("④ 入力中のキーは、文字を残さない（typing だけ）", any(d.get("typing") == 1 and "k" not in d for d in keys), str(keys[-3:]))
    ok("④ 記録のどこにも、打った文字（a）が、キーとして入っていない", not any(d.get("k") == "a" for d in keys))
    check("⑤ ブリッジに全部とどいたので、ファイルには書き出さない（ダウンロードを出さない）", ch.eval("window.__dl"), None)
    ok("⑤ 終わりの知らせ: このパソコンに保存した", "このパソコンに保存しました" in (ch.eval("(document.getElementById('rec-done') || {}).textContent || ''") or ""))
    n0 = len(lines)
    ch.eval("__app.game.place(5, __app.table.byName('Ⅴ7').id)")
    time.sleep(2.6)
    check("⑤ 終わった後は、記録しない", len(read_jsonl(path)), n0)
    check("⑤ 印: 記録は終わりました", "記録は終わりました" in ch.eval("document.querySelector('#rec-badge .sv').textContent"), True)
    check("ページのエラー（ブリッジから開いた記録つき）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")
    return path


def scenario_url_cohort(ch, port, label):
    load(ch, "http://127.0.0.1:%d/index.html?rec=expert&pid=E07" % port)
    check(label + " ⑥ ?rec=expert&pid=E07: 選ぶ画面なしで、すぐ始まる", jeval(ch, "[__app.recorder.ready, __app.recorder.cohort, __app.recorder.pid, !!document.getElementById('rec-gate')]"), [True, "expert", "E07", False])
    start_game(ch)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    for i, n in enumerate(["Ⅰ", "Ⅳ"]):
        drag_piece_to_slot(ch, n, i)
        time.sleep(0.4)
    # 出来事の中身に t・e があっても、時刻と出来事の名前は上書きされない（2026-12-26: 「始める音」の音名が時刻の欄に入り、分析が止まった）
    r = jeval(ch, "(() => { const R = __app.recorder, n = R.all.length; R.log('zz_probe', { t: 'C4', e: 'x', note: 'C4' }); const l = R.all[n]; return [typeof l.t, l.e, l.note]; })()")
    check(label + " ⑥ 記録の時刻と名前は、中身で上書きされない", r, ["number", "zz_probe", "C4"])
    time.sleep(9.5)                      # ブリッジがない: 2秒ごとに送ろうとして、4回失敗 → メモリだけにする
    check(label + " ⑥ ブリッジなし: メモリに持つ（印にそう出る）", [jeval(ch, "__app.recorder.noBridge"), "メモリ" in ch.eval("document.querySelector('#rec-badge .sv').textContent")], [True, True])
    ch.eval("window.__dl = null; __app.recorder._download = (lines, name) => { window.__dl = { n: lines.length, name }; };")
    x, y = center(ch, '#rec-badge [data-rec="save"]')
    click(ch, x, y)
    time.sleep(0.3)
    r = jeval(ch, "window.__dl")
    ok(label + " ⑥ 「保存」で、ファイルに書き出す（全部の行・名前に種類と呼び名）", r and r["n"] > 8 and "expert-E07" in r["name"], str(r))
    # 保存しないまま閉じたら、次に開いたとき、保存を勧める
    ch.eval("__app.recorder._clearPending(); __app.recorder.delivered = 0; dispatchEvent(new Event('pagehide'))")
    check(label + " ⑥ 保存しないまま閉じる: 手もとに残る（localStorage）", ch.eval("!!localStorage.getItem('chordlines.rec.pending')"), True)
    load(ch, "http://127.0.0.1:%d/index.html?rec=1" % port)
    check(label + " ⑥ 次に開くと、「前の記録が、保存されないまま残っています」", jeval(ch, "[!!document.querySelector('#rec-gate .rec-pend'), (document.querySelector('#rec-gate .rec-pend') || {}).textContent || '']")[0], True)
    ch.eval("localStorage.removeItem('chordlines.rec.pending')")


def scenario_phone(ch, port, label):
    load(ch, "http://127.0.0.1:%d/index.html?rec=novice&pid=T02" % port)
    start_game(ch)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.6)
    x, y = center(ch, ".pc")
    ch.touch_event("touchStart", [(x, y)])
    ch.touch_event("touchEnd", [])
    time.sleep(0.5)
    ch.touch_event("touchStart", [(150, 300)])
    ch.touch_event("touchEnd", [])
    time.sleep(0.4)
    lines = jeval(ch, "__app.recorder.lines()")
    head = [d for d in lines if d["e"] == "session"][0]
    check(label + " ⑦ スマホ: タッチ・画面の大きさが、先頭に残る", [head["touch"], head["w"], head["h"]], [True, 390, 844])
    ok(label + " ⑦ 指で押した記録（pt = touch）", any(d["e"] == "down" and d.get("pt") == "touch" for d in lines), str([d for d in lines if d["e"] == "down"][:3]))
    check(label + " ページのエラー", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


def scenario_analyze(path):
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "game_lab", "analyze_sessions.py"), path], capture_output=True, text=True, timeout=60)
    ok("⑧ 分析の道具が、記録を読める（終了コード 0）", r.returncode == 0, r.stderr[-300:])
    out = r.stdout
    ok("⑧ 分析: 初心者 B01・種類ごとのまとめ・最初の駒まで・技（maru_sa）・質問の答え", all(s in out for s in ["初心者 B01", "種類ごとのまとめ", "最初の駒を置くまで", "maru_sa", "点の理由は分かった **4**", "点が上がった理由が、分かりにくかった"]), out[:1500])
    ok("⑧ 分析: 駒の操作（置く 4）", "置く 4" in out, out[:1500])
    # 記録のないフォルダ・壊れた行
    d = tempfile.mkdtemp()
    try:
        with open(os.path.join(d, "x.jsonl"), "w", encoding="utf-8") as f:
            f.write('{"t":0,"e":"session","cohort":"novice","pid":"Z"}\n壊れた行\n{"t":10,"e":"board","slot":0,"id":"Ⅰ","prev":null,"src":"player"}\n')
        r2 = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "game_lab", "analyze_sessions.py"), d], capture_output=True, text=True, timeout=60)
        ok("⑧ 壊れた行があっても、読める", r2.returncode == 0 and "初心者 Z" in r2.stdout, r2.stderr[-300:])
        r3 = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "game_lab", "analyze_sessions.py"), tempfile.mkdtemp()], capture_output=True, text=True, timeout=60)
        ok("⑧ 記録がないフォルダ: 見つからないと伝える", r3.returncode == 1 and "見つかりません" in r3.stdout)
    finally:
        shutil.rmtree(d, ignore_errors=True)


def main():
    if not chrome_available():
        print("test_recorder_ui: Chrome がないので省略")
        return 0
    tmp = tempfile.mkdtemp()
    sessions = os.path.join(tmp, "sessions")
    srv, port = serve()
    bridge = rhythm_server.make_server(0, lambda lines: None, telemetry=rhythm_server.SessionLog(sessions))
    bport = bridge.server_address[1]
    threading.Thread(target=bridge.serve_forever, daemon=True).start()
    try:
        with ChromeSession(width=1280, height=720) as ch:
            scenario_off(ch, port)
        with ChromeSession(width=1280, height=720) as ch:
            path = scenario_bridge(ch, bport, sessions)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_url_cohort(ch, port, "PC")
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_phone(ch, port, "スマホ縦")
        scenario_analyze(path)
    finally:
        srv.shutdown(); bridge.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
    print("test_recorder_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
