#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第39弾（2026-12-23 の 5回目）: 調査モードの「操作の練習」（pre_ops）を、本物の Chrome・マウス・指で確かめる。
  ご決定: 「コード進行を作る課題の位置は、Cの案でいきましょう」→ 事前テストの前に、技を教えない「操作の練習」（駒を置く・動かす・外す。約 2分）を足した。
  ① 案内のページ: 図（空の盤と下の駒）・左上の札「練習」・約2分・青い下線なし・「はじめに」の区切りが光っている
  ② 練習の画面: 3つの手順の札と説明・点・技・ヒント・使い方・ガイドが出ない・「できた！ 次へ」は、3つそろうまで押せない
  ③ 本物の操作で数える（PC のマウス）: 押して選んで押す・ダブルクリック・ドラッグで置く / 入れかえ（動かす）/ Delete キーで外す・盤の外へドラッグで外す。順番は問わない
  ④ 終わり方: 「できた！ 次へ」・「練習をここで終わる」（2回押し。時間がたつとにもどる）・記録（state.ops・study_ops）・片づけ（study-blind・練習の帯）
  ⑤ 途中で閉じて開き直す: 練習の最初から・終わったあとは、くり返さない・練習を足す前の保存でも続けられる
  ⑥ 開発用: 段階へ移る・「全部うめる」のあとも、練習をやりなおせる
  ⑦ スマホ（縦・横・小さい縦長）: 指で置く・動かす・外す・はみ出さない・ボタンが画面の中・説明がかくれない
  ⑧ 同意の流れの表: 1つ目は「はじめに（アンケート・駒の操作の練習）約5分」
実行:  python3 tools/host_tests/test_round39_ui.py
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
from game_driver import serve, center, click, drag_piece_to_slot, slot_xy, move_board_piece  # noqa: E402
from mock_firebase import MockFirebase  # noqa: E402
import rec_cloud  # noqa: E402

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


def scroll_to(ch, sel):
    ch.eval("(() => { const e = document.querySelector(%r); if (e && e.scrollIntoView) e.scrollIntoView({ block: 'center' }); })()" % sel)
    time.sleep(0.08)


def mclick(ch, sel):
    scroll_to(ch, sel)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    click(ch, c[0], c[1])
    time.sleep(0.12)


def ttap(ch, sel):
    scroll_to(ch, sel)
    c = center(ch, sel)
    if not c:
        raise RuntimeError("見つかりません: " + sel)
    ch.tap(c[0], c[1])
    time.sleep(0.15)


def study_url(mock, pid, fresh=True, dev=True, extra="", mode="pilot"):
    return "study=%s&pid=%s&k=%s&cloud=%s&slides=0&tour=0&opener=0&hints=0%s%s%s" % (mode, pid, KEY, mock.url, "&fresh=1" if fresh else "", "&dev=1" if dev else "", extra)


def open_study(ch, mock, pid, **kw):
    ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, pid, **kw)), auto_query=False)
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === 'study'", timeout=60)
    time.sleep(0.5)
    ch.eval("(() => { const s = document.createElement('style'); s.textContent = '#st-devbtn { display: none !important; }'; document.head.appendChild(s); })()")          # 開発用ボタンは、画面の点検のじゃま（動きは ?dev=1 のまま）


def consent(ch, tap=False):
    f = ttap if tap else mclick
    for i in range(3):
        f(ch, "#st-consent-%d" % i)
    f(ch, "#st-agree")
    until(lambda: ch.eval("!!document.querySelector('#st-pidbig')"))


def to_ops_intro(ch):
    ch.eval("__app.study.devJump('pre_ops')")
    wait_phase(ch, "pre_ops")
    until(lambda: ch.eval("!!document.querySelector('#st-go')"))
    time.sleep(0.3)


def start_ops(ch, tap=False):
    (ttap if tap else mclick)(ch, "#st-go")
    until(lambda: ch.eval("__app.state") == "play" and ch.eval("!!__app.study.ops"))
    time.sleep(0.7)


def counts(ch):
    return jeval(ch, "__app.study.ops ? __app.study.ops.tracker.counts : null")


def cur_step(ch):
    return ch.eval("(document.querySelector('#melody-roll .bv-step.now') || {dataset: {}}).dataset.step || null")


def pid_of(ch, name):
    return ch.eval("__app.table.byName(%r).id" % name)


def tray_xy(ch):
    return center(ch, "#tray-wrap") or center(ch, "#tray")


def inside_view(ch, sel):
    r = jeval(ch, "(() => { const e = document.querySelector(%r); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.right, b.top, b.bottom, innerWidth, innerHeight]; })()" % sel)
    return bool(r) and r[0] >= -1 and r[1] <= r[4] + 1 and r[2] >= -1 and r[3] <= r[5] + 1


def banned_in_band(ch):
    """練習の帯と、左上の見出し・目標の文に、得点・ヒント・技の話が出ていないか（出ている言葉の一覧）"""
    t = ch.eval("[document.querySelector('#melody-roll').textContent, document.querySelector('#goal-text').textContent, document.querySelector('#stage-title').textContent].join(' ')")
    return [w for w in ("得点", "ヒント", "ドミナント", "進行", "ジャッジ") if w in (t or "")]


# ============================================================ ① 案内・② 練習の画面・③ 本物の操作（PC のマウス）・④ 終わり方
def scenario_pc(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_study(ch, mock, "T3901")
        consent(ch)
        to_ops_intro(ch)
        # ---- ① 案内のページ
        check("① 案内: 題・左上の札「練習」・約2分・ボタン「練習を始める ▶」", jeval(ch, "[document.querySelector('.st-h').textContent, ((e) => (e ? e.textContent : ''))(document.querySelector('.st-where .st-kind')), ((e) => (e ? e.textContent : ''))(document.querySelector('.st-where .st-time')), document.querySelector('#st-go').textContent]"), ["操作の練習", "練習", "約2分", "練習を始める ▶"])
        check("① 案内: 太い1行 + 文は 1つ・図と手順の一覧は、ここには出さない（見本の駒を、本物と思って何度も押していた。2026-12-31）", jeval(ch, "[document.querySelectorAll('.st-card .st-lead, .st-card .st-p').length, document.querySelectorAll('.st-ill.ops .sl-cell, .st-ill.ops .sl-board > *').length > 0, document.querySelectorAll('.st-ill.ops .st-points li').length]"), [2, False, 0])
        txt = ch.eval("document.querySelector('.st-card').textContent")
        ok("① 案内の文: 「駒の動かし方を練習します」「どの駒でも大丈夫」「点や正解は出ません」・「テスト」とは書かない（2026-12-29）", all(w in txt for w in ["駒の動かし方を練習します", "どの駒でも大丈夫", "点や正解は出ません"]) and "テスト" not in txt, txt[:300])
        ok("① 案内: 青い下線（用語）が出ない・技の名前・得点の話が出ない", ch.eval("document.querySelectorAll('#study .gl-term').length") == 0 and not any(w in txt for w in ["ドミナント", "得点", "ヒント", "ジャッジ", "進行"]), txt[:300])
        check("① 上の区切り: 「はじめに」が光っている（まだ事前テストではない）", jeval(ch, "[document.querySelector('.st-steps li.on').textContent, document.querySelectorAll('.st-steps li.done').length]"), ["はじめに", 0])
        ok("① 案内: 「練習を始める ▶」が、画面の中にある・押せる（上に別の部品がない）", inside_view(ch, "#st-go") and ch.eval("(() => { const e = document.querySelector('#st-go'), r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); })()"))
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play" and ch.eval("!!__app.study.ops"))
        time.sleep(0.7)
        # ---- ② 練習の画面
        check("② 練習: 調査用の課題（build・ops・blind）・ヒントは OFF・study-blind の印・全部の駒が使える", jeval(ch, "[__app.game.mode, __app.game.stage.ops === true, __app.game.stage.blind === true, __app.game.stage.noTricks === true, __app.game.hintsOn, document.body.classList.contains('study-blind'), __app.game.allowed.length === __app.table.list.length]"), ["build", True, True, True, False, True, True])
        check("② 左上の札: 「練習」・題「操作の練習」", jeval(ch, "[document.querySelector('#stage-no').textContent, document.querySelector('#stage-title').textContent]"), ["練習", "操作の練習"])
        check("② 帯: 3つの手順の札（置く・動かす・外す）・いまは「置く」・「置く 0 / 3」・説明は「置く」の説明", jeval(ch, "[[...document.querySelectorAll('#melody-roll .bv-step .bv-lb')].map((e) => e.textContent), document.querySelector('#melody-roll .bv-step.now').dataset.step, document.querySelector('.bv-step[data-step=place] .bv-n').textContent, document.querySelector('#bv-note').textContent]"), [["置く", "動かす", "外す"], "place", "0 / 3", "下の駒を押して選び、盤のマスを押します（ドラッグでも置けます）。"])
        check("② 帯: 「動かす」「外す」の札に、数は出ない（1回でよいので）・aria-current は、いまの手順だけ", jeval(ch, "[document.querySelector('.bv-step[data-step=move] .bv-n').textContent, document.querySelector('.bv-step[data-step=remove] .bv-n').textContent, [...document.querySelectorAll('.bv-step[aria-current]')].map((e) => e.dataset.step)]"), ["", "", ["place"]])
        check("② 帯: 「できた！ 次へ」は押せない・「練習をここで終わる」は押せる", jeval(ch, "[document.querySelector('#btn-build-done').textContent, (document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true'), document.querySelector('#btn-build-stop').textContent, document.querySelector('#btn-build-stop').disabled]"), ["できた！ 次へ", True, "練習をここで終わる", False])
        ok("② 練習: 点・技の一覧・ガイド・ヒント・使い方・スタンプ・シークバーが、見えない", all(ch.eval("(() => { const e = document.querySelector(%r); return !e || getComputedStyle(e).display === 'none'; })()" % s_) for s_ in ["#side", "#guide", "#btn-hint", "#btn-howto", "#stamp-layer", "#score-fx", "#seekbar"]))
        ok("② 練習: 帯と見出しに、得点・ヒント・技の名前が出ない", banned_in_band(ch) == [], str(banned_in_band(ch)))
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }))")
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true }))")
        time.sleep(0.2)
        check("② H キーでヒントは出ない・? キーで使い方は開かない", jeval(ch, "[__app.game.hintsOn, __app.howto.isOpen]"), [False, False])
        ok("② 練習: 操作の練習の帯が、見えている（bv・bv-ops）", ch.eval("document.querySelector('#melody-roll').classList.contains('bv-ops') && !document.querySelector('#melody-roll').classList.contains('hidden')"))
        # ---- ③ 本物のマウスで数える
        # (a) 駒を押して選び、盤のマスを押す
        mclick(ch, '.pc[data-id="%d"]' % pid_of(ch, "Ⅰ"))
        check("③a 駒を押すと、選ばれる（半透明の駒がつく）", ch.eval("__app.input.armed") == pid_of(ch, "Ⅰ"), True)
        x, y = slot_xy(ch, 0)
        click(ch, x, y)
        time.sleep(0.3)
        check("③a 盤のマスを押すと置ける → 置く 1・説明も「置く 1 / 3」", jeval(ch, "[__app.game.board[0] === __app.table.byName('Ⅰ').id, __app.study.ops.tracker.counts.place, document.querySelector('.bv-step[data-step=place] .bv-n').textContent]"), [True, 1, "1 / 3"])
        ch.eval("__app.input.cancel()")
        # (b) 駒をダブルクリック（次のマスに置く）
        cx, cy = center(ch, '.pc[data-id="%d"]' % pid_of(ch, "Ⅳ"))
        click(ch, cx, cy)
        click(ch, cx, cy)
        time.sleep(0.4)
        check("③b 下の駒をダブルクリックすると、盤の次のマスに置ける → 置く 2", jeval(ch, "[__app.game.board[1] === __app.table.byName('Ⅳ').id, __app.study.ops.tracker.counts.place]"), [True, 2])
        ch.eval("__app.input.cancel()")
        # (c) ドラッグで置く
        drag_piece_to_slot(ch, "Ⅴ", 2)
        time.sleep(0.4)
        check("③c ドラッグで置く → 置く 3・いまの手順は「動かす」・説明も変わる・「置く」の札は済み", jeval(ch, "[__app.study.ops.tracker.counts.place, document.querySelector('#melody-roll .bv-step.now').dataset.step, document.querySelector('#bv-note').textContent, document.querySelector('.bv-step[data-step=place]').classList.contains('done')]"), [3, "move", "置いた駒を別のマスへドラッグします。", True])
        check("③ まだ、「できた！ 次へ」は押せない", ch.eval("(document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')"), True)
        # (d) 入れかえも、動かす
        before = jeval(ch, "__app.game.board.slice(0, 3)")
        move_board_piece(ch, 0, slot_xy(ch, 1))
        time.sleep(0.4)
        after = jeval(ch, "__app.game.board.slice(0, 3)")
        check("③d 駒を、ほかの駒のマスへドラッグ（入れかえ）→ 動かす 1（置くは、増えない）", [after[0] == before[1] and after[1] == before[0], counts(ch)], [True, {"place": 3, "move": 1, "remove": 0}])
        check("③ いまの手順は「外す」・説明が変わる", [cur_step(ch), ch.eval("document.querySelector('#bv-note').textContent")], ["remove", "駒をマスの外へドラッグして離すと外れます。"])
        # (e) Delete キーで外す
        x, y = slot_xy(ch, 2)
        ch.mouse("mouseMoved", x, y, 0)
        time.sleep(0.2)
        ch.key("Delete", "Delete")
        time.sleep(0.4)
        check("③e 駒の上に、マウスを置いて Delete キー → 外す 1・マスは空き", jeval(ch, "[__app.game.board[2], __app.study.ops.tracker.counts.remove]"), [None, 1])
        check("③ 3つそろうと: 説明は「操作はこれで大丈夫です…」・「できた！ 次へ」が押せる・3つの札とも済み", jeval(ch, "[document.querySelector('#bv-note').textContent, document.querySelector('#bv-note').classList.contains('ok'), (document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true'), document.querySelectorAll('.bv-step.done').length, document.querySelectorAll('#melody-roll .bv-step.now').length]"), ["操作はこれで大丈夫です。「できた！ 次へ」を押すと事前テストに進みます。", True, False, 3, 0])
        ok("③ 練習のあいだ、得点・技・ヒントの札は、1つも出ていない", ch.eval("document.querySelectorAll('.fx-card, .stamp, .ghost-card').length") == 0)
        # (f) 外す: 盤の外へドラッグ（もう 1つ）も、数える
        move_board_piece(ch, 0, tray_xy(ch))
        time.sleep(0.4)
        check("③f 盤の外（下の駒の上）へドラッグして離す → 外す 2（必要な数をこえても、数は増える・終わった印は、そのまま）", jeval(ch, "[__app.study.ops.tracker.counts.remove, __app.game.board[0], (document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')]"), [2, None, False])
        # ---- ④ 終わる
        mclick(ch, "#btn-build-done")
        wait_phase(ch, "pre_prac")
        ops = jeval(ch, "__app.study.state.ops")
        ok("④ 記録（state.ops）: できた・置く 3・動かす 1・外す 2・時間・はじめてできた時刻は 置く ≦ 動かす ≦ 外す ≦ 全部の時間", ops and ops["complete"] == 1 and ops["place"] == 3 and ops["move"] == 1 and ops["remove"] == 2 and 0 <= ops["firstPlace"] <= ops["firstMove"] <= ops["firstRemove"] <= ops["ms"], str(ops))
        ev = jeval(ch, "__app.recorder.lines().filter((l) => l.e === 'study_ops_start' || l.e === 'study_ops').map((l) => [l.e, l.complete, l.place, l.move, l.remove])")
        check("④ 記録の行: study_ops_start（1回）→ study_ops（できた・3・1・2）", ev, [["study_ops_start", None, None, None, None], ["study_ops", 1, 3, 1, 2]])
        check("④ 片づけ: 練習の道具（study の ops）・study-blind・練習の帯（bv-ops）が、残っていない・調査の画面にもどっている", jeval(ch, "[__app.study.ops, document.body.classList.contains('study-blind'), document.querySelector('#melody-roll').classList.contains('bv-ops'), __app.state]"), [None, False, False, "study"])
        check("④ 次の画面: メロディにコードをつける（事前テスト 1/3）の案内", jeval(ch, "[document.querySelector('.st-h').textContent, ((e) => (e ? e.textContent : ''))(document.querySelector('.st-where .st-kind'))]"), ["メロディにコードをつける", "事前テスト 1/3"])
        # ---- ⑤ 練習のあとに、次の課題も、ふつうに始められる（練習の部品が、残っていない）
        mclick(ch, "#st-go")
        until(lambda: ch.eval("__app.state") == "play")
        time.sleep(0.8)
        check("⑤ 次の課題（メロディ）の画面: 練習の帯は出ない・melody の帯・ボタンは「できた！ 次へ」（8つ置くまで押せない）", jeval(ch, "[__app.game.mode, !!document.querySelector('#melody-roll .bv-step'), document.querySelector('#btn-melody-done').textContent, document.querySelector('#btn-melody-done').disabled, document.querySelector('#btn-build-stop')]"), ["melody", False, "できた！ 次へ", True, None])
        check("⑤ 通しの間、JS のエラーが、1つも出ていない", jeval(ch, "window.__errors"), [])


# ============================================================ ④ やめる・順番を問わない・おしまいを待たずに終える
def scenario_give_up_and_order(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_study(ch, mock, "T3902")
        consent(ch)
        to_ops_intro(ch)
        start_ops(ch)
        # 順番は問わない: 置く → 外す（盤の外）→ 置く 2 → 動かす（空きのマスへ）
        drag_piece_to_slot(ch, "Ⅰ", 0)
        time.sleep(0.3)
        move_board_piece(ch, 0, tray_xy(ch))
        time.sleep(0.3)
        check("④ 外すを、先にやってもよい: 置く 1・外す 1・まだ終わらない（置くが足りない）", [counts(ch), ch.eval("(document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')"), cur_step(ch)], [{"place": 1, "move": 0, "remove": 1}, True, "place"])
        drag_piece_to_slot(ch, "Ⅳ", 3)
        drag_piece_to_slot(ch, "Ⅴ", 4)
        time.sleep(0.3)
        check("④ 置く 3（外した駒は、数に入らない。置いた回数）・いまの手順は「動かす」", [counts(ch)["place"], cur_step(ch), ch.eval("(document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')")], [3, "move", True])
        move_board_piece(ch, 3, slot_xy(ch, 7))
        time.sleep(0.4)
        check("④ 空きのマスへ動かす → 動かす 1・終わり（置く 3・動かす 1・外す 1）", [counts(ch), ch.eval("(document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')")], [{"place": 3, "move": 1, "remove": 1}, False])
        # 「練習をここで終わる」: 1回押すと、確かめる言い方に変わる・時間がたつと、もどる
        mclick(ch, "#btn-build-stop")
        check("④ 「練習をここで終わる」を 1回押す → 「もう一度押すと 練習を終わります」・まだ終わらない", jeval(ch, "[document.querySelector('#btn-build-stop').textContent, document.querySelector('#btn-build-stop').classList.contains('armed'), __app.study.phase]"), ["もう一度押すと 練習を終わります", True, "pre_ops"])
        time.sleep(3.9)
        check("④ 3.5秒たつと、もとの文にもどる（押しまちがえても、終わらない）", jeval(ch, "[document.querySelector('#btn-build-stop').textContent, document.querySelector('#btn-build-stop').classList.contains('armed'), __app.study.phase]"), ["練習をここで終わる", False, "pre_ops"])
        # もう一度、続けて 2回押す → 終わる（complete は 0 = 「できた！」ではなく、やめた）
        mclick(ch, "#btn-build-stop")
        mclick(ch, "#btn-build-stop")
        wait_phase(ch, "pre_prac")
        ops = jeval(ch, "__app.study.state.ops")
        check("④ 「練習をここで終わる」→ 次の段階へ・記録は complete = 0（数は、そのまま記録される）", [ops["complete"], ops["place"], ops["move"], ops["remove"]], [0, 3, 1, 1])
        ok("④ study_ops の行も complete = 0", jeval(ch, "__app.recorder.lines().some((l) => l.e === 'study_ops' && l.complete === 0 && l.place === 3)"))
        check("④ 片づけ: study-blind・練習の帯が、残っていない", jeval(ch, "[document.body.classList.contains('study-blind'), document.querySelector('#melody-roll').classList.contains('bv-ops'), __app.study.ops]"), [False, False, None])


# ============================================================ ⑤ 途中で閉じて開き直す
def scenario_resume(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_study(ch, mock, "T3903")
        consent(ch)
        to_ops_intro(ch)
        start_ops(ch)
        drag_piece_to_slot(ch, "Ⅰ", 0)
        drag_piece_to_slot(ch, "Ⅳ", 1)
        time.sleep(0.4)
        check("⑤ 練習の途中（置く 2）", counts(ch)["place"], 2)
        saved = jeval(ch, "JSON.parse(localStorage.getItem('chordlines.study.flow'))")
        check("⑤ 保存: 段階は pre_ops・練習はまだ（ops = null）", [saved["phase"], saved["ops"]], ["pre_ops", None])
        # 同じリンク（fresh なし）で、開き直す
        ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, "T3903", fresh=False)), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        check("⑤ 開き直すと「前回の続きがあります」・今の段階の名前は「操作の練習」", jeval(ch, "[document.querySelector('.st-h').textContent, document.querySelector('.st-card').textContent.includes('操作の練習')]"), ["前回の続きがあります", True])
        mclick(ch, "#st-continue")
        wait_phase(ch, "pre_ops")
        until(lambda: ch.eval("!!document.querySelector('#st-go')"))
        check("⑤ 続きから: 練習の案内のページから（置いた駒は、もどらない）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.study.ops]"), ["操作の練習", None])
        start_ops(ch)
        check("⑤ 練習は、最初から数える（盤は空き・数は 0）", [counts(ch), jeval(ch, "__app.game.board.every((x) => x === null)")], [{"place": 0, "move": 0, "remove": 0}, True])
        check("⑤ 記録（開き直したあとの記録）: study_resume の行がある・study_ops_start は、やりなおした 1回", jeval(ch, "[__app.recorder.lines().some((l) => l.e === 'study_resume'), __app.recorder.lines().filter((l) => l.e === 'study_ops_start').length]"), [True, 1])
        # 練習を終える → 保存 → 開き直す: 次の段階から（練習は、くり返さない）
        drag_piece_to_slot(ch, "Ⅰ", 0)
        drag_piece_to_slot(ch, "Ⅳ", 1)
        drag_piece_to_slot(ch, "Ⅴ", 2)
        move_board_piece(ch, 0, slot_xy(ch, 5))
        time.sleep(0.3)
        move_board_piece(ch, 5, tray_xy(ch))
        until(lambda: ch.eval("document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'false'"), timeout=6)
        mclick(ch, "#btn-build-done")
        wait_phase(ch, "pre_prac")
        saved = jeval(ch, "JSON.parse(localStorage.getItem('chordlines.study.flow'))")
        check("⑤ 終えたあとの保存: 段階は pre_prac・ops に記録", [saved["phase"], saved["ops"]["complete"], saved["ops"]["place"]], ["pre_prac", 1, 3])
        ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, "T3903", fresh=False)), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        mclick(ch, "#st-continue")
        wait_phase(ch, "pre_prac")
        check("⑤ 練習を終えたあとで開き直すと、メロディの課題の案内から（練習は、くり返さない）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.study.ops]"), ["メロディにコードをつける", None])
        # 練習を足す前の保存（ops がない・段階は 事前テストの前）でも、続けられる
        ch.eval("(() => { const s = JSON.parse(localStorage.getItem('chordlines.study.flow')); delete s.ops; s.phase = 'pre_prac'; localStorage.setItem('chordlines.study.flow', JSON.stringify(s)); })()")
        ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, "T3903", fresh=False)), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        mclick(ch, "#st-continue")
        wait_phase(ch, "pre_prac")
        check("⑤ 練習を足す前の保存（ops なし）でも、続きから始められる（エラーなし・次の課題の案内）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.study.state.ops, window.__errors]"), ["メロディにコードをつける", None, []])
        # 練習の前（bg）の保存からは、練習へ進む
        ch.eval("(() => { const s = JSON.parse(localStorage.getItem('chordlines.study.flow')); s.phase = 'bg'; delete s.ops; localStorage.setItem('chordlines.study.flow', JSON.stringify(s)); })()")
        ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, "T3903", fresh=False)), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        until(lambda: ch.eval("!!document.querySelector('#st-continue')"))
        mclick(ch, "#st-continue")
        wait_phase(ch, "bg")
        check("⑤ 質問（bg）の途中の保存 → 続きは、質問のページ", ch.eval("document.querySelector('.st-h').textContent").startswith("音楽の経験について"), True)


# ============================================================ ⑥ 開発用
def scenario_dev(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_study(ch, mock, "T3904")
        consent(ch)
        ch.eval("__app.study.devFill()")
        check("⑥ 「全部うめる」のあと: state.ops に、デモの記録が入る", jeval(ch, "[__app.study.state.ops.complete, __app.study.state.ops.place]"), [1, 5])
        ch.eval("__app.study.devJump('pre_ops')")
        wait_phase(ch, "pre_ops")
        until(lambda: ch.eval("!!document.querySelector('#st-go')"))
        check("⑥ 開発用に 練習へ移ると、練習を飛ばさない（記録を消して、案内のページから）", jeval(ch, "[document.querySelector('.st-h').textContent, __app.study.state.ops]"), ["操作の練習", None])
        ok("⑥ 開発用の段階の一覧に、pre_ops（操作の練習）がある・順番は bg の次", ch.eval("(async () => { const m = await import('/js/game/study/flow.js'); return m.PHASES.indexOf('pre_ops') === m.PHASES.indexOf('bg') + 1; })()"))


# ============================================================ ⑦ スマホ（指）
def layout_ok(ch, label, tight=False):
    r = jeval(ch, """(() => {
      const q = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.top), Math.round(b.bottom)]; };
      const de = document.documentElement;
      return { w: innerWidth, h: innerHeight, ovx: de.scrollWidth - innerWidth, done: q('#btn-build-done'), stop: q('#btn-build-stop'), note: q('#bv-note'), noteShown: getComputedStyle(document.querySelector('#bv-note')).display !== 'none',
               steps: [...document.querySelectorAll('#melody-roll .bv-step')].map((e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), Math.round(b.top), Math.round(b.bottom)]; }), tray: q('#tray-wrap'), band: q('#melody-roll') };
    })()""")
    inside = lambda a: a is not None and a[0] >= -1 and a[1] <= r["w"] + 1 and a[2] >= -1 and a[3] <= r["h"] + 1  # noqa: E731
    ok("⑦ %s: 横にはみ出さない" % label, r["ovx"] <= 1, str(r))
    ok("⑦ %s: 「できた！ 次へ」・「練習をここで終わる」が、画面の中にある" % label, inside(r["done"]) and inside(r["stop"]), str(r))
    ok("⑦ %s: 3つの手順の札・説明が、画面の中にある（説明は、かくれていない）" % label, all(inside(s) for s in r["steps"]) and inside(r["note"]) and r["noteShown"], str(r))
    ok("⑦ %s: 練習の帯が、下の駒の一覧にかぶらない" % label, r["band"] is not None and r["tray"] is not None and r["band"][3] <= r["tray"][2] + 1, str(r))
    bh = ch.eval("(() => { const b = document.querySelector('#btn-build-done').getBoundingClientRect(); return Math.round(b.height); })()")
    ok("⑦ %s: ボタンの高さ（指で押せる大きさ %dpx 以上）" % (label, 28 if tight else 34), bh >= (28 if tight else 34), str(bh))
    return r


def phone_ops(ch, label, tight=False, size=None):
    consent(ch, tap=True)
    to_ops_intro(ch)
    ok("⑦ %s: 案内のページ: 「練習を始める ▶」が、画面の中にある・押せる" % label, inside_view(ch, "#st-go"))
    ok("⑦ %s: 案内のページ: 横にはみ出さない" % label, ch.eval("document.documentElement.scrollWidth - innerWidth") <= 1)
    start_ops(ch, tap=True)
    layout_ok(ch, label + " 練習の画面", tight)
    # 指で: 駒をタップして選び、盤のマスをタップして置く（3つ）
    for k, n in enumerate(["Ⅰ", "Ⅳ", "Ⅴ"]):
        ttap(ch, '.pc[data-id="%d"]' % pid_of(ch, n))
        x, y = slot_xy(ch, k)
        ch.tap(x, y)
        time.sleep(0.3)
    check("⑦ %s: 指で、駒をタップして選び、盤をタップして置く → 置く 3" % label, [counts(ch)["place"], jeval(ch, "__app.game.board.slice(0, 3).every((x) => x !== null)")], [3, True])
    check("⑦ %s: いまの手順は「動かす」・説明が変わる" % label, [cur_step(ch), ch.eval("document.querySelector('#bv-note').textContent")], ["move", "置いた駒を別のマスへドラッグします。"])
    x0, y0 = slot_xy(ch, 0)
    x1, y1 = slot_xy(ch, 5)
    ch.touch_drag(x0, y0, x1, y1)
    time.sleep(0.4)
    check("⑦ %s: 指で、駒を別の空きマスへドラッグ → 動かす 1" % label, [counts(ch)["move"], jeval(ch, "[__app.game.board[0], __app.game.board[5] === __app.table.byName('Ⅰ').id]")], [1, [None, True]])
    x0, y0 = slot_xy(ch, 5)
    tx, ty = tray_xy(ch)
    ch.touch_drag(x0, y0, tx, ty)
    time.sleep(0.4)
    check("⑦ %s: 指で、駒を盤の外（下の駒の一覧）へドラッグして離す → 外す 1・終わり" % label, [counts(ch)["remove"], jeval(ch, "__app.game.board[5]"), ch.eval("(document.querySelector('#btn-build-done').getAttribute('aria-disabled') === 'true')")], [1, None, False])
    ok("⑦ %s: 横の動きでトレイが動いても、練習の数は、おかしくならない（置く 3・動かす 1・外す 1）" % label, counts(ch) == {"place": 3, "move": 1, "remove": 1}, str(counts(ch)))
    layout_ok(ch, label + " 練習の画面（3つできたあと）", tight)
    ttap(ch, "#btn-build-done")
    wait_phase(ch, "pre_prac")
    check("⑦ %s: 指で「できた！ 次へ」→ 次の段階・記録（できた）" % label, jeval(ch, "[__app.study.state.ops.complete, __app.study.state.ops.place, __app.study.state.ops.move, __app.study.state.ops.remove]"), [1, 3, 1, 1])
    check("⑦ %s: JS のエラーが、出ていない" % label, jeval(ch, "window.__errors"), [])


def scenario_phones(mock):
    sizes = [
        ("縦 390×844", dict(width=390, height=844, mobile=True, dpr=2, touch=True, ua=UA), False),
        ("縦 375×667", dict(width=375, height=667, mobile=True, dpr=2, touch=True, ua=UA), False),
        ("縦長 317×516（高さ 520px 以下）", dict(width=317, height=516, mobile=True, dpr=2, touch=True, ua=UA), True),
        ("横 844×390", dict(width=844, height=390, mobile=True, dpr=2, touch=True, ua=UA), True),
        ("横 667×375", dict(width=667, height=375, mobile=True, dpr=2, touch=True, ua=UA), True),
    ]
    for k, (label, kw, tight) in enumerate(sizes):
        with ChromeSession(**kw) as ch:
            open_study(ch, mock, "T39%02d" % (10 + k))
            phone_ops(ch, label, tight)


# ============================================================ ⑧ 同意の流れの帯・本番
def scenario_consent_flow(mock):
    with ChromeSession(width=1280, height=800) as ch:
        open_study(ch, mock, "T3920", dev=False)
        rows = jeval(ch, "[...document.querySelectorAll('.st-flow li')].map((l) => l.textContent)")
        check("⑧ 同意の画面の流れの表: 7段・1つ目は「はじめに」= アンケートと駒の操作の練習（約5分。上の進み具合と同じ名前）", [len(rows), "はじめに" in rows[0] and "約5分" in rows[0] and "アンケート" in rows[0] and "操作の練習" in rows[0]], [7, True])
        mins = [int(r.split("約")[1].split("分")[0]) for r in rows]
        ok("⑧ 流れの帯の時間の合計は、1時間半〜2時間（見出しと同じ）", 90 <= sum(mins) <= 120 and "1時間半〜2時間" in ch.eval("document.querySelector('.st-h3').textContent"), "%s %s" % (mins, ch.eval("document.querySelector('.st-h3').textContent")))
    with ChromeSession(width=1280, height=800) as ch:
        ch.open("http://127.0.0.1:%d/index.html?%s" % (PORT, study_url(mock, "T3921", mode="main", dev=True)), auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60)
        consent(ch)
        mclick(ch, "#st-sound")
        mclick(ch, "#st-next")
        wait_phase(ch, "bg")
        ch.eval("__app.study.devJump('bg')")
        for _ in range(2):
            until(lambda: ch.eval("!!document.querySelector('.st-q')"))
            # 質問に、そのまま答えて、進む（ラジオ・チェックは 2番目。文は、空）
            qs = jeval(ch, "[...document.querySelectorAll('.st-q')].map((q) => [q.dataset.q, q.className])")
            for q, cls in qs:
                if "t-text" in cls:
                    continue
                sel = ".st-q[data-q=\"%s\"] .st-pt:nth-child(3)" % q if "t-likert" in cls else ".st-q[data-q=\"%s\"] label:nth-of-type(2)" % q
                mclick(ch, sel)
            mclick(ch, "#st-submit")
            time.sleep(0.3)
        wait_phase(ch, "pre_ops")
        check("⑧ 本番（?study=main）も、質問のあとは、操作の練習", [phase(ch), ch.eval("document.querySelector('.st-h').textContent")], ["pre_ops", "操作の練習"])


if __name__ == "__main__":
    if not chrome_available():
        print("Chrome がないので、省略")
        sys.exit(0)
    srv, PORT = serve()
    mock = MockFirebase(secret="R39")
    mock.rules = lambda path, old, new: rec_cloud.rule_allows(path, old, new, KEY)
    try:
        for fn in (scenario_pc, scenario_give_up_and_order, scenario_resume, scenario_dev, scenario_consent_flow, scenario_phones):
            try:
                fn(mock)
            except Exception as e:  # noqa: BLE001
                import traceback
                traceback.print_exc()
                fails += 1
                checks += 1
                print("FAIL %s: 例外 %r" % (fn.__name__, e))
    finally:
        mock.stop()
    print("test_round39_ui: checks=%d fails=%d" % (checks, fails))
    sys.exit(1 if fails else 0)
