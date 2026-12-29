#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
第44弾（2026-12-29）: 改行・情報量・調査の外のステージの直し。本物の Chrome・本物のマウス・指で確かめる。
  ⓪ ファイルの検査（Chrome なし）: 左だけ・上だけの色つきの太い線がない・古い iPhone で読めない書き方（後ろ読みの正規表現）がない・BudouX のライセンス
  ① 改行（iPhone の Safari と同じやり方 = ?phrases=1）: 理論の基礎・説明のスライド・使い方の全部のページで、言葉の途中・助詞の前・記号の前で折れない
     （ご指摘の写真: 「全音と半音」の題が「全音／と半音」に折れていた）。文字そのものは変わらない（記録・読み上げに、目印の文字が入らない）
  ② 情報量: 用語の青い下線は、1枚の中で、同じ言葉は最初の1回だけ・1枚に多すぎない
  ③ 下の駒の列（指）: 全部見えているときは、横へ引いても駒が持ち上がる。フリープレイ（全部は見えない）では、横になぞると列が動く。チュートリアルから移った直後も
  ④ 盤の上の技の札が、ヒントの候補の札に、かからない（1番を空けて置いたときも）
  ⑤ 調査の案内のページが、iPhone の1画面に入る（下まで送らなくても「始める」が見える）
  ⑥ 最初のステージ（t00）の結果に、得点が出ない（技の判定をしないステージ）・使い方の「駒を置く」の図の、飛んでいく駒の場所
  ⑥ パソコンの上のバー: 目標の文が長いステージでも、ボタン（MENU・ヒント ON など）が2行に折れない・スライドと調査の見本の盤で、駒の名前が板からはみ出さない
  ⑥ 調査の終わりの画面: 記録を送れなかったときは「ファイルを保存する」が出て、押すと、もう一度保存できる
  ⑦ QR コードの道具（rec_qr.py）: 参加者ごとの1冊（1人1枚の PDF）が、読み取ると、リンクと一致する（macOS だけ）
実行:  python3 tools/host_tests/test_round44_ui.py [static lines tray labels study misc qr]
"""
import glob
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, center, click, slot_xy, settle  # noqa: E402

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1"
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
        print("FAIL %s %s" % (name, str(info)[:900]))


def jeval(ch, expr):
    return json.loads(ch.eval("JSON.stringify(%s)" % expr))


def until(fn, timeout=15.0):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    return False


def phone(w=402, h=654):
    return ChromeSession(width=w, height=h, dpr=2, mobile=True, touch=True, ua=UA)


def open_page(ch, query="", state="title"):
    ch.open("http://127.0.0.1:%d/index.html?fresh=1%s" % (PORT, query))
    ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
    ch.eval("__app.begin(false).then(() => true)")
    ch.wait_for("__app.state === %r" % state, timeout=60)
    time.sleep(0.4)


# ---------------------------------------------------------------- ⓪ ファイルの検査
def scenario_static():
    bad = []
    for p in sorted(glob.glob(os.path.join(ROOT, "game", "css", "*.css"))):
        s = re.sub(r"/\*.*?\*/", "", io.open(p, encoding="utf-8").read(), flags=re.S)
        bad += [(os.path.basename(p), m.group(0)) for m in re.finditer(r"border-(?:top|left)(?:-width)?:\s*(?:[2-9]|\d\d)px\s+solid[^;}]*", s) if "transparent" not in m.group(0)]
    check("⓪ 左だけ・上だけの色つきの太い線がない", bad, [])
    look = []
    for p in glob.glob(os.path.join(ROOT, "game", "js", "**", "*.js"), recursive=True) + glob.glob(os.path.join(ROOT, "game", "vendor", "budoux", "*.js")):
        if "(?<=" in io.open(p, encoding="utf-8").read() or "(?<!" in io.open(p, encoding="utf-8").read():
            look.append(os.path.relpath(p, ROOT))
    check("⓪ 後ろ読みの正規表現がない（古い iPhone で、ファイルごと読めなくなる）", look, [])
    lic = io.open(os.path.join(ROOT, "game", "vendor", "budoux", "LICENSE"), encoding="utf-8").read()
    ok("⓪ BudouX のライセンス（Apache 2.0）が、いっしょに入っている・クレジットに書いてある", "Apache License" in lic and "BudouX" in io.open(os.path.join(ROOT, "game", "audio", "CREDITS.md"), encoding="utf-8").read())


# ---------------------------------------------------------------- ① 改行・② 情報量
# 見えている文の、折れた所を全部調べる: 折れた所の前後 6文字・折ってよい所だったか（目印・空白・「、。」の後ろ）
LINES = r"""((sel) => {
  const seen = new Set(), out = { n: 0, bad: [], head: [], tail: [] };
  const inl = (e) => { const d = getComputedStyle(e).display; return d === 'inline' || d === 'contents'; };
  const shown = (e) => { for (let x = e; x && x.nodeType === 1; x = x.parentElement) { const c = getComputedStyle(x); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false; } return true; };
  const rg = document.createRange();
  const block = (b) => {
    if (seen.has(b) || ['SCRIPT', 'STYLE', 'SVG', 'CANVAS', 'TEXTAREA', 'INPUT'].includes(b.tagName.toUpperCase())) return; seen.add(b);
    const runs = []; let cur = [];
    const end = () => { if (cur.length) runs.push(cur); cur = []; };
    const walk = (e) => { for (const n of e.childNodes) { if (n.nodeType === 3) cur.push(n); else if (n.nodeType === 1) { if (n.tagName === 'BR') end(); else if (inl(n)) walk(n); else { end(); block(n); } } } };
    walk(b); end();
    if (!/[ぁ-んァ-ヶ一-龠]/.test(b.textContent) || !shown(b) || b.closest('[aria-hidden=true]')) return;
    for (const run of runs) {
      let last = null, y = null, x = 0, free = false, text = '';
      for (const n of run) for (let i = 0; i < n.data.length; i++) {
        const c = n.data[i];
        if (/[\u200b\ufeff]/.test(c)) { if (c === '\u200b') free = true; continue; }
        if (/[ \n]/.test(c)) { free = true; text += ' '; continue; }
        rg.setStart(n, i); rg.setEnd(n, i + 1); const q = rg.getClientRects(); if (!q.length) continue; const z = q[q.length - 1];
        if (y !== null && z.top - y > z.height * 0.6 && z.left < x) {
          out.n++; const at = text.slice(-6) + '｜' + c + n.data.slice(i + 1, i + 6).replace(/[\u200b\ufeff]/g, '');
          if (!free && !/[、。」』）・\u3000]/.test(last) && c !== '（') out.bad.push(at);          // 「・」の後ろ・かっこの前でも、折ってよい
          if (/[、。，．）」』】・：；！？…‥ー〜％ぁぃぅぇぉっゃゅょァィゥェォッャュョ＝→]/.test(c)) out.head.push(at);
          if (/[（「『【]/.test(last)) out.tail.push(at);
        }
        y = z.top; x = z.right; last = c; text += c; free = false;
      }
    }
  };
  for (const r of document.querySelectorAll(sel)) if (shown(r)) block(r);
  return out; })(%s)"""
TERMS = "[...document.querySelectorAll('%s .gl-term')].filter((e) => !e.closest('[aria-hidden=true]')).map((e) => e.textContent.replace(/[\\u200b\\ufeff]/g, ''))"


def scan(ch, sel, tot, where):
    r = jeval(ch, LINES % json.dumps(sel))
    tot["n"] += r["n"]
    for k in ("bad", "head", "tail"):
        tot[k] += ["%s %s" % (where, x) for x in r[k]]
    t = jeval(ch, TERMS % sel)
    tot["pages"] += 1
    tot["terms"].append(len(t))
    if len(set(t)) != len(t):
        tot["twice"].append((where, sorted(x for x in set(t) if t.count(x) > 1)))


def report(name, tot, most):
    ok("① %s: 折れた所が見つかる（調べた行の切れ目 %d・%dページ）" % (name, tot["n"], tot["pages"]), tot["n"] > 20)
    check("① %s: 言葉の途中・助詞の前で折れない（折れるのは、文節のさかい目だけ）" % name, tot["bad"][:6], [])
    check("① %s: 行の頭に、「、。）」などが来ない" % name, tot["head"][:6], [])
    check("① %s: 行の終わりに、始めかっこが残らない" % name, tot["tail"][:6], [])
    check("② %s: 用語の青い下線は、1枚の中で、同じ言葉は1回だけ" % name, tot["twice"][:4], [])
    if os.environ.get("TIMES"):
        print("  %s: 行の切れ目 %d・青い下線 平均 %.1f・最大 %d" % (name, tot["n"], sum(tot["terms"]) / max(1, len(tot["terms"])), max(tot["terms"])))
    ok("② %s: 用語の青い下線は、1枚に %d個まで（平均 %.1f・最大 %d）" % (name, most, sum(tot["terms"]) / max(1, len(tot["terms"])), max(tot["terms"])), max(tot["terms"]) <= most, tot["terms"])


def fresh_tot():
    return {"n": 0, "bad": [], "head": [], "tail": [], "twice": [], "terms": [], "pages": 0}


def scenario_lines():
    for (w, h, label) in ((402, 654, "スマホ縦"), (844, 340, "スマホ横")):
        with phone(w, h) as ch:
            open_page(ch, "&phrases=1")
            check("① %s: 文節で折る道具が、動いている" % label, jeval(ch, "[document.documentElement.classList.contains('phrases'), getComputedStyle(document.body).wordBreak]"), [True, "keep-all"])
            info = json.loads(ch.eval("import('/js/game/theory_course.js').then((C) => JSON.stringify(C.CHAPTERS.map((c) => [c.id, c.cards.length])))"))
            ch.eval("__app.theory.open()"); time.sleep(0.4)
            tot = fresh_tot()
            for cid, n in info:
                for i in range(n):
                    ch.eval("__app.theory.start(%r, %d)" % (cid, i)); time.sleep(0.09)
                    card = ch.eval("document.querySelector('#theory .th-card').dataset.card")
                    scan(ch, "#theory .th-card", tot, card)
                    if card == "c1-5" and label == "スマホ縦":                                     # ご指摘の写真の1枚（全音と半音）
                        r = jeval(ch, """(() => { const e = document.querySelector('#theory .th-head h3'), rg = document.createRange(); let out = [], y = null, s = '';
                          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); for (let n; (n = w.nextNode());) for (let i = 0; i < n.data.length; i++) { if (/[\\u200b\\ufeff]/.test(n.data[i])) continue; rg.setStart(n, i); rg.setEnd(n, i + 1); const q = rg.getClientRects(); if (!q.length) continue; const t = q[q.length - 1].top; if (y !== null && t - y > 6) { out.push(s); s = ''; } y = t; s += n.data[i]; } out.push(s); return out; })()""")
                        ok("① ご指摘の写真の題「全音と半音」: 「全音／と半音」に折れない（%s）" % "／".join(r), "".join(r) == "全音と半音" and r in (["全音と半音"], ["全音と", "半音"]), r)
            ch.eval("__app.theory.close()"); time.sleep(0.3)
            report("%s・音楽理論の基礎" % label, tot, 9)
            # 説明のスライド（14ステージの全部）
            tot = fresh_tot()
            for k in range(ch.eval("__stages.length")):
                ch.eval("__app.startStage(__stages[%d], 'tutorial'); __app.slides.open(__stages[%d], { index: 0 }); true" % (k, k)); time.sleep(0.15)
                for i in range(ch.eval("__app.slides.count")):
                    ch.eval("__app.slides.go(%d)" % i); time.sleep(0.07)
                    scan(ch, "#slides .sl-card", tot, "%s-%d" % (ch.eval("__stages[%d].id" % k), i + 1))
                ch.eval("__app.slides.close()"); time.sleep(0.05)
            report("%s・説明のスライド" % label, tot, 7)
            ch.eval("__app.showTitle()"); time.sleep(0.4)
            tot = fresh_tot()
            ch.eval("__app.howto.open(0)"); time.sleep(0.2)
            for i in range(ch.eval("__app.howto.pages.length")):
                ch.eval("__app.howto.go(%d)" % i); time.sleep(0.1)
                scan(ch, "#howto .ht-card", tot, "使い方%d" % (i + 1))
            ch.eval("__app.howto.close()")
            report("%s・使い方" % label, tot, 10)
            check("① %s: 目印の文字は、読み出す文に入らない（strip）" % label, ch.eval("import('/js/ui/phrases.js').then((m) => { const e = document.querySelector('#title .menu, #title'); return String(/[\\u200b\\ufeff]/.test(e.textContent) + ' ' + /[\\u200b\\ufeff]/.test(m.plainText(e))); })"), "true false")
            check("① %s: JS のエラー" % label, jeval(ch, "window.__errors || []"), [])
    # パソコンの Chrome（ふつうの開き方）では、Chrome 自身の文節の改行を使う（目印を入れない）
    with ChromeSession(width=1280, height=720) as ch:
        open_page(ch)
        check("① パソコンの Chrome: 文節の改行は、ブラウザのものを使う（目印を入れない）", jeval(ch, "[document.documentElement.classList.contains('phrases'), /\\u200b/.test(document.body.textContent), getComputedStyle(document.body).wordBreak]"), [False, False, "auto-phrase"])


# ---------------------------------------------------------------- ③ 下の駒の列（指）
def pull_sideways(ch, sel="#tray .pc", dx=60):
    """ 駒を、まっすぐ横へ引く（指は、離さない）。引いている間の様子を返す """
    p = center(ch, sel)
    x0 = ch.eval("document.querySelector('#tray').scrollLeft")
    ch.touch_event("touchStart", [(p[0], p[1])]); time.sleep(0.03)
    for i in range(1, 11):
        ch.touch_event("touchMove", [(p[0] + dx * i / 10.0, p[1])]); time.sleep(0.014)
    r = {"lift": ch.eval("document.body.classList.contains('placing')"), "moved": abs(ch.eval("document.querySelector('#tray').scrollLeft") - x0)}
    return p, r


TRAY = "(() => { const t = document.querySelector('#tray'), b = t.getBoundingClientRect(); return { fits: t.classList.contains('fits'), n: t.querySelectorAll('.pc').length, hid: [...t.querySelectorAll('.pc')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; }).length, w: Math.min(...[...t.querySelectorAll('.pc')].map((e) => Math.round(e.getBoundingClientRect().width))) }; })()"


def scenario_tray():
    for (w, h, label) in ((402, 654, "スマホ縦"), (844, 340, "スマホ横")):
        with phone(w, h) as ch:
            open_page(ch)
            ids = jeval(ch, "__stages.map((s) => s.id)")
            for sid in ("t01", "t04"):                                                          # 6つ・7つ
                ch.eval("__app.startStage(__stages[%d], 'tutorial'); true" % ids.index(sid)); time.sleep(1.2)
                t = jeval(ch, TRAY)
                ok("③ %s・%s: 下の駒（%d個）が、全部見えている（1つの幅 %dpx）" % (label, sid, t["n"], t["w"]), t["fits"] and t["hid"] == 0 and t["w"] >= 44, t)
                pc = ch.eval("Number(document.querySelector('#tray .pc').dataset.id)")
                p, r = pull_sideways(ch)
                s = slot_xy(ch, 1)
                for i in range(1, 15):
                    ch.touch_event("touchMove", [(p[0] + 60 + (s[0] - p[0] - 60) * i / 14.0, p[1] + (s[1] - p[1]) * i / 14.0)]); time.sleep(0.014)
                ch.touch_event("touchEnd", []); time.sleep(0.4)
                check("③ %s・%s: 横へ引いても、駒が持ち上がって、2番に置ける（列は動かない）" % (label, sid), [r["lift"], r["moved"], ch.eval("__app.game.board[1]")], [True, 0, int(pc)])
                ch.eval("__app.input.cancel(); __app.game.clear(); true"); time.sleep(0.15)
            # チュートリアルから、続けてフリープレイへ（同じ絵の中で切りかわる）
            ch.eval("__app.showTitle(); document.querySelector('#title [data-act=free]').click(); true"); until(lambda: ch.eval("__app.state") == "play"); time.sleep(0.9)
            t = jeval(ch, TRAY)
            ok("③ %s・フリープレイ: 列は画面より長い（%d個。見えていない駒 %d）" % (label, t["n"], t["hid"]), not t["fits"] and t["hid"] > 5, t)
            p, r = pull_sideways(ch, "#tray .pc:nth-child(4)" if ch.eval("!!document.querySelector('#tray .pc:nth-child(4)')") else "#tray .pc", -90)
            ch.touch_event("touchEnd", []); time.sleep(0.3)
            ok("③ %s・フリープレイ: 横になぞると、列が動く（%.0fpx）・駒は持ち上がらない" % (label, r["moved"]), not r["lift"] and r["moved"] > 20 and ch.eval("__app.game.board.every((x) => x === null)"), r)
            check("③ %s: JS のエラー" % label, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ④ 技の札と、ヒントの候補の札
OVER = r"""(() => { const s = __app.scene, gs = s.ghostRects(), over = [];
  for (const e of s.enclosures.values()) { if (e.dying || !e.show || !e.label.visible) continue; const r = s.labelScreenRect(e.instance); if (!r) continue;
    const a = [r.x - r.w / 2, r.y - r.h / 2, r.x + r.w / 2, r.y + r.h / 2];
    for (const q of gs) if (Math.min(a[2], q[2]) - Math.max(a[0], q[0]) > 3 && Math.min(a[3], q[3]) - Math.max(a[1], q[1]) > 3) over.push(e.instance.name); }
  let rows = 0; gs.forEach((p, i) => gs.forEach((q, j) => { if (s.ghosts[i].tier === 1 && s.ghosts[j].tier !== 1 && Math.min(p[2], q[2]) - Math.max(p[0], q[0]) > 1) rows = Math.max(rows, Math.min(p[3], q[3]) - Math.max(p[1], q[1])); }));       // 「おすすめ」の段と「発展」の段の重なり（px）
  return { g: gs.length, slot: s.ghostSlot + 1, rows: Math.round(rows * 10) / 10, over, n: [...s.enclosures.values()].filter((e) => !e.dying && e.show && e.label.visible).length }; })()"""


def scenario_labels():
    for (w, h, kw, label) in ((1440, 740, {}, "Mac"), (402, 654, dict(dpr=2, mobile=True, touch=True, ua=UA), "スマホ縦")):
        with ChromeSession(width=w, height=h, **kw) as ch:
            open_page(ch, "&hints=1")
            ch.eval("__app.startStage(__free(), 'free'); true"); time.sleep(1.4)
            for name, board in (("1番を空ける", [None, "Ⅴ7", "Ⅰ"]), ("1番・2番を空ける", [None, None, "ⅣM7", "Ⅴ7"]), ("5番を空ける", ["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7", None, "Ⅱm7", "Ⅴ7", "ⅠM7"]), ("ふつうに左から", ["Ⅱm7", "Ⅴ7", "ⅠM7"])):
                ch.eval("__app.game.clear(); __app.scorefx.clear(); true"); time.sleep(0.1)
                for i, n in enumerate(board):
                    if n:
                        ch.eval("__app.game.place(%d, __app.table.byName(%r).id); true" % (i, n)); time.sleep(0.12)
                time.sleep(0.7)
                r = jeval(ch, OVER)
                check("④ %s・%s: 盤の上の技の札が、ヒントの候補の札（%d番・%d枚）に、かからない" % (label, name, r["slot"], r["g"]), r["over"], [])
                ok("④ %s・%s: 技の札・候補の札が、出ている" % (label, name), r["g"] >= 1 and r["n"] >= 1, r)
                check("④ %s・%s: 候補の札の、上の段（おすすめ）と下の段（発展）が、重ならない" % (label, name), r["rows"], 0)
            check("④ %s: JS のエラー" % label, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑤ 調査の案内のページ（iPhone の1画面に入る）
PAGE = r"""(() => { const b = document.querySelector('#study .st-body') || document.querySelector('#study .st-card') || document.querySelector('#study'), go = document.querySelector('#st-go');
  const scs = [...document.querySelectorAll('#study, #study *')].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight - e.clientHeight > 1).map((e) => [e.className || e.id, e.scrollHeight - e.clientHeight]);
  const r = go ? go.getBoundingClientRect() : null; return { scs, go: r ? [Math.round(r.top), Math.round(r.bottom), innerHeight] : null, h: (document.querySelector('#study .st-h') || {}).textContent }; })()"""


# 見本の盤の駒: 名前の幅が、板（駒の幅の 86%）に収まっているか（はみ出した px。「Ⅶm7-5」は、板いっぱい）
PLATE = r"""(() => { const out = []; for (const p of document.querySelectorAll('.sl-cell .pz, .ht-cell .pz')) { const b = p.querySelector('.pz-lb b'); if (!b || !p.offsetParent) continue; const q = p.getBoundingClientRect(), z = b.getBoundingClientRect(); if (q.width > 2 && z.width > q.width * 0.86 + 1) out.push([b.textContent, Math.round(z.width - q.width * 0.86)]); } return out; })()"""


def scenario_study():
    with phone() as ch:
        ch.open("http://127.0.0.1:%d/index.html?study=pilot&pid=T44&cloud=off&slides=0&tour=0&opener=0&fresh=1&phrases=1" % PORT, auto_query=False)
        ch.wait_for("window.__ready === true && window.__frames > 5", timeout=60)
        ch.eval("__app.begin(false).then(() => true)")
        ch.wait_for("__app.state === 'study'", timeout=60); time.sleep(0.4)
        tot = fresh_tot()
        for ph in ("pre_ops", "pre_prac", "pre_test", "learn_theory", "mid", "pre_build", "learn_tutorial", "free_compose", "post_prac", "post_test", "post_build"):
            ch.eval("__app.study.devJump(%r)" % ph)
            if not until(lambda: ch.eval("!!document.querySelector('#st-go') && __app.study.phase") == ph, 6):
                ok("⑤ 案内のページが出る（%s）" % ph, False, ch.eval("(document.querySelector('#study') || {}).innerText || ''")); continue
            time.sleep(0.25)
            r = jeval(ch, PAGE)
            ok("⑤ iPhone の1画面に入る: %s（%s）" % (ph, r["h"]), not r["scs"] and r["go"] and r["go"][1] <= r["go"][2], r)
            scan(ch, "#study", tot, ph)
            check("⑥ 見本の盤の駒の名前が、板に収まる（%s）" % ph, jeval(ch, PLATE), [])
        report("スマホ縦・調査の案内", tot, 0) if tot["n"] > 40 else check("① 調査の案内: 折れ方・青い下線", [tot["bad"][:4], tot["head"][:4], tot["tail"][:4], max(tot["terms"])], [[], [], [], 0])
        # 終わりの画面: 記録を送れない（cloud=off・ブリッジなし）とき。自動の保存（ここでは数えるだけ）を断っても、もう一度保存できる
        ch.eval("window.__dl = []; __app.recorder._download = (lines, name) => { window.__dl.push([lines.length, name]); }; __app.study.devFill(); __app.study.devJump('end'); true")
        got = until(lambda: ch.eval("!!document.querySelector('#st-save')"), 25)
        r = jeval(ch, "(() => { const b = document.querySelector('#st-save'), q = b ? b.getBoundingClientRect() : null; return { note: (document.querySelector('#st-send') || {}).textContent, label: b && b.textContent.replace(/[\\u200b\\ufeff]/g, ''), h: q && Math.round(q.height), inside: !!q && q.top > 0 && q.bottom <= innerHeight, dl: window.__dl.length }; })()")
        ok("⑥ 終わりの画面（送れなかったとき）: 「ファイルを保存する」のボタンが、画面の中に出る", got and r["label"] == "ファイルを保存する" and r["inside"] and r["h"] >= 36 and "保存してください" in r["note"] and r["dl"] == 1, r)
        if got:
            ch.tap(*center(ch, "#st-save")); time.sleep(0.3)
        d = jeval(ch, "window.__dl")
        ok("⑥ 押すと、もう一度、同じ記録が保存される", len(d) == 2 and d[0] == d[1] and d[1][0] > 10, d)
        check("⑤ JS のエラー", jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑥ そのほか
FLY = r"""(() => { const f = document.querySelector('#howto .ht-fly'), a = f.getAnimations()[0]; a.pause();
  const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, near = (p, q) => Math.max(Math.abs((p[0] + p[2] - q[0] - q[2]) / 2), Math.abs((p[1] + p[3] - q[1] - q[3]) / 2));
  a.currentTime = 0; const s = near(box(f), box(document.querySelectorAll('#howto .ht-tray > *')[2])), art = box(document.querySelector('#howto .ht-art')), low = box(f)[3] - art[3];
  a.currentTime = 2900; const e = near(box(f), box(document.querySelectorAll('#howto .ht-cell')[1])); return [Math.round(s), Math.round(e), low <= 1]; })()"""


# 上のバーのボタンの文字が、2行になっていないか
BAR = r"""(() => { const bad = []; for (const e of document.querySelectorAll('#topbar .chip')) { if (!e.offsetParent) continue; const r = document.createRange(); r.selectNodeContents(e); const ys = []; for (const q of r.getClientRects()) { const y = (q.top + q.bottom) / 2; if (q.width >= 1 && !ys.some((v) => Math.abs(v - y) < 7)) ys.push(y); } if (ys.length > 1) bad.push(e.textContent.trim()); }
  const last = [...document.querySelectorAll('.tb-right > *')].filter((e) => e.offsetParent).pop(); if (last.getBoundingClientRect().right > innerWidth + 0.5) bad.push('右にはみ出す'); return bad; })()"""


# ヒントの候補の札が、シークバーに何 px かかっているか・案内の矢印と同じマスか
GHOST = r"""(() => { const s = __app.scene, r = document.querySelector('#seekbar').getBoundingClientRect(), g = s.ghostRects();
  return { n: g.length, same: s.guide === s.ghostSlot, over: Math.round(Math.max(0, ...g.map((q) => Math.min(q[2], r.right) - Math.max(q[0], r.left) > 1 ? Math.min(q[3], r.bottom) - Math.max(q[1], r.top) : 0)) * 10) / 10 }; })()"""


def scenario_misc():
    with ChromeSession(width=1280, height=720) as ch:
        open_page(ch)
        bad = []
        for i in range(ch.eval("__stages.length")):
            ch.eval("__app.startStage(__stages[%d], 'tutorial'); true" % i); time.sleep(0.1)
            for w, h in ((1024, 700), (1280, 720), (1440, 740), (1512, 830)):
                ch.cdp.call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False}); time.sleep(0.05)
                b = jeval(ch, BAR)
                if b:
                    bad.append(["t%02d" % i, w, b])
        check("⑥ パソコンの上のバー: どのステージでも、ボタンが2行に折れない・右にはみ出さない（幅 4通り）", bad, [])
    for w, h in ((874, 402), (667, 375)):                 # 横持ちのスマホで、チュートリアルのヒントを ON にしたとき（案内の矢印をよけて上げる分だけ、札の上のふちが、シークバーの下に隠れていた）
        with ChromeSession(width=w, height=h, dpr=2, mobile=True, touch=True, ua=UA) as ch:
            open_page(ch); got = []
            for sid in ("t02", "t04", "t07"):
                ch.eval("(() => { const s = __stages.find((x) => x.id === %r), [slot, name] = s.solution[0]; __app.startStage(s, 'tutorial'); __app.game.setHints(true); __app.game.place(slot, __app.table.byName(name).id); return true; })()" % sid)
                settle(ch); time.sleep(0.9); g = jeval(ch, GHOST); got.append([sid, g["n"] > 0, g["same"], g["over"]])
            check("⑥ スマホ横 %dx%d: ヒントの候補の札が、シークバーに隠れない" % (w, h), got, [[sid, True, True, 0] for sid in ("t02", "t04", "t07")])
    with phone() as ch:
        open_page(ch, "&phrases=1")
        for sid in ("t01", "t05", "t07", "t13"):
            ch.eval("(() => { const s = __stages.find((x) => x.id === %r); __app.startStage(s, 'tutorial'); __app.slides.open(s, { index: 0 }); })()" % sid); time.sleep(0.3)
            for i in range(ch.eval("__app.slides.count")):
                ch.eval("__app.slides.go(%d); true" % i); time.sleep(0.1)
                check("⑥ スライドの見本の盤の駒の名前が、板に収まる（%s の %d枚目）" % (sid, i + 1), jeval(ch, PLATE), [])
            ch.eval("__app.slides.close(); true"); time.sleep(0.1)
    for (w, h, kw, label) in ((1280, 720, {}, "PC"), (402, 654, dict(dpr=2, mobile=True, touch=True, ua=UA), "スマホ縦"), (844, 340, dict(dpr=2, mobile=True, touch=True, ua=UA), "スマホ横")):
        with ChromeSession(width=w, height=h, **kw) as ch:
            open_page(ch)
            i = ch.eval("__app.howto.pages.findIndex((p) => p.id === 'place')")
            ch.eval("__app.howto.open(%d)" % i); time.sleep(0.4)
            f = jeval(ch, FLY)
            ok("⑥ %s・使い方「駒を置く」: 飛んでいく駒が、下の Ⅴ7 の札の上から始まって、2番のマスで終わる・図から、はみ出さない" % label, f[0] <= 3 and f[1] <= 3 and f[2], f)
            ch.eval("__app.howto.close()"); time.sleep(0.2)
            # 最初のステージ: 結果の画面に、得点が出ない
            ch.eval("__app.clearDelayOverride = 300; __app.startStage(__stages[0], 'tutorial'); true"); time.sleep(0.8)
            for slot, name in jeval(ch, "__stages[0].solution"):
                ch.eval("__app.game.place(%d, __app.table.byName(%r).id); true" % (slot, name)); time.sleep(0.25)
            got = until(lambda: ch.eval("__app.state") == "result", 12); time.sleep(0.4)
            txt = ch.eval("(document.querySelector('#result') || {}).innerText || ''")
            ok("⑥ %s・最初のステージの結果: 出る・得点・ベスト・星が出ない（技の判定をしないステージ）" % label, got and txt.strip() and not re.search(r"得点|ベスト|★|☆|\+\d", txt), [got, txt[:300]])
            check("⑥ %s: JS のエラー" % label, jeval(ch, "window.__errors || []"), [])


# ---------------------------------------------------------------- ⑦ QR コード（参加者ごとの1冊）
def scenario_qr():
    key = "FakeKey_for_test_0123456789"
    with tempfile.TemporaryDirectory() as d:
        cfg = os.path.join(d, "rec.json")
        io.open(cfg, "w", encoding="utf-8").write(json.dumps({"key": key}))
        r = subprocess.run([sys.executable, "-X", "utf8", os.path.join(ROOT, "tools", "game_lab", "rec_qr.py"), "--study", "main", "--pid", "P01", "P02", "--layout", "a4p", "--name", "t", "--out-dir", d, "--rec-config", cfg],
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, universal_newlines=True, encoding="utf-8")
        made = sorted(os.path.basename(p) for p in glob.glob(os.path.join(d, "*")) if not p.endswith("rec.json"))
        ok("⑦ 参加者ごとの1冊: PDF が1つできる（PNG は作らない）", r.returncode == 0 and len(made) == 1 and made[0].endswith(".pdf"), [r.returncode, made, r.stdout[-400:]])
        ok("⑦ 2枚とも、読み取ると、リンクと一致する・紙は A4 で 2ページ", r.stdout.count("一致") >= 1 and "2 ページ" in r.stdout and "ちが" not in r.stdout, r.stdout[-500:])
        ok("⑦ 合言葉は、画面の出力に出ない", key not in r.stdout)


def main():
    global PORT
    parts = ("static", "lines", "tray", "labels", "study", "misc", "qr")
    only = [a for a in sys.argv[1:] if a in parts] or list(parts)
    if "static" in only:
        scenario_static()
    if "qr" in only and sys.platform == "darwin" and chrome_available():
        scenario_qr()
    if not chrome_available():
        print("test_round44_ui: Chrome がないので、画面の検査は省略（checks=%d fails=%d）" % (checks, fails))
        return 1 if fails else 0
    srv, PORT = serve()
    try:
        for name, fn in (("lines", scenario_lines), ("tray", scenario_tray), ("labels", scenario_labels), ("study", scenario_study), ("misc", scenario_misc)):
            if name in only:
                t0 = time.time(); fn()
                if len(only) < len(parts) or os.environ.get("TIMES"):
                    print("  （%s %.0f秒）" % (name, time.time() - t0))
    finally:
        srv.shutdown()
    print("test_round44_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
