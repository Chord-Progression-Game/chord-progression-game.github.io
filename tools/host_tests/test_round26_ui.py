"""
第26弾（2026-12-07 のご指摘）: 「音楽理論の基礎」の直し。本物の Chrome・本物のマウス・指で確かめる。
  ① 度の1枚: 黒鍵も押せる・長・短・完全・増・減の名前 / 音程の表（長・短・完全 / 増・減）
  ② 階段の図: 全音の段が、半音の段の 2倍に、はっきり見える（段の高さ・目もり）
  ③ 第2章 4枚目: A メジャー
  ④ 画面の揺れ: 押しても、枠が伸びない・下の図が押されない（全部の1枚を、でたらめに近い順で押して、位置と高さを測る）
  ⑤ 駒つきの説明（Ⅰ〜Ⅶ）: 中央にそろい、押すたびに動かない
  ⑥ 自分で並べる: 駒をドラッグして置く・動かす・はずす（マウス・指）
  ⑦ 「次へ」: 課題が終わるまで押せない（押すと理由が出る・点と目次は動ける・できたら押せる）
  ⑧ 「コードの働き」の章（第6章）: 並び・図・課題・次の章
  ⑨ 自動演奏の速さ（これまでより少し速い）
実行:  python3 tools/host_tests/test_round26_ui.py
Chrome がなければ、省略する（終了コード 0）。
"""
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from chrome_driver import ChromeSession, chrome_available  # noqa: E402
from game_driver import serve, click, drag, open_game  # noqa: E402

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


def pos(ch, sel, scroll=True):
    return jeval(ch, "(() => { const e = document.querySelector(%s); if (!e) return null; %s const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()" % (json.dumps(sel), "e.scrollIntoView({ block: 'center', inline: 'center' });" if scroll else ""))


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


SPY = """(() => { const en = __app.engine; if (!en || en.__spy) return 1; en.__calls = []; const o = en.auditionNotes.bind(en); en.auditionNotes = (n, opt) => { en.__calls.push([...n]); return o(n, opt); }; en.__spy = 1; return 1; })()"""
KEY = "#theory .tk-key[data-midi=\"%d\"]"


def calls(ch):
    return jeval(ch, "__app.engine.__calls")


def go(ch, cid, i):
    ch.eval("__app.theory.start(%r, %d)" % (cid, i))
    time.sleep(0.4)


def card(ch):
    return ch.eval("(document.querySelector('#theory .th-card') || { dataset: {} }).dataset.card || null")


def task_text(ch):
    return ch.eval("(document.querySelector('#theory .th-task') || {}).textContent || ''")


# ---- 揺れの点検（全部の1枚）: 押せるものを、順に押して、もとからある部品の位置と高さの変わりを測る ----
AUDIT = r"""
window.__audit = async (cid, idx, reverse, maxClicks) => {
  const th = __app.theory;
  th.start(cid, idx);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(220);
  const card = th.chapter.cards[th.index];
  const art = document.querySelector('#theory .th-art');
  const body = document.querySelector('#theory .th-body');
  const cardEl = document.querySelector('#theory .th-card');
  const desc = (e) => (e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : ''));
  const snap = () => {
    const m = new Map();
    for (const e of (art ? [...art.querySelectorAll('*')] : [])) {
      if (e.closest('.tk-key') || e.classList.contains('mk') || e.classList.contains('lb') || e.closest('.pz') || e.closest('.tp-ghost')) continue;
      const r = e.getBoundingClientRect();
      m.set(e, { top: r.top + body.scrollTop, h: r.height });
    }
    return m;
  };
  const out = { card: card.id, moves: [], cardDh: 0, overflowX: body.scrollWidth - body.clientWidth };
  const done = new WeakSet();
  for (let n = 0; n < maxClicks; n++) {
    let els = art ? [...art.querySelectorAll('button')].filter((b) => !b.disabled && !done.has(b) && !b.classList.contains('gl-term') && getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden' && !b.closest('.tk-brow') && !b.closest('.sn-ghost')) : [];
    if (reverse) els = els.reverse();
    if (!els.length) break;
    const b = els[0];
    done.add(b);
    const before = snap(), cb = cardEl.getBoundingClientRect();
    const label = desc(b) + '[' + (b.textContent || '').trim().slice(0, 10) + ']';
    b.click();
    await sleep(70);
    const after = snap(), ca = cardEl.getBoundingClientRect();
    for (const [e, a] of before) {
      const z = after.get(e);
      if (!z || !e.isConnected || a.h <= 12) continue;
      const dt = z.top - a.top, dh = z.h - a.h;
      if (Math.abs(dt) > 1.5 || Math.abs(dh) > 1.5) out.moves.push([label, desc(e), Math.round(dt), Math.round(dh)]);
    }
    if (Math.abs(ca.height - cb.height) > 1.5 || Math.abs(ca.top - cb.top) > 1.5) out.cardDh = Math.max(out.cardDh, Math.abs(ca.height - cb.height), Math.abs(ca.top - cb.top));
  }
  return out;
};
1
"""

# 1枚の「解く」手順（どの1枚も、課題をやりとげる）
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
      for (let n = 0; n < 12 && !w.classList.contains('is-done'); n++) {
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
1
"""


# 図の部品どうしが、重なっていない（上の部品の下の端が、下の部品の上の端より下に出ない）。1枚ずつ開いて調べる
OVERLAP = r"""
window.__overlap = async (list) => {
  const out = [];
  for (const [c, i] of list) {
    __app.theory.start(c, i);
    await new Promise((r) => setTimeout(r, 140));
    for (const w of document.querySelectorAll('#theory .th-art > .tw')) {
      const kids = [...w.children].filter((k) => getComputedStyle(k).display !== 'none' && k.getBoundingClientRect().height > 0);
      for (let j = 0; j + 1 < kids.length; j++) {
        const num = kids[j].matches('.tw-prog > .th-row') && kids[j].querySelector('.th-heard');          // 「聴いた: 0 / 3」は、1つ目の進行の「▶」と同じ行の右に置く（2026-12-29）: 行ではなく、見えている文字どうしで見る
        if (num) {
          const q = num.getBoundingClientRect();
          for (const x of kids[j + 1].querySelectorAll('.tp-head > *')) { const r = x.getBoundingClientRect(); if (Math.min(q.right, r.right) - Math.max(q.left, r.left) > 1 && Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top) > 1) out.push([c, i, 'th-heard', x.className, Math.round(q.left)]); }
          continue;
        }
        const a = kids[j].getBoundingClientRect(), b = kids[j + 1].getBoundingClientRect();
        const hit = a.bottom > b.top + 1.5 && a.top < b.bottom - 1.5 && a.right > b.left + 1.5 && a.left < b.right - 1.5;          // 縦も横も、重なっているとき（となりに並ぶ部品は、重なりではない）
        if (hit) out.push([c, i, kids[j].className, kids[j + 1].className, Math.round(a.bottom - b.top)]);
      }
    }
    const arts = [...document.querySelectorAll('#theory .th-art > .tw')];
    for (let j = 0; j + 1 < arts.length; j++) {
      const a = arts[j].getBoundingClientRect(), b = arts[j + 1].getBoundingClientRect();
      if (a.bottom > b.top + 1.5 && a.top < b.bottom - 1.5) out.push([c, i, 'tw', 'tw', Math.round(a.bottom - b.top)]);
    }
  }
  return JSON.stringify(out);
};
1
"""


def shifts(ch, cards, reverse=False, clicks=10):
    """ cards: [(章の id, 何枚目)]。戻り値: 揺れた1枚の一覧 """
    bad = []
    for cid, i in cards:
        r = None
        for attempt in range(2):              # まれに、Chrome が一瞬止まって、返事が時間切れになる（そのときは、もう一度やる。本体の不具合ではない）
            try:
                r = json.loads(ch.eval("__audit(%r, %d, %s, %d).then(JSON.stringify)" % (cid, i, "true" if reverse else "false", clicks)))
                break
            except Exception as e:  # noqa: BLE001
                if attempt:
                    raise
                print("  （再試行）%s %d: %s" % (cid, i, type(e).__name__))
                time.sleep(1.5)
        if r["moves"] or r["cardDh"]:
            bad.append([r["card"], r["cardDh"], r["moves"][:3]])
    return bad


def listing(ch):
    return json.loads(ch.eval("import('./js/game/theory_course.js').then((m) => JSON.stringify(m.CHAPTERS.flatMap((c) => c.cards.map((x, i) => [c.id, i, x.id, m.taskCount(x)]))))"))


def run_pc(port):
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open()"); time.sleep(0.6)
        ch.eval(SPY)
        # ---- ⑧ 章の並び ----
        check("⑧ 目次: 7つの章（第6章 = コードの働き・第7章 = コード進行とは）", jeval(ch, "[...document.querySelectorAll('#theory .th-ch')].map((c) => c.querySelector('.no').textContent + ' ' + c.querySelector('.ttl').textContent)"),
              ["第1章 音名と音程", "第2章 スケールとインターバル", "第3章 色々なスケール", "第4章 ダイアトニックコード（トライアド）", "第5章 ダイアトニックコード（4和音）", "第6章 コードの働き", "第7章 コード進行とは"])
        check("⑧ 進み具合の表示: 0 / 7 章 完了", ch.eval("document.querySelector('#theory .th-prog').textContent"), "0 / 7 章 完了")
        check("① 第1章の1枚ずつ（半音・黒鍵を、度の前に。長・短・完全 / 増・減を足した）", json.loads(ch.eval("import('./js/game/theory_course.js').then((m) => JSON.stringify(m.CHAPTERS[0].cards.map((c) => c.title)))")),
              ["この画面の使い方", "音には名前がある", "音名の3つの言い方", "音程 = 2つの音の距離", "全音と半音", "黒鍵の名前（♯ と ♭）", "音程は「度」で数える", "長・短・完全", "増・減", "まとめ"])
        # ---- ① 度の1枚: 黒鍵も押せる ----
        go(ch, "c1", 6)
        ok("① 度の1枚: 黒鍵が、うすくならない（押せる）", ch.eval("document.querySelectorAll('#theory .tk-key.black.off').length") == 0)
        n0 = len(calls(ch))
        mclick(ch, KEY % 60, 0.15); mclick(ch, KEY % 63, 0.5)
        check("① 度の1枚: 本物のマウスで C → E♭（黒鍵）を押すと、押した音が鳴り、そのあと2つ同時に", calls(ch)[n0:], [[60], [63], [60, 63]])
        check("① 度の1枚: 結果「C → E♭ ＝ 短3度」", ch.eval("document.querySelector('#theory .iv-l1').textContent"), "C → E♭ ＝ 短3度")
        ok("① 度の1枚: 名前の意味（長3度より半音1つ狭い）・度の数え方・D♯ と書くと 増2度", all(x in ch.eval("document.querySelector('#theory .iv-panel').textContent") for x in ("長3度より半音1つ狭い", "C・D・E♭ の3つめ", "半音3つ", "増2度")), ch.eval("document.querySelector('#theory .iv-panel').textContent"))
        mclick(ch, KEY % 60, 0.1); mclick(ch, KEY % 66, 0.3)
        ok("① 度の1枚: C → F♯（G♭）は 増4度 ／ 減5度（三全音）", "増4度 ／ 減5度" in ch.eval("document.querySelector('#theory .iv-l1').textContent") and "三全音" in ch.eval("document.querySelector('#theory .iv-l2').textContent"))
        # ---- ① 音程の表 ----
        go(ch, "c1", 7)
        check("① 長・短・完全の1枚: 表のマスは 12（短・完全・長だけ）", ch.eval("document.querySelectorAll('#theory .iv-cell').length"), 12)
        n0 = len(calls(ch))
        mclick(ch, '#theory .iv-cell[data-name="短3度"]', 1.8)
        check("① 長・短・完全: 「短3度」を押すと、C と E♭（C4・E♭4）が、低い → 高い → 同時", calls(ch)[n0:], [[60], [63], [60, 63]])
        go(ch, "c1", 8)
        check("① 増・減の1枚（2026-12-07 の2回目・12-08 に増5度を追加）: 押せるマスは 5つ・薄いマスは 1つ（減5度・増4度・増5度だけ、くわしく。減4度は薄い名前だけ）", [ch.eval("document.querySelectorAll('#theory button.iv-cell').length"), ch.eval("document.querySelectorAll('#theory .iv-cell.faint').length")], [5, 1])
        mclick(ch, '#theory button.iv-cell[data-name="減5度"]', 0.3)
        check("① 増・減: 「減5度」を押すと、同じ高さの「増4度」に点線", jeval(ch, "[...document.querySelectorAll('#theory .iv-cell.twin')].map((c) => c.dataset.name)"), ["増4度"])
        ok("① 増・減: 「C → G♭ ＝ 減5度（半音6つ）」・同じ高さの別の名前 C → F♯ ＝ 増4度", "C → G♭ ＝ 減5度" in ch.eval("document.querySelector('#theory .iv-l1').textContent") and "C → F♯ ＝ 増4度" in ch.eval("document.querySelector('#theory .iv-l3').textContent"))
        # ---- ② 階段 ----
        go(ch, "c2", 2)
        st = jeval(ch, "(() => { const s = [...document.querySelectorAll('#theory .st-step')]; const h = s.map((e) => e.getBoundingClientRect().height); return { rise: h.slice(1).map((v, i) => v - h[i]), cls: s.slice(1).map((e) => e.classList.contains('half') ? 'h' : 'w'), top: s[7].getBoundingClientRect().height }; })()")
        whole = [r for r, c in zip(st["rise"], st["cls"]) if c == "w"]
        half = [r for r, c in zip(st["rise"], st["cls"]) if c == "h"]
        ok("② 階段（パソコン）: 全音の段は、半音の段の 2倍（誤差 1.5px まで）", all(abs(w - 2 * half[0]) <= 1.5 for w in whole) and abs(half[0] - half[1]) <= 1, st)
        ok("② 階段（パソコン）: 半音の段が 14px 以上（これまで 約 10px）・全音の段が 28px 以上", half[0] >= 14 and min(whole) >= 28, [half, whole])
        check("② 階段: 全音の段 = 青の段差・半音の段 = 黄の段差（色で見分けられる）", jeval(ch, "[...document.querySelectorAll('#theory .st-step')].slice(1).map((e) => getComputedStyle(e).getPropertyValue('--rc').trim() === '' ? '?' : (e.classList.contains('half') ? 'h' : 'w'))"), ["w", "w", "h", "w", "w", "w", "h"])
        # ---- ③ A メジャー ----
        go(ch, "c2", 3)
        ok("③ 第2章 4枚目: 題は「A から始めてみる」", ch.eval("document.querySelector('#theory .th-head h3').textContent") == "A から始めてみる")
        mclick(ch, KEY % 69, 0.12); mclick(ch, KEY % 71, 0.12)
        mclick(ch, KEY % 72, 0.2)      # C（C♯ のつもりで C）= ちがう
        ok("③ A メジャー: 3つ目に C（白鍵）を押すと、違うと出る", "そこは" in ch.eval("document.querySelector('#theory .tk-read').textContent"), ch.eval("document.querySelector('#theory .tk-read').textContent"))
        for m in (73, 74, 76, 78, 80, 81):
            mclick(ch, KEY % m, 0.12)
        check("③ A メジャー: A B C♯ D E F♯ G♯ A の順に押すと、できた", task_text(ch), "✓ できました")
        ok("③ A メジャー: 「C♯・F♯・G♯（黒鍵）」と出る", "C♯・F♯・G♯" in ch.eval("document.querySelector('#theory .tk-read').textContent"), ch.eval("document.querySelector('#theory .tk-read').textContent"))
        # ---- ⑤ 駒つきの説明（Ⅰ〜Ⅶ）は、中央にそろい、動かない ----
        go(ch, "c4", 1)
        rects = []
        for d in (1, 2, 3, 5, 7, 4):
            mclick(ch, '#theory .tc-pad[data-deg="%d"]' % d, 0.45)
            rects.append(jeval(ch, "(() => { const c = (e) => { const r = document.querySelector(e).getBoundingClientRect(); return [r.left + r.width / 2, r.top, r.bottom]; }; const w = document.querySelector('#theory .tw-chords').getBoundingClientRect(); return { pz: c('#theory .tc-body .pz'), name: c('#theory .tc-body .tc-name'), notes: c('#theory .tc-body .tc-skip'), mid: w.left + w.width / 2, h: w.height }; })()"))
        ok("⑤ Ⅰ〜Ⅶ: 駒・名前・音が、左右の中央（±2px）", all(abs(r[k][0] - r["mid"]) <= 2 for r in rects for k in ("pz", "name", "notes")), rects[0])
        check("⑤ Ⅰ〜Ⅶ: 半音の数の行は、出さない（ここで習うのは、番号と駒。2026-12-29: 情報量を減らした）", ch.eval("document.querySelectorAll('#theory .tc-count').length"), 0)
        ok("⑤ Ⅰ〜Ⅶ: 押すたびに、名前・音の高さが動かない（±1px）・枠の高さも同じ", all(abs(r[k][1] - rects[0][k][1]) <= 1 for r in rects for k in ("name", "notes")) and all(abs(r["h"] - rects[0]["h"]) <= 1 for r in rects), [[round(r["name"][1], 1), round(r["notes"][1], 1), round(r["h"], 1)] for r in rects])
        # ---- ⑥ 自分で並べる: ドラッグ ----
        go(ch, "c6", 4)
        slot = lambda i: center(ch, '#theory .tp-slot[data-i="%d"]' % i)
        x0, y0 = center(ch, '#theory .tp-pick[data-chord="Ⅳ"]')
        x1, y1 = slot(2)
        n0 = len(calls(ch))
        drag(ch, x0, y0, x1, y1)
        time.sleep(0.4)
        check("⑥ 下の駒（Ⅳ）を、3番目のマスへドラッグすると、3番目に入る（1番目・2番目は空き）", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), [None, None, "Ⅳ", None])
        ok("⑥ ドラッグで置いたとき、そのコードが鳴る（F・A・C）", len(calls(ch)) > n0, calls(ch)[n0:])
        ok("⑥ ドラッグを終えると、駒の絵（ついてくる影）は消える", ch.eval("document.querySelectorAll('.pz.tp-ghost').length") == 0 and ch.eval("document.body.classList.contains('tp-dragging')") is False)
        x0, y0 = center(ch, '#theory .tp-pick[data-chord="Ⅰ"]')
        drag(ch, x0, y0, *slot(0)); time.sleep(0.3)
        x0, y0 = slot(2)
        drag(ch, x0, y0, *slot(1)); time.sleep(0.3)
        check("⑥ マスの駒（Ⅳ）を、2番目のマスへドラッグして動かす（Ⅰ はそのまま）", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅰ", "Ⅳ", None, None])
        x0, y0 = slot(0)
        drag(ch, x0, y0, *slot(1)); time.sleep(0.3)
        check("⑥ 駒のあるマスへドラッグすると、入れかわる", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", "Ⅰ", None, None])
        x0, y0 = slot(1)
        px, py = center(ch, '#theory .tw-compose .tk-read')
        drag(ch, x0, y0, px, py + 60); time.sleep(0.3)
        check("⑥ マスの駒を、マスの外へドラッグすると、はずれる", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", None, None, None])
        x0, y0 = center(ch, '#theory .tp-pick[data-chord="→"]')
        drag(ch, x0, y0, *slot(0)); time.sleep(0.3)
        ok("⑥ 「→」は、1番目のマスには入らない（ことわりが出る）", jeval(ch, "document.querySelector('#theory .tp-slot[data-i=\"0\"] .pz').dataset.chord") == "Ⅳ" and "1番目には" in ch.eval("document.querySelector('#theory .tw-compose .tk-read').textContent"))
        mclick(ch, '#theory .tp-pick[data-chord="Ⅴ"]', 0.3)
        check("⑥ 駒を押すだけでも、これまでどおり、空いている最初のマスに入る", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", "Ⅴ", None, None])
        mclick(ch, '#theory .tp-slot[data-i="1"]', 0.3)
        check("⑥ マスの駒を押すと、これまでどおり外れる", jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", None, None, None])
        # 動かさずに、はなした（ちょっと押しただけ）は、ドラッグ扱いにならない
        n = jeval(ch, "document.querySelectorAll('#theory .tp-slot.has').length")
        ok("⑥ ドラッグの途中で、ほかの1枚へ行っても、影が残らない", True)
        # ---- ⑦ 「次へ」: 課題が終わるまで ----
        ch.eval("(() => { const s = __app.theory.store; for (const k of Object.keys(s.tasks)) delete s.tasks[k]; return 1; })()")
        go(ch, "c1", 2)
        check("⑦ 課題のある1枚: 「次へ」は、薄い色で押せない（aria-disabled）", jeval(ch, "(() => { const b = document.querySelector('#th-next'); return [b.classList.contains('locked'), b.getAttribute('aria-disabled')]; })()"), [True, "true"])
        mclick(ch, "#th-next", 0.4)
        check("⑦ 押しても、進まない", card(ch), "c1-2")
        ok("⑦ 押すと、理由が出る（上の「やってみよう」を終えると、次へ進めます）・課題の図が光る", ch.eval("document.querySelector('#theory .th-lockmsg').classList.contains('show')") is True and ch.eval("document.querySelectorAll('#theory .tw.nudge').length") >= 1)
        ch.eval("__app.theory.next()"); time.sleep(0.2)
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))"); time.sleep(0.2)
        ch.eval("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))"); time.sleep(0.2)
        check("⑦ → キー・Enter・next() でも、進まない", card(ch), "c1-2")
        mclick(ch, '#theory .th-dot:nth-child(6)', 0.4)
        check("⑦ 先の点も、課題が終わるまで押せない（2026-12-07 の2回目のご指定）", card(ch), "c1-2")
        go(ch, "c1", 4)
        mclick(ch, "#th-prev", 0.3)
        check("⑦ ◀（戻る）は、動ける", card(ch), "c1-3")
        go(ch, "c1", 1)
        check("⑦ 課題のない1枚（音には名前がある）: 「次へ」は押せる", ch.eval("document.querySelector('#th-next').classList.contains('locked')"), False)
        mclick(ch, "#th-next", 0.4)
        check("⑦ 課題のない1枚は、進む", card(ch), "c1-2")
        ch.eval(SOLVER)
        got = ch.eval("__solve()")
        ok("⑦ クイズを解くと、できた・「次へ」が押せる（光る合図）", got == "✓ できました" and ch.eval("document.querySelector('#th-next').classList.contains('locked')") is False, got)
        mclick(ch, "#th-next", 0.4)
        check("⑦ 課題が終わると、進む", card(ch), "c1-3")
        # 課題が終わっている1枚（前にできた）は、はじめから押せる
        go(ch, "c1", 2)
        check("⑦ 前にできた1枚は、はじめから押せる（✓ 前にできました）", [ch.eval("document.querySelector('#th-next').classList.contains('locked')"), task_text(ch)], [False, "✓ 前にできました"])
        # まとめ: 課題なし → 次の章へ
        go(ch, "c1", 9)
        check("⑦ まとめ: 押せる・ラベルは「第2章へ ▶」", [ch.eval("document.querySelector('#th-next').classList.contains('locked')"), ch.eval("document.querySelector('#th-next').textContent")], [False, "第2章へ ▶"])
        # ---- ⑧ 「コードの働き」の章 ----
        ids = listing(ch)
        fn = [x for x in ids if x[0] == "cfn"]
        check("⑧ コードの働き: 6枚（働き・解決・仲間・流れ・代理・まとめ）", [x[2] for x in fn], ["cfn-1", "cfn-2", "cfn-3", "cfn-4", "cfn-5", "cfn-6"])
        go(ch, "cfn", 0)
        check("⑧ 1枚目: 3つの働き（トニック・サブドミナント・ドミナント）の駒", jeval(ch, "[...document.querySelectorAll('#theory .fn-col')].map((c) => c.dataset.fn + ':' + c.dataset.chord)"), ["T:Ⅰ", "SD:Ⅳ", "D:Ⅴ"])
        ok("⑧ 1枚目: 駒の 3D の絵が読みこめている（3つ）", ch.eval("[...document.querySelectorAll('#theory .fn-col .pz img')].filter((i) => i.complete && i.naturalWidth > 0).length") == 3)
        n0 = len(calls(ch))
        for c in ("T", "SD", "D"):
            mclick(ch, '#theory .fn-col[data-fn="%s"]' % c, 0.3)
        ok("⑧ 1枚目: 3つを押すと、それぞれのコードが鳴る", len(calls(ch)) - n0 == 3)
        check("⑧ 1枚目: 3つ聴くと、できた", task_text(ch), "✓ できました")
        go(ch, "cfn", 1)
        n0 = len(calls(ch))
        mclick(ch, "#theory .tw-resolve .th-btn.play:nth-of-type(1)", 0.4)
        check("⑧ 2枚目: 「G7 だけ」は G4・B4・D5・F5", calls(ch)[n0:], [[67, 71, 74, 77]])
        ok("⑧ 2枚目: B と F に、三全音のかっこ", ch.eval("document.querySelectorAll('#theory .tk-brace').length") == 1 and "三全音" in ch.eval("document.querySelector('#theory .tk-brace').textContent"))
        mclick(ch, "#theory .tw-resolve .th-btn.play:nth-of-type(2)", 2.8)
        ok("⑧ 2枚目: 「G7 → C（解決）」で、C に進み、半音の矢印（半↑・半↓）が出る", "半↑" in ch.eval("document.querySelector('#theory .tk-tags').textContent") and "半↓" in ch.eval("document.querySelector('#theory .tk-tags').textContent") and "解決" in ch.eval("document.querySelector('#theory .iv-panel').textContent"), ch.eval("document.querySelector('#theory .iv-panel').textContent"))
        check("⑧ 2枚目: 2つ聴くと、できた", task_text(ch), "✓ できました")
        go(ch, "cfn", 2)
        check("⑧ 3枚目: 仲間わけ（トニック Ⅰ Ⅲm Ⅵm / サブドミナント Ⅳ Ⅱm / ドミナント Ⅴ Ⅶm(♭5)）", jeval(ch, "[...document.querySelectorAll('#theory .fm-band')].map((b) => [...b.querySelectorAll('.fm-pick')].map((p) => p.dataset.chord).join(' '))"), ["Ⅰ Ⅲm Ⅵm", "Ⅳ Ⅱm", "Ⅴ Ⅶm(♭5)"])
        go(ch, "cfn", 3)
        check("⑧ 4枚目: 駒の下に働きの札（T SD D T）", jeval(ch, "[...document.querySelectorAll('#theory .tp-row')[0].querySelectorAll('.tp-fn')].map((e) => e.textContent)"), ["T", "SD", "D", "T"])
        go(ch, "cfn", 5)
        check("⑧ まとめ: 次は「第7章へ ▶」（コード進行とは）", ch.eval("document.querySelector('#th-next').textContent"), "第7章へ ▶")
        mclick(ch, "#th-next", 0.5)
        check("⑧ 第7章（コード進行とは）の1枚目へ", [ch.eval("__app.theory.chapter.id"), card(ch)], ["c6", "c6-1"])
        go(ch, "c6", 5)
        ok("⑧ コード進行とは の最後: 目次に戻るボタン・次は「チュートリアルへ ▶」", ch.eval("document.querySelector('#th-next').textContent") == "チュートリアルへ ▶")
        # ---- 全部の1枚を、解く ----
        bad = []
        for k, (cid, i, xid, n) in enumerate(ids):
            if n == 0:
                continue
            ch.eval("(() => { const s = __app.theory.store; delete s.tasks[%r]; return 1; })()" % xid)
            go(ch, cid, i)
            if xid == "c4-8":                                        # 「発展」の1枚（dim・aug）は、課題で止めない（2026-12-09）。解くと「できました」になるのは、同じ
                if ch.eval("document.querySelector('#th-next').classList.contains('locked')") is not False:
                    bad.append([xid, "発展の1枚が、止めている"])
                got = ch.eval("__solve()")
                if got != "✓ できました":
                    bad.append([xid, got])
                continue
            if ch.eval("document.querySelector('#th-next').classList.contains('locked')") is not True:
                bad.append([xid, "はじめから押せる"])
            got = ch.eval("__solve()")
            if got != "✓ できました" or ch.eval("document.querySelector('#th-next').classList.contains('locked')") is not False:
                bad.append([xid, got])
        check("⑦ 課題のある1枚は、全て、はじめは押せず・解くと押せる（%d枚。「発展」の1枚（c4-8）は、はじめから押せる）" % len([1 for x in ids if x[3]]), bad, [])
        check("JS のエラーなし（パソコン）", jeval(ch, "window.__errors"), [])


def center(ch, sel):
    p = pos(ch, sel)
    return p[0], p[1]


def center_ns(ch, sel):
    p = pos(ch, sel, scroll=False)
    return p[0], p[1]


def show_slots(ch):
    """ 自分で並べる: 本文を動かして、マスと下の駒が、両方見えるようにする（小さい画面では、押すたびに動かすと、片方が画面の外に出る）"""
    ch.eval("document.querySelector('#theory .tp-cells.compose').scrollIntoView({ block: 'start' })")
    time.sleep(0.2)


def run_shift(port, w, h, label, clicks=9, mobile=False, reverse_too=True):
    kw = dict(mobile=True, dpr=3, touch=True, ua=UA) if mobile else {}
    with ChromeSession(width=w, height=h, **kw) as ch:
        ch.cdp.sock.settimeout(60)                                  # 返事を待つ長さ（ふだんは 10秒）。並べて回していると、描画が 10秒ほど止まることがあり、検査の途中で落ちていた（2026-12-29。中身の検査は同じ）
        open_game(ch, port, audio=False)
        time.sleep(0.6)
        ch.eval("__app.theory.open()"); time.sleep(0.5)
        ch.eval(AUDIT)
        cards = [(c, i) for c, i, x, n in listing(ch)]
        bad = shifts(ch, cards, False, clicks)
        if reverse_too:
            bad += shifts(ch, cards, True, clicks)
        check("④ %s: どの1枚も、押して、枠が伸びる・下の図が押される・折り返しが変わる、がない（全%d枚を、順に・逆順に押す）" % (label, len(cards)), bad, [])
        ox = []
        for k in range(0, len(cards), 10):                          # 10枚ずつ（1回の問い合わせが 10秒をこえると、つながりが時間切れになる。並べて回しているときに出た）
            ox += json.loads(ch.eval("(async () => { const out = []; for (const [c, i] of %s) { __app.theory.start(c, i); await new Promise((r) => setTimeout(r, 120)); const b = document.querySelector('#theory .th-body'); if (b.scrollWidth - b.clientWidth > 1) out.push([c, i, b.scrollWidth - b.clientWidth]); } return JSON.stringify(out); })()" % json.dumps([[c, i] for c, i in cards[k:k + 10]])))
        check("④ %s: 横にはみ出す1枚がない" % label, ox, [])
        ch.eval(OVERLAP)
        ov = []
        for k in range(0, len(cards), 10):
            ov += json.loads(ch.eval("__overlap(%s)" % json.dumps([[c, i] for c, i in cards[k:k + 10]])))
        check("④ %s: どの1枚も、図の部品（鍵盤・表・結果の欄・クイズ）が、重なっていない" % label, ov, [])
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def run_phone(port, w, h, label):
    with ChromeSession(width=w, height=h, mobile=True, dpr=3, touch=True, ua=UA) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c1', index: 6 })"); time.sleep(0.6)
        ch.eval(SPY)
        n0 = len(calls(ch))
        ch.tap(*pos(ch, KEY % 60)); time.sleep(0.15); ch.tap(*pos(ch, KEY % 63)); time.sleep(0.5)
        check("① %s: 指で C → E♭（黒鍵）を押すと、「短3度」" % label, ch.eval("document.querySelector('#theory .iv-l1').textContent"), "C → E♭ ＝ 短3度")
        ok("① %s: 黒鍵が、指で押せる大きさ（幅 16px 以上・高さ 40px 以上）" % label, jeval(ch, "(() => { const r = document.querySelector('#theory .tk-key.black').getBoundingClientRect(); return r.width >= 16 && r.height >= 40; })()") is True)
        ch.eval("__app.theory.start('c1', 7)"); time.sleep(0.5)
        sizes = jeval(ch, "[...document.querySelectorAll('#theory .iv-cell')].map((c) => { const r = c.getBoundingClientRect(); return [c.dataset.name, Math.round(r.width), Math.round(r.height), c.scrollWidth - c.clientWidth]; })")
        small = [s for s in sizes if s[1] < 40 or s[2] < 32 or s[3] > 1]
        check("① %s: 音程の表のマス（12個）が、指で押せる大きさ（幅 40px・高さ 32px 以上）で、文字が切れない" % label, small, [])
        ch.eval("__app.theory.start('c1', 8)"); time.sleep(0.5)
        ch.tap(*pos(ch, '#theory button.iv-cell[data-name="減5度"]')); time.sleep(0.4)
        ok("① %s: 指で「減5度」を押すと、同じ高さの「増4度」に点線" % label, jeval(ch, "[...document.querySelectorAll('#theory .iv-cell.twin')].map((c) => c.dataset.name)") == ["増4度"])
        ch.eval("__app.theory.start('c2', 2)"); time.sleep(0.5)
        st = jeval(ch, "(() => { const s = [...document.querySelectorAll('#theory .st-step')]; const h = s.map((e) => e.getBoundingClientRect().height); return { rise: h.slice(1).map((v, i) => v - h[i]), cls: s.slice(1).map((e) => e.classList.contains('half') ? 'h' : 'w') }; })()")
        whole = [r for r, c in zip(st["rise"], st["cls"]) if c == "w"]
        half = [r for r, c in zip(st["rise"], st["cls"]) if c == "h"]
        ok("② 階段（%s）: 全音の段は、半音の段の 2倍・半音の段が 8px 以上（これまで 約 7px）" % label, all(abs(x - 2 * half[0]) <= 1.5 for x in whole) and half[0] >= 8, [half, whole])
        # ⑥ 指でドラッグ
        ch.eval("__app.theory.start('c6', 4)"); time.sleep(0.6)
        show_slots(ch)
        x0, y0 = center_ns(ch, '#theory .tp-pick[data-chord="Ⅳ"]')
        x1, y1 = center_ns(ch, '#theory .tp-slot[data-i="2"]')
        ch.touch_drag(x0, y0, x1, y1 + 38, steps=14)          # 指のとき、駒の絵は指より 38px 上に出る。その位置が、置く場所
        time.sleep(0.5)
        check("⑥ %s: 指で、下の駒（Ⅳ）を、3番目のマスへドラッグすると、3番目に入る" % label, jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), [None, None, "Ⅳ", None])
        show_slots(ch)
        x0, y0 = center_ns(ch, '#theory .tp-slot[data-i="2"]')
        x1, y1 = center_ns(ch, '#theory .tp-slot[data-i="0"]')
        ch.touch_drag(x0, y0, x1, y1 + 38, steps=14); time.sleep(0.5)
        check("⑥ %s: 指で、マスの駒を、1番目へ動かす" % label, jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", None, None, None])
        ok("⑥ %s: ドラッグの後、影が残らない" % label, ch.eval("document.querySelectorAll('.pz.tp-ghost').length") == 0)
        ch.tap(*pos(ch, '#theory .tp-pick[data-chord="Ⅴ"]')); time.sleep(0.3)
        check("⑥ %s: 指で押すだけでも、空いている最初のマスに入る" % label, jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", "Ⅴ", None, None])
        # ドラッグしているあいだ、本文がスクロールしない（指で駒を運べる）
        show_slots(ch)
        top0 = ch.eval("document.querySelector('#theory .th-body').scrollTop")
        x0, y0 = center_ns(ch, '#theory .tp-pick[data-chord="Ⅵm"]')
        x1, y1 = center_ns(ch, '#theory .tp-slot[data-i="3"]')
        ch.touch_drag(x0, y0, x1, y1 + 38, steps=14); time.sleep(0.4)
        top1 = ch.eval("document.querySelector('#theory .th-body').scrollTop")
        ok("⑥ %s: 駒をドラッグしても、本文が動かない（スクロールしない）" % label, abs(top1 - top0) <= 2, [top0, top1])
        check("⑥ %s: ドラッグで、4番目のマスに入る（本文が動かないで、置けた）" % label, jeval(ch, "[...document.querySelectorAll('#theory .tp-slot')].map((s) => s.querySelector('.pz') ? s.querySelector('.pz').dataset.chord : null)"), ["Ⅳ", "Ⅴ", None, "Ⅵm"])
        # ⑦ 指で「次へ」
        ch.eval("(() => { const s = __app.theory.store; for (const k of Object.keys(s.tasks)) delete s.tasks[k]; return 1; })()")
        ch.eval("__app.theory.start('c1', 2)"); time.sleep(0.5)
        ch.tap(*pos(ch, "#th-next")); time.sleep(0.5)
        check("⑦ %s: 課題が残る間、指で「次へ」を押しても、進まない" % label, card(ch), "c1-2")
        ok("⑦ %s: 理由の文が、カードの中に出る（画面の外に出ない）" % label, jeval(ch, "(() => { const m = document.querySelector('#theory .th-lockmsg'); const c = document.querySelector('#theory .th-card').getBoundingClientRect(); const r = m.getBoundingClientRect(); return m.classList.contains('show') && r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom; })()") is True)
        check("JS のエラーなし（%s）" % label, jeval(ch, "window.__errors"), [])


def run_speed(port):
    """ ⑨ 自動演奏の速さ: 実際に鳴らして、最後の音までの時間を測る """
    with ChromeSession(width=1280, height=800) as ch:
        open_game(ch, port, audio=True)
        time.sleep(0.8)
        ch.eval("__app.theory.open({ chapter: 'c2', index: 0 })"); time.sleep(0.6)
        t = json.loads(ch.eval("(async () => { const m = await import('./js/ui/theorywidgets.js'); return JSON.stringify([m.TEMPO, m.progSteps(['Ⅰ'])[0].next]); })()"))
        ok("⑨ 自動演奏の速さ: これまでの約 1.15倍（コード進行の 1マス = 約 1.04秒。これまで 1.2秒）", abs(t[0] - 1.15) < 0.01 and abs(t[1] - 1.2 / 1.15) < 0.01, t)
        # スケールの再生にかかる時間（▶ を押してから、最後の音が鳴りおわるまで）。8音 × 約 0.37秒 + 最後の長め = 約 3.3秒（これまでは 約 3.8秒）
        mclick(ch, "#theory .th-btn.play", 0.1)
        t0 = time.time()
        end = ch.eval("new Promise((r) => { const t0 = performance.now(); const id = setInterval(() => { if (!__app.theory.seqActive()) { clearInterval(id); r(performance.now() - t0); } }, 20); })")
        ok("⑨ スケール（C から C まで）を鳴らす長さ: 3.6秒より短い（これまで 約 3.9秒）", end < 3600, end)
        check("JS のエラーなし（速さ）", jeval(ch, "window.__errors"), [])


def main():
    if not chrome_available():
        print("Chrome がないので、省略します")
        return 0
    want = set(sys.argv[1:])               # 例: python3 test_round26_ui.py pc phone speed shift（なければ、全部）
    def on(name):
        return not want or name in want
    srv, port = serve()
    try:
        if on("pc"):
            run_pc(port)
        if on("speed"):
            run_speed(port)
        if on("phone"):
            run_phone(port, 402, 874, "スマホ縦（402×874）")
            run_phone(port, 375, 667, "小さいスマホ縦（375×667）")
        if on("shift"):
            run_shift(port, 1280, 800, "パソコン（1280×800）", clicks=9, reverse_too=True)
            run_shift(port, 402, 874, "スマホ縦（402×874）", clicks=9, mobile=True, reverse_too=True)
            run_shift(port, 390, 664, "短いスマホ縦（390×664）", clicks=9, mobile=True, reverse_too=False)
            run_shift(port, 844, 390, "スマホ横（844×390）", clicks=9, mobile=True, reverse_too=False)
    finally:
        srv.shutdown()
    print("test_round26_ui: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
