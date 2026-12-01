#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""筐体の設計書（docs/enclosure_plan.md）の図を作る。
   使い方: python3 docs/enclosure/make_diagrams.py && python3 docs/enclosure/render.py
   寸法は、すべて「目安」。手元のモジュール・駒を測って、ここの数字を差し替えると、図が変わる。
   座標の向き: 上面図は、上 = 奥（電子ベイの側）・下 = 手前（遊ぶ人の側）。ゲームの画面と同じ（位置1〜4 が奥の列、5〜8 が手前の列）。"""
import math
import os
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = "Hiragino Sans, Hiragino Kaku Gothic ProN, Noto Sans JP, Arial, sans-serif"
INK, DIM, FAINT, PAPER = "#1d1a16", "#6b645a", "#cfc8ba", "#fbf9f4"
ACC = "#d6951e"
RED = "#c0392b"
BLUE = "#2f6db5"
GREEN = "#3a8f5c"


class Svg:
    def __init__(self, w, h, title=None):
        self.w, self.h, self.o = w, h, []
        self.add('<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d" font-family="%s">' % (w, h, w, h, FONT))
        self.add('<rect width="100%%" height="100%%" fill="%s"/>' % PAPER)
        self.add('<defs>'
                 '<pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="8" stroke="#c0392b" stroke-width="1.2" opacity="0.5"/></pattern>'
                 '<marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#1d1a16"/></marker>'
                 '<marker id="arrw" markerWidth="8" markerHeight="8" refX="2" refY="4" orient="auto-start-reverse"><path d="M0,0 L8,4 L0,8 z" fill="#1d1a16"/></marker>'
                 '</defs>')
        if title:
            self.text(24, 38, title, 26, weight="bold")

    def add(self, s):
        self.o.append(s)

    def text(self, x, y, s, size=14, anchor="start", weight="normal", fill=INK, extra=""):
        self.add('<text x="%.1f" y="%.1f" font-size="%s" text-anchor="%s" font-weight="%s" fill="%s" %s>%s</text>' % (x, y, size, anchor, weight, fill, extra, escape(s)))

    def lines(self, x, y, rows, size=14, gap=1.5, anchor="start", fill=INK, weight="normal"):
        for i, r in enumerate(rows):
            self.text(x, y + i * size * gap, r, size, anchor, weight, fill)

    def rect(self, x, y, w, h, fill="none", stroke=INK, sw=1.2, rx=0, extra=""):
        self.add('<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="%s" fill="%s" stroke="%s" stroke-width="%s" %s/>' % (x, y, w, h, rx, fill, stroke, sw, extra))

    def line(self, x1, y1, x2, y2, stroke=INK, sw=1.2, dash=None, extra=""):
        d = ' stroke-dasharray="%s"' % dash if dash else ""
        self.add('<line x1="%.1f" y1="%.1f" x2="%.1f" y2="%.1f" stroke="%s" stroke-width="%s"%s %s/>' % (x1, y1, x2, y2, stroke, sw, d, extra))

    def poly(self, pts, fill="none", stroke=INK, sw=1.2, extra=""):
        self.add('<polygon points="%s" fill="%s" stroke="%s" stroke-width="%s" stroke-linejoin="round" %s/>' % (" ".join("%.1f,%.1f" % p for p in pts), fill, stroke, sw, extra))

    def path(self, d, fill="none", stroke=INK, sw=1.2, extra=""):
        self.add('<path d="%s" fill="%s" stroke="%s" stroke-width="%s" %s/>' % (d, fill, stroke, sw, extra))

    def circle(self, x, y, r, fill="none", stroke=INK, sw=1.2, extra=""):
        self.add('<circle cx="%.1f" cy="%.1f" r="%.1f" fill="%s" stroke="%s" stroke-width="%s" %s/>' % (x, y, r, fill, stroke, sw, extra))

    def mark(self, x, y, n, r=10):
        self.circle(x, y, r, "#ffffff", INK, 1.4)
        self.text(x, y + 4.5, str(n), 13, "middle", "bold")

    def dim_h(self, x1, x2, y, label, size=14, off=-6):
        self.line(x1, y, x2, y, INK, 1, extra='marker-start="url(#arrw)" marker-end="url(#arr)"')
        self.text((x1 + x2) / 2, y + off, label, size, "middle")

    def dim_v(self, x, y1, y2):
        self.line(x, y1, x, y2, INK, 1.2, extra='marker-start="url(#arrw)" marker-end="url(#arr)"')

    def save(self, name):
        self.add("</svg>")
        with open(os.path.join(HERE, name), "w", encoding="utf-8") as f:
            f.write("\n".join(self.o))
        print("できました:", name)


# ============================================================
# 図1: 断面図（1つのセル。実寸 10px = 1mm）。① 表向き + 足と井戸 / ② 裏向き + 浅い凹み
# ============================================================
def fig1():
    S = 10.0
    svg = Svg(1500, 1100, "図1  断面図: 駒の底から RC522 のコイルまで（1つのセル。実寸 10px = 1mm）")
    svg.text(24, 66, "RC522 の長い辺（60mm）に沿って切ったところ。左 = ヘッダの側（奥）、右 = 手前。寸法は目安（手元のモジュールを測って、差し替える）。", 15, fill=DIM)
    ox = 500.0

    def panel(oy, mode, title, items, calc):
        def X(x):
            return ox + S * x

        def Y(d):
            return oy + S * d
        svg.text(24, oy - 190, title, 21, weight="bold")
        # ---------- 天板 ----------
        if mode == "A":
            pts = [(-60, 0), (-18.5, 0), (-18.5, 2.5), (18.5, 2.5), (18.5, 0), (60, 0), (60, 3.5), (-19.5, 3.5), (-19.5, 1.5), (-32, 1.5), (-32, 2.0), (-42, 2.0), (-42, 3.5), (-60, 3.5)]
        else:
            pts = [(-60, 0), (-33, 0), (-31, 2.5), (31, 2.5), (33, 0), (60, 0), (60, 3.5), (-32, 3.5), (-32, 2.0), (-42, 2.0), (-42, 3.5), (-60, 3.5)]
        svg.poly([(X(a), Y(b)) for a, b in pts], "#d9d3c7", "#8a8272", 1.6)
        # ---------- 受け皿 ----------
        if mode == "A":
            tp = [(-47, 3.5), (-45, 3.5), (-45, 17.5), (-30, 17.5), (-30, 6.1), (22, 6.1), (22, 3.5), (24, 3.5), (24, 19.5), (-47, 19.5)]
        else:
            tp = [(-47, 3.5), (-45, 3.5), (-45, 17.5), (-19.5, 17.5), (-19.5, 6.1), (22, 6.1), (22, 3.5), (24, 3.5), (24, 19.5), (-47, 19.5)]
        svg.poly([(X(a), Y(b)) for a, b in tp], "#bdb6a8", "#7c7566", 1.4)
        # ---------- 基板 ----------
        svg.rect(X(-41), Y(3.5), S * 60, S * 1.6, "#3d6fb0", "#1f3f6e", 1.2)
        # ヘッダ（樹脂は、基板の下。ピンの先に、コネクタ）
        svg.rect(X(-41), Y(5.1), S * 8, S * 2.5, "#222", "#000", 1)
        for k in range(3):
            svg.rect(X(-39.5 + 2.54 * k) - 1.5, Y(7.6), 3, S * 1.6, "#d8b24a", "#8a6a10", 0.8)
        svg.rect(X(-42.5), Y(9.2), S * 11, S * 7.2, "#444", "#111", 1.2)
        svg.text(X(-37), Y(13.2), "コネクタ", 11, "middle", fill="#ffffff")
        if mode == "A":
            # 部品面が上: IC・コンデンサ・はんだの山（天板の裏の穴に入る）
            svg.rect(X(-31), Y(2.0), S * 7, S * 1.5, "#333", "#111", 1)
            svg.rect(X(-23), Y(2.5), S * 3, S * 1.0, "#555", "#111", 1)
            for k in range(3):
                svg.path("M%.1f,%.1f l%.1f,-%.1f l%.1f,%.1f z" % (X(-40 + 2.54 * k), Y(3.5), S * 0.7, S * 1.5, S * 0.7, S * 1.5), "#c9c9c9", "#777", 1)
            coil_d = 3.5
            cy_ = Y(coil_d) - 3
        else:
            # 部品面が下: IC・コンデンサが、基板の下に。上の面（天板に向く面）は、はんだの山だけ
            svg.rect(X(-31), Y(5.1), S * 7, S * 1.5, "#333", "#111", 1)
            svg.rect(X(-23), Y(5.1), S * 3, S * 1.0, "#555", "#111", 1)
            for k in range(3):
                svg.path("M%.1f,%.1f l%.1f,-%.1f l%.1f,%.1f z" % (X(-40 + 2.54 * k), Y(3.5), S * 0.7, S * 1.5, S * 0.7, S * 1.5), "#c9c9c9", "#777", 1)
            coil_d = 5.1
            cy_ = Y(coil_d)
        for k in range(4):
            for sgn in (-1, 1):
                svg.rect(X(sgn * (16.0 + 0.9 * k)) - 1.5, cy_, 3.2, 3, "#e0a050", "#9a6a20", 0.6)
        # フォーム
        svg.rect(X(-14), Y(5.1), S * 28, S * 1.0, "#eab1b8", "#b8707a", 1)
        # ---------- 駒 ----------
        if mode == "A":
            top = -9.0
            svg.rect(X(-28), Y(top), S * 56, S * (0 - top), "#f1e6c9", "#8a7a52", 1.4)
            svg.rect(X(-18), Y(0), S * 36, S * 2.5, "#f1e6c9", "#8a7a52", 1.4)
            tag_top = 1.6
        else:
            top = -6.5
            svg.rect(X(-28), Y(top), S * 56, S * (2.5 - top), "#f1e6c9", "#8a7a52", 1.4)
            tag_top = 1.6
        svg.rect(X(-12.5), Y(tag_top), S * 25, S * 0.3, "#58a96b", "#2d6b3c", 1.0)
        # 駒の上は、ぎざぎざで切る
        path = "M%.1f,%.1f" % (X(-28), Y(top))
        for k in range(14):
            path += " l%.1f,%.1f" % (S * 2 if k % 2 == 0 else S * 2, -S * 0.8 if k % 2 == 0 else S * 0.8)
        svg.path(path, "none", "#8a7a52", 1.2)
        # ---------- 距離の寸法 ----------
        coil_plane = coil_d
        tag_plane = 1.9
        dx = X(38) if mode == "A" else X(42)
        svg.dim_v(dx, Y(tag_plane), Y(coil_plane))
        d_total = coil_plane - tag_plane
        lab = "タグ〜コイル %.1fmm" % d_total
        ly_ = Y(9.2)
        svg.line(dx, Y(coil_plane), dx, ly_ - 18, RED, 1.2, dash="3 3")
        svg.text(dx - 110, ly_, lab, 17, weight="bold", fill=RED)
        # ---------- 番号 ----------
        marks = {
            "A": [(1, -52, 1.75), (2, 0, -4.5), (3, -6, 0.8), (4, 26, 1.5), (5, 8, 4.3), (6, -26, 0.75), (7, -37, 8.5), (8, 0, 5.6), (9, -40, 18.7)],
            "B": [(1, -52, 1.75), (2, 0, -2.0), (3, 20, 4.3), (4, 38, 1.5), (5, 8, 4.3), (6, -37, 1.0), (7, -37, 8.5), (8, 0, 5.6), (9, -40, 18.7)],
        }[mode]
        for n, mx, md in marks:
            if mode == "B" and n == 3:
                continue
            svg.mark(X(mx), Y(md), n, 9 if n in (3, 5, 8) else 10)
        # ---------- 右の欄 ----------
        lx = 1030
        svg.rect(lx - 14, oy - 168, 4, 360, ACC, ACC, 0)
        for i, (t, b) in enumerate(items):
            svg.text(lx, oy - 150 + i * 25, t, 15 if b else 14, weight="bold" if b else "normal", fill=INK if b else DIM)
        for i, c in enumerate(calc):
            svg.text(lx, oy + 205 + i * 24, c, 15, weight="bold", fill=RED)

    panel(300, "A", "① 表向き（コイルを天板に向ける）+ 駒の足を、天板の井戸に落とす", [
        ("① 天板（印刷。厚み 3.5mm）", False), ("② 駒の土台（印刷）", False), ("③ 駒の足 Ø36・高さ 2.5 と、タグ Ø25", False),
        ("④ 井戸 Ø37・深さ 2.5（0.5 の逃げ）。窓 = 1.0mm", False), ("⑤ RC522 基板（コイル面を上）", False), ("⑥ 部品の穴（IC・水晶が入る。天井 1.5mm 以上）", False),
        ("⑦ ヘッダ → コネクタ（下向き）", False), ("⑧ フォーム 1.0mm（押しつける）", False), ("⑨ 受け皿（印刷）", False),
        ("", False), ("◎ コイルに、いちばん近い", True), ("◎ 足が井戸にはまり、駒の位置が自然にそろう（±1mm）", False),
        ("△ 駒に「足」がいる。天板の穴は、0.2〜0.3mm の逃げで作る", False), ("△ 部品の高さぶん、天板の裏に穴が要る", False),
    ], ["窓 1.0 + 足の底 0.6 = 1.6mm", "（距離 0 の 約 99%）"])
    panel(790, "B", "② 裏向き（基板の裏を天板に向ける）+ 浅い凹み", [
        ("① 天板（印刷。凹みの床 = 窓 1.0mm）", False), ("② 駒の土台（平らな底。タグは底の近く）", False), ("④ 凹み 60×60・深さ 2.5（駒が、沈む）", False),
        ("⑤ RC522 基板（コイル面を下。裏を天板に）", False), ("⑥ ヘッダ側の段（はんだの山の逃げ 1.5mm）", False), ("⑦ ヘッダは、部品面（下）から差す → コネクタ", False),
        ("⑧ フォーム 1.0mm（コイルの面を押す）", False), ("⑨ 受け皿（印刷）", False),
        ("", False), ("◎ 天板の裏が、ほぼ平ら。作りやすい・失敗しにくい", True), ("◎ 駒は、平らな底でよい（足が要らない）", False),
        ("△ 基板の厚み 1.6mm ぶん、遠くなる", False), ("△ 基板の裏に銅が広がっていると、電波が弱くなる（測る）", False),
    ], ["窓 1.0 + 基板 1.6 + 駒の底 0.6 = 3.2mm", "（距離 0 の 約 96%）"])
    # 凡例
    y = 1070
    items = [("#d9d3c7", "天板"), ("#f1e6c9", "駒"), ("#58a96b", "タグ"), ("#3d6fb0", "RC522 基板"), ("#e0a050", "コイル（銅）"), ("#333333", "IC・部品"), ("#eab1b8", "フォーム"), ("#bdb6a8", "受け皿"), ("#444444", "コネクタ")]
    x = 24
    for c, n in items:
        svg.rect(x, y - 13, 18, 15, c, INK, 0.8)
        svg.text(x + 24, y, n, 14)
        x += 24 + 15 * len(n) + 22
    svg.save("enclosure_01_section.svg")


# ============================================================
# 図2: 上面図（標準案 M。350 × 240）。上 = 奥（電子ベイ）、下 = 手前
# ============================================================
def fig2():
    S = 2.5
    W, H = 1640, 1020
    svg = Svg(W, H, "図2  上面図: 標準案 M（中心の間隔 横 80mm × 縦 90mm。外形 350 × 240mm）")
    svg.text(24, 66, "上 = 奥（電子ベイ）、下 = 手前（遊ぶ人）。位置1〜4 が奥の列、5〜8 が手前の列（ゲームの画面と同じ）。リーダーの番号 = 位置の番号。寸法は目安。", 15, fill=DIM)
    ox, oy = 120.0, 130.0
    BW, BD = 350.0, 240.0

    def P(x, y):
        return ox + S * x, oy + S * y
    x0, y0 = P(0, 0)
    svg.rect(x0, y0, S * BW, S * BD, "#efe9db", INK, 2.2, rx=10)
    pitch_x, pitch_y = 80.0, 90.0
    cx0, cy0 = 55.0, 92.0
    cells = [(cx0 + pitch_x * c, cy0 + pitch_y * r, r * 4 + c + 1) for r in range(2) for c in range(4)]
    # 奥の電子ベイ
    a, b = P(0, 46)
    svg.line(a, b, a + S * BW, b, DIM, 1.4, dash="4 3")
    svg.text(a + 10, b - 3, "奥の電子ベイ（高さ 約 28mm）", 11, fill=DIM)

    def box(x, y, w, h, label, fill, size=13):
        a, b = P(x, y)
        svg.rect(a, b, S * w, S * h, fill, INK, 1.2, rx=3)
        svg.text(a + S * w / 2, b + S * h / 2 + 5, label, size, "middle")
    box(14, 6, 78, 34, "ESP32-S3 基板", "#fbe9e7")
    box(102, 6, 102, 34, "ハブ基板（8ソケット）", "#e8f0fb")
    box(214, 6, 44, 34, "3.3V・5V", "#eef7ec")
    box(266, 6, 34, 34, "LED 駆動", "#fff4d6")
    for k, lab in enumerate(["UART", "OTG", "電源"]):
        px_, py_ = P(308 + k * 14, 3)
        svg.rect(px_ - 5, py_ - 3, 11, 8, "#888", INK, 1)
    svg.text(*P(310, 20), "奥のパネル:", 12, fill=DIM)
    svg.text(*P(310, 28), "USB-C ×2・電源", 12, fill=DIM)
    # セル
    for (cx, cy, n) in cells:
        a, b = P(cx - 20, cy - 41)
        svg.rect(a, b, S * 40, S * 60, "none", BLUE, 1.5, extra='stroke-dasharray="6 4"')
        a, b = P(cx - 29, cy - 27.5)
        svg.rect(a, b, S * 58, S * 55, "url(#hatch)", "none", 0)
        a, b = P(cx - 19, cy - 17.5)
        svg.rect(a, b, S * 38, S * 35, "#f2d9a8", "#9a6a20", 1.0)
        a, b = P(cx - 20, cy - 41)
        svg.rect(a, b, S * 40, S * 6, "#222", "#000", 1)
        a, b = P(cx - 30, cy - 30)
        svg.rect(a, b, S * 60, S * 60, "none", INK, 1.7, rx=6)
        px, py = P(cx, cy)
        svg.circle(px, py, S * 12.5, "#58a96b", "#2d6b3c", 1.2)
        svg.text(px, py + 6, str(n), 18, "middle", "bold", "#ffffff")
    # ケーブルの通り道（列の間 = 横、セルの間 = 縦）
    a, b = P(8, cy0 + 30 + 1)
    svg.rect(a, b, S * 334, S * 28, "none", GREEN, 1.5, extra='stroke-dasharray="2 4"')
    svg.text(a + 8, b + 18, "ケーブルの溝（列の間）", 13, fill=GREEN)
    for gx in (95, 175, 255):
        a, b = P(gx - 7, 46)
        svg.rect(a, b, S * 14, S * (cy0 + 30 - 46 + 30), "none", GREEN, 1.3, extra='stroke-dasharray="2 4"')
    # 手前の縁（ツマミ・ボタン）
    a, b = P(0, 226)
    svg.line(a, b, a + S * BW, b, DIM, 1.2, dash="4 3")
    for k in range(3):
        px, py = P(205 + 32 * k, 233)
        svg.circle(px, py, 11, "#ffffff", INK, 1.4)
        svg.line(px, py, px + 6, py - 8, INK, 1.6)
    for k in range(2):
        px, py = P(300 + 22 * k, 233)
        svg.circle(px, py, 8, "#d6951e", INK, 1.4)
    svg.text(*P(14, 235), "手前の縁（約 14mm）: ツマミ ×3・ボタン ×2", 13, fill=DIM)
    # ネジ（禁止ゾーンの外）
    for (sx, sy) in [(12, 52), (338, 52), (12, 228), (338, 228), (175, 52), (175, 228), (95, 137), (255, 137)]:
        a, b = P(sx, sy)
        svg.circle(a, b, 5, "#888", INK, 1)
    # 分割線（半分ずつ印刷）
    a, b = P(175, 46)
    svg.line(a, b, a, b + S * 194, RED, 1.8, dash="10 5")
    svg.text(a + 8, oy + S * 128, "分割線（ありつぎ）", 13, fill=RED)
    # 寸法
    ax, ay = P(cells[0][0], cells[0][1])
    bx, by = P(cells[1][0], cells[1][1])
    cx_, cy_ = P(cells[4][0], cells[4][1])
    svg.dim_h(ax, bx, oy - 24, "中心の間隔 80mm", 14)
    svg.dim_v(ox - 30, ay, cy_)
    svg.text(ox - 38, (ay + cy_) / 2 + 5, "90mm", 14, "end")
    svg.dim_h(ox, ox + S * BW, oy + S * BD + 28, "外形 350mm", 14)
    svg.dim_v(ox + S * BW + 28, oy, oy + S * BD)
    svg.text(ox + S * BW + 38, oy + S * BD / 2, "240mm", 14)
    # 凡例
    lx, ly = 1090, 140
    svg.text(lx, ly, "凡例", 18, weight="bold")
    svg.rect(lx, ly + 18, 36, 24, "none", INK, 1.7, rx=4); svg.text(lx + 50, ly + 36, "駒の凹み 60×60（深さ 2〜2.5mm）", 15)
    svg.circle(lx + 18, ly + 68, 11, "#58a96b", "#2d6b3c", 1.2); svg.text(lx + 50, ly + 73, "タグ Ø25（駒の底の中心）", 15)
    svg.rect(lx, ly + 92, 36, 26, "#f2d9a8", "#9a6a20", 1); svg.text(lx + 50, ly + 110, "RC522 のコイル 約 38×35", 15)
    svg.rect(lx, ly + 130, 36, 26, "none", BLUE, 1.5, extra='stroke-dasharray="6 4"'); svg.text(lx + 50, ly + 148, "RC522 基板 40×60（天板の裏）", 15)
    svg.rect(lx, ly + 168, 36, 26, "url(#hatch)", "none", 0); svg.text(lx + 50, ly + 186, "金属・磁石・ネジを置かない（コイル + 10mm）", 15)
    svg.rect(lx, ly + 206, 36, 26, "#222", "#000", 1); svg.text(lx + 50, ly + 224, "ヘッダ（奥の端）", 15)
    svg.rect(lx, ly + 244, 36, 26, "none", GREEN, 1.5, extra='stroke-dasharray="2 4"'); svg.text(lx + 50, ly + 262, "ケーブルの通り道", 15)
    svg.circle(lx + 18, ly + 296, 5, "#888", INK, 1); svg.text(lx + 50, ly + 301, "M3 ネジ（禁止ゾーンの外）", 15)
    svg.text(lx, ly + 350, "ポイント", 18, weight="bold")
    svg.lines(lx, ly + 380, [
        "・コイルの中心 = セルの中心（基板の中心ではない）。",
        "　ヘッダ側が長いので、モジュールは、奥にずれる",
        "・奥の列のヘッダは、すぐ奥のベイへ。手前の列は、",
        "　列の間の溝 → セルの間の縦の溝 → ベイ",
        "・列の間に 30mm、セルの間に 20mm のすき間",
        "・ネジ・リブ・磁石は、禁止ゾーンの外",
        "・ベイの ESP32・基板の銅は、コイルの下に入れない",
        "・半分ずつ（175×240）なら、ベッド 256mm に入る",
    ], 15, 1.5)
    svg.save("enclosure_02_topview.svg")


# ============================================================
# 図3: 分解図（斜め投影）。奥 = 電子ベイ
# ============================================================
def fig3():
    W, H = 1500, 880
    svg = Svg(W, H, "図3  分解図: 層の重なり（上から、駒 → 天板 → リーダー → 受け皿 → 底）")
    svg.text(24, 66, "厚みは、見やすいように、実際より厚く描いてある（実寸は図1）。標準案 M の外形 350 × 240mm。奥（図の右上）に電子ベイ。", 15, fill=DIM)
    s = 1.5
    ox, oy = 60.0, 820.0

    def proj(x, y, z):
        return ox + s * x + 0.5 * s * y * 0.866, oy - z - 0.5 * s * y * 0.5

    def block(x, y, z, w, d, h, fill, top_fill=None, stroke=INK, opacity=1.0):
        A = proj(x, y, z); B = proj(x + w, y, z); C = proj(x + w, y + d, z)
        A2 = proj(x, y, z + h); B2 = proj(x + w, y, z + h); C2 = proj(x + w, y + d, z + h); D2 = proj(x, y + d, z + h)
        op = 'opacity="%s"' % opacity
        svg.poly([A, B, B2, A2], fill, stroke, 1.0, op)
        svg.poly([B, C, C2, B2], fill, stroke, 1.0, op)
        svg.poly([A2, B2, C2, D2], top_fill or fill, stroke, 1.0, op)

    BW, BD = 350.0, 240.0
    # y: 0 = 手前、BD = 奥（ベイは奥）。リーダー行: 手前の列 cy = 240-... 上面図の上下を反転する
    def cell(r, c):
        # 上面図: 奥の列 y=92（奥から）→ 手前からの距離 = BD - 92
        cy_from_rear = 92 + 90 * r
        return 55 + 80 * c, BD - cy_from_rear
    z = 0.0
    block(0, 0, z, BW, BD, 14, "#9a9284", "#b7afa0")
    base_z = z
    z += 14 + 78
    block(0, 0, z, BW, BD, 16, "#bdb6a8", "#d3ccbe")
    block(104, BD - 40, z + 16, 102, 34, 6, "#4a7fd6", "#6a9be8")
    block(14, BD - 40, z + 16, 78, 34, 8, "#c0392b", "#d9574a")
    block(214, BD - 40, z + 16, 44, 34, 6, "#3a8f5c", "#58b07a")
    tray_z = z
    z += 16 + 78
    for r in range(2):
        for c in range(4):
            cx, cy = cell(r, c)
            block(cx - 20, cy - 19, z, 40, 60, 5, "#3d6fb0", "#5b8bcb")
            block(cx - 19, cy - 17.5, z + 5, 38, 35, 1.2, "#e0a050", "#f0c070", "#9a6a20")
    reader_z = z
    z += 5 + 78
    block(0, 0, z, BW, BD, 20, "#d9d3c7", "#ebe6da")
    for r in range(2):
        for c in range(4):
            cx, cy = cell(r, c)
            block(cx - 30, cy - 30, z + 20, 60, 60, 0.6, "#c4bcab", "#b8b09d", "#8a8272")
    plate_z = z
    z += 20 + 78
    block(0, 0, z, BW, BD, 4, "#ffffff", "#ffffff", "#8a8272", 0.35)
    over_z = z
    z += 4 + 78
    for (c, r) in [(0, 0), (1, 0), (2, 1), (3, 1)]:
        cx, cy = cell(r, c)
        block(cx - 26, cy - 26, z, 52, 52, 14, "#f1e6c9", "#fbf3dc", "#8a7a52")
        block(cx - 8, cy - 8, z + 14, 16, 16, 40, "#efe9de", "#faf6ee", "#8a7a52")
    piece_z = z

    def vline(x, y, z1, z2):
        a, b = proj(x, y, z1)
        c_, d_ = proj(x, y, z2)
        svg.line(a, b, c_, d_, DIM, 1, "3 4")
    for (x, y) in [(0, 0), (BW, 0), (BW, BD), (0, BD)]:
        for (z1, z2) in [(base_z + 14, tray_z), (tray_z + 16, reader_z), (reader_z + 6, plate_z), (plate_z + 20, over_z), (over_z + 4, piece_z)]:
            vline(x, y, z1, z2)
    lx = 900
    items = [
        (piece_z + 20, "駒（人型 + 土台）", "土台の底にタグ。足（または平らな底）。金属の重りは入れない。"),
        (over_z + 2, "オーバーレイ板（任意）", "0.5〜1.0mm の黒い板（PETG・アクリル）。面・色・グラフィック。"),
        (plate_z + 10, "天板（印刷）", "厚み 3.5〜4mm。駒の凹み・窓・ケーブルの溝・ネジ穴。裏にポケット。"),
        (reader_z + 2, "RC522 ×8 + フォーム", "天板の裏に押しつける。コイルの中心 = セルの中心。"),
        (tray_z + 8, "受け皿 + 電子ベイ", "リーダーのポケット・ケーブルの溝・奥に ESP32 とハブ基板。"),
        (base_z + 6, "底板 + 脚", "ゴム足・通気口・点検のふた・USB-C の口（奥）。"),
    ]
    for (zz, title, desc) in items:
        px, py = proj(BW, 0, zz)
        svg.line(px + 8, py, lx - 12, py, FAINT, 1.2)
        svg.text(lx, py - 2, title, 17, weight="bold")
        svg.text(lx, py + 19, desc, 13, fill=DIM)
    svg.save("enclosure_03_exploded.svg")


# ============================================================
# 図4: 配線の系統図
# ============================================================
def fig4():
    W, H = 1500, 1060
    svg = Svg(W, H, "図4  配線の系統図: 電源・信号・追加の機能")
    svg.text(24, 66, "太い赤 = 5V、緑 = 3.3V、黒 = 信号。ピン番号は README 3-7 と同じ（リーダー n = 位置 n）。追加の機能（LED・音・ツマミ）は、2枚目の ESP32 に分ける案が安全。", 15, fill=DIM)

    def box(x, y, w, h, title, rows=(), fill="#fff", stroke=INK, tsize=16):
        svg.rect(x, y, w, h, fill, stroke, 1.6, rx=8)
        svg.text(x + w / 2, y + 25, title, tsize, "middle", "bold")
        for i, r in enumerate(rows):
            svg.text(x + 12, y + 52 + i * 20, r, 13, fill=DIM)
    # 5V の幹線（x=300）
    bus = 300
    box(24, 110, 230, 130, "電源", ["5V 3A のアダプタ", "または USB-C（PD の 5V）", "筐体の奥のパネルの口"], "#fff4d6")
    box(24, 280, 230, 96, "ヒューズ + スイッチ", ["ポリヒューズ 2A", "ロッカースイッチ・電源 LED"], "#fff4d6")
    svg.line(139, 240, 139, 280, RED, 5)
    svg.line(254, 330, bus, 330, RED, 5)
    box(24, 430, 230, 110, "3.3V（読み取り用）", ["降圧モジュール（バック）", "または LDO 1A 以上", "リーダー専用。ESP32 と別"], "#eef7ec")
    svg.line(bus, 330, bus, 860, RED, 5)
    svg.line(254, 470, bus, 470, RED, 5)
    svg.text(bus - 8, 462, "5V", 13, "end", fill=RED, weight="bold")
    box(360, 110, 330, 400, "ESP32-S3（1枚目）", [
        "SCK 12 / MOSI 11 / MISO 13   ← 共通の3本", "SS（SDA）: 7 6 4 10 15 16 17 18", "　　　　　　 位置 1〜8 の順", "RST: 1 9 8 5 42 41 47 21", "　　　　　 位置 1〜8 の順",
        "ブザー 14（任意）", "USB-C（UART）→ パソコン", "USB-C（OTG）→ MIDI（予備）", "", "空き: GPIO 2・38・39・40", "（追加の機能には足りない）"], "#fbe9e7", RED)
    svg.line(bus, 470, 360, 470, RED, 5)
    box(800, 110, 300, 400, "ハブ基板（奥のベイ）", [
        "8 つの 1×8 ソケット（リーダー用）", "共通の 5 本をバスにまとめる:", "　3.3V・GND・SCK・MOSI・MISO", "個別の 2 本: SDA・RST（×8）", "3.3V に π フィルタ:",
        "　フェライトビーズ + 10µF + 100nF", "SCK・MOSI に 直列 47〜100Ω（任意）", "テストポイント（3.3V・GND・SCK）", "", "ユニバーサル基板でも作れる"], "#e8f0fb", BLUE)
    svg.line(690, 250, 800, 250, INK, 2); svg.text(745, 244, "SPI ×3", 13, "middle")
    svg.line(690, 300, 800, 300, INK, 2); svg.text(745, 294, "SS×8・RST×8", 13, "middle")
    # 3.3V（緑）: 降圧モジュールの下 → ハブの下
    svg.line(139, 540, 139, 575, GREEN, 5)
    svg.line(139, 575, 950, 575, GREEN, 5)
    svg.line(950, 575, 950, 510, GREEN, 5)
    svg.text(560, 566, "3.3V（リーダー専用）", 13, "middle", fill=GREEN, weight="bold")
    # リーダー 2×4
    gx, gy = 1160, 110
    svg.text(gx + 130, gy - 4, "RC522 ×8（天板の裏）", 15, "middle", "bold")
    for r in range(2):
        for c in range(4):
            n = r * 4 + c + 1
            x, y = gx + c * 82, gy + 10 + r * 100
            svg.rect(x, y, 70, 84, "#e8f0fb", BLUE, 1.4, rx=5)
            svg.text(x + 35, y + 34, "#%d" % n, 20, "middle", "bold")
            svg.text(x + 35, y + 58, "位置 %d" % n, 12, "middle", fill=DIM)
    svg.line(1100, 250, 1160, 250, INK, 2); svg.text(1130, 244, "ハーネス", 12, "middle")
    svg.lines(1160, 332, ["各リーダーへ 7 本（8 ピンのコネクタ）:", "3.3V・GND・SCK・MOSI・MISO・SDA・RST", "長さ 15〜25cm。ねじって束ねる", "IRQ は つながない"], 13, 1.5, fill=DIM)
    # 追加の機能
    box(360, 620, 330, 190, "ESP32-S3（2枚目）— 追加の機能", ["LED 鎖（WS2812 のデータ 1 本）", "ロータリーエンコーダ ×3（テンポ・音色・キー）", "ボタン ×3（再生・停止・リセット）", "I2S 音（MAX98357A）", "USB でパソコンに（ハブ経由）"], "#fff4d6", ACC)
    box(800, 620, 300, 190, "LED の鎖", ["セルの縁 + 再生位置（約 20〜32 個）", "5V 直結（太い線）", "データは 74AHCT125 で 5V に", "最大 1.2A（明るさ 30% で 0.4A）", "リーダーの配線から離す"], "#fff4d6", ACC)
    box(1160, 620, 300, 190, "音（任意）", ["MAX98357A + 50mm スピーカー", "最大 約 0.5〜1A（5V）", "磁石つき: コイルから 80mm 以上", "またはパソコンの音を使う（現状）"], "#fff4d6", ACC)
    svg.line(690, 715, 800, 715, INK, 2)
    svg.line(1100, 715, 1160, 715, INK, 2)
    # 5V の下の枝
    svg.line(bus, 715, 360, 715, RED, 5)
    svg.line(bus, 860, 1310, 860, RED, 5)
    for sx in (525, 950, 1310):
        svg.line(sx, 860, sx, 810, RED, 5)
    svg.text(bus + 8, 852, "5V の幹線（太く・短く）", 13, fill=RED, weight="bold")
    # 注意
    svg.rect(24, 890, 1452, 150, "#ffffff", FAINT, 1.2, rx=8)
    svg.text(40, 918, "配線の決まり", 17, weight="bold")
    svg.lines(40, 946, [
        "① リーダーの 3.3V は、ESP32 の 3.3V と別の降圧モジュールから（ESP32 基板の 1117 は、定格が未確認）。3.3V 専用。5V をつなぐと壊れる。",
        "② 読むリーダーは 1 台だけ電波を出す（ほかは RST で止める）。8 台の合計は 約 75〜125mA（README 4-3）。電源の余裕は、LED と音のぶん。",
        "③ LED・音・降圧モジュールのスイッチングノイズは、読み取りを失敗させる（ブザーで実測ずみ）。リーダーの配線と別の束・直角に交わる・50mm 以上離す。",
        "④ GND は 1 点（ハブ基板）に集める。LED・アンプの大電流の GND は、リーダーの GND の線を通らない。",
        "⑤ 線の端は、ホットメルトで固定（展示で、振動・抜けるのを防ぐ）。コネクタに、番号と色のラベル。",
    ], 13, 1.5)
    svg.save("enclosure_04_wiring.svg")


# ============================================================
# 図5: 結合の強さ・隣との分離（理想の近似）
# ============================================================
def fig5():
    W, H = 1500, 780
    svg = Svg(W, H, "図5  距離と結合の強さ（理想の円形コイルの近似。実測ではない）")
    svg.text(24, 66, "コイルの等価な半径 a = 19mm（RC522 のコイル 約 40×35mm・4 巻き）。小さなタグが、コイルの軸の上にあるとして計算（隣は、磁気双極子の近似）。", 15, fill=DIM)
    a = 19.0

    def coup(z):
        return (a * a / (a * a + z * z)) ** 1.5

    def iso(p, z):
        own = 2 / ((a * a + z * z) ** 1.5)
        R2 = p * p + z * z
        nb = abs(3 * z * z - R2) / (R2 ** 2.5)
        return 20 * math.log10(own / nb)
    T, Hp, Wp = 150, 420, 560
    # ---- 左 ----
    L = 90

    def fx(z):
        return L + Wp * z / 40.0

    def fy(v):
        return T + Hp * (1 - v)
    svg.text(L, T - 22, "結合の強さ（距離 0 を 100%）", 17, weight="bold")
    svg.rect(L, T, Wp, Hp, "#ffffff", FAINT, 1)
    for v in [0, 0.25, 0.5, 0.75, 1.0]:
        svg.line(L, fy(v), L + Wp, fy(v), FAINT, 1)
        svg.text(L - 8, fy(v) + 5, "%d%%" % (v * 100), 13, "end")
    for z in range(0, 41, 5):
        svg.line(fx(z), T, fx(z), T + Hp, "#eee9dd", 1)
        svg.text(fx(z), T + Hp + 20, "%d" % z, 13, "middle")
    svg.text(L + Wp / 2, T + Hp + 46, "タグとコイルの距離（mm）", 14, "middle")
    svg.rect(fx(0), T, fx(3.5) - fx(0), Hp, GREEN, "none", 0, extra='opacity="0.10"')
    svg.text(fx(0.4), T + Hp - 10, "ほぼ平ら（0〜3.5mm）", 13, fill=GREEN, weight="bold")
    pts = " ".join("%.1f,%.1f" % (fx(z / 10.0), fy(coup(z / 10.0))) for z in range(0, 401))
    svg.add('<polyline points="%s" fill="none" stroke="%s" stroke-width="3.5"/>' % (pts, BLUE))
    for z, col in ((1.6, GREEN), (3.2, ACC), (10, DIM), (20, DIM), (30, DIM)):
        svg.circle(fx(z), fy(coup(z)), 6.5, col, INK, 1)
    svg.text(fx(5.5), fy(0.985), "① 表向き + 足と井戸  1.6mm → %d%%" % round(coup(1.6) * 100), 14, fill=GREEN, weight="bold")
    svg.line(fx(1.9), fy(0.99) - 3, fx(5.3), fy(0.985) - 5, GREEN, 1)
    svg.text(fx(6.2), fy(0.925), "② 裏向き + 浅い凹み  3.2mm → %d%%" % round(coup(3.2) * 100), 14, fill=ACC, weight="bold")
    svg.line(fx(3.5), fy(0.96) + 1, fx(6.0), fy(0.925) - 5, ACC, 1)
    for z in (10, 20, 30):
        svg.text(fx(z) + 12, fy(coup(z)) - 8, "%dmm → %d%%" % (z, round(coup(z) * 100)), 14, weight="bold")
    svg.lines(L, T + Hp + 78, ["・3.5mm までは、ほぼ変わらない（0.7mm でも 3.2mm でも、差は 約 3%）。", "・5mm を超えると落ちはじめ、10mm で 69%、20mm で 33%。"], 14)
    # ---- 右 ----
    L2, Wp2 = 800, 600
    zmax = 30.0

    def gx(z):
        return L2 + Wp2 * z / zmax

    def gy(db):
        return T + Hp * (1 - db / 55.0)
    svg.text(L2, T - 22, "自分のリーダーと、隣のリーダーの、強さの差（dB。大きいほど、分離がよい）", 17, weight="bold")
    svg.rect(L2, T, Wp2, Hp, "#ffffff", FAINT, 1)
    for db in range(0, 56, 5):
        svg.line(L2, gy(db), L2 + Wp2, gy(db), FAINT, 1)
        svg.text(L2 - 8, gy(db) + 5, "%d" % db, 13, "end")
    for z in range(0, 31, 5):
        svg.text(gx(z), T + Hp + 20, "%d" % z, 13, "middle")
    svg.text(L2 + Wp2 / 2, T + Hp + 46, "タグとコイルの距離（mm）", 14, "middle")
    for p, col in ((100, GREEN), (80, BLUE), (60, RED)):
        pts = " ".join("%.1f,%.1f" % (gx(z / 10.0), gy(iso(p, z / 10.0))) for z in range(0, 301))
        svg.add('<polyline points="%s" fill="none" stroke="%s" stroke-width="3.5"/>' % (pts, col))
        svg.text(gx(0) + 10, gy(iso(p, 0)) - 9, "中心の間隔 %dmm（理想の計算）" % p, 14, "start", "bold", col)
    svg.rect(L2, gy(15), Wp2, gy(10) - gy(15), RED, "none", 0, extra='opacity="0.14"')
    svg.text(L2 + 10, gy(12.5) + 5, "実測: 約 10〜15dB（間隔 60mm。このプロジェクトの記録）", 14, "start", "bold", RED)
    svg.lines(L2, T + Hp + 78, ["・理想の計算は、実測より 20dB 以上 楽観的。待機中の隣のコイルや", "　駒が、電波を中継するため、と考えている（私の解釈）。", "・使うのは「傾向」だけ: 距離が近いほど・間隔が広いほど、分離がよい。", "　数字は、実測で決める。"], 14)
    svg.save("enclosure_05_coupling.svg")


if __name__ == "__main__":
    fig1()
    fig2()
    fig3()
    fig4()
    fig5()
