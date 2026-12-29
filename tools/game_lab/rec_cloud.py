# -*- coding: utf-8 -*-
"""
遊びの記録（開発用）を、被験者それぞれの端末から、自動で集める（Firebase Realtime Database）。2026-12-03
  ゲーム（game/js/net/recorder.js）は、URL に ?rec=…&k=<合言葉> があり、game/cloud.json に Firebase の URL があれば、
  2秒ごとに chordlines/rec/<合言葉>/<記録の番号 sid>/<かたまり c000000…> へ、記録（JSONL の文字）を書きこむ。
  だれも読めない（ルール）。読むのは、この Mac（サービスアカウントの鍵 = ~/Library/Application Support/ChordToy/cloud.json）だけ。

使い方（くわしくは docs/play_recording.md の「自動で集める」）:
  python3 tools/game_lab/rec_cloud.py login --url https://〜.firebasedatabase.app --key-file ~/Downloads/〜.json
        … この Mac に、読むための鍵を入れる（リズム・コード編集の画面の「つなぐ」と同じ保存先。すでに入れてあれば、いらない）
  python3 tools/game_lab/rec_cloud.py setup [--new] [--apply]
        … 記録用の合言葉を作り（なければ）、Firebase に貼るルールと、被験者に渡すリンクを出す。--apply で、ルールを Firebase に書きこむ
  python3 tools/game_lab/rec_cloud.py fetch [--delete] [--analyze] [--out フォルダ]
        … Firebase の記録を、sessions/ にファイルで受け取る（同じ記録は、上書き）。--delete で、受け取ったものを Firebase から消す
  python3 tools/game_lab/rec_cloud.py status
  python3 tools/game_lab/rec_cloud.py auto on|off
        … 常駐ブリッジが、1分ごとに自動で受け取るか（はじめは on。鍵があれば動く。受け取ったら sessions/report.md も作り直す）
受け取り・組み立ての本体は tools/rec_collect.py（常駐ブリッジと共通）。
標準の Python だけで動く（署名は openssl）。秘密の鍵・合言葉は、リポジトリに書かない。
"""
import argparse
import datetime
import json
import os
import re
import secrets
import string
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import cloud_sync  # noqa: E402
from rec_collect import (REC_PATH, KEY_OK, SID_OK, SEAT_OK, CHUNK_OK, CHUNK_MAX, APP_DIR, Reader, Collector, assemble, file_name, fetch,  # noqa: E402,F401
                         load_rec_config, save_rec_config, default_rec_config, default_sessions_dir, write_report)

LIB_PATH = "chordlines/library"
SITE = "https://chord-progression-game.github.io/"


def new_key(n=16):
    abc = string.ascii_letters + string.digits
    return "".join(secrets.choice(abc) for _ in range(n))


def rules_json(key):
    """ Firebase に貼るルール（ライブラリ = だれでも読める・書くのは鍵を持つ Mac だけ / 記録 = 合言葉を知る端末が、かたまりを1つずつ書くだけ。だれも読めない）"""
    if not KEY_OK.match(key or ""):
        raise ValueError("合言葉の形が正しくありません")
    return {
        "rules": {
            "chordlines": {
                "library": {".read": True, ".write": False},
                "rec": {
                    "$k": {
                        "$sid": {
                            "$c": {
                                ".write": "$k === '%s' && (!data.exists() || data.val() === newData.val())" % key,
                                ".validate": "newData.isString() && newData.val().length <= %d && $sid.length === 12 && $sid.matches(/^[a-z0-9]+$/) && $c.length >= 7 && $c.length <= 13 && $c.matches(/^[cr][0-9a-z]+$/)" % CHUNK_MAX,
                            }
                        }
                    }
                },
            }
        }
    }


def rule_allows(path, old, new, key):
    """ 上のルールが、鍵なしの書きこみを許すか（テストの、にせの Firebase で使う。本物の判定の、私の読み）"""
    parts = path.strip("/").split("/")
    if len(parts) != 5 or "/".join(parts[:2]) != REC_PATH:
        return False
    k, sid, c = parts[2], parts[3], parts[4]
    if k != key:
        return False
    if not (old is None or old == new):
        return False
    if new is None:
        return True                                   # ないところを消す = 何も起きない（ある値を消すのは、上の old == new で、ことわる）
    return isinstance(new, str) and len(new) <= CHUNK_MAX and bool(SID_OK.match(sid)) and bool(CHUNK_OK.match(c))


def game_cloud_url():
    try:
        with open(os.path.join(ROOT, "game", "cloud.json"), encoding="utf-8") as f:
            return (json.load(f).get("url") or "").strip()
    except (OSError, ValueError):
        return ""


# ---------------------------------------------------------------- コマンド
def cmd_login(a):
    with open(os.path.expanduser(a.key_file), encoding="utf-8") as f:
        sa = json.load(f)
    allow = bool(os.environ.get("CHORDTOY_CLOUD_ALLOW_LOCAL"))
    s = cloud_sync.CloudSync(None, config_path=a.config, allow_local=allow)
    path = s.cfg["path"] if s.cfg else cloud_sync.DEFAULT_PATH
    s.cfg = {"url": cloud_sync.check_url(a.url, allow), "path": path, "service_account": cloud_sync.check_service_account(sa, allow)}
    r = Reader.__new__(Reader)
    r.sync, r.url, r.requests = s, s.cfg["url"], 0
    r._open = lambda req, timeout: urllib.request.urlopen(req, timeout=timeout)
    r.children(REC_PATH)                         # 読めるか、確かめる（失敗したら、保存しない）
    s._save()
    print("鍵を保存しました（%s）。秘密の鍵のファイル（%s）は、消してかまいません。" % (s.config_path, a.key_file))
    return 0


def cmd_setup(a):
    old = load_rec_config(a.rec_config)
    cfg = None if a.new else old
    if cfg is None:
        cfg = {"key": new_key(), "at": datetime.datetime.now().isoformat(timespec="seconds")}
        if old and "auto" in old:
            cfg["auto"] = old["auto"]
        save_rec_config(cfg, a.rec_config)
        print("記録用の合言葉を作りました（%s に保存）。" % (a.rec_config or default_rec_config()))
    key = cfg["key"]
    rules = rules_json(key)
    if a.apply:
        Reader(a.config).put_rules(rules)
        print("Firebase のルールを書きこみました。")
    else:
        print("\n■ Firebase の「Realtime Database」→「ルール」に、次をぜんぶ貼って「公開」を押す（--apply で、自動で書きこめる）:\n")
        print(json.dumps(rules, ensure_ascii=False, indent=2))
    site = a.site.rstrip("/") + "/"
    print("\n■ 被験者に渡すリンク（合言葉 k が入っている。公開の場に貼らない）:")
    print("  始める前に、初心者か経験者かを選ぶ:  %s?rec=1&k=%s" % (site, key))
    print("  初心者として、呼び名 B01 で:          %s?rec=novice&pid=B01&k=%s" % (site, key))
    print("  経験者として、呼び名 E01 で:          %s?rec=expert&pid=E01&k=%s" % (site, key))
    if not game_cloud_url():
        print("\n※ game/cloud.json の url が、まだ空です。Firebase の URL を書いて、公開ページに反映（commit・push）すると、送られるようになります。")
    return 0


def cmd_fetch(a):
    r = Reader(a.config)
    out = a.out or default_sessions_dir()
    paths = fetch(r, out, delete=a.delete)
    print("%d 件（保存先: %s）" % (len(paths), out))
    if a.analyze and paths:
        import analyze_sessions  # noqa: E402
        sys.argv = ["analyze_sessions.py"] + paths
        return analyze_sessions.main()
    return 0


def cmd_status(a):
    rc = load_rec_config(a.rec_config)
    print("合言葉: %s" % ("あり" if rc else "なし（setup で作る）"))
    print("自動の受け取り（常駐ブリッジ）: %s" % ("off" if rc and rc.get("auto") is False else "on"))
    print("game/cloud.json の url: %s" % (game_cloud_url() or "空（公開ページから送られない）"))
    st_path = os.path.join(default_sessions_dir(), ".cloud", "status.json")
    try:
        with open(st_path, encoding="utf-8") as f:
            st = json.load(f)
        when = time.strftime("%m/%d %H:%M", time.localtime(st["last_ok"])) if st.get("last_ok") else "—"
        print("最後に自動で受け取った時刻: %s%s" % (when, ("（エラー: %s）" % st["last_error"]) if st.get("last_error") else ""))
    except (OSError, ValueError, KeyError):
        print("最後に自動で受け取った時刻: —（まだ）")
    try:
        r = Reader(a.config)
        sids = [s for k in r.children(REC_PATH) for s in r.children("%s/%s" % (REC_PATH, k))]
        seats = sorted(int(s[4:]) for s in sids if SEAT_OK.match(s))
        print("Firebase: つながる（%s）。記録 %d 件" % (r.url, len(sids) - len(seats)))
        print("調査の参加者番号: %s" % ("P%d まで配りました（%d 人分）" % (seats[-1], len(seats)) if seats else "まだ配っていません（最初の人は P101）"))
    except ValueError as e:
        print("Firebase: %s" % e)
    print("受け取った記録のフォルダ: %s" % default_sessions_dir())
    return 0


def cmd_auto(a):
    rc = load_rec_config(a.rec_config)
    if not rc:
        print("先に  python3 tools/game_lab/rec_cloud.py setup  で、合言葉を作ってください")
        return 1
    rc["auto"] = a.state == "on"
    save_rec_config(rc, a.rec_config)
    print("自動の受け取りを %s にしました（常駐ブリッジが、5分以内に気づきます）" % a.state)
    return 0


def main(argv=None):
    sys.path.insert(0, HERE)
    ap = argparse.ArgumentParser(description="遊びの記録を、Firebase から集める")
    ap.add_argument("--config", default=None, help="Firebase の鍵の設定（既定: ~/Library/Application Support/ChordToy/cloud.json）")
    ap.add_argument("--rec-config", default=None, help="合言葉の保存先（既定: ~/Library/Application Support/ChordToy/rec.json）")
    sub = ap.add_subparsers(dest="cmd")
    p = sub.add_parser("login")
    p.add_argument("--url", required=True)
    p.add_argument("--key-file", required=True)
    p = sub.add_parser("setup")
    p.add_argument("--new", action="store_true")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--site", default=SITE)
    p = sub.add_parser("fetch")
    p.add_argument("--delete", action="store_true")
    p.add_argument("--analyze", action="store_true")
    p.add_argument("--out", default=None)
    sub.add_parser("status")
    p = sub.add_parser("auto")
    p.add_argument("state", choices=["on", "off"])
    a = ap.parse_args(argv)
    fn = {"login": cmd_login, "setup": cmd_setup, "fetch": cmd_fetch, "status": cmd_status, "auto": cmd_auto}.get(a.cmd)
    if not fn:
        ap.print_help()
        return 2
    try:
        return fn(a)
    except ValueError as e:
        print("できませんでした: %s" % e)
        return 1


if __name__ == "__main__":
    sys.exit(main())
