#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
調査モードの分析の道具（tools/game_lab/analyze_study.py）のテスト。にせの記録（ゲームが残す形そのまま）を作って、点・ゲイン・級・区分・時間・再開のまとめ・テストの記録の除外・出力を確かめる。
Chrome は使わない。
実行:  python3 tools/host_tests/test_analyze_study.py
"""
import csv
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "tools", "game_lab"))
import analyze_study as A  # noqa: E402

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


def L(t, e, **kw):
    d = {"t": t, "e": e}
    d.update(kw)
    return d


CH = ["c1", "c1", "c1", "c1", "c2", "c3", "c4", "c4", "t01", "tut", "tut", "tut"]
LV = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]


def answers(kind, n_correct, t0=0):
    out = []
    for k, ch in enumerate(CH):
        ok_ = k < n_correct
        out.append(L(t0 + k * 1000, "study_answer", kind=kind, id="T%02d-%s" % (k + 1, "A"), tpl="T%02d" % (k + 1), ch=ch, lv=LV[k], choice=0 if ok_ else (None if k % 3 == 0 else 1), text="x", correct=1 if ok_ else 0, pos=k % 5, ms=4000))
    return out


def full_session(pid, mode="main", at="2026-12-20T10:00:00.000Z", pre=5, mid=3, post=10, dev=False, finished=True, forms=("A", "B"), melodies=("m01", "sm3"), bank="k4-x"):
    ls = [L(0, "session", cohort="study", pid=pid, at=at, w=390, h=844, touch=True, ua="iPhone", study=mode),
          L(1, "study_start", mode=mode, pid=pid, forms=list(forms), melodies=list(melodies), bank=bank, survey="s2-x", consent="c2-x", dev=1 if dev else 0)]
    t = 10000
    for ph in ["bg", "pre_ops", "pre_test", "pre_prac", "learn_theory", "mid", "learn_tutorial", "selfpost", "post_prac", "post_test", "post_survey", "result"]:
        ls.append(L(t, "study_phase", phase=ph, resumed=0))
        if ph == "bg":
            ls.append(L(t + 10, "study_survey", key="bg", page="bg1", answers={"M1": 5, "M2": 5, "M3": 2, "M4": 2, "M5": 1, "M6": 2, "M7": 1}))
            ls.append(L(t + 20, "study_survey", key="bg", page="bg2", answers={"K2": 1, "K3": 1, "K5": 3, "S1": 2, "S2": 2}))          # 学ぶ前の自信は、背景の 2ページ目
        if ph == "pre_ops":
            ls.append(L(t + 100, "study_ops", complete=1, ms=95000, place=5, move=2, remove=1, firstPlace=8000, firstMove=41000, firstRemove=70000))          # 操作の練習（2026-12-23 の 5回目）
        if ph == "pre_test":
            ls += answers("pre", pre, t)
        if ph == "pre_prac":
            ls.append(L(t + 100, "study_practical", kind="pre", melody=melodies[0], board=["Ⅰ"] * 8, clash=4, mixed=1, good=1, perfect=2, fit=3, held=2, techs=[], score=0, match=0.5, verdicts=[], ms=60000))
        if ph == "mid":
            ls += [x for x in answers("mid", mid, t)][:4]
        if ph == "learn_tutorial":
            ls.append(L(t + 50, "study_stage_done", id="t00", ms=40000))
            ls.append(L(t + 60, "study_skip", id="t01", ms=300000))
        if ph == "post_prac":
            ls.append(L(t + 100, "study_practical", kind="post", melody=melodies[1], board=["Ⅰ"] * 8, clash=1, mixed=0, good=3, perfect=4, fit=7, held=6, techs=["王道進行", "ツーファイブワン"], score=900, match=0.9, verdicts=[], ms=50000))
        if ph == "selfpost":
            ls.append(L(t + 10, "study_survey", key="selfpost", page="self2", answers={"S1": 5, "S2": 4}))
        if ph == "post_test":
            ls += answers("post", post, t)
        if ph == "post_survey":
            ans = {"P1": 6, "P3": 3, "P4": 4, "P5": 4, "F1": "迷った", "F2": ""}
            ls.append(L(t + 10, "study_survey", key="post", page="post1", answers=ans))
        t += 120000 if ph in ("learn_theory",) else 60000
    if dev:
        ls.append(L(t, "study_dev_jump", to="result"))
    if finished:
        ls.append(L(t + 1000, "study_end", total=30))
        ls.append(L(t + 1100, "end_rec", n=1))
    else:
        ls.append(L(t + 1000, "vis", hidden=1))
    return ls


def write(dirpath, name, lines):
    with open(os.path.join(dirpath, name), "w", encoding="utf-8") as f:
        for l in lines:
            f.write(json.dumps(l, ensure_ascii=False) + "\n")


def main():
    with tempfile.TemporaryDirectory() as d:
        write(d, "a.jsonl", full_session("P1000", "main", "2026-12-20T10:00:00.000Z"))
        # 同じ番号で、途中で閉じて、続きから（2つの記録 = 1人）
        s1 = full_session("P1001", "pilot", "2026-12-20T11:00:00.000Z", finished=False)
        s1 = [x for x in s1 if x["t"] < 400000]
        s2 = [L(0, "session", cohort="study", pid="P1001", at="2026-12-20T12:00:00.000Z", w=390, h=844, touch=True, ua="iPhone", study="pilot"), L(1, "study_resume", pid="P1001", phase="pre_test", mode="pilot")]
        write(d, "b1.jsonl", s1)
        write(d, "b2.jsonl", s2)
        write(d, "t.jsonl", full_session("T1", "pilot", "2026-12-20T09:00:00.000Z"))                   # 参加者番号が T で始まる = テスト
        write(d, "dev.jsonl", full_session("P9999", "pilot", "2026-12-20T09:30:00.000Z", dev=True))          # ?dev=1 の人
        write(d, "old.jsonl", [L(0, "session", cohort="novice", pid="B01", at="2026-12-01T00:00:00Z"), L(5, "board", slot=0, id="Ⅰ")])   # 調査ではない記録（?rec）
        files = A.paths_from([d])
        people, rs = A.analyze_files(files, min_minutes=5)
        check("調査の記録だけ・テストの記録（T・dev）は除く: 2人（P1000・P1001）", [r["pid"] for r in rs], ["P1000", "P1001"])
        people2, rs2 = A.analyze_files(files, include_test=True)
        check("--include-test: 4人", sorted(r["pid"] for r in rs2), ["P1000", "P1001", "P9999", "T1"])
        r = rs[0]
        check("P1000: 事前 5・途中 3・事後 10", [r["pre"]["correct"], r["mid"]["correct"], r["post"]["correct"]], [5, 3, 10])
        check("P1000: 差 5・ゲイン (10 − 5) ÷ 7", [r["diff"], round(r["gain"], 4)], [5, round(5 / 7, 4)])
        check("P1000: 級（事前 5点 = 4級 → 事後 10点 = 2級）", [r["levelPre"], r["levelPost"]], [4, 2])
        check("P1000: 実技の合った場所 3 → 7（◎ + ○。fit）・ぶつかる場所 4 → 1・△も含めた数 5 → 1", [r["fitPre"], r["fitPost"], r["clashPre"], r["clashPost"], r["unfitPre"], r["unfitPost"]], [3, 7, 4, 1, 5, 1])
        check("P1000: 音楽的訓練の点 19（M1・M2 は 8 − 5 = 3・M3〜M7 は 番号 + 1）", r["mt"], 19)
        ok("P1000: SUS は、もう出さない", "sus" not in r)
        check("P1000: 区分 ②（経験あり: M3 = 2年・理論: K3 = 聞いたことはある → なし）", [r["exp"], r["theory"], r["group"]], [True, False, 2])
        check("P1000: 状態は 完了・形 A → B・メロディ m01 → sm3", [r["status"], r["forms"], r["melodies"]], ["完了", ["A", "B"], ["m01", "sm3"]])
        check("P1000: 長くのばす音が、コードの音に入っている場所（held。学習で習う見方）2 → 6", [r["heldPre"], r["heldPost"]], [2, 6])
        check("P1000: 自由記述・P1・自己評価（学ぶ前 = 背景の 2ページ目・学んだ後 = 別のページ）", [r["free"]["F1"], r["P"]["P1"], r["selfPre"]["S1"], r["selfPost"]["S1"]], ["迷った", 6, 2, 5])
        check("P1000: ステージ 1つ・とばした 1回", [r["stages"], r["skips"]], [[("t00", 40000)], 1])
        check("P1000: レベルごと Lv.1 = 事前 2/2・Lv.3 = 事前 1/2（5問正解のうち）", [r["pre"]["byLv"][1], r["pre"]["byLv"][3]], [[2, 2], [1, 2]])
        check("P1000: 段階の時間（理論の基礎 = 2分）", r["minutes"]["learn_theory"], 2.0)
        check("P1000: 操作の練習の記録（できた・95秒・置く 5・動かす 2・外す 1）・段階の時間が取れている", [r["ops"] and r["ops"]["complete"], r["ops"] and r["ops"]["ms"], r["ops"] and [r["ops"]["place"], r["ops"]["move"], r["ops"]["remove"]], r["minutes"].get("pre_ops", 0) > 0], [1, 95000, [5, 2, 1], True])
        check("P1001: 途中までの記録にも、操作の練習が入っている", rs[1]["ops"] is not None and rs[1]["ops"]["complete"] == 1, True)
        ok("P1000: 全体の時間が、段階の合計", abs(r["total"] - sum(r["minutes"].values())) < 0.2)
        q = rs[1]
        check("P1001: 2つの記録が、1人にまとまる（再開 1回）", [q["sessions"], q["flags"]["resumed"]], [2, 1])
        check("P1001: 最後まで終えていない → 状態は「途中」", q["status"], "途中")
        check("P1001: 事前のテストまでの答えが、入っている（事後は、なし）", [q["pre"]["answered"], q["post"]["answered"], q["gain"]], [12, 0, None])
        # 出力
        out = os.path.join(d, "out")
        A.write_outputs(rs, people, out, 7)
        for fn in ["study_report.md", "study_participants.csv", "study_answers.csv", "growth_P1000.html", "growth_P1001.html"]:
            ok("出力: %s" % fn, os.path.exists(os.path.join(out, fn)))
        rows = list(csv.reader(open(os.path.join(out, "study_participants.csv"), encoding="utf-8-sig")))
        check("CSV: 見出し + 2人", len(rows), 3)
        col = {c: i for i, c in enumerate(rows[0])}
        check("CSV: P1000 の 事前・事後・ゲイン・級・合った場所・区分・MT", [rows[1][col[k]] for k in ("pre", "post", "gain", "level_pre", "level_post", "fit_pre", "fit_post", "group", "mt")], ["5", "10", "0.714", "4", "2", "3", "7", "2", "19"])
        check("CSV: 操作の練習の列（できた 1・95秒・置く 5・動かす 2・外す 1）・段階の時間の列 min_pre_ops", [rows[1][col[k]] for k in ("ops_complete", "ops_sec", "ops_place", "ops_move", "ops_remove")] + [rows[1][col["min_pre_ops"]] != ""], ["1", "95", "5", "2", "1", True])
        check("CSV: 末尾に足した列（held・つけたコード進行の点と技・問題集の版）", [rows[0][col["held_pre"]:col["held_pre"] + 7], [rows[1][col[k]] for k in ("held_pre", "held_post", "prac_score_pre", "prac_score_post", "prac_techs_pre", "prac_techs_post", "bank")]], [["held_pre", "held_post", "prac_score_pre", "prac_score_post", "prac_techs_pre", "prac_techs_post", "bank"], ["2", "6", "0", "900", "", "王道進行・ツーファイブワン", "k4-x"]])
        ok("CSV: SUS の列は、ない・P2 の列も、ない", "sus" not in col and "P2" not in col and "fit_pre" in col and "pre_reached" in col)
        ans = list(csv.reader(open(os.path.join(out, "study_answers.csv"), encoding="utf-8-sig")))
        ok("答えの CSV: P1000 の 事前 12 + 途中 4 + 事後 12 = 28 行（+ P1001 の 事前 12 + 途中 4 = 16 行）+ 見出し", len(ans) == 1 + 28 + 16, str(len(ans)))
        html_text = open(os.path.join(out, "growth_P1000.html"), encoding="utf-8").read()
        ok("成長カード: メロディにつけた進行の得点（0点 → 900点）・「仮のしきい値」と書かない（1人目の前に決めた）", "0点 → 900点" in html_text and "仮の" not in html_text)
        ok("成長カード: 事前 5・事後 10・級・合った場所（3 → 7）・曲線", "成長カード" in html_text and "5</b>/12" in html_text and "10</b>/12" in html_text and "4級" in html_text and "3か所 → 7か所" in html_text and "<polyline" in html_text)
        card = A.growth_html(dict(rs[0], pre=dict(rs[0]["pre"], byLv={1: [0, 2], 2: [0, 2]})))
        ok("成長カード: 事前テストで出さなかったレベルは「出題なし」（0/0 と書かない）・学習の時間は整数の分", "出題なし → 2/2" in card and "0/2 → 2/2" in card and "0/0" not in card and "音楽理論の基礎 2分" in card, card[card.find("Lv.1"):][:300])
        ok("成長カード: 右の端の文字（学んだ後）が、図の幅に入る・差は符号つき", 'viewBox="0 0 340 140"' in html_text and 'x="290"' in html_text and "差 <b>+5</b>" in html_text)
        ok("成長カード: 長くのばす音がコードの音に入っている場所（2か所 → 6か所）・確認クイズ（「短いテスト」とは書かない）", "2か所 → 6か所" in html_text and "確認クイズ" in html_text and "短いテスト" not in html_text)
        md = open(os.path.join(out, "study_report.md"), encoding="utf-8").read()
        ok("レポート: 「合った場所」がゆるいことと、「長い音が合った場所」で見ることの注意・問題集の版が1つなら、版の注意は出ない", "長い音が合った場所" in md and "ゆるい" in md and "問題集の版が、記録によって違います" not in md)
        ok("レポート: 操作の練習の節（できた・途中で終えた・時間・回数）", all(x in md for x in ["## 操作の練習", "3つともできた", "かかった時間 平均 95秒", "置く 5.0・動かす 2.0・外す 1.0"]), md[md.find("## 操作の練習"):md.find("## 操作の練習") + 400])
        head = next(x for x in md.split("\n") if x.startswith("| 番号")); row = next(x for x in md.split("\n") if x.startswith("| P1000 "))
        cells = dict(zip([c.strip() for c in head.strip("|").split("|")], [c.strip() for c in row.strip("|").split("|")]))
        check("レポートの表: 列の数がそろう・合った場所 3→7・つけた進行の得点 0→900・ぶつかる場所 4→1・長い音 2→6", [head.count("|") == row.count("|"), cells["合った場所"], cells["つけた進行の得点"], cells["ぶつかる場所"], cells["長い音が合った場所"]], [True, "3→7", "0→900", "4→1", "2→6"])
        ok("レポート: 1人ずつ・区分ごと・形の難しさ・レベルごと・合った場所", all(s in md for s in ["## 1人ずつ", "## 区分ごと", "## 形（A / B）", "## レベルごと", "合った場所", "P1000", "② 経験あり・理論なし"]))
        # 級・ゲイン・点の関数
        check("級の表: 0〜12点", [A.level_of(c) for c in range(13)], [6, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1])
        check("ゲイン: 事前が満点なら None・0 → 12 は 1", [A.gain_of(12, 12, 12), A.gain_of(0, 12, 12)], [None, 1.0])
        # 質問の版が s1・s2（原本のとおり。M1・M2 は否定の文）は 8 − 答え / s3（2026-12-23 から。肯定の文）は、答えのまま
        check("音楽的訓練（s2: 否定の文）: 最低 7（M1・M2 = 7 → 1点に反転）・最高 49・そろわないと None", [A.mt_score({"M1": 7, "M2": 7, "M3": 0, "M4": 0, "M5": 0, "M6": 0, "M7": 0}, "s2-2026-12-22"), A.mt_score({"M1": 1, "M2": 1, "M3": 6, "M4": 6, "M5": 6, "M6": 6, "M7": 6}, "s2-2026-12-22"), A.mt_score({"M1": 1}, "s2-2026-12-22")], [7, 49, None])
        check("音楽的訓練（s3: 肯定の文）: 最低 7（M1・M2 = 1）・最高 49（M1・M2 = 7）・反転しない", [A.mt_score({"M1": 1, "M2": 1, "M3": 0, "M4": 0, "M5": 0, "M6": 0, "M7": 0}, "s3-2026-12-23"), A.mt_score({"M1": 7, "M2": 7, "M3": 6, "M4": 6, "M5": 6, "M6": 6, "M7": 6}, "s3-2026-12-23")], [7, 49])
        check("音楽的訓練: 版が分からないとき（None）は、新しい版として、反転しない", A.mt_score({"M1": 7, "M2": 7, "M3": 0, "M4": 0, "M5": 0, "M6": 0, "M7": 0}), 19)
        check("区分: ③ 理論あり（経験あり・K3 説明できる・K2 分かる・事前 9）/ 4（経験なし・理論あり）", [A.axes({"M3": 4, "M6": 0, "K2": 4, "K3": 3}, 9, 7)[2], A.axes({"M3": 0, "M6": 0, "K2": 4, "K3": 3}, 9, 7)[2]], [3, 4])
        check("短すぎる記録の目安（15分）", A.summarize(people[0], 7, 999)["status"], "短すぎ")
        # 自動で受け取ったファイルの名前: 調査の記録は、study（以前は x）
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        import rec_collect
        rows = [(0, {"e": "session", "cohort": "study", "pid": "P1000", "at": "2026-12-20T10:00:00"}), (1, {"e": "study_start"})]
        check("受け取ったファイルの名前に、調査の印（study）と参加者番号が入る", ["_study_P1000_" in rec_collect.file_name("abcdef123456", rows), "_x_" in rec_collect.file_name("abcdef123456", rows)], [True, False])
    # 操作の練習を足す前の記録（study_ops がない）も、読める
    with tempfile.TemporaryDirectory() as d2:
        write(d2, "n.jsonl", [x for x in full_session("P2000", "main", "2026-12-21T10:00:00.000Z") if x["e"] != "study_ops"])
        _, rs3 = A.analyze_files(A.paths_from([d2]), min_minutes=5)
        check("操作の練習の記録がない記録（前の版）も読める: ops は None・状態は 完了", [rs3[0]["ops"], rs3[0]["status"]], [None, "完了"])
        out3 = os.path.join(d2, "out")
        A.write_outputs(rs3, A.analyze_files(A.paths_from([d2]), min_minutes=5)[0], out3, 7)
        rows3 = list(csv.reader(open(os.path.join(out3, "study_participants.csv"), encoding="utf-8-sig")))
        c3 = {c: i for i, c in enumerate(rows3[0])}
        check("前の版の記録: CSV の操作の練習の列は、空", [rows3[1][c3[k]] for k in ("ops_complete", "ops_sec", "ops_place", "ops_move", "ops_remove")], [""] * 5)
        ok("前の版の記録: 報告に、操作の練習の節は出ない", "## 操作の練習" not in open(os.path.join(out3, "study_report.md"), encoding="utf-8").read())
    # 「完了」の決まり・時間・同じ番号で2回始めた記録（2026-12-29）
    with tempfile.TemporaryDirectory() as d5:
        write(d5, "p1.jsonl", full_session("P5001", "pilot", "2026-12-29T10:00:00.000Z", finished=False))                                  # 結果の画面で、ページを閉じた人
        cut = full_session("P5002", "main", "2026-12-29T11:00:00.000Z", finished=False)
        k = next(i for i, x in enumerate(cut) if x["e"] == "study_phase" and x["phase"] == "post_survey")
        write(d5, "p2.jsonl", cut[:k + 1])                                                                                                       # 最後の質問に答えずに、閉じた人
        trial = full_session("P5003", "main", "2026-12-29T12:00:00.000Z", pre=1, finished=False)
        write(d5, "p3a.jsonl", [x for x in trial if x["t"] < 190000])                                                                            # 同じ番号で、試しに開いた記録（事前テストまで。正解 1）
        write(d5, "p3b.jsonl", full_session("P5003", "main", "2026-12-29T13:00:00.000Z", pre=6, post=9))                                        # そのあと、本人が最初から（最後まで）
        write(d5, "p4a.jsonl", full_session("P5004", "main", "2026-12-29T14:00:00.000Z", pre=4, post=8))                                        # 最後まで終えたあとに
        write(d5, "p4b.jsonl", [x for x in full_session("P5004", "main", "2026-12-29T18:00:00.000Z", pre=12, finished=False) if x["t"] < 190000])    # 同じリンクを、もう一度開いて同意した記録
        ppl, rs5 = A.analyze_files(A.paths_from([d5]), min_minutes=5)
        by = {r["pid"]: r for r in rs5}
        check("結果の画面で閉じた人（study_end なし）も「完了」・最後の質問に答えていない人は「途中」", [by["P5001"]["status"], by["P5002"]["status"]], ["完了", "途中"])
        check("同じ番号で2回始めた: 一番先まで進んだ回だけを使う（試しに開いた記録と、混ぜない）", [[by[q]["flags"]["runs"], by[q]["sessions"], by[q]["pre"]["correct"], by[q]["post"]["correct"], by[q]["status"]] for q in ("P5003", "P5004")], [[2, 1, 6, 9, "完了"], [2, 1, 4, 8, "完了"]])
        one = by["P5001"]
        ok("時間: 同意を押してから最後の質問まで（番号のページを入れて、結果・自由は入れない）", abs(one["core"] - (sum(v for q, v in one["minutes"].items() if q not in ("result", "free")) + (10000 - 1) / 60000.0)) < 0.02, str([one["core"], one["minutes"]]))
        check("同じ番号で2回始めても、時間は足されない", round(by["P5003"]["core"], 1), round(by["P5001"]["core"], 1))
        out5 = os.path.join(d5, "out")
        A.write_outputs(rs5, ppl, out5, 7)
        md5 = open(os.path.join(out5, "study_report.md"), encoding="utf-8").read()
        ok("報告: 2回始めた人の番号が出る・完了と時間の決まりが書いてある", all(x in md5 for x in ["P5003（2回）", "P5004（2回）", "最後の質問まで答えた人", "時間(分。最後の質問まで)"]) and "P5001（" not in md5)
        r5 = list(csv.reader(open(os.path.join(out5, "study_participants.csv"), encoding="utf-8-sig")))
        c5 = {c: i for i, c in enumerate(r5[0])}
        check("CSV: 同意から最後の質問までの時間（min_core）と、始めた回数（runs）の列", [c5["runs"] == c5["min_core"] + 1, [x[c5["runs"]] for x in r5[1:]]], [True, ["1", "1", "2", "2"]])
        a5 = [x for x in csv.reader(open(os.path.join(out5, "study_answers.csv"), encoding="utf-8-sig")) if x[0] == "P5003" and x[1] == "pre"]
        check("答えの CSV も、使った回だけ（事前の正解 6）", sum(int(x[6]) for x in a5), 6)
    # 問題集の版がちがう記録がまざったとき（k2 の Lv.6 は、学習の範囲の外だった。2026-12-29）・held のない前の記録
    with tempfile.TemporaryDirectory() as d6:
        write(d6, "a.jsonl", full_session("P6001", "main", "2026-12-28T10:00:00.000Z", bank="k2-old", melodies=("m01", "m02")))
        write(d6, "b.jsonl", [{k: v for k, v in x.items() if k != "held"} for x in full_session("P6002", "main", "2026-12-30T10:00:00.000Z")])
        ppl6, rs6 = A.analyze_files(A.paths_from([d6]), min_minutes=5)
        md6 = A.md_report(rs6, 7)
        ok("報告: 問題集の版が違う記録がまざると、そのことと理由（前の版の Lv.6 は、学習で扱っていない内容）を書く", "問題集の版が、記録によって違います" in md6 and "k2-old・k4-x" in md6 and "裏コード" in md6)
        check("held のない記録も読める（空のまま）", [rs6[1]["heldPre"], rs6[1]["heldPost"]], [None, None])
        A.write_outputs(rs6, ppl6, os.path.join(d6, "out"), 7)
        r6 = list(csv.reader(open(os.path.join(d6, "out", "study_participants.csv"), encoding="utf-8-sig")))
        check("held のない記録: CSV の列は空", r6[2][r6[0].index("held_pre")], "")
    # 進め方の版（2026-12-30: 課題の時間の上限・テストの鍵盤）。最初の版（r1）の人も、平均に入れる。何が違うかと、その人を除いた差も出す
    with tempfile.TemporaryDirectory() as d7:
        write(d7, "a.jsonl", full_session("P7001", "pilot", "2026-12-29T10:00:00.000Z"))
        new = full_session("P7002", "main", "2026-12-30T10:00:00.000Z")
        for x in new:
            if x["e"] == "study_start":
                x.update(rev="r3-2026-12-30", taskMs=600000)
            if x["e"] == "study_answer":
                x["keys"] = 3
            if x["e"] == "study_practical":
                x.update(timeup=1 if x["kind"] == "pre" else 0, placed=6)
                x["board"] = ["Ⅰ"] * 6 + ["", ""]
        write(d7, "b.jsonl", new)
        ppl7, rs7 = A.analyze_files(A.paths_from([d7]), min_minutes=5)
        A.write_outputs(rs7, ppl7, os.path.join(d7, "out"), 7)
        md7 = open(os.path.join(d7, "out", "study_report.md"), encoding="utf-8").read()
        ok("報告: 最初の版（r1）の人も平均に入ると書く・違いの3つが出る・「別に書く」「平均せず」とは書かない", "P7001 は、最初の版（r1）で受けた人です。**平均には、この人も入れています**（「全体」の表に、除いた差も並べました）" in md7 and all(x in md7 for x in ["①課題に時間の上限がなく", "②知識テストに、音だけの鍵盤がない", "③学習の説明が"]) and "平均せず" not in md7 and "別に書いて" not in md7)
        ok("報告: 最初の版の人の課題の時間と、今の上限（記録から 10分）との比べ", "P7001 の課題の時間: メロディ（事前） 1.0分・メロディ（事後） 0.8分。どれも、今の上限（10分）より短い" in md7, md7[md7.find("の課題の時間") - 10:][:160])
        ok("報告: 時間の上限で終わった課題（上限は、記録に残った 10分）", "P7002（メロディ（事前）。上限 10分）" in md7)
        tot = {x.split("|")[1].strip(): [c.strip() for c in x.strip("|").split("|")] for x in md7[md7.index("## 全体"):].split("\n## ")[0].split("\n") if x.startswith("| ")}
        check("報告: 全体の表に、2人とも入る（知識テスト: 前 5 → 後 10・差 +5・上がった人 2人）・除いた差（1人）も並ぶ", tot["知識テスト（12問）"], ["知識テスト（12問）", "2", "5.0（5〜5）", "10.0（10〜10）", "+5.0", "2人", "+5.0（1人）"])
        check("報告: 全体の表の、ほかの数（合った場所・長い音・つけた進行・自信）", [tot[k][1:5] for k in ("メロディに合った場所（8か所）", "長い音が合った場所（8か所）", "つけた進行の得点", "自信: コード進行を考えて並べる（7段階）")], [["2", "3.0（3〜3）", "7.0（7〜7）", "+4.0"], ["2", "2.0（2〜2）", "6.0（6〜6）", "+4.0"], ["2", "0（0〜0）", "900（900〜900）", "+900"], ["2", "2.0（2〜2）", "5.0（5〜5）", "+3.0"]])
        r7 = list(csv.reader(open(os.path.join(d7, "out", "study_participants.csv"), encoding="utf-8-sig")))
        c7 = {c: i for i, c in enumerate(r7[0])}
        check("CSV: 末尾の列（時間の上限・課題の時間）", r7[0][-6:], ["task_limit_min", "min_task_prac_pre", "min_task_prac_post", "min_task_build_pre", "min_task_build_post", "min_hidden"])
        check("CSV: 版・時間の上限で終わった・上限・課題の時間。最初の版の人は、鍵盤と上限の列が空", [[x[c7[k]] for k in ("rev", "timeup_prac_pre", "timeup_prac_post", "timeup_build_pre", "keys_pre", "task_limit_min", "min_task_prac_pre", "min_task_prac_post", "min_task_build_pre")] for x in r7[1:]], [["r1", "0", "0", "", "", "", "1.0", "0.83", ""], ["r3-2026-12-30", "1", "0", "", str(3 * 12), "10.0", "1.0", "0.83", ""]])
        # 最初の版の人が、今の上限より長くかかった課題は、そう書く・最初の版の人だけのときは、除いた差の列は出ない
        slow = [dict(x, ms=660000) if x["e"] == "study_practical" and x["kind"] == "post" else x for x in full_session("P7003", "pilot", "2026-12-29T10:00:00.000Z")]
        write(d7, "a.jsonl", slow)
        _, only = A.analyze_files([os.path.join(d7, "a.jsonl")], min_minutes=5)
        md8 = A.md_report(only, 7)
        ok("報告: 上限を超えた課題の名前が出る・1人だけのときも全体の表が出て、除いた差の列は出ない", "今の上限（10分）を超えたもの: メロディ（事後）" in md8 and "## 全体" in md8 and "最初の版の人を除く" not in md8 and "ほかの人が終わると" in md8)
    # 学習を見直した版（r4。2026-12-31）が混ざったとき・画面を見ていなかった時間（ほかのアプリ・画面を消した）
    with tempfile.TemporaryDirectory() as d8:
        for name, pid, rev, at in (("a", "P8001", "r3-2026-12-30", "2026-12-31T10:00:00.000Z"), ("b", "P8002", "r4-2026-12-31", "2027-01-03T10:00:00.000Z")):
            x = full_session(pid, "main", at)
            next(d for d in x if d["e"] == "study_start").update(rev=rev, taskMs=600000)
            if pid == "P8001":          # 同意のすぐ後に 3分（0:10〜3:10）・結果の画面が出た後に 1分（これは、数えない）
                k = next(i for i, d in enumerate(x) if d["e"] == "study_phase")
                for d in x[k:]:
                    d["t"] += 300000
                x[k:k] = [L(10000, "vis", hidden=1), L(190000, "vis", hidden=0)]
                e = next(i for i, d in enumerate(x) if d["e"] == "study_end")
                x[e:e] = [L(x[e]["t"] - 60000, "vis", hidden=1), L(x[e]["t"] - 1, "vis", hidden=0)]
            write(d8, name + ".jsonl", x)
        _, rs8 = A.analyze_files(A.paths_from([d8]), min_minutes=5)
        check("画面を見ていなかった時間: 同意から最後の質問までの間だけ数える（3分・0分）", [r["hidden"] for r in rs8], [3.0, 0.0])
        md9 = A.md_report(rs8, 7)
        ok("報告: 画面を見ていなかった時間が1分以上あった人と、その長さ", "画面を見ていなかった時間" in md9 and "P8001（%.0f分のうち 3分）" % rs8[0]["core"] in md9 and "P8002（" not in md9[md9.index("画面を見ていなかった時間"):][:200], md9[md9.find("画面を見ていなかった"):][:200])
        ok("報告: 版が2つあるとき、誰がどちらか・r4 で変えたこと（4つ）・測るものは同じ、と書く", "r3-2026-12-30: P8001・r4-2026-12-31: P8002" in md9 and all(w in md9 for w in ("r4 で変えたのは学習と案内だけ", "①学習の1枚ごとに", "②静かで音を出せる場所", "③テストにもチュートリアルにも出てこない2枚", "④操作の練習の案内")) and "テスト・2つの課題・質問・順番・数え方は同じ" in md9)
        check("CSV: 画面を見ていなかった時間（末尾の列）", [x[-1] for x in A.csv_rows(rs8)], ["min_hidden", 3.0, 0.0])
        # 途中で画面を閉じたまま終わった記録（最後の行が vis hidden=1）でも、止まらない
        check("画面を閉じたまま終わった記録", A.hidden_minutes([L(0, "study_start"), L(60000, "vis", hidden=1), L(180000, "vis", hidden=1)]), 2.0)
        check("同意の行がない記録", A.hidden_minutes([L(0, "vis", hidden=1)]), 0.0)
    # 時刻の欄（t）に、音名・曲名が入った記録（2026-12-26 より前の「始める音」「動画」の出来事）でも、止まらない
    with tempfile.TemporaryDirectory() as d3:
        src = full_session("P3000", "main", "2026-12-22T10:00:00.000Z")
        write(d3, "t.jsonl", src[:5] + [{"t": "C4", "e": "th_startnote", "card": "c2-5"}] + src[5:] + [{"t": "曲の名前", "e": "yt_open"}])
        _, rs4 = A.analyze_files(A.paths_from([d3]), min_minutes=5)
        check("時刻の欄に音名が入った記録も、最後まで読める", rs4[0]["status"], "完了")
        bad = [x for x in A.read_lines(os.path.join(d3, "t.jsonl")) if "tv" in x]
        check("音名は tv に残り、時刻は直前の行と同じ", [(x["tv"], isinstance(x["t"], (int, float))) for x in bad], [("C4", True), ("曲の名前", True)])
    print("test_analyze_study: checks=%d fails=%d" % (checks, fails))
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
