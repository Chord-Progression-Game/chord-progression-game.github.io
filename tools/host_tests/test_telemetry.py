#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
遊びの記録（開発用）を受ける、ブリッジのサーバー側（rhythm_server.SessionLog・/api/telemetry）のテスト。
  ・書く場所・ファイル名・追記・別々の遊びは別ファイル・行の中身（日本語）
  ・安全: ホスト名の確認・JSON 以外は受けない・大きすぎる送りは断る・参加者の種類・パス（../）をファイル名に入れられない・1行の大きさの上限
実行:  python3 tools/host_tests/test_telemetry.py
"""
import http.client
import json
import os
import shutil
import sys
import tempfile
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "tools"))
import rhythm_server  # noqa: E402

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


def req(port, method, path, body=None, headers=None, host=None, raw=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    h = {"Host": host or ("127.0.0.1:%d" % port)}
    h.update(headers or {})
    data = raw if raw is not None else (json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None)
    if data is not None:
        h.setdefault("Content-Type", "application/json")
        h["Content-Length"] = str(len(data))
    try:
        c.request(method, path, body=data, headers=h)
    except (BrokenPipeError, ConnectionResetError):      # 大きすぎる中身を、サーバーが読まずに断った（送り終わる前に閉じられた）。返事は届いているので、そのまま読む
        pass
    r = c.getresponse()
    txt = r.read().decode("utf-8")
    c.close()
    try:
        return r.status, json.loads(txt)
    except ValueError:
        return r.status, txt


def main():
    tmp = tempfile.mkdtemp()
    sessions = os.path.join(tmp, "sessions")
    try:
        log = rhythm_server.SessionLog(sessions)
        srv = rhythm_server.make_server(0, lambda lines: None, telemetry=log, game_dir=None)
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()

        st, j = req(port, "GET", "/api/telemetry")
        check("受け口がある: GET /api/telemetry", [st, j["ok"], j["files"], j["dir"] == sessions], [200, True, 0, True])

        lines = [{"t": 0, "e": "session", "sid": "abcdef123456", "cohort": "novice", "pid": "B01"}, {"t": 120, "e": "board", "slot": 0, "id": "ⅣM7", "src": "player"}]
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "novice", "pid": "B01", "lines": lines})
        check("1回目の送り: 2行が書かれる", [st, j["ok"], j["written"]], [200, True, 2])
        files = os.listdir(sessions)
        check("1ファイルできる（日時_種類_呼び名_番号.jsonl）", [len(files), files[0].endswith("_novice_B01_abcdef123456.jsonl")], [1, True])
        mode = oct(os.stat(sessions).st_mode & 0o777)
        ok("保存先のフォルダは、本人だけ（700）", mode == "0o700", mode)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "novice", "pid": "B01", "lines": [{"t": 300, "e": "score", "n": 420}]})
        check("2回目の送り: 同じファイルに追記される", [len(os.listdir(sessions)), j["written"]], [1, 1])
        body = open(os.path.join(sessions, files[0]), encoding="utf-8").read().splitlines()
        check("ファイルの中身: 3行・日本語が、そのまま", [len(body), json.loads(body[1])["id"], json.loads(body[2])["n"]], [3, "ⅣM7", 420])
        # 別々の遊びは、別のファイル
        st, j = req(port, "POST", "/api/telemetry", {"sid": "zzzzzz999999", "cohort": "expert", "pid": "", "lines": [{"t": 0, "e": "session"}]})
        names = sorted(os.listdir(sessions))
        check("別の遊びは、別のファイル（呼び名なし = p）", [len(names), any("_expert_p_zzzzzz999999.jsonl" in n for n in names)], [2, True])
        # 調査モード（?study）の記録も、受けて、ファイルに書く（cohort = study）
        st, j = req(port, "POST", "/api/telemetry", {"sid": "study0123456", "cohort": "study", "pid": "P1234", "lines": [{"t": 0, "e": "session", "study": "pilot"}, {"t": 5, "e": "study_start", "pid": "P1234"}]})
        names = sorted(os.listdir(sessions))
        check("調査モード（cohort = study）の記録も、書ける（ファイル名に study・参加者番号）", [st, j.get("ok"), any("_study_P1234_study0123456.jsonl" in n for n in names)], [200, True, True])
        # 安全
        st, j = req(port, "POST", "/api/telemetry", {"sid": "../../etc/passwd", "cohort": "novice", "pid": "../x", "lines": [{"e": "a"}]})
        names2 = sorted(os.listdir(sessions))
        ok("パス（../）は、ファイル名に入らない（英数字・_・- だけ残る）", st == 200 and all("/" not in n and ".." not in n for n in names2) and any("_novice_x_etcpasswd.jsonl" in n for n in names2), str(names2))
        ok("書いた先は、いつも、保存先のフォルダの中", all(os.path.dirname(os.path.realpath(os.path.join(sessions, n))) == os.path.realpath(sessions) for n in names2))
        st, j = req(port, "POST", "/api/telemetry", {"sid": "../a", "cohort": "novice", "pid": "", "lines": [{"e": "a"}]})
        check("sid が、きれいにした後 6 文字未満: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "teacher", "lines": [{"e": "a"}]})
        check("参加者の種類が、決まった3つ以外: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": "x"})
        check("行が、リストでない: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": ["x"]})
        check("行が、辞書でない: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": []})
        check("行が、空: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": [{"e": "x"}] * 3001})
        check("行が、多すぎる（3001）: 400", st, 400)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "bigline000001", "cohort": "dev", "lines": [{"e": "ok"}, {"e": "big", "x": "あ" * 4000}]})
        check("大きすぎる1行（6000 バイト超）は、捨てる。ほかの行は書く", [st, j.get("written")], [200, 1])
        st, j = req(port, "POST", "/api/telemetry", None, raw=b"x" * 400001)
        check("400KB をこえる送りは、断る", st, 400)
        st, j = req(port, "POST", "/api/telemetry", None, headers={"Content-Type": "text/plain"}, raw=b'{"sid":"abcdef123456"}')
        check("JSON 以外（text/plain）は、受けない: 415", st, 415)
        st, j = req(port, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": [{"e": "x"}]}, host="evil.example.com")
        check("ホスト名が違う（他のサイトから）: 403", st, 403)
        st, j = req(port, "GET", "/api/telemetry", host="evil.example.com")
        check("GET も、ホスト名を確かめる: 403", st, 403)
        # 受け口なしのサーバー
        srv2 = rhythm_server.make_server(0, lambda lines: None, game_dir=None)
        p2 = srv2.server_address[1]
        threading.Thread(target=srv2.serve_forever, daemon=True).start()
        st, j = req(p2, "POST", "/api/telemetry", {"sid": "abcdef123456", "cohort": "dev", "lines": [{"e": "x"}]})
        check("受け口がないサーバー: POST は 400", st, 400)
        st, j = req(p2, "GET", "/api/telemetry")
        check("受け口がないサーバー: GET は 404", st, 404)
        # 上限（ファイルの数）
        log2 = rhythm_server.SessionLog(os.path.join(tmp, "many"))
        log2.MAX_FILES = 3
        for i in range(3):
            log2.append("sess%06d" % i, "dev", "", [{"e": "a"}])
        try:
            log2.append("sess999999", "dev", "", [{"e": "a"}])
            ok("ファイルの数の上限", False, "断られなかった")
        except ValueError:
            ok("ファイルの数の上限（3）をこえたら、断る", True)
        srv.shutdown(); srv2.shutdown()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print("test_telemetry: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
