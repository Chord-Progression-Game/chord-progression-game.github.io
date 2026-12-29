#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
iPhone の Safari と同じ描画エンジン（この Mac の WebKit）でゲームを開いて、画面の文が、実際にどこで折れているかを全部書き出す。
  python3 -X utf8 tools/game_lab/safari_lines.py                          iPhone の大きさ（402x654）で、全部の画面
  python3 -X utf8 tools/game_lab/safari_lines.py 390x664 theory           大きさと、調べる画面を選ぶ
      outer = 体験の外（起動の画面 5通り・調査の続きから・お断り・途中でやめる案内・終わり・扉）/ theory = 理論の基礎 / slides = チュートリアルのスライド / howto = 使い方 / play = 選ぶ画面・遊ぶ画面・ガイド / tricks = 技の詳細 / study = 調査（パイロット）
  python3 -X utf8 tools/game_lab/safari_lines.py --shot フォルダ            画面も1枚ずつ撮る
  python3 -X utf8 tools/game_lab/safari_lines.py --engine .../Release      別の版の WebKit で見る（この Mac より新しい iPhone の折れ方。くわしくは docs/brushup_2026-12-28.md の 11章）
出力は 1行 = 1つの文。同じ文は1回だけ。「/」= 折ってよい所で折れた / 「×」= それ以外の所（入りきらなくて、言葉の途中）で折れた。
  「/」でも不自然なことがある（例: 盛り／上がって）ので、文を直したら、目で読んで確かめる。直す場所は game/js/ui/phrases.js の WORDS など。
「横」で始まる行 = 横に動いてしまう入れ物・枠の外へ出た文字（Safari だけで起きるものがある。2026-12-29: 本文が横に 13〜42px ずれて動いた）。
自動の検査は tools/host_tests/test_safari_ui.py（この道具の collect を使う）。
なぜ要るか: 日本語を言葉のまとまりで折る機能（word-break: auto-phrase）は Chrome にだけある。Chrome のスマホ表示では、iPhone の折れ方は分からない
  （2026-12-29 のご指摘「全音／と半音」。直し = game/js/ui/phrases.js）。
最初の1回だけ、safari_page.swift を組み立てる（swiftc。Mac の開発の道具が要る）。画面の外の窓で動くので、画面には何も出ない。音は止めてある。
"""
import argparse
import functools
import hashlib
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1")
# 折れた行の一覧: 文の1文字ずつの場所を調べて、縦の位置が変わった所で分ける（隠れた部品・縦書き・目印の文字は数えない）。戻り値: [行の並び, 言葉の途中で折れた行の番号] の並び
LINES = r"""
(() => { const out = [], seen = new Set();
  const vis = (e) => { for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.visibility === 'hidden' || c.display === 'none' || +c.opacity === 0) return false; } return true; };
  const chk = (b) => { if (seen.has(b) || /vertical/.test(getComputedStyle(b).writingMode)) return; seen.add(b); const nodes = [];
    const walk = (e) => { for (const n of e.childNodes) { if (n.nodeType === 3) { if (n.data) nodes.push(n); }
      else if (n.nodeType === 1) { if (n.tagName === 'BR') nodes.push(null); else if (getComputedStyle(n).display === 'inline') walk(n); else { nodes.push(null); chk(n); } } } };
    walk(b);
    const r = document.createRange(); let lines = [], bad = [], cur = '', y = null, can = true;
    const push = () => { if (cur.trim()) lines.push(cur.trim()); cur = ''; y = null; };
    const flush = () => { push(); const q = b.getBoundingClientRect(); if (lines.length > 1 && q.width > 1 && q.height > 1 && vis(b) && !b.closest('[aria-hidden=true]')) out.push([lines, bad]); lines = []; bad = []; can = true; };
    for (const n of nodes) { if (!n) { flush(); continue; }
      for (let i = 0; i < n.data.length; i++) { const c = n.data[i]; if (c === '\u200b') { can = true; continue; } if (/[\ufeff\u2060]/.test(c)) continue; if (/[ \n\t]/.test(c)) can = true;
        r.setStart(n, i); r.setEnd(n, i + 1); const q = r.getClientRects(); if (!q.length) continue;
        const z = q[q.length - 1]; if (/\s/.test(c) && c !== '\u00a0' && (z.width === 0 || !cur)) continue;
        const yy = (z.top + z.bottom) / 2; if (y !== null && Math.abs(yy - y) > Math.max(6, z.height * 0.6)) { push(); if (!can) bad.push(lines.length); }
        cur += c === '\u00a0' ? ' ' : c; y = y === null ? yy : y; if (!/[ \n\t]/.test(c)) can = false; } }
    flush(); };
  for (const root of [...document.querySelectorAll(ROOT)]) if (vis(root) && root.getBoundingClientRect().width > 1) chk(root);
  return out; })()
"""
# 横のはみ出し: 縦に動かすつもりの入れ物が、横にも動く・文字が、枠の外へ出る（駒の列・上のバー・道具の行・ピアノロールは、横に動かすものなので除く）
WIDE = r"""
(() => { const out = [], name = (e) => (e.id ? '#' + e.id : '.' + String(e.className).trim().split(/\s+/).join('.'));
  for (const e of document.querySelectorAll('body *')) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || !/auto|scroll/.test(c.overflowX) || e.matches('#tray, #tray-tools, .tb-right, .ms-scroll, .cl-scroll')) continue;
    if (e.clientWidth < 2 || e.scrollWidth <= e.clientWidth + 1) continue; const was = e.scrollLeft; e.scrollLeft = 9999; const n = e.scrollLeft; e.scrollLeft = was; if (n > 1) out.push('横に動く ' + name(e) + ' ' + Math.round(n) + 'px'); }
  for (const e of document.querySelectorAll('#ui *, #splash *')) { if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.replace(/[\u200b\ufeff\s]/g, ''))) continue; const q = e.getBoundingClientRect(); if (q.width < 2 || q.height < 2 || e.closest('[aria-hidden=true]')) continue;
    let a = 0, b = innerWidth, skip = false; for (let p = e; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p); if (c.visibility === 'hidden' || c.display === 'none' || +c.opacity < 0.05 || c.textOverflow === 'ellipsis' || (/auto|scroll/.test(c.overflowX) && p.scrollWidth > p.clientWidth + 2)) { skip = true; break; }
      if (c.overflowX !== 'visible') { const z = p.getBoundingClientRect(); a = Math.max(a, z.left); b = Math.min(b, z.right); } }
    if (skip) continue; const r = document.createRange(); r.selectNodeContents(e); for (const z of r.getClientRects()) if (z.width > 1 && (z.right > b + 1.5 || z.left < a - 1.5)) { out.push('横に切れる 「' + e.textContent.replace(/[\u200b\ufeff]/g, '').trim().slice(0, 20) + '」 ' + Math.round(Math.max(z.right - b, a - z.left)) + 'px'); break; } }
  return [...new Set(out)]; })()
"""
PARTS = ["outer", "theory", "slides", "howto", "play", "tricks", "study"]
ENGINE = os.environ.get("CHORDTOY_WEBKIT", "")          # 別の版の WebKit（Release フォルダ）。--engine か、この環境変数で
PHRASES = "27"          # 折れ方の確かめ方（?phrases=）。27 = Safari 27.0〜27.2（ユーザーの iPhone）の「記号の直後ならどこでも折る」不具合をまねる。この Mac のエンジンは 18.6 で、そのままでは出ない（2026-12-29）
NO_TAIL, NO_HEAD = "（「『【［([＃", "、。，．,.）」』】］)]：；:;？！?!…‥ー〜～々"          # 行の終わり・行の頭に来てはいけない文字（目印があっても、来ていたら × にする）
# 技の詳細: 全部の技の、全部の形を盤に並べて、出た技（名前と形ごとに1つ）
TRICK_BOARDS = r"""
const { PATTERNS, analyze } = await import('/js/core/tricks.js'), T = __app.table, seen = new Set(), out = [];
const pick = (st, pr) => { for (const n of pr || []) { const c = T.byName(n); if (c) return c.id; } return null; };
for (const p of PATTERNS) { if (!p.steps) continue; const base = p.steps.map((st, k) => pick(st, (p.prefer || [])[k]));
  for (const more of [[], ...(p.extend || []).map((x) => x.steps.map((st, k) => pick(st, (p.prefer || [])[base.length + k])))]) { const ids = [...base, ...more]; if (ids.some((x) => !x)) continue;
    for (let at = 0; at + ids.length <= 8; at++) { const b = Array(8).fill(null); ids.forEach((id, k) => { b[at + k] = id; }); const r = analyze(b, T);
      for (const ins of [...r.instances, ...(r.oddities || [])]) { const key = `${ins.kind}|${ins.name}|${ins.variant || ins.sub || ''}`; if (!seen.has(key)) { seen.add(key); out.push(ins); } } } } }
window.__ins = out; return out.length;
"""


def build():
    """ safari_page.swift → 実行できるもの（作ったものは、キャッシュのフォルダに置く。元が変わったら作り直す） """
    src = os.path.join(HERE, "safari_page.swift")
    with open(src, "rb") as f:
        key = hashlib.sha256(f.read()).hexdigest()[:12]
    folder = os.path.expanduser("~/Library/Caches/ChordToy")
    exe = os.path.join(folder, "safari_page-" + key)
    if os.access(exe, os.X_OK):
        return exe
    os.makedirs(folder, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        # 開発の道具に、モジュールの定義が二重に入っている不具合の回避（tools/gm_synth/build.sh と同じ）
        with open(os.path.join(tmp, "empty.modulemap"), "w") as f:
            f.write("// empty\n")
        overlay = os.path.join(tmp, "overlay.yaml")
        with open(overlay, "w") as f:
            json.dump({"version": 0, "case-sensitive": "false", "roots": [{
                "type": "directory", "name": "/Library/Developer/CommandLineTools/usr/include/swift",
                "contents": [{"type": "file", "name": "module.modulemap", "external-contents": os.path.join(tmp, "empty.modulemap")}]}]}, f)
        base = ["swiftc", "-swift-version", "5", "-O", src, "-o", exe]
        for extra in ([], ["-vfsoverlay", overlay, "-Xcc", "-ivfsoverlay", "-Xcc", overlay]):
            r = subprocess.run(base + extra, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            if r.returncode == 0 and os.access(exe, os.X_OK):
                return exe
    sys.exit("safari_page.swift を組み立てられませんでした（swiftc が要ります）:\n" + r.stdout.decode("utf-8", "replace")[-800:])


class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):          # ページを閉じた瞬間に、読みかけの通信が切れるのは、失敗ではない（Traceback を出さない）
        if not isinstance(sys.exc_info()[1], (ConnectionResetError, BrokenPipeError)):
            super().handle_error(request, client_address)


class Page:
    """ Safari と同じエンジンの、1つのページ """
    def __init__(self, w, h):
        env = dict(os.environ, WK_W=str(w), WK_H=str(h), WK_UA=UA if w < 900 else "")
        if ENGINE:                                             # 取り寄せた、別の版の WebKit で動かす（--engine）
            env.update({k: ENGINE for k in ("DYLD_FRAMEWORK_PATH", "DYLD_LIBRARY_PATH", "__XPC_DYLD_FRAMEWORK_PATH", "__XPC_DYLD_LIBRARY_PATH")})
        self.p = subprocess.Popen([build()], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
        json.loads(self.p.stdout.readline().decode("utf-8"))

    def cmd(self, **o):
        self.p.stdin.write((json.dumps(o) + "\n").encode("utf-8"))
        self.p.stdin.flush()
        r = json.loads(self.p.stdout.readline().decode("utf-8"))
        if "error" in r:
            raise RuntimeError(r["error"])
        return r

    def js(self, code):
        return self.cmd(js=code).get("value")

    def get(self, expr):
        return json.loads(self.js("return JSON.stringify(%s)" % expr) or "null")

    def wait(self, expr, seconds=40):
        end = time.time() + seconds
        while time.time() < end:
            try:
                if self.get("!!(%s)" % expr):
                    return
            except RuntimeError:
                pass                                       # まだ読み込みの途中
            time.sleep(0.2)
        raise RuntimeError("待ち時間切れ: " + expr)

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(5)
        except Exception:
            self.p.kill()


# 体験の外の画面: 起動の画面は、開き方ごとに文がちがう / 調査の、続きから・お断り・中断・終わりは、部品をじかに出す
SPLASH = [("splash", ""), ("splash-rec", "rec=1"), ("splash-recnov", "rec=novice&pid=B01"), ("splash-pilot", "study=pilot"), ("splash-main", "study=main&pid=P101")]
OUTER = [
    ("out-resume", "u.resume({ when: '12月30日 10:00', label: T.PHASE_LABEL.post_prac, pid: 'P105', onContinue() {}, onFresh() {} })"),
    ("out-resume-done", "u.resume({ when: '12月30日 10:00', pid: 'P105', done: true, onContinue() {}, onFresh() {} })"),
    ("out-resume-other", "u.resume({ when: '12月30日 10:00', pid: 'P105', other: 'P106', onContinue() {}, onFresh() {} })"),
    ("out-declined", "u.page({ title: T.DECLINED.title, paras: T.DECLINED.paras, actions: [] })"),
    ("out-pause", "u.pauseNotice()"),
    ("out-end", "u.closeNotice(); u.page({ title: T.END_TEXT.title, paras: [...T.END_TEXT.paras, T.END_TEXT.sent, T.END_TEXT.saved, T.END_TEXT.file], actions: [] })"),
]


def collect(w, h, parts, shot=""):
    """ 画面を順に開いて集める → (折れた文 [(画面, 行の並び, 言葉の途中で折れた行の番号)], 横のはみ出し {内容: [画面]}, 点検した画面の数) """
    srv = Server(("127.0.0.1", 0), functools.partial(Files, directory=os.path.join(ROOT, "game")))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    pg, rows, seen, wide, count = Page(w, h), [], set(), {}, [0]

    def look(tag, root="#ui"):
        count[0] += 1
        for t in pg.get(WIDE):
            wide.setdefault(t, []).append(tag)
        for lines, bad in pg.get(LINES.replace("ROOT", json.dumps(root))):
            bad = sorted(set(bad) | {i for i in range(1, len(lines)) if lines[i][0] in NO_HEAD or lines[i - 1][-1] in NO_TAIL})
            if tuple(lines) not in seen:
                seen.add(tuple(lines))
                rows.append((tag, lines, bad))
        if shot:
            pg.cmd(shot=os.path.join(shot, tag + ".png"), scale=2)
    try:
        if "outer" in parts:
            for tag, q in SPLASH:
                pg.cmd(load="http://127.0.0.1:%d/index.html?fresh=1&cloud=off&phrases=%s&%s" % (srv.server_port, PHRASES, q))
                pg.wait("window.__ready && window.__app")
                time.sleep(0.3)
                look(tag, "#splash")
            pg.js("await __app.begin(false)")                     # いま開いているのは、調査（本番）の起動の画面
            time.sleep(0.6)
            for tag, code in OUTER:
                pg.js("const T = await import('/js/game/study/texts.js'), u = __app.study.ui; %s; return 1" % code)
                time.sleep(0.15)
                look(tag, "body")
            for ph in json.loads(pg.js("const T = await import('/js/game/study/texts.js'); return JSON.stringify(Object.keys(T.PHASE_TEXT))")):
                pg.js("const T = await import('/js/game/study/texts.js'), F = await import('/js/game/study/flow.js'), x = T.PHASE_TEXT['%s'], k = F.kindOf('%s'); "
                      "__app.study.ui.opener({ kind: k, big: x.big, n: x.n, title: k === 'ask' ? '' : x.title, line: x.line, ms: 1e8 }); return 1" % (ph, ph))
                time.sleep(0.5)
                look("door-" + ph, "#study-opener")
            pg.js("__app.study.ui.closeOpener()")
        pg.cmd(load="http://127.0.0.1:%d/index.html?slides=0&tour=0&hints=0&cloud=off&phrases=%s" % (srv.server_port, PHRASES))
        pg.wait("window.__ready && window.__app")
        pg.js("await __app.begin(false)")                         # false = 音の部品を作らない（Mac から音を鳴らさない）
        time.sleep(0.8)
        if "theory" in parts:
            pg.js("__app.theory.open({ chapter: 'c1', index: 0 })")
            time.sleep(0.8)
            for cid, n in json.loads(pg.js("const m = await import('/js/game/theory_course.js'); return JSON.stringify(m.CHAPTERS.map((c) => [c.id, c.cards.length]))")):
                for i in range(n):
                    pg.js("__app.theory.start('%s', %d)" % (cid, i))
                    time.sleep(0.12)
                    look("%s-%d" % (cid, i + 1), "#theory .th-card")
            pg.js("__app.theory.close()")
        if "slides" in parts:
            for sid in pg.get("__stages.map((s) => s.id)"):
                pg.js("const s = __stages.find((x) => x.id === '%s'); __app.startStage(s, 'tutorial'); __app.slides.open(s, { index: 0 });" % sid)
                time.sleep(0.25)
                for i in range(pg.get("__app.slides.count")):
                    pg.js("__app.slides.go(%d)" % i)
                    time.sleep(0.1)
                    look("%s-%d" % (sid, i + 1), "#slides .sl-card")
                pg.js("__app.slides.close()")
            pg.js("__app.showTitle()")
            time.sleep(0.4)
        if "howto" in parts:
            pg.js("__app.howto.open(0)")
            time.sleep(0.3)
            for i in range(12):
                pg.js("__app.howto.go(%d)" % i)
                time.sleep(0.12)
                look("howto-%d" % (i + 1), "#howto .ht-card")
            pg.js("__app.howto.close()")
        if "play" in parts:
            for tag, code in (("title", "__app.showTitle()"), ("stages", "__app.showStages()"), ("melodies", "__app.showMelodies()"), ("trials", "__app.showTrials()"), ("free", "__app.startStage(__free(), 'free')"), ("attack", "__app.startStage(__challenge(), 'challenge')")):
                pg.js(code)
                time.sleep(0.6)
                look(tag)
            for kind, mode in (("__stages", "tutorial"), ("__melodies", "melody"), ("__trials", "trial")):
                for i in range(pg.get(kind + ".length")):
                    pg.js("__app.startStage(%s[%d], '%s')" % (kind, i, mode))
                    pg.js("document.body.classList.add('guide-open')")
                    time.sleep(0.3)
                    look("%s-%d" % (mode[:5], i))
                    pg.js("document.body.classList.remove('guide-open')")
        if "tricks" in parts:
            pg.js("__app.startStage(__free(), 'free')")
            time.sleep(0.6)
            for i in range(pg.js(TRICK_BOARDS)):
                pg.js("__app.trickDetail.close(); __app.trickDetail.show(__ins[%d])" % i)
                time.sleep(0.12)
                look("trick-%d" % i, "#trickdetail")
            pg.js("__app.trickDetail.close()")
        if "study" in parts:                                                   # 参加者に見せる画面（パイロットの順番で、全部の段階）
            pg.cmd(load="http://127.0.0.1:%d/index.html?study=pilot&fresh=1&slides=0&tour=0&opener=0&cloud=off&phrases=%s" % (srv.server_port, PHRASES))
            pg.wait("window.__ready && window.__app")
            pg.js("await __app.begin(false)")
            time.sleep(0.8)
            look("st-hello")
            for ph in json.loads(pg.js("const m = await import('/js/game/study/flow.js'); return JSON.stringify(m.PHASES)")):
                if ph in ("result", "end"):
                    pg.js("__app.study.devFill()")                             # 結果の画面は、にせの答えで
                pg.js("__app.study.devJump('%s')" % ph)
                time.sleep(0.4)
                look("st-" + ph)
                for _ in range(3):                                              # 案内のページの次（課題・問題・質問の2ページ目）
                    if not pg.js("const b = [...document.querySelectorAll('#study .st-btn')].find((x) => x.offsetParent && !x.disabled && /始|次|進|答え/.test(x.textContent)); if (b) b.click(); return !!b"):
                        break
                    time.sleep(0.4)
                    look("st-" + ph)
                    if pg.get("__app.study.phase") != ph:
                        break
    finally:
        pg.close()
        srv.shutdown()
    return rows, wide, count[0]


def show(lines, bad):
    """ 行の並び → 「 / 」（折ってよい所）・「 × 」（言葉の途中）でつないだ1行 """
    return lines[0] + "".join((" × " if i in bad else " / ") + x for i, x in enumerate(lines) if i)


def main():
    ap = argparse.ArgumentParser(description="iPhone の Safari と同じエンジンで、文の折れ方を書き出す")
    ap.add_argument("size", nargs="?", default="402x654", help="画面の大きさ（既定: 402x654 = iPhone で、上下の帯が出ているとき）")
    ap.add_argument("parts", nargs="*", help=" / ".join(PARTS) + "。なければ全部")
    ap.add_argument("--shot", default="", help="画面を撮って入れるフォルダ")
    ap.add_argument("--engine", default=ENGINE, help="別の版の WebKit で動かす（archives.webkit.org の Release フォルダ）。まねでなく、本物の折れ方を見る")
    o = ap.parse_args()
    if o.engine:
        globals().update(ENGINE=os.path.abspath(o.engine), PHRASES="")
    parts = o.parts
    if "x" not in o.size or not o.size.split("x")[0].isdigit():          # 大きさを省いて、画面の名前から始めたとき
        parts, o.size = [o.size] + parts, "402x654"
    w, h = (int(x) for x in o.size.split("x"))
    if o.shot:
        os.makedirs(o.shot, exist_ok=True)
    rows, wide, count = collect(w, h, parts or PARTS, o.shot)
    for tag, lines, bad in rows:
        print("%-10s %s" % (tag, show(lines, bad)))
    for t, tags in wide.items():
        print("横 %s … %s%s" % (t, "・".join(tags[:4]), " など %d 画面" % len(tags) if len(tags) > 4 else ""))
    print("点検した画面: %d ／ 折れた文: %d ／ 言葉の途中で折れた文: %d ／ 横のはみ出し: %d（%dx%d・Safari と同じエンジン）" % (count, len(rows), sum(1 for r in rows if r[2]), len(wide), w, h))


if __name__ == "__main__":
    main()
