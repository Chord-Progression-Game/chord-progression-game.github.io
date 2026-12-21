# -*- coding: utf-8 -*-
"""
曲の動画（YouTube）の ID を、確かめる。2026-12-22

  python3 tools/game_lab/verify_song_videos.py ID [ID ...]     # 動画の題・チャンネル名・埋め込みできるか（oEmbed）+ 実際の埋め込みで、再生できるか（プレーヤーの知らせ）を出す
  python3 tools/game_lab/verify_song_videos.py --songs          # game/js/core/songs.js の yt: の動画を、ぜんぶ確かめる（曲名・アーティスト名と、動画の題・チャンネル名を並べる）
  オプション: --no-probe  実際の埋め込み（ヘッドレスの Chrome を使う。1本 約 9秒）を省く / --host www.youtube.com  埋め込みの URL の host

確かめること（2段）:
  ① 公式の oEmbed（https://www.youtube.com/oembed）: 200 = 公開されている / 401 = 埋め込みが禁止 / 404 = 見つからない。題とチャンネル名で、公式の動画か（アーティスト・レーベルの公式・Topic）を、目で確かめる
  ② 実際の埋め込み（youtube-nocookie.com/embed/ID?enablejsapi=1）: プレーヤーが onReady だけを返せば、再生できる。onError 150（101）= 埋め込みを許可していない（年齢制限・所有者の設定）
     ★ ①が 200 でも、②が 150 の動画が、とても多い（2026-12-22: 30本中 18本。夜に駆ける・Every Breath You Take・Let It Be など）。②が OK の動画だけを、songs.js に入れる
・ゲームの「技の詳細」の曲の一覧に、YouTube の動画を埋め込むための ID（game/js/core/songs.js の yt:）を、公式の動画で、再生できるものだけにするための道具
・YouTube のページそのものは、読まない（oEmbed は動画の題とチャンネル名を返す公開の入り口・埋め込みは、ゲームの画面と同じ使いかた）
・YouTube 側の設定で、あとから再生できなくなることがある。ときどき --songs を回して、確かめる
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SONGS_JS = os.path.join(ROOT, "game", "js", "core", "songs.js")
ID_OK = re.compile(r"^[A-Za-z0-9_-]{11}$")


def check(vid, timeout=15):
    """→ (HTTP の状態, 題, チャンネル名)。200 = 公開されていて、埋め込める"""
    if not ID_OK.match(vid or ""):
        return 0, "ID の形がちがいます", None
    url = "https://www.youtube.com/oembed?url=" + urllib.parse.quote("https://www.youtube.com/watch?v=" + vid, safe="") + "&format=json"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (verify_song_videos)"}), timeout=timeout) as r:
            d = json.load(r)
            return r.status, d.get("title"), d.get("author_name")
    except urllib.error.HTTPError as e:
        return e.code, None, None
    except Exception as e:  # noqa: BLE001
        return 0, "通信できませんでした: %s" % e, None


PROBE_PAGE = """<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000"><div id="o"></div><script>
window.__yt = { events: [], errors: [] };
const q = new URLSearchParams(location.search), id = q.get('id'), host = q.get('host');
window.addEventListener('message', (e) => {
  if (!/youtube/.test(e.origin)) return;
  try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; window.__yt.events.push(d.event); if (d.event === 'onError') window.__yt.errors.push(d.info); } catch (err) {}
});
const f = document.createElement('iframe');
f.width = 480; f.height = 270; f.style.border = 0; f.allow = 'autoplay; encrypted-media; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin';
f.src = 'https://' + host + '/embed/' + id + '?enablejsapi=1&rel=0&playsinline=1&origin=' + encodeURIComponent(location.origin);
f.onload = () => { const send = () => f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); send(); setTimeout(send, 1500); setTimeout(send, 3500); };
document.getElementById('o').appendChild(f);
</script>"""


def probe_embeds(ids, host="www.youtube-nocookie.com", wait=9.0):
    """実際の埋め込みで、再生できるか。→ { ID: ('OK', None) | ('NG', エラー番号) | ('?', 説明) }。ヘッドレスの Chrome が要る（なければ、全部 '?'）"""
    import functools
    import http.server
    import tempfile
    import threading
    import time
    sys.path.insert(0, os.path.join(ROOT, "tools", "host_tests"))
    try:
        from chrome_driver import ChromeSession, chrome_available
    except Exception as e:  # noqa: BLE001
        return {i: ("?", "chrome_driver を読めません: %s" % e) for i in ids}
    if not chrome_available():
        return {i: ("?", "Chrome が見つかりません") for i in ids}
    d = tempfile.mkdtemp()
    with open(os.path.join(d, "p.html"), "w", encoding="utf-8") as f:
        f.write(PROBE_PAGE)

    class Q(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=d))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    out = {}
    try:
        with ChromeSession(width=520, height=300) as ch:
            for vid in ids:
                ch.open("http://127.0.0.1:%d/p.html?id=%s&host=%s" % (srv.server_address[1], urllib.parse.quote(vid), host), auto_query=False)
                time.sleep(wait)
                try:
                    r = json.loads(ch.eval("JSON.stringify(window.__yt)"))
                except Exception as e:  # noqa: BLE001
                    out[vid] = ("?", "読めませんでした: %s" % e)
                    continue
                if r["errors"]:
                    out[vid] = ("NG", r["errors"][0])
                elif "onReady" in r["events"]:
                    out[vid] = ("OK", None)
                else:
                    out[vid] = ("?", "プレーヤーから知らせがありません（通信できない・遅い）")
    finally:
        srv.shutdown()
    return out


def songs_with_video(path=SONGS_JS):
    """songs.js の、{ t: '曲名', a: 'アーティスト', ..., yt: 'ID' } の行 → [(曲名, アーティスト, ID)]"""
    out = []
    for line in open(path, encoding="utf-8"):
        m = re.search(r"\bt:\s*'((?:[^'\\]|\\.)*)'.*?\ba:\s*'((?:[^'\\]|\\.)*)'.*?\byt:\s*'([^']*)'", line)
        if m:
            out.append((m.group(1).replace("\\'", "'"), m.group(2).replace("\\'", "'"), m.group(3)))
    return out


def main(argv):
    probe = "--no-probe" not in argv
    host = "www.youtube-nocookie.com"
    if "--host" in argv:
        host = argv[argv.index("--host") + 1]
    args = [a for a in argv if not a.startswith("--") and a != host]
    songs = "--songs" in argv
    if songs:
        rows = songs_with_video()
        ids = list(dict.fromkeys(v for _, _, v in rows))
        titles = {v: "%s / %s" % (t, a) for t, a, v in rows}
    elif args:
        ids, titles = args, {}
    else:
        print(__doc__)
        return 2
    emb = probe_embeds(ids, host) if probe else {}
    bad = 0
    for vid in ids:
        st, title, author = check(vid)
        e = emb.get(vid, ("-", None))
        ok = st == 200 and (e[0] in ("OK", "-"))
        bad += not ok
        print("%s%s  oEmbed[%s]  埋め込み[%s]  %s  ←  %s / %s" % ("OK " if ok else "NG ", vid, st, e[0] + (" %s" % e[1] if e[1] else ""), titles.get(vid, ""), title, author))
    print("%d 本 / 使えない %d 本%s" % (len(ids), bad, "" if probe else "（実際の埋め込みは、確かめていません）"))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
