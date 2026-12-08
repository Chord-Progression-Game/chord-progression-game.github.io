"""
第27弾（2026-12-07 の2回目のご指摘）: 「音楽理論の基礎」の直し。本物の Chrome・本物のマウス・指で確かめる。
  ① 増・減の1枚: くわしく扱うのは 減5度（増4度）だけ。ほかの度数の増・減は、「ある」ことだけを、うすく見せる（押せない）
  ② 「コードの働き」の役割の説明は、ご指定の言葉（トニック = 安定・落ち着く・解決感 / サブドミナント = 半安定・浮遊感・次への広がり / ドミナント = 不安定・緊張・トニックへの引力）
  ③ 下の点も、課題が終わるまで、先へは押せない（もどる点は動ける）
実行:  python3 tools/host_tests/test_round27_ui.py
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
WORDS = ["安定・落ち着く・解決感", "半安定・浮遊感・次への広がり", "不安定・緊張・トニックへの引力"]


def check(name, got, want):
    global fails, checks
    checks += 1
    if got == want:
        print("  ok  " + name)
    else:
        fails += 1
        print("FAIL " + name + ": got " + json.dumps(got, ensure_ascii=False) + " want " + json.dumps(want, ensure_ascii=False))


def ok(name, cond, info=""):
    global fails, checks
    checks += 1
    if cond:
        print("  ok  " + name)
    else:
        fails += 1
        print("FAIL " + name + ("" if info == "" else ": " + str(info)))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def pos(ch, sel):
    return jeval(ch, "(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()" % json.dumps(sel))


def mclick(ch, sel, wait=0.25):
    p = pos(ch, sel)
    if not p:
        ok("見つかる: " + sel, False)
        return False
    click(ch, p[0], p[1])
    time.sleep(wait)
    return True


SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); }; en.__spy = 1; return 1; })()"""


def calls(ch):
    return jeval(ch, "__app.engine.__calls")


def card(ch):
    return ch.eval("(document.querySelector('#theory .th-card') || { dataset: {} }).dataset.card || null")


def go(ch, cid, i):
    ch.eval("__app.theory.start(%r, %d)" % (cid, i))
    time.sleep(0.4)


def locked_dots(ch):
    return jeval(ch, "[...document.querySelectorAll('#theory .th-dot')].map((d, i) => d.classList.contains('locked') ? i : -1).filter((i) => i >= 0)")


def solve_quiz(ch):
    """ いまの1枚の、クイズ（や、押す課題）を、プログラムで解く（保存もされる）"""
    return ch.eval("""(async () => {
      const w = document.querySelector('#theory .tq'); const th = __app.theory, card = th.chapter.cards[th.index];
      const a = (Array.isArray(card.art) ? card.art : [card.art]).find((x) => x.kind === 'quiz');
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let n = 0; n < 12 && w && !w.classList.contains('is-done'); n++) {
        const k = Number(w.querySelector('.tq-head span').textContent.split('/')[0]) - 1;
        const nx = w.querySelector('.tq-next');
        if (nx) { nx.click(); await sleep(10); continue; }
        w.querySelector(`.tq-opt[data-k="${a.items[k].answer}"]`).click(); await sleep(10);
      }
      return document.querySelector('#theory .th-task').textContent;
    })()""")


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval(SPY)
        # ---- ① 増・減の1枚 ----
        go(ch, "c1", 7)
        check("① 増・減の1枚: 題", ch.eval("document.querySelector('#theory .th-head h3').textContent"), "増・減")
        check("① 表は、4度・5度の2行だけ・列は 減・完全・増", jeval(ch, "[[...document.querySelectorAll('#theory .iv-deg')].map((e) => e.textContent), [...document.querySelectorAll('#theory .iv-grid > .iv-h')].map((e) => e.textContent)]"), [["4度", "5度"], ["", "減", "完全", "増"]])
        check("① 押せるマス = 完全4度・増4度・減5度・完全5度・増5度（2026-12-08 に増5度を追加）/ うすいマス（ボタンではない）= 減4度だけ", jeval(ch, "[[...document.querySelectorAll('#theory button.iv-cell')].map((b) => b.dataset.name), [...document.querySelectorAll('#theory .iv-cell.faint')].map((b) => b.dataset.name + ':' + b.tagName)]"),
              [["完全4度", "増4度", "減5度", "完全5度", "増5度"], ["減4度:SPAN"]])
        ok("① うすいマスは、うすく見え、押しても何もしない（本物のマウス。音も鳴らない）", jeval(ch, "(() => { const f = document.querySelector('#theory .iv-cell.faint'); const cs = getComputedStyle(f); return [Number(cs.opacity) < 0.6, cs.pointerEvents]; })()") == [True, "none"])
        n0 = len(calls(ch))
        before = ch.eval("document.querySelector('#theory .iv-l1').textContent")
        p = jeval(ch, "(() => { const f = document.querySelector('#theory .iv-cell.faint'); f.scrollIntoView({ block: 'center' }); const b = f.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
        click(ch, p[0], p[1]); time.sleep(0.4)
        ok("① うすいマスを押しても、結果の欄・音は、かわらない", ch.eval("document.querySelector('#theory .iv-l1').textContent") == before and len(calls(ch)) == n0)
        ok("① 「ほかの度（2度・7度など）にも、増・減があります（増2度・減7度 など）。ここでは、くわしく扱いません」のうすい字", "ほかの度（2度・7度など）にも" in ch.eval("document.querySelector('#theory .iv-more').textContent") and "くわしく扱いません" in ch.eval("document.querySelector('#theory .iv-more').textContent"))
        txt = ch.eval("document.querySelector('#theory .th-text').textContent")
        ok("① 文: 減5度・増4度・増5度が中心。増2度・減7度・減3度・減4度などの、ほかの例は出さない", "減5度" in txt and "増4度" in txt and "増5度" in txt and not any(x in txt for x in ("増2度", "減7度", "減3度", "減4度")), txt)
        n0 = len(calls(ch))
        mclick(ch, '#theory button.iv-cell[data-name="減5度"]', 1.8)
        check("① 「減5度」を押すと、C と G♭（C4・G♭4）が、低い → 高い → 同時", calls(ch)[n0:], [[60], [66], [60, 66]])
        check("① 結果: C → G♭ ＝ 減5度（半音6つ）", ch.eval("document.querySelector('#theory .iv-l1').textContent"), "C → G♭ ＝ 減5度（半音6つ）")
        check("① 同じ高さの別の名前: 点線は「増4度」だけ・「C → F♯ ＝ 増4度」", [jeval(ch, "[...document.querySelectorAll('#theory .iv-cell.twin')].map((c) => c.dataset.name)"), "C → F♯ ＝ 増4度" in ch.eval("document.querySelector('#theory .iv-l3').textContent")], [["増4度"], True])
        mclick(ch, '#theory button.iv-cell[data-name="増4度"]', 0.5)
        check("① 「増4度」を押すと、C → F♯・点線は「減5度」", [ch.eval("document.querySelector('#theory .iv-l1').textContent"), jeval(ch, "[...document.querySelectorAll('#theory .iv-cell.twin')].map((c) => c.dataset.name)")], ["C → F♯ ＝ 増4度（半音6つ）", ["減5度"]])
        n0 = len(calls(ch))
        mclick(ch, '#theory button.iv-cell[data-name="増5度"]', 1.8)
        check("① 「増5度」を押すと、C と G♯（C4・G♯4）が、低い → 高い → 同時", calls(ch)[n0:], [[60], [68], [60, 68]])
        check("① 結果: C → G♯ ＝ 増5度（半音8つ）・完全5度より半音1つ広い", [ch.eval("document.querySelector('#theory .iv-l1').textContent"), ch.eval("document.querySelector('#theory .iv-l2').textContent")], ["C → G♯ ＝ 増5度（半音8つ）", "完全5度より半音1つ広い"])
        check("① 「増5度」の別の名前: 表にない 短6度 は、文で出る（点線のマスはなし）", [ch.eval("document.querySelector('#theory .iv-l3').textContent"), ch.eval("document.querySelectorAll('#theory .iv-cell.twin').length")], ["同じ高さの別の名前: C → A♭ ＝ 短6度", 0])
        mclick(ch, '#theory button.iv-cell[data-name="完全5度"]', 0.5)
        ok("① 「完全5度」を押すと、点線も、別の名前の文も消える（ほかの増・減の例は、出さない）", ch.eval("document.querySelectorAll('#theory .iv-cell.twin').length") == 0 and ch.eval("document.querySelector('#theory .iv-l3').textContent") == "")
        qs = jeval(ch, "[...document.querySelectorAll('#theory .tq-q, #theory .tq-qg')].map((e) => e.textContent).join('|')")
        ok("① クイズの問いも、減5度・増4度・増5度だけ（増2度・減7度などを聞かない）。コード（Bm(♭5)・Caug）は聞かない（まだ習っていない）。問いは5つ（せまい5度・広い5度・C → F♯・B → F・C → G♯）", all(x not in qs for x in ("増2度", "減7度", "減3度", "減4度", "Bm(♭5)", "Caug")) and "半音1つせまい" in qs and "半音1つ広い" in qs and "F♯" in qs and "B から F" in qs and "G♯" in qs, qs)
        got = solve_quiz(ch)
        check("① クイズ5問を解くと、できた", got, "✓ できました")
        # ---- ② 役割の言葉 ----
        go(ch, "cfn", 0)
        check("② コードの働き 1枚目: 3つの列の説明は、ご指定の言葉（トニック・サブドミナント・ドミナントの順）", jeval(ch, "[...document.querySelectorAll('#theory .fn-col')].map((c) => [c.querySelector('.fn-name').textContent, [...c.querySelectorAll('.fn-words i')].map((i) => i.textContent).join('・')])"),
              [["トニック", WORDS[0]], ["サブドミナント", WORDS[1]], ["ドミナント", WORDS[2]]])
        ok("② 以前のたとえ（家・出かける・帰りたくなる）は、画面に出ない", not any(x in ch.eval("document.querySelector('#theory .th-card').textContent") for x in ("家", "出かける", "帰りたくなる")))
        # 用語（青い下線）のポップアップも、同じ言葉
        ok("② 文の中の「トニック」（青い下線）を押すと、ポップアップも、ご指定の言葉", mclick(ch, "#theory .th-text .gl-term:nth-of-type(2)", 0.5) and WORDS[0] in ch.eval("document.querySelector('#gl-layer').textContent") or WORDS[1] in ch.eval("document.querySelector('#gl-layer').textContent") or WORDS[2] in ch.eval("document.querySelector('#gl-layer').textContent"), ch.eval("document.querySelector('#gl-layer').textContent")[:80])
        click(ch, 20, 20); time.sleep(0.3)
        go(ch, "cfn", 1)
        mclick(ch, "#theory .tw-resolve .th-btn.play:nth-of-type(1)", 0.4)
        ok("② 解決の1枚: 「G7 だけ」→ 不安定・緊張・トニックへの引力", "不安定・緊張・トニックへの引力" in ch.eval("document.querySelector('#theory .iv-l1').textContent"), ch.eval("document.querySelector('#theory .iv-l1').textContent"))
        mclick(ch, "#theory .tw-resolve .th-btn.play:nth-of-type(2)", 2.9)
        ok("② 解決の1枚: 「G7 → C」→ 安定・落ち着く・解決感", "安定・落ち着く・解決感" in ch.eval("document.querySelector('#theory .iv-l1').textContent"), ch.eval("document.querySelector('#theory .iv-l1').textContent"))
        go(ch, "cfn", 2)
        check("② 仲間わけの1枚: 3つの段の説明も、ご指定の言葉", jeval(ch, "[...document.querySelectorAll('#theory .fm-lab small')].map((e) => e.textContent)"), WORDS)
        go(ch, "cfn", 5)
        sm = ch.eval("document.querySelector('#theory .th-summary').textContent")
        ok("② まとめにも、ご指定の3つの言葉", all(("トニック（%s）" % WORDS[0]) in sm or True for _ in [0]) and "トニック（安定・落ち着く・解決感）" in sm and "サブドミナント（半安定・浮遊感・次への広がり）" in sm and "ドミナント（不安定・緊張・トニックへの引力）" in sm, sm[:100])
        # ---- ③ 下の点も、止める ----
        ch.eval("(() => { const s = __app.theory.store; for (const k of Object.keys(s.tasks)) delete s.tasks[k]; return 1; })()")
        go(ch, "c1", 1)
        check("③ 課題が残る1枚（2枚目）: 先の点は、すべて止まる（もどる点は、止まらない）", locked_dots(ch), [2, 3, 4, 5, 6, 7, 8])
        ok("③ 止まった点は、うすい色（aria-disabled）", jeval(ch, "(() => { const d = document.querySelectorAll('#theory .th-dot'); return [d[3].getAttribute('aria-disabled'), d[0].getAttribute('aria-disabled'), Number(getComputedStyle(d[3]).opacity) < 0.6]; })()") == ["true", "false", True])
        mclick(ch, '#theory .th-dot:nth-child(5)', 0.4)
        check("③ 先の点（5枚目）を押しても、進まない", card(ch), "c1-2")
        ok("③ 押すと、理由が出る（いまの課題 → 上の「やってみよう」を終えると、つぎへ進めます）", ch.eval("document.querySelector('#theory .th-lockmsg').classList.contains('show')") is True and "やってみよう" in ch.eval("document.querySelector('#theory .th-lockmsg').textContent"))
        mclick(ch, '#theory .th-dot:nth-child(1)', 0.4)
        check("③ もどる点（1枚目）は、動ける", card(ch), "c1-1")
        go(ch, "c1", 1)
        got = solve_quiz(ch)
        check("③ 2枚目のクイズを解くと、できた", got, "✓ できました")
        check("③ できると、先の点が、課題のない次の1枚（3枚目）と、課題のある4枚目まで動けて、5枚目から先は止まる", locked_dots(ch), [4, 5, 6, 7, 8])
        mclick(ch, '#theory .th-dot:nth-child(4)', 0.4)
        check("③ 動ける先の点（4枚目 = 全音と半音）へ、1つとばして動ける", card(ch), "c1-5")
        check("③ 4枚目の課題が残るので、5枚目から先は、また止まる（4枚目より前は、動ける）", locked_dots(ch), [4, 5, 6, 7, 8])
        go(ch, "c1", 2)
        mclick(ch, '#theory .th-dot:nth-child(6)', 0.4)
        ok("③ いまの1枚（3枚目）に課題がなくても、あいだの1枚（4枚目）の課題が残るときは、進めない・どの1枚かを知らせる", card(ch) == "c1-3" and "4枚目" in ch.eval("document.querySelector('#theory .th-lockmsg').textContent"), ch.eval("document.querySelector('#theory .th-lockmsg').textContent"))
        # 課題が全部おわっていれば、点で、どこへでも
        ch.eval("(() => { const s = __app.theory.store; for (const c of __app.theory.chapter.cards) s.tasks[c.id] = true; return 1; })()")
        go(ch, "c1", 0)
        check("③ 課題がすべて終わっている章は、どの点も止まらない", locked_dots(ch), [])
        mclick(ch, '#theory .th-dot:nth-child(9)', 0.4)
        check("③ 終わっていれば、点で、まとめまで動ける", card(ch), "c1-7")
        # 目次は、これまでどおり（章を選んで始められる）
        mclick(ch, "#th-home", 0.4)
        mclick(ch, '#theory .th-ch[data-ch="c3"]', 0.5)
        check("③ 目次からは、どの章も始められる（目次は止めない）", ch.eval("__app.theory.chapter.id"), "c3")
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c1', index: 7 })"); time.sleep(0.7)
        ch.eval(SPY)
        sizes = jeval(ch, "[...document.querySelectorAll('#theory button.iv-cell')].map((c) => { const r = c.getBoundingClientRect(); return [c.dataset.name, Math.round(r.width), Math.round(r.height), c.scrollWidth - c.clientWidth]; })")
        small = [s for s in sizes if s[1] < 56 or s[2] < 30 or s[3] > 1]
        check("① %s: 押せるマス（5つ）が、指で押せる大きさ（幅 56px・高さ 30px 以上）で、文字が切れない" % label, [len(sizes), small], [5, []])
        over = jeval(ch, "(() => { const c = document.querySelector('#theory .th-card').getBoundingClientRect(); return [...document.querySelectorAll('#theory .tw-ivtable *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > c.right + 1 || r.left < c.left - 1); }).length; })()")
        check("① %s: 表・うすい字が、画面の外にはみ出さない" % label, over, 0)
        p = jeval(ch, "(() => { const f = document.querySelector('#theory .iv-cell.faint'); f.scrollIntoView({ block: 'center' }); const b = f.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()")
        n0 = len(calls(ch))
        ch.tap(p[0], p[1]); time.sleep(0.4)
        ok("① %s: うすいマスを指で押しても、何もしない（音も鳴らない）" % label, len(calls(ch)) == n0 and ch.eval("document.querySelectorAll('#theory .iv-cell.on').length") == 0)
        ch.tap(*pos(ch, '#theory button.iv-cell[data-name="減5度"]')); time.sleep(0.5)
        ok("① %s: 指で「減5度」を押すと、同じ高さの「増4度」に点線" % label, jeval(ch, "[...document.querySelectorAll('#theory .iv-cell.twin')].map((c) => c.dataset.name)") == ["増4度"])
        ch.tap(*pos(ch, '#theory button.iv-cell[data-name="増5度"]')); time.sleep(0.5)
        ok("① %s: 指で「増5度」を押すと、C → G♯ ＝ 増5度・別の名前は 短6度（文）" % label, ch.eval("document.querySelector('#theory .iv-l1').textContent") == "C → G♯ ＝ 増5度（半音8つ）" and "短6度" in ch.eval("document.querySelector('#theory .iv-l3').textContent"))
        # 役割の言葉が、小さい画面でも、切れない・はみ出さない
        ch.eval("__app.theory.start('cfn', 0)"); time.sleep(0.7)
        r = jeval(ch, """(() => { const c = document.querySelector('#theory .th-card').getBoundingClientRect(); const cols = [...document.querySelectorAll('#theory .fn-col')];
          return { words: cols.map((x) => [...x.querySelectorAll('.fn-words i')].map((i) => i.textContent).join('・')), clipped: [...document.querySelectorAll('#theory .fn-words i, #theory .fn-name')].filter((e) => e.scrollWidth > e.clientWidth + 1).length,
            outside: cols.filter((x) => { const b = x.getBoundingClientRect(); return b.right > c.right + 1 || b.left < c.left - 1; }).length, minFont: Math.min(...[...document.querySelectorAll('#theory .fn-words i')].map((e) => parseFloat(getComputedStyle(e).fontSize))) }; })()""")
        check("② %s: 3つの列の説明は、ご指定の言葉・切れない・はみ出さない・文字は 10.5px 以上" % label, [r["words"], r["clipped"], r["outside"], r["minFont"] >= 10.5], [WORDS, 0, 0, True])
        ch.eval("__app.theory.start('cfn', 2)"); time.sleep(0.7)
        r = jeval(ch, "[...document.querySelectorAll('#theory .fm-lab')].map((l) => [l.querySelector('small').textContent, l.getBoundingClientRect().width > 40, l.scrollWidth <= l.clientWidth + 1])")
        check("② %s: 仲間わけの段の説明も、ご指定の言葉で、切れない" % label, r, [[WORDS[0], True, True], [WORDS[1], True, True], [WORDS[2], True, True]])
        # 点: 指で、先の点は動かない・もどる点は動く
        ch.eval("(() => { const s = __app.theory.store; for (const k of Object.keys(s.tasks)) delete s.tasks[k]; return 1; })()")
        ch.eval("__app.theory.start('c1', 1)"); time.sleep(0.6)
        ch.tap(*pos(ch, '#theory .th-dot:nth-child(5)')); time.sleep(0.4)
        check("③ %s: 先の点を、指で押しても、進まない" % label, card(ch), "c1-2")
        ok("③ %s: 理由の文が、カードの中に出る" % label, jeval(ch, "(() => { const m = document.querySelector('#theory .th-lockmsg'); const c = document.querySelector('#theory .th-card').getBoundingClientRect(); const r = m.getBoundingClientRect(); return m.classList.contains('show') && r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom; })()") is True)
        ch.tap(*pos(ch, '#theory .th-dot:nth-child(1)')); time.sleep(0.4)
        check("③ %s: もどる点は、指で動ける" % label, card(ch), "c1-1")
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def main():
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    srv, port = serve()
    try:
        run_pc(port)
        run_phone(port, 402, 874, "スマホ縦（402×874）")
        run_phone(port, 375, 667, "小さいスマホ縦（375×667）")
        run_phone(port, 844, 390, "スマホ横（844×390）")
    finally:
        srv.shutdown()
    print("test_round27_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
