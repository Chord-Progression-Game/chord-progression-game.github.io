#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第23弾（2026-12-04）: 「音楽理論の基礎」と「機能の案内」と、振動の確認ページ（K）。本物の Chrome・本物のマウス・指で確かめる。
  ① タイトルのメニューのいちばん上に「音楽理論の基礎」。押すと開く（タイトルの音楽は止まる）・目次（6章）・1枚ずつ進む
  ② 鍵盤をタップすると、その音が鳴る（音名の3つの言い方が出る）/ クイズ（まちがい → ヒント・正解 → 説明・全問で ✓・保存）
  ③ 度を数える（白鍵2つ → 5度）・黒鍵の名前（ファ♯ を押す）・スケールの組み立て（G メジャー。まちがいのヒント・ファ♯）・
     同主調（3・6・7番目を下げる）・ダイアトニックコード（Ⅰ〜Ⅶ。Ⅶm(♭5)）・4種類の名前・コード進行を聴く・自分で並べる
  ④ まとめまで来ると、その章は完了・Esc（1枚 → 目次 → 閉じる）・閉じるとタイトルの音楽がもどる・最後の章から「チュートリアルへ」
  ⑤ 用語の青い下線（タップで説明）・音の ON/OFF（ミュートのときは鳴らさない）
  ⑥ スマホの縦・横: はみ出さない・題が1段・押すところが大きい・指で押せる
  ⑦ 機能の案内: はじめてのタイトル・遊ぶ画面（フリープレイは、その機能も）。どこを押しても、次へ・スキップ・Esc・二度目は出ない・
     案内のあいだは、盤をさわれない・スペースで演奏が切りかわらない・MENU の「機能の案内」で、もう一度・チュートリアルは、説明のスライドを閉じたあと
  ⑧ 振動の確認ページの K: 3つの列（ふつう・スイッチ・ラベル）が、どれも見えて、横に動かせる・ラベルを押すと、スイッチが切りかわる
実行:  python3 tools/host_tests/test_round23_ui.py
Chrome がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, click, open_game  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
fails = 0
checks = 0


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
        print("FAIL %s %s" % (name, info))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def pos(ch, sel):
    """ 要素を見えるところまで動かして、まん中の座標 """
    return jeval(ch, "(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()" % json.dumps(sel))


def mclick(ch, sel, wait=0.25):
    p = pos(ch, sel)
    if p is None:
        return False
    time.sleep(0.05)
    click(ch, p[0], p[1])
    time.sleep(wait)
    return True


def mtap(ch, sel, wait=0.3):
    p = pos(ch, sel)
    if p is None:
        return False
    time.sleep(0.05)
    ch.tap(p[0], p[1])
    time.sleep(wait)
    return True


SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); }; en.__spy = 1; return 1; })()"""
KEY = "#theory .tk-key[data-midi=\"%d\"]"
OPT = "#theory .tq-opt[data-k=\"%d\"]"


def card(ch):
    return ch.eval("(document.querySelector('#theory .th-card') || { dataset: {} }).dataset.card || null")


def task_text(ch):
    return ch.eval("(document.querySelector('#theory .th-task') || {}).textContent || ''")


def read_text(ch, k=0):
    return ch.eval("([...document.querySelectorAll('#theory .tk-read')][%d] || {}).textContent || ''" % k)


def answer_quiz(ch, answers, label):
    """ answers: 問題ごとの、正解の番号。最初の問題だけ、先に間違える """
    for qi, a in enumerate(answers):
        if qi == 0:
            wrong = 0 if a != 0 else 1
            mclick(ch, OPT % wrong)
            ok("%s: 間違えると、その選びが赤く・押せなくなり、ヒントが出る" % label, jeval(ch, "(() => { const b = document.querySelector('#theory .tq-opt[data-k=\"%d\"]'); const f = document.querySelector('#theory .tq-fb'); return b.classList.contains('ng') && b.disabled && f.classList.contains('ng') && f.textContent.length > 4; })()" % wrong) is True)
        mclick(ch, OPT % a)
        ok("%s: %d問目の正解が、緑になり、説明が出る" % (label, qi + 1), jeval(ch, "(() => { const b = document.querySelector('#theory .tq-opt[data-k=\"%d\"]'); const f = document.querySelector('#theory .tq-fb'); return b.classList.contains('ok') && f.classList.contains('ok'); })()" % a) is True)
        if qi + 1 < len(answers):
            mclick(ch, "#theory .tq-next")


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(1.0)
        # ---- ① 開く ----
        check("① タイトルのメニューの一番上が「音楽理論の基礎」", ch.eval("document.querySelector('#title .menu button').dataset.act"), "theory")
        ok("① はじめは、タイトルの音楽が鳴っている", ch.eval("__app.engine.playing") is True)
        mclick(ch, '#title .menu button[data-act="theory"]', 0.8)
        check("① 押すと開く（state = theory・重ねた画面 = theory）", jeval(ch, "[__app.state, document.body.dataset.overlay, !document.querySelector('#theory').classList.contains('hidden')]"), ["theory", "theory", True])
        ok("① タイトルの音楽は止まる", ch.eval("__app.engine.playing") is False)
        time.sleep(1.6)
        ok("① タイトルのデモ（盤に駒を置く）も止まる", ch.eval("__app.game.board.every((x) => x === null)") is True)
        check("① 目次: 7つの章・進み具合", jeval(ch, "[document.querySelectorAll('#theory .th-ch').length, document.querySelector('#theory .th-prog').textContent]"), [7, "0 / 7 章 完了"])
        mclick(ch, "#th-resume", 0.5)
        check("① 「第1章から ▶」で、第1章の1枚目「この画面の使い方」（2026-12-30）", card(ch), "c1-0")
        ch.eval("__app.theory.start('c1', 1)"); time.sleep(0.4)
        ch.eval(SPY)
        # ---- ② 鍵盤 ----
        mclick(ch, KEY % 64)
        ok("② 鍵盤（ミ）を押すと、その音が鳴る", jeval(ch, "__app.engine.__calls.slice(-1)[0]") == [64])
        ok("② 音名の3つの言い方が出る（ミ ／ E ／ ホ）", "ミ ／ E ／ ホ" in read_text(ch), read_text(ch))
        mclick(ch, "#th-next")
        check("② 次へ → 2枚目", card(ch), "c1-2")
        mclick(ch, '#theory .th-seg button[data-sys="iroha"]')
        check("② 言い方を「ハニホ」にすると、鍵盤の文字がかわる", ch.eval("document.querySelector('#theory .tk-key[data-midi=\"60\"] .lb').textContent"), "ハ")
        ok("② 課題のある1枚: 下の欄に、残っていること（「残り …」。2026-12-31）", task_text(ch).startswith("残り") and "クイズ" in task_text(ch), task_text(ch))
        answer_quiz(ch, [1, 1, 1], "② クイズ（音名）")
        check("② 全問できると、下の欄が「✓ できました」", task_text(ch), "✓ できました")
        ok("② できたことは、保存される", ch.eval("JSON.parse(localStorage.getItem('chordlines.v1')).theory.tasks['c1-2'] === true") is True)
        # ---- ③ 度・黒鍵・組み立て・同主調・コード・4種類・コード進行 ----
        ch.eval("__app.theory.start('c1', 6)"); time.sleep(0.4)
        check("③ 度の1枚（半音・黒鍵の後の 7枚目）", card(ch), "c1-4")
        mclick(ch, KEY % 60); mclick(ch, KEY % 67, 0.4)
        ok("③ C → G を押すと「完全5度」・「C・D・E・F・G の5つめ ／ 半音7つ」", "完全5度" in ch.eval("document.querySelector('#theory .iv-l1').textContent") and "C・D・E・F・G の5つめ" in ch.eval("document.querySelector('#theory .iv-panel').textContent") and "半音7つ" in ch.eval("document.querySelector('#theory .iv-panel').textContent"), ch.eval("document.querySelector('#theory .iv-panel').textContent"))
        check("③ 鍵盤の上のかっこにも「完全5度」", ch.eval("(document.querySelector('#theory .tk-brace b') || {}).textContent"), "完全5度")
        mclick(ch, KEY % 61)
        ok("③ 度の1枚でも、黒鍵が押せる（2026-12-07。C♯ を選んだ表示）", "選びました" in ch.eval("document.querySelector('#theory .iv-l1').textContent"), ch.eval("document.querySelector('#theory .iv-l1').textContent"))
        ch.eval("__app.theory.start('c1', 5)"); time.sleep(0.4)
        mclick(ch, KEY % 67)
        ok("③ 黒鍵の課題: 違う鍵盤を押すと「それは… の鍵盤です」（英語の音名）", "それは「G」の鍵盤です" in read_text(ch), read_text(ch))
        mclick(ch, KEY % 66); mclick(ch, KEY % 70)
        check("③ ファ♯ → シ♭ を押すと、できた", task_text(ch), "✓ できました")
        ch.eval("__app.theory.start('c2', 3)"); time.sleep(0.4)
        check("③ A から始めるスケールの1枚", card(ch), "c2-4")
        mclick(ch, KEY % 71)
        ok("③ 組み立て: 始まりの音（A）から押す。ほかの鍵盤では「始まりの音は A です」", "始まりの音は A" in read_text(ch), read_text(ch))
        mclick(ch, KEY % 69); mclick(ch, KEY % 71)
        mclick(ch, KEY % 74)
        ok("③ 組み立て: 間違えると「半音3つ上です。次は 全音…」", "半音3つ上" in read_text(ch) and "全音" in read_text(ch), read_text(ch))
        for m in (73, 74, 76):
            mclick(ch, KEY % m)
        ok("③ 組み立て: 6つ目は ファ（白鍵）ではない", (mclick(ch, KEY % 77) and "半音1つ上" in read_text(ch)), read_text(ch))
        mclick(ch, KEY % 78); mclick(ch, KEY % 80); mclick(ch, KEY % 81, 0.5)
        ok("③ 組み立て: C♯・F♯・G♯ で、A メジャースケールができる", ch.eval("document.querySelector('#theory .tw-build').classList.contains('is-done')") is True and "C♯・F♯・G♯" in read_text(ch), read_text(ch))
        check("③ 組み立て: できた", task_text(ch), "✓ できました")
        ch.eval("__app.theory.start('c3', 2)"); time.sleep(0.4)
        for i in range(3):
            mclick(ch, "#theory .tw-lower .th-row.wrap button:nth-child(%d)" % (i + 1), 0.35)
        info = ch.eval("document.querySelector('#theory .tw-scaleinfo').textContent")
        tags = ch.eval("[...document.querySelectorAll('#theory .tk-tag')].map((e) => e.textContent).filter((x) => /[全半]/.test(x)).join('')")
        ok("③ 同主調: 3・6・7番目を下げると、C マイナースケール（音の名前・鍵盤の札が 全半全全半全全・下の文に名前）", info == "CDE♭FGA♭B♭C" and tags == "全半全全半全全" and "C マイナースケール" in read_text(ch), [info, tags, read_text(ch)])
        check("③ 同主調: できた", task_text(ch), "✓ できました")
        ch.eval("__app.theory.start('c4', 1)"); time.sleep(0.4)
        for d in range(1, 8):
            mclick(ch, '#theory .tc-pad[data-deg="%d"]' % d, 0.2)
        check("③ Ⅶ のコードは Ⅶm(♭5)（Bm(♭5)）", ch.eval("document.querySelector('#theory .tc-name').textContent"), "Ⅶm(♭5)（Bm(♭5)）")
        check("③ Ⅶ のコードの音は B・D・F", ch.eval("document.querySelector('#theory .tc-body .tc-skip').getAttribute('aria-label')"), "B・D・F")
        check("③ Ⅰ〜Ⅶ を全部押すと、できた", task_text(ch), "✓ できました")
        ch.eval("__app.theory.start('c5', 2)"); time.sleep(0.4)
        names = []
        for i in range(4):
            mclick(ch, "#theory .g7-cell:nth-of-type(%d)" % (i + 1), 0.2)
        names = jeval(ch, "[...document.querySelectorAll('#theory .g7-cell')].map((b) => b.dataset.name)")
        check("③ 4種類の名前（CM7・C7・CmM7・Cm7）", sorted(names), sorted(["CM7", "C7", "Cm7", "CmM7"]))
        for nm in names:
            mclick(ch, '#theory .g7-cell[data-name="%s"]' % nm, 0.2)
        check("③ 4つとも押すと、できた", task_text(ch), "✓ できました")
        mclick(ch, '#theory .g7-cell[data-name="Cm7"]', 0.2)
        check("③ Cm7 を押すと、鍵盤に C・E♭・G・B♭ の印・下に音の名前（英語）", jeval(ch, "[[...document.querySelectorAll('#theory .tk-key.on')].map((e) => Number(e.dataset.midi)).sort((a, b) => a - b), document.querySelector('#theory .tc-body').textContent.includes('C・E♭・G・B♭')]"), [[60, 63, 67, 70], True])
        ch.eval("__app.theory.start('c6', 0)"); time.sleep(0.4)
        mclick(ch, "#theory .tw-prog .th-btn.play", 0.6)
        ok("③ コード進行を聴く: 1つ目のマスが光る", ch.eval("document.querySelector('#theory .tp-chip').classList.contains('hit')") is True)
        time.sleep(1.3)
        ok("③ コード進行を聴く: 光が、次のマスへ進む", ch.eval("[...document.querySelectorAll('#theory .tp-chip')].findIndex((c) => c.classList.contains('hit'))") >= 1)
        time.sleep(3.8)
        check("③ コード進行を聴き終わると、できた", task_text(ch), "✓ できました")
        ch.eval("__app.theory.start('c6', 4)"); time.sleep(0.4)
        mclick(ch, '#theory .tp-pick:last-child')
        ok("③ 自分で並べる: 「→」は1番目に置けない（理由が出る）", "1番目には" in read_text(ch) and ch.eval("document.querySelectorAll('#theory .tp-slot.has').length") == 0)
        for n in ("Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"):
            mclick(ch, '#theory .tp-pick .tp-chip[data-chord="%s"]' % n, 0.2)
        check("③ 自分で並べる: 4つ入る", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot.has .tp-chip')].map((c) => c.dataset.chord)"), ["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"])
        mclick(ch, '#theory .tp-slot.has[data-i="1"]')
        check("③ 自分で並べる: 入れたコードを押すと外れる", ch.eval("document.querySelectorAll('#theory .tp-slot.has').length"), 3)
        mclick(ch, '#theory .tp-pick .tp-chip[data-chord="Ⅱm"]')
        mclick(ch, "#theory .tw-compose .th-btn.play", 0.3)
        time.sleep(5.3)
        check("③ 自分で並べる: 聴き終わると、できた", task_text(ch), "✓ できました")
        # ---- ④ 完了・Esc・チュートリアルへ ----
        ch.eval("__app.theory.start('c1', 9)"); time.sleep(0.4)
        ok("④ まとめの1枚まで来ると、その章は完了", ch.eval("JSON.parse(localStorage.getItem('chordlines.v1')).theory.done.c1 === true") is True)
        check("④ まとめの1枚の「次へ」は「第2章へ ▶」", ch.eval("document.querySelector('#th-next').textContent"), "第2章へ ▶")
        ch.key("Escape"); time.sleep(0.4)
        check("④ 1枚で Esc → 目次", jeval(ch, "[__app.theory.isOpen, !!document.querySelector('#theory .th-home')]"), [True, True])
        ok("④ 目次: 第1章は「✓ 完了」", "✓ 完了" in ch.eval("document.querySelector('#theory .th-ch[data-ch=\"c1\"] .st').textContent"))
        # ⑤ 用語・音
        mclick(ch, "#theory .th-lead .gl-term", 0.4)
        ok("⑤ 青い下線の用語を押すと、説明が出る（基礎の画面は開いたまま）", jeval(ch, "[!document.querySelector('#gl-layer').classList.contains('hidden'), __app.theory.isOpen]") == [True, True])
        click(ch, 20, 20); time.sleep(0.4)
        ok("⑤ どこかを押すと、説明が消える（基礎の画面は開いたまま）", jeval(ch, "[document.querySelector('#gl-layer').classList.contains('hidden'), __app.theory.isOpen]") == [True, True])
        ch.eval("__app.theory.start('c1', 1)"); time.sleep(0.4)
        mclick(ch, "#theory .th-sound")
        ok("⑤ 「音: ON」を押すと、ミュート（音: OFF）", jeval(ch, "[__app.muted, document.querySelector('#theory .th-sound').textContent]") == [True, "音: OFF"])
        n0 = ch.eval("__app.engine.__calls.length")
        mclick(ch, KEY % 62)
        ok("⑤ ミュートのときは、鍵盤を押しても鳴らさない・音のボタンが点滅する", ch.eval("__app.engine.__calls.length") == n0 and ch.eval("document.querySelector('#theory .th-sound').classList.contains('blink')") is True)
        mclick(ch, "#theory .th-sound")
        check("⑤ もう一度押すと、音が出る", ch.eval("__app.muted"), False)
        ch.key("Escape"); time.sleep(0.3); ch.key("Escape"); time.sleep(1.2)
        check("④ 目次で Esc → 閉じて、タイトルへ", jeval(ch, "[__app.theory.isOpen, __app.state, document.querySelector('#theory').classList.contains('hidden')]"), [False, "title", True])
        ok("④ 閉じると、タイトルの音楽が戻る", ch.eval("__app.engine.playing") is True)
        ch.eval("__app.theory.open({ chapter: 'c6', index: 5 })"); time.sleep(0.5)
        check("④ 最後の1枚の「次へ」は「チュートリアルへ ▶」", ch.eval("document.querySelector('#th-next').textContent"), "チュートリアルへ ▶")
        mclick(ch, "#th-next", 1.0)
        check("④ 「チュートリアルへ ▶」で、チュートリアルの最初のステージ", jeval(ch, "[__app.state, __app.game.stage.id, __app.theory.isOpen]"), ["play", "t00", False])
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        mtap(ch, '#title .menu button[data-act="theory"]', 0.8)
        check("⑥ %s: 指で押して開く" % label, ch.eval("__app.state"), "theory")
        ok("⑥ %s: 目次の章が見えて、押せる大きさ" % label, ch.eval("Math.min(...[...document.querySelectorAll('#theory .th-ch')].map((e) => e.getBoundingClientRect().height))") >= 44)
        bad = []
        for c, n in (("c1", 10), ("c2", 7), ("c4", 11), ("c5", 5), ("cfn", 6), ("c6", 6)):
            for i in range(n):
                ch.eval("__app.theory.start('%s', %d)" % (c, i)); time.sleep(0.15)
                r = jeval(ch, """(() => { const card = document.querySelector('#theory .th-card'), body = card.querySelector('.th-body'), cr = card.getBoundingClientRect();
                  const over = body.scrollWidth > body.clientWidth + 1 || [...card.querySelectorAll('.tw, .tk, .th-text, .tq-opts')].some((e) => { const r = e.getBoundingClientRect(); return r.right > cr.right + 1 || r.left < cr.left - 1; });
                  const small = [...card.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 26 && !b.classList.contains('th-dot') && !b.classList.contains('gl-term') && !b.classList.contains('tk-key'); }).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().height));
                  const tiny = [...card.querySelectorAll('.th-text, .tk-read, .tq-q, .tq-opt, .th-summary li')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).length;
                  const h3 = card.querySelector('.th-head h3'), x = card.querySelector('#th-close');
                  const hc = (e) => e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2;
                  const land = innerWidth > innerHeight;
                  const headOk = !h3 || !x || (land ? Math.abs(hc(h3) - hc(x)) < 14 : h3.getBoundingClientRect().top >= x.getBoundingClientRect().bottom - 4);                       // 縦持ち: 題は、ボタンの下の1段 / 横持ち（2026-12-08 から）: 題は、ボタンと同じ1行（高さを節約する）
                  const keys = [...card.querySelectorAll('.tk-key:not(.black)')].map((k) => k.getBoundingClientRect().width);
                  return { id: card.dataset.card, over, small, tiny, headOk, kmin: keys.length ? Math.min(...keys) : 99 }; })()""")
                if r["over"] or r["small"] or r["tiny"] or not r["headOk"] or r["kmin"] < 18:
                    bad.append(r)
        ok("⑥ %s: どの1枚も、はみ出さない・押すところは 26px 以上・文字は 12px 以上・題の置き場所（縦 = ボタンの下 / 横 = ボタンと同じ1行）・白鍵は 18px 以上の幅" % label, not bad, json.dumps(bad[:3], ensure_ascii=False))
        ch.eval("__app.theory.start('c1', 1)"); time.sleep(0.4)
        ch.eval(SPY)
        mtap(ch, KEY % 67)
        ok("⑥ %s: 指で鍵盤（ソ）を押すと鳴る・名前が出る" % label, jeval(ch, "__app.engine.__calls.slice(-1)[0]") == [67] and "ソ ／ G ／ ト" in read_text(ch), read_text(ch))
        ch.eval("__app.theory.start('c1', 2)"); time.sleep(0.4)
        mtap(ch, OPT % 1)
        ok("⑥ %s: 指でクイズに答えられる" % label, ch.eval("document.querySelector('#theory .tq-opt[data-k=\"1\"]').classList.contains('ok')") is True)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def run_tour(port):
    # はじめてのタイトル → 案内。どこを押しても、次へ・スキップで、おわり・二度目は出ない
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True, query="?tour=1")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        st = jeval(ch, """(() => { const sp = document.querySelector('.cm-spot').getBoundingClientRect(), b = document.querySelector('#title .menu button[data-act="theory"]').getBoundingClientRect(), bb = document.querySelector('.cm-bubble').getBoundingClientRect();
          return { id: __app.coach.id, title: document.querySelector('.cm-title').textContent, cover: sp.left <= b.left && sp.right >= b.right && sp.top <= b.top && sp.bottom >= b.bottom, inView: bb.left >= 0 && bb.right <= innerWidth && bb.top >= 0 && bb.bottom <= innerHeight, state: __app.state }; })()""")
        check("⑦ 初めてのタイトル: 案内（音楽理論の基礎のボタンを明るく残す・吹き出しが画面の中）", st, {"id": "title", "title": "音楽理論の基礎", "cover": True, "inView": True, "state": "title"})
        click(ch, 1100, 700); time.sleep(0.4)
        check("⑦ 暗いところを押すと、次へ", ch.eval("__app.coach.index"), 1)
        mclick(ch, '#coach [data-cm="skip"]', 0.4)
        check("⑦ スキップで、終わる（タイトルのまま）", jeval(ch, "[__app.coach.isOpen, __app.state, document.querySelector('#coach').classList.contains('hidden')]"), [False, "title", True])
        ok("⑦ 見た案内は、保存される", ch.eval("JSON.parse(localStorage.getItem('chordlines.v1')).tours.title === true") is True)
        ch.eval("location.reload()"); time.sleep(0.5)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(true).then(() => true)"); ch.wait_for("__app.state === 'title'", timeout=60); time.sleep(2.2)
        ok("⑦ 読み込み直しても、タイトルの案内は、もう出ない", ch.eval("__app.coach.isOpen") is False)
        # フリープレイ: 遊ぶ画面 + フリープレイの案内
        ch.eval("__app.startStage(__free(), 'free')")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        check("⑦ 初めてのフリープレイ: 遊ぶ画面とフリープレイの案内", ch.eval("__app.coach.id"), "play+free")
        board0 = jeval(ch, "__app.game.board")
        play0 = ch.eval("__app.engine.playing")
        b = jeval(ch, "(() => { const p = __app.scene.slotToScreen(1, 0); return [p.x, p.y]; })()")
        ch.eval("__app.input.setArmed && __app.input.setArmed(__app.table.byName('Ⅰ').id)")
        click(ch, b[0], b[1]); time.sleep(0.4)
        ok("⑦ 案内の間は、盤を押しても、駒は置かれない（案内が進む）", jeval(ch, "__app.game.board") == board0 and ch.eval("__app.coach.index") >= 1)
        i0 = ch.eval("__app.coach.index")
        ch.key(" "); time.sleep(0.3)
        ok("⑦ 案内の間のスペースは、演奏を切りかえない（案内が進む）", ch.eval("__app.engine.playing") == play0 and ch.eval("__app.coach.index") > i0)
        ch.key("Escape"); time.sleep(0.4)
        check("⑦ Esc で、終わる（メニューは開かない）", jeval(ch, "[__app.coach.isOpen, __app.state]"), [False, "play"])
        ok("⑦ 遊ぶ画面・フリープレイの案内も、保存される", jeval(ch, "(() => { const t = JSON.parse(localStorage.getItem('chordlines.v1')).tours; return t.play === true && t.free === true; })()") is True)
        mclick(ch, "#btn-menu", 0.4)
        mclick(ch, '#pause [data-act="tour"]', 0.6)
        check("⑦ MENU の「機能の案内」で、もう一度見られる（遊ぶ画面 + フリープレイ + 便利な機能。第32弾で、便利な機能を足した）", jeval(ch, "[__app.coach.isOpen, __app.coach.id, __app.state]"), [True, "play+free+tips", "play"])
        ch.eval("__app.showTitle()"); time.sleep(0.4)
        check("⑦ 画面を変えると、案内は閉じる", ch.eval("__app.coach.isOpen"), False)
        check("JS のエラーなし（案内）", jeval(ch, "window.__errors"), [])
    # チュートリアル: 説明のスライドを閉じたあとに、案内
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=False, query="?tour=1&slides=1")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        ch.eval("__app.coach.end('skip')")
        ch.eval("__app.startStage(__stages[0], 'tutorial')"); time.sleep(1.5)
        check("⑦ チュートリアル: はじめは説明のスライド（案内は出ない）", jeval(ch, "[__app.state, __app.coach.isOpen]"), ["slides", False])
        ch.eval("__app.slides.close()")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        check("⑦ スライドを閉じた後に、遊ぶ画面の案内", jeval(ch, "[__app.coach.id, __app.state]"), ["play", "play"])
    # スマホ: 横になぞる上のバーの中のボタンも、見えるところまで動かして、案内する
    with ChromeSession(width=390, height=844, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=False, query="?tour=1")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        ch.eval("__app.coach.end('skip')")
        ch.eval("__app.startStage(__free(), 'free')")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        def walk():
            seen = []
            for _ in range(24):
                if not ch.eval("__app.coach.isOpen"):
                    break
                seen.append(ch.eval("document.querySelector('.cm-title').textContent"))
                r = jeval(ch, "(() => { const b = document.querySelector('.cm-bubble').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1; })()")
                if not r:
                    seen.append("（吹き出しが画面の外）")
                ch.tap(195, 420); time.sleep(0.35)
            return seen
        seen = walk()
        ok("⑦ スマホ: 初めてのフリープレイの案内は、遊ぶ画面の6つ + フリープレイの4つ（シークバー・音色・音量は、ここでは出さない）・上のバーの外のボタン（プリセット・メロディ）も案内する・吹き出しは画面の中",
           seen == ["盤", "駒", "演奏", "得点", "ヒント", "MENU", "プリセット", "メロディ", "コードを作る", "場所を分ける"], json.dumps(seen, ensure_ascii=False))
        ch.eval("__app.startTour(['tips'], { force: true })")
        ch.wait_for("__app.coach.isOpen", timeout=8)
        seen = walk()
        ok("⑦ スマホ: 便利な機能の案内（シークバー・音色・音量）。上のバーの、画面の外のボタン（音色・音量）も、見えるところまで動かして案内する・吹き出しは画面の中",
           seen == ["シークバー", "音色", "音量"], json.dumps(seen, ensure_ascii=False))


def run_haptics_page(port):
    with ChromeSession(width=390, height=844, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        ch.open("http://127.0.0.1:%d/haptics-test.html" % port, auto_query=False)
        ch.wait_for("!!document.querySelector('#rowK3')", timeout=20)
        rows = jeval(ch, """['rowK1', 'rowK2', 'rowK3'].map((id) => { const r = document.getElementById(id); const first = r.firstElementChild.getBoundingClientRect(); return { n: r.children.length, scroll: r.scrollWidth > r.clientWidth + 40, firstIn: first.left >= 0 && first.right <= innerWidth }; })""")
        check("⑧ K の3つの列: 8つずつ・横にあふれて動かせる・1つ目が画面の中", rows, [{"n": 8, "scroll": True, "firstIn": True}] * 3)
        ok("⑧ K3 の四角は、見えないスイッチのラベル", ch.eval("[...document.querySelectorAll('#rowK3 label')].every((l) => l.htmlFor === 'swK3') && !!document.getElementById('swK3')") is True)
        p = jeval(ch, "(() => { const r = document.getElementById('rowK1'); r.scrollIntoView({ block: 'center' }); const b = r.getBoundingClientRect(); return [b.left + b.width * 0.75, b.top + b.height / 2]; })()")
        time.sleep(0.3)
        ch.touch_drag(p[0], p[1], p[0] - 200, p[1], steps=14)
        time.sleep(0.4)
        ok("⑧ K1（普通の四角）は、横になぞると動く", ch.eval("document.getElementById('rowK1').scrollLeft") > 20)
        q = jeval(ch, "(() => { const l = document.querySelector('#rowK3 label'); l.scrollIntoView({ block: 'center' }); const b = l.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
        time.sleep(0.3)
        c0 = ch.eval("document.getElementById('swK3').checked")
        ch.tap(q[0], q[1]); time.sleep(0.4)
        ok("⑧ K3 のラベルを指で押すと、見えないスイッチが切りかわる（= iPhone で震える仕組み）", ch.eval("document.getElementById('swK3').checked") != c0)
        ok("⑧ 記録の行が出る", "K3" in ch.eval("document.querySelector('#cK .log').textContent"))


def main():
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    srv, port = serve()
    try:
        run_pc(port)
        run_phone(port, 390, 844, "スマホ縦 390×844")
        run_phone(port, 844, 390, "スマホ横 844×390")
        run_tour(port)
        run_haptics_page(port)
    finally:
        srv.shutdown()
    print("test_round23_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
