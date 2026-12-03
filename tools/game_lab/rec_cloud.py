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
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import cloud_sync  # noqa: E402

REC_PATH = "chordlines/rec"
LIB_PATH = "chordlines/library"
SITE = "https://chord-progression-game.github.io/"
KEY_OK = re.compile(r"^[A-Za-z0-9_-]{8,40}$")
SID_OK = re.compile(r"^[a-z0-9]{12}$")
CHUNK_OK = re.compile(r"^[cr][0-9a-z]{6,12}$")
CHUNK_MAX = 200000
APP_DIR = os.path.join(os.path.expanduser("~"), "Library", "Application Support", "ChordToy")


def default_rec_config():
    return os.environ.get("CHORDTOY_REC") or os.path.join(APP_DIR, "rec.json")


def default_sessions_dir():
    return os.path.join(APP_DIR, "sessions")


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


# ---------------------------------------------------------------- 設定
def load_rec_config(path=None):
    try:
        with open(path or default_rec_config(), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) and KEY_OK.match(str(d.get("key", ""))) else None
    except (OSError, ValueError):
        return None


def save_rec_config(cfg, path=None):
    path = path or default_rec_config()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False)
    os.replace(tmp, path)


def game_cloud_url():
    try:
        with open(os.path.join(ROOT, "game", "cloud.json"), encoding="utf-8") as f:
            return (json.load(f).get("url") or "").strip()
    except (OSError, ValueError):
        return ""


class Reader(object):
    """ Firebase を、管理者の鍵で読む・消す（cloud_sync の設定と、トークンの作り方を、そのまま使う）"""

    def __init__(self, config_path=None, allow_local=None, opener=None):
        self.sync = cloud_sync.CloudSync(None, config_path=config_path, allow_local=allow_local, opener=opener)
        self._open = opener or (lambda req, timeout: urllib.request.urlopen(req, timeout=timeout))
        if not self.sync.configured():
            raise ValueError("この Mac に、Firebase の鍵がありません（rec_cloud.py login か、リズム・コード編集の画面の「つなぐ」で入れる）")
        self.url = self.sync.cfg["url"]

    def _auth(self):
        cfg = self.sync.cfg
        if "service_account" in cfg:
            return "access_token=" + urllib.parse.quote(self.sync._access_token(cfg["service_account"]), safe="")
        return "auth=" + urllib.parse.quote(cfg["secret"], safe="")

    def _req(self, method, path, query="", body=None):
        url = "%s/%s.json?%s%s" % (self.url, path, self._auth(), ("&" + query) if query else "")
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json; charset=utf-8"} if data is not None else {})
        try:
            with self._open(req, 30) as r:
                text = r.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            raise ValueError(self.sync._friendly(e))
        except urllib.error.URLError as e:
            raise ValueError(self.sync._friendly(e))
        return json.loads(text) if text else None

    def children(self, path):
        v = self._req("GET", path, "shallow=true")
        return sorted(v.keys()) if isinstance(v, dict) else []

    def get(self, path):
        return self._req("GET", path)

    def delete(self, path):
        return self._req("DELETE", path)

    def put_rules(self, rules):
        return self._req("PUT", ".settings/rules", body=rules)


# ---------------------------------------------------------------- 記録を組み立てる
def assemble(chunks):
    """ かたまり（{c000000: "行\\n行…", r…: …}）→ 行（JSON の文字, 辞書）の一覧。時刻 t の順。
        c…（ふだんのかたまり）は、送り直しても同じ中身なので、全部使う（同じ時刻の、同じ内容の行も、別の出来事として残す）。
        r…（前に送りきれなかった控えの残り。r + 時刻 + 2けた）は、c… や前の控えと重なることがあるので、すでにある回数をこえた分だけ使う """
    from collections import Counter
    if not isinstance(chunks, dict):
        return []
    groups = {}
    for cid in sorted(chunks):
        text = chunks[cid]
        if not isinstance(text, str) or not CHUNK_OK.match(cid):
            continue
        g = "c" if cid[0] == "c" else cid[:-2]
        groups.setdefault(g, []).extend(ln.strip() for ln in text.split("\n"))
    have, rows = Counter(), []
    for g in sorted(groups, key=lambda k: (k != "c", k)):
        cnt = Counter()
        for ln in groups[g]:
            if not ln:
                continue
            try:
                d = json.loads(ln)
            except ValueError:
                continue
            if not isinstance(d, dict) or "e" not in d:
                continue
            cnt[ln] += 1
            if cnt[ln] <= have[ln]:
                continue
            t = d.get("t", 0)
            rows.append((t if isinstance(t, (int, float)) else 0, len(rows), ln, d))
        for ln, n in cnt.items():
            have[ln] = max(have[ln], n)
    rows.sort(key=lambda r: (r[0], r[1]))
    return [(r[2], r[3]) for r in rows]


def file_name(sid, rows):
    head = next((d for _, d in rows if d.get("e") == "session"), {})
    clean = lambda v, n: re.sub(r"[^A-Za-z0-9_-]", "", str(v or ""))[:n]  # noqa: E731
    at = str(head.get("at") or "")
    stamp = ""
    try:
        dt = datetime.datetime.strptime(at[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=datetime.timezone.utc).astimezone()
        stamp = dt.strftime("%Y%m%d-%H%M%S")
    except ValueError:
        stamp = "00000000-000000"
    cohort = head.get("cohort") if head.get("cohort") in ("novice", "expert", "dev") else "x"
    return "%s_%s_%s_%s_cloud.jsonl" % (stamp, cohort, clean(head.get("pid"), 12) or "p", clean(sid, 12))


def fetch(reader, out_dir, delete=False, log=print):
    """ Firebase の記録を、out_dir にファイルで受け取る。戻り値: 書いた（または、変わっていない）ファイルの一覧 """
    os.makedirs(out_dir, mode=0o700, exist_ok=True)
    written = []
    for key in reader.children(REC_PATH):
        for sid in reader.children("%s/%s" % (REC_PATH, key)):
            if not SID_OK.match(sid):
                continue
            rows = assemble(reader.get("%s/%s/%s" % (REC_PATH, key, sid)))
            if not rows:
                continue
            path = os.path.join(out_dir, file_name(sid, rows))
            text = "\n".join(r[0] for r in rows) + "\n"
            old = None
            try:
                with open(path, encoding="utf-8") as f:
                    old = f.read()
            except OSError:
                pass
            if old != text:
                tmp = path + ".tmp"
                fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    f.write(text)
                os.replace(tmp, path)
                log("受け取った: %s（%d 行）" % (os.path.basename(path), len(rows)))
            else:
                log("変わりなし: %s（%d 行）" % (os.path.basename(path), len(rows)))
            written.append(path)
            if delete:
                reader.delete("%s/%s/%s" % (REC_PATH, key, sid))
                log("  → Firebase から消した")
    return written


# ---------------------------------------------------------------- コマンド
def cmd_login(a):
    with open(os.path.expanduser(a.key_file), encoding="utf-8") as f:
        sa = json.load(f)
    allow = bool(os.environ.get("CHORDTOY_CLOUD_ALLOW_LOCAL"))
    s = cloud_sync.CloudSync(None, config_path=a.config, allow_local=allow)
    path = s.cfg["path"] if s.cfg else cloud_sync.DEFAULT_PATH
    s.cfg = {"url": cloud_sync.check_url(a.url, allow), "path": path, "service_account": cloud_sync.check_service_account(sa, allow)}
    r = Reader.__new__(Reader)
    r.sync, r.url = s, s.cfg["url"]
    r._open = lambda req, timeout: urllib.request.urlopen(req, timeout=timeout)
    r.children(REC_PATH)                         # 読めるか、確かめる（失敗したら、保存しない）
    s._save()
    print("鍵を保存しました（%s）。秘密の鍵のファイル（%s）は、消してかまいません。" % (s.config_path, a.key_file))
    return 0


def cmd_setup(a):
    cfg = None if a.new else load_rec_config(a.rec_config)
    if cfg is None:
        cfg = {"key": new_key(), "at": datetime.datetime.now().isoformat(timespec="seconds")}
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
    print("game/cloud.json の url: %s" % (game_cloud_url() or "空（公開ページから送られない）"))
    try:
        r = Reader(a.config)
        n = sum(len(r.children("%s/%s" % (REC_PATH, k))) for k in r.children(REC_PATH))
        print("Firebase: つながる（%s）。記録 %d 件" % (r.url, n))
    except ValueError as e:
        print("Firebase: %s" % e)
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
    a = ap.parse_args(argv)
    fn = {"login": cmd_login, "setup": cmd_setup, "fetch": cmd_fetch, "status": cmd_status}.get(a.cmd)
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
