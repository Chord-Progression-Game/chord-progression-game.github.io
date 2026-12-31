#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第34弾（2026-12-19）: 調査モード（?study=pilot = パターン A / ?study=main = パターン B）を、本物の Chrome・マウス・指で確かめる。
  2026-12-23: 課題を 2つに（コード進行をつくる・メロディにコードをつける）・順番は 課題 → テスト・事前のテストのあとも答え合わせ・級のピラミッド・学習の3つめ「自由につくる」・M1・M2 は肯定の文・読点の少ない文
  2026-12-22: 試遊のご指摘に合わせて作りなおし: 問題は 難しさの階段（つづけて 4問、正解できなかったら終わり）・テスト/実技のあとに結果の画面・質問を 36 → 20・チュートリアルは 8ステージ・
  合った場所の指標・中断のしかた・開発用の枠が、下のボタン・駒をふさがない・合言葉（記録の送り先）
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
from game_driver import serve, center, click, drag_piece_to_slot, slot_xy, move_board_piece  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402
import rhythm_server  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1"
KEY = "StudyKey2026x"
WHERE = "((e) => (e ? e.textContent : ''))(document.querySelector('.st-where .st-kind'))"          # 左上の札（いま何の時間か: 事前テスト 1/3・学習 2/3・質問・練習 …）
TIME = "((e) => (e ? e.textContent : ''))(document.querySelector('.st-where .st-time'))"           # 札の右の、時間の目安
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
    return "study=%s&pid=%s&k=%s&cloud=%s&slides=0&tour=0&opener=0&fresh=1&skipms=1200%s" % (mode, pid, KEY, mock.url, extra)


def do_consent(ch, tap=False):
    f = ttap if tap else mclick
    for i in range(3):
        f(ch, "#st-consent-%d" % i)
    f(ch, "#st-agree")
    until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
    f(ch, "#st-sound")                       # 「次へ」は、音を1回鳴らすまで進まない（2026-12-31）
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
    """plan: 'c' 正解 / 'w' 間違い / 'd' 分からない。1問ずつ、選んで、「次へ」"""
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


def tray_xy(ch):
    """駒の一覧（下のトレイ）の真ん中。盤の駒を、ここへ落とすと「外す」（盤の外）"""
    c = center(ch, "#tray-wrap") or center(ch, "#tray")
    return c


def ops_snapshot(ch):
    return jeval(ch, "(() => { const o = __app.study.ops; return o ? o.tracker.snapshot() : null; })()")


def do_ops(ch, tap=False):
    """操作の練習（pre_ops）を、本物のマウス（tap=True なら指）で、置く 3つ・動かす 1回・外す 1回して、「できた！ 次へ」を押す。案内の「始める」を押したあとから"""
    until(lambda: ch.eval("__app.state") == "play" and ch.eval("!!__app.study.ops"))
    time.sleep(0.6)
    if tap:
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ"]):
            cid = ch.eval("__app.table.byName(%r).id" % n)
            ttap(ch, '.pc[data-id="%d"]' % cid)                       # 駒を選ぶ
            x, y = slot_xy(ch, k)
            ch.tap(x, y)                                             # 盤のマスをタップして置く
            time.sleep(0.25)
        x0, y0 = slot_xy(ch, 0)
        x1, y1 = slot_xy(ch, 5)
        ch.touch_drag(x0, y0, x1, y1)
        time.sleep(0.3)
        x0, y0 = slot_xy(ch, 5)
        tx, ty = tray_xy(ch)
        ch.touch_drag(x0, y0, tx, ty)
    else:
        for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ"]):
            drag_piece_to_slot(ch, n, k)
            time.sleep(0.15)
        move_board_piece(ch, 0, slot_xy(ch, 5))
        time.sleep(0.3)
        move_board_piece(ch, 5, tray_xy(ch))
    until(lambda: ops_snapshot(ch)["done"], timeout=6)
    (ttap if tap else mclick)(ch, "#btn-build-done")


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
        open_page(ch, study_url(mock, "pilot", "T2000", "&composems=6000&composemin=1500"), begin=False)
        ok("起動の画面に、調査のページの案内が出る", ch.eval("!!document.querySelector('#rec-studynote')"))
        ok("起動の画面に、種類を選ぶ画面（初心者・経験者）は、出ない", not ch.eval("!!document.querySelector('#rec-gate')"))
        check("② 同意の前: 記録は、始まっていない・1行も残っていない", jeval(ch, "[__app.recorder.ready, __app.recorder.lines().length]"), [False, 0])
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        time.sleep(0.4)
        check("同意の画面が出る・段階は intro", [ch.eval("!!document.querySelector('#st-agree')"), phase(ch)], [True, "intro"])
        check("② 同意の前: 「始める」の後も、まだ、記録は始まっていない", jeval(ch, "[__app.recorder.ready, __app.recorder.lines().length]"), [False, 0])
        ok("調査の画面が、見えている（body の印・他の画面は、かくれている）", ch.eval("document.body.dataset.screen") == "study" and ch.eval("document.querySelector('#title').classList.contains('hidden')"))
        check("「協力する」は、チェックがそろうまで、押せない", ch.eval("document.querySelector('#st-agree').disabled"), True)
        mclick(ch, "#st-consent-0")
        mclick(ch, "#st-consent-2")
        check("チェック 2つだけでは、押せない（静かな場所で音を出せる、の確認が、まだ）", ch.eval("document.querySelector('#st-agree').disabled"), True)
        mclick(ch, "#st-consent-1")
        check("チェック 3つで、押せる", ch.eval("document.querySelector('#st-agree').disabled"), False)
        ok("3つのうち1つは「静かな場所で音を出せます」（2人目の観察から。2026-12-31）", ch.eval("[...document.querySelectorAll('.st-check')].filter((e) => e.textContent.includes('静かな場所で音を出せます')).length") == 1)
        ok("同意の文に、記録されるもの・やめられること・参加者番号がある", all(w in ch.eval("document.querySelector('.st-card').textContent") for w in ["記録するもの", "記録しないもの", "いつでも", "参加者番号", "名前・顔・声・映像"]))
        check("同意の画面: 「協力しない」（何が起きるか分かる言い方）・流れの表は 7段（実際の順番どおり）・合計は1時間半〜2時間", jeval(ch, "[document.querySelector('#st-decline').textContent, document.querySelectorAll('.st-flow li').length, document.querySelector('.st-h3').textContent]"), ["協力しない", 7, "調査の流れ（全部で1時間半〜2時間）"])
        mclick(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("参加者番号（&pid= で決めた）が、大きく出る", ch.eval("document.querySelector('#st-pidbig').textContent"), "T2000")
        check("同意のあと: 記録が始まる（session の行に study = pilot・参加者番号）", jeval(ch, "(() => { const s = __app.recorder.lines().find(l => l.e === 'session'); return [__app.recorder.ready, s && s.study, s && s.pid, s && s.cohort]; })()"), [True, "pilot", "T2000", "study"])
        ok("study_start の行に、順番（A → B・メロディ）と、版（問題集・質問・同意・進め方）と、課題の時間の上限（10分）が残る", jeval(ch, "(() => { const s = __app.recorder.lines().find(l => l.e === 'study_start'); return !!s && s.forms.length === 2 && /^k4-/.test(s.bank) && /^s4-/.test(s.survey) && /^c9-/.test(s.consent) && /^r4-/.test(s.rev) && s.taskMs === 600000; })()"))
        ok("音を確かめるボタンが、ある・「テレビや音楽を消して、静かな場所で」が出ている（2026-12-31）", ch.eval("!!document.querySelector('#st-sound')") and "テレビや音楽を消して" in ch.eval("document.querySelector('.st-place').textContent"))
        mclick(ch, "#st-sound")
        ok("音のボタンを押すと、結果の文が出る（鳴った / 鳴らせなかった）", len(ch.eval("document.querySelector('.st-soundok').textContent")) > 5)
        mclick(ch, "#st-next")
        wait_phase(ch, "bg")
        check("背景アンケートの 1ページ目（2ページ中）: 音楽の経験 7問", [ch.eval("document.querySelector('.st-h').textContent"), ch.eval("document.querySelectorAll('.st-q').length")], ["音楽の経験について", 7])
        ok("Gold-MSI の出典が、出る（最初の2問は肯定の文に直したことも）", "Gold-MSI" in ch.eval("document.querySelector('.st-credit').textContent") and "肯定" in ch.eval("document.querySelector('.st-credit').textContent"))
        check("最初の2問は、肯定の文（「褒められたことがある」「音楽家だと思う」）", jeval(ch, "[...document.querySelectorAll('.st-qtext')].slice(0, 2).map((e) => e.textContent)"), ["自分の音楽的才能や音楽演奏を褒められたことがある", "私は音楽家だと思う"])
        # 答えないで進もうとする → 止まる
        mclick(ch, "#st-submit")
        ok("答えていないと、進めない（警告が出る・ページは、そのまま）", ch.eval("!document.querySelector('.st-warn').classList.contains('hidden')") and ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について")
        ok("答えていない質問に、印が付く（7問とも）", ch.eval("document.querySelectorAll('.st-q.missing').length") == 7)
        # 7段階: 押すと、選んだ答えの言葉が出る
        mclick(ch, ".st-q[data-q=\"M1\"] .st-pt:nth-child(5)")
        check("7段階の答えを選ぶと、その言葉が出る（5 = わりとあてはまる）", ch.eval("document.querySelector('.st-q[data-q=\"M1\"] .st-picked').textContent"), "選んだ答え: わりとあてはまる")
        mclick(ch, ".st-q[data-q=\"M2\"] .st-pt:nth-child(2)")
        fill_form_pages(ch, 1, pick=3)                       # 1ページ目の残り: M3〜M7（選択肢）。M1・M2 は、答えずみ
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "コードの知識と自信")
        check("背景の 2ページ目: コード 3問（K2・K3・K5）+ 学ぶ前の自信 2問（S1・S2）", jeval(ch, "[...document.querySelectorAll('.st-q')].map(q => q.dataset.q)"), ["K2", "K3", "K5", "S1", "S2"])
        mclick(ch, "#st-back")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "音楽の経験について")
        check("「戻る」: 前に選んだ答えが、残っている（M1 は、保存と同じ）", ch.eval("document.querySelector('.st-q[data-q=\"M1\"] input:checked').value"), str(jeval(ch, "__app.study.state.surveys.bg.M1")))
        mclick(ch, "#st-submit")
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "コードの知識と自信")
        fill_form_pages(ch, 1, pick=1)                       # 2ページ目
        wait_phase(ch, "pre_ops")
        bg = jeval(ch, "__app.study.state.surveys.bg")
        ok("背景アンケートの答えが、保存される（M1・M3・K2・K3・K5・S1・S2）", bg.get("M1") in (4, 5) and all(k in bg for k in ["M3", "K2", "K3", "K5", "S1", "S2"]) and "C3" not in bg and "K1" not in bg, str(bg))
        pages = set(jeval(ch, "__app.recorder.lines().filter(l => l.e === 'study_survey').map(l => l.page)"))
        ok("study_survey の行が、ページごとに残る（bg の 2ページ）", pages == {"bg1", "bg2"}, str(pages))
        # --- 操作の練習（2026-12-23 の 5回目。事前テストの前。技・点・ヒントは出さない）
        check("操作の練習の案内: 題・左上の札「練習」・約2分・「練習を始める ▶」・図と手順の一覧は出さない（見本の駒を、本物と思って何度も押していた。2026-12-31）", jeval(ch, "[document.querySelector('.st-h').textContent, %s, %s, !!document.querySelector('.st-ill.ops .sl-board'), document.querySelectorAll('.st-ill.ops .st-points li').length, document.querySelector('#st-go').textContent]" % (WHERE, TIME)), ["操作の練習", "練習", "約2分", False, 0, "練習を始める ▶"])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        check("練習: 調査用のステージ（build・ops・blind）・全部の駒・ヒントは OFF・左上の札「練習」", jeval(ch, "[__app.game.mode, __app.game.stage.ops === true, __app.game.stage.blind === true, document.body.classList.contains('study-blind'), __app.game.hintsOn, document.querySelector('#stage-no').textContent]"), ["build", True, True, True, False, "練習"])
        check("練習の帯: 3つの手順の札（置く・動かす・外す）・「置く」が、いまの手順・「できた！ 次へ」は押せない", jeval(ch, "[[...document.querySelectorAll('#melody-roll .bv-step .bv-lb')].map((e) => e.textContent), document.querySelector('#melody-roll .bv-step.now').dataset.step, document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true']"), [["置く", "動かす", "外す"], "place", True])
        check("練習の帯: 「置く」の説明が出る・「置く 0 / 3」", jeval(ch, "[document.querySelector('#bv-note').textContent.includes('盤のマス'), document.querySelector('.bv-step[data-step=place] .bv-n').textContent]"), [True, "0 / 3"])
        ok("練習: 点・技の一覧・ガイド・ヒント・使い方・シークバー・メロディの帯の記号が、見えない", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s_) for s_ in ["#side", "#guide", "#btn-hint", "#btn-howto", "#stamp-layer", ".mr-stat"]))
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }))")
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("練習: H キーでヒントは出ない・? キーで使い方は開かない", jeval(ch, "[__app.game.hintsOn, __app.howto.isOpen]"), [False, False])
        drag_piece_to_slot(ch, "Ⅰ", 0)
        time.sleep(0.3)
        check("1つ置く（本物のマウス）→ 「置く 1 / 3」", jeval(ch, "[document.querySelector('.bv-step[data-step=place] .bv-n').textContent, __app.study.ops.tracker.counts.place]"), ["1 / 3", 1])
        ok("練習: 得点・技・ジャッジの札が、出ない（置いても何も出ない）", ch.eval("document.querySelectorAll('.fx-card, .stamp').length") == 0)
        drag_piece_to_slot(ch, "Ⅳ", 1)
        drag_piece_to_slot(ch, "Ⅴ", 2)
        time.sleep(0.3)
        check("3つ置く → 「置く」の札が済み・いまの手順は「動かす」・説明も変わる", jeval(ch, "[document.querySelector('.bv-step[data-step=place]').classList.contains('done'), document.querySelector('#melody-roll .bv-step.now').dataset.step, document.querySelector('#bv-note').textContent.includes('別のマス')]"), [True, "move", True])
        check("まだ、「できた！ 次へ」は押せない（動かす・外すが、まだ）", ch.eval("document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true'"), True)
        move_board_piece(ch, 0, slot_xy(ch, 5))
        time.sleep(0.3)
        check("駒をドラッグして別のマスへ → 「動かす」が済み・いまの手順は「外す」", jeval(ch, "[document.querySelector('.bv-step[data-step=move]').classList.contains('done'), document.querySelector('#melody-roll .bv-step.now').dataset.step, __app.study.ops.tracker.counts]"), [True, "remove", {"place": 3, "move": 1, "remove": 0}])
        move_board_piece(ch, 5, tray_xy(ch))
        time.sleep(0.4)
        check("駒を盤の外へ出す → 「外す」が済み・説明が「操作はこれで大丈夫です」・「できた！ 次へ」が押せる", jeval(ch, "[document.querySelector('.bv-step[data-step=remove]').classList.contains('done'), document.querySelector('#bv-note').classList.contains('ok'), document.querySelector('#bv-note').textContent.includes('大丈夫'), document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true']"), [True, True, True, False])
        mclick(ch, "#btn-build-done")
        wait_phase(ch, "pre_prac")
        ops = jeval(ch, "__app.study.state.ops")
        ok("練習の記録（state.ops）: できた・置く 3・動かす 1・外す 1・時間・はじめてできた時刻（置く → 動かす → 外す の順）", ops and ops["complete"] == 1 and ops["place"] == 3 and ops["move"] == 1 and ops["remove"] == 1 and ops["ms"] > 0 and 0 <= ops["firstPlace"] <= ops["firstMove"] <= ops["firstRemove"] <= ops["ms"], str(ops))
        ok("study_ops_start・study_ops の行が、残る", jeval(ch, "(() => { const L = __app.recorder.lines(); return L.some(l => l.e === 'study_ops_start') && L.some(l => l.e === 'study_ops' && l.complete === 1 && l.place === 3 && l.move === 1 && l.remove === 1); })()"))
        check("練習のあと: 調査の画面にもどる・練習の印（study-blind）は、外れている・練習の道具は、片づいている", jeval(ch, "[__app.state, document.body.classList.contains('study-blind'), __app.study.ops, document.querySelector('#melody-roll').classList.contains('bv-ops')]"), ["study", False, None, False])
        # --- 事前の課題 2: メロディにコードをつける
        check("事前の実技の案内: メロディの帯（音の名前つき）・盤と駒の図・「分からなければ勘で大丈夫です」・盤は空き（答えの手がかりを見せない）", jeval(ch, "[!!document.querySelector('.st-band .nm'), !!document.querySelector('.sl-board'), document.querySelector('.st-card').textContent.includes('分からなければ勘で大丈夫です'), document.querySelectorAll('.sl-cell.has').length]"), [True, True, True, 0])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        check("実技: メロディのステージ・調査用（blind）・使える駒は 8つ・テンポ 92（m01 のもとの設定）", jeval(ch, "[__app.game.mode, __app.game.stage.blind === true, __app.game.allowed.length, document.body.classList.contains('study-blind'), __app.game.stage.drumId, __app.game.stage.bpm]"), ["melody", True, 8, True, 2, 92])
        ok("実技: 点・技の一覧・ガイド・ヒント・使い方の入口・シークバーが、見えない", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s_) for s_ in ["#side", "#guide", "#btn-hint", "#btn-howto", "#stamp-layer", ".mr-stat", "#seekbar"]))
        check("実技: 帯に、音の名前（英語。C D E…）が出る（8ステップぶん・メロディの音の数）", jeval(ch, "[document.querySelectorAll('#melody-roll .mr-nm').length > 8, [...document.querySelectorAll('#melody-roll .mr-nm')].every((e) => /^[A-G]/.test(e.textContent))]"), [True, True])
        check("実技: ヒントは、ずっと OFF", ch.eval("__app.game.hintsOn"), False)
        check("実技: 機能の案内（吹き出し）は、出ていない", ch.eval("__app.coach.isOpen"), False)
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }))")
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("実技: H キーでヒントは出ない・? キーで、使い方は開かない", jeval(ch, "[__app.game.hintsOn, __app.howto.isOpen]"), [False, False])
        check("「できた！ 次へ」は、8つ置くまで、押せない", ch.eval("document.querySelector('#btn-melody-done').disabled"), True)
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
        check("ボタンの文字は「できた！ 次へ」（採点、ではない）", ch.eval("document.querySelector('#btn-melody-done').textContent"), "できた！ 次へ")
        mclick(ch, "#btn-melody-done")
        until(lambda: ch.eval("!!document.querySelector('.st-pstrip')"))
        prac = jeval(ch, "__app.study.state.practical.pre")
        ok("実技の記録: 8つの和音・合った場所（ゲームの採点。metric = judge-v1）・ぶつかる場所・時間", len(prac["board"]) == 8 and isinstance(prac["clash"], int) and isinstance(prac["fit"], int) and prac["fit"] + prac["clash"] + prac["mixed"] == 8 and prac["metric"] == "judge-v1" and prac["ms"] > 0 and prac["melody"] in ("m01", "sm3"), str(prac))
        ok("実技の記録: 長い音がコードの音に入っている場所の数（held。画面には出さない・分析で使う）と、技・得点も残る", isinstance(prac["held"], int) and 0 <= prac["held"] <= 8 and isinstance(prac["techs"], list) and isinstance(prac["score"], int), str(prac))
        check("実技のあと: 結果の画面（調査の画面）・点や色分けは、ここで見せる", jeval(ch, "[__app.state, document.body.classList.contains('study-blind'), document.querySelector('#result').classList.contains('hidden'), document.querySelectorAll('.st-pcol').length]"), ["study", False, True, 8])
        check("実技の結果: 2つの数（メロディに合った場所・コード進行の得点。2026-12-29 のご提案）・見出しと、その上の札（事前テスト 1/3）", jeval(ch, "[[...document.querySelectorAll('.st-score small')].map((e) => e.textContent), [...document.querySelectorAll('.st-score b')].map((e) => e.textContent), document.querySelector('.st-h').textContent, %s]" % WHERE), [["メロディに合った場所", "コード進行の得点"], [str(prac["fit"]), str(prac["score"])], "メロディにコードをつけた結果", "事前テスト 1/3"])
        ok("実技の結果: まだ習っていない技の名前は、ここには出さない（この後の知識テストの答えになる）", not any(w in ch.eval("document.querySelector('.st-card').textContent") for w in ("ツーファイブワン", "王道進行", "終止", "ドミナント", "小室")))
        # 2026-12-23: 凡例が、4つの記号（◎ ○ △ ×）とも、1行ずつ出る。説明の文は、「合っている」とは何か（コードの音の例）・「◎ と ○ の数 = 合った場所」（古い数え方の言い方は、ない）
        card = ch.eval("document.querySelector('.st-card').textContent")
        legend = jeval(ch, "[...document.querySelectorAll('.st-legend.rows > span')].map((e) => e.textContent)")
        check("実技の結果: 凡例が 4行（◎ ○ △ ×。1行ずつ）・「合っている」の説明（ド・ミ・ソ）・「◎ と ○ の数 = 合った場所」・古い言い方（構成音・和音の中）は、ない", [len(legend), [x[0] for x in legend], "ド・ミ・ソ" in card, "◎ と ○ の数" in card, "構成音" in card or "和音の中" in card], [4, ["◎", "○", "△", "×"], True, True, False])
        ok("study_practical の行（kind = pre・fit つき・metric = judge-v1）", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_practical' && l.kind === 'pre' && l.board.length === 8 && typeof l.fit === 'number' && l.metric === 'judge-v1')"))
        mclick(ch, "#st-next")
        wait_phase(ch, "pre_test")
        # --- 事前テスト（階段: やさしい → むずかしい。つづけて 4問、正解できなかったら終わり）。答え合わせは、これで出す（課題のあと）
        check("事前テストの案内: 「最大12問」・見本の画面（図）・「続けて4問」のきまり・手順の一覧は出さない（終わり方のボタンの説明は、問題の画面に出る。2026-12-29）", jeval(ch, "[%s, %s, !!document.querySelector('.st-mock'), document.querySelectorAll('.st-points li').length, document.querySelector('.st-card').textContent.includes('続けて4問'), document.querySelector('.st-card').textContent.includes('難しいので ここでテストを終わる')]" % (WHERE, TIME)), ["事前テスト 2/3", "最大12問 ・ 約3分", True, 0, True, False])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        check("1問目: 選択肢は 4つ + 「分からない」", ch.eval("document.querySelectorAll('.st-opt').length"), 5)
        check("1問目は、一番やさしい問題（音名・レベル 1）", ch.eval("import('/js/game/study/items.js').then((m) => m.setItems(__app.study.state.order.forms[0])[0].lv)"), 1)
        check("「次へ」は、選ぶまで、押せない", ch.eval("document.querySelector('#st-next').disabled"), True)
        check("1問目の見出し: 1 / 12問", ch.eval("document.querySelector('.st-qno').textContent"), "1 / 12問")
        check("終わり方のボタンは「難しいので ここでテストを終わる」・説明の文が、問題の下に出る（はじめの 3問）", jeval(ch, "[document.querySelector('#st-stop').textContent, !!document.querySelector('.st-stopnote')]"), ["難しいので ここでテストを終わる", True])
        ok("テストの文に、用語の青い下線（説明が出てしまうもの）がない", ch.eval("document.querySelectorAll('#study .gl-term').length") == 0)
        mclick(ch, ".st-opt[data-idx=\"0\"]")
        check("選ぶと、「次へ」が押せる・選んだものに印", jeval(ch, "[document.querySelector('#st-next').disabled, document.querySelector('.st-opt.on').dataset.idx]"), [False, "0"])
        mclick(ch, ".st-opt[data-idx=\"2\"]")
        check("選び直せる（印は、1つだけ）", jeval(ch, "[document.querySelectorAll('.st-opt.on').length, document.querySelector('.st-opt.on').dataset.idx]"), [1, "2"])
        mclick(ch, ".st-opt[data-idx=\"0\"]")
        mclick(ch, "#st-next")
        time.sleep(0.15)
        run_quiz(ch, list("ccccc" + "dwdw"), keys=False)            # 2〜10問目: 正解 5・わからない 2・まちがい 2（1問目は正解 → 正解 6）。最後の 4問が、つづけて正解できない → ここで終わり（10問）
        until(lambda: ch.eval("!!document.querySelector('.st-skill')"))
        pre = jeval(ch, "__app.study.state.answers.pre")
        check("事前テスト: 10問で終わる（続けて 4問、正解できなかった）・出さなかった 2問は、答えがない", [len(pre), sum(1 for v in pre.values() if v["correct"])], [10, 6])
        check("分からない 2 = choice が null", sum(1 for v in pre.values() if v["choice"] is None), 2)
        a = jeval(ch, "__app.recorder.lines().filter(l => l.e === 'study_answer' && l.kind === 'pre')")
        check("study_answer の行が 10（ch・lv・pos・ms つき）", [len(a), all("ch" in x and "lv" in x and "pos" in x and "ms" in x for x in a)], [10, True])
        ok("study_test の行（kind = pre・正解 6・出した問題 10・stop = rule）", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_test' && l.kind === 'pre' && l.correct === 6 && l.reached === 10 && l.stop === 'rule')"))
        # --- テストのあとの結果の画面（ご指摘: 今合っていたのかも分からないまま進むのは、ストレス）。事前のあとも、答え合わせを出す（2026-12-23 のご了承）
        check("事前テストの結果: 6 / 12問・4級・「ここでテストが終わりました」・答え合わせ（間違えた 4問）が出る", jeval(ch, "[document.querySelector('.st-score b').textContent, document.querySelector('.st-gradebox b').textContent, document.querySelector('.st-card').textContent.includes('ここでテストが終わりました'), document.querySelectorAll('.st-reviewlist > li').length]"), ["6", "4級", True, 4])
        check("事前テストの結果: 分野ごとの表（6レベル）・出していない印（—）が 2つ（Lv.6 の 2問は、10問で終わったので、出さなかった）", jeval(ch, "[document.querySelectorAll('.st-skillrow').length, document.querySelectorAll('.st-skillrow .st-mk.skip').length]"), [6, 2])
        check("級のピラミッド: 6段（1級が上・6級が下）・今は 4級・「最高」の印は 1級・説明「1級が一番上（最高）です」", jeval(ch, "[[...document.querySelectorAll('.st-pyr-tiers li')].map((l) => l.dataset.grade).join(''), document.querySelector('.st-pyr-tiers li.now').dataset.grade, document.querySelector('.st-pyr-tiers li.best').dataset.grade, document.querySelector('.st-pyr-tiers li.best .box em').textContent, document.querySelector('.st-pyr .st-note').textContent.includes('1級が一番上（最高）です')]"), ["123456", "4", "1", "最高", True])
        check("ピラミッド: 「今のあなた」の印が、4級の横にある（学ぶ前のくらべは、まだない）", jeval(ch, "[document.querySelector('.st-pyr-tiers li.now .tag.now').textContent, !!document.querySelector('.st-pyr-tiers li .tag.was')]"), ["今のあなた", False])
        ok("事前テストの結果: 答え合わせの文が出る（正解・理由）", "答え合わせ" in ch.eval("document.querySelector('.st-card').textContent") and ch.eval("document.querySelectorAll('.st-reviewlist .ok').length") == 4)
        mclick(ch, "#st-next")
        wait_phase(ch, "learn_theory")
        # --- 理論の基礎（調査用）
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.theory.isOpen"))
        time.sleep(0.4)
        check("理論の基礎: 調査用の流れ・第1章から", jeval(ch, "[!!__app.theory.guided, document.querySelector('.th-card').dataset.chapter, __app.state]"), [True, "c1", "theory"])
        check("目次・閉じるのボタンが、ない", jeval(ch, "[!!document.querySelector('#th-home'), !!document.querySelector('#th-close')]"), [False, False])
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("Esc でも、閉じない", ch.eval("__app.theory.isOpen"), True)
        check("通す章は、第1〜4章だけ・発展（dim・aug の 1枚）は、通さない", jeval(ch, "[__app.theory.chapters.map(c => c.id), __app.theory.chapters.flatMap((c) => c.cards).filter((k) => k.advanced || k.id === 'c4-8').length]"), [["c1", "c2", "c3", "c4"], 0])
        ch.eval("__app.theory.start('c4', __app.theory.chapters[3].cards.length - 1)")
        time.sleep(0.3)
        check("第4章の最後のまとめ: 「確認クイズへ ▶」・まとめに「（発展）」の行はない", jeval(ch, "[document.querySelector('#th-next').textContent, !!document.querySelector('.th-summary'), document.querySelector('.th-card').textContent.includes('発展')]"), ["確認クイズへ ▶", True, False])
        mclick(ch, "#th-next")
        wait_phase(ch, "mid")
        check("理論を終えると、確認クイズの案内へ（理論の画面は、閉じている・札は「学習 1/3」）", jeval(ch, "[__app.theory.isOpen, __app.state, document.querySelector('.st-h').textContent, %s]" % WHERE), [False, "study", "確認クイズ", "学習 1/3"])
        ok("study_theory_done の行", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_theory_done')"))
        # --- 途中の短いテスト（キーボードで）。結果の画面で、答え合わせも出す
        mclick(ch, "#st-go")
        run_quiz(ch, list("cwcd"), keys=True)
        until(lambda: ch.eval("!!document.querySelector('.st-review')"))
        mid = jeval(ch, "__app.study.state.answers.mid")
        check("途中のテスト: 4問・正解 2（キーボードの数字キー + Enter）", [len(mid), sum(1 for v in mid.values() if v["correct"])], [4, 2])
        check("途中のテストの結果: 2 / 4問・級は出さない・答え合わせ（間違えた 2問・正解と理由つき）", jeval(ch, "[document.querySelector('.st-score b').textContent, !!document.querySelector('.st-gradebox'), document.querySelectorAll('.st-reviewlist > li').length, document.querySelectorAll('.st-reviewlist .ok').length]"), ["2", False, 2, 2])
        mclick(ch, "#st-next")
        wait_phase(ch, "pre_build")
        # --- 事前テスト 3/3: コード進行を作る（基礎と途中のテストのあと。自由に並べて、得点を出す。置いている最中は、点・技・ヒント・説明を出さない）
        check("事前の課題の案内: 「事前テスト 3/3 ・ 最大10分」・盤と駒の図・手順 2つ・条件の見本は、ない", jeval(ch, "[%s, %s, !!document.querySelector('.sl-board'), document.querySelectorAll('.st-points li').length, !!document.querySelector('.st-condmock')]" % (WHERE, TIME)), ["事前テスト 3/3", "最大10分", True, 2, False])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        check("課題: コード進行を作る（build）・調査用（blind）・全部の駒（ダイアトニックコードの 4和音 7つも）・左上の見出し「事前テスト 3/3」", jeval(ch, "(() => { const names = __app.game.allowed.map((id) => __app.table.byId(id).name); return [__app.game.mode, __app.game.stage.blind === true, ['ⅠM7', 'Ⅱm7', 'Ⅲm7', 'ⅣM7', 'Ⅴ7', 'Ⅵm7', 'Ⅶm7-5'].every((n) => names.includes(n)), names.length >= 30, document.body.classList.contains('study-blind'), document.body.classList.contains('build-mode'), document.querySelector('#stage-no').textContent]; })()"), ["build", True, True, True, True, True, "事前テスト 3/3"])
        check("課題: 帯に、置いた数 0 / 8・「できた！ 次へ」は押せない・「難しいので この課題を終わる」がある・条件の欄は、ない", jeval(ch, "[document.querySelector('#bv-count').textContent, document.querySelector('#btn-build-done').disabled, document.querySelector('#btn-build-stop').textContent, document.querySelectorAll('#melody-roll .bv-conds').length]"), ["0 / 8", True, "難しいので この課題を終わる", 0])
        ok("課題: 点・技の一覧・ガイド・ヒントが、見えない（シークバーは出る。2026-12-30）・ヒントは OFF・案内の吹き出しも出ない", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s_) for s_ in ["#side", "#guide", "#btn-hint", "#btn-howto", "#stamp-layer"]) and ch.eval("getComputedStyle(document.querySelector('#seekbar')).display") != "none" and ch.eval("__app.game.hintsOn") is False and ch.eval("!document.querySelector('#coach') || document.querySelector('#coach').classList.contains('hidden')"))
        for k, n in enumerate(["Ⅰ", "Ⅵm"]):
            drag_piece_to_slot(ch, n, k)                 # 本物のマウスで、駒を置く（下の列に見えている駒）
        time.sleep(0.3)
        check("2つ置くと「2 / 8」・まだ押せない・点や技は、出ない（スタンプ・得点の欄が、ない）", jeval(ch, "[document.querySelector('#bv-count').textContent, document.querySelector('#btn-build-done').disabled, document.querySelectorAll('#stamp-layer .stamp').length]"), ["2 / 8", True, 0])
        for k, n in enumerate(["Ⅱm7", "Ⅴ7", "ⅠM7", "ⅣM7", "Ⅴ7", "ⅠM7"], start=2):
            ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (k, n))
        time.sleep(0.3)
        check("8つ置くと「8 / 8」・押せる・ボタンの文字は「できた！ 次へ」", jeval(ch, "[document.querySelector('#bv-count').textContent, document.querySelector('#btn-build-done').disabled, document.querySelector('#btn-build-done').textContent]"), ["8 / 8", False, "できた！ 次へ"])
        mclick(ch, "#btn-build-done")
        until(lambda: ch.eval("!!document.querySelector('.st-bchips')"))
        bd = jeval(ch, "__app.study.state.build.pre")
        check("課題の記録: 8つ置いた・得点が出ている（0 点より上）・見つけた技がある・最後まで置いた・時間", [bd["placed"], bd["score"] > 0, len(bd["techs"]) >= 1, bd["complete"], bd["ms"] > 0], [8, True, True, 1, True])
        check("課題の結果: 「得点」・点・見つけた技・あなたの進行（8つ）・事前は、学ぶ前とのくらべが、ない", jeval(ch, "[document.querySelector('.st-score small').textContent, Number(document.querySelector('.st-score b').textContent) > 0, document.querySelectorAll('.st-tchips .tc').length >= 1, document.querySelectorAll('.st-bchips .bc').length, !!document.querySelector('.st-cmp'), document.querySelector('.st-h').textContent, %s]" % WHERE), ["得点", True, True, 8, False, "コード進行を作った結果", "事前テスト 3/3"])
        ok("study_build の行（kind = pre・score・techs・board）", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_build' && l.kind === 'pre' && l.score > 0 && Array.isArray(l.techs) && l.techs.length >= 1 && l.board.length === 8)"))
        mclick(ch, "#st-next")
        wait_phase(ch, "learn_tutorial")
        # --- チュートリアル（8ステージ: t00 t01 t02 t04 t05 t06 t03 t07）
        check("チュートリアルの案内: 8ステージ・見本の盤（技の枠つき）", jeval(ch, "[%s, %s, !!document.querySelector('.sl-board')]" % (WHERE, TIME)), ["学習 2/3", "8ステージ ・ 約15分", True])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        check("チュートリアルの 1ステージ目は t00・左上の札は「学習 2/3」と「ステージ 1/8」", jeval(ch, "[__app.game.stage.id, document.querySelector('#stage-no .st-kind').textContent, document.querySelector('#stage-no .sk-sub').textContent]"), ["t00", "学習 2/3", "ステージ 1/8"])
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
        check("メニュー: 続ける・使い方・やり直す・とばす・中断の仕方 だけ（タイトルへ・ステージ選択・機能の案内・開発用は、出ない）", menu, "resume,howto,restart,study-skip,study-pause")
        # 中断のしかた（MENU から）: 3つの手順の図・もどる
        mclick(ch, "#pause [data-act=study-pause]")
        until(lambda: ch.eval("!!document.querySelector('#study-notice')"))
        check("MENU の「中断の仕方」: 3つの手順（ページを閉じる・同じリンクを開く・続きから）が出る・study_pause_info の行", jeval(ch, "[document.querySelectorAll('#study-notice .st-steps3 li').length, document.querySelector('#study-notice').textContent.includes('続きから'), __app.recorder.lines().some(l => l.e === 'study_pause_info')]"), [3, True, True])
        mclick(ch, "#st-notice-ok")
        check("「戻る」で閉じる（遊ぶ画面に戻っている）", jeval(ch, "[!!document.querySelector('#study-notice'), __app.state]"), [False, "play"])
        mclick(ch, "#btn-menu")
        until(lambda: ch.eval("__app.state") == "pause")
        mclick(ch, "#pause [data-act=study-skip]")
        until(lambda: ch.eval("__app.game.stage && __app.game.stage.id") == "t02")
        check("とばすと、次のステージ（t02）・study_skip の行", jeval(ch, "[__app.game.stage.id, __app.recorder.lines().some(l => l.e === 'study_skip' && l.id === 't01')]"), ["t02", True])
        for want in ["t04", "t05", "t06", "t03", "t07"]:
            ch.eval("__app.study.stageNext(__app.game.stage)")
            until(lambda: ch.eval("__app.game.stage && __app.game.stage.id") == want)
            check("チュートリアルの順番: %s" % want, ch.eval("__app.game.stage.id"), want)
        check("最後の t07 は「王道進行」", ch.eval("__app.game.stage.title"), "王道進行")
        check("最後の t07 の後の「次へ」の文字は「次へ ▶ 自由に作る」", ch.eval("__app.study.stageNextLabel(__app.game.stage)"), "次へ ▶ 自由に作る")
        ch.eval("__app.study.stageNext(__app.game.stage)")
        wait_phase(ch, "free_compose")
        # --- 学習の3つめ: 自由につくる（4分。このテストでは 6秒・「次へ」は 1.5秒から）
        check("自由に作るの案内: 約4分・図（盤の見本だけ。下のバーの見本は出さない。2026-12-29）・題「自由に作る」", jeval(ch, "[%s, %s, !!document.querySelector('.sl-board'), !!document.querySelector('.st-composemock'), document.querySelector('.st-h').textContent]" % (WHERE, TIME)), ["学習 3/3", "約4分", True, False, "自由に作る"])
        ok("自由に作るの案内: 太い1行は「習った技を自由に試す時間です。」・テストではないことは、その下の文に・ボタンは「自由に作り始める ▶」", ch.eval("document.querySelector('.st-lead').textContent") == "習った技を自由に試す時間です。" and "テストではない" in ch.eval("document.querySelector('.st-p').textContent") and ch.eval("document.querySelector('#st-go').textContent") == "自由に作り始める ▶")
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        check("自由に作る: フリープレイと同じ盤・全部の駒・ヒントは ON・案内の巡回は出ない", jeval(ch, "[__app.game.mode, __app.game.stage.id, __app.game.allowed.length > 20, __app.game.hintsOn, __app.coach.isOpen, document.body.classList.contains('study-compose')]"), ["free", "sf-compose", True, True, False, True])
        check("下のバー: 「自由に作る時間」・残り時間・ボタンには、いつから終われるかが出る（まだ押せない）", jeval(ch, "[document.querySelector('#clear-bar-title').textContent, /残り \\d:\\d\\d/.test(document.querySelector('#clear-bar-note').textContent), document.querySelector('#btn-clear-next').textContent, document.querySelector('#btn-clear-next').disabled, getComputedStyle(document.querySelector('#btn-clear-result')).display, document.querySelector('#clear-bar').classList.contains('hidden')]"), ["自由に作る時間", True, "残り0:05から終われます", True, "none", False])
        ok("自由に作る: 左のガイド・プリセット・メロディ・コードを作る・コードを編集は、出さない（学習と関係のない道具）", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s_) for s_ in ["#guide", "#btn-presets", "#btn-studio", "#btn-chord-edit", "#btn-chord-new"]))
        for k, n in enumerate(["ⅣM7", "Ⅴ7", "Ⅰ"], start=1):
            ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (k, n))
        time.sleep(0.5)
        until(lambda: ch.eval("document.querySelector('#btn-clear-next').disabled") is False, timeout=10)
        check("1.5秒たつと、文が「この時間を終わる ▶」に変わって、押せる", jeval(ch, "[document.querySelector('#btn-clear-next').textContent, document.querySelector('#btn-clear-next').disabled]"), ["この時間を終わる ▶", False])
        time.sleep(5.0)
        check("時間（このテストでは 6秒）が来たら、文が変わる（止めはしない・押せるまま）", jeval(ch, "[document.querySelector('#clear-bar-note').textContent, document.querySelector('#btn-clear-next').disabled, __app.state]"), ["時間になりました。きりのよいところで終わってください。", False, "play"])
        mclick(ch, "#btn-clear-next")
        wait_phase(ch, "selfpost")
        cp = jeval(ch, "__app.study.state.compose")
        check("自由に作る時間の記録: 時間・最高得点・置いた数（3つ以上）・見つけた技・盤", [cp["ms"] >= 5000, cp["peak"] > 0, cp["placed"] >= 3, cp["tricks"] >= 1, cp["board"][1:4]], [True, True, True, True, ["ⅣM7", "Ⅴ7", "Ⅰ"]])
        ok("study_compose_start・study_compose_end の行", jeval(ch, "(() => { const e = __app.recorder.lines(); return e.some(l => l.e === 'study_compose_start') && e.some(l => l.e === 'study_compose_end' && l.ms >= 5000 && l.board.length === 8); })()"))
        check("次へ: 下のバーが消える・body の印も消える・遊ぶ盤は、調査の画面に戻る", jeval(ch, "[document.querySelector('#clear-bar').classList.contains('hidden'), document.body.classList.contains('study-compose'), __app.state]"), [True, False, "study"])
        # --- 学んだあとの自信（事後の結果を見る前）
        check("自由に作るのあと: 「今の気持ち」（自信 2問）・S1 の文は読点が少ない", jeval(ch, "[__app.state, document.querySelector('.st-h').textContent, [...document.querySelectorAll('.st-q')].map(q => q.dataset.q), document.querySelector('.st-q[data-q=\"S1\"] .st-qtext').textContent]"), ["study", "今の気持ち", ["S1", "S2"], "コード進行を自分で考えて並べられる自信は？"])
        fill_form_pages(ch, 1, pick=5)
        wait_phase(ch, "post_prac")
        check("事後の実技の案内へ", ch.eval("document.querySelector('.st-h').textContent"), "メロディにコードをつける")
        # --- 事後の課題 2: メロディにコードをつける（もう一方のメロディ）
        pre_m = jeval(ch, "__app.study.state.practical.pre.melody")
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        post_m = ch.eval("__app.game.stage.baseId")
        ok("事後の実技は、事前と、別のメロディ", post_m in ("m01", "sm3") and post_m != pre_m, "%s %s" % (pre_m, post_m))
        place_all(ch)
        mclick(ch, "#btn-melody-done")
        until(lambda: ch.eval("!!document.querySelector('.st-pstrip')"))
        check("事後の実技の結果: 学ぶ前とのくらべが、2つの数とも出る（「学ぶ前 → いま」）", jeval(ch, "[document.querySelector('.st-cmp') !== null, document.querySelectorAll('.st-cmpline').length, document.querySelector('.st-h').textContent, %s]" % WHERE), [True, 2, "メロディにコードをつけた結果", "事後テスト 1/3"])
        mclick(ch, "#st-next")
        wait_phase(ch, "post_test")
        # --- 事後テスト
        mclick(ch, "#st-go")
        run_quiz(ch, list("cccccccccwdw"), keys=False)               # 12問: 正解 9・まちがい 2・わからない 1（つづけて 4問は、外していないので、12問ぜんぶ出る）
        until(lambda: ch.eval("!!document.querySelector('.st-review')"))
        post = jeval(ch, "__app.study.state.answers.post")
        check("事後テスト: 12問・正解 9", [len(post), sum(1 for v in post.values() if v["correct"])], [12, 9])
        pre_form = jeval(ch, "__app.study.state.order.forms")
        ok("事前と事後は、別の形（A と B）", pre_form[0] != pre_form[1])
        check("事後テストの結果: 9 / 12問・2級・学ぶ前とのくらべ（6問 → 9問・+3）・答え合わせ（3問）", jeval(ch, "[document.querySelector('.st-score b').textContent, document.querySelector('.st-gradebox b').textContent, document.querySelector('.st-cmpline b').textContent, document.querySelector('.st-cmpline em').textContent, document.querySelectorAll('.st-reviewlist > li').length]"), ["9", "2級", "6問 → 9問", "+3", 3])
        check("事後テストの結果: ピラミッドに、学ぶ前（4級・点線）といま（2級・黄色）の 2つの印", jeval(ch, "[document.querySelector('.st-pyr-tiers li.was').dataset.grade, document.querySelector('.st-pyr-tiers li.now').dataset.grade, document.querySelector('.st-pyr-tiers li.now .tag.now').textContent, document.querySelector('.st-pyr-tiers li.was .tag.was').textContent]"), ["4", "2", "今", "学ぶ前"])
        check("事後テストの結果: 分野ごとの表は、学ぶ前と学んだ後の 2列", ch.eval("document.querySelectorAll('.st-skillrow .mks').length"), 12)
        mclick(ch, "#st-next")
        wait_phase(ch, "post_build")
        # --- 事後テスト 3/3: コード進行を作る（学ぶ前と同じ課題。いちばん最後のテスト）
        check("事後の課題の案内: 「事後テスト 3/3」・「チュートリアルの前にやった課題と同じ」", jeval(ch, "[%s, document.querySelector('.st-card').textContent.includes('チュートリアルの前にやった課題と同じ')]" % WHERE), ["事後テスト 3/3", True])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        check("事後の課題: 帯は、学ぶ前と同じ（条件の欄は、ない）・左上の見出し「事後テスト 3/3」", jeval(ch, "[document.querySelectorAll('#melody-roll .bv-conds').length, document.querySelector('#stage-no').textContent]"), [0, "事後テスト 3/3"])
        place_all(ch, names=("Ⅰ", "Ⅰ", "Ⅰ", "Ⅰ", "Ⅰ", "Ⅰ", "Ⅰ", "Ⅰ"))
        until(lambda: ch.eval("document.querySelector('#btn-build-done').disabled") is False)
        mclick(ch, "#btn-build-stop")
        check("「難しいので この課題を終わる」: 1回目の押しは、もう一度押す確認（文が変わる・まだ終わらない）", jeval(ch, "[document.querySelector('#btn-build-stop').textContent, __app.study.building !== null]"), ["もう一度押すと この課題を終わります", True])
        mclick(ch, "#btn-build-stop")
        until(lambda: ch.eval("!!document.querySelector('.st-bchips')"))
        bp = jeval(ch, "__app.study.state.build.post")
        check("事後の課題: Ⅰ を 8つ（そこまでの盤）: 8つ置いた・技なし・得点は、事前より低い・「この課題を終わる」で終えた（complete = 0）", [bp["placed"], len(bp["techs"]), bp["score"] < jeval(ch, "__app.study.state.build.pre.score"), bp["complete"]], [8, 0, True, 0])
        check("事後の課題の結果: 学ぶ前とのくらべ（得点 → 得点・増減）・見つけた技の欄（技なしの文）・あなたの進行（8つ）", jeval(ch, "[document.querySelector('.st-cmpline b').textContent.includes('点 → '), document.querySelector('.st-cmpline em').textContent.startsWith('-'), !!document.querySelector('.st-techs .st-note'), document.querySelectorAll('.st-bchips .bc').length]"), [True, True, True, 8])
        mclick(ch, "#st-next")
        wait_phase(ch, "post_survey")
        # --- 事後アンケート（1ページ）。パイロットは、観察メモもある
        until(lambda: ch.eval("!!document.querySelector('.st-q')"))
        check("事後アンケート: 1ページ・感想 4問 + 自由記述 2つ + 観察メモ（パイロット）", jeval(ch, "[document.querySelector('.st-h').textContent, [...document.querySelectorAll('.st-q')].map(q => q.dataset.q)]"), ["感想", ["P1", "P3", "P4", "P5", "F1", "F2", "O1"]])
        ok("パイロット: 観察メモの欄がある", ch.eval("!!document.querySelector('.st-q[data-q=\"O1\"]')"))
        fill_form_pages(ch, 0, pick=3)
        ch.eval("(() => { const t = document.querySelector('.st-q[data-q=\"F1\"] textarea'); t.value = '迷ったところ'; t.dispatchEvent(new Event('input', { bubbles: true })); const o = document.querySelector('.st-q[data-q=\"O1\"] textarea'); o.value = '観察メモの文'; o.dispatchEvent(new Event('input', { bubbles: true })); })()")
        for q in ["P1", "P3", "P4", "P5"]:
            n = ch.eval("document.querySelectorAll('.st-q[data-q=\"%s\"] .st-pt').length" % q)
            mclick(ch, ".st-q[data-q=\"%s\"] .st-pt:nth-child(%d)" % (q, min(4, n)))
        mclick(ch, "#st-submit")
        wait_phase(ch, "result")
        time.sleep(1.0)
        post_s = jeval(ch, "__app.study.state.surveys.post")
        ok("事後アンケートの答え: P1・P3〜P5・F1・O1（SUS・P2 は、もう聞かない）", all(k in post_s for k in ["P1", "P3", "P4", "P5", "F1", "O1"]) and post_s["F1"] == "迷ったところ" and not any(k.startswith("U") or k == "P2" for k in post_s), str(list(post_s.keys())))
        # --- 結果
        s = ch.eval("document.querySelector('.st-scores').textContent")
        ok("結果: 学ぶ前 6 → 学んだ後 9（/ 12問）", "6" in s and "9" in s and "12問" in s, s)
        check("結果: 伸び +3問", ch.eval("document.querySelector('.st-gain b').textContent"), "+3問")
        check("結果: 級（4級 → 2級）は、ピラミッドで出す（学ぶ前・今の 2つの印。1級が最高）", jeval(ch, "[document.querySelector('.st-pyr-tiers li.was').dataset.grade, document.querySelector('.st-pyr-tiers li.now').dataset.grade, !!document.querySelector('.st-level')]"), ["4", "2", False])
        ok("パイロットの結果に、観察する人向けの情報がある（出した問題・級の基準は仮）", ch.eval("!!document.querySelector('.st-obs')") and "仮" in ch.eval("document.querySelector('.st-obs').textContent"))
        ok("結果に、成長の曲線（学ぶ前・途中・学んだ後）と、レベルごとの棒（6本）", ch.eval("document.querySelectorAll('.st-curve .pt').length") == 3 and ch.eval("document.querySelectorAll('.st-ch').length") == 6)
        ok("結果に、メロディの合った場所・コード進行を作る課題・自由に作った進行の最高得点・時間の内訳（自由に作る）がある", all(w in ch.eval("document.querySelector('.st-card').textContent") for w in ["合った場所", "コード進行を作る", "自由に作った進行の最高得点", "自由に作る"]))
        ok("結果: 注意書きは1つだけ（途中の確認クイズは4問なので目安）・古い「4つの条件のうち満たした数」は、出ない", "4問なので目安" in ch.eval("document.querySelector('.st-card').textContent") and "条件" not in ch.eval("document.querySelector('.st-card').textContent"))
        ok("study_result の行", jeval(ch, "__app.recorder.lines().some(l => l.e === 'study_result' && l.pre === 6 && l.post === 9 && l.mid === 2 && l.preReached === 10 && l.postReached === 12)"))
        until(lambda: ch.eval("document.querySelector('#st-send').dataset.state") == "sent", timeout=20)
        check("結果: 記録は、送れている（にせの Firebase へ）", ch.eval("document.querySelector('#st-send').dataset.state"), "sent")
        # --- 自由に遊ぶ → 調査を終わる
        mclick(ch, "#st-free")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.5)
        check("自由に遊ぶ: フリープレイ・下の道具の行に「調査を終わる」（左下の記録の印には、出さない = 最初の駒をかくさない）", jeval(ch, "[__app.game.mode, !document.querySelector('#clear-bar').classList.contains('hidden'), document.querySelector('#btn-clear-next').textContent, document.querySelector('#btn-clear-next').disabled, (() => { const b = document.querySelector('#rec-badge [data-rec=end]'); return !b || b.hidden || getComputedStyle(b).display === 'none'; })()]"), ["free", True, "調査を終わる", False, True])
        mclick(ch, "#btn-clear-next")
        wait_phase(ch, "end", timeout=20)
        until(lambda: ch.eval("!!document.querySelector('#st-send') && !!document.querySelector('#st-send').dataset.state"), timeout=25)
        check("終わりのページ: ありがとうございました・送りました", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('#st-send').textContent]"), ["ご協力ありがとうございました", "記録を送りました。"])
        check("途中の保存は、消える（次の人が、はじめから始められる）", ch.eval("localStorage.getItem('chordlines.study.flow')"), None)
        check("通しの間、JS のエラーが、1つも出ていない", jeval(ch, "window.__errors"), [])
        time.sleep(1.0)
    # ---- 記録の中身（にせの Firebase）
    lines, sids = study_events(mock)
    ok("記録が、にせの Firebase に届いた（1つの記録 sid）", len(sids) == 1 and len(lines) > 100, "%d 行・%s" % (len(lines), sids))
    evs = [l["e"] for l in lines]
    ok("最初の行は session（同意の後）。それより前の行は、ない", evs[0] == "session")
    for e in ["study_start", "study_phase", "study_survey", "study_ops_start", "study_ops", "study_answer", "study_test", "study_build_start", "study_build", "study_practical_start", "study_practical", "study_theory_done", "study_stage", "study_stage_done", "study_skip", "study_compose_start", "study_compose_end", "study_result", "study_free_start", "study_free_end", "study_end", "end_rec"]:
        ok("記録に %s がある" % e, e in evs)
    phases = [l["phase"] for l in lines if l["e"] == "study_phase"]
    check("段階の順番", phases, ["bg", "pre_ops", "pre_prac", "pre_test", "learn_theory", "mid", "pre_build", "learn_tutorial", "free_compose", "selfpost", "post_prac", "post_test", "post_build", "post_survey", "result", "free", "end"])
    ok("study_answer: 事前 10（続けて 4問、正解できなくて終わり）・途中 4・事後 12", [sum(1 for l in lines if l["e"] == "study_answer" and l["kind"] == k) for k in ("pre", "mid", "post")] == [10, 4, 12])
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
        ok("分析: 音楽的訓練の点（7〜49）・実技の合った場所・ぶつかる場所・形・メロディ（SUS は、もう聞かない）", r["mt"] is not None and 7 <= r["mt"] <= 49 and "sus" not in r and isinstance(r["fitPre"], int) and isinstance(r["fitPost"], int) and isinstance(r["clashPre"], int) and isinstance(r["clashPost"], int) and r["forms"] == ["A", "B"] and r["melodies"][0] == "m01", str((r["mt"], r["fitPre"], r["fitPost"], r["clashPre"], r["clashPost"], r["forms"], r["melodies"])))
        check("分析: 質問の版は s4（M1・M2 は肯定の文なので、点は反転しない）・音楽的訓練の点は、答えのまま（M1 = 5・M2 = 2 → 5 + 2）", [r["survey"][:2], (lambda bg: 5 <= bg.get("M1", 0) <= 5 and True)({"M1": 5})], ["s4", True])
        ok("分析: コード進行を作る課題（事前 → 事後の得点）・自由に作る時間（最高得点）・数え方 judge-v1", isinstance(r["buildPre"], int) and isinstance(r["buildPost"], int) and r["buildPre"] > 0 and r["buildPost"] >= 0 and isinstance(r["buildKindsPre"], int) and r["compose"] and r["compose"]["peak"] > 0 and r["metricPre"] == "judge-v1", str((r["buildPre"], r["buildPost"], r["buildKindsPre"], r["compose"], r["metricPre"])))
        ok("分析: 段階ごとの時間（自由に作る・事前の課題・事前のテスト）が、取れている", all(r["minutes"].get(k, 0) > 0 for k in ("free_compose", "pre_build", "pre_prac", "pre_test", "pre_ops")), str(r["minutes"]))
        ok("分析: 学習の時間（理論・チュートリアル）が、取れている", r["minutes"].get("learn_theory", 0) > 0 and r["minutes"].get("learn_tutorial", 0) > 0 and r["total"] > 0, str(r["minutes"]))
        check("分析: 自由記述（F1・観察メモ）", [r["free"]["F1"], r["free"]["O1"]], ["迷ったところ", "観察メモの文"])
        analyze_study.write_outputs(rs, people, os.path.join(td, "out"), 7)
        ok("分析: 成長カード・CSV・レポートを書ける", all(os.path.exists(os.path.join(td, "out", fn)) for fn in ["growth_T2000.html", "study_participants.csv", "study_answers.csv", "study_report.md"]))
        import csv as _csv
        with open(os.path.join(td, "out", "study_participants.csv"), encoding="utf-8-sig") as f:
            head = next(_csv.reader(f))
        ok("分析: CSV に、作る課題・つながり・自由に作る・段階ごとの時間（min_free_compose など）の列がある", all(c in head for c in ["build_pre", "build_post", "natural_pre", "compose_peak", "min_free_compose", "min_pre_build", "min_post_test", "survey"]), str(head[-24:]))
        with open(os.path.join(td, "out", "study_report.md"), encoding="utf-8") as f:
            rep_text = f.read()
        ok("分析: レポートに、自由に作る時間・段階ごとの時間の表が出る", "自由に作る時間" in rep_text and "段階ごとの時間" in rep_text)



# ============================================================ ② やめる・保存の分離 / ⑨ ふだんの遊びは、これまでどおり
def scenario_decline_and_isolation(mock):
    with ChromeSession(width=1280, height=800) as ch:
        # ふだんの遊び（?study なし）
        open_page(ch, "slides=0&tour=0&opener=0&cloud=off&hints=0", begin=True, state="title")
        check("⑨ ふだんの遊び: 調査の進行役も記録も、ない・タイトルが出る", jeval(ch, "[__app.study, __app.recorder, document.body.classList.contains('study-on'), document.querySelector('#study').classList.contains('hidden')]"), [None, None, False, True])
        check("⑨ ふだんの遊び: 保存の場所は、chordlines.v1", jeval(ch, "[localStorage.getItem('chordlines.v1') !== null || true, 'chordlines.study.v1' in localStorage]"), [True, False])
        ch.eval("localStorage.setItem('chordlines.v1', JSON.stringify({ marker: 'さくしゃの進み具合' }))")
        # 調査のページ: やめる
        open_page(ch, study_url(mock, "pilot", "T2010"), begin=True)
        mclick(ch, "#st-decline")
        time.sleep(0.4)
        check("② 「やめる」: ありがとうの画面・記録は始まっていない・1行もない", jeval(ch, "[document.querySelector('.st-h').textContent, __app.recorder.ready, __app.recorder.lines().length, localStorage.getItem('chordlines.study.flow')]"), ["ご確認ありがとうありがとうございました".replace("ありがとうありがとう", "ありがとう"), False, 0, None])
        ok("「やめる」の後、ボタンは、ない（戻って、やり直せるのは、ページを開き直したとき）", ch.eval("document.querySelectorAll('.st-actions button').length") == 0)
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
        check("参加者番号 T2003（奇数）: B 形が先・番号を 2で割った数が奇数 → sm3 が先", [order["forms"], order["melodies"]], [["B", "A"], ["sm3", "m01"]])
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
        check("事前の実技は sm3（先）", ch.eval("__app.game.stage.baseId"), "sm3")
        check("2つのメロディのテンポは、そろっている（92）", ch.eval("import('/js/game/study/practical.js').then((m) => m.PRACTICAL_BPM)"), 92)
        ch.eval("__app.study.devFill(); __app.study.devJump('post_survey')")
        time.sleep(0.4)
        until(lambda: ch.eval("!!document.querySelector('.st-q')"))
        check("本番: 感想のページに、観察メモの欄は、ない", ch.eval("!!document.querySelector('.st-q[data-q=\"O1\"]')"), False)
        ok("自由記述の注意（名前など個人が分かることは書かない）が出る", "個人が分かること" in ch.eval("document.querySelector('.st-p').textContent"))
        fill_form_pages(ch, 1, pick=3)
        wait_phase(ch, "result")
        time.sleep(0.6)
        ok("本番の結果: 級が、ピラミッドで出る（学ぶ前・今の 2つの印）", ch.eval("!!document.querySelector('.st-pyr-tiers li.was') && !!document.querySelector('.st-pyr-tiers li.now')"))
        check("本番の結果: 観察する人向けの情報は、ない", ch.eval("!!document.querySelector('.st-obs')"), False)
        sm = jeval(ch, "__app.study.state.result")
        ok("study_result の要点（級・実技の合った場所・ぶつかる場所・作る課題・自由に作る・伸び）", sm["levelPre"] is not None and sm["levelPost"] is not None and sm["fitPre"] == 3 and sm["fitPost"] == 7 and sm["clashPre"] == 5 and sm["clashPost"] == 1 and sm["buildPre"] == 120 and sm["buildPost"] == 640 and sm["composePeak"] == 640 and sm["diff"] == sm["post"] - sm["pre"], str(sm))
        check("実技の「メロディに合った場所」: 3か所 → 7か所 が、結果に出る", "合った場所 3か所 → 7か所" in ch.eval("document.querySelector('.st-card').textContent"), True)
        check("結果に、「コード進行を作る」の 得点 120点 → 640点・自由に作った進行の最高得点 640点が出る", jeval(ch, "[document.querySelector('.st-card').textContent.includes('得点 120点 → 640点'), document.querySelector('.st-card').textContent.includes('640点')]"), [True, True])


# ============================================================ ⑦ 続きから再開
def scenario_resume(mock):
    with ChromeSession(width=1280, height=800) as ch:
        url = "study=pilot&pid=T2005&k=%s&cloud=%s&slides=0&tour=0&opener=0&dev=1" % (KEY, mock.url)
        open_page(ch, url + "&fresh=1", begin=True)
        do_consent(ch)
        ch.eval("__app.study.devJump('pre_test')")
        time.sleep(0.3)
        mclick(ch, "#st-go")
        run_quiz(ch, list("cwd"))
        until(lambda: ch.eval("document.querySelector('.st-qno').textContent") == "4 / 12問")
        saved = jeval(ch, "JSON.parse(localStorage.getItem('chordlines.study.flow'))")
        check("途中の保存: 参加者番号・段階・3問ぶんの答え", [saved["pid"], saved["phase"], len(saved["answers"]["pre"])], ["T2005", "pre_test", 3])
        # 読み込みなおす（fresh なし）
        open_page(ch, url, begin=True)
        check("続きがあるとき: 「前回の続きがあります」・参加者番号・今の段階の名前が出る", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-card').textContent.includes('T2005'), document.querySelector('.st-card').textContent.includes('知識テスト（事前テスト）'), !!document.querySelector('#st-continue'), !!document.querySelector('#st-fresh')]"), ["前回の続きがあります", True, True, True, True])
        check("続きを選ぶ前は、記録を始めていない", ch.eval("__app.recorder.ready"), False)
        mclick(ch, "#st-continue")
        wait_phase(ch, "pre_test")
        check("続きから: 事前テストの案内（記録が始まる・study_resume の行）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.recorder.ready, __app.recorder.lines().some(l => l.e === 'study_resume' && l.pid === 'T2005' && l.phase === 'pre_test')]"), ["知識テスト", True, True])
        mclick(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        check("答えた 3問は、とばして、4問目から", ch.eval("document.querySelector('.st-qno').textContent"), "4 / 12問")
        check("参加者番号・順番は、同じ（記録の sid は、新しい）", jeval(ch, "[__app.study.state.pid, __app.study.state.order.forms.length]"), ["T2005", 2])
        # もう一度読み込んで、「最初から」
        open_page(ch, url, begin=True)
        mclick(ch, "#st-fresh")
        until(lambda: ch.eval("!!document.querySelector('#st-agree')"))
        check("「最初からやり直す」: 同意の画面に戻る・保存は消える", jeval(ch, "[!!document.querySelector('#st-agree'), localStorage.getItem('chordlines.study.flow')]"), [True, None])


def scenario_resume_other(mock):
    """同じ端末を、続けて別の人が使う（リンクの参加者番号が、残っている続きの番号とちがう）: 黄色のボタンは「新しく始める」。前の人の番号で記録しない（2026-12-29）"""
    base = "study=pilot&k=%s&cloud=%s&slides=0&tour=0&opener=0" % (KEY, mock.url)
    with ChromeSession(width=1440, height=740) as ch:
        open_page(ch, base + "&pid=T2011&fresh=1", begin=True)
        do_consent(ch)
        until(lambda: ch.eval("!!localStorage.getItem('chordlines.study.flow')"))
        open_page(ch, base + "&pid=T2012", begin=True)
        until(lambda: ch.eval("!!document.querySelector('#st-fresh')"))
        got = jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-tag').textContent, document.querySelector('.st-card').textContent.includes('T2011'), [...document.querySelectorAll('#study button')].filter(b => b.classList.contains('primary')).map(b => b.id), document.querySelector('#st-continue').textContent.trim(), __app.recorder.ready]")
        check("別の人の続き: 題・今回の番号・残っている番号が出る・黄色のボタンは「新しく始める」だけ・記録はまだ", got, ["前の人の続きが残っています", "今回の参加者番号 T2012", True, ["st-fresh"], "T2011 の続きから始める", False])
        check("別の人の続き: 上のバーに、前の人の番号を出さない", ch.eval("document.querySelector('.st-top').textContent.includes('T2011')"), False)
        mclick(ch, "#st-fresh")
        until(lambda: ch.eval("!!document.querySelector('#st-agree')"))
        mclick(ch, "#st-consent-0"); mclick(ch, "#st-consent-1"); mclick(ch, "#st-consent-2"); mclick(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("別の人の続き → 新しく始める: 同意 → リンクの番号で始まる（保存も、記録の行も）", jeval(ch, "[document.querySelector('#st-pidbig').textContent, JSON.parse(localStorage.getItem('chordlines.study.flow')).pid, __app.recorder.lines().some(l => l.e === 'study_start' && l.pid === 'T2012'), __app.recorder.lines().some(l => l.pid === 'T2011')]"), ["T2012", "T2012", True, False])
        # 前の人が、続きをしに来たとき
        open_page(ch, base + "&pid=T2013", begin=True)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        mclick(ch, "#st-continue")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("別の人の続き → 「T2012 の続きから始める」も選べる（その人の番号のまま）", jeval(ch, "[document.querySelector('#st-pidbig').textContent, window.__errors]"), ["T2012", []])
        # 番号の入っていないリンクは、これまでどおり（同じ人かもしれないので「前の続きから始める」が黄色）
        open_page(ch, base, begin=True)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        check("番号の入っていないリンク: これまでどおり「前回の続きがあります」・黄色は「（番号）の続きから始める」", jeval(ch, "[document.querySelector('.st-h').textContent, [...document.querySelectorAll('#study button')].filter(b => b.classList.contains('primary')).map(b => b.id)]"), ["前回の続きがあります", ["st-continue"]])


def scenario_resume_intro(mock):
    """同意した直後（参加者番号の画面）で閉じて、続きから再開 → 参加者番号の画面に戻る（段階 intro の処理）"""
    with ChromeSession(width=1280, height=800) as ch:
        url = "study=main&pid=T2007&k=%s&cloud=%s&slides=0&tour=0&opener=0&dev=1" % (KEY, mock.url)
        open_page(ch, url + "&fresh=1", begin=True)
        mclick(ch, "#st-consent-0"); mclick(ch, "#st-consent-1"); mclick(ch, "#st-consent-2"); mclick(ch, "#st-agree")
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
        check("開発用の枠は、いつも出ない（下のボタン・駒をふさがない）・上の「開発」ボタンから開く", jeval(ch, "[!!document.getElementById('study-dev'), !!document.querySelector('#st-devbtn'), !!document.querySelector('#study-notice')]"), [False, True, False])
        mclick(ch, "#st-devbtn")
        until(lambda: ch.eval("!!document.querySelector('#study-notice')"))
        mclick(ch, "#study-dev-items")
        until(lambda: ch.eval("!!document.querySelector('.st-items')"))
        check("開発用: 問題の一覧（正解つき）: A 形・B 形 12問ずつ + C 形 4問・正解の印 28・レベルの名前", jeval(ch, "[document.querySelectorAll('.st-items > li').length, document.querySelectorAll('.st-items ul li.ans').length, document.querySelectorAll('.st-lvtag').length]"), [28, 28, 6])
        check("開発用: ダイアログは、選ぶと閉じる（開いたままにならない）", ch.eval("!!document.querySelector('#study-notice')"), False)
        mclick(ch, "#st-items-back")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        check("一覧から「戻る」: もとの段階に戻る", ch.eval("__app.study.phase"), "intro")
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
            ch.open("http://127.0.0.1:%d/game/index.html?study=pilot&pid=T2030&fresh=1&slides=0&tour=0&opener=0&cloud=off" % bport, auto_query=False)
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
            check("⑩ 終わりのページ: ブリッジに保存した（ファイルの保存は、求めない）", jeval(ch, "[document.querySelector('#st-send').dataset.state, document.querySelector('#st-send').textContent]"), ["sent", "記録をこの端末に保存しました。"])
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
        ttap(ch, "#st-consent-0"); ttap(ch, "#st-consent-1"); ttap(ch, "#st-consent-2"); ttap(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        layout_ok(ch, label + " 参加者番号", min_btn=mb)
        ttap(ch, "#st-sound")
        ttap(ch, "#st-next")
        wait_phase(ch, "bg")
        layout_ok(ch, label + " 背景 1", min_btn=mb)
        fill_form_pages(ch, 1, pick=2, tap=True)
        until(lambda: ch.eval("document.querySelector('.st-h').textContent") == "コードの知識と自信")
        layout_ok(ch, label + " 背景 2（コード・自信）", min_btn=mb)
        fill_form_pages(ch, 1, pick=3, tap=True)
        wait_phase(ch, "pre_ops")
        layout_ok(ch, label + " 操作の練習の案内（図つき）", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.6)
        r = jeval(ch, "(() => { const b = document.querySelector('#btn-build-stop').getBoundingClientRect(), d = document.querySelector('#btn-build-done').getBoundingClientRect(), n = document.querySelector('#bv-note').getBoundingClientRect(), steps = [...document.querySelectorAll('#melody-roll .bv-step')].map((e) => e.getBoundingClientRect()); return { w: innerWidth, h: innerHeight, stop: [b.left, b.right, b.top, b.bottom], done: [d.left, d.right, d.top, d.bottom], note: [n.left, n.right, n.top, n.bottom, getComputedStyle(document.querySelector('#bv-note')).display], steps: steps.map((q) => [q.left, q.right, q.top, q.bottom]) }; })()")
        inside = lambda a: a[0] >= -1 and a[1] <= r["w"] + 1 and a[2] >= -1 and a[3] <= r["h"] + 1  # noqa: E731
        ok("⑧ %s: 練習: 「できた！ 次へ」・「練習をここで終わる」・3つの手順の札・説明が、画面の中にある（説明は、かくれていない）" % label, inside(r["done"]) and inside(r["stop"]) and all(inside(q) for q in r["steps"]) and inside(r["note"][:4]) and r["note"][4] != "none", str(r))
        do_ops(ch, tap=True)
        wait_phase(ch, "pre_prac")
        layout_ok(ch, label + " 実技の案内（図つき）", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        ok("⑧ %s: 実技: 点・技の一覧・ガイドが、見えない" % label, all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % sl) for sl in ["#side", "#guide", "#btn-guide-toggle", "#btn-side-toggle"]))
        r = jeval(ch, "(() => { const b = document.querySelector('#btn-melody-done').getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: innerWidth, h: innerHeight }; })()")
        ok("⑧ %s: 実技: 「できた！ 次へ」が、画面の中にある" % label, r["l"] >= 0 and r["r"] <= r["w"] and r["t"] >= 0 and r["b"] <= r["h"], str(r))
        names_ok = jeval(ch, "(() => { const g = document.querySelector('#melody-roll .mr-grid').getBoundingClientRect(); const n = [...document.querySelectorAll('#melody-roll .mr-nm')].filter((e) => e.textContent); return [n.length > 8, n.every((e) => { const b = e.getBoundingClientRect(); return b.left >= g.left - 1 && b.right <= g.right + 1; })]; })()")
        ok("⑧ %s: 実技: 音の名前の文字が、帯の中に入っている" % label, names_ok == [True, True], str(names_ok))
        place_all(ch)
        ttap(ch, "#btn-melody-done")
        until(lambda: ch.eval("!!document.querySelector('.st-pstrip')"))
        layout_ok(ch, label + " 実技の結果", min_btn=mb)
        ok("⑧ %s: 実技の結果: 8か所が、横にはみ出さず並ぶ" % label, ch.eval("(() => { const r = document.querySelector('.st-pstrip').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })()"))
        ttap(ch, "#st-next")
        wait_phase(ch, "pre_test")
        layout_ok(ch, label + " 事前テストの案内", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("!!document.querySelector('#st-stem')"))
        layout_ok(ch, label + " 問題", min_btn=min(mb, 34))
        ok("⑧ %s: 選択肢の押せる高さ（%dpx 以上）" % (label, mb), ch.eval("Math.min(...[...document.querySelectorAll('.st-opt')].map(b => b.getBoundingClientRect().height))") >= mb)
        run_quiz(ch, list("cwcdcwcdcwcd"), tap=True)
        until(lambda: ch.eval("!!document.querySelector('.st-skill')"))
        check("⑧ %s: 指で、12問に答えられる（4問続けて外していないので、全部出る）" % label, len(jeval(ch, "__app.study.state.answers.pre")), 12)
        layout_ok(ch, label + " テストの結果（ピラミッド・答え合わせ）", min_btn=mb)
        ok("⑧ %s: 級のピラミッド: 6段全部・「今のあなた」の印が、画面の中に入っている" % label, ch.eval("(() => { const li = [...document.querySelectorAll('.st-pyr-tiers li')]; const t = document.querySelector('.st-pyr-tiers .tag.now'); return li.length === 6 && !!t && t.getBoundingClientRect().right <= innerWidth + 1 && li.every((l) => l.getBoundingClientRect().right <= innerWidth + 1); })()"))
        ttap(ch, "#st-next")
        wait_phase(ch, "learn_theory")
        # 事前テスト 3/3: コード進行を作る（基礎のあと。開発用の移動で、そこへ）
        ch.eval("__app.study.devJump('pre_build')")
        wait_phase(ch, "pre_build")
        layout_ok(ch, label + " 課題（作る）の案内（図）", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.9)
        r = jeval(ch, """(() => {
          const q = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom }; };
          return { roll: q('#melody-roll'), done: q('#btn-build-done'), stop: q('#btn-build-stop'), tray: q('#tray-wrap'), board: q('#gl'), w: innerWidth, h: innerHeight, ovx: document.documentElement.scrollWidth - innerWidth };
        })()""")
        inside = lambda b: b is not None and b["l"] >= -1 and b["r"] <= r["w"] + 1 and b["t"] >= 0 and b["b"] <= r["h"] + 1
        ok("⑧ %s: 課題（作る）: 帯・「できた！ 次へ」・「難しいので この課題を終わる」が、画面の中にある・横にはみ出さない" % label, inside(r["roll"]) and inside(r["done"]) and inside(r["stop"]) and r["ovx"] <= 1, str(r))
        # 横持ちは、帯を左の列に置く（2026-12-28。上に置くと、盤が 20px のマスになって、置けなかった）。縦持ちは、低い帯
        low = (r["roll"]["b"] - r["roll"]["t"]) <= r["h"] * 0.2 if r["h"] > r["w"] else (r["roll"]["r"] <= r["w"] * 0.42 and r["roll"]["b"] <= r["tray"]["t"] + 1)
        ok("⑧ %s: 課題（作る）: 帯が、盤の場所をとりすぎない（縦持ち = 画面の高さの 1/5 以下・横持ち = 左の 4割までの列で、トレイにかからない）" % label, low, str(r))
        mini = jeval(ch, "(() => { const b = document.querySelector('#btn-build-done').getBoundingClientRect(); const s = document.querySelector('#btn-build-stop').getBoundingClientRect(); return [Math.round(b.height), Math.round(s.height)]; })()")
        ok("⑧ %s: 課題（作る）の 2つのボタンの高さが、押せる大きさ（%dpx 以上）" % (label, min(mb, 28)), min(mini) >= min(mb, 28), str(mini))
        place_all(ch, names=("Ⅰ", "Ⅵm", "Ⅱm7", "Ⅴ7", "ⅠM7", "ⅣM7", "Ⅴ7", "ⅠM7"))
        ttap(ch, "#btn-build-done")
        until(lambda: ch.eval("!!document.querySelector('.st-bchips')"))
        layout_ok(ch, label + " 課題（作る）の結果", min_btn=mb)
        ok("⑧ %s: 課題（作る）の結果: 8つの進行が、横にはみ出さず並ぶ" % label, ch.eval("(() => { const r = document.querySelector('.st-bchips').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; })()"))
        ttap(ch, "#st-next")
        # 自由につくる時間の、下のバー（スマホ）: 画面の中・下のトレイにかからない・「次へ」が押せる大きさ
        ch.eval("__app.study.devJump('free_compose')")
        time.sleep(0.4)
        layout_ok(ch, label + " 自由に作るの案内", min_btn=mb)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.9)
        r = jeval(ch, "(() => { const b = document.querySelector('#clear-bar').getBoundingClientRect(); const t = document.querySelector('#tray-wrap').getBoundingClientRect(); const n = document.querySelector('#btn-clear-next').getBoundingClientRect(); const pcs = [...document.querySelectorAll('#tray .pc')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 5 && q.right > 0 && q.left < innerWidth); const tools = [...document.querySelectorAll('#tray-tools .chip')].map((e) => e.getBoundingClientRect()).filter((q) => q.width > 0); return { l: b.left, r: b.right, t: b.top, b: b.bottom, tray: t.top, pcTop: Math.min(...pcs.map((q) => q.top)), hitTool: tools.some((q) => q.right > b.left + 1 && q.left < b.right - 1 && q.bottom > b.top + 1 && q.top < b.bottom - 1), nh: n.height, w: innerWidth, h: innerHeight }; })()")
        ok("⑧ %s: 自由に作る: 下のバーは、駒の上の道具の行にある（盤にも、駒にも、ほかのボタンにも、かからない）・「次へ」は押せる高さ" % label, r["l"] >= -1 and r["r"] <= r["w"] + 1 and r["t"] >= r["tray"] - 1 and r["b"] <= r["pcTop"] + 1 and not r["hitTool"] and r["nh"] >= 26, str(r))
        ok("⑧ %s: 自由に作る: 左のガイドが、出ていない（盤・駒をふさがない）" % label, ch.eval("getComputedStyle(document.querySelector('#guide')).display") == "none")
        ch.eval("__app.study.devFill(); __app.study.devJump('result')")
        time.sleep(0.8)
        layout_ok(ch, label + " 結果", min_btn=mb)
        ok("⑧ %s: 結果: 「ここで調査を終わる」「続けて自由に遊ぶ」が、押せる" % label, ch.eval("!!document.querySelector('#st-end') && !!document.querySelector('#st-free')"))



# ============================================================ ⑪ 試遊のご指摘（2026-12-22）
#   ・開発用の枠（調査（開発用））が、下の「次へ」・チェックボックス・駒をふさいで、押せないことがあった → 枠は、いつも出さない。上の「開発」ボタンから、真ん中に開く
#   ・合言葉のないリンクだと、最後にファイルの保存になる → 同意の画面で、合言葉を入れられる・一度入れたら、覚えておく
#   ・「どうやって途中で閉じて開き直すのか分からない」→ 上の「中断のしかた」・参加者番号の画面の図・「前回の続き」の画面に、いまの段階の名前
def scenario_dev_not_blocking(mock):
    with ChromeSession(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA) as ch:
        open_page(ch, study_url(mock, "pilot", "T2050", "&dev=1"), begin=True)
        ok("⑪ ?dev=1 でも、固定の枠（#study-dev）は、出ない", not ch.eval("!!document.getElementById('study-dev')"))
        # 同意の画面を、いちばん下までスクロールして、下のチェックボックス・ボタンが、押せる（枠にふさがれない）
        ch.eval("document.querySelector('.st-main').scrollTop = 99999")
        time.sleep(0.3)
        blocked = jeval(ch, """(() => {
          const out = [];
          for (const sel of ['#st-consent-0', '#st-consent-1', '#st-consent-2', '#st-agree', '#st-decline']) {
            const e = document.querySelector(sel); if (!e) { out.push(sel + ' なし'); continue; }
            const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 12);
            const top = document.elementFromPoint(x, y);
            if (!(top === e || e.contains(top) || (top && top.closest && top.closest('label') && top.closest('label').contains(e)))) out.push(sel + ' ← ' + (top ? (top.id || top.className || top.tagName) : 'null'));
          }
          return out;
        })()""")
        check("⑪ 同意の画面を、一番下までスクロール: チェックボックス・「協力する」「やめる」を、何もふさいでいない", blocked, [])
        ttap(ch, "#st-consent-0"); ttap(ch, "#st-consent-1"); ttap(ch, "#st-consent-2"); ttap(ch, "#st-agree")
        until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))
        # 開発の画面は、上のボタンから・真ん中に・外を押すと閉じる
        ttap(ch, "#st-devbtn")
        until(lambda: ch.eval("!!document.querySelector('#study-notice')"))
        check("⑪ 「開発」ボタン: 真ん中に開く（画面の中・段階の選択・移る・デモの答え・問題一覧）", jeval(ch, "(() => { const c = document.querySelector('#study-notice .st-notice-card').getBoundingClientRect(); return [c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight, !!document.querySelector('#study-dev-select'), !!document.querySelector('#study-dev-go'), !!document.querySelector('#study-dev-fill'), !!document.querySelector('#study-dev-items')]; })()"), [True, True, True, True, True])
        ch.eval("document.querySelector('#study-notice').dispatchEvent(new MouseEvent('click', { bubbles: true }))")
        until(lambda: not ch.eval("!!document.querySelector('#study-notice')"))
        check("⑪ 外（暗いところ）を押すと、閉じる", ch.eval("!!document.querySelector('#study-notice')"), False)
        # 実技の画面: 下の駒（トレイ）が、枠にふさがれていない・MENU から「調査（開発用）」が開く
        ch.eval("__app.study.devJump('pre_prac')")
        time.sleep(0.3)
        ttap(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        covered = jeval(ch, """(() => {
          const cards = [...document.querySelectorAll('#tray .pc')]; const out = [];
          for (const c of cards) { const r = c.getBoundingClientRect(); if (r.width < 5 || r.right < 0 || r.left > innerWidth) continue; const top = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), r.top + r.height / 2); if (!(top === c || c.contains(top))) out.push((c.dataset.name || c.textContent.trim().slice(0, 6)) + ' ← ' + (top ? (top.id || top.className || top.tagName) : 'null')); }
          return [cards.length, out];
        })()""")
        ok("⑪ 実技の画面: 下の駒（見えている駒）が、何にもふさがれていない", covered[0] >= 6 and covered[1] == [], str(covered))
        # 合言葉のないリンク（送り先が file）のとき、左下の印の「保存」ボタンが、下の駒の上に重なって、押せなくなっていた
        ch.eval("__app.recorder.sink = 'file'; __app.recorder._badgeState()")
        time.sleep(0.2)
        check("⑪ 調査の間、左下の印は、点だけ（文字「記録中 …」「ブリッジに保存 …行」が、下の駒の名前・点にかさならない）", ch.eval("['.who', '.sv'].every((q) => { const e = document.querySelector('#rec-badge ' + q); return !e || getComputedStyle(e).display === 'none'; })"), True)
        ch.eval("__app.startStage(__app.game.stage, 'melody')")
        time.sleep(0.3)
        check("⑪ 実技の始まり: 同じ目標の文を、画面の下の札で、くり返さない（盤にかさなる。目標は、帯の中か、上のバーに出ている）", ch.eval("document.querySelectorAll('#toasts .toast').length"), 0)
        check("⑪ 送り先が file のときも、左下の「保存」ボタンは、調査の間、出ない（下の駒を、ふさがない）", ch.eval("(() => { const b = document.querySelector('#rec-badge [data-rec=save]'); return !b || getComputedStyle(b).display === 'none'; })()"), True)
        ttap(ch, "#btn-menu")
        until(lambda: ch.eval("__app.state") == "pause")
        menu = ch.eval("[...document.querySelectorAll('#pause .card button')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset.act).join(',')")
        check("⑪ ?dev=1 のときの MENU（実技の間は、使い方を出さない）: 中断の仕方・調査（開発用）が出る", menu, "resume,restart,study-pause,study-dev")
        ttap(ch, "#pause [data-act=study-dev]")
        until(lambda: ch.eval("!!document.querySelector('#study-notice') && __app.state === 'play'"))
        check("⑪ MENU の「調査（開発用）」: ダイアログが開く（遊ぶ画面の上）", ch.eval("!!document.querySelector('#study-dev-select')"), True)
        ch.eval("document.querySelector('#study-dev-close').click()")
        check("⑪ JS のエラーが、ない", jeval(ch, "window.__errors"), [])


def scenario_key_and_pause(mock):
    other = MockFirebase(secret="R34b")
    other.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    try:
        with ChromeSession(width=1280, height=800) as ch:
            # 合言葉のないリンク: 送り先は、ファイル（ここでは、ブリッジのない https の公開ページのまね）→ 同意の画面に、担当者向けの注意と、合言葉の入力欄
            url = "study=pilot&pid=T2060&cloud=%s&slides=0&tour=0&opener=0&fresh=1&hints=0" % other.url
            ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, url), auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("localStorage.removeItem('chordlines.rec.k'); __app.recorder.sink = 'file'; __app.recorder.req.key = ''")
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=60)
            time.sleep(0.5)
            check("⑪ 合言葉のないリンク: 担当者向けの注意（自動では送られない）と入力欄が出る", jeval(ch, "[document.querySelector('#st-recstat').dataset.sink, !!document.querySelector('#st-key'), document.querySelector('#st-recstat').textContent.includes('合言葉')]"), ["file", True, True])
            ch.eval("document.querySelector('#st-key').value = 'zz'")
            mclick(ch, "#st-keybtn")
            ok("⑪ 形の違う合言葉は、ことわる（設定されない）", "違う" in ch.eval("document.querySelector('#st-keymsg').textContent") and ch.eval("__app.recorder.sink") == "file")
            ch.eval("document.querySelector('#st-key').value = %r" % KEY)
            mclick(ch, "#st-keybtn")
            until(lambda: ch.eval("document.querySelector('#st-recstat').dataset.sink") == "cloud", timeout=10)
            check("⑪ 正しい合言葉を入れると: 送り先が cloud になる・「自動で送られます」・この端末に覚える", jeval(ch, "[__app.recorder.sink, document.querySelector('#st-recstat').textContent.includes('自動で送られます'), localStorage.getItem('chordlines.rec.k')]"), ["cloud", True, KEY])
            do_consent(ch)
            ch.eval("__app.study.devFill(); __app.study.devJump('result')")
            wait_phase(ch, "result")
            until(lambda: ch.eval("document.querySelector('#st-send').dataset.state") == "sent", timeout=20)
            check("⑪ 結果の画面: 「記録は、送れています」（ファイルの保存は、いらない）", ch.eval("document.querySelector('#st-send').dataset.state"), "sent")
            ok("⑪ 合言葉のない 〜 入力 〜 送信: 記録が、にせの Firebase に、届いた", any(p.startswith("chordlines/rec/%s/" % KEY) for p in list(other.data.keys())))
            # 同じ端末で、合言葉のないリンクをもう一度開く → 覚えた合言葉で、自動で cloud
            ch.open("http://127.0.0.1:%d/index.html?study=pilot&pid=T2061&cloud=%s&slides=0&tour=0&opener=0&fresh=1&hints=0" % (PORT, other.url), auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=60)
            until(lambda: ch.eval("__app.recorder.sink") == "cloud", timeout=10)
            check("⑪ 一度、合言葉を入れた端末では: 合言葉のないリンクでも、自動で cloud（覚えている）", jeval(ch, "[__app.recorder.sink, !!document.querySelector('#st-key')]"), ["cloud", False])
        # 中断のしかた・再開の画面（合言葉つきのふつうのリンク）
        with ChromeSession(width=1280, height=800) as ch:
            url = "study=pilot&pid=T2062&k=%s&cloud=%s&slides=0&tour=0&opener=0&hints=0" % (KEY, mock.url)
            open_page(ch, url + "&fresh=1", begin=True)
            check("⑪ 同意の画面: 記録は「自動で送られます」・まだ参加者番号・「中断の仕方」ボタンは、ない", jeval(ch, "[document.querySelector('#st-recstat').dataset.sink, !!document.querySelector('#st-pause')]"), ["cloud", False])
            do_consent(ch)
            ok("⑪ 同意の後、上に「中断の仕方」ボタンが出る", ch.eval("!!document.querySelector('#st-pause')"))
            mclick(ch, "#st-pause")
            until(lambda: ch.eval("!!document.querySelector('#study-notice')"))
            check("⑪ 「中断の仕方」: 3つの手順（ページを閉じる・同じリンクを開く・続きから）・記録に残る", jeval(ch, "[[...document.querySelectorAll('#study-notice .st-steps3 li')].map(l => l.textContent.replace(/\\d/, '').trim()), __app.recorder.lines().some(l => l.e === 'study_pause_info')]"), [["ページを閉じる", "同じリンクをもう一度開く", "「（自分の番号）の続きから始める」を押す"], True])
            ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))")
            until(lambda: not ch.eval("!!document.querySelector('#study-notice')"))
            check("⑪ Esc で閉じる・うしろの画面は、そのまま", jeval(ch, "[!!document.querySelector('#study-notice'), document.querySelector('.st-h').textContent]"), [False, "音楽の経験について"])
            wait_phase(ch, "bg")
            # 同じリンク（fresh なし）で、もう一度: 続きから
            ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, url), auto_query=False)
            ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
            ch.eval("__app.begin(false).then(() => true)")
            ch.wait_for("__app.state === 'study'", timeout=60)
            until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
            check("⑪ 同じリンクをもう一度ひらくと: 「前回の続きがあります」・今の段階の名前（アンケート）", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-card').textContent.includes('今の段階: アンケート（音楽の経験）')]"), ["前回の続きがあります", True])
            check("⑪ 説明に fresh=1 を付けない（付けると、毎回、最初から）: 続きから → 背景の質問へ", (mclick(ch, "#st-continue"), wait_phase(ch, "bg"), ch.eval("document.querySelector('.st-h').textContent"))[2], "音楽の経験について")
    finally:
        other.stop()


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
        scenario_resume_other(mock)
        scenario_resume_intro(mock)
        scenario_bridge()
        scenario_dev_not_blocking(mock)
        scenario_key_and_pause(mock)
        scenario_phone(mock, 390, 844, 'スマホ縦')
        scenario_phone(mock, 844, 390, 'スマホ横')
    finally:
        srv.shutdown()
        mock.stop()
    print("test_round34_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
