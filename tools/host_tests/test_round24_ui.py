"""
第24弾（2026-12-04 の2回目のご指摘）: 「音楽理論の基礎」の直し・進み具合のリセット・3D の駒の絵。本物の Chrome・本物のマウス・指で確かめる。
  ① 英語の音名: 「音名の3つの言い方」に、ことわり書き・鍵盤の文字は C D E…
  ② 押した鍵盤は、そのまま鳴る: 音程の2つ目・組み立ての最後の音（あとから音を止めない・自動で鳴らし直さない）
  ③ スケールの組み立ては、始まりの音（C）から押す
  ④ コードの音: 鍵盤と同じ高さの、構成音だけ（ばらして聴くも同じ。ベース・余計な音なし）
  ⑤ 「→」は、前のコードを、もう一度鳴らす・第6章 2枚目の2つ目は Ⅳ → Ⅴ → Ⅵm → Ⅲm
  ⑥ でたらめな操作のあとでも、課題をやりとげれば「✓ できました」（すべての課題の1枚。1つ進んで戻ってからも）
  ⑦ 「進み具合をリセット」で、機能の案内（はじめての吹き出し）と、音楽理論の基礎の進み具合も、はじめにもどる
  ⑧ 3D の駒の絵: 音楽理論の基礎・チュートリアルのスライド・ガイドの手順・使い方（絵が読みこめている）・スマホでも、指で並べられる
実行:  python3 tools/host_tests/test_round24_ui.py
Chrome がなければ、省略する（終了コード 0）。
"""
import json
import os
import random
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
    r = jeval(ch, "(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()" % json.dumps(sel))
    return r


def mclick(ch, sel, wait=0.25):
    p = pos(ch, sel)
    if not p:
        ok("見つかる: " + sel, False)
        return False
    click(ch, p[0], p[1])
    time.sleep(wait)
    return True


def mtap(ch, sel, wait=0.3):
    p = pos(ch, sel)
    if not p:
        ok("見つかる: " + sel, False)
        return False
    ch.tap(p[0], p[1])
    time.sleep(wait)
    return True


# 鳴らした音・止めた回数を、記録する
SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; en.__silence = 0; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); };
  const s = en.silence.bind(en); en.silence = (...a) => { en.__silence++; return s(...a); }; en.__spy = 1; return 1; })()"""
KEY = "#theory .tk-key[data-midi=\"%d\"]"


def card(ch):
    return ch.eval("(document.querySelector('#theory .th-card') || { dataset: {} }).dataset.card || null")


def task_text(ch):
    return ch.eval("(document.querySelector('#theory .th-task') || {}).textContent || ''")


def read_text(ch, k=0):
    return ch.eval("([...document.querySelectorAll('#theory .tk-read')][%d] || {}).textContent || ''" % k)


def calls(ch):
    return jeval(ch, "__app.engine.__calls")


def go(ch, cid, i):
    ch.eval("__app.theory.start(%r, %d)" % (cid, i))
    time.sleep(0.35)


# ページの中の「解く」手順（どの1枚も、課題をやりとげる）。でたらめな操作のあとの、途中の状態からでも解く
SOLVER = r"""
window.__solve = async () => {
  const T = await import('./js/core/theory.js');
  const th = __app.theory, card = th.chapter.cards[th.index];
  const arts = Array.isArray(card.art) ? card.art : card.art ? [card.art] : [];
  const ws = [...document.querySelectorAll('#theory .th-art > .tw')];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const byText = (w, t) => [...w.querySelectorAll('button')].find((b) => b.textContent === t);
  for (let i = 0; i < arts.length; i++) {
    const a = arts[i], w = ws[i];
    if (!w) continue;
    if (a.kind === 'quiz') {
      for (let n = 0; n < 10 && !w.classList.contains('is-done'); n++) {
        const k = Number(w.querySelector('.tq-head span').textContent.split('/')[0]) - 1;
        const nx = w.querySelector('.tq-next');
        if (nx) { nx.click(); await sleep(10); continue; }
        w.querySelector(`.tq-opt[data-k="${a.items[k].answer}"]`).click(); await sleep(10);
      }
    } else if (a.kind === 'build') {
      byText(w, 'やり直す').click();
      for (const m of T.buildScale(T.parseNote(a.tonic), T.PATTERNS[a.pattern] || a.pattern).map(T.midiOf)) document.querySelector(`#theory .tk-key[data-midi="${m}"]`).click();
    } else if (a.kind === 'keys' && a.targets) {
      for (const tg of a.targets) document.querySelector(`#theory .tk-key[data-midi="${T.midiOf(T.parseNote(tg.key))}"]`).click();
    } else if (a.kind === 'startnote') {
      [...w.querySelectorAll('button[data-t]')].slice(0, a.need || 3).forEach((b) => b.click());
    } else if (a.kind === 'keychords') {
      [...w.querySelectorAll('.kc-keys button')].slice(0, a.need || 2).forEach((b) => b.click());
    } else if (a.kind === 'lower') {
      w.querySelectorAll('button[data-d]').forEach((b) => { if (!b.classList.contains('on')) b.click(); });
    } else if (a.kind === 'compose') {
      byText(w, '全部はずす').click();
      for (const n of ['Ⅰ', 'Ⅳ', 'Ⅴ', '→']) w.querySelector(`.tp-pick[data-chord="${n}"]`).click();
      w.querySelector('.th-btn.play').click();
    } else if (a.kind === 'third') {
      w.querySelector('.th-btn.play').click(); w.querySelector('.primary-ish').click();
    } else if (a.kind === 'chords') {
      w.querySelectorAll('.tc-pad').forEach((b) => b.click());
    } else if (a.kind === 'grid7') {
      w.querySelectorAll('.g7-cell').forEach((b) => b.click());
    } else if (a.kind === 'ivtable') {
      [...w.querySelectorAll('button.iv-cell')].slice(0, a.need || 6).forEach((b) => b.click());
    } else if (a.kind === 'majmin') {
      for (const i of [0, 3, 4, 1, 2, 5]) w.querySelectorAll('.mm-pad')[i].click();
    } else if (a.kind === 'tryui') {
      w.querySelector('.gl-term').click(); await new Promise((r) => setTimeout(r, 400));
      document.querySelector('#gl-layer').click(); await new Promise((r) => setTimeout(r, 150));
      w.querySelector('.iv-cell').click(); document.querySelector('#th-prev').click();
    } else if (a.kind === 'fnintro') {
      w.querySelectorAll('.fn-col').forEach((b) => b.click());
    } else if (a.kind === 'fnmap') {
      w.querySelectorAll('.fm-pick').forEach((b) => b.click());
    } else if (['scale', 'relative', 'prog', 'chord', 'stairs', 'movable', 'resolve'].includes(a.kind)) {
      w.querySelectorAll('.th-btn.play').forEach((b) => b.click());
    }
  }
  await sleep(120);
  return document.querySelector('#theory .th-task').textContent;
};
// でたらめな操作: 1枚の中の、押せるもの（鍵盤・ボタン）を、でたらめに押す（用語の青い下線は除く）
window.__mess = (seed, n) => {
  let x = seed;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  for (let i = 0; i < n; i++) {
    const els = [...document.querySelectorAll('#theory .th-body button')].filter((b) => !b.disabled && !b.classList.contains('gl-term'));
    if (!els.length) break;
    els[Math.floor(rnd() * els.length)].click();
  }
  return true;
};
1
"""


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval(SPY)
        # ---- ① 英語の音名 ----
        go(ch, "c1", 2)
        ok("① 「音名の3つの言い方」に、ことわり書き（ここから先は、英語の音名）", "英語" in ch.eval("(document.querySelector('#theory .th-notice') || {}).textContent || ''"))
        check("① 鍵盤の文字は、はじめから英語（C）", ch.eval("document.querySelector('#theory .tk-key[data-midi=\"60\"] .lb').textContent"), "C")
        go(ch, "c1", 5)
        check("① 黒鍵の名前も英語（C♯ / D♭）", ch.eval("document.querySelector('#theory .tk-bname').textContent"), "C♯\nD♭")
        # ---- ② 押した鍵盤は、そのまま鳴る ----
        go(ch, "c1", 3)
        mclick(ch, "#theory .th-btn.play.subtle")      # いまの2つ（C・E）を聴く
        time.sleep(0.2)
        s1 = ch.eval("__app.engine.__silence")
        mclick(ch, KEY % 72, 0.2)
        ok("② 流れている音（2つの音を聴く）の途中で鍵盤を押すと、流れている音は止まって、押した音が鳴る", ch.eval("__app.engine.__silence") - s1 == 1 and calls(ch)[-1] == [72])
        time.sleep(1.2)
        go(ch, "c1", 3)                                   # 描きなおして、はじめの2つ（C・E）の状態にもどす
        time.sleep(0.3)
        n0, s0 = len(calls(ch)), ch.eval("__app.engine.__silence")
        mclick(ch, KEY % 60); mclick(ch, KEY % 67, 0.5)
        c = calls(ch)[n0:]
        check("② 音程: 1つ目（C）・2つ目（G）とも、押したときに鳴る・そのあと2つを同時に（2026-12-05 のご指定）", c, [[60], [67], [60, 67]])
        check("② 音程: 2つ目を押した後、音を止めない（自動で鳴らし直さない）", ch.eval("__app.engine.__silence") - s0, 0)
        ok("② 音程: 読み上げは英語（C と G の『音程』）", "C と G" in read_text(ch), read_text(ch))
        n1 = len(calls(ch))
        mclick(ch, "#theory .tw-interval .th-btn.play", 0.3)
        check("② 音程: 「2つの音を聴く」で、低い音 → 高い音 → 一緒に", calls(ch)[n1:], [[60], [67], [60, 67]])
        # ---- ③ 組み立ては、始まりの音から ----
        go(ch, "c2", 1)
        ok("③ 組み立て: はじめは「始まりの音 C の鍵盤を押そう」・まだ印なし", "始まりの音 C" in read_text(ch) and ch.eval("document.querySelectorAll('#theory .tk-key.on').length") == 0, read_text(ch))
        mclick(ch, KEY % 59)
        ok("③ 組み立て: C でない鍵盤（B）は「始まりの音は C です」", "始まりの音は C" in read_text(ch), read_text(ch))
        for m in (60, 62, 64, 65, 67, 69, 71):
            mclick(ch, KEY % m, 0.15)
        n0, s0 = len(calls(ch)), ch.eval("__app.engine.__silence")
        mclick(ch, KEY % 72, 1.2)
        check("③ 組み立て: 最後の C を押すと、その C だけが鳴る（低い C からの鳴らし直しなし）", calls(ch)[n0:], [[72]])
        check("③ 組み立て: 最後の音を止めない", ch.eval("__app.engine.__silence") - s0, 0)
        check("③ 組み立て: できた", task_text(ch), "✓ できました")
        n1 = len(calls(ch))
        mclick(ch, "#theory .tb-listen", 0.3)
        check("③ 組み立て: 「できたスケールを聴く」で、C から C まで（8つ）", calls(ch)[n1:], [[60], [62], [64], [65], [67], [69], [71], [72]])
        # ---- ④ コードの音 ----
        go(ch, "c4", 0)
        n0 = len(calls(ch))
        mclick(ch, "#theory .tw-chord .th-btn.play", 0.3)
        check("④ C を鳴らすと、C4・E4・G4（鍵盤と同じ高さ・3つだけ）", calls(ch)[n0:], [[60, 64, 67]])
        n1 = len(calls(ch))
        mclick(ch, "#theory .th-arp", 0.3)
        check("④ ばらして聴く: C4 → E4 → G4 → 3つ同時（余計な音・低いベースなし）", calls(ch)[n1:], [[60], [64], [67], [60, 64, 67]])
        go(ch, "c5", 1)
        mclick(ch, "#theory .tw-chord .th-row .th-btn.play:nth-of-type(2)", 0.3)
        n2 = len(calls(ch))
        mclick(ch, "#theory .th-arp", 0.3)
        check("④ G7 をばらすと G4 → B4 → D5 → F5 → 4つ同時", calls(ch)[n2:], [[67], [71], [74], [77], [67, 71, 74, 77]])
        go(ch, "c4", 1)
        n3 = len(calls(ch))
        mclick(ch, '#theory .tc-pad[data-deg="2"]', 0.4)
        check("④ Ⅰ〜Ⅶ: Ⅱ を押すと Dm（D4・F4・A4）", calls(ch)[n3:], [[62, 65, 69]])
        ok("④ Ⅰ〜Ⅶ: 押すと、その駒（Ⅱm）の 3D の絵が出る", ch.eval("(() => { const i = document.querySelector('#theory .tc-pzname .pz[data-chord=\"Ⅱm\"] img'); return !!i && i.complete && i.naturalWidth > 0; })()") is True)
        dx = ch.eval("(() => { const p = document.querySelector('#theory .tc-pzname .pz').getBoundingClientRect(), n = document.querySelector('#theory .tc-pzname .tc-name').getBoundingClientRect(); return Math.abs((p.left + p.width / 2) - (n.left + n.width / 2)) + (p.bottom <= n.top + 2 ? 0 : 1000); })()")
        ok("④ Ⅰ〜Ⅶ: 駒は、コードの名前の真上（まん中がそろう・名前より上）", dx <= 2, dx)
        # 駒は、板（下）でそろう: 一覧（c4-6）の1段目の駒の絵の下の端が、同じ高さ
        go(ch, "c4", 5)
        spread = ch.eval("(() => { const im = [...document.querySelectorAll('#theory .tl-chip .pz img')]; const top0 = im[0].getBoundingClientRect().top; const row = im.filter((i) => Math.abs(i.closest('.tl-chip').getBoundingClientRect().top - im[0].closest('.tl-chip').getBoundingClientRect().top) < 2); const b = row.map((i) => i.getBoundingClientRect().bottom); return Math.max(...b) - Math.min(...b); })()")
        ok("⑤ 一覧の駒は、板の高さ（下の端）がそろう（上下にガタガタしない）", spread <= 1.5, spread)
        # ---- ⑤ 「→」・第6章 2枚目 ----
        go(ch, "c6", 1)
        check("⑤ 第6章 2枚目の2つ目: Ⅳ → Ⅴ → Ⅵm → Ⅲm（シリアスな響きでループする）", jeval(ch, "(() => { const r = document.querySelectorAll('#theory .tp-row')[1]; return [[...r.querySelectorAll('.tp-chip')].map((c) => c.dataset.chord).join(' '), r.querySelector('.tp-note').textContent]; })()"), ["Ⅳ Ⅴ Ⅵm Ⅲm", "シリアスな響きでループする"])
        ok("⑤ コード進行の駒は、3D の駒の絵（12個とも読みこめている）", ch.eval("[...document.querySelectorAll('#theory .tp-chip img')].filter((i) => i.complete && i.naturalWidth > 0).length") == 12)
        go(ch, "c6", 3)
        n0 = len(calls(ch))
        mclick(ch, "#theory .tp-row .th-btn.play", 0.4)
        c = calls(ch)[n0:]
        ok("⑤ 「→」のマス: 前のコードを、もう一度鳴らす（8マス = 8回。2つ目は1つ目と同じ Ⅰ）", len(c) == 8 and c[1] == c[0] and c[3] == c[2] and c[2] != c[0], c)
        # ---- ⑥ でたらめな操作のあとでも、できた ----
        ch.eval(SOLVER)
        ids = jeval(ch, "import('./js/game/theory_course.js').then((m) => m.CHAPTERS.flatMap((c) => c.cards.map((x, i) => [c.id, i, x.id, m.taskCount(x)])))")
        bad = []
        for k, (cid, i, xid, n) in enumerate(ids):
            if n == 0:
                continue
            ch.eval("(() => { const s = __app.theory.store; delete s.tasks[%r]; return 1; })()" % xid)
            go(ch, cid, i)
            ch.eval("__mess(%d, 24)" % (1000 + k)); time.sleep(0.15)
            if k % 2 == 0:                                   # 1つ進んで、もどってから
                ch.eval("__app.theory.go(__app.theory.index + 1)"); time.sleep(0.15)
                ch.eval("__app.theory.go(%d)" % i); time.sleep(0.15)
                if card(ch) != xid:
                    go(ch, cid, i)
                ch.eval("__mess(%d, 12)" % (2000 + k)); time.sleep(0.1)
            got = ch.eval("__solve()")
            saved = ch.eval("__app.theory.store.tasks[%r] === true" % xid)
            if got != "✓ できました" or not saved:
                bad.append([xid, got, saved])
        check("⑥ でたらめな操作の後でも（1つ進んで戻っても）、課題をやりとげれば「✓ できました」・保存される（課題のある1枚全て）", bad, [])
        # クイズのある1枚は、聴く図を押さなくても、クイズだけで「できた」
        ch.eval("(() => { delete __app.theory.store.tasks['c4-3']; return 1; })()")
        go(ch, "c4", 2)
        mclick(ch, '#theory .tq-opt[data-k="1"]', 0.2)       # まちがい
        mclick(ch, '#theory .tq-opt[data-k="0"]', 0.2); mclick(ch, "#theory .tq-next", 0.2); mclick(ch, '#theory .tq-opt[data-k="0"]', 0.3)
        check("⑥ クイズと聴く図の1枚: コードを聴かなくても、クイズができれば「✓ できました」", task_text(ch), "✓ できました")
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def run_reset(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=False, query="?tour=1")
        time.sleep(1.5)
        ok("⑦ 初めてのタイトルでは、機能の案内が出る", ch.eval("__app.coach.isOpen") is True)
        ch.eval("__app.coach.end('skip')"); time.sleep(0.4)
        ch.eval("(() => { __app.theory.store.tasks['c1-2'] = true; __app.theory.store.done.c1 = true; return 1; })()")
        ch.eval("__app.theory.open({ chapter: 'c1', index: 0 }); __app.theory.close(); 1"); time.sleep(1.2)
        if ch.eval("__app.coach.isOpen"):
            ch.eval("__app.coach.end('skip')"); time.sleep(0.3)
        saved = jeval(ch, "(() => { const s = JSON.parse(localStorage.getItem('chordlines.v1')); return [!!(s.tours && s.tours.title), !!(s.theory && s.theory.tasks && s.theory.tasks['c1-2'])]; })()")
        check("⑦ リセットの前: 見た案内・基礎の進み具合が、保存されている", saved, [True, True])
        ch.eval("window.confirm = () => true; 1")
        mclick(ch, "#btn-reset", 0.3)
        after = jeval(ch, "(() => { const s = JSON.parse(localStorage.getItem('chordlines.v1')); return [s.tours === undefined || !s.tours.title, !s.theory]; })()")
        check("⑦ 「進み具合をリセット」で、見た案内・基礎の進み具合が消える", after, [True, True])
        time.sleep(1.8)
        ok("⑦ リセットの後、タイトルの機能の案内が、もう一度出る", ch.eval("__app.coach.isOpen") is True)
        check("JS のエラーなし（リセット）", jeval(ch, "window.__errors"), [])


def run_pieces(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=False)
        time.sleep(0.6)
        mclick(ch, '#title .menu button[data-act="tutorial"]', 1.5)
        loaded = "(() => { const im = [...document.querySelectorAll(%s)]; return [im.length, im.filter((i) => i.complete && i.naturalWidth > 0).length]; })()"
        n = jeval(ch, loaded % json.dumps("#guide-body .step .step-pz img"))
        ok("⑧ チュートリアルのガイドの手順: 置く駒の 3D の絵（3つとも読みこめている）", n[0] == 3 and n[1] == 3, n)
        ch.eval("__app.slides.open(__app.game.stage, { index: 1 })"); time.sleep(0.5)
        n = jeval(ch, loaded % json.dumps("#slides .sl-cell .sl-chip.pz img"))
        ok("⑧ チュートリアルのスライドの盤: 3D の駒の絵", n[0] >= 1 and n[0] == n[1], n)
        ch.eval("__app.slides.close()"); time.sleep(0.3)
        ch.eval("__app.howto.open(); __app.howto.go(1); 1"); time.sleep(0.4)
        n = jeval(ch, loaded % json.dumps("#howto .ht-pc.pz img"))
        ok("⑧ 使い方（コードの名前の読み方）: 3D の駒の絵", n[0] >= 4 and n[0] == n[1], n)
        ch.eval("__app.howto.go(0); 1"); time.sleep(0.4)
        n = jeval(ch, loaded % json.dumps("#howto .ht-tray .sl-pcard .ic img"))
        ok("⑧ 使い方の「下の駒」は、ゲームのトレイと同じカード（人型の絵つき）", n[0] == 6 and n[1] == 6, n)
        spread = ch.eval("(() => { const b = [...document.querySelectorAll('#howto .ht-cell .pz img')].map((i) => i.getBoundingClientRect().bottom); return b.length ? Math.max(...b) - Math.min(...b) : -1; })()")
        ok("⑧ 使い方の盤の駒は、板の高さがそろう", 0 <= spread <= 1.5, spread)
        texts = jeval(ch, "__app.howto.pages.map((p) => p.lead + p.notes.join(''))")
        pages = jeval(ch, "__app.howto.pages.map((p) => p.id)")
        rest = texts[pages.index("rest")]
        ok("⑧ 使い方の「→」: 前と同じ和音を、もう一度鳴らす（のばす、ではない）", "もう一度鳴らします" in rest and "のばします" not in rest, rest[:80])
        ch.eval("__app.howto.go(%d); 1" % pages.index("modes")); time.sleep(0.3)
        ok("⑧ 使い方の「遊び方」に、「知る」（音楽理論の基礎）がある", "音楽理論の基礎" in ch.eval("document.querySelector('#howto .ht-modes').textContent"))
        ch.eval("__app.howto.close()"); time.sleep(0.3)
        check("JS のエラーなし（駒の絵）", jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c6', index: 4 })"); time.sleep(0.6)
        ch.eval(SPY)
        for n in ("Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"):
            mtap(ch, '#theory .tp-pick[data-chord="%s"]' % n, 0.25)
        check("⑧ %s: 指で駒を押すと、左から入る（3D の駒の絵）" % label, jeval(ch, "[...document.querySelectorAll('#theory .tp-slot.has .pz')].map((c) => c.dataset.chord)"), ["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ"])
        mtap(ch, "#theory .tw-compose .th-btn.play", 0.4)
        check("⑧ %s: ▶ で、できた" % label, task_text(ch), "✓ できました")
        over = jeval(ch, "(() => { const c = document.querySelector('#theory .th-card').getBoundingClientRect(); return [...document.querySelectorAll('#theory .pz')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > c.right + 1 || r.left < c.left - 1; }).length; })()")
        check("⑧ %s: 駒の絵が、画面の外にはみ出さない" % label, over, 0)
        small = jeval(ch, "[...document.querySelectorAll('#theory .pz .pz-lb b')].filter((b) => parseFloat(getComputedStyle(b).fontSize) < 8).length")
        check("⑧ %s: 駒の名前の文字が、小さすぎない（8px 以上）" % label, small, 0)
        ch.eval("__app.theory.start('c4', 5)"); time.sleep(0.5)
        n0 = len(calls(ch))
        mtap(ch, '#theory .tl-chip[data-chord="Ⅴ"]', 0.3)
        check("⑧ %s: 一覧の駒（Ⅴ）を指で押すと、G4・B4・D5" % label, calls(ch)[n0:], [[67, 71, 74]])
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def main():
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    srv, port = serve()
    try:
        run_pc(port)
        run_reset(port)
        run_pieces(port)
        run_phone(port, 390, 844, "スマホ縦")
        run_phone(port, 844, 390, "スマホ横")
    finally:
        srv.shutdown()
    print("test_round24_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
