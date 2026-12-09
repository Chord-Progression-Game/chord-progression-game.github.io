# -*- coding: utf-8 -*-
"""
QR コードを作る（標準の Python だけ。外の部品は使わない）。2026-12-09
  ・文字は、バイトのモード（UTF-8）で入れる。バージョン 1〜10（URL・合言葉つきのリンクには、十分）
  ・誤り訂正は L / M / Q / H。バージョンは、入る最小のものを選ぶ。マスクは、決まりの 4つの減点で、いちばん少ないものを選ぶ
  ・作り方は、QR コードの規格（ISO/IEC 18004）の手順どおり（Project Nayuki の QR Code generator と同じ考え方）
使い方:
    from qrcode_min import make_qr
    modules = make_qr("https://example.com/", "Q")      # → 行ごとの True（黒い点）・False の並び。まわりの余白（クワイエットゾーン）は含まない
読み取りの確認は、tools/host_tests/test_qrcode_min.py（独立した読み取りの手順 + macOS の Vision）
"""

ECC_BITS = {"L": 1, "M": 0, "Q": 3, "H": 2}                 # 形式情報に入れる誤り訂正のしるし
# (誤り訂正の語数 / ブロック, [(ブロックの数, ブロックあたりのデータ語数), ...]) — バージョン 1〜10（規格の表 9）
BLOCKS = {
    "L": [None, (7, [(1, 19)]), (10, [(1, 34)]), (15, [(1, 55)]), (20, [(1, 80)]), (26, [(1, 108)]),
          (18, [(2, 68)]), (20, [(2, 78)]), (24, [(2, 97)]), (30, [(2, 116)]), (18, [(2, 68), (2, 69)])],
    "M": [None, (10, [(1, 16)]), (16, [(1, 28)]), (26, [(1, 44)]), (18, [(2, 32)]), (24, [(2, 43)]),
          (16, [(4, 27)]), (18, [(4, 31)]), (22, [(2, 38), (2, 39)]), (22, [(3, 36), (2, 37)]), (26, [(4, 43), (1, 44)])],
    "Q": [None, (13, [(1, 13)]), (22, [(1, 22)]), (18, [(2, 17)]), (26, [(2, 24)]), (18, [(2, 15), (2, 16)]),
          (24, [(4, 19)]), (18, [(2, 14), (4, 15)]), (22, [(4, 18), (2, 19)]), (20, [(4, 16), (4, 17)]), (24, [(6, 19), (2, 20)])],
    "H": [None, (17, [(1, 9)]), (28, [(1, 16)]), (22, [(2, 13)]), (16, [(4, 9)]), (22, [(2, 11), (2, 12)]),
          (28, [(4, 15)]), (26, [(4, 13), (1, 14)]), (26, [(4, 14), (2, 15)]), (24, [(4, 12), (4, 13)]), (28, [(6, 15), (2, 16)])],
}
ALIGN = [None, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]]
MAX_VERSION = 10


def data_capacity(version, ecc):
    return sum(n * k for n, k in BLOCKS[ecc][version][1])


def _gf_tables():
    exp, log, x = [0] * 512, [0] * 256, 1
    for i in range(255):
        exp[i], log[x] = x, i
        x <<= 1
        if x & 0x100:
            x ^= 0x11D
    for i in range(255, 512):
        exp[i] = exp[i - 255]
    return exp, log


_EXP, _LOG = _gf_tables()


def _gmul(a, b):
    return 0 if a == 0 or b == 0 else _EXP[_LOG[a] + _LOG[b]]


def rs_remainder(data, ndeg):
    """ データ（語の並び）を、次数 ndeg の生成多項式で割った余り = 誤り訂正の語 """
    gen = [1]                                                # 生成多項式 (x + α^0)(x + α^1)…(x + α^(ndeg-1))。低い次数が先
    for i in range(ndeg):
        nxt = [0] * (len(gen) + 1)
        for j, c in enumerate(gen):
            nxt[j + 1] ^= c                                  # x をかける
            nxt[j] ^= _gmul(c, _EXP[i])                      # α^i をかける
        gen = nxt
    divisor = gen[::-1][1:]                                  # 高い次数が先。最高次の係数 1 は除く
    rem = [0] * ndeg
    for b in data:
        f = b ^ rem[0]
        rem = rem[1:] + [0]
        for i in range(ndeg):
            rem[i] ^= _gmul(divisor[i], f)
    return rem


def _bit(x, i):
    return (x >> i) & 1 == 1


def _encode_bytes(payload, ecc, version):
    """ バイトのモードで、データ語（誤り訂正の前）を作る """
    bits = []

    def put(val, n):
        for i in range(n - 1, -1, -1):
            bits.append((val >> i) & 1)

    put(0b0100, 4)
    put(len(payload), 8 if version <= 9 else 16)
    for b in payload:
        put(b, 8)
    cap = data_capacity(version, ecc) * 8
    put(0, min(4, cap - len(bits)))                          # 終わりのしるし
    while len(bits) % 8:
        bits.append(0)
    out = [int("".join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    pad = (0xEC, 0x11)
    while len(out) < data_capacity(version, ecc):
        out.append(pad[(len(out) - len(bits) // 8) % 2])
    return out


def _interleave(data, ecc, version):
    ndeg, groups = BLOCKS[ecc][version]
    blocks, pos = [], 0
    for count, k in groups:
        for _ in range(count):
            blocks.append(data[pos:pos + k])
            pos += k
    ecs = [rs_remainder(b, ndeg) for b in blocks]
    out = []
    for i in range(max(len(b) for b in blocks)):
        for b in blocks:
            if i < len(b):
                out.append(b[i])
    for i in range(ndeg):
        for e in ecs:
            out.append(e[i])
    return out


class _Matrix:
    def __init__(self, version):
        self.version = version
        self.size = version * 4 + 17
        self.m = [[False] * self.size for _ in range(self.size)]
        self.fn = [[False] * self.size for _ in range(self.size)]          # 決まった形の部分（データを入れない）
        self._patterns()

    def _set(self, x, y, dark):
        self.m[y][x] = dark
        self.fn[y][x] = True

    def _patterns(self):
        n = self.size
        for i in range(n):                                                   # タイミング
            self._set(6, i, i % 2 == 0)
            self._set(i, 6, i % 2 == 0)
        for cx, cy in ((3, 3), (n - 4, 3), (3, n - 4)):                      # 位置検出（3つ）+ 分離帯
            for dy in range(-4, 5):
                for dx in range(-4, 5):
                    x, y = cx + dx, cy + dy
                    if 0 <= x < n and 0 <= y < n:
                        self._set(x, y, max(abs(dx), abs(dy)) not in (2, 4))
        pos = ALIGN[self.version]
        last = len(pos) - 1
        for i, cy in enumerate(pos):                                         # 位置合わせ
            for j, cx in enumerate(pos):
                if (i, j) in ((0, 0), (0, last), (last, 0)):
                    continue
                for dy in range(-2, 3):
                    for dx in range(-2, 3):
                        self._set(cx + dx, cy + dy, max(abs(dx), abs(dy)) != 1)
        self.format_bits("L", 0)                                             # 形式情報の場所を、先に決まった形にしておく（あとで、本物を書く）
        self._version_info()

    def format_bits(self, ecc, mask):
        data = (ECC_BITS[ecc] << 3) | mask
        rem = data
        for _ in range(10):
            rem = (rem << 1) ^ ((rem >> 9) * 0x537)
        bits = ((data << 10) | rem) ^ 0x5412
        n = self.size
        for i in range(0, 6):
            self._set(8, i, _bit(bits, i))
        self._set(8, 7, _bit(bits, 6))
        self._set(8, 8, _bit(bits, 7))
        self._set(7, 8, _bit(bits, 8))
        for i in range(9, 15):
            self._set(14 - i, 8, _bit(bits, i))
        for i in range(0, 8):
            self._set(n - 1 - i, 8, _bit(bits, i))
        for i in range(8, 15):
            self._set(8, n - 15 + i, _bit(bits, i))
        self._set(8, n - 8, True)                                            # いつも黒い点

    def _version_info(self):
        if self.version < 7:
            return
        rem = self.version
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        bits = (self.version << 12) | rem
        for i in range(18):
            a, b = self.size - 11 + i % 3, i // 3
            self._set(a, b, _bit(bits, i))
            self._set(b, a, _bit(bits, i))

    def place(self, codewords):
        n, i = self.size, 0
        total = len(codewords) * 8
        for right in range(n - 1, 0, -2):                                    # 右から2列ずつ、ジグザグに
            if right <= 6:
                right -= 1
            for vert in range(n):
                for j in range(2):
                    x = right - j
                    upward = ((right + 1) & 2) == 0
                    y = (n - 1 - vert) if upward else vert
                    if not self.fn[y][x] and i < total:
                        self.m[y][x] = _bit(codewords[i >> 3], 7 - (i & 7))
                        i += 1

    MASKS = (lambda x, y: (x + y) % 2, lambda x, y: y % 2, lambda x, y: x % 3, lambda x, y: (x + y) % 3,
             lambda x, y: (x // 3 + y // 2) % 2, lambda x, y: x * y % 2 + x * y % 3,
             lambda x, y: (x * y % 2 + x * y % 3) % 2, lambda x, y: ((x + y) % 2 + x * y % 3) % 2)

    def apply_mask(self, mask):
        f = self.MASKS[mask]
        for y in range(self.size):
            for x in range(self.size):
                if f(x, y) == 0 and not self.fn[y][x]:
                    self.m[y][x] = not self.m[y][x]

    def penalty(self):
        n, m, score = self.size, self.m, 0
        for rows in (m, [list(c) for c in zip(*m)]):                         # 同じ色が5つ以上続く / 位置検出に似た並び（1:1:3:1:1 + 白4つ）
            for line in rows:
                run, color = 1, line[0]
                for k in range(1, n):
                    if line[k] == color:
                        run += 1
                    else:
                        score += 3 + (run - 5) if run >= 5 else 0
                        run, color = 1, line[k]
                score += 3 + (run - 5) if run >= 5 else 0
                s = "".join("1" if v else "0" for v in line)
                for pat in ("00001011101", "10111010000"):
                    start = 0
                    while True:
                        k = s.find(pat, start)
                        if k < 0:
                            break
                        score += 40
                        start = k + 1
        for y in range(n - 1):                                               # 2×2 の同じ色
            for x in range(n - 1):
                if m[y][x] == m[y][x + 1] == m[y + 1][x] == m[y + 1][x + 1]:
                    score += 3
        dark = sum(v for row in m for v in row)                              # 黒い点の割合が、50% からどれだけ離れているか
        k = (abs(dark * 20 - n * n * 10) + n * n - 1) // (n * n) - 1
        return score + k * 10


def make_qr(text, ecc="M", min_version=1, mask=None):
    """ 文字 → QR コードの点（行ごとの True = 黒）。入りきらなければ ValueError """
    payload = text.encode("utf-8") if isinstance(text, str) else bytes(text)
    for version in range(max(1, min_version), MAX_VERSION + 1):
        need = 4 + (8 if version <= 9 else 16) + len(payload) * 8
        if need <= data_capacity(version, ecc) * 8:
            break
    else:
        raise ValueError("長すぎて、バージョン %d の QR コードに入りません（%d バイト）" % (MAX_VERSION, len(payload)))
    cw = _interleave(_encode_bytes(payload, ecc, version), ecc, version)
    base = _Matrix(version)
    base.place(cw)
    best = None
    for mk in (range(8) if mask is None else [mask]):
        t = _Matrix(version)
        t.m = [row[:] for row in base.m]
        t.apply_mask(mk)
        t.format_bits(ecc, mk)
        p = t.penalty()
        if best is None or p < best[0]:
            best = (p, mk, t)
    return best[2].m


def version_of(modules):
    return (len(modules) - 17) // 4
