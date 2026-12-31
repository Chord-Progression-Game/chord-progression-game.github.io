#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第45弾（2026-12-29。ご本人が、調査を最初から最後まで通したあとのご指摘）を、本物の Chrome・マウス・指で確かめる。
  ご指摘: 「今自分が何をやっているかをしっかりと把握させたい」「事後テストのメロディが変」「QRコードは、参加者それぞれで分けないといけないのですか」「学習で扱っていないのに、テストに出されているなら、大問題」
  ① 扉: 段階の始まりに、いま何の時間かが、画面いっぱいに出る（テスト = 白い紙・ほか = 黒い画面）・画面に収まる・約3秒で自動で消える・すぐの押しは数えない（1.5秒から）・後ろのボタンは押せない・キーでも進める・記録に残る（前の画面から次の画面への切り替わり方は test_round46_ui.py）
  ② 札と色: どの画面でも、左上に「事後テスト 1/3」などの札が見える・テストのあいだは紙の色（ゲームの上のバーも）・学習は黒・進み具合は、左から右へだけ進む
  ③ チュートリアルの番号: 上のバーも説明のスライドも「ステージ 1/8」（「ステージ 0」と並ばない）
  ④ 参加者番号: 1枚の QR コードを全員で使える。番号は、順番に自動で（P101・P102…）・同時に始めても重ならない・リンクに番号があればそれ・つながらないときも止まらない
  ⑤ 同じリンクで、続きから・別の人は新しく（番号を大きく出して、自分の番号かで選ぶ）
  ⑥ 理論の基礎で足した2枚（ほかのキーのコード・メロディに合うコード）: 調査では9枚（発展の1枚は通さない）・鍵盤にメロディの印・聴きくらべ・課題が終わる
  ⑦ 事後のメロディ: 合うコードを置くと王道進行 → ツーファイブワンになって、8か所とも合う・帯に同じ題が2回並ばない
  ⑧ 問題の選択肢が、スマホでも見える（横持ちは2列）
  技の名前は、結果の画面でも、チュートリアルで習った名前（王道進行）で出る
実行:  python3 tools/host_tests/test_round45_ui.py [doors|labels|stages|seats|resume|theory|melody|options]
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
KEY = "StudyKey2026x"
SIZES = [("Mac", dict(width=1440, height=740)), ("スマホ縦", dict(width=402, height=654, dpr=2, mobile=True, touch=True, ua=UA)),
         ("スマホ横", dict(width=874, height=292, dpr=2, mobile=True, touch=True, ua=UA)), ("小さいスマホ", dict(width=317, height=516, dpr=2, mobile=True, touch=True, ua=UA))]
DOORS = ["bg", "pre_ops", "pre_prac", "pre_test", "learn_theory", "mid", "pre_build", "learn_tutorial", "free_compose", "selfpost", "post_prac", "post_test", "post_build", "post_survey"]
WHERE = {"bg": "アンケート 1/2", "pre_ops": "練習", "pre_prac": "事前テスト 1/3", "pre_test": "事前テスト 2/3", "learn_theory": "学習 1/3", "mid": "学習 1/3", "pre_build": "事前テスト 3/3", "learn_tutorial": "学習 2/3", "free_compose": "学習 3/3",
         "selfpost": "アンケート", "post_prac": "事後テスト 1/3", "post_test": "事後テスト 2/3", "post_build": "事後テスト 3/3", "post_survey": "アンケート"}
ASK = {"bg", "selfpost", "post_survey"}          # アンケートの扉は、「アンケート」と「〜についてのアンケートです。」の2行だけ
TESTS = {"pre_prac", "pre_test", "pre_build", "post_prac", "post_test", "post_build"}
fails = 0
checks = 0
PORT = 0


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
        print("FAIL %s %s" % (name, str(info)[:600]))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(fn, timeout=12.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.06)
    return False


def press(ch, sel, touch=False):
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); })()" % sel)
    time.sleep(0.08)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    (ch.tap if touch else lambda x, y: click(ch, x, y))(c[0], c[1])
    time.sleep(0.12)


def open_study(ch, q, begin=True):
    ch.open("http://127.0.0.1:%d/index.html?study=main&slides=0&tour=0&hints=0&%s" % (PORT, q), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    if begin:
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        time.sleep(0.3)


def jump(ch, p):
    ch.eval("__app.study.devJump(%r); true" % p)
    until(lambda: ch.eval("__app.study.phase") == p)


def agree(ch, touch=False):
    for s in ("#st-consent-0", "#st-consent-1", "#st-consent-2", "#st-agree"):
        press(ch, s, touch)
    until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"), 20)
    return ch.eval("(document.querySelector('#st-pidbig') || {}).textContent")


LUM = """((el) => { const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(el).backgroundColor); const v = m[1].split(',').map(Number); return Math.round(0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]); })"""          # 地の色の明るさ（0 = 黒 〜 255 = 白）

# 扉のようす: 画面を全部おおっているか・文字が画面に収まっているか・文字の大きさ・題と地の明るさの差
DOOR = """(() => { const o = document.querySelector('#study-opener'); if (!o) return null; const r = o.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const ps = [...o.querySelectorAll('p')].map((p) => { const g = document.createRange(); g.selectNodeContents(p); const b = g.getBoundingClientRect(); return { c: p.className, t: p.textContent, l: b.left, r: b.right, top: b.top, bot: b.bottom, fs: parseFloat(getComputedStyle(p).fontSize), lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)) }; });
  return { full: r.left <= 0 && r.top <= 0 && r.right >= W && r.bottom >= H, top: [[W / 2, H / 2], [W - 12, H - 12], [12, 12], [W / 2, H - 20]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (e === o || o.contains(e)); }),
    inside: ps.every((p) => p.l >= 0 && p.r <= W + 0.5 && p.top >= 0 && p.bot <= H + 0.5), ps, kind: o.dataset.kind, lum: %s(o.querySelector('.st-door')) }; })()""" % LUM


# ---------------------------------------------------------------- ① 扉
def scenario_doors(size, kw):
    touch = bool(kw.get("touch"))
    with ChromeSession(**kw) as ch:
        open_study(ch, "pid=T4501&cloud=off&fresh=1&dev=1&composemin=300")
        check("① %s: 同意の画面に、扉は出ない" % size, ch.eval("!!document.querySelector('#study-opener')"), False)
        ch.eval("import('./js/game/study/texts.js').then((m) => { window.__T = m.PHASE_TEXT; }); true")
        until(lambda: ch.eval("!!window.__T"))
        texts = jeval(ch, "window.__T")
        bad = []
        for p in DOORS:
            jump(ch, p); time.sleep(0.45)
            d = jeval(ch, DOOR)
            if not d:
                bad.append([p, "扉が出ない"]); continue
            want = texts[p]
            big = next(x for x in d["ps"] if x["c"] == "big"); ttl = next((x for x in d["ps"] if x["c"] == "ttl"), {"t": ""}); ln = next(x for x in d["ps"] if x["c"] == "ln")
            if not (d["full"] and d["top"]):
                bad.append([p, "画面を全部おおっていない"])
            if not d["inside"]:
                bad.append([p, "文字が、画面からはみ出す", [[round(x["l"]), round(x["r"]), round(x["top"]), round(x["bot"])] for x in d["ps"]]])
            if [big["t"], ttl["t"], ln["t"]] != [want["big"] + (" " + want["n"] if want.get("n") else ""), "" if p in ASK else want["title"], want["line"]]:
                bad.append([p, "文がちがう", big["t"], ttl["t"], ln["t"]])
            if (d["lum"] > 200) != (p in TESTS) or (d["kind"] == "test") != (p in TESTS):
                bad.append([p, "色がちがう", d["kind"], d["lum"]])
            if big["fs"] < 38 or ln["fs"] < 15 or big["lines"] != 1:
                bad.append([p, "文字が小さい・題が2行", big["fs"], ln["fs"], big["lines"]])
        check("① %s: 全部の段階（14）の始まりに、扉が、画面いっぱいに出る・文字が収まる・テストは白い紙・ほかは黒い画面・一番大きい文字は 38px 以上で1行" % size, bad, [])
        # 扉が開く途中（0〜0.3秒）も、画面のどこを押しても、後ろには届かない（以前は、まだ開いていない右側の押しが、後ろの「始める」に届いた）
        r = json.loads(ch.eval("(async () => { __app.study.devJump('pre_prac'); const out = []; for (let i = 0; i < 16; i++) { await new Promise(requestAnimationFrame); const o = document.querySelector('#study-opener'); if (!o) continue; out.push([[innerWidth - 30, innerHeight - 24], [innerWidth / 2, innerHeight - 24], [innerWidth - 30, 20], [30, innerHeight / 2]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return e === o || o.contains(e); })); } return JSON.stringify(out); })()"))
        ok("① %s: 扉が開く途中も、画面のどこを押しても、後ろのページには届かない" % size, len(r) >= 10 and all(r), r)
        # すぐの押しは、数えない（前のページの「次へ」を続けて押した指が、扉を消してしまわないように）・後ろのボタンにも届かない
        until(lambda: not ch.eval("!!document.querySelector('#study-opener')"), 6); go = center(ch, "#st-go")
        tap = ch.tap if touch else (lambda x, y: click(ch, x, y))
        jump(ch, "pre_test"); time.sleep(0.05)
        tap(*go); time.sleep(0.6); tap(*go); time.sleep(0.15)
        check("① %s: 出てすぐの押しは、数えない（扉は残る・後ろの「テストを始める」も押されない）" % size, jeval(ch, "[!!document.querySelector('#study-opener') && !document.querySelector('#study-opener.out'), !!document.querySelector('#st-stem')]"), [True, False])
        time.sleep(0.95); tap(*go)
        gone = until(lambda: not ch.eval("!!document.querySelector('#study-opener')"), 1.2)
        check("① %s: 1.5秒たってから押すと、消える・同じ押しで、後ろのボタンは押されない（案内のページが見える）" % size, [gone, ch.eval("!!document.querySelector('#st-go')"), ch.eval("!!document.querySelector('#st-stem')")], [True, True, False])
        t0 = time.time(); jump(ch, "pre_build")
        gone = until(lambda: not ch.eval("!!document.querySelector('#study-opener')"), 6); dt = time.time() - t0
        ok("① %s: 押さなくても、3秒くらいで自動で消える" % size, gone and 2.9 <= dt <= 4.8, round(dt, 2))
        # キー: Enter・スペースで進める（1.5秒あと）。後ろの画面には、届かない
        jump(ch, "mid"); time.sleep(0.5); ch.key("Enter"); time.sleep(0.2)
        a = ch.eval("!!document.querySelector('#study-opener') && !document.querySelector('#study-opener.out')")
        time.sleep(1.0); ch.key("Enter"); gone = until(lambda: not ch.eval("!!document.querySelector('#study-opener')"), 1.2)
        check("① %s: キー（Enter）: すぐは数えない → 1.5秒たてば消える・後ろの「クイズを始める」は押されない" % size, [a, gone, ch.eval("!!document.querySelector('#st-stem')")], [True, True, False])
        r = jeval(ch, "__app.recorder.lines().filter((l) => l.e === 'study_opener').map((l) => [l.phase, l.how, l.ms])")
        hows = {(x[0], x[1]) for x in r}
        ok("① %s: 記録: どうやって閉じたか（自動・押した・キー）と、出ていた時間（ミリ秒）" % size, ("pre_test", "tap") in hows and ("pre_build", "auto") in hows and ("mid", "key") in hows and all(1500 <= x[2] <= 4500 for x in r), r)
        check("① %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ② 札と色・進み具合
LABEL = """((sel) => { const e = [...document.querySelectorAll(sel)].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  const rgb = (c) => { const v = /rgba?\\(([^)]+)\\)/.exec(c)[1].split(',').map(Number); return 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; };
  const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { t: e.textContent, in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, fs: parseFloat(cs.fontSize), diff: Math.round(Math.abs(rgb(cs.color) - rgb(cs.backgroundColor))), left: Math.round(r.left), top: Math.round(r.top), seen: !!t && (t === e || e.contains(t)) }; })"""


def label_ok(name, r, want):
    ok(name, bool(r) and r["t"] == want and r["in"] and r["seen"] and r["fs"] >= 11 and r["diff"] >= 120, r)


def scenario_labels(size, kw):
    touch = bool(kw.get("touch"))
    with ChromeSession(**kw) as ch:
        open_study(ch, "pid=T4502&cloud=off&fresh=1&dev=1&opener=0&composemin=300")
        steps = []
        for p in DOORS:
            jump(ch, p); until(lambda: ch.eval("!!document.querySelector('.st-where .st-kind')")); time.sleep(0.12)
            label_ok("② %s・%s: ページの左上に、札「%s」が見える" % (size, p, WHERE[p]), jeval(ch, LABEL + "('.st-where .st-kind')"), WHERE[p])
            lum = ch.eval(LUM + "(document.querySelector('.st-wrap'))")
            ok("② %s・%s: 画面の地は%s" % (size, p, "白い紙" if p in TESTS else "黒い"), (lum > 200) if p in TESTS else (lum < 60), lum)
            steps.append(ch.eval("[...document.querySelectorAll('.st-steps li')].findIndex((l) => l.classList.contains('on'))"))
        ok("② %s: 上の進み具合は、左から右へだけ進む（前は、「学習」から「事前テスト」へ戻っていた）" % size, all(b >= a for a, b in zip(steps, steps[1:])) and steps[0] == 0 and steps[-1] == 6 and len(set(steps)) == 7, steps)
        # ゲームの画面の左上・色
        for p in ("pre_ops", "pre_prac", "pre_build", "learn_tutorial", "free_compose", "post_prac", "post_build"):
            jump(ch, p); until(lambda: ch.eval("!!document.querySelector('#st-go')")); press(ch, "#st-go", touch)
            until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.7)
            label_ok("② %s・%s: ゲームの画面でも、左上に札「%s」が見える" % (size, p, WHERE[p]), jeval(ch, LABEL + "('#stage-no .st-kind')"), WHERE[p])
            lum = ch.eval(LUM + "(document.querySelector('#topbar'))")
            ok("② %s・%s: ゲームの上のバーの色も、%s" % (size, p, "白い紙" if p in TESTS else "黒い"), (lum > 200) if p in TESTS else (lum < 60), lum)
            r = jeval(ch, "(() => { const a = document.querySelector('#stage-badge').getBoundingClientRect(), out = []; for (const e of document.querySelectorAll('#topbar .tb-right > *, #topbar .tb-mid > *')) { if (!e.getClientRects().length) continue; const b = e.getBoundingClientRect(); if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(e.id || e.className); } return [out, document.documentElement.scrollWidth - innerWidth]; })()")
            check("② %s・%s: 札と題が、上のバーのほかのボタンに重ならない・横にはみ出さない" % (size, p), [r[0], r[1] <= 1], [[], True])
            if p == "learn_tutorial":
                r = jeval(ch, "(() => { const t = document.querySelector('.pc.guide .tag'), b = t.getBoundingClientRect(), y = b.top + b.height / 2; const seen = (x) => { const e = document.elementFromPoint(x, y); return !!e && (e === t || t.contains(e) || e === t.parentElement); }; const m = document.querySelector('#topbar .tb-right'), v = document.querySelector('#btn-sound'); const q = v ? v.getBoundingClientRect() : null, c = document.createRange(); c.selectNodeContents(t); const g = c.getBoundingClientRect(); return { t: t.textContent, left: seen(g.left + 2), right: seen(g.right - 2), inside: g.left >= 0 && g.right <= innerWidth, vol: q ? [Math.round(q.left), Math.round(q.right), innerWidth] : null }; })()")
                ok("② %s: 下の駒の札「これを置こう」が、最後の字まで見える（となりの駒の下に隠れない・画面の外に出ない）" % size, r["t"] == "これを置こう" and r["left"] and r["right"] and r["inside"], r)
                if size in ("Mac", "スマホ横"):
                    ok("② %s: 札を足しても、上のバーの「音」が、画面の中に見える" % size, bool(r["vol"]) and r["vol"][1] <= r["vol"][2] and r["vol"][0] >= 0, r)
        jump(ch, "learn_theory"); until(lambda: ch.eval("!!document.querySelector('#st-go')")); press(ch, "#st-go", touch); until(lambda: ch.eval("__app.theory.isOpen")); time.sleep(0.4)
        label_ok("② %s: 理論の基礎の画面の上にも、札「学習 1/3」が見える" % size, jeval(ch, LABEL + "('#theory .th-head .st-kind')"), "学習 1/3")
        ch.eval("__app.study.devFill(); true")
        for p in ("result", "end"):
            jump(ch, p); time.sleep(0.4)
            check("② %s・%s: 扉も札も出さない・黒い画面" % (size, p), [ch.eval("!!document.querySelector('#study-opener')"), ch.eval("!!document.querySelector('.st-where')"), ch.eval(LUM + "(document.querySelector('#study'))") < 60, ch.eval("document.body.dataset.studyKind || ''")], [False, False, True, ""])
        check("② %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ③ チュートリアルの番号
def scenario_stages():
    for size, kw in SIZES[:2]:
        touch = bool(kw.get("touch"))
        with ChromeSession(**kw) as ch:
            ch.open("http://127.0.0.1:%d/index.html?study=main&tour=0&hints=0&opener=0&pid=T4503&cloud=off&fresh=1&dev=1" % PORT, auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(false).then(() => true)"); ch.wait_for("__app.state === 'study'", timeout=60)
            jump(ch, "learn_tutorial"); press(ch, "#st-go", touch)
            got = []
            for i in range(8):
                until(lambda: ch.eval("__app.slides && __app.slides.isOpen")); time.sleep(0.25)
                got.append(jeval(ch, "[__app.game.stage.id, document.querySelector('#slides .sl-head b').textContent, document.querySelector('#stage-no .sk-sub').textContent, document.querySelector('#stage-no .st-kind').textContent, document.body.innerText.includes('ステージ 0')]"))
                ch.eval("__app.slides.close(); true"); time.sleep(0.1)
                if i < 7:
                    ch.eval("__app.study.stageNext(__app.game.stage); true"); time.sleep(0.1)
            want = [[s, "ステージ %d/8" % (k + 1), "ステージ %d/8" % (k + 1), "学習 2/3", False] for k, s in enumerate(["t00", "t01", "t02", "t04", "t05", "t06", "t03", "t07"])]
            check("③ %s: 上のバーも説明のスライドも「ステージ 1/8」〜「8/8」（「ステージ 0」と並ばない）" % size, got, want)
            check("③ %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])
    # ふだんの遊びでは、これまでどおり「ステージ 0」から
    with ChromeSession(width=1280, height=720) as ch:
        ch.open("http://127.0.0.1:%d/index.html?tour=0&cloud=off&slides=1" % PORT, auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)"); ch.wait_for("__app.state === 'title'", timeout=60)
        ch.eval("__app.startStage(__stages[0], 'tutorial'); true"); until(lambda: ch.eval("__app.slides.isOpen")); time.sleep(0.2)
        check("③ ふだんの遊び: 番号は、これまでどおり（ステージ 0）・調査の札は出ない", jeval(ch, "[document.querySelector('#slides .sl-head b').textContent, !!document.querySelector('.st-kind'), document.body.dataset.studyKind || '']"), ["ステージ 0", False, ""])


# ---------------------------------------------------------------- ④ 参加者番号（1枚の QR コードを、全員で）
def seat_paths(mock):
    return sorted(p.split("/")[-2] for p in mock.data if "/seat" in p)


def scenario_seats():
    mock = MockFirebase(secret="R45")
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    q = "k=%s&cloud=%s&opener=0" % (KEY, mock.url)
    try:
        with ChromeSession(width=1280, height=760) as ch:
            open_study(ch, q)
            check("④ 1人目: 番号は P101（リンクに番号がなくてよい）", agree(ch), "P101")
            r = jeval(ch, "(() => { const s = __app.recorder.lines().find((l) => l.e === 'study_start'); return [s.pid, s.seat, s.urlPid, s.forms, s.melodies]; })()")
            check("④ 記録: 番号・札の番号・リンクの番号ではない・問題の形とメロディの順番", r, ["P101", 101, 0, ["B", "A"], ["m01", "sm3"]])
            # 同じ端末で、次の人（前の人の続きは、使わない）
            open_study(ch, q)
            press(ch, "#st-fresh"); until(lambda: ch.eval("!!document.querySelector('#st-agree')"))
            n0 = mock.rejected
            check("④ 同じ端末の2人目: P102（配りずみの P101 は、もう試さない）", [agree(ch), mock.rejected - n0], ["P102", 0])
        with ChromeSession(width=402, height=654, dpr=2, mobile=True, touch=True, ua=UA) as ch:
            open_study(ch, q)
            check("④ 別の端末（スマホ）の3人目: P103（101・102 は使われているので、次の番号）", agree(ch, True), "P103")
            r = jeval(ch, "[window.innerWidth, (() => { const b = document.querySelector('#st-pidbig').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; })(), document.querySelector('.st-kinds') !== null, document.querySelectorAll('.st-kinds b').length, [...document.querySelectorAll('.st-kinds b')].map((e) => e.textContent.replace(/[\\u200b\\ufeff]/g, ''))]")
            check("④ スマホ: 番号が、画面の中に大きく出る・画面の色の見本に、色の名前も文字で書いてある（2026-12-29 のご指定）", r[1:], [True, True, 2, ["知識・実技テスト（白色）", "学習・練習・アンケートなど（黒色）"]])
            # 同時に: 2つの記録が、同じ瞬間に番号を取っても、重ならない
            ch.eval("(async () => { localStorage.removeItem('chordlines.study.seat'); const R = __app.recorder; const mk = (s) => Object.assign(Object.create(Object.getPrototypeOf(R)), { decided: null, sink: 'cloud', cloud: R.cloud, sid: s }); window.__two = await Promise.all([mk('aaaaaaaaaaa1').claimSeat(), mk('aaaaaaaaaaa2').claimSeat(), mk('aaaaaaaaaaa3').claimSeat()]); })(); true")
            until(lambda: ch.eval("!!window.__two"))
            two = jeval(ch, "window.__two")
            ok("④ 3人が同時に始めても、番号は重ならない（104〜106）", sorted(two) == [104, 105, 106], two)
            check("④ Firebase の札: 101〜106 が 1つずつ", seat_paths(mock), ["seat%08d" % n for n in range(101, 107)])
            check("④ JS のエラー", jeval(ch, "window.__errors || []"), [])
        with ChromeSession(width=1280, height=760) as ch:
            open_study(ch, q + "&pid=T09")
            check("④ リンクに番号があるとき（ご本人の試しなど）: その番号・札は取らない", [agree(ch), len(seat_paths(mock))], ["T09", 6])
        with ChromeSession(width=1280, height=760) as ch:          # 番号の札だけが取れないとき（途中で切れた・つながりが悪い）: ばらばらの 4けたの番号で、すぐ始められる
            open_study(ch, q)
            ch.eval("(() => { const f = window.fetch; window.fetch = (u, o) => (/\\/seat\\d+\\//.test(String(u)) ? new Promise((_, no) => { if (o && o.signal) o.signal.addEventListener('abort', () => no(new Error('abort'))); }) : f(u, o)); })(); true")
            for s in ("#st-consent-0", "#st-consent-1", "#st-consent-2", "#st-agree"):
                press(ch, s)
            time.sleep(0.3)
            check("④ つながりが悪いとき: 待っているあいだ、ボタンの文が「番号を取っています…」・もう一度は押せない", jeval(ch, "[document.querySelector('#st-agree').textContent, document.querySelector('#st-agree').disabled, document.querySelector('#st-decline').disabled]"), ["番号を取っています…", True, True])
            t0 = time.time(); until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"), 15)
            pid = ch.eval("(document.querySelector('#st-pidbig') || {}).textContent || ''")
            ok("④ つながらないまま: 数秒で、4けたの番号（P1000〜）で始まる", len(pid) == 5 and pid.startswith("P") and pid[1:].isdigit() and time.time() - t0 < 8, [pid, round(time.time() - t0, 1)])
            check("④ その番号も、記録に残る（seat = 0）", jeval(ch, "(() => { const s = __app.recorder.lines().find((l) => l.e === 'study_start'); return s.seat; })()"), 0)
        with ChromeSession(width=1280, height=760) as ch:          # 合言葉のないリンク（記録は、自動では届かない）: 番号は、ばらばらの 4けた
            open_study(ch, "cloud=off&opener=0")
            pid = agree(ch)
            ok("④ 記録を自動で送れないリンク: 4けたの番号", len(pid) == 5 and pid[1:].isdigit(), pid)
    finally:
        mock.stop()


# ---------------------------------------------------------------- ⑤ 同じリンクで、続きから・別の人は新しく
def scenario_resume():
    mock = MockFirebase(secret="R45b")
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    q = "k=%s&cloud=%s&opener=0" % (KEY, mock.url)
    try:
        for size, kw in SIZES[:2]:
            touch = bool(kw.get("touch"))
            with ChromeSession(**kw) as ch:
                open_study(ch, q); pid = agree(ch, touch)
                press(ch, "#st-sound", touch); press(ch, "#st-next", touch); until(lambda: ch.eval("__app.study.phase") == "bg")
                open_study(ch, q)
                r = jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-tag').textContent, document.querySelector('#st-continue').textContent, document.querySelector('#st-fresh').textContent, [...document.querySelectorAll('#study .st-btn.primary')].map((b) => b.id)]")
                check("⑤ %s: 途中で閉じて、同じ QR コードを開くと、番号が大きく出て「（番号）の続きから」か「新しく始める（別の人）」を選べる" % size, r, ["前回の続きがあります", "参加者番号 " + pid, pid + " の続きから始める", "新しく始める（別の人）", ["st-continue"]])
                b = jeval(ch, "[...document.querySelectorAll('.st-actions button')].map((e) => { const q = e.getBoundingClientRect(); return [q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight, Math.round(q.height), (() => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map((z) => Math.round((z.top + z.bottom) / 16))).size; })()]; })")
                ok("⑤ %s: 2つのボタンが、画面の中・押せる大きさ・文は2行まで" % size, all(x[0] and x[1] >= 36 and x[2] <= 2 for x in b), b)
                press(ch, "#st-continue", touch); until(lambda: ch.eval("__app.study.phase") == "bg")
                check("⑤ %s: 続きから: 同じ番号のまま" % size, ch.eval("__app.study.state.pid"), pid)
                # 最後まで終えて、結果の画面のまま閉じた → 次の人は「新しく始める」が黄色
                ch.eval("__app.study.devFill(); __app.study.devJump('result'); true"); time.sleep(0.4)
                open_study(ch, q)
                r = jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-card').textContent.includes(%s), [...document.querySelectorAll('#study .st-btn.primary')].map((b) => b.id), document.querySelector('.st-top').textContent.includes(%s)]" % (json.dumps(pid), json.dumps(pid)))
                check("⑤ %s: 前の人が最後まで終えているとき: 「新しく始める」が黄色・上のバーに前の人の番号を出さない" % size, r, ["前の人の結果が残っています", True, ["st-fresh"], False])
                press(ch, "#st-fresh", touch); until(lambda: ch.eval("!!document.querySelector('#st-agree')"))
                p2 = agree(ch, touch)
                ok("⑤ %s: 次の人は、次の番号" % size, p2.startswith("P") and int(p2[1:]) == int(pid[1:]) + 1, [pid, p2])
                check("⑤ %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])
    finally:
        mock.stop()


# ---------------------------------------------------------------- ⑥ 理論の基礎で足した2枚
def scenario_theory():
    for size, kw in SIZES:
        touch = bool(kw.get("touch"))
        with ChromeSession(**kw) as ch:
            open_study(ch, "pid=T4506&cloud=off&fresh=1&dev=1&opener=0")
            jump(ch, "learn_theory"); press(ch, "#st-go", touch); until(lambda: ch.eval("__app.theory.isOpen"))
            r = jeval(ch, "__app.theory.chapters[3].cards.map((c) => c.id)")
            check("⑥ %s: 調査の第4章は 10枚（足した c4-11・c4-9・c4-10 は、まとめの前・発展の c4-8 は通さない）" % size, r, ["c4-1", "c4-2", "c4-3", "c4-4", "c4-5", "c4-6", "c4-11", "c4-9", "c4-10", "c4-7"])
            # ほかのキーのコード
            ch.eval("__app.theory.start('c4', 7); true"); time.sleep(0.4)
            base = jeval(ch, "[...document.querySelectorAll('.kc-row.base .kc-pad')].map((e) => e.textContent)")
            check("⑥ %s: 上の段は C メジャーキー（C Dm Em F G Am Bm(♭5)）" % size, base, ["C", "Dm", "Em", "F", "G", "Am", "Bm(♭5)"])
            press(ch, ".kc-keys button:nth-child(1)", touch); time.sleep(0.2)
            r1 = jeval(ch, "[[...document.querySelectorAll('.kc-row:not(.base) .kc-pad')].map((e) => e.textContent), document.querySelector('.tw-keychords').classList.contains('is-done')]")
            press(ch, ".kc-keys button:nth-child(2)", touch); time.sleep(0.2)
            r2 = jeval(ch, "[[...document.querySelectorAll('.kc-row:not(.base) .kc-pad')].map((e) => e.textContent), document.querySelector('.tw-keychords').classList.contains('is-done')]")
            check("⑥ %s: G を選ぶと、G Am Bm C D Em F♯m(♭5)・D を選ぶと、D Em F♯m G A Bm C♯m(♭5)・2つ選んだら「できました」" % size, [r1, r2], [[["G", "Am", "Bm", "C", "D", "Em", "F♯m(♭5)"], False], [["D", "Em", "F♯m", "G", "A", "Bm", "C♯m(♭5)"], True]])
            press(ch, ".kc-row:not(.base) .kc-pad:nth-child(6)", touch); time.sleep(0.2)
            ok("⑥ %s: コードを押すと、鍵盤にその音の印・名前と構成音が出る（D メジャーキーの Ⅵm = Bm）" % size, jeval(ch, "[[...document.querySelectorAll('#theory .tk-key.on')].length, document.querySelector('.tw-keychords').textContent.includes('D メジャーキーの Ⅵm = Bm（B・D・F♯）')]") == [3, True], ch.eval("document.querySelector('.tw-keychords').textContent"))
            # メロディに合うコード
            ch.eval("__app.theory.start('c4', 8); true"); time.sleep(0.4)
            check("⑥ %s: メロディの音（E）が、鍵盤に ♪ の印で出る" % size, jeval(ch, "[...document.querySelectorAll('#theory .tk-key.mel')].map((e) => [Number(e.dataset.midi), e.querySelector('.mk').textContent])"), [[64, "♪"]])
            press(ch, '.tq-opt[data-k="1"]', touch); time.sleep(0.25)
            check("⑥ %s: 違うコードを選ぶと、どの音が入っていないかが出る・もう一度選べる" % size, jeval(ch, "[document.querySelector('.tq-fb').textContent.includes('E は入っていません'), document.querySelector('.tq').classList.contains('is-done')]"), [True, False])
            for k in ("0", "2", "1"):          # ① E → C ／ ② B と D → G ／ ③ 長い A と短い B → F
                until(lambda: ch.eval("!!document.querySelector('.tq-opt[data-k=\"%s\"]:not(:disabled)')" % k)); press(ch, '.tq-opt[data-k="%s"]' % k, touch); time.sleep(0.25)
                if ch.eval("!!document.querySelector('.tq-next')"):
                    press(ch, ".tq-next", touch); time.sleep(0.2)
            check("⑥ %s: 3問とも答えると「できました」・次へ進める" % size, jeval(ch, "[document.querySelector('.tq').classList.contains('is-done'), document.querySelector('#th-next').classList.contains('locked') || document.querySelector('#th-next').disabled]"), [True, False])
            o = jeval(ch, "(() => { const b = document.querySelector('#theory .th-body'); return b.scrollWidth - b.clientWidth; })()")
            ok("⑥ %s: 横にはみ出さない" % size, o <= 0, o)
            check("⑥ %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑦ 事後のメロディ・技の名前
def scenario_melody():
    for size, kw in SIZES[:3]:
        touch = bool(kw.get("touch"))
        with ChromeSession(**kw) as ch:
            open_study(ch, "pid=T4504&cloud=off&fresh=1&dev=1&opener=0")
            check("⑦ %s: 番号 4504: 事前 = m01・事後 = sm3" % size, (agree(ch, touch), jeval(ch, "__app.study.state.order.melodies"))[1], ["m01", "sm3"])
            jump(ch, "post_prac"); press(ch, "#st-go", touch); until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.6)
            r = jeval(ch, "[__app.game.stage.baseId, document.querySelector('#stage-title').textContent, [...document.querySelectorAll('#melody-roll .mr-title')].filter((e) => e.getClientRects().length).map((e) => e.textContent)]")
            ok("⑦ %s: 題「メロディにコードをつける」が、帯の見出しと2回並ばない（帯は「課題のメロディ」か、なし）" % size, r[0] == "sm3" and r[1] == "メロディにコードをつける" and all(x == "課題のメロディ" for x in r[2]), r)
            for k, n in enumerate(["Ⅳ", "Ⅴ", "Ⅲm", "Ⅵm", "Ⅱm", "Ⅴ", "Ⅰ", "Ⅰ"]):
                ch.eval("__app.game.place(%d, __app.table.byName(%r).id); true" % (k, n))
            time.sleep(0.3); press(ch, "#btn-melody-done", touch); until(lambda: ch.eval("!!document.querySelector('.st-pstrip')"))
            p = jeval(ch, "__app.study.state.practical.post")
            check("⑦ %s: 合うコードを置くと、8か所とも合う・長い音も8か所とも合う・王道進行とツーファイブワンになる" % size, [p["fit"], p["held"], "王道進行" in p["techs"], "ツーファイブワン" in p["techs"]], [8, 8, True, True])
            jump(ch, "pre_build"); press(ch, "#st-go", touch); until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.5)
            for k, n in enumerate(["Ⅳ", "Ⅴ", "Ⅲm", "Ⅵm", "Ⅱm", "Ⅴ", "Ⅰ", "Ⅰ"]):
                ch.eval("__app.game.place(%d, __app.table.byName(%r).id); true" % (k, n))
            time.sleep(0.3); press(ch, "#btn-build-done", touch); until(lambda: ch.eval("!!document.querySelector('.st-tchips')"))
            t = jeval(ch, "[...document.querySelectorAll('.st-tchips .tc')].map((e) => e.textContent)")
            ok("⑦ %s: 「見つけた技」の名前は、チュートリアルで習う名前（王道進行・ツーファイブワン）" % size, "王道進行" in t and "ツーファイブワン" in t and not any("Ⅳ-Ⅴ-Ⅲ-Ⅵ" in x for x in t), t)
            check("⑦ %s: JS のエラー" % size, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑧ 問題の選択肢が見える
def scenario_options():
    for size, kw in SIZES[1:]:
        with ChromeSession(**kw) as ch:
            open_study(ch, "pid=T4508&cloud=off&fresh=1&dev=1&opener=0")
            ch.eval("(async () => { const m = await import('./js/game/study/items.js'); window.__items = [...m.setItems('A'), ...m.setItems('B')]; window.__view = m.presentItem; })(); true")
            until(lambda: ch.eval("!!window.__items"))
            jump(ch, "pre_test")
            bad = []
            for i in range(24):
                r = jeval(ch, "(() => { const it = window.__items[%d]; __app.study.ui.quiz({ index: 4, total: 12, view: window.__view(it, 'T4508'), tag: '知識テスト', onNext: () => {}, onStop: () => {} }); const f = document.querySelector('.st-foot').getBoundingClientRect(), m = document.querySelector('.st-main'); const o = [...document.querySelectorAll('.st-opts .st-opt:not(.dk)')].map((b) => b.getBoundingClientRect()); return { id: it.id, seen: o.filter((q) => q.top >= m.getBoundingClientRect().top - 1 && q.bottom <= f.top + 1).length, h: Math.min(...o.map((q) => Math.round(q.height))), cols: new Set(o.map((q) => Math.round(q.left))).size, ovx: document.documentElement.scrollWidth - innerWidth, scroll: m.scrollHeight - m.clientHeight }; })()" % i)
                if r["seen"] < (4 if size != "小さいスマホ" else 3) or r["h"] < 34 or r["ovx"] > 1 or (size == "スマホ横" and r["cols"] != 2):
                    bad.append(r)
            check("⑧ %s: 全24問で、4つの選択肢が、下へ動かさずに見える（小さいスマホは3つ以上）・押せる大きさ・横持ちは2列" % size, bad, [])


def main():
    global PORT
    parts = ("doors", "labels", "stages", "seats", "resume", "theory", "melody", "options")
    only = [a for a in sys.argv[1:] if a in parts] or list(parts)
    if not chrome_available():
        print("test_round45_ui: Chrome がないので、省略")
        return 0
    srv, PORT = serve()
    try:
        for name in only:
            t0 = time.time()
            if name == "doors":
                for size, kw in SIZES:
                    scenario_doors(size, kw)
            elif name == "labels":
                for size, kw in SIZES:
                    scenario_labels(size, kw)
            else:
                {"stages": scenario_stages, "seats": scenario_seats, "resume": scenario_resume, "theory": scenario_theory, "melody": scenario_melody, "options": scenario_options}[name]()
            if len(only) < len(parts) or os.environ.get("TIMES"):
                print("  （%s %.0f秒）" % (name, time.time() - t0))
    finally:
        srv.shutdown()
    print("test_round45_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
