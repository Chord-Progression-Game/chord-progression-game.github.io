#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
遊びの記録を、被験者の端末から Firebase へ自動で送る道（2026-12-03。game/js/net/recorder.js の sink = 'cloud'）と、
Mac で受け取る道具（tools/game_lab/rec_cloud.py）のテスト。Firebase は、にせもの（mock_firebase.py。ルールは rec_cloud.rule_allows で、まねる）。
  ① ルール・組み立て（Python だけ）: 合言葉の検査・同じ中身の上書きだけ許す・読めない・かたまりの名前・重なった行を1つに・時刻の順・ファイル名
  ② 合言葉つきの URL（?rec=1&k=…）: 送り先が Firebase になる・始める前の説明に「Firebase へ自動で送られます」
  ③ 本物のマウスで遊ぶ → 2秒ごとに、かたまり（c000000…）が Firebase に届く・印に「送信ずみ」
  ④ 通信が一時失敗 → 同じかたまりを送り直して、抜けも重なりもない
  ⑤ 終わる → 残りを送りきる・ダウンロードを出さない・「送りました」の知らせ・最後の行は end_rec
  ⑥ Mac で受け取る（rec_cloud.fetch）→ sessions に1ファイル・行の数が、ゲームの記録と同じ・分析の道具が読める・--delete で消える
  ⑦ 合言葉が違う（ルールでことわられる）→ ファイルに切りかえる・終わるとき、ファイルを保存する（説明つき）
  ⑧ 送れないまま閉じる → 手もとに控え → 次に開くと、自動で送る（r…のかたまり）→ 受け取ると、1つの記録にまとまる
  ⑨ スマホ（指）でも、送れる・終わりの知らせが画面に収まる
  ⑩ 自動で受け取る（tools/rec_collect.py の AutoCollector。常駐ブリッジの中で1分ごと）: 新しいかたまりだけ読む・終わった記録は見に行かない・
     名前があとで決まる・分析のレポートを作り直す・状態のファイル・auto off で止まる・鍵がなければ何もしない
  ⑪ 調査の参加者番号の札（seat00000101 = P101 は配りずみ。2026-12-29）: 記録として読まない・ファイルを作らない・--delete でも消さない（消すと、同じ番号をもう一度配ってしまう）
実行:  python3 tools/host_tests/test_recorder_cloud.py
Chrome がなければ、①だけ。
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, drag_piece_to_slot, center, click  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402
import rec_collect  # noqa: E402

KEY = "TestKey123abc"
SECRET = "RECSECRET"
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


def wait(ch, expr, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if ch.eval(expr):
            return True
        time.sleep(0.15)
    return False


def until(fn, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if fn():
            return True
        time.sleep(0.15)
    return False


def load(ch, url):
    ch.open(url)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)


def start_free(ch):
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'title'", timeout=90)
    ch.eval("__app.startStage(__free(), 'free')")
    ch.wait_for("__app.state === 'play'", timeout=30)
    time.sleep(0.5)


def sids(mock, key=KEY):
    t = mock._tree("%s/%s" % (rec_cloud.REC_PATH, key)) or {}
    return t


def make_reader(tmp, mock):
    cfg = os.path.join(tmp, "cloud.json")
    with open(cfg, "w", encoding="utf-8") as f:
        json.dump({"url": mock.url, "path": "chordlines/library", "secret": SECRET}, f)
    return rec_cloud.Reader(cfg, allow_local=True)


def finish(ch, tap=False):
    ch.eval("window.__dl = null; __app.recorder._download = (lines, name) => { window.__dl = { n: lines.length, name }; };")
    x, y = center(ch, '#rec-badge [data-rec="end"]')
    (ch.tap if tap else lambda a, b: click(ch, a, b))(x, y)
    time.sleep(0.4)
    ch.eval("(() => { const f = document.getElementById('rec-survey'); f.querySelector('input[name=why][value=\"3\"]').checked = true; f.querySelector('textarea[name=lost]').value = 'ヒントの意味'; })()")
    x, y = center(ch, '#rec-survey button[type="submit"]')
    (ch.tap if tap else lambda a, b: click(ch, a, b))(x, y)


# ---------------------------------------------------------------- ① Python だけ
def scenario_rules():
    r = rec_cloud.rules_json(KEY)
    c = r["rules"]["chordlines"]["rec"]["$k"]["$sid"]["$c"]
    ok("① ルール: 合言葉が入る・同じ中身の上書きだけ・文字・大きさ・名前の形", ("'%s'" % KEY) in c[".write"] and "data.val() === newData.val()" in c[".write"] and "newData.isString()" in c[".validate"] and "200000" in c[".validate"])
    check("① ルール: ライブラリは、だれでも読める・書けない", r["rules"]["chordlines"]["library"], {".read": True, ".write": False})
    ok("① ルール: 記録には .read がない（だれも読めない）", ".read" not in json.dumps(r["rules"]["chordlines"]["rec"]))
    try:
        rec_cloud.rules_json("a b")
        ok("① 形の悪い合言葉は、ことわる", False)
    except ValueError:
        ok("① 形の悪い合言葉は、ことわる", True)
    P = "chordlines/rec/%s/abcdefghij12/c000000" % KEY
    A = rec_cloud.rule_allows
    check("① 書ける: 新しいかたまり", A(P, None, "x", KEY), True)
    check("① 書ける: 同じ中身の上書き（送り直し）", A(P, "x", "x", KEY), True)
    check("① 書けない: 違う中身の上書き", A(P, "x", "y", KEY), False)
    check("① 書けない: 消す", A(P, "x", None, KEY), False)
    check("① 書けない: 合言葉が違う", A(P.replace(KEY, "OtherKey99"), None, "x", KEY), False)
    check("① 書けない: 文字でない・大きすぎる", [A(P, None, {"a": 1}, KEY), A(P, None, "x" * 200001, KEY)], [False, False])
    check("① 書けない: 番号・かたまりの名前が変", [A("chordlines/rec/%s/ABC/c000000" % KEY, None, "x", KEY), A("chordlines/rec/%s/abcdefghij12/zz" % KEY, None, "x", KEY), A("chordlines/library", None, "x", KEY)], [False, False, False])
    l1 = json.dumps({"t": 5, "e": "board"}, separators=(",", ":"))
    l0 = json.dumps({"t": 0, "e": "session", "sid": "abc", "cohort": "novice", "pid": "B01", "at": "2026-12-03T01:02:03.000Z"}, separators=(",", ":"))
    l2 = json.dumps({"t": 9, "e": "end_rec"}, separators=(",", ":"))
    rows = rec_cloud.assemble({"c000001": l1 + "\n" + l2, "c000000": l0, "rlk0abcd00": l1 + "\n" + l2 + "\n" + l2, "bad": l0, "c000002": "こわれた行\n" + json.dumps({"t": 3})})
    check("① 組み立て: 控えの残り（r…）の重なりは除く・時刻の順・こわれた行と名前の変なかたまりを除く", [d["e"] for _, d in rows], ["session", "board", "end_rec", "end_rec"])
    rows2 = rec_cloud.assemble({"c000000": l1 + "\n" + l1, "c000001": l1})
    check("① 組み立て: ふだんのかたまり（c…）の、同じ内容の行は、別の出来事として残す", len(rows2), 3)
    name = rec_cloud.file_name("abcdefghij12", rows)
    ok("① ファイル名: 日時_種類_呼び名_番号_cloud.jsonl", name.endswith("_novice_B01_abcdefghij12_cloud.jsonl") and len(name.split("_")[0]) == 15, name)


# ---------------------------------------------------------------- ②〜⑥
def scenario_cloud(ch, port, mock, tmp):
    url = "http://127.0.0.1:%d/index.html?rec=1&k=%s&cloud=%s" % (port, KEY, mock.url)
    load(ch, url)
    ok("② 合言葉つき: 送り先が Firebase（cloud）", wait(ch, "__app.recorder.sink === 'cloud'"), ch.eval("__app.recorder.sink"))
    ok("② 始める前の説明に「Firebase へ、自動で送られます」", "Firebase" in ch.eval("document.querySelector('#rec-gate .rec-note').textContent"))
    ch.eval("document.querySelector('#rec-gate .rec-pid').value = 'C01'")
    x, y = center(ch, '#rec-gate [data-cohort="novice"]')
    click(ch, x, y)
    time.sleep(0.3)
    start_free(ch)
    check("② Firebase へ自動で送っているときは、印に「保存」ボタンを出さない（被験者が押して、ダウンロードの確認が出ていた）", ch.eval("document.querySelector('#rec-badge [data-rec=save]').hidden"), True)
    for i, n in enumerate(["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅰ7"]):
        drag_piece_to_slot(ch, n, i)
        time.sleep(0.4)
    sid = ch.eval("__app.recorder.sid")
    ok("③ 2秒ごとに、かたまりが Firebase に届く（c000000…）", until(lambda: "c000000" in (sids(mock).get(sid) or {})), str(list(sids(mock).keys())))
    ok("③ 印に「送信ずみ」", wait(ch, "document.querySelector('#rec-badge .sv').textContent.includes('送信ずみ')"), ch.eval("document.querySelector('#rec-badge .sv').textContent"))
    ok("③ 鍵なしの書きこみは、ルールの範囲だけ（ことわられた数 0）", mock.rejected == 0, str(mock.rejected))
    # ④ 一時的な失敗 → 送り直し
    mock.fail_puts = 2
    drag_piece_to_slot(ch, "Ⅴ7", 4)
    ok("④ 失敗中は、印が「送れていない」になる", wait(ch, "document.querySelector('#rec-badge .sv').textContent.includes('送れていない')", 8), ch.eval("document.querySelector('#rec-badge .sv').textContent"))
    ok("④ つながったら、追いつく（送れていない 0）", wait(ch, "__app.recorder._undelivered() === 0 && !__app.recorder.inflight", 15))
    # 同じかたまりの送り直しは、ルールで許される・違う中身は、ことわられる（ページから、本物の fetch で）
    same = ch.eval("(async () => { const s = __app.recorder.sid, base = __app.recorder.cloud.base; const v = %s; const a = await fetch(base + '/' + s + '/c000000.json', { method: 'PUT', body: JSON.stringify(v) }); const b = await fetch(base + '/' + s + '/c000000.json', { method: 'PUT', body: JSON.stringify('違う中身') }); return [a.status, b.status].join(','); })()" % json.dumps((sids(mock).get(sid) or {}).get("c000000", "")))
    check("④ 同じ中身の送り直しは 200・違う中身は 401", same, "200,401")
    # ⑤ 終わる
    finish(ch)
    ok("⑤ 終わると、残りを送りきって、記録が終わる", wait(ch, "__app.recorder.ended === true", 15))
    check("⑤ ダウンロードを出さない", ch.eval("window.__dl"), None)
    ok("⑤ 知らせ: 送りました", "送りました" in (ch.eval("(document.getElementById('rec-done') || {}).textContent || ''") or ""))
    ok("⑤ 印: 記録は終わりました（送りました）", "送りました" in ch.eval("document.querySelector('#rec-badge .sv').textContent"))
    check("⑤ 手もとの控えは、残さない", ch.eval("localStorage.getItem('chordlines.rec.pending')"), None)
    n_all = ch.eval("__app.recorder.all.length")
    # ⑥ 受け取る
    reader = make_reader(tmp, mock)
    out = os.path.join(tmp, "sessions")
    paths = rec_cloud.fetch(reader, out, log=lambda *a: None)
    mine = [p for p in paths if sid in os.path.basename(p)]
    check("⑥ 受け取ると、この記録が1ファイル（_novice_C01_…_cloud.jsonl）", [len(mine), bool(mine) and "_novice_C01_" in os.path.basename(mine[0])], [1, True])
    lines = [json.loads(x) for x in open(mine[0], encoding="utf-8").read().splitlines()] if mine else []
    all_lines = jeval(ch, "__app.recorder.all")
    got_s = [json.dumps(d, sort_keys=True, ensure_ascii=False) for d in lines]
    miss = [x for x in (json.dumps(d, sort_keys=True, ensure_ascii=False) for d in all_lines) if x not in got_s]
    ok("⑥ 行の数が、ゲームの記録と同じ（抜けも重なりもない）", len(lines) == n_all and not miss, "got %d want %d missing %s" % (len(lines), n_all, miss[:4]))
    check("⑥ 先頭は session・最後は end_rec", [lines[0]["e"] if lines else None, lines[-1]["e"] if lines else None], ["session", "end_rec"])
    check("⑥ 置いた駒（ⅣM7・Ⅲ7・Ⅵm7・Ⅰ7・Ⅴ7）", [d["id"] for d in lines if d["e"] == "board" and d.get("src") == "player"], ["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅰ7", "Ⅴ7"])
    ok("⑥ 先頭に、送り先（sink）と合言葉つきの印（合言葉そのものは入れない）", lines and lines[0].get("keyed") == 1 and KEY not in json.dumps(lines[0]), str(lines[:1]))
    ok("⑥ 質問の答えも届く", any(d["e"] == "survey" and d.get("lost") == "ヒントの意味" for d in lines))
    paths2 = rec_cloud.fetch(reader, out, log=lambda *a: None)
    check("⑥ もう一度受け取っても、ファイルは増えない", len([f for f in os.listdir(out) if f.endswith(".jsonl")]), len(paths2))
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "game_lab", "analyze_sessions.py"), mine[0]], capture_output=True, text=True, timeout=60) if mine else None
    ok("⑥ 分析の道具が読める（初心者 C01・丸サ進行）", r is not None and r.returncode == 0 and "初心者 C01" in r.stdout and "maru_sa" in r.stdout, (r.stdout[:600] + r.stderr[-300:]) if r else "")
    rec_cloud.fetch(reader, out, delete=True, log=lambda *a: None)
    check("⑥ --delete: Firebase から消える", sids(mock).get(sid), None)
    check("ページのエラー（Firebase へ送る記録）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")


# ---------------------------------------------------------------- ⑦ 合言葉が違う
def scenario_wrong_key(ch, port, mock):
    load(ch, "http://127.0.0.1:%d/index.html?rec=expert&pid=W01&k=WrongKey999&cloud=%s" % (port, mock.url))
    ok("⑦ 合言葉が違っても、まずは Firebase に送ろうとする", wait(ch, "__app.recorder.sink === 'cloud'"))
    start_free(ch)
    drag_piece_to_slot(ch, "Ⅰ", 0)
    ok("⑦ 3回ことわられると、ファイルに切りかえる（印: メモリ）", wait(ch, "__app.recorder.sink === 'file' && document.querySelector('#rec-badge .sv').textContent.includes('メモリ')", 14), ch.eval("__app.recorder.sink"))
    ok("⑦ にせの Firebase が、ことわった", mock.rejected >= 3, str(mock.rejected))
    check("⑦ ファイルに切りかわったら、「保存」ボタンが出る", ch.eval("document.querySelector('#rec-badge [data-rec=save]').hidden"), False)
    check("⑦ 何も書かれていない", mock._tree("%s/WrongKey999" % rec_cloud.REC_PATH), None)
    ch.eval("window.__dl = null; __app.recorder._download = (lines, name) => { window.__dl = { n: lines.length, name }; };")
    x, y = center(ch, '#rec-badge [data-rec="end"]')
    click(ch, x, y)
    time.sleep(0.4)
    check("⑦ 質問に「保存しないと、分析できません」・ボタンは「ファイルに保存する」", jeval(ch, "[!!document.querySelector('#rec-survey .rs-note'), document.querySelector('#rec-survey button[type=submit]').textContent]"), [True, "記録を終わって、ファイルに保存する"])
    x, y = center(ch, '#rec-survey button[type="submit"]')
    click(ch, x, y)
    ok("⑦ 終わると、ファイルに保存する（全部の行）", wait(ch, "window.__dl && window.__dl.n > 5", 8), ch.eval("JSON.stringify(window.__dl)"))
    ok("⑦ 知らせ: ファイルを、開発者に渡す", "開発者に渡して" in (ch.eval("(document.getElementById('rec-done') || {}).textContent || ''") or ""))
    lines = jeval(ch, "__app.recorder.lines()")
    ok("⑦ 記録に、送り先の切りかえ（sink: cloud → file）", any(d["e"] == "sink" and d.get("to") == "file" and d.get("why") == "cloud-denied" for d in lines))
    ch.eval("localStorage.removeItem('chordlines.rec.pending')")


# ---------------------------------------------------------------- ⑧ 送れないまま閉じる → 次に開くと送る
def scenario_recover(ch, port, mock, tmp):
    url = "http://127.0.0.1:%d/index.html?rec=novice&pid=P01&k=%s&cloud=%s" % (port, KEY, mock.url)
    load(ch, url)
    wait(ch, "__app.recorder.sink === 'cloud'")
    mock.fail_puts = 100000
    start_free(ch)
    for i, n in enumerate(["Ⅰ", "Ⅳ"]):
        drag_piece_to_slot(ch, n, i)
        time.sleep(0.3)
    time.sleep(2.5)
    sid = ch.eval("__app.recorder.sid")
    ch.eval("dispatchEvent(new Event('pagehide'))")
    p = jeval(ch, "JSON.parse(localStorage.getItem('chordlines.rec.pending'))")
    ok("⑧ 送れないまま閉じる: 手もとに、送れていない行の控え（合言葉・番号つき）", p and p.get("cloud", {}).get("sid") == sid and p["cloud"].get("key") == KEY and len(p["lines"]) > 5, str(p)[:200])
    n_pend = len(p["lines"]) if p else 0
    check("⑧ この間、Firebase には、何も届いていない", sids(mock).get(sid), None)
    ch.eval("location.href = 'about:blank'")            # 送れないまま、ページを離れる（離れる瞬間の送りも、失敗させる）
    time.sleep(1.0)
    mock.fail_puts = 0
    load(ch, url)
    ok("⑧ 次に開くと、控えを自動で送る", wait(ch, "__app.recorder.recovered > 0", 12), ch.eval("__app.recorder.recovered"))
    check("⑧ 控えの行を全部送った・控えは消える", [ch.eval("__app.recorder.recovered") >= n_pend, ch.eval("localStorage.getItem('chordlines.rec.pending')")], [True, None])
    got = sids(mock).get(sid) or {}
    ok("⑧ 前の記録の番号に、r…のかたまりで届く", got and all(k.startswith("r") for k in got), str(list(got.keys())))
    reader = make_reader(tmp, mock)
    out = os.path.join(tmp, "sessions_recover")
    paths = [x for x in rec_cloud.fetch(reader, out, log=lambda *a: None) if sid in os.path.basename(x)]
    lines = [json.loads(x) for x in open(paths[0], encoding="utf-8").read().splitlines()] if paths else []
    check("⑧ 受け取ると、前の記録が1つにまとまる（session から・置いた駒 Ⅰ・Ⅳ）", [lines[0]["e"] if lines else None, [d["id"] for d in lines if d["e"] == "board" and d.get("src") == "player"]], ["session", ["Ⅰ", "Ⅳ"]])
    ch.eval("localStorage.removeItem('chordlines.rec.pending')")


# ---------------------------------------------------------------- ⑨ スマホ
def scenario_phone(ch, port, mock):
    load(ch, "http://127.0.0.1:%d/index.html?rec=novice&pid=T05&k=%s&cloud=%s" % (port, KEY, mock.url))
    wait(ch, "__app.recorder.sink === 'cloud'")
    start_free(ch)
    x, y = center(ch, ".pc")
    ch.tap(x, y)
    time.sleep(0.4)
    ch.eval("__app.game.place(0, __app.table.byName('Ⅰ').id)")
    sid = ch.eval("__app.recorder.sid")
    ok("⑨ スマホ: Firebase に届く", until(lambda: bool(sids(mock).get(sid))))
    finish(ch, tap=True)
    ok("⑨ スマホ: 指で終われる・送りきる", wait(ch, "__app.recorder.ended === true && __app.recorder._undelivered() === 0", 15))
    r = jeval(ch, "(() => { const e = document.getElementById('rec-done'); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left >= 0, b.right <= innerWidth, b.bottom <= innerHeight, b.top >= 0]; })()")
    check("⑨ スマホ: 終わりの知らせが、画面に収まる", r, [True, True, True, True])
    check("⑨ スマホ: ダウンロードを出さない", ch.eval("window.__dl"), None)
    check("ページのエラー（スマホ）", ch.eval("JSON.stringify(window.__errors || [])"), "[]")



# ---------------------------------------------------------------- ⑩ 自動で受け取る
def scenario_auto(tmp):
    mock = MockFirebase(secret=SECRET)
    try:
        cfg = os.path.join(tmp, "auto_cloud.json")
        with open(cfg, "w", encoding="utf-8") as f:
            json.dump({"url": mock.url, "path": "chordlines/library", "secret": SECRET}, f)
        recp = os.path.join(tmp, "auto_rec.json")
        rec_collect.save_rec_config({"key": KEY}, recp)
        out = os.path.join(tmp, "auto_sessions")
        logs = []
        ac = rec_collect.AutoCollector(out, config_path=cfg, rec_config_path=recp, allow_local=True, log=logs.append)
        base = "%s/%s/abcdefghij12" % (rec_cloud.REC_PATH, KEY)
        L = lambda d: json.dumps(d, ensure_ascii=False)  # noqa: E731
        mock.set_value(base + "/c000001", L({"t": 50, "e": "board", "slot": 0, "id": "Ⅰ", "prev": None, "src": "player"}))
        r1 = ac.run_once()
        files = sorted(f for f in os.listdir(out) if f.endswith(".jsonl"))
        check("⑩ 先頭の行がまだでも、受け取る（名前は仮）", [len(r1["written"]), files], [1, ["00000000-000000_x_p_abcdefghij12_cloud.jsonl"]])
        mock.set_value(base + "/c000000", L({"t": 0, "e": "session", "cohort": "novice", "pid": "A01", "at": "2026-12-03T01:00:00Z"}))
        mock.gets.clear()
        ac.run_once()
        files = sorted(f for f in os.listdir(out) if f.endswith(".jsonl"))
        ok("⑩ 先頭の行が届いたら、名前が決まる（仮の名前のファイルは消える）", len(files) == 1 and "_novice_A01_abcdefghij12_cloud.jsonl" in files[0], str(files))
        got_chunks = [p for p, sh in mock.gets if not sh and p.count("/") == 4]
        check("⑩ 新しいかたまりだけ読む（c000000 だけ。c000001 は読み直さない）", got_chunks, [base + "/c000000"])
        ok("⑩ 新しい記録が来たら、分析のレポートを作り直す", os.path.exists(os.path.join(out, "report.md")) and "初心者 A01" in open(os.path.join(out, "report.md"), encoding="utf-8").read())
        st = json.load(open(os.path.join(out, ".cloud", "status.json"), encoding="utf-8"))
        ok("⑩ 状態のファイル（最後に受け取った時刻・エラーなし）", st.get("last_ok") and not st.get("last_error"), str(st))
        mock.gets.clear()
        r = ac.run_once()
        check("⑩ 何も変わっていなければ、何も書かない・かたまりを読まない", [r["written"], [p for p, sh in mock.gets if not sh]], [[], []])
        mock.set_value(base + "/c000002", L({"t": 90, "e": "end_rec", "n": 3}))
        ac.run_once()
        lines = [json.loads(x) for x in open(os.path.join(out, files[0]), encoding="utf-8").read().splitlines()]
        check("⑩ 続きが届くと、ファイルに足される（session・board・end_rec）", [d["e"] for d in lines], ["session", "board", "end_rec"])
        mock.gets.clear()
        ac.run_once()
        check("⑩ 終わった記録（end_rec）は、もう見に行かない（その記録のかたまりの一覧も読まない）", [p for p, sh in mock.gets if p.startswith(base)], [])
        ok("⑩ 受け取ったことを、ブリッジのログに書く（ファイル名と行の数）", any("受け取りました" in x and "A01" in x for x in logs), str(logs[-3:]))
        rec_collect.save_rec_config({"key": KEY, "auto": False}, recp)
        check("⑩ auto off: 何もしない", [ac.enabled(), ac.run_once()], [False, None])
        ac2 = rec_collect.AutoCollector(os.path.join(tmp, "auto2"), config_path=os.path.join(tmp, "nothing.json"), rec_config_path=os.path.join(tmp, "nothing_rec.json"), allow_local=True, log=logs.append)
        check("⑩ 鍵がなければ、何もしない（Firebase に行かない）", [ac2.enabled(), ac2.run_once(), os.path.exists(os.path.join(tmp, "auto2"))], [False, None, False])
        rec_collect.save_rec_config({"key": KEY}, recp)
        mock.stop()
        ac.reader = None
        r = ac.run_once()
        ok("⑩ Firebase につながらないとき: 止まらずに、エラーを状態に残す", r is None and ac.last_error, ac.last_error)
        ac.start(); time.sleep(0.3); ac.stop()
        ok("⑩ 動かす・止める（スレッド）", True)
    finally:
        try:
            mock.stop()
        except Exception:  # noqa: BLE001
            pass

# ---------------------------------------------------------------- ⑪ 調査の参加者番号の札
def scenario_seats(tmp):
    mock = MockFirebase(secret=SECRET)
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    try:
        base = "%s/%s" % (rec_cloud.REC_PATH, KEY)
        A = rec_cloud.rule_allows
        P = base + "/seat00000101/c000000"
        check("⑪ ルール: 番号の札は、新しく書ける・先に取った人がいれば書けない・消せない", [A(P, None, "abcdefghij12", KEY), A(P, "abcdefghij12", "zzzzzzzzzz99", KEY), A(P, "abcdefghij12", None, KEY)], [True, False, False])
        L = lambda d: json.dumps(d, ensure_ascii=False)  # noqa: E731
        mock.set_value(P, "abcdefghij12")
        mock.set_value(base + "/seat00000102/c000000", "abcdefghij13")
        mock.set_value(base + "/abcdefghij12/c000000", L({"t": 0, "e": "session", "cohort": "study", "study": "main", "pid": "P101", "at": "2026-12-30T01:00:00Z"}) + "\n" + L({"t": 9, "e": "end_rec"}))
        reader = make_reader(tmp, mock)
        out = os.path.join(tmp, "seat_sessions")
        logs = []
        rec_cloud.fetch(reader, out, delete=True, log=logs.append)
        check("⑪ 受け取る: 記録は1ファイル（札は、ファイルにしない）", [f for f in sorted(os.listdir(out)) if f.endswith(".jsonl")], ["%s_study_P101_abcdefghij12_cloud.jsonl" % time.strftime("%Y%m%d-%H%M%S", time.localtime(1798592400))])
        check("⑪ --delete: 記録は消える・札は残る（同じ番号を、もう一度配らない）", [mock._tree(base + "/abcdefghij12"), mock.value(P), mock.value(base + "/seat00000102/c000000")], [None, "abcdefghij12", "abcdefghij13"])
    finally:
        mock.stop()


def main():
    scenario_rules()
    tmp0 = tempfile.mkdtemp()
    try:
        scenario_auto(tmp0)
        scenario_seats(tmp0)
    finally:
        shutil.rmtree(tmp0, ignore_errors=True)
    if not chrome_available():
        print("test_recorder_cloud: Chrome がないので、①だけ。checks=%d fails=%d" % (checks, fails))
        return 1 if fails else 0
    tmp = tempfile.mkdtemp()
    mock = MockFirebase(secret=SECRET)
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    srv, port = serve()
    try:
        with ChromeSession(width=1280, height=720) as ch:
            scenario_cloud(ch, port, mock, tmp)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_wrong_key(ch, port, mock)
        with ChromeSession(width=1280, height=720) as ch:
            scenario_recover(ch, port, mock, tmp)
        with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
            scenario_phone(ch, port, mock)
    finally:
        srv.shutdown(); mock.stop()
        shutil.rmtree(tmp, ignore_errors=True)
    print("test_recorder_cloud: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
