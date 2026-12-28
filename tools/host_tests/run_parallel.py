#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
全体テスト（run_all.sh）を、いくつか並べて、早く回す。中身は run_all.sh と同じ（この道具は、run_all.sh を読んで、その中のテストを回すだけ。テストを足すのは、run_all.sh だけでよい）。
  使い方（どこからでも）:
    python3 tools/host_tests/run_parallel.py                      全部（3本ずつ）
    python3 tools/host_tests/run_parallel.py --jobs 2             2本ずつ
    python3 tools/host_tests/run_parallel.py --root 写しのフォルダ --log ログのフォルダ
    python3 tools/host_tests/run_parallel.py test_round43_ui test_game_js      名前で選ぶ
  回し方:
    ① ファームの部品など（run_all.sh の「ゲーム（game/）の部品」より前）は、順番どおりに、1本の仕事として回す
    ② ゲームの単体テスト・画面のテスト（それぞれ、別の Chrome・別のポート）は、並べて回す
    ③ 時刻にきびしいもの（ゲームを配るサーバー・ブリッジ）は、最後に、1本ずつ回す
    ④ 落ちたテストは、最後に、1本だけで、もう一度回す。2回目に通ったものは「並べたときだけ落ちた」と、分けて書く（隠さない）
  ログ: テストごとに1つのファイル（--log。なければ、一時フォルダ）。最後の行は ALL_DONE（待つ側は、この文字を待つ）
  終了コード: 2回目も落ちたものがあれば 1
  注意: 並べる数は、3 くらいまで。多すぎると、Chrome の返事が遅くなって、時間切れで落ちるものが増える。本体のフォルダを書きかえながら回さない（写しを作って、--root で指す）
"""
import argparse
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import queue

HERE = os.path.dirname(os.path.abspath(__file__))
GAME_MARK = 'echo "== ゲーム（game/）の部品'          # ここより前 = ファームの部品（C++）・リズム編集の画面
MIDI_MARK = 'echo "== MIDI メッセージ'                 # ここから後 = MIDI・ブリッジ
ALONE = ("test_game_server",)                          # 並べると、時刻の確認が落ちやすいもの
SLOW_FIRST = ("test_round26_ui", "test_fuzz_ui", "test_round34_ui", "test_round39_ui", "test_round29_ui", "test_round43_ui", "test_round33_ui", "test_round12_ui")


def read_jobs(root):
    """ run_all.sh → (並べる仕事, 1本ずつの仕事)。仕事 = (名前, シェルの文) """
    with open(os.path.join(root, "tools/host_tests/run_all.sh"), encoding="utf-8") as f:
        src = f.read()
    a, m = src.index(GAME_MARK), src.index(MIDI_MARK)
    head = src[:src.index('echo "== ')].replace('cd "$(dirname "$0")/../.."', "cd '%s'" % root)          # set -e・$OUT・$CXX の準備
    par = [("firmware_parts", head + src[src.index('echo "== '):a])]
    solo = []
    for line in src[a:m].split("\n"):
        g = re.match(r"python3 tools/host_tests/(test_\w+)\.py(.*)$", line.strip())
        if not g:
            continue
        (solo if g.group(1) in ALONE else par).append((g.group(1), "cd '%s'\npython3 -X utf8 tools/host_tests/%s.py%s\n" % (root, g.group(1), g.group(2))))
    solo.append(("midi_bridge", head + src[m:].replace('echo "すべて合格しました。"', "")))
    par.sort(key=lambda j: SLOW_FIRST.index(j[0]) if j[0] in SLOW_FIRST else 99)                     # 長いものから先に（最後に1本だけ長く残らないように）
    return par, solo


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("names", nargs="*")
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--root", default=os.path.dirname(os.path.dirname(HERE)))
    ap.add_argument("--log", default="")
    o = ap.parse_args()
    root, log = os.path.abspath(o.root), os.path.abspath(o.log) if o.log else tempfile.mkdtemp(prefix="chordlines_tests_")
    os.makedirs(log, exist_ok=True)
    par, solo = read_jobs(root)
    if o.names:
        want = set(o.names)
        unknown = want - {n for n, _ in par + solo}
        if unknown:
            print("ない名前です: %s" % " ".join(sorted(unknown)))
            return 2
        par, solo = [j for j in par if j[0] in want], [j for j in solo if j[0] in want]
    lock, result = threading.Lock(), {}

    def run(name, script, tag=""):
        path, t0 = os.path.join(log, name + tag + ".log"), time.time()
        with open(path, "w", encoding="utf-8") as f:
            try:
                rc = subprocess.run(["sh", "-c", script], stdout=f, stderr=subprocess.STDOUT, timeout=1800).returncode
            except subprocess.TimeoutExpired:
                rc = 124
        with open(path, encoding="utf-8", errors="replace") as f:
            s = f.read()
        got = re.findall(r"checks=(\d+) fails=(\d+)", s) + re.findall(r"(\d+) 件中 (\d+) 件 失敗", s)
        fails = sum(int(b) for _, b in got)
        ok = rc == 0 and fails == 0 and "Traceback" not in s
        with lock:
            print("%s %-26s checks=%-5d fails=%-3d rc=%d%s %4.0f秒" % ("ok" if ok else "NG", name + tag, sum(int(a) for a, _ in got), fails, rc, "（途中で止まった）" if "Traceback" in s else "", time.time() - t0), flush=True)
        return ok

    q = queue.Queue()
    for j in par:
        q.put(j)

    def worker():
        while True:
            try:
                n, s = q.get_nowait()
            except queue.Empty:
                return
            result[n] = run(n, s)

    print("ログ: %s ／ 並べる %d 本・1本ずつ %d 本" % (log, len(par), len(solo)), flush=True)
    t0 = time.time()
    ths = [threading.Thread(target=worker) for _ in range(max(1, o.jobs))]
    for t in ths:
        t.start()
        time.sleep(1.5)                                    # Chrome を、同じ瞬間に立ち上げない
    for t in ths:
        t.join()
    for n, s in solo:
        result[n] = run(n, s)
    first = [j for j in par + solo if not result[j[0]]]
    still = [j for j in first if not run(j[0], j[1], "_retry")]
    print("--- %d 本・%.0f 分" % (len(result), (time.time() - t0) / 60))
    print("--- 並べたときだけ落ちた（1本だけだと通った）: %s" % (" ".join(j[0] for j in first if j not in still) or "なし"))
    print("--- 落ちたまま: %s" % (" ".join(j[0] for j in still) or "なし"))
    print("ALL_DONE", flush=True)
    return 1 if still else 0


if __name__ == "__main__":
    sys.exit(main())
