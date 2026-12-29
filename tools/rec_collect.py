# -*- coding: utf-8 -*-
"""
遊びの記録（開発用）を、Firebase Realtime Database から、この Mac に受け取る（2026-12-03）。
  ・被験者の端末（game/js/net/recorder.js。合言葉つきのリンク ?rec=…&k=…）が、chordlines/rec/<合言葉>/<sid>/<かたまり> に書く
  ・ここは、管理者の鍵（~/Library/Application Support/ChordToy/cloud.json。tools/cloud_sync.py と同じ）で読んで、
    sessions/ に 1回の遊び = 1ファイル（日時_種類_呼び名_番号_cloud.jsonl）で書く
  ・**受け取りずみのかたまりは、覚えておいて、読み直さない**（sessions/.cloud/。無料枠のダウンロード量を守るため）。終わった記録（end_rec）は、もう見に行かない
  ・AutoCollector: 常駐ブリッジ（midi_bridge.py）の中で、1分ごとに受け取る。新しい記録が来たら、分析のレポート（sessions/report.md）も作り直す
  ・使う人: tools/game_lab/rec_cloud.py（コマンド）・tools/midi_bridge.py（自動）。標準の Python だけ
"""
import datetime
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cloud_sync  # noqa: E402

REC_PATH = "chordlines/rec"
KEY_OK = re.compile(r"^[A-Za-z0-9_-]{8,40}$")
SID_OK = re.compile(r"^[a-z0-9]{12}$")
SEAT_OK = re.compile(r"^seat\d{8}$")          # 調査の参加者番号の札（seat00000101 = P101 は配りずみ。recorder.js の claimSeat）。記録ではないので読まない。消すと、同じ番号をもう一度配ってしまうので、消さない
CHUNK_OK = re.compile(r"^[cr][0-9a-z]{6,12}$")
CHUNK_MAX = 200000
APP_DIR = os.path.join(os.path.expanduser("~"), "Library", "Application Support", "ChordToy")
IDLE_DAYS = 3                      # 終わっていない記録も、これより長く何も来なければ、1時間に1回だけ見る
INTERVAL = 60                      # 自動で受け取る間かく（秒）
REPORT_NAME = "report.md"


def default_rec_config():
    return os.environ.get("CHORDTOY_REC") or os.path.join(APP_DIR, "rec.json")


def default_sessions_dir():
    return os.environ.get("CHORDTOY_SESSIONS") or os.path.join(APP_DIR, "sessions")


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


def _write_private(path, text):
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


class Reader(object):
    """ Firebase を、管理者の鍵で読む・消す（cloud_sync の設定と、トークンの作り方を、そのまま使う。トークンは1時間使いまわす）"""

    def __init__(self, config_path=None, allow_local=None, opener=None):
        self.sync = cloud_sync.CloudSync(None, config_path=config_path, allow_local=allow_local, opener=opener)
        self._open = opener or (lambda req, timeout: urllib.request.urlopen(req, timeout=timeout))
        if not self.sync.configured():
            raise ValueError("この Mac に、Firebase の鍵がありません（rec_cloud.py login か、リズム・コード編集の画面の「つなぐ」で入れる）")
        self.url = self.sync.cfg["url"]
        self.requests = 0

    def _auth(self):
        cfg = self.sync.cfg
        if "service_account" in cfg:
            return "access_token=" + urllib.parse.quote(self.sync._access_token(cfg["service_account"]), safe="")
        return "auth=" + urllib.parse.quote(cfg["secret"], safe="")

    def _req(self, method, path, query="", body=None):
        url = "%s/%s.json?%s%s" % (self.url, path, self._auth(), ("&" + query) if query else "")
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json; charset=utf-8"} if data is not None else {})
        self.requests += 1
        try:
            with self._open(req, 30) as r:
                text = r.read().decode("utf-8")
        except (urllib.error.HTTPError, urllib.error.URLError) as e:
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
    try:
        dt = datetime.datetime.strptime(at[:19], "%Y-%m-%dT%H:%M:%S").replace(tzinfo=datetime.timezone.utc).astimezone()
        stamp = dt.strftime("%Y%m%d-%H%M%S")
    except ValueError:
        stamp = "00000000-000000"
    cohort = head.get("cohort") if head.get("cohort") in ("novice", "expert", "dev", "study") else "x"          # study = 調査モード（?study。2026-12-22 に足した。以前は x になっていた）
    return "%s_%s_%s_%s_cloud.jsonl" % (stamp, cohort, clean(head.get("pid"), 12) or "p", clean(sid, 12))


# ---------------------------------------------------------------- 少しずつ受け取る
class Collector(object):
    """ out_dir に、記録のファイルと、受け取りずみの覚え（out_dir/.cloud/）を持つ。collect() を何度呼んでも、新しいかたまりだけ読む """

    def __init__(self, reader, out_dir, log=print, now=time.time):
        self.reader, self.out, self.log, self.now = reader, out_dir, log, now
        self.cache = os.path.join(out_dir, ".cloud")
        self.state_path = os.path.join(self.cache, "state.json")
        self.state = self._load_state()

    def _load_state(self):
        try:
            with open(self.state_path, encoding="utf-8") as f:
                d = json.load(f)
            return d if isinstance(d, dict) and isinstance(d.get("sids"), dict) else {"sids": {}}
        except (OSError, ValueError):
            return {"sids": {}}

    def _save_state(self):
        os.makedirs(self.cache, mode=0o700, exist_ok=True)
        _write_private(self.state_path, json.dumps(self.state, ensure_ascii=False))

    def _chunks(self, sid):
        try:
            with open(os.path.join(self.cache, sid + ".json"), encoding="utf-8") as f:
                d = json.load(f)
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    def files(self):
        """ 受け取ったことのある記録のファイル（いまあるもの）"""
        out = []
        for st in self.state["sids"].values():
            p = os.path.join(self.out, st.get("file") or "")
            if st.get("file") and os.path.exists(p):
                out.append(p)
        return sorted(out)

    def collect(self, delete=False):
        """ 1回ぶん受け取る。戻り値: { written: [新しく書いた・書き直したファイル], sessions: 見た記録の数, chunks: 新しく読んだかたまりの数 } """
        os.makedirs(self.out, mode=0o700, exist_ok=True)
        os.makedirs(self.cache, mode=0o700, exist_ok=True)
        now = self.now()
        written, n_chunks, seen = [], 0, 0
        for key in self.reader.children(REC_PATH):
            if not KEY_OK.match(key):
                continue
            for sid in self.reader.children("%s/%s" % (REC_PATH, key)):
                if not SID_OK.match(sid) or SEAT_OK.match(sid):
                    continue
                seen += 1
                path = "%s/%s/%s" % (REC_PATH, key, sid)
                st = self.state["sids"].setdefault(sid, {"key": key, "seen": [], "done": False, "changed": now, "checked": 0})
                idle = now - st.get("changed", now) > IDLE_DAYS * 86400
                skip = st.get("done") or (idle and now - st.get("checked", 0) < 3600)
                if not skip:
                    st["checked"] = now
                    ids = [c for c in self.reader.children(path) if CHUNK_OK.match(c) and c not in st["seen"]]
                    if ids:
                        chunks = self._chunks(sid)
                        for cid in ids:
                            v = self.reader.get("%s/%s" % (path, cid))
                            if isinstance(v, str):
                                chunks[cid] = v
                            st["seen"].append(cid)
                            n_chunks += 1
                        _write_private(os.path.join(self.cache, sid + ".json"), json.dumps(chunks, ensure_ascii=False))
                        rows = assemble(chunks)
                        if rows:
                            name = file_name(sid, rows)
                            if st.get("file") and st["file"] != name:          # 先頭の行（session）があとから届いて、名前が決まった
                                try:
                                    os.remove(os.path.join(self.out, st["file"]))
                                except OSError:
                                    pass
                            _write_private(os.path.join(self.out, name), "\n".join(r[0] for r in rows) + "\n")
                            st["file"], st["lines"] = name, len(rows)
                            st["done"] = any(d.get("e") == "end_rec" for _, d in rows)
                            st["changed"] = now
                            written.append(os.path.join(self.out, name))
                            self.log("遊びの記録を受け取りました: %s（%d 行%s）" % (name, len(rows), "・終わり" if st["done"] else "・途中"))
                if delete and st.get("file"):
                    self.reader.delete(path)
                    st["deleted"] = True
                    self.log("  → Firebase から消しました: %s" % sid)
        self.state["last"] = now
        self._save_state()
        return {"written": written, "sessions": seen, "chunks": n_chunks}


def fetch(reader, out_dir, delete=False, log=print):
    """ コマンド用: 受け取って、受け取ったことのある記録のファイルの一覧を返す """
    c = Collector(reader, out_dir, log=log)
    c.collect(delete=delete)
    return c.files()


def write_report(out_dir, log=print):
    """ 分析のレポート（out_dir/report.md）を作り直す（analyze_sessions.py。同じフォルダか、tools/game_lab にある）"""
    for cand in (os.path.join(HERE, "analyze_sessions.py"), os.path.join(HERE, "game_lab", "analyze_sessions.py")):
        if os.path.exists(cand):
            r = subprocess.run([sys.executable, cand, out_dir, "--out", os.path.join(out_dir, REPORT_NAME)], capture_output=True, text=True, timeout=120)
            if r.returncode == 0:
                log("分析のレポートを作り直しました: %s" % os.path.join(out_dir, REPORT_NAME))
                return True
            log("（分析のレポートを作れませんでした: %s）" % (r.stdout + r.stderr).strip()[-200:])
            return False
    return False


# ---------------------------------------------------------------- 常駐ブリッジの中で、自動で
class AutoCollector(object):
    """ 1分ごとに受け取る。鍵がない・rec.json の auto が false のときは、何もしない（5分ごとに、設定を見直す）。失敗しても、ブリッジは止めない """

    def __init__(self, out_dir=None, config_path=None, rec_config_path=None, interval=INTERVAL, allow_local=None, opener=None, report=True, log=print):
        self.out = out_dir or default_sessions_dir()
        self.config_path = config_path or cloud_sync.default_config_path()
        self.rec_config_path = rec_config_path or default_rec_config()
        self.interval, self.allow_local, self.opener, self.report, self.log = interval, allow_local, opener, report, log
        self.reader, self._mtime = None, None
        self.stop_flag = False
        self.wake = threading.Event()
        self.thread = None
        self.last_ok, self.last_error, self.received = None, "", 0
        self.status_path = os.path.join(self.out, ".cloud", "status.json")

    def enabled(self):
        if not os.path.exists(self.config_path):
            return False
        rc = load_rec_config(self.rec_config_path) or {}
        return rc.get("auto", True) is not False

    def _reader(self):
        m = os.path.getmtime(self.config_path)
        if self.reader is None or m != self._mtime:                      # 鍵の設定が変わったら、読み直す（トークンは、Reader の中で1時間使いまわす）
            self.reader, self._mtime = Reader(self.config_path, allow_local=self.allow_local, opener=self.opener), m
        return self.reader

    def run_once(self):
        if not self.enabled():
            return None
        try:
            res = Collector(self._reader(), self.out, log=self.log).collect()
            self.last_ok, self.last_error = time.time(), ""
            self.received += len(res["written"])
            if res["written"] and self.report:
                write_report(self.out, log=self.log)
        except ValueError as e:
            self.last_error = str(e)
            res = None
        except Exception as e:  # noqa: BLE001  ネットワーク・ファイル・何でも: ブリッジは止めない
            self.last_error = "受け取れませんでした（%s）" % type(e).__name__
            res = None
        self._write_status()
        return res

    def _write_status(self):
        try:
            os.makedirs(os.path.dirname(self.status_path), mode=0o700, exist_ok=True)
            _write_private(self.status_path, json.dumps({"last_ok": self.last_ok, "last_error": self.last_error, "received": self.received, "at": time.time()}, ensure_ascii=False))
        except OSError:
            pass

    def start(self):
        if self.thread is not None and self.thread.is_alive():
            return
        self.stop_flag = False
        self.thread = threading.Thread(target=self._worker, daemon=True)
        self.thread.start()

    def stop(self):
        self.stop_flag = True
        self.wake.set()

    def _worker(self):
        fails = 0
        while not self.stop_flag:
            on = self.enabled()
            res = self.run_once() if on else None
            if on and res is None and self.last_error:
                fails += 1
                if fails in (1, 10) or fails % 60 == 0:
                    self.log("（遊びの記録を、Firebase から受け取れませんでした: %s。あとで、やり直します）" % self.last_error)
            else:
                fails = 0
            wait = self.interval if on else 300
            if fails:
                wait = min(600, self.interval * (2 ** min(fails, 4)))
            self.wake.wait(timeout=wait)
            self.wake.clear()
