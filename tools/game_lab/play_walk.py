#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ふだんの遊び（調査ではない、公開ページをそのまま開いたとき）を、初めての人と同じ道すじで、本物の Chrome で歩いて、全部の画面を撮る。見た目の点検用（2026-12-30）。
  調査の画面は study_walk.py。画面の大きさ・自動の候補（折れ方・文字と背景の差・切れ・JS のエラー）は、同じものを使う。
  使い方（どこからでも）:
    python3 tools/game_lab/play_walk.py mac 出力フォルダ                 全部（約6分）
    python3 tools/game_lab/play_walk.py iphone 出力フォルダ first,free    一部だけ
  部分:
    first（起動・はじめてのタイトル・機能の案内）・thC（基礎の 4章の発展〜5章）・thD（6・7章）・tutC tutD（チュートリアル t08〜t13）・select（3つの選ぶ画面）
    melody（メロディーにコードをつける）・trial（チャレンジステージ）・time（タイムアタック）・free（フリープレイ。案内 → ヒント → 8つ置く）・split（場所を分ける・技の詳細）
    menus（音・音量・MENU・プリセット）・lab（コードを作る）・studio（メロディの画面）・howto（使い方）・misc（取り込み・全部開く）
"""
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from study_walk import Walk, SIZES, report                                                 # noqa: E402
from chrome_driver import ChromeSession                                                    # noqa: E402
from game_driver import serve, center, click, drag_piece_to_slot, slot_xy, move_board_piece  # noqa: E402


class Play(Walk):
    def start(self, q="", fresh=True, audio=True):
        """fresh: 保存（進み具合）を消して、はじめて開いた人にする"""
        if fresh and self.ch.eval("location.href").startswith("http"):
            self.ch.eval("localStorage.clear()")
        self.open("cloud=off" + ("&" + q if q else ""))
        if fresh and self.ch.eval("localStorage.length") > 0:
            self.ch.eval("localStorage.clear()")
            self.open("cloud=off" + ("&" + q if q else ""))
        if audio:
            self.press("#btn-start", 0.3)
        else:
            self.ch.eval("__app.begin(false).then(() => true)")
        self.until("__app.state === 'title'", 60)

    def put(self, name, slot, wait=0.35):
        """1つ置く（マウス = ドラッグ・指 = 押して選ぶ → 盤を押す）"""
        if self.touch:
            cid = self.ch.eval("__app.table.byName(%r).id" % name)
            self.press('.pc[data-id="%d"]' % cid)
            x, y = slot_xy(self.ch, slot)
            self.ch.tap(x, y)
        else:
            drag_piece_to_slot(self.ch, name, slot)
        time.sleep(wait)

    def coach(self, name):
        k = 0
        self.until("__app.coach.isOpen", 4)
        while self.ch.eval("__app.coach.isOpen") and k < 16:
            self.shot("%s_coach%d" % (name, k + 1), 0.35)
            self.ch.key("Enter")
            k += 1
            time.sleep(0.2)
        return k


def part_first(w):
    w.open("cloud=off")
    w.shot("splash", 0.6)
    w.press("#btn-start", 0.1)
    w.until("__app.state === 'title'", 60)
    w.shot("title_first", 0.6)
    w.coach("title")
    w.shot("title_after_coach", 1.0)
    w.shot("title_demo", 7.0)
    w.press('#title .menu button[data-act="theory"]'); w.until("__app.theory.isOpen"); w.scroll_shots("theory_home", sel=".th-body", wait=0.6)
    w.press("#th-close"); time.sleep(0.4)
    w.press('#title .menu button[data-act="tutorial"]'); w.until("__app.state === 'slides' || __app.state === 'play'"); w.shot("t00_slides", 0.8)
    w.ch.eval("__app.slides.close()"); w.coach("t00")
    w.shot("t00_play", 0.6)
    w.press("#btn-menu"); w.shot("t00_menu", 0.5)
    w.press('#pause [data-act="title"]'); w.until("__app.state === 'title'"); w.shot("title_second", 1.2)


def theory_cards(w, cid, lo=0, hi=None):
    n = w.ch.eval("__app.theory.chapters.find((c) => c.id === %r).cards.length" % cid)
    for i in range(lo, hi if hi is not None else n):
        w.ch.eval("__app.theory.start(%r, %d)" % (cid, i))
        w.scroll_shots("th_%s_%d" % (cid, i + 1), sel=".th-body", wait=0.35)


def part_thC(w):
    w.start("tour=0")
    w.ch.eval("__app.theory.open()"); time.sleep(0.4)
    theory_cards(w, "c4", 9)
    theory_cards(w, "c5")


def part_thD(w):
    w.start("tour=0")
    w.ch.eval("__app.theory.open()"); time.sleep(0.4)
    theory_cards(w, "cfn")
    theory_cards(w, "c6")


def tutorials(w, ids):
    w.start("tour=0")
    w.ch.eval("__app.save.unlockAll = true; __app.clearDelayOverride = 2600; true")
    for sid in ids:
        w.ch.eval("__app.startStage(__stages.find((s) => s.id === %r), 'tutorial')" % sid)
        time.sleep(0.6)
        k = 1
        while w.ch.eval("__app.slides.isOpen") and k < 12:
            w.scroll_shots("%s_slide%d" % (sid, k), sel=".sl-body", wait=0.3)
            w.press("#sl-next"); k += 1; time.sleep(0.2)
        w.until("__app.state === 'play'")
        w.shot("%s_play" % sid, 0.9)
        sol = w.je("__app.game.stage.solution")
        for j, (slot, nm) in enumerate(sol):
            w.ch.eval("__app.game.place(%d, __app.table.byName(%r).id)" % (slot, nm)); time.sleep(0.25)
            if j == 0:
                w.shot("%s_place1" % sid, 0.3)
        w.shot("%s_goal" % sid, 0.9)
        if w.until("__app.state === 'result'", 12):
            w.scroll_shots("%s_clear" % sid, sel="#result .card", wait=0.5)


def part_tutC(w):
    tutorials(w, ["t08", "t09", "t10"])


def part_tutD(w):
    tutorials(w, ["t11", "t12", "t13"])


def part_select(w):
    w.start("tour=0")
    w.press('#title .menu button[data-act="stages"]'); w.shot("sel_tutorial_first", 0.7)
    w.press("#stages .back"); time.sleep(0.4)
    w.press('#title .menu button[data-act="trial"]'); w.shot("sel_trial_first", 0.7)
    w.press("#stages .back"); time.sleep(0.4)
    w.press('#title .menu button[data-act="melody"]'); w.shot("sel_melody_first", 0.7)
    # いくつか終えた人
    w.ch.eval("""(() => { const s = __app.save; for (const id of ['t00','t01','t02','t04']) s.cleared[id] = { best: 260, at: 1 };
      s.trial = { c01: { best: 512, stars: 2, at: 1 }, c02: { best: 431, stars: 1, at: 1 } }; s.melody = { m01: { best: 1240, stars: 3, match: 0.96, at: 1 }, m02: { best: 610, stars: 1, match: 0.7, at: 1 } }; return true; })()""")
    w.ch.eval("__app.showStages()"); w.shot("sel_tutorial_some", 0.6)
    w.ch.eval("__app.showTrials()"); w.shot("sel_trial_some", 0.6)
    w.ch.eval("__app.showMelodies()"); w.shot("sel_melody_some", 0.6)


def part_melody(w):
    w.start("tour=0")
    w.press('#title .menu button[data-act="melody"]'); time.sleep(0.5)
    w.press('.stage-card[data-stage="m01"]'); w.until("__app.state === 'play'"); w.shot("mel_empty", 1.2)
    w.shot("mel_empty_later", 4.0)
    w.put("Ⅰ", 0); w.shot("mel_1", 0.6)
    w.put("Ⅴ7", 1); w.shot("mel_2_bad", 0.8)
    w.ch.eval("document.querySelectorAll('#melody-roll .mr-col')[1].scrollIntoView()")
    c = center(w.ch, '#melody-roll .mr-col[data-step="1"]')
    if w.touch:
        w.ch.tap(c[0], c[1])
    else:
        click(w.ch, c[0], c[1])
    w.shot("mel_why", 0.8)
    w.place(["Ⅰ", "Ⅵm", "Ⅳ", "Ⅴ", "Ⅰ", "Ⅳ", "Ⅴ", "Ⅰ"]); w.shot("mel_8", 0.8)
    w.press("#btn-melody-done"); w.until("__app.state === 'result'"); w.scroll_shots("mel_result", sel="#result .card", wait=0.6)
    w.press("#result-btns button:nth-child(2)"); w.shot("mel_back", 0.6)
    for k, mid in enumerate(["m02", "m03", "m04", "m05"]):
        w.ch.eval("__app.startStage(__melodies.find((m) => m.id === %r), 'melody')" % mid); w.shot("mel_%s" % mid, 1.0)


def part_trial(w):
    w.start("tour=0")
    w.press('#title .menu button[data-act="trial"]'); time.sleep(0.5)
    w.press('.stage-card[data-stage="c01"]'); w.until("__app.state === 'play'"); w.shot("tr_start", 1.2)
    if w.touch:
        w.press("#guide-toggle"); w.shot("tr_guide_closed", 0.6)
    w.put("Ⅱm", 0); w.put("Ⅴ7", 1); w.shot("tr_2", 0.6)
    if w.ch.eval("!!document.querySelector('#btn-trial-done') && document.querySelector('#btn-trial-done').offsetParent !== null"):
        w.press("#btn-trial-done"); w.shot("tr_not_yet", 0.4)
    w.put("ⅠM7", 2); w.shot("tr_3", 1.6)
    w.place(["Ⅱm", "Ⅴ7", "ⅠM7"], 4); w.shot("tr_ready", 0.9)
    if w.touch:
        w.press("#btn-guide-toggle"); w.shot("tr_ready_guide", 0.6)
    w.ch.eval("__app.game.finishTrial()"); w.until("__app.state === 'result'"); w.scroll_shots("tr_result", sel="#result .card", wait=0.6)
    w.press("#result-btns button:nth-child(2)"); w.shot("tr_bar", 0.6)
    for cid in ("c04", "c06", "c08", "c09"):
        w.ch.eval("__app.startStage(__trials.find((t) => t.id === %r), 'trial')" % cid); w.shot("tr_%s" % cid, 1.0)


def part_time(w):
    w.start("tour=0")
    w.press('#title .menu button[data-act="challenge"]'); w.until("__app.state === 'play'"); w.shot("ta_start", 1.0)
    w.put("ⅣM7", 0); w.shot("ta_1", 0.3)
    w.put("Ⅴ7", 1); w.put("Ⅲm7", 2); w.put("Ⅵm7", 3); w.shot("ta_4", 0.8)
    w.ch.eval("__app.game.timeLeft = 8.4"); w.shot("ta_last10", 0.5)
    w.ch.eval("__app.game.timeLeft = 0.1"); w.until("__app.state === 'result'"); w.scroll_shots("ta_result", sel="#result .card", wait=0.7)
    w.press("#result-btns button:nth-child(2)"); w.shot("ta_bar", 0.6)


def part_free(w):
    w.start()
    w.until("__app.coach.isOpen", 5); w.ch.eval("__app.coach.end('skip')"); time.sleep(0.3)
    w.press('#title .menu button[data-act="free"]'); w.until("__app.state === 'play'"); w.shot("free_empty", 0.6)
    w.coach("free")
    w.shot("free_after_coach", 0.6)
    if w.touch:
        cid = w.ch.eval("__app.table.byName('Ⅰ').id"); w.press('.pc[data-id="%d"]' % cid); w.shot("free_armed", 0.4)
        x, y = slot_xy(w.ch, 0); w.ch.tap(x, y); time.sleep(0.4)
    else:
        w.put("Ⅰ", 0)
    w.shot("free_1", 0.4)
    for k, n in enumerate(["Ⅵm", "Ⅳ", "Ⅴ7", "Ⅰ", "Ⅵm", "Ⅱm7", "Ⅴ7"]):
        w.put(n, k + 1, 0.2)
        w.shot("free_%d" % (k + 2), 0.35)
        if k in (2, 6):
            w.shot("free_%d_later" % (k + 2), 2.6)
    if w.touch:
        w.press("#btn-side-toggle"); w.shot("free_side", 0.5); w.press("#btn-side-toggle")
        w.press("#btn-guide-toggle"); w.shot("free_guide", 0.5); w.press("#btn-guide-toggle")
    w.press("#btn-play"); w.shot("free_stopped", 0.5); w.press("#btn-play")
    w.press("#btn-clear"); w.shot("free_cleared", 0.6)


def part_split(w):
    w.start("tour=0")
    w.ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.7)
    w.place(["ⅣM7", "Ⅲ7", "Ⅵm7", "Ⅰ7"]); w.shot("sp_marusa", 0.8); w.shot("sp_marusa_later", 3.6)
    w.ch.eval("(() => { const t = __app.table; __app.game.placeAt(1, 'R', t.byName('Ⅰ').id); return true; })()"); w.shot("sp_split", 0.8)
    w.ch.eval("(() => { const i = __app.game.analysis.instances.find((x) => !x.overlay) || __app.game.analysis.instances[0]; __app.trickDetail.show(i); return true; })()"); w.scroll_shots("sp_detail", sel="#trickdetail .card", wait=0.6)
    w.ch.eval("__app.trickDetail.close()"); time.sleep(0.4)
    w.place(["Ⅴ7", "Ⅴ7", "Ⅰ", "Ⅰ"]); w.shot("sp_oddity", 0.8)
    w.ch.eval("__app.game.clear()"); w.place(["ⅠM7", "Ⅵ♭M7", "Ⅶ♭7", "Ⅰ", "ⅣM7", "Ⅳm7", "Ⅰ", "→"]); w.shot("sp_colors", 1.0)


def part_menus(w):
    w.start("tour=0")
    w.ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.7)
    w.press("#btn-soundmenu"); w.scroll_shots("mn_sound", sel="#soundmenu", wait=0.4); w.press("#btn-soundmenu")
    w.press("#btn-sound"); w.shot("mn_volume", 0.4); w.press("#btn-sound")
    w.press("#btn-menu"); w.shot("mn_pause", 0.4); w.press("#pause [data-act=resume]")
    w.press("#btn-presets"); w.scroll_shots("mn_preset_empty", sel="#presets .card", wait=0.5)
    w.press("#pm-close"); time.sleep(0.3)
    w.place(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7"])
    w.press("#btn-presets"); w.scroll_shots("mn_preset_4", sel="#presets .card", wait=0.5)
    w.press("#pm-save"); w.shot("mn_preset_saved", 0.5)
    w.press("#pm-close"); time.sleep(0.3)


def part_lab(w):
    w.start("tour=0")
    w.ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.7)
    w.press("#btn-chord-new"); w.shot("lab_new", 0.6)
    w.ch.eval("__app.chordLab.s && 1");
    for m in (60, 64, 67, 71):
        c = w.je("(() => { const e = document.querySelector('#chordlab .cl-keys [data-midi=\"%d\"], #chordlab .cl-keys [data-m=\"%d\"]'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const g = document.querySelector('#chordlab .cl-grid').getBoundingClientRect(), r = e.getBoundingClientRect(); return [g.left + 60, r.top + r.height / 2]; })()" % (m, m))
        if c:
            (w.ch.tap if w.touch else lambda x, y: click(w.ch, x, y))(c[0], c[1]); time.sleep(0.25)
    w.scroll_shots("lab_notes", sel="#chordlab .card", wait=0.4)
    w.press("#cl-save"); w.shot("lab_saved", 0.8)
    if w.ch.eval("__app.chordLab.isOpen"):
        w.ch.eval("__app.chordLab.close(true)")
    time.sleep(0.4); w.shot("lab_tray", 0.4)
    cid = w.ch.eval("__app.table.byName('Ⅱm7').id")
    w.ch.eval("document.querySelector('.pc[data-id=\"%d\"]').scrollIntoView({ inline: 'center' })" % cid); time.sleep(0.3)
    c = center(w.ch, '.pc[data-id="%d"]' % cid)
    if w.touch:
        w.ch.touch_event("touchStart", [c]); time.sleep(0.8); w.ch.touch_event("touchEnd", [])
    else:
        w.ch.mouse("mousePressed", c[0], c[1], buttons=2); w.ch.eval("document.querySelector('.pc[data-id=\"%d\"]').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: %f, clientY: %f }))" % (cid, c[0], c[1]))
    w.shot("lab_context", 0.4)
    w.ch.eval("__app.chordLab && __app.chordMenu && __app.chordMenu.close && __app.chordMenu.close()")


def part_studio(w):
    w.start("tour=0")
    w.ch.eval("__app.startStage(__free(), 'free')"); time.sleep(0.7)
    w.press("#btn-studio"); w.shot("st_noboard", 0.6); w.press("#ms-close"); time.sleep(0.3)
    w.place(["ⅣM7", "Ⅴ7", "Ⅲm7", "Ⅵm7", "Ⅱm7", "Ⅴ7", "ⅠM7", "Ⅰ7"])
    w.press("#btn-studio"); w.shot("st_empty", 0.6)
    w.press("#ms-auto"); w.scroll_shots("st_auto", sel="#studio .card", wait=0.8)
    w.press("#ms-close"); w.shot("st_back", 0.8)


def part_howto(w):
    w.start("tour=0")
    w.press("#btn-howto-title"); w.until("__app.howto.isOpen")
    n = w.ch.eval("__app.howto.pages.length")
    for k in range(n):
        w.ch.eval("__app.howto.close(); __app.howto.open(%d)" % k)
        w.scroll_shots("ho_%02d" % (k + 1), sel="#howto .ht-body", wait=0.5)


def part_misc(w):
    w.start("tour=0")
    w.ch.eval("document.body.classList.add('web-only')")
    w.shot("ms_title_web", 0.5)
    w.ch.eval("__app.libImport.open()"); w.scroll_shots("ms_import", sel="#libimport .card", wait=0.5); w.ch.eval("__app.libImport.close()"); time.sleep(0.3)
    w.press("#btn-unlock"); w.shot("ms_unlock", 0.4)


PARTS = {"first": part_first, "thC": part_thC, "thD": part_thD, "tutC": part_tutC, "tutD": part_tutD, "select": part_select, "melody": part_melody, "trial": part_trial, "time": part_time,
         "free": part_free, "split": part_split, "menus": part_menus, "lab": part_lab, "studio": part_studio, "howto": part_howto, "misc": part_misc}


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in SIZES:
        print(__doc__)
        return 2
    size, out = sys.argv[1], sys.argv[2]
    parts = sys.argv[3].split(",") if len(sys.argv) > 3 else list(PARTS)
    _, port = serve()
    kw = SIZES[size]
    log = []
    for p in parts:                                     # 部分ごとに、新しいブラウザ（保存なし = はじめての人）
        t0 = time.time()
        with ChromeSession(**kw) as ch:
            w = Play(ch, port, os.path.join(out, p), bool(kw.get("touch")))
            try:
                PARTS[p](w)
            except Exception as e:
                print("  !! %s の途中で止まった: %s" % (p, str(e)[:300]))
                try:
                    w.shot("stopped")
                except Exception:
                    pass
            for r in w.log:
                r["f"] = p + "/" + r["f"]
            log += w.log
        print("%s %s: %d秒・%d枚" % (size, p, time.time() - t0, w.n), flush=True)
    report(log)
    return 0


if __name__ == "__main__":
    sys.exit(main())
