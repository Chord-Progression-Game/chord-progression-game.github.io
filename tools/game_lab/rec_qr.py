#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
記録用リンク（合言葉つき）の QR コードの、印刷できる画像を作る。黒い背景に、白い QR コード・白い文字。2026-12-09
  上に「プレイデータ記録用URL」・まん中に大きな QR コード・右下に注意書き（SNS など、不特定多数が見られる場所に載せないでください）。
  リンクは、被験者が「初心者か経験者かを、自分で選ぶ」形（?rec=1&k=合言葉）。呼び名を決めて渡すときは --cohort と --pid を付ける。
  A4 の縦・横（そのまま印刷できる）:  PNG（300 dpi。2480×3508 / 3508×2480。大きさの情報つき）と PDF（A4 ちょうど。文字・QR は、ベクター）。
  印刷は、PDF をおすすめ（「実際のサイズ」で、A4 に収まる）。プリンターは、紙のふちの数 mm には、印刷できないので、まわりに細い白いふちが出る（余白なし印刷のできるプリンターなら、出ない）。

使い方:
  python3 tools/game_lab/rec_qr.py                    → docs/screens/261209/ に、A4 縦・横の PNG と PDF（4つ）を作り、読み取れるか確かめる
  python3 tools/game_lab/rec_qr.py --layout a4l       → A4 横だけ（a4p = 縦 / a4l = 横 / screen = 画面用 16:9 の PNG）
  python3 tools/game_lab/rec_qr.py --out-dir 別の場所 [--name 名前の頭] [--ecc Q] [--site https://…/] [--no-check]
  python3 tools/game_lab/rec_qr.py --cohort novice --pid B01       → 初心者として始まり、呼び名が B01 になるリンク（名前の頭に _B01 が付く）
  python3 tools/game_lab/rec_qr.py --study main --name study_qr --out-dir docs/screens/261229                    → 学習調査のリンク（参加者番号は、画面が決める）
  python3 tools/game_lab/rec_qr.py --study main --pid P01 P02 P03 --name study_qr --out-dir docs/screens/261229    → 1人1枚。1つの PDF に、番号の数だけのページ（左下に参加者番号。紙を取り違えないように）

合言葉は、この Mac の ~/Library/Application Support/ChordToy/rec.json（tools/game_lab/rec_cloud.py setup が作る）から読む。
リポジトリには、書かない。画像・PDF には、合言葉が入る（QR コードの中）ので、docs/screens/261209/ は、.git/info/exclude に入れてある（GitHub に上がらない）。
合言葉を替えたら（rec_cloud.py setup --new）、ここで作ったものは、作り直す（古い QR コードのリンクは、使えなくなる）。
読み取りの確認は、macOS の Vision（osascript -l JavaScript）。ほかの OS では、確認を省く。
"""
import argparse
import base64
import html
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "host_tests"))
from qrcode_min import make_qr, version_of  # noqa: E402
from rec_collect import load_rec_config  # noqa: E402
from rec_cloud import SITE  # noqa: E402

OUT_DIR = os.path.join(ROOT, "docs", "screens", "261209")
NAME = "33_play_data_qr"
TITLE = "プレイデータ記録用URL"
NOTE = "※このQRコード及びURLはSNSなど不特定多数が閲覧できるような環境にアップロードしないでください。"
NOTE_LINES = ["※このQRコード及びURLは", "SNSなど不特定多数が", "閲覧できるような環境に", "アップロードしないでください。"]      # 画面・紙では、ここで改行する（つなぐと NOTE と同じ文）
PLACE_LINES = []                                 # 学習調査の紙（--study）だけ: 始める場所のお願い（2026-12-31。テレビや部屋の音が大きい所では、学習に影響が出そうだった）。縦 = 題の下に1行・横 = 左の段に3行
STUDY_PLACE = ["静かで音を出せる", "場所で始めて", "ください。"]
QUIET = 4                                        # QR コードのまわりの余白（点 4つぶん。規格どおり）
DPI = 300                                        # 紙の画像は、300 dpi（A4 = 2480×3508 点）。下の大きさは、すべて、この点（px）で決める
# 画像の大きさ・ものの場所（300 dpi の点。w × h = 紙の大きさ / mod = QR の点1つの大きさ（整数 → 縁がにじまない）/ qr_top = 黒い点の上の端（None = 紙のまん中）
#   title_* = 題の上の位置・文字の大きさ / note_* = 注意書きの右・下の余白・文字の大きさ。紙のふちから 10 mm（118 点）以上あけて、プリンターのふちに、かからないようにした
LAYOUTS = {
    "a4p": dict(name="A4_portrait", w=2480, h=3508, mod=48, qr_top=None, title_top=260, title_fs=160, note_right=160, note_bottom=190, note_fs=52, place=dict(top=458, fs=78), paper="A4 縦（210×297 mm）", pdf=True),
    "a4l": dict(name="A4_landscape", w=3508, h=2480, mod=37, qr_top=None, title_top=130, title_fs=130, note_right=150, note_bottom=120, note_fs=46, place=dict(top=470, fs=78, left=150), paper="A4 横（297×210 mm）", pdf=True),
    "screen": dict(name="screen", w=2560, h=1440, mod=26, qr_top=256, title_top=56, title_fs=92, note_right=80, note_bottom=60, note_fs=36, paper="画面用 16:9（2560×1440）", pdf=False),
}
DEFAULT_LAYOUTS = ["a4p", "a4l"]

VISION_JS = r"""
ObjC.import('Foundation'); ObjC.import('Vision');
function run(argv) {
  var url = $.NSURL.fileURLWithPath(argv[0]);
  var handler = $.VNImageRequestHandler.alloc.initWithURLOptions(url, $({}));
  var req = $.VNDetectBarcodesRequest.alloc.init;
  var ok = handler.performRequestsError($([req]), Ref());
  var res = req.results, n = res ? res.count : 0, out = [];
  for (var i = 0; i < n; i++) { var o = res.objectAtIndex(i); out.push(ObjC.unwrap(o.symbology) + '\t' + ObjC.unwrap(o.payloadStringValue)); }
  return ok ? out.join('\n') : 'ERROR';
}
"""


def build_url(site, key, cohort="", pid="", study=""):
    site = site.rstrip("/") + "/"
    if study:                                                                # 学習調査（?study=pilot / main）。参加者番号は、画面が決める（pid があれば、それ）
        return "%s?study=%s%s&k=%s" % (site, study, ("&pid=" + pid) if pid else "", key)
    if cohort:
        return "%s?rec=%s%s&k=%s" % (site, cohort, ("&pid=" + pid) if pid else "", key)
    return "%s?rec=1&k=%s" % (site, key)


def qr_path(modules, quiet=QUIET):
    """ 黒い点を、横につながる長方形にまとめた SVG の道すじ（点の1つぶん = 1×1）"""
    parts = []
    for y, row in enumerate(modules):
        x = 0
        while x < len(row):
            if row[x]:
                x0 = x
                while x < len(row) and row[x]:
                    x += 1
                parts.append("M%d %dh%dv1h-%dz" % (x0 + quiet, y + quiet, x - x0, x - x0))
            else:
                x += 1
    return "".join(parts)


def positions(modules, lay):
    """ QR コードの入れ物（余白つき）の左上と大きさ（300 dpi の点）。黒い点の部分が、紙の左右のまん中に来る """
    n = len(modules)
    mod = lay["mod"]
    side = (n + 2 * QUIET) * mod
    left = (lay["w"] - side) // 2
    qr_top = lay["qr_top"] if lay["qr_top"] is not None else (lay["h"] - n * mod) // 2
    return {"n": n, "mod": mod, "side": side, "left": left, "top": qr_top - QUIET * mod, "qr_top": qr_top}


def make_html(modules, lay, pdf=False, label=""):
    """ pdf=False: 画面（PNG）用。1点 = 1px / pdf=True: 紙（PDF）用。1点 = 25.4/300 mm（A4 ちょうどの 1ページ）。label: 左下に出す参加者番号（なければ、出さない）"""
    return make_book([(modules, label)], lay, pdf)


def make_book(sheets, lay, pdf=True):
    """ 何枚かを、1つの文書に（1枚 = 1ページ）。sheets: [(QR の点, 参加者番号), …]（QR の大きさは、どれも同じであること）"""
    p = positions(sheets[0][0], lay)
    if any(len(m) != p["n"] for m, _ in sheets):
        raise ValueError("QR コードの大きさが、そろっていません")
    px = "calc(25.4mm / %d)" % DPI if pdf else "1px"
    if pdf:                                                                  # A4 は、ちょうど 210×297 mm
        pw, ph = ("210mm", "297mm") if lay["w"] < lay["h"] else ("297mm", "210mm")
    else:
        pw, ph = "%dpx" % lay["w"], "%dpx" % lay["h"]

    def u(v):
        return "calc(var(--px) * %d)" % v
    return """<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>%(title)s</title>
<style>
  :root { --px: %(px)s; }
  @page { size: %(pw)s %(ph)s; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; width: %(pw)s; background: #000; color: #fff; }
  body { font-family: -apple-system, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif; }
  section { position: relative; width: %(pw)s; height: %(ph)s; overflow: hidden; break-inside: avoid; }
  section + section { break-before: page; }
  h1 { position: absolute; top: %(t_top)s; left: 0; right: 0; margin: 0; text-align: center; font-size: %(t_fs)s; font-weight: 800; letter-spacing: 0.06em; line-height: 1.2; }
  svg { position: absolute; left: %(left)s; top: %(top)s; width: %(side)s; height: %(side)s; shape-rendering: crispEdges; }
  .note { position: absolute; right: %(n_right)s; bottom: %(n_bottom)s; margin: 0; text-align: right; white-space: nowrap; font-size: %(n_fs)s; font-weight: 500; line-height: 1.65; }
%(place)s  .pid { position: absolute; left: %(n_right)s; bottom: %(n_bottom)s; margin: 0; font-size: %(n_fs)s; font-weight: 500; line-height: 1.3; }
  .pid b { display: block; font-size: 2.6em; font-weight: 800; letter-spacing: 0.04em; line-height: 1.15; }
</style>
%(body)s""" % {"title": html.escape(TITLE), "px": px, "pw": pw, "ph": ph, "body": "".join(sheet_html(m, label, lay) for m, label in sheets), "place": place_css(lay, u),
       "t_top": u(lay["title_top"]), "t_fs": u(lay["title_fs"]), "left": u(p["left"]), "top": u(p["top"]), "side": u(p["side"]),
       "n_right": u(lay["note_right"]), "n_bottom": u(lay["note_bottom"]), "n_fs": u(lay["note_fs"])}


def place_css(lay, u):
    q = lay.get("place") if PLACE_LINES else None
    if not q:
        return ""
    side = "left: %s; text-align: left;" % u(q["left"]) if "left" in q else "left: 0; right: 0; text-align: center;"          # QR のまわりの余白（点4つぶん）には、かからない場所
    return "  .place { position: absolute; top: %s; %s margin: 0; white-space: nowrap; font-size: %s; font-weight: 700; line-height: 1.45; }\n" % (u(q["top"]), side, u(q["fs"]))


def sheet_html(modules, label="", lay=None):
    vb = len(modules) + 2 * QUIET
    q = (lay or {}).get("place") if PLACE_LINES else None
    place = '<p class="place">%s</p>\n' % ("<br>" if "left" in q else "").join(html.escape(x) for x in PLACE_LINES) if q else ""
    pid = '<p class="pid">参加者番号<b>%s</b></p>\n' % html.escape(label) if label else ""
    return """<section>
<h1>%s</h1>
<svg viewBox="0 0 %d %d" role="img" aria-label="QR code"><path d="%s" fill="#fff"/></svg>
%s%s<p class="note">%s</p>
</section>
""" % (html.escape(TITLE), vb, vb, qr_path(modules), place, pid, "<br>".join(html.escape(x) for x in NOTE_LINES))


def add_png_dpi(path, dpi=DPI):
    """ PNG に「1 mあたりの点の数」（pHYs）を書く。印刷ソフトで「実際のサイズ」にすると、A4 ちょうどになる """
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("PNG ではありません")
    pos = 8 + 4 + 4 + 13 + 4                                                 # 署名 + IHDR のかたまり（長さ・名前・中身 13・検査）のあと
    if b"pHYs" in data[:pos + 64]:
        return
    ppm = round(dpi / 0.0254)
    body = struct.pack(">IIB", ppm, ppm, 1)
    chunk = struct.pack(">I", len(body)) + b"pHYs" + body + struct.pack(">I", zlib.crc32(b"pHYs" + body) & 0xFFFFFFFF)
    with open(path, "wb") as f:
        f.write(data[:pos] + chunk + data[pos:])


def png_size(path):
    with open(path, "rb") as f:
        d = f.read(24)
    return struct.unpack(">II", d[16:24])


def png_dpi(path):
    """ PNG に書いてある dpi（なければ None）"""
    with open(path, "rb") as f:
        data = f.read(200)
    i = data.find(b"pHYs")
    if i < 0:
        return None
    x, _y, unit = struct.unpack(">IIB", data[i + 4:i + 13])
    return round(x * 0.0254) if unit == 1 else None


def pdf_info(path):
    """ → (ページ数, 紙の大きさ mm) 。Chrome が書く PDF の、ページの一覧と MediaBox を、そのまま読む """
    with open(path, "rb") as f:
        data = f.read()
    pages = len(re.findall(rb"/Type\s*/Page(?![s\w])", data))
    m = re.search(rb"/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s*\]", data)
    size = None
    if m:
        w, h = float(m.group(3)) - float(m.group(1)), float(m.group(4)) - float(m.group(2))
        size = (round(w * 25.4 / 72, 1), round(h * 25.4 / 72, 1))
    return pages, size


def render(modules, lay, png=None, pdf=None, label=""):
    render_book([(modules, label)], lay, png, pdf)


def render_book(sheets, lay, png=None, pdf=None):
    from chrome_driver import ChromeSession, chrome_available
    if not chrome_available():
        raise SystemExit("Chrome（/Applications/Google Chrome.app）が見つかりません。画像は作れません。")
    tmp = tempfile.mkdtemp()
    try:
        with ChromeSession(width=lay["w"], height=lay["h"], dpr=1) as ch:
            if png:
                page = os.path.join(tmp, "qr_png.html")
                with open(page, "w", encoding="utf-8") as f:
                    f.write(make_book(sheets[:1], lay, pdf=False))
                ch.open("file://" + page, auto_query=False)
                ch.wait_for("document.readyState === 'complete'", timeout=30)
                ch.eval("document.fonts.ready.then(() => true)")
                os.makedirs(os.path.dirname(os.path.abspath(png)), exist_ok=True)
                ch.screenshot(png)
                add_png_dpi(png)
            if pdf:
                page = os.path.join(tmp, "qr_pdf.html")
                with open(page, "w", encoding="utf-8") as f:
                    f.write(make_book(sheets, lay, pdf=True))
                ch.open("file://" + page, auto_query=False)
                ch.wait_for("document.readyState === 'complete'", timeout=30)
                ch.eval("document.fonts.ready.then(() => true)")
                wmm, hmm = (210, 297) if lay["w"] < lay["h"] else (297, 210)
                r = ch.cdp.call("Page.printToPDF", {"paperWidth": wmm / 25.4, "paperHeight": hmm / 25.4, "marginTop": 0, "marginBottom": 0, "marginLeft": 0, "marginRight": 0,
                                                    "printBackground": True, "preferCSSPageSize": True, "displayHeaderFooter": False})
                os.makedirs(os.path.dirname(os.path.abspath(pdf)), exist_ok=True)
                with open(pdf, "wb") as f:
                    f.write(base64.b64decode(r["data"]))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _vision(png):
    tmp = tempfile.mkdtemp()
    try:
        js = os.path.join(tmp, "vision.js")
        with open(js, "w", encoding="utf-8") as f:
            f.write(VISION_JS)
        r = subprocess.run(["osascript", "-l", "JavaScript", js, os.path.abspath(png)], capture_output=True, text=True, timeout=90)
        out = (r.stdout or "").strip()
        if r.returncode != 0 or out == "ERROR":
            return None
        return [line.split("\t", 1)[1] for line in out.splitlines() if "\t" in line]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def decode(path):
    """ 画像（PNG）か PDF の QR コードを、macOS の Vision で読む → 文字の一覧。使えなければ None。PDF は、sips で画像にしてから読む """
    if sys.platform != "darwin" or not shutil.which("osascript"):
        return None
    if path.lower().endswith(".pdf"):
        tmp = tempfile.mkdtemp()
        try:
            png = os.path.join(tmp, "page.png")
            r = subprocess.run(["sips", "-s", "format", "png", "--resampleWidth", "1800", os.path.abspath(path), "--out", png], capture_output=True, text=True, timeout=90)
            if r.returncode != 0 or not os.path.exists(png):
                return None
            return _vision(png)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    return _vision(path)


PAGES_JS = r"""
ObjC.import('AppKit'); ObjC.import('Quartz');
function run(argv) {
  var doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0])), n = doc.pageCount;
  for (var i = 0; i < n; i++) {
    var img = doc.pageAtIndex(i).thumbnailOfSizeForBox($.NSMakeSize(1600, 1600), 0);
    $.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation).representationUsingTypeProperties(4, $({})).writeToFileAtomically(argv[1] + '/' + i + '.png', true);
  }
  return String(n);
}
"""


def decode_pages(pdf):
    """ PDF の全部のページの QR コードを読む → [ページごとの文字の一覧, …]。使えなければ None """
    if sys.platform != "darwin" or not shutil.which("osascript"):
        return None
    tmp = tempfile.mkdtemp()
    try:
        js = os.path.join(tmp, "pages.js")
        with open(js, "w", encoding="utf-8") as f:
            f.write(PAGES_JS)
        r = subprocess.run(["osascript", "-l", "JavaScript", js, os.path.abspath(pdf), tmp], capture_output=True, text=True, timeout=120)
        if r.returncode != 0 or not (r.stdout or "").strip().isdigit():
            return None
        return [_vision(os.path.join(tmp, "%d.png" % i)) for i in range(int(r.stdout))]
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def mask_url(url):
    return re.sub(r"(k=)[A-Za-z0-9_-]+", lambda m: m.group(1) + "…（合言葉）", url)


def main(argv=None):
    ap = argparse.ArgumentParser(description="記録用リンク（合言葉つき）の QR コードの、印刷できる画像（A4 縦・横の PNG と PDF）を作る")
    ap.add_argument("--layout", nargs="+", default=DEFAULT_LAYOUTS, choices=sorted(LAYOUTS), help="作るもの（既定: a4p a4l。a4p = A4 縦 / a4l = A4 横 / screen = 画面用 16:9 の PNG）")
    ap.add_argument("--out-dir", default=OUT_DIR, help="保存先のフォルダ（既定: docs/screens/261209）")
    ap.add_argument("--name", default=NAME, help="ファイル名の頭（既定: %s）。あとに _A4_portrait などが付く" % NAME)
    ap.add_argument("--ecc", default="Q", choices=["L", "M", "Q", "H"], help="誤り訂正の強さ（既定 Q）")
    ap.add_argument("--site", default=SITE, help="公開ページの URL（既定: %s）" % SITE)
    ap.add_argument("--cohort", default="", choices=["", "novice", "expert"], help="決めておく種類（なければ、本人が選ぶ）")
    ap.add_argument("--study", default="", choices=["", "pilot", "main"], help="学習調査のリンク（pilot = パターン A・main = パターン B）。題は「学習調査用URL」になる")
    ap.add_argument("--pid", nargs="+", default=[], help="参加者の呼び名（--cohort か --study と一緒に。英数字・_・- で 12文字まで）。いくつか並べると、1人1枚の PDF を1つ作る（PNG は作らない）")
    ap.add_argument("--rec-config", default=None, help="合言葉の場所（既定: ~/Library/Application Support/ChordToy/rec.json）")
    ap.add_argument("--no-check", action="store_true", help="できたものを読み取って確かめるのを、省く")
    a = ap.parse_args(argv)
    cfg = load_rec_config(a.rec_config)
    if not cfg:
        print("合言葉が見つかりません。先に、python3 tools/game_lab/rec_cloud.py setup を実行してください。")
        return 1
    if a.pid and not a.cohort and not a.study:
        print("--pid は、--cohort（novice か expert）か --study（pilot か main）と一緒に付けてください。")
        return 1
    if a.study:
        global TITLE, PLACE_LINES
        TITLE, PLACE_LINES = "学習調査用URL", STUDY_PLACE
    pids = [re.sub(r"[^A-Za-z0-9_-]", "", x)[:12] for x in a.pid]
    base = a.name + ("" if not a.study else "_" + a.study if a.name != NAME else "_study_" + a.study)
    if len(pids) > 1:
        return book(a, cfg["key"], pids, base)
    pid = pids[0] if pids else ""
    url = build_url(a.site, cfg["key"], a.cohort, pid, a.study)
    modules = make_qr(url, a.ecc)
    print("QR コード: バージョン %d・%d×%d 点・誤り訂正 %s／リンク: %s" % (version_of(modules), len(modules), len(modules), a.ecc, mask_url(url)))
    base += "_" + pid if pid else ""
    bad = 0
    for key in a.layout:
        lay = LAYOUTS[key]
        png = os.path.join(a.out_dir, "%s_%s.png" % (base, lay["name"]))
        pdf = os.path.join(a.out_dir, "%s_%s.pdf" % (base, lay["name"])) if lay["pdf"] else None
        render(modules, lay, png=png, pdf=pdf, label=pid)
        w, h = png_size(png)
        print("■ %s" % lay["paper"])
        print("  %s（%d×%d 点・%s dpi）" % (png, w, h, png_dpi(png)))
        if (w, h) != (lay["w"], lay["h"]):
            print("  ！ 画像の大きさが、決めた大きさ（%d×%d）と違います" % (lay["w"], lay["h"]))
            bad += 1
        if pdf:
            pages, size = pdf_info(pdf)
            print("  %s（%d ページ・紙 %s mm）" % (pdf, pages, "×".join("%g" % v for v in size) if size else "不明"))
            want = (210.0, 297.0) if lay["w"] < lay["h"] else (297.0, 210.0)
            if pages != 1 or not size or abs(size[0] - want[0]) > 1 or abs(size[1] - want[1]) > 1:
                print("  ！ PDF が、A4（%g×%g mm）の1ページになっていません" % want)
                bad += 1
        if not a.no_check:
            for path in [png] + ([pdf] if pdf else []):
                got = decode(path)
                if got is None:
                    print("  （読み取りの確認は、できませんでした: %s。macOS の Vision・sips が使えません）" % os.path.basename(path))
                elif got == [url]:
                    print("  確認: %s を読み取って、リンクと完全に一致しました。" % os.path.basename(path))
                else:
                    print("  ！ 確認に失敗: %s の読み取りが、リンクと一致しません（%d 件）。" % (os.path.basename(path), len(got)))
                    bad += 1
    return 2 if bad else 0


def book(a, key, pids, base):
    """ 1人1枚。1つの PDF に、番号の数だけのページ。できたら、全部のページを読み取って、その人のリンクかを確かめる """
    if len(set(pids)) != len(pids) or not all(pids):
        print("--pid に、同じ番号か、使えない文字だけの番号があります。")
        return 1
    urls = [build_url(a.site, key, a.cohort, pid, a.study) for pid in pids]
    sheets = [(make_qr(u, a.ecc), pid) for u, pid in zip(urls, pids)]
    print("1人1枚・%d ページ（%s）／リンクの形: %s" % (len(pids), "・".join(pids), mask_url(urls[0])))
    bad = 0
    for k in a.layout:
        lay = LAYOUTS[k]
        if not lay["pdf"]:
            continue
        pdf = os.path.join(a.out_dir, "%s_%s-%s_%s.pdf" % (base, pids[0], pids[-1], lay["name"]))
        render_book(sheets, lay, pdf=pdf)
        pages, size = pdf_info(pdf)
        want = (210.0, 297.0) if lay["w"] < lay["h"] else (297.0, 210.0)
        print("■ %s\n  %s（%d ページ・紙 %s mm）" % (lay["paper"], pdf, pages, "×".join("%g" % v for v in size) if size else "不明"))
        if pages != len(pids) or not size or abs(size[0] - want[0]) > 1 or abs(size[1] - want[1]) > 1:
            print("  ！ PDF が、A4 の %d ページになっていません" % len(pids))
            bad += 1
        if not a.no_check:
            got = decode_pages(pdf)
            if got is None:
                print("  （読み取りの確認は、できませんでした。macOS の PDFKit・Vision が使えません）")
            elif got == [[u] for u in urls]:
                print("  確認: 全部のページを読み取って、その番号のリンクと完全に一致しました。")
            else:
                print("  ！ 確認に失敗: 読み取りが、リンクと一致しないページがあります（%s）。" % "・".join(pids[i] for i in range(len(pids)) if i >= len(got) or got[i] != [urls[i]]))
                bad += 1
    return 2 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
