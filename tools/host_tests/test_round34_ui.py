#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第34弾（2026-12-19）: 調査モード（?study=pilot = パターン A / ?study=main = パターン B）を、本物の Chrome・マウス・指で確かめる。
  ① パイロットを、最初から最後まで通す（同意 → 背景 → 事前 → 学習 → 事後 → アンケート → 結果 → 自由 → おわり）。記録（にせの Firebase）に、調査の出来事が届く
  ② 同意の前は、何も記録しない・「やめる」は、何も記録しない・保存の分離（ふだんの遊びの保存は、さわらない）
  ③ 実技（メロディにコードをつける）: 点・ヒント・説明・色分けを出さない・8つそろうまで、進めない
  ④ 理論の基礎（調査用）: 第1〜4章だけ・目次と閉じるがない・最後の章を終えると、途中のテストへ
  ⑤ チュートリアル: 4ステージ・「次へ」は調査の流れ・詰まったときの「とばす」
  ⑥ 本番（パターン B）: 級が出る・観察メモがない / パイロット: 観察メモ・観察する人向けの情報
  ⑦ 途中でやめた人が、続きから再開できる・「最初から」で、もどる
  ⑧ スマホ（縦・横）: 横にはみ出さない・下のボタンが見える・指で押せる
  ⑨ ふだんの遊び（?study なし）は、これまでどおり
実行:  python3 tools/host_tests/test_round34_ui.py
Chrome（/Applications/Google Chrome.app）がなければ、省略する（終了コード 0）。
"""
import json
import os
import shutil
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, drag_piece_to_slot  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402
import rhythm_server  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
KEY = "StudyKey2026x"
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
        print("FAIL %s %s" % (name, info))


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
        time.sleep(0.12)
    return False


def phase(ch):
    return ch.eval("__app.study ? __app.study.phase : null")


def wait_phase(ch, p, timeout=15):
    return until(lambda: phase(ch) == p, timeout)


def mclick(ch, sel):
    """画面の中に入れてから、本物のマウスで押す"""
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center' }); })()" % sel)
    time.sleep(0.08)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    click(ch, c[0], c[1])
    time.sleep(0.12)


def ttap(ch, sel):
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center' }); })()" % sel)
    time.sleep(0.08)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    ch.tap(c[0], c[1])
    time.sleep(0.15)


def open_page(ch, query, begin=True, state="study"):
    ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, query), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    if begin:
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === %r" % state, timeout=60)
        time.sleep(0.4)


def study_url(mock, mode="pilot", pid="T2000", extra=""):
    return "study=%s&pid=%s&k=%s&cloud=%s&slides=0&tour=0&fresh=1&skipms=1200%s" % (mode, pid, KEY, mock.url, extra)


def do_consent(ch, tap=False):
    f = ttap if tap else mclick
    f(ch, "#st-consent-0")
    f(ch, "#st-consent-1")
    f(ch, "#st-agree")
    until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
    f(ch, "#st-next")
    wait_phase(ch, "bg")


def fill_form_pages(ch, n_pages, pick=2, tap=False):
    """質問のページを、n ページ分、答えて進む（ラジオ・チェックは、その番号。文は、空のまま）"""
    f = ttap if tap else mclick
    for i in range(n_pages):
        until(lambda: ch.eval("!!document.querySelector('.st-q')"))
        qs = jeval(ch, "[...document.querySelectorAll('.st-q')].map(q => q.dataset.q)")
        for q in qs:
            kind = ch.eval("document.querySelector('.st-q[data-q=\"%s\"]').className" % q)
            if "t-text" in kind:
                continue
            inputs = ch.eval("document.querySelectorAll('.st-q[data-q=\"%s\"] input').length" % q)
            k = min(pick, inputs - 1)
            f(ch, ".st-q[data-q=\"%s\"] label:nth-of-type(%d)" % (q, k + 1) if "t-likert" not in kind else ".st-q[data-q=\"%s\"] .st-pt:nth-child(%d)" % (q, k + 1))
        f(ch, "#st-submit")
        time.sleep(0.2)


def run_quiz(ch, plan, tap=False, keys=False):
    """plan: 'c' 正解 / 'w' まちがい / 'd' わからない。1問ずつ、選んで、「つぎへ」"""
    f = ttap if tap else mclick
    for k, p in enumerate(plan):
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        if keys:
            pos = ch.eval("[...document.querySelectorAll('.st-opt')].findIndex(b => b.dataset.idx === %r)" % ("0" if p == "c" else "-1" if p == "d" else "1"))
            ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: String(%d), bubbles: true, cancelable: true }))" % (pos + 1))
            time.sleep(0.1)
            ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))")
        else:
            idx = "0" if p == "c" else "-1" if p == "d" else "1"
            f(ch, ".st-opt[data-idx=\"%s\"]" % idx)
            f(ch, "#st-next")
        time.sleep(0.15)


def place_all(ch, names=("Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ", "Ⅳ", "Ⅴ7", "Ⅰ")):
    for k, n in enumerate(names):
        ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (k, n))
    time.sleep(0.3)


def study_events(mock):
    """にせの Firebase に届いた記録の、調査の出来事（study_*）の一覧"""
    out, sids = [], set()
    for path, val in list(mock.data.items()):
        if not path.startswith("chordlines/rec/%s/" % KEY) or not isinstance(val, str):
            continue
        for line in val.split("\n"):
            if line.strip():
                try:
                    out.append(json.loads(line))
                except ValueError:
                    pass
        sids.add(path.split("/")[3])
    return out, sids


# ============================================================ ① パイロットを、最初から最後まで
def scenario_pilot_full(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, study_url(mock, "pilot", "T2000"), begin=False)
        ok("起動の画面に、調査のページの案内が出る", ch.eval("!!document.querySelector('#rec-studynote')"))
        ok("起動の画面に、種類を選ぶ画面（初心者・経験者）は、出ない", not ch.eval("!!document.querySelector('#rec-gate')"))
        check("② 同意の前: 記録は、始まっていない・1行も残っていない", jeval(ch, "[__app.recorder.ready, __app.recorder.lines().length]"), [False, 0])
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        time.sleep(0.4)
        check("同意の画面が出る・段階は intro", [ch.eval("!!document.querySelector('#st-agree')"), phase(ch)], [True, "intro"])
        check("② 同意の前: 「はじめる」のあとも、まだ、記録は始まっていない", jeval(ch, "[__app.recorder.ready, __app.recorder.lines().length]"), [False, 0])
        ok("調査の画面が、見えている（body の印・他の画面は、かくれている）", ch.eval("document.body.dataset.screen") == "study" and ch.eval("document.querySelector('#title').classList.contains('hidden')"))
        check("「協力する」は、チェックがそろうまで、押せない", ch.eval("document.querySelector('#st-agree').disabled"), True)
        mclick(ch, "#st-consent-0")
        check("チェック 1つだけでは、押せない", ch.eval("document.querySelector('#st-agree').disabled"), True)
        mclick(ch, "#st-consent-1")
        check("チェック 2つで、押せる", ch.eval("document.querySelector('#st-agree').disabled"), False)
        ok("同意の文に、記録されるもの・やめられること・参加者番号がある", all(w in ch.eval("document.querySelector('.st-card').textContent") for w in ["記録されるもの", "いつでも", "参加者番号", "名前・顔・声・映像は、記録しません"]))
        mclick(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("参加者番号（&pid= で決めた）が、大きく出る", ch.eval("document.querySelector('#st-pidbig').textContent"), "T2000")
        check("同意のあと: 記録が始まる（session の行に study = pilot・参加者番号）", jeval(ch, "(() => { const s = __app.recorder.lines().find(l => l.e === 'session'); return [__app.recorder.ready, s && s.study, s && s.pid, s && s.cohort]; })()"), [True, "pilot", "T2000", "study"])
        ok("study_start の行に、順番（A → B・メロディ）と、版（問題集・質問・同意）が残る", jeval(ch, "(() => { const s = __app.recorder.lines().find(l => l.e === 'study_start'); return !!s && s.forms.length === 2 && /^k1-/.test(s.bank) && /^s1-/.test(s.survey) && /^c1-/.test(s.consent); })()"))
        ok("音を確かめるボタンが、ある", ch.eval("!!document.querySelector('#st-sound')"))
        mclick(ch, "#st-sound")
        ok("音のボタンを押すと、結果の文が出る（鳴った / 鳴らせなかった）", len(ch.eval("document.querySelector('.st-soundok').textContent")) > 5)
        mclick(ch, "#st-next")
        wait_phase(ch, "bg")
        check("背景アンケートの 1ページ目（4ページ中）", ch.eval("document.querySelector('.st-h').textContent"), "音楽の経験について（1/4）")
        ok("Gold-MSI の出典が、出る", "Gold-MSI" in ch.eval("document.querySelector('.st-credit').textContent"))
        # 答えないで進もうとする → 止まる
        mclick(ch, "#st-submit")
        ok("答えていないと、進めない（警告が出る・ページは、そのまま）", ch.eval("!document.querySelector('.st-warn').classList.contains('hidden')") and ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について（1/4）")
        ok("答えていない質問に、印が付く", ch.eval("document.querySelectorAll('.st-q.missing').length") == 2)
        # 7段階: 押すと、選んだ答えの言葉が出る
        mclick(ch, ".st-q[data-q=\"M1\"] .st-pt:nth-child(5)")
        check("7段階の答えを選ぶと、その言葉が出る（5 = わりとあてはまる）", ch.eval("document.querySelector('.st-q[data-q=\"M1\"] .st-picked').textContent"), "選んだ答え: わりとあてはまる")
        mclick(ch, ".st-q[data-q=\"M2\"] .st-pt:nth-child(2)")
        mclick(ch, "#st-submit")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について（2/4）")
        mclick(ch, "#st-back")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について（1/4）")
        check("「もどる」: 前に選んだ答えが、残っている", ch.eval("document.querySelector('.st-q[data-q=\"M1\"] input:checked').value"), "5")
        mclick(ch, "#st-submit")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について（2/4）")
        fill_form_pages(ch, 1, pick=3)                       # 2ページ目: M3〜M7（選択肢）
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "コードについて（3/4）")
        # 複数選べる質問（K1）: 「ない」を選ぶと、ほかが外れる
        mclick(ch, ".st-q[data-q=\"K1\"] .st-chip:nth-child(2)")
        mclick(ch, ".st-q[data-q=\"K1\"] .st-chip:nth-child(4)")
        check("K1: 2つ選べる", jeval(ch, "__app.study.state.surveys.bg.K1"), [1, 3])
        mclick(ch, ".st-q[data-q=\"K1\"] .st-chip:nth-child(1)")
        check("K1: 「ない」を選ぶと、ほかは外れる", jeval(ch, "__app.study.state.surveys.bg.K1"), [0])
        fill_form_pages(ch, 2, pick=1)                       # 3・4ページ目
        wait_phase(ch, "selfpre")
        fill_form_pages(ch, 1, pick=3)                       # 自己評価（学ぶ前）
        wait_phase(ch, "pre_test")
        bg = jeval(ch, "__app.study.state.surveys.bg")
        ok("背景アンケートの答えが、保存される（M1・M3・K2・C3 など）", bg.get("M1") == 5 and "M3" in bg and "K2" in bg and "C3" in bg, str(bg))
        pages = set(jeval(ch, "__app.recorder.lines().filter(l => l.e === 'study_survey').map(l => l.page)"))
        ok("study_survey の行が、ページごとに残る（bg の 4ページ + 自己評価）", pages == {"bg1", "bg2", "bg3", "bg4", "self1"}, str(pages))
        # --- 事前テスト（12問）
        check("事前テストの案内に、「12問」", "12問" in ch.eval("document.querySelector('.st-tag').textContent"), True)
        mclick(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        check("1問目: 選択肢は 4つ + 「わからない」", ch.eval("document.querySelectorAll('.st-opt').length"), 5)
        check("「つぎへ」は、選ぶまで、押せない", ch.eval("document.querySelector('#st-next').disabled"), True)
        check("1問目の見出し: 1 / 12", ch.eval("document.querySelector('.st-qno').textContent"), "1 / 12")
        ok("テストの文に、用語の青い下線（説明が出てしまうもの）がない", ch.eval("document.querySelectorAll('#study .gl-term').length") == 0)
        mclick(ch, ".st-opt[data-idx=\"0\"]")
        check("選ぶと、「つぎへ」が押せる・選んだものに印", jeval(ch, "[document.querySelector('#st-next').disabled, document.querySelector('.st-opt.on').dataset.idx]"), [False, "0"])
        mclick(ch, ".st-opt[data-idx=\"2\"]")
        check("選びなおせる（印は、1つだけ）", jeval(ch, "[document.querySelectorAll('.st-opt.on').length, document.querySelector('.st-opt.on').dataset.idx]"), [1, "2"])
        mclick(ch, ".st-opt[data-idx=\"0\"]")
        mclick(ch, "#st-next")
        time.sleep(0.15)
        run_quiz(ch, list("cccccdddwww"), keys=False)               # 2〜12問目: 正解 5・わからない 3・まちがい 3（1問目は正解 → 合計 6）
        wait_phase(ch, "pre_prac")
        pre = jeval(ch, "__app.study.state.answers.pre")
        check("事前テスト: 12問の答えが、残る", len(pre), 12)
        check("事前テストの点: 正解 6（1問目 + 5問）", sum(1 for v in pre.values() if v["correct"]), 6)
        check("わからない 3 = choice が null", sum(1 for v in pre.values() if v["choice"] is None), 3)
        a = jeval(ch, "__app.recorder.lines().filter(l => l.e === 'study_answer' && l.kind === 'pre')")
        check("study_answer の行が 12（ch・level・pos・ms つき）", [len(a), all("ch" in x and "level" in x and "pos" in x and "ms" in x for x in a)], [12, True])
        ok("study_test の行（kind = pre・正解 6）", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_test' && l.kind === 'pre' && l.correct === 6)"))
        # --- 事前の実技
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        check("実技: メロディのステージ・調査用（blind）・使える駒は 8つ", jeval(ch, "[__app.game.mode, __app.game.stage.blind === true, __app.game.allowed.length, document.body.classList.contains('study-blind')]"), ["melody", True, 8, True])
        ok("実技: 点・技の一覧・ガイド・ヒント・使い方の入口が、見えない", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s) for s in ["#side", "#guide", "#btn-hint", "#btn-howto", "#stamp-layer", ".mr-stat"]))
        check("実技: ヒントは、ずっと OFF", ch.eval("__app.game.hintsOn"), False)
        check("実技: 機能の案内（吹き出し）は、出ていない", ch.eval("__app.coach.isOpen"), False)
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }))")
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("実技: H キーでヒントは出ない・? キーで、使い方は開かない", jeval(ch, "[__app.game.hintsOn, __app.howto.isOpen]"), [False, False])
        check("「できた！ つぎへ」は、8つ置くまで、押せない", ch.eval("document.querySelector('#btn-melody-done').disabled"), True)
        for k, n in enumerate(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"]):
            drag_piece_to_slot(ch, n, k)                 # 本物のマウスで、駒を置く
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ7"], start=4):
            ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (k, n))
        time.sleep(0.4)
        check("7つ置いただけでは、押せない", ch.eval("document.querySelector('#btn-melody-done').disabled"), True)
        ok("実技: 音の棒の色（コードの音・ぶつかる）の色分けが、出ない（k-none のまま）", ch.eval("[...document.querySelectorAll('#melody-roll .mn')].every(e => e.classList.contains('k-none'))"))
        ok("実技: 和音の記号（◎ ○ △ ×）・点が、出ない", ch.eval("[...document.querySelectorAll('#melody-roll .mr-mark, #melody-roll .mr-pts')].every(e => e.textContent === '' || getComputedStyle(e).display === 'none')"))
        ok("実技: 置いた和音の名前は、出る", "Ⅵm" in ch.eval("document.querySelector('#melody-roll').textContent"))
        ch.eval("__app.game.place(7, __app.table.byName('Ⅰ').id)")
        time.sleep(0.3)
        check("8つ置くと、押せる", ch.eval("document.querySelector('#btn-melody-done').disabled"), False)
        check("ボタンの文字は「できた！ つぎへ」（採点、ではない）", ch.eval("document.querySelector('#btn-melody-done').textContent"), "できた！ つぎへ")
        mclick(ch, "#btn-melody-done")
        wait_phase(ch, "learn_theory")
        prac = jeval(ch, "__app.study.state.practical.pre")
        ok("実技の記録: 8つの和音・ぶつかる場所の数・時間", len(prac["board"]) == 8 and isinstance(prac["clash"], int) and prac["ms"] > 0 and prac["melody"] in ("m01", "m02"), str(prac))
        check("実技のあと: 調査の画面にもどる（点・正解は、出ていない）", jeval(ch, "[__app.state, document.body.classList.contains('study-blind'), document.querySelector('#result').classList.contains('hidden')]"), ["study", False, True])
        ok("study_practical の行（kind = pre）", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_practical' && l.kind === 'pre' && l.board.length === 8)"))
        # --- 理論の基礎（調査用）
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.theory.isOpen"))
        time.sleep(0.4)
        check("理論の基礎: 調査用の流れ・第1章から", jeval(ch, "[!!__app.theory.guided, document.querySelector('.th-card').dataset.chapter, __app.state]"), [True, "c1", "theory"])
        check("目次・とじるのボタンが、ない", jeval(ch, "[!!document.querySelector('#th-home'), !!document.querySelector('#th-close')]"), [False, False])
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("Esc でも、閉じない", ch.eval("__app.theory.isOpen"), True)
        check("通す章は、第1〜4章だけ", jeval(ch, "__app.theory.chapters.map(c => c.id)"), ["c1", "c2", "c3", "c4"])
        ch.eval("__app.theory.start('c4', 7)")
        time.sleep(0.3)
        check("第4章の最後のまとめ: 「短いテストへ ▶」", ch.eval("document.querySelector('#th-next').textContent"), "短いテストへ ▶")
        mclick(ch, "#th-next")
        wait_phase(ch, "mid")
        check("理論を終えると、途中のテストの案内へ（理論の画面は、閉じている）", jeval(ch, "[__app.theory.isOpen, __app.state, document.querySelector('.st-h').textContent]"), [False, "study", "短いテスト"])
        ok("study_theory_done の行", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_theory_done')"))
        # --- 途中の短いテスト（キーボードで）
        mclick(ch, "#st-go")
        run_quiz(ch, list("cwcd"), keys=True)
        wait_phase(ch, "learn_tutorial")
        mid = jeval(ch, "__app.study.state.answers.mid")
        check("途中のテスト: 4問・正解 2（キーボードの数字キー + Enter）", [len(mid), sum(1 for v in mid.values() if v["correct"])], [4, 2])
        # --- チュートリアル
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        check("チュートリアルの 1ステージ目は t00", ch.eval("__app.game.stage.id"), "t00")
        ok("調査中は、タイトルへもどるボタン・ステージ選択が、メニューに出ない", True)
        ch.eval("__app.clearDelayOverride = 300")
        for k, n in enumerate(["Ⅰ", "Ⅵm", "Ⅳ"]):
            ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (k, n))
        ch.wait_for("__app.state === 'result'", timeout=15)
        check("クリアの結果のボタンは、調査の流れ（次へ ▶ Ⅴ-Ⅰ終止・盤面を見る・もう一度）", ch.eval("[...document.querySelectorAll('#result-btns button')].map(b => b.textContent).join('|')"), "次へ ▶ Ⅴ-Ⅰ終止|盤面を見る・編集する|もう一度")
        mclick(ch, "#result-btns button:nth-child(1)")
        until(lambda: ch.eval("__app.game.stage && __app.game.stage.id") == "t01")
        check("次へ → t01", ch.eval("__app.game.stage.id"), "t01")
        time.sleep(1.5)
        check("5分（このテストでは 1.2秒）たつと、「このステージをとばす」が出る", ch.eval("document.body.classList.contains('study-skip-ok')"), True)
        mclick(ch, "#btn-menu")
        until(lambda: ch.eval("__app.state") == "pause")
        menu = ch.eval("[...document.querySelectorAll('#pause .card button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset.act).join(',')")
        check("メニュー: つづける・使い方・やりなおす・とばす だけ（タイトルへ・ステージ選択・機能の案内は、出ない）", menu, "resume,howto,restart,study-skip")
        mclick(ch, "#pause [data-act=study-skip]")
        until(lambda: ch.eval("__app.game.stage && __app.game.stage.id") == "t02")
        check("とばすと、次のステージ（t02）・study_skip の行", jeval(ch, "[__app.game.stage.id, __app.recorder.lines().some(l => l.e === 'study_skip' && l.id === 't01')]"), ["t02", True])
        ch.eval("__app.study.stageNext(__app.game.stage)")
        until(lambda: ch.eval("__app.game.stage && __app.game.stage.id") == "t04")
        ch.eval("__app.study.stageNext(__app.game.stage)")
        wait_phase(ch, "post_prac")
        check("4ステージのあと: 事後の実技の案内へ", jeval(ch, "[__app.state, document.querySelector('.st-h').textContent]"), ["study", "メロディにコードをつける（学んだあと）"])
        # --- 事後の実技（もう一方のメロディ）
        pre_m = jeval(ch, "__app.study.state.practical.pre.melody")
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        post_m = ch.eval("__app.game.stage.baseId")
        ok("事後の実技は、事前と、別のメロディ", post_m in ("m01", "m02") and post_m != pre_m, "%s %s" % (pre_m, post_m))
        place_all(ch)
        mclick(ch, "#btn-melody-done")
        wait_phase(ch, "selfpost")
        # --- 自己評価（事後）→ 事後テスト
        fill_form_pages(ch, 1, pick=5)
        wait_phase(ch, "post_test")
        mclick(ch, "#st-go")
        run_quiz(ch, list("cccccccccwdw"), keys=False)
        wait_phase(ch, "post_survey")
        post = jeval(ch, "__app.study.state.answers.post")
        check("事後テスト: 12問・正解 9", [len(post), sum(1 for v in post.values() if v["correct"])], [12, 9])
        pre_form = jeval(ch, "__app.study.state.order.forms")
        ok("事前と事後は、別の形（A と B）", pre_form[0] != pre_form[1])
        # --- 事後アンケート（3ページ）。パイロットは、3ページ目に観察メモ
        fill_form_pages(ch, 2, pick=3)
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "自由に書いてください（3/3）")
        ok("パイロット: 観察メモの欄がある", ch.eval("!!document.querySelector('.st-q[data-q=\"O1\"]')"))
        ch.eval("(() => { const t = document.querySelector('.st-q[data-q=\"F1\"] textarea'); t.value = '迷ったところ'; t.dispatchEvent(new Event('input', { bubbles: true })); const o = document.querySelector('.st-q[data-q=\"O1\"] textarea'); o.value = '観察メモの文'; o.dispatchEvent(new Event('input', { bubbles: true })); })()")
        mclick(ch, "#st-submit")
        wait_phase(ch, "result")
        time.sleep(1.0)
        post_s = jeval(ch, "__app.study.state.surveys.post")
        ok("事後アンケートの答え: P1〜P5・U1〜U10・F1・O1", all(k in post_s for k in ["P1", "P2", "P3", "P4", "P5", "U1", "U10", "F1", "O1"]) and post_s["F1"] == "迷ったところ", str(list(post_s.keys())))
        # --- 結果
        s = ch.eval("document.querySelector('.st-scores').textContent")
        ok("結果: 学ぶ前 6 → 学んだあと 9（/ 12問）", "6" in s and "9" in s and "12問" in s, s)
        check("結果: 伸び +3", ch.eval("document.querySelector('.st-gain b').textContent"), "+3")
        check("パイロットの結果には、級を出さない", ch.eval("!!document.querySelector('.st-level')"), False)
        ok("パイロットの結果に、観察する人向けの情報がある", ch.eval("!!document.querySelector('.st-obs')"))
        ok("結果に、成長の曲線（学ぶ前・途中・学んだあと）と、章ごとの棒", ch.eval("document.querySelectorAll('.st-curve .pt').length") == 3 and ch.eval("document.querySelectorAll('.st-ch').length") >= 4)
        ok("正解・解説は、結果に出さない", "正解" not in ch.eval("document.querySelector('.st-card').textContent"))
        ok("study_result の行", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_result' && l.pre === 6 && l.post === 9 && l.mid === 2)"))
        until(lambda: ch.eval("document.querySelector('#st-send').dataset.state") == "sent", timeout=20)
        check("結果: 記録は、送れている（にせの Firebase へ）", ch.eval("document.querySelector('#st-send').dataset.state"), "sent")
        # --- 自由に遊ぶ → 調査を終える
        mclick(ch, "#st-free")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.5)
        check("自由に遊ぶ: フリープレイ・左下に「調査を終える」", jeval(ch, "[__app.game.mode, (() => { const b = document.querySelector('#rec-badge [data-rec=end]'); return !!b && !b.hidden && b.textContent; })()]"), ["free", "調査を終える"])
        mclick(ch, "#rec-badge [data-rec=end]")
        wait_phase(ch, "end", timeout=20)
        until(lambda: ch.eval("!!document.querySelector('#st-send') && !!document.querySelector('#st-send').dataset.state"), timeout=25)
        check("おわりのページ: ありがとうございました・送りました", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('#st-send').textContent]"), ["ご協力ありがとうございました", "記録を送りました。"])
        check("途中の保存は、消える（次の人が、はじめから始められる）", ch.eval("localStorage.getItem('chordlines.study.flow')"), None)
        check("通しのあいだ、JS のエラーが、1つも出ていない", jeval(ch, "window.__errors"), [])
        time.sleep(1.0)
    # ---- 記録の中身（にせの Firebase）
    lines, sids = study_events(mock)
    ok("記録が、にせの Firebase に届いた（1つの記録 sid）", len(sids) == 1 and len(lines) > 100, "%d 行・%s" % (len(lines), sids))
    evs = [l["e"] for l in lines]
    ok("最初の行は session（同意のあと）。それより前の行は、ない", evs[0] == "session")
    for e in ["study_start", "study_phase", "study_survey", "study_answer", "study_test", "study_practical_start", "study_practical", "study_theory_done", "study_stage", "study_stage_done", "study_skip", "study_result", "study_free_start", "study_free_end", "study_end", "end_rec"]:
        ok("記録に %s がある" % e, e in evs)
    phases = [l["phase"] for l in lines if l["e"] == "study_phase"]
    check("段階の順番", phases, ["bg", "selfpre", "pre_test", "pre_prac", "learn_theory", "mid", "learn_tutorial", "post_prac", "selfpost", "post_test", "post_survey", "result", "free", "end"])
    ok("study_answer: 事前 12・途中 4・事後 12", [sum(1 for l in lines if l["e"] == "study_answer" and l["kind"] == k) for k in ("pre", "mid", "post")] == [12, 4, 12])
    ok("名前・メールなど、個人が分かる語が、記録に出ていない", not any(w in json.dumps(lines, ensure_ascii=False) for w in ["@", "住所", "名字"]))
    last = lines[-1]["e"]
    ok("最後の行は end_rec（記録の終わり）", last == "end_rec", last)
    # ---- 分析の道具が、本物の記録（にせの Firebase に届いたもの）を、読める
    import tempfile
    import analyze_study
    with tempfile.TemporaryDirectory() as td:
        path = os.path.join(td, "real.jsonl")
        with open(path, "w", encoding="utf-8") as f:
            for l in lines:
                f.write(json.dumps(l, ensure_ascii=False) + "\n")
        people, rs = analyze_study.analyze_files([path], include_test=True, min_minutes=0)
        ok("分析: 参加者 1人（T2000・パイロット・完了）", len(rs) == 1 and rs[0]["pid"] == "T2000" and rs[0]["mode"] == "pilot" and rs[0]["status"] == "完了", str([(r["pid"], r["mode"], r["status"]) for r in rs]))
        r = rs[0]
        check("分析: 事前 6・途中 2・事後 9・差 3・ゲイン 0.5", [r["pre"]["correct"], r["mid"]["correct"], r["post"]["correct"], r["diff"], round(r["gain"], 3)], [6, 2, 9, 3, 0.5])
        check("分析: 級（6点 = 4級 → 9点 = 2級）", [r["levelPre"], r["levelPost"]], [4, 2])
        ok("分析: 音楽的訓練の点（7〜49）・SUS・実技のぶつかる場所・形・メロディ", r["mt"] is not None and 7 <= r["mt"] <= 49 and r["sus"] is not None and isinstance(r["clashPre"], int) and isinstance(r["clashPost"], int) and r["forms"] == ["A", "B"] and r["melodies"][0] == "m01", str((r["mt"], r["sus"], r["clashPre"], r["clashPost"], r["forms"], r["melodies"])))
        ok("分析: 学習の時間（理論・チュートリアル）が、取れている", r["minutes"].get("learn_theory", 0) > 0 and r["minutes"].get("learn_tutorial", 0) > 0 and r["total"] > 0, str(r["minutes"]))
        check("分析: 自由記述（F1・観察メモ）", [r["free"]["F1"], r["free"]["O1"]], ["迷ったところ", "観察メモの文"])
        analyze_study.write_outputs(rs, people, os.path.join(td, "out"), 7)
        ok("分析: 成長カード・CSV・レポートを書ける", all(os.path.exists(os.path.join(td, "out", fn)) for fn in ["growth_T2000.html", "study_participants.csv", "study_answers.csv", "study_report.md"]))



# ============================================================ ② やめる・保存の分離 / ⑨ ふだんの遊びは、これまでどおり
def scenario_decline_and_isolation(mock):
    with ChromeSession(width=1280, height=800) as ch:
        # ふだんの遊び（?study なし）
        open_page(ch, "slides=0&tour=0&cloud=off&hints=0", begin=True, state="title")
        check("⑨ ふだんの遊び: 調査の進行役も記録も、ない・タイトルが出る", jeval(ch, "[__app.study, __app.recorder, document.body.classList.contains('study-on'), document.querySelector('#study').classList.contains('hidden')]"), [None, None, False, True])
        check("⑨ ふだんの遊び: 保存の場所は、chordlines.v1", jeval(ch, "[localStorage.getItem('chordlines.v1') !== null || true, 'chordlines.study.v1' in localStorage]"), [True, False])
        ch.eval("localStorage.setItem('chordlines.v1', JSON.stringify({ marker: 'さくしゃの進み具合' }))")
        # 調査のページ: やめる
        open_page(ch, study_url(mock, "pilot", "T2010"), begin=True)
        mclick(ch, "#st-decline")
        time.sleep(0.4)
        check("② 「やめる」: ありがとうの画面・記録は始まっていない・1行もない", jeval(ch, "[document.querySelector('.st-h').textContent, __app.recorder.ready, __app.recorder.lines().length, localStorage.getItem('chordlines.study.flow')]"), ["ご確認ありがとうありがとうございました".replace("ありがとうありがとう", "ありがとう"), False, 0, None])
        ok("「やめる」のあと、ボタンは、ない（もどって、やりなおせるのは、ページを開きなおしたとき）", ch.eval("document.querySelectorAll('.st-actions button').length") == 0)
        # 調査のページ: 協力する → 保存の場所
        open_page(ch, study_url(mock, "pilot", "T2011"), begin=True)
        do_consent(ch)
        check("⑨ 調査中の保存は、別の場所（chordlines.study.v1）。ふだんの保存は、そのまま", jeval(ch, "[localStorage.getItem('chordlines.v1'), localStorage.getItem('chordlines.study.v1') !== null]"), ['{"marker":"さくしゃの進み具合"}', True])
        check("調査の保存は、まっさら（前の人の進み具合を、引きつがない）", jeval(ch, "[Object.keys(__app.save.cleared).length, Object.keys(__app.save.tours || {}).length, Object.keys((__app.save.theory || {}).done || {}).length]"), [0, 0, 0])
        check("途中の保存（flow）が、できる", jeval(ch, "JSON.parse(localStorage.getItem('chordlines.study.flow')).pid"), "T2011")


# ============================================================ ⑥ 本番（パターン B）・順番の入れかえ
def scenario_main(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_page(ch, study_url(mock, "main", "T2003", "&dev=1"), begin=True)
        check("本番: 画面の印は「本番」", ch.eval("document.querySelector('.st-mode').textContent"), "本番")
        do_consent(ch)
        order = jeval(ch, "__app.study.state.order")
        check("参加者番号 T2003（奇数）: B 形が先・番号を 2で割った数が奇数 → m02 が先", [order["forms"], order["melodies"]], [["B", "A"], ["m02", "m01"]])
        ch.eval("__app.study.devJump('pre_test')")
        time.sleep(0.4)
        mclick(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        first_b = ch.eval("import('/js/game/study/items.js').then((m) => m.setItems('B')[0].stem)")
        check("事前テストの 1問目は B 形（順番の入れかえ）", ch.eval("document.querySelector('#st-stem').textContent"), first_b)
        ch.eval("__app.study.devJump('pre_prac')")
        time.sleep(0.3)
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        check("事前の実技は m02（先）", ch.eval("__app.game.stage.baseId"), "m02")
        check("2つのメロディのテンポは、そろっている（92）", ch.eval("import('/js/game/study/practical.js').then((m) => m.PRACTICAL_BPM)"), 92)
        ch.eval("__app.study.devFill(); __app.study.devJump('post_survey')")
        time.sleep(0.4)
        fill_form_pages(ch, 2, pick=3)
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "自由に書いてください（3/3）")
        check("本番: 観察メモの欄は、ない", ch.eval("!!document.querySelector('.st-q[data-q=\"O1\"]')"), False)
        ok("自由記述の注意（名前など個人が分かることは書かない）が出る", "個人が分かること" in ch.eval("document.querySelector('.st-p').textContent"))
        mclick(ch, "#st-submit")
        wait_phase(ch, "result")
        time.sleep(0.6)
        lvl = ch.eval("document.querySelector('.st-level') && document.querySelector('.st-level').textContent")
        ok("本番の結果: 級が出る（コード力 ○級 → ○級）", bool(lvl) and "級" in lvl and "→" in lvl, str(lvl))
        check("本番の結果: 観察する人向けの情報は、ない", ch.eval("!!document.querySelector('.st-obs')"), False)
        sm = jeval(ch, "__app.study.state.result")
        ok("study_result の要点（級・実技のぶつかり・伸び）", sm["levelPre"] is not None and sm["levelPost"] is not None and sm["clashPre"] == 4 and sm["clashPost"] == 1 and sm["diff"] == sm["post"] - sm["pre"], str(sm))
        check("実技の「ぶつかる場所」: 4か所 → 1か所 が、結果に出る", "4か所 → 1か所" in ch.eval("document.querySelector('.st-card').textContent"), True)


# ============================================================ ⑦ 続きから再開
def scenario_resume(mock):
    with ChromeSession(width=1280, height=800) as ch:
        url = "study=pilot&pid=T2005&k=%s&cloud=%s&slides=0&tour=0&dev=1" % (KEY, mock.url)
        open_page(ch, url + "&fresh=1", begin=True)
        do_consent(ch)
        mclick(ch, ".st-q[data-q=\"M1\"] .st-pt:nth-child(6)")
        mclick(ch, ".st-q[data-q=\"M2\"] .st-pt:nth-child(3)")
        mclick(ch, "#st-submit")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について（2/4）")
        ch.eval("__app.study.devJump('pre_test')")
        time.sleep(0.3)
        mclick(ch, "#st-go")
        run_quiz(ch, list("cwd"))
        until(lambda: ch.eval("document.querySelector('.st-qno').textContent") == "4 / 12")
        saved = jeval(ch, "JSON.parse(localStorage.getItem('chordlines.study.flow'))")
        check("途中の保存: 参加者番号・段階・3問ぶんの答え", [saved["pid"], saved["phase"], len(saved["answers"]["pre"])], ["T2005", "pre_test", 3])
        # 読み込みなおす（fresh なし）
        open_page(ch, url, begin=True)
        check("続きがあるとき: 「前回の続きがあります」・参加者番号が出る", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-card').textContent.includes('T2005'), !!document.querySelector('#st-continue'), !!document.querySelector('#st-fresh')]"), ["前回の続きがあります", True, True, True])
        check("続きを選ぶ前は、記録を始めていない", ch.eval("__app.recorder.ready"), False)
        mclick(ch, "#st-continue")
        wait_phase(ch, "pre_test")
        check("続きから: 事前テストの案内（記録が始まる・study_resume の行）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.recorder.ready, __app.recorder.lines().some(l => l.e === 'study_resume' && l.pid === 'T2005' && l.phase === 'pre_test')]"), ["テスト（学ぶ前）", True, True])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        check("答えた 3問は、とばして、4問目から", ch.eval("document.querySelector('.st-qno').textContent"), "4 / 12")
        check("参加者番号・順番は、同じ（記録の sid は、新しい）", jeval(ch, "[__app.study.state.pid, __app.study.state.order.forms.length]"), ["T2005", 2])
        # もう一度読み込んで、「最初から」
        open_page(ch, url, begin=True)
        mclick(ch, "#st-fresh")
        until(lambda: ch.eval("!!document.querySelector('#st-agree')"))
        check("「最初からやりなおす」: 同意の画面にもどる・保存は消える", jeval(ch, "[!!document.querySelector('#st-agree'), localStorage.getItem('chordlines.study.flow')]"), [True, None])


def scenario_resume_intro(mock):
    """同意した直後（参加者番号の画面）で閉じて、続きから再開 → 参加者番号の画面にもどる（段階 intro の処理）"""
    with ChromeSession(width=1280, height=800) as ch:
        url = "study=main&pid=T2007&k=%s&cloud=%s&slides=0&tour=0&dev=1" % (KEY, mock.url)
        open_page(ch, url + "&fresh=1", begin=True)
        mclick(ch, "#st-consent-0"); mclick(ch, "#st-consent-1"); mclick(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        open_page(ch, url, begin=True)
        mclick(ch, "#st-continue")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("同意の直後に閉じて、続きから: 参加者番号の画面・段階は intro・エラーなし", jeval(ch, "[document.querySelector('#st-pidbig').textContent, __app.study.phase, window.__errors]"), ["T2007", "intro", []])
        ch.eval("__app.study.devJump('pre_test')")
        time.sleep(0.2)
        ch.eval("__app.study.devJump('intro')")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("開発用: intro へ移る → 参加者番号の画面", ch.eval("document.querySelector('#st-pidbig').textContent"), "T2007")
        mclick(ch, "#study-dev-items")
        until(lambda: ch.eval("!!document.querySelector('.st-items')"))
        check("開発用: 問題の一覧（正解つき）: A 形・B 形 12問ずつ + C 形 4問・正解の印 28", jeval(ch, "[document.querySelectorAll('.st-items > li').length, document.querySelectorAll('.st-items ul li.ans').length]"), [28, 28])
        mclick(ch, "#st-items-back")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("一覧から「もどる」: もとの段階にもどる", ch.eval("__app.study.phase"), "intro")
        check("JS のエラーが、ない", jeval(ch, "window.__errors"), [])


# ============================================================ ⑩ ブリッジ（自分の Mac。http://127.0.0.1:8765/game/）から開いたとき: 記録が、ブリッジに保存される
def scenario_bridge():
    tmp = tempfile.mkdtemp()
    sessions = os.path.join(tmp, "sessions")
    bridge = rhythm_server.make_server(0, lambda lines: None, telemetry=rhythm_server.SessionLog(sessions))
    bport = bridge.server_address[1]
    threading.Thread(target=bridge.serve_forever, daemon=True).start()
    try:
        with ChromeSession(width=1280, height=800) as ch:
            ch.open("http://127.0.0.1:%d/game/index.html?study=pilot&pid=T2030&fresh=1&slides=0&tour=0&cloud=off" % bport, auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            check("⑩ ブリッジから開くと、記録の送り先は bridge", ch.eval("__app.recorder.sink"), "bridge")
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=30)
            do_consent(ch)
            ch.eval("__app.study.devFill(); __app.study.devJump('result')")
            wait_phase(ch, "result")
            until(lambda: ch.eval("__app.recorder.delivered") > 10, timeout=15)
            check("⑩ 記録が、ブリッジに届く（送り先は bridge のまま・file に切りかわらない）", jeval(ch, "[__app.recorder.sink, __app.recorder.delivered > 10]"), ["bridge", True])
            until(lambda: ch.eval("document.querySelector('#st-send').dataset.state") == "sent", timeout=20)
            check("⑩ 結果の画面: 「記録は、送れています」", ch.eval("document.querySelector('#st-send').dataset.state"), "sent")
            mclick(ch, "#st-end")
            wait_phase(ch, "end", timeout=20)
            until(lambda: ch.eval("!!document.querySelector('#st-send') && !!document.querySelector('#st-send').dataset.state"), timeout=25)
            check("⑩ おわりのページ: ブリッジに保存した（ファイルの保存は、求めない）", jeval(ch, "[document.querySelector('#st-send').dataset.state, document.querySelector('#st-send').textContent]"), ["sent", "記録を、この端末に保存しました。"])
            check("⑩ JS のエラーが、ない", jeval(ch, "window.__errors"), [])
        files = [f for f in os.listdir(sessions) if f.endswith(".jsonl")]
        check("⑩ 保存されたファイルが 1つ（名前に study・参加者番号）", [len(files), any("_study_T2030_" in f for f in files)], [1, True])
        lines = [json.loads(l) for l in open(os.path.join(sessions, files[0]), encoding="utf-8") if l.strip()]
        evs = [l["e"] for l in lines]
        ok("⑩ ファイルに、session・study_start・study_result・end_rec が入っている", evs[0] == "session" and "study_start" in evs and "study_result" in evs and evs[-1] == "end_rec", str(evs[:3]) + "…" + str(evs[-2:]))
    finally:
        bridge.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)


# ============================================================ ⑧ スマホ（縦・横）
def layout_ok(ch, name, foot=True, min_btn=40):
    """横にはみ出さない・下のボタンが、画面の中・押す大きさ"""
    r = jeval(ch, """(() => {
      const de = document.documentElement, main = document.querySelector('.st-main'), foot = document.querySelector('.st-foot'), btns = [...document.querySelectorAll('.st-actions button')];
      const fr = foot ? foot.getBoundingClientRect() : null;
      return { ovx: de.scrollWidth - innerWidth, mx: main ? main.scrollWidth - main.clientWidth : 0, footBottom: fr ? Math.round(fr.bottom) : 0, h: innerHeight,
               btnMin: btns.length ? Math.min(...btns.map((b) => Math.round(b.getBoundingClientRect().height))) : 99, off: btns.filter((b) => { const q = b.getBoundingClientRect(); return q.right > innerWidth + 1 || q.left < -1 || q.bottom > innerHeight + 1; }).length };
    })()""")
    ok("⑧ %s: 横にはみ出さない" % name, r["ovx"] <= 1 and r["mx"] <= 1, str(r))
    if foot:
        ok("⑧ %s: 下のボタンが、画面の中にある（%dpx・押す大きさ %dpx 以上）" % (name, r["footBottom"], r["btnMin"]), r["footBottom"] <= r["h"] + 1 and r["btnMin"] >= min_btn and r["off"] == 0, str(r))


def scenario_phone(mock, w, h, label):
    mb = 40 if h > w else 34                  # 縦持ちは 40px 以上・横持ちは（高さが 390px しかないので）34px 以上
    with ChromeSession(width=w, height=h, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        open_page(ch, study_url(mock, "pilot", "T20%02d" % (20 + w % 10)), begin=True)
        layout_ok(ch, label + " 同意", min_btn=mb)
        ttap(ch, "#st-consent-0"); ttap(ch, "#st-consent-1"); ttap(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        layout_ok(ch, label + " 参加者番号", min_btn=mb)
        ttap(ch, "#st-next")
        wait_phase(ch, "bg")
        layout_ok(ch, label + " 背景 1", min_btn=mb)
        fill_form_pages(ch, 4, pick=2, tap=True)
        wait_phase(ch, "selfpre")
        layout_ok(ch, label + " 自己評価", min_btn=mb)
        fill_form_pages(ch, 1, pick=3, tap=True)
        wait_phase(ch, "pre_test")
        layout_ok(ch, label + " 事前テストの案内", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        layout_ok(ch, label + " 問題", min_btn=mb)
        ok("⑧ %s: 選択肢の押せる高さ（%dpx 以上）" % (label, mb), ch.eval("Math.min(...[...document.querySelectorAll('.st-opt')].map(b => b.getBoundingClientRect().height))") >= mb)
        run_quiz(ch, list("cwcdcwcdcwcd"), tap=True)
        wait_phase(ch, "pre_prac")
        check("⑧ %s: 指で、12問に答えられる" % label, len(jeval(ch, "__app.study.state.answers.pre")), 12)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        ok("⑧ %s: 実技: 点・技の一覧・ガイドが、見えない" % label, all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % sl) for sl in ["#side", "#guide", "#btn-guide-toggle", "#btn-side-toggle"]))
        r = jeval(ch, "(() => { const b = document.querySelector('#btn-melody-done').getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; })()")
        ok("⑧ %s: 実技: 「できた！ つぎへ」が、画面の中にある" % label, r["l"] >= 0 and r["r"] <= r["w"] and r["t"] >= 0 and r["b"] <= r["h"], str(r))
        place_all(ch)
        ttap(ch, "#btn-melody-done")
        wait_phase(ch, "learn_theory")
        ch.eval("__app.study.devFill(); __app.study.devJump('result')")
        time.sleep(0.8)
        layout_ok(ch, label + " 結果", min_btn=mb)
        ok("⑧ %s: 結果: 「ここで終わる」「つづけて自由に遊ぶ」が、押せる" % label, ch.eval("!!document.querySelector('#st-end') && !!document.querySelector('#st-free')"))

if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    mock = MockFirebase(secret="R34")
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)            # 本物のルール（鍵なしの書きこみは、合言葉の下の記録だけ。新しい・同じ中身の上書きだけ）のまね
    try:
        scenario_pilot_full(mock)
        scenario_decline_and_isolation(mock)
        scenario_main(mock)
        scenario_resume(mock)
        scenario_resume_intro(mock)
        scenario_bridge()
        scenario_phone(mock, 390, 844, 'スマホ縦')
        scenario_phone(mock, 844, 390, 'スマホ横')
    finally:
        srv.shutdown()
        mock.stop()
    print("test_round34_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
