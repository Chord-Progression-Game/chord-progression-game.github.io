# -*- coding: utf-8 -*-
"""
調査モード（ゲームの ?study=pilot / main）の記録を、参加者ごとにまとめる（1人ずつの成長カード・全員の表）。
使い方:
  python3 tools/game_lab/analyze_study.py                       # 既定の保存先（~/Library/Application Support/ChordToy/sessions）の、すべて
  python3 tools/game_lab/analyze_study.py 記録.jsonl フォルダ     # ファイル・フォルダを指す（公開ページから「保存」したものなど）
  python3 tools/game_lab/analyze_study.py --out 出力フォルダ     # study_report.md・study_participants.csv・study_answers.csv・growth_<番号>.html を書く
  オプション: --include-test（参加者番号が T・DEV で始まる人・?dev=1 の人も、入れる）/ --threshold 7（区分の軸2の、事前テストのしきい値。パイロットのあとに決めて、固定する）/ --min-minutes 15（短すぎる記録の目安）
標準の Python だけで動く。読むだけ（記録は変えない）。記録の中身・読み方は docs/play_recording.md・docs/study_mode_spec.md
・同じ参加者番号の記録は、1人にまとめる（途中で、閉じて、続きから再開した人）。同じ番号で、最初から始めた記録が2回以上あるとき（試しに開いた・最初からやり直した）は、一番先まで進んだ回だけを使う（混ぜない。報告に「2回」と出る）
・「完了」= 最後の質問まで答えた人（結果の画面・その後の自由な時間で、ページを閉じた人も入れる）
・有意差ではなく、1人ずつの「これだけ伸びた」を主に出す（ゼミ 12/16 の方針）。区分ごとは、平均と範囲だけ
※ 点の出しかたは、ゲームの game/js/game/study/{scoring,survey}.js と同じ（正答の数・規格化ゲイン・音楽的訓練の点・合った場所）。2026-12-22: 使いやすさ（SUS）は、聞かなくなった。問題は、やさしい → むずかしいの階段（6レベル）・つづけて 4問、正解できなかったら終わり。級のしきい値は、パイロットの点を見て決めるまでの、仮の値
"""
import argparse
import csv
import datetime
import glob
import html
import json
import os
import re
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from analyze_sessions import read_lines, DEFAULT_DIR  # noqa: E402

LEVEL_TABLE = [6, 6, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1]            # 正答 0〜12 → 級（仮）
LEVEL_NAMES = {1: "音の名前・全音と半音", 2: "音程（度・長短）", 3: "スケールと調", 4: "ダイアトニックコード", 5: "コードのつながり", 6: "応用（ほかのキーで使う）"}          # 2026-12-29 より前の記録（問題集 k2-…）の Lv.6 は、学習の範囲の外（セカンダリードミナント・裏コード）
GROUP_NAMES = {1: "① 未経験・理論なし", 2: "② 経験あり・理論なし", 3: "③ 理論あり", 4: "別に報告（経験なし・理論あり）"}
TEST_PID = re.compile(r"^(t|dev|test)", re.I)


def level_of(correct, total=12):
    if correct is None or not total:
        return None
    k = max(0, min(12, int(round(correct / total * 12 + 1e-9))))
    return LEVEL_TABLE[k]


def gain_of(pre, post, mx):
    if pre is None or post is None or not mx or pre >= mx:
        return None
    return (post - pre) / (mx - pre)


def mt_score(bg, version=None):
    """音楽的訓練（Gold-MSI-J の 7項目。7〜49）。M3〜M7 は 選択肢の番号 + 1。M1・M2: 質問の版が s1・s2（原本のとおり、否定の文）なら 8 − 答え / s3 以降（2026-12-23 から。肯定の文に言いかえた）は、答えのまま。そろわなければ None"""
    reverse = bool(version) and str(version).startswith(("s1", "s2"))
    parts = []
    for q in ("M1", "M2", "M3", "M4", "M5", "M6", "M7"):
        v = bg.get(q)
        if not isinstance(v, (int, float)):
            return None
        parts.append(8 - v if (q in ("M1", "M2") and reverse) else (v if q in ("M1", "M2") else v + 1))
    return sum(parts)


def axes(bg, pre_correct, threshold):
    m3, m6, k2, k3 = bg.get("M3"), bg.get("M6"), bg.get("K2"), bg.get("K3")
    exp = None if m3 is None or m6 is None else (m3 >= 2 or m6 >= 3)
    thy = None if k2 is None or k3 is None or pre_correct is None else (k3 >= 3 and k2 >= 3 and pre_correct >= threshold)
    if exp is None or thy is None:
        return exp, thy, None
    group = (3 if exp else 4) if thy else (2 if exp else 1)
    return exp, thy, group


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


# ---------------------------------------------------------------- 読み込み
def paths_from(args):
    out = []
    for a in args or [DEFAULT_DIR]:
        if os.path.isdir(a):
            out += sorted(glob.glob(os.path.join(a, "*.jsonl")))
        elif os.path.isfile(a):
            out.append(a)
    return out


def split_runs(sessions):
    """時刻の順の記録 → 回ごと。study_start のある記録から、次の study_start の前まで（続きからの記録〔study_resume〕は、前の回に入れる）"""
    runs = []
    for s in sessions:
        if not runs or any(d["e"] == "study_start" for d in s["lines"]):
            runs.append([])
        runs[-1].append(s)
    return runs


def progress(run):
    """その回が、どの段階まで進んだか（段階の番号。最後の質問の後 = 一番大きい）"""
    k = -1
    for s in run:
        for d in s["lines"]:
            if d["e"] == "study_phase" and d.get("phase") in PHASE_COLS:
                k = max(k, PHASE_COLS.index(d["phase"]))
            elif d["e"] == "study_end":
                k = max(k, len(PHASE_COLS))
    return k


def load_participants(files):
    """ファイル → 参加者（同じ番号は、1人）。調査の記録（study_start がある）だけ"""
    people = {}
    for path in files:
        lines = read_lines(path)
        st = next((d for d in lines if d["e"] == "study_start"), None)
        rs = next((d for d in lines if d["e"] == "study_resume"), None)          # 途中で閉じて、続きから再開した記録は、study_start がなく、study_resume から始まる
        if not st and not rs:
            continue
        head = next((d for d in lines if d["e"] == "session"), {})
        first = st or rs
        pid = first.get("pid") or head.get("pid") or os.path.basename(path)
        p = people.setdefault(pid, {"pid": pid, "mode": first.get("mode") or head.get("study"), "sessions": [], "start": first, "head": head})
        p["sessions"].append({"file": os.path.basename(path), "at": head.get("at", ""), "lines": lines, "head": head})
    for p in people.values():
        p["sessions"].sort(key=lambda s: s["at"])
        runs = split_runs(p["sessions"])
        p["runs"] = len(runs)
        p["sessions"] = runs[max(range(len(runs)), key=lambda i: (progress(runs[i]), i))]          # 一番先まで進んだ回（同じなら、後の回）
        p["start"] = next((d for s in p["sessions"] for d in s["lines"] if d["e"] == "study_start"), p["start"])          # 最初の記録の study_start（なければ、再開の行）
        p["head"] = p["sessions"][0]["head"] or p["head"]
    return list(people.values())


# ---------------------------------------------------------------- 1人ぶんのまとめ
def summarize(p, threshold=7, min_minutes=15):
    ev = [(i, d) for i, s in enumerate(p["sessions"]) for d in s["lines"]]
    st = p["start"]
    forms, mels = st.get("forms") or ["A", "B"], st.get("melodies") or ["m01", "m02"]
    ans = {"pre": {}, "mid": {}, "post": {}}
    surveys, prac, stages = {}, {}, []
    build, compose, ops = {}, None, None
    skips = 0
    for _, d in ev:
        e = d["e"]
        if e == "study_answer":
            ans.setdefault(d["kind"], {})[d["id"]] = d
        elif e == "study_survey":
            surveys.setdefault(d["key"], {}).update(d.get("answers") or {})
        elif e == "study_practical":
            prac[d["kind"]] = d
        elif e == "study_build":
            build[d["kind"]] = d
        elif e == "study_compose_end":
            compose = d
        elif e == "study_ops":
            ops = d          # 操作の練習（2026-12-23 の 5回目）: complete・ms・place・move・remove・firstPlace・firstMove・firstRemove
        elif e == "study_stage_done":
            stages.append((d.get("id"), d.get("ms")))
        elif e == "study_skip":
            skips += 1
    flags = {"dev": bool(st.get("dev")) or any(d["e"] == "study_dev_jump" for _, d in ev), "resumed": sum(1 for _, d in ev if d["e"] == "study_resume"), "runs": p.get("runs", 1),
             "finished": any(d["e"] == "study_end" or (d["e"] == "study_phase" and d.get("phase") in ("result", "free", "end")) for _, d in ev)}          # 最後の質問まで答えた人（結果の画面で、ページを閉じた人も）

    def score(kind):
        a = ans.get(kind, {})
        lv = {}
        for d in a.values():
            c = lv.setdefault(d.get("lv", d.get("level", 0)), [0, 0])          # 前の版の記録は、level（難しさ 1〜3）。いまは lv（階段のレベル 1〜6）
            c[1] += 1
            c[0] += 1 if d.get("correct") else 0
        return {"correct": sum(1 for d in a.values() if d.get("correct")), "answered": len(a), "dontKnow": sum(1 for d in a.values() if d.get("choice") is None), "keys": sum(d.get("keys") or 0 for d in a.values()), "byLv": lv, "ms": sum(d.get("ms", 0) for d in a.values())}

    pre, mid, post = score("pre"), score("mid"), score("post")
    n_pre = 12 if pre["answered"] else None
    n_post = 12 if post["answered"] else None
    pre_c = pre["correct"] if pre["answered"] else None
    post_c = post["correct"] if post["answered"] else None
    # 段階の時間（分）: 段階に入ってから、次の段階に入るまで（同じ記録の中）。最後の段階は、その記録の最後の行まで
    dur = {}
    for i, s in enumerate(p["sessions"]):
        phs = [(d["t"], d["phase"]) for d in s["lines"] if d["e"] == "study_phase"]
        end_t = s["lines"][-1].get("t", 0) if s["lines"] else 0
        for k, (t, ph) in enumerate(phs):
            t2 = phs[k + 1][0] if k + 1 < len(phs) else end_t
            dur[ph] = dur.get(ph, 0) + max(0, t2 - t) / 60000.0
    total = sum(dur.values())
    t_start = next((d["t"] for s in p["sessions"] for d in s["lines"] if d["e"] == "study_start"), None)          # 参加者番号と音の確認のページ（同意を押してから、最初の質問まで）。段階の行がないので、別に数える
    t_first = next((d["t"] for d in p["sessions"][0]["lines"] if d["e"] == "study_phase"), None) if p["sessions"] else None
    intro = max(0, t_first - t_start) / 60000.0 if t_start is not None and t_first is not None else 0.0
    core = intro + sum(v for k, v in dur.items() if k not in ("result", "free", "end"))          # 調査にかかった時間: 同意を押してから、最後の質問に答えるまで（結果を見る時間・自由に遊ぶ時間は、入れない）
    bg, post_s = surveys.get("bg", {}), surveys.get("post", {})
    exp, thy, group = axes(bg, pre_c, threshold)
    sp = {k: bg.get(k) for k in ("S1", "S2") if k in bg} or surveys.get("selfpre", {})          # 学ぶ前の自信: 背景の 2ページ目（前の版は、別のページ selfpre）
    so = surveys.get("selfpost", {})
    h = p["head"] or {}
    status = "完了" if flags["finished"] else "途中"
    if flags["finished"] and total < min_minutes:
        status = "短すぎ"
    clash = lambda k: prac[k]["clash"] if k in prac else None  # noqa: E731
    unfit = lambda k: (prac[k]["clash"] + prac[k].get("mixed", 0)) if k in prac else None  # noqa: E731          # 合わない場所 = ぶつかる（×）+ △（= 8 − 合った場所）
    bscore = lambda k: build[k]["score"] if k in build else None  # noqa: E731
    bkinds = lambda k: build[k].get("kinds") if k in build else None  # noqa: E731   # 見つけた技の種類の数（2026-12-23: 条件をやめて、ゲームの得点で採点）
    nat = lambda k: prac[k].get("natural") if k in prac else None  # noqa: E731
    prog = lambda k: prac[k].get("score") if k in prac else None  # noqa: E731          # メロディにつけたコードを、コード進行として採点した点（同じコードだけなら 0点。2026-12-29 から、参加者の結果の画面にも出す）
    held = lambda k: prac[k].get("held") if k in prac else None  # noqa: E731          # 長くのばす音が、コードの音に入っている場所の数（0〜8。2026-12-29 から記録）。画面に出す「合った場所」は、ゆるい（運まかせで 5.9・全部 Ⅱm でも 8）ので、伸びは、こちらで見る
    fit = lambda k: (prac[k]["fit"] if isinstance(prac[k].get("fit"), int) else prac[k].get("perfect", 0) + prac[k].get("good", 0)) if k in prac else None  # noqa: E731          # 合った場所（◎ か ○）。見出しの指標（2026-12-22）
    return {
        "pid": p["pid"], "mode": p["mode"], "status": status, "flags": flags, "sessions": len(p["sessions"]), "at": (p["sessions"][0]["at"] if p["sessions"] else ""), "forms": forms, "melodies": mels,
        "pre": pre, "mid": mid, "post": post, "diff": None if pre_c is None or post_c is None else post_c - pre_c, "gain": gain_of(pre_c, post_c, 12 if n_pre and n_post else None),
        "levelPre": level_of(pre_c) if pre_c is not None else None, "levelPost": level_of(post_c) if post_c is not None else None,
        "clashPre": clash("pre"), "clashPost": clash("post"), "unfitPre": unfit("pre"), "unfitPost": unfit("post"), "fitPre": fit("pre"), "fitPost": fit("post"), "prac": prac, "mt": mt_score(bg, st.get("survey")), "exp": exp,
        "build": build, "buildPre": bscore("pre"), "buildPost": bscore("post"), "buildKindsPre": bkinds("pre"), "buildKindsPost": bkinds("post"), "naturalPre": nat("pre"), "naturalPost": nat("post"), "progPre": prog("pre"), "progPost": prog("post"), "heldPre": held("pre"), "heldPost": held("post"),
        "metricPre": (prac.get("pre") or {}).get("metric", "judge-v1"), "metricPost": (prac.get("post") or {}).get("metric", "judge-v1"), "compose": compose, "ops": ops, "theory": thy, "group": group,
        "P": {k: post_s.get(k) for k in ("P1", "P3", "P4", "P5")}, "selfPre": sp, "selfPost": so, "free": {k: post_s.get(k, "") for k in ("F1", "F2", "O1")},
        "minutes": {k: round(v, 2) for k, v in dur.items()}, "total": round(total, 2), "core": round(core, 2), "stages": stages, "skips": skips, "w": h.get("w"), "h": h.get("h"), "touch": h.get("touch"), "ua": (h.get("ua") or "")[:60],
        "bank": st.get("bank"), "survey": st.get("survey"), "consent": st.get("consent"), "rev": st.get("rev") or "r1",          # 進め方の版。r1 = 2026-12-30 より前（課題に時間の上限なし・テストに鍵盤なし）
        "timeup": {"%s_%s" % (n, k): (src[k].get("timeup") or 0) if k in src else None for n, src in (("prac", prac), ("build", build)) for k in ("pre", "post")},          # 課題が、時間の上限（5分）で終わったか
    }


# ---------------------------------------------------------------- 出力
def fmt(x, d=2):
    return "—" if x is None else (("%." + str(d) + "f") % x if isinstance(x, float) else str(x))


PHASE_COLS = ["bg", "pre_ops", "pre_prac", "pre_test", "learn_theory", "mid", "pre_build", "learn_tutorial", "free_compose", "selfpost", "post_prac", "post_test", "post_build", "post_survey", "result", "free"]          # 段階ごとの時間（分）を、CSV に出す（時間の見積りと、実際を、くらべるため）


def csv_rows(rs):
    cols = ["pid", "mode", "status", "at", "sessions", "resumed", "forms_pre", "forms_post", "mel_pre", "mel_post", "pre", "mid", "post", "diff", "gain", "level_pre", "level_post", "fit_pre", "fit_post", "clash_pre", "clash_post", "unfit_pre", "unfit_post", "pre_reached", "post_reached",
            "mt", "exp_axis", "theory_axis", "group", "P1", "P3", "P4", "P5", "S1_pre", "S2_pre", "S1_post", "S2_post", "min_theory", "min_tutorial", "min_total", "skips", "w", "h", "touch",
            "natural_pre", "natural_post", "metric_pre", "build_pre", "build_post", "build_kinds_pre", "build_kinds_post", "compose_peak", "compose_tricks", "compose_min", "survey", *["min_" + ph for ph in PHASE_COLS], "ops_complete", "ops_sec", "ops_place", "ops_move", "ops_remove", "min_core", "runs",
            "held_pre", "held_post", "prac_score_pre", "prac_score_post", "prac_techs_pre", "prac_techs_post", "bank", "rev", "timeup_prac_pre", "timeup_prac_post", "timeup_build_pre", "timeup_build_post", "keys_pre", "keys_post"]          # 列は、いつも末尾に足す（前の集計の並びを変えない）。held = 長くのばす音が、コードの音に入っている場所の数（学習で習う見方。合った場所より厳しい。運まかせで平均 3.4）・prac_score / prac_techs = つけたコードを、コード進行として見た点と技（2026-12-29）。rev = 進め方の版・timeup = 時間の上限で終わった（1）・keys = 知識テストの鍵盤を押した回数（2026-12-30）
    rows = [cols]
    for r in rs:
        m = r["minutes"]
        rows.append([r["pid"], r["mode"], r["status"], r["at"], r["sessions"], r["flags"]["resumed"], r["forms"][0], r["forms"][1], r["melodies"][0], r["melodies"][1], r["pre"]["correct"] if r["pre"]["answered"] else "",
                     r["mid"]["correct"] if r["mid"]["answered"] else "", r["post"]["correct"] if r["post"]["answered"] else "", fmt(r["diff"]), fmt(r["gain"], 3), fmt(r["levelPre"]), fmt(r["levelPost"]), fmt(r["fitPre"]), fmt(r["fitPost"]), fmt(r["clashPre"]), fmt(r["clashPost"]), fmt(r["unfitPre"]), fmt(r["unfitPost"]), r["pre"]["answered"] or "", r["post"]["answered"] or "",
                     fmt(r["mt"]), fmt(r["exp"]), fmt(r["theory"]), fmt(r["group"]), *[fmt(r["P"][k]) for k in ("P1", "P3", "P4", "P5")], fmt(r["selfPre"].get("S1")), fmt(r["selfPre"].get("S2")),
                     fmt(r["selfPost"].get("S1")), fmt(r["selfPost"].get("S2")), m.get("learn_theory", ""), m.get("learn_tutorial", ""), r["total"], r["skips"], r["w"] or "", r["h"] or "", r["touch"] if r["touch"] is not None else "",
                     fmt(r["naturalPre"]), fmt(r["naturalPost"]), r["metricPre"], fmt(r["buildPre"]), fmt(r["buildPost"]), fmt(r["buildKindsPre"]), fmt(r["buildKindsPost"]),
                     (r["compose"] or {}).get("peak", ""), (r["compose"] or {}).get("tricks", ""), round((r["compose"] or {}).get("ms", 0) / 60000.0, 2) if r["compose"] else "", r["survey"] or "", *[m.get(ph, "") for ph in PHASE_COLS],
                     *([(r["ops"] or {}).get("complete", ""), round((r["ops"] or {}).get("ms", 0) / 1000.0), (r["ops"] or {}).get("place", ""), (r["ops"] or {}).get("move", ""), (r["ops"] or {}).get("remove", "")] if r["ops"] else [""] * 5), r["core"], r["flags"]["runs"],
                     *[fmt(r[k]) if r[k] is not None else "" for k in ("heldPre", "heldPost")], *[(r["prac"].get(k) or {}).get("score", "") for k in ("pre", "post")], *["・".join((r["prac"].get(k) or {}).get("techs") or []) for k in ("pre", "post")], r["bank"] or "", r["rev"], *["" if r["timeup"][k] is None else r["timeup"][k] for k in ("prac_pre", "prac_post", "build_pre", "build_post")], *[r[k]["keys"] if r[k]["answered"] and r["rev"] != "r1" else "" for k in ("pre", "post")]])
    return rows


def answer_rows(people):
    rows = [["pid", "kind", "item", "tpl", "ch", "lv", "correct", "choice", "pos", "ms"]]
    for p in people:
        seen = {}
        for s in p["sessions"]:
            for d in s["lines"]:
                if d["e"] == "study_answer":
                    seen[(d["kind"], d["id"])] = d
        for (k, i), d in sorted(seen.items()):
            rows.append([p["pid"], k, i, d.get("tpl", ""), d.get("ch", ""), d.get("lv", d.get("level", "")), d.get("correct", ""), "" if d.get("choice") is None else d["choice"], d.get("pos", ""), d.get("ms", "")])
    return rows


def md_report(rs, threshold):
    done = [r for r in rs if r["status"] == "完了"]
    o = ["# 調査（?study）の記録の分析（%d人。完了 %d・途中 %d・短すぎ %d）" % (len(rs), len(done), sum(1 for r in rs if r["status"] == "途中"), sum(1 for r in rs if r["status"] == "短すぎ")), "",
         "※ 有意差ではなく、1人ずつの「これだけ伸びた」を見る。区分ごとは、平均と範囲だけ。級の境目と、「理論あり」と見なす点（事前 %d 点以上）は、1人目を始める前に決めた値（2026-12-29）。" % threshold, "",
         "## 1人ずつ", "", "| 番号 | 種類 | 状態 | 事前 | 途中(4) | 事後 | 差 | ゲイン | 級 | 合った場所 | つけた進行の得点 | ぶつかる場所 | 長い音が合った場所 | 作る課題（得点） | 出した問題（事前→事後）| 音楽的訓練 | 区分 | 時間(分。最後の質問まで) | 形 | 順 |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rs:
        lv = "%s→%s" % (fmt(r["levelPre"]), fmt(r["levelPost"])) if r["levelPre"] is not None else "—"
        o.append("| %s | %s | %s | %s | %s | %s | %s | %s | %s | %s→%s | %s→%s | %s→%s | %s→%s | %s→%s | %s→%s | %s | %s | %s | %s→%s | %s |" % (
            r["pid"], {"pilot": "A（パイロット）", "main": "B（本番）"}.get(r["mode"], r["mode"]), r["status"], fmt(r["pre"]["correct"] if r["pre"]["answered"] else None), fmt(r["mid"]["correct"] if r["mid"]["answered"] else None),
            fmt(r["post"]["correct"] if r["post"]["answered"] else None), fmt(r["diff"]), fmt(r["gain"], 2), lv, fmt(r["fitPre"]), fmt(r["fitPost"]), fmt(r["progPre"]), fmt(r["progPost"]), fmt(r["clashPre"]), fmt(r["clashPost"]), fmt(r["heldPre"]), fmt(r["heldPost"]), fmt(r["buildPre"]), fmt(r["buildPost"]), r["pre"]["answered"] or "—", r["post"]["answered"] or "—", fmt(r["mt"]), GROUP_NAMES.get(r["group"], "—"), fmt(r["core"], 0),
            r["forms"][0], r["forms"][1], "%s→%s" % tuple(r["melodies"])))
    o += ["", "※ 「完了」= 最後の質問まで答えた人。時間は、同意を押してから最後の質問に答えるまで（同意の文を読む時間・結果を見る時間・自由に遊ぶ時間は入っていない）。",
          "", "※ メロディの課題は、「合った場所」と「つけた進行の得点」を並べて見る（どちらも参加者の画面に出す数）。「合った場所」はゆるい（運まかせでも平均 5.9 / 8・同じ Ⅱm を8つ並べても 8 / 8。そのときの得点は 0点。運まかせの得点は平均 300点くらい）。「長い音が合った場所」（長くのばす音がコードの音に入っている場所。運まかせで平均 3.4 / 8）は、画面には出さない、厳しいほうの見方。"]
    again = [r for r in rs if r["flags"]["runs"] > 1]
    if again:
        o += ["", "※ 同じ番号で、最初から始めた記録が2回以上ある: %s。一番先まで進んだ回だけを使った。別の人が同じ番号のリンクを使っていないか、確かめる。" % "・".join("%s（%d回）" % (r["pid"], r["flags"]["runs"]) for r in again)]
    metrics = sorted({r["metricPre"] for r in rs if r["prac"]} | {r["metricPost"] for r in rs if r["prac"]})
    if len(metrics) > 1:
        o += ["", "※ 「メロディにコードをつける」の数え方が、記録によって違います（%s）。judge-v1（2026-12-22 まで。ゲームの採点）と tones-v2（2026-12-23 から。構成音で数える）は、比べられません。" % "・".join(metrics)]
    banks = sorted({str(r["bank"]) for r in rs if r["bank"]})
    if len(banks) > 1:
        o += ["", "※ 知識テストの問題集の版が、記録によって違います（%s）。k2-… の最後の2問（Lv.6）は、学習で扱っていない内容（セカンダリードミナント・裏コード）でした。k3-… までは、選択肢の書き方で答えを絞れる問題がありました（k4-… で直した）。点は、そのまま比べられません。" % "・".join(banks)]
    revs = sorted({r["rev"] for r in rs})
    if len(revs) > 1:
        old = "・".join(r["pid"] for r in rs if r["rev"] == "r1")
        o += ["", "※ 進め方の版が、記録によって違います（%s）。%s は、課題に時間の上限がなく、知識テストに鍵盤もない版で受けた人です（r1）。学習の説明も、今より分かりにくい版でした。この人の点や時間は、ほかの人と平均せず、1人の記録として別に書いてください。" % ("・".join(revs), old)] if old else ["", "※ 進め方の版が、記録によって違います（%s）。平均する前に、何が違うかを docs/study_mode_spec.md で確かめる。" % "・".join(revs)]
    ups = [(r["pid"], [n for n, k in (("メロディ（事前）", "prac_pre"), ("メロディ（事後）", "prac_post"), ("コード進行（事前）", "build_pre"), ("コード進行（事後）", "build_post")) if r["timeup"][k]]) for r in rs]
    if any(x for _, x in ups):
        o += ["", "※ 課題が、時間の上限（5分）で終わった人: " + "・".join("%s（%s）" % (p, "、".join(x)) for p, x in ups if x) + "。置いてあった駒だけで数えています。"]
    surveys_v = sorted({str(r["survey"]) for r in rs if r["survey"]})
    if len(surveys_v) > 1:
        o += ["", "※ 質問の版が、記録によって違います（%s）。音楽的訓練の点（M1・M2）の文は、s3 から肯定の文です（点は、版に合わせて数えています）。" % "・".join(surveys_v)]
    cps = [r["compose"] for r in rs if r["compose"]]
    if cps:
        o += ["", "## 自由に作る時間（学習の3つめ。伸びの測定には使わない。%d人）" % len(cps), "", "- 最高得点 平均 %.0f（%d〜%d）・見つけた技の種類 平均 %.1f・置いた回数 平均 %.0f・時間 平均 %.1f分" % (mean([c.get("peak", 0) for c in cps]), min(c.get("peak", 0) for c in cps), max(c.get("peak", 0) for c in cps), mean([c.get("tricks", 0) for c in cps]), mean([c.get("placed", 0) for c in cps]), mean([c.get("ms", 0) for c in cps]) / 60000.0)]
    ops = [r["ops"] for r in rs if r["ops"]]
    if ops:          # 操作の練習（事前テストの前。点・技は出さない）: 操作でつまずいた人が、事前テストの点に混ざっていないかを見る目安
        sec = lambda k: [x[k] / 1000.0 for x in ops if isinstance(x.get(k), (int, float))]  # noqa: E731
        o += ["", "## 操作の練習（事前テストの前。点や技は出さない。%d人）" % len(ops), "",
              "- 3つともできた %d人・途中で終えた %d人・かかった時間 平均 %.0f秒（%.0f〜%.0f秒）" % (sum(1 for x in ops if x.get("complete")), sum(1 for x in ops if not x.get("complete")), mean([x.get("ms", 0) / 1000.0 for x in ops]), min(x.get("ms", 0) / 1000.0 for x in ops), max(x.get("ms", 0) / 1000.0 for x in ops)),
              "- はじめてできるまでの時間（平均。練習のはじめから）: 置く %s秒・動かす %s秒・外す %s秒（できなかった人は、のぞく）" % tuple(fmt(mean(sec(k)), 0) for k in ("firstPlace", "firstMove", "firstRemove")),
              "- 回数（平均）: 置く %.1f・動かす %.1f・外す %.1f（必要な回数より多いほど、迷って試した）" % (mean([x.get("place", 0) for x in ops]), mean([x.get("move", 0) for x in ops]), mean([x.get("remove", 0) for x in ops]))]
    tm = {ph: [r["minutes"].get(ph) for r in done if r["minutes"].get(ph)] for ph in PHASE_COLS}
    if any(tm.values()):
        o += ["", "## 段階ごとの時間（分。完了した人の平均。見積りと比べる）", "", "| 段階 | 平均 | 範囲 | 人数 |", "|---|---|---|---|"]
        for ph in PHASE_COLS:
            xs = tm[ph]
            if xs:
                o.append("| %s | %.1f | %.1f〜%.1f | %d |" % (ph, mean(xs), min(xs), max(xs), len(xs)))
    o += ["", "## 区分ごと（完了した人だけ。平均と範囲）", "", "| 区分 | 人数 | 事前 平均（範囲）| 事後 平均（範囲）| 差 平均 |", "|---|---|---|---|---|"]
    for g in (1, 2, 3, 4):
        xs = [r for r in done if r["group"] == g and r["diff"] is not None]
        if not xs:
            continue
        pr, po = [r["pre"]["correct"] for r in xs], [r["post"]["correct"] for r in xs]
        o.append("| %s | %d | %.1f（%d〜%d）| %.1f（%d〜%d）| %+.1f |" % (GROUP_NAMES[g], len(xs), mean(pr), min(pr), max(pr), mean(po), min(po), max(po), mean([r["diff"] for r in xs])))
    undecided = [r for r in done if r["group"] is None]
    if undecided:
        o.append("| （区分が決まらない）| %d | | | |" % len(undecided))
    o += ["", "## 形（A / B）の難しさの違い（半数ずつ入れかえてある。完了した人だけ）", ""]
    for f in ("A", "B"):
        xs = [r["pre"]["correct"] for r in done if r["forms"][0] == f and r["pre"]["answered"]] + [r["post"]["correct"] for r in done if r["forms"][1] == f and r["post"]["answered"]]
        o.append("- %s 形: 平均 %s 点（%d 件）" % (f, fmt(mean(xs), 2), len(xs)))
    o += ["", "## レベルごとの正答（完了した人の合計。事前 → 事後。出さなかった問題は、数えない）", ""]
    lvs = sorted({c for r in done for k in ("pre", "post") for c in r[k]["byLv"]})
    for c in lvs:
        a = [sum(r["pre"]["byLv"].get(c, [0, 0])[i] for r in done) for i in (0, 1)]
        b = [sum(r["post"]["byLv"].get(c, [0, 0])[i] for r in done) for i in (0, 1)]
        o.append("- Lv.%s %s: %d / %d → %d / %d" % (c, LEVEL_NAMES.get(c, ""), a[0], a[1], b[0], b[1]))
    o += ["", "## 自由記述（個人が分かる語が、ないか、確かめてから、使う）", ""]
    for r in rs:
        fr = r["free"]
        if any(fr.values()):
            o.append("- %s: 迷った「%s」/ よかった・要望「%s」/ 観察メモ「%s」" % (r["pid"], fr["F1"], fr["F2"], fr["O1"]))
    return "\n".join(o) + "\n"


def growth_html(r):
    """1人ぶんの成長カード（単独の HTML。外のファイルを使わない）"""
    pre, mid, post = r["pre"], r["mid"], r["post"]
    pc = lambda s, n: None if not s["answered"] else round(s["correct"] / n * 100)  # noqa: E731
    pts = [("学ぶ前", pc(pre, 12)), ("確認クイズ", pc(mid, 4)), ("学んだ後", pc(post, 12))]
    x = lambda i: 50 + i * 120  # noqa: E731
    y = lambda v: 110 - v * 0.9  # noqa: E731
    path = " ".join("%d,%d" % (x(i), y(v)) for i, (_, v) in enumerate(pts) if v is not None)
    dots = "".join('<circle cx="%d" cy="%d" r="5"/><text x="%d" y="%d" class="v">%d%%</text>' % (x(i), y(v), x(i), y(v) - 10, v) for i, (_, v) in enumerate(pts) if v is not None)
    labels = "".join('<text x="%d" y="128" class="l">%s</text>' % (x(i), n) for i, (n, _) in enumerate(pts))
    chs = sorted(set(pre["byLv"]) | set(post["byLv"]))
    bars = "".join('<div class="ch"><span>%s</span><b><i class="a" style="width:%d%%"></i><i class="b" style="width:%d%%"></i></b><em>%d/%d → %d/%d</em></div>' % (
        html.escape("Lv.%s %s" % (c, LEVEL_NAMES.get(c, ""))), (pre["byLv"].get(c, [0, 1])[0] / max(1, pre["byLv"].get(c, [0, 1])[1])) * 100, (post["byLv"].get(c, [0, 1])[0] / max(1, post["byLv"].get(c, [0, 1])[1])) * 100,
        *pre["byLv"].get(c, [0, 0]), *post["byLv"].get(c, [0, 0])) for c in chs)
    lv = '<p class="lv">コード力 <b>%s級</b> → <b>%s級</b></p>' % (r["levelPre"], r["levelPost"]) if r["levelPre"] and r["levelPost"] else ""
    css = ("body{font-family:'Hiragino Sans',sans-serif;background:#131210;color:#f1ebdd;max-width:44rem;margin:2rem auto;padding:0 1rem;line-height:1.7;word-break:auto-phrase;text-wrap:pretty}h1{font-size:1.5rem}h2{font-size:1.1rem;margin-top:2rem}.big{display:flex;gap:1.5rem;align-items:baseline}.big b{font-size:3rem}.big .post{color:#f2c14e}"
           ".ch{display:grid;grid-template-columns:14.5rem 1fr auto;gap:.8rem;align-items:center;font-size:.85rem;padding:.15rem 0}.ch em{font-style:normal;color:#aaa393}.ch b{position:relative;height:.9rem;background:#262320;display:block}.ch i{position:absolute;left:0;height:50%}.ch .a{top:0;background:#7d7769}.ch .b{top:50%;background:#f2c14e}"
           "svg{width:100%;max-width:29rem}svg polyline{fill:none;stroke:#f2c14e;stroke-width:2.5}svg circle{fill:#131210;stroke:#f2c14e;stroke-width:2.5}svg .v{fill:#f1ebdd;font-size:11px;text-anchor:middle}svg .l{fill:#aaa393;font-size:10.5px;text-anchor:middle}.lv b{color:#f2c14e}.note{color:#aaa393;font-size:.85rem}")
    prac = ""
    if r["fitPre"] is not None and r["fitPost"] is not None:
        prac = "<p>メロディにコードをつける: 合った場所 <b>%dか所 → %dか所</b>（8か所中。ぶつかる場所は %sか所 → %sか所）</p>" % (r["fitPre"], r["fitPost"], r["clashPre"], r["clashPost"])
    if r["progPre"] is not None and r["progPost"] is not None:
        prac += "<p>メロディにつけたコードの、コード進行の得点: <b>%d点 → %d点</b></p>" % (r["progPre"], r["progPost"])
    if r["heldPre"] is not None and r["heldPost"] is not None:
        prac += "<p>長くのばす音がコードの音に入っている場所: <b>%dか所 → %dか所</b>（8か所中。運まかせだと平均 3か所くらい）</p>" % (r["heldPre"], r["heldPost"])
    if r["buildPre"] is not None and r["buildPost"] is not None:
        prac += "<p>コード進行を作る: 得点 <b>%d点 → %d点</b></p>" % (r["buildPre"], r["buildPost"])
    if r["naturalPre"] is not None and r["naturalPost"] is not None:
        prac += "<p>つながりが自然な場所: <b>%dか所 → %dか所</b></p>" % (r["naturalPre"], r["naturalPost"])
    if r["compose"]:
        prac += "<p>自由に作る時間: 最高得点 <b>%s点</b>（技 %s種類）</p>" % (r["compose"].get("peak", "—"), r["compose"].get("tricks", "—"))
    return ('<!doctype html><meta charset="utf-8"><title>成長カード %s</title><style>%s</style><h1>成長カード（参加者番号 %s）</h1><div class="big"><div>学ぶ前 <b>%s</b>/12</div><div class="post">学んだ後 <b>%s</b>/12</div><div>差 <b>%s</b></div></div>%s'
            '<svg viewBox="0 0 340 140"><line x1="20" y1="110" x2="320" y2="110" stroke="#5c5648"/><polyline points="%s"/>%s%s</svg><p class="note">途中の確認クイズは4問なので目安です。</p><h2>レベルごと（灰色 = 学ぶ前・黄色 = 学んだ後）</h2>%s%s'
            '<p class="note">学習にかかった時間: 音楽理論の基礎 %s分 ／ チュートリアル %s分。素点を主に見ます（問題の形 %s → %s）。</p>') % (
        html.escape(r["pid"]), css, html.escape(r["pid"]), fmt(pre["correct"] if pre["answered"] else None), fmt(post["correct"] if post["answered"] else None), "—" if r["diff"] is None else "%+d" % r["diff"], lv, path, dots, labels, bars, prac,
        r["minutes"].get("learn_theory", "—"), r["minutes"].get("learn_tutorial", "—"), r["forms"][0], r["forms"][1])


def write_outputs(rs, people, out, threshold):
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "study_participants.csv"), "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(csv_rows(rs))
    with open(os.path.join(out, "study_answers.csv"), "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(answer_rows(people))
    with open(os.path.join(out, "study_report.md"), "w", encoding="utf-8") as f:
        f.write(md_report(rs, threshold))
    for r in rs:
        if r["pre"]["answered"] or r["post"]["answered"]:
            with open(os.path.join(out, "growth_%s.html" % re.sub(r"[^A-Za-z0-9_-]", "_", r["pid"])), "w", encoding="utf-8") as f:
                f.write(growth_html(r))


def analyze_files(files, include_test=False, threshold=7, min_minutes=15):
    people = load_participants(files)
    keep = [p for p in people if include_test or not (TEST_PID.match(p["pid"]) or bool(p["start"].get("dev")) or any(d["e"] == "study_dev_jump" for s in p["sessions"] for d in s["lines"]))]
    keep.sort(key=lambda p: p["sessions"][0]["at"] if p["sessions"] else "")
    return keep, [summarize(p, threshold, min_minutes) for p in keep]


def main():
    ap = argparse.ArgumentParser(description="調査モードの記録を、参加者ごとにまとめる")
    ap.add_argument("paths", nargs="*", help="記録（.jsonl）かフォルダ。なければ、既定の保存先")
    ap.add_argument("--out", help="結果（Markdown・CSV・成長カード）を書くフォルダ")
    ap.add_argument("--include-test", action="store_true", help="参加者番号が T・DEV で始まる人・?dev=1 の人も、入れる")
    ap.add_argument("--threshold", type=int, default=7, help="区分の軸2: 事前テストのしきい値（パイロットの後に決める）")
    ap.add_argument("--min-minutes", type=float, default=15, help="これより短い記録は「短すぎ」")
    a = ap.parse_args()
    files = paths_from(a.paths)
    if not files:
        print("記録（.jsonl）が見つかりません。保存先: %s" % DEFAULT_DIR)
        return 1
    people, rs = analyze_files(files, a.include_test, a.threshold, a.min_minutes)
    if not rs:
        print("調査の記録（?study）が、見つかりません（テストの記録だけなら、--include-test）")
        return 1
    text = md_report(rs, a.threshold)
    print(text)
    if a.out:
        write_outputs(rs, people, a.out, a.threshold)
        print("書きました: %s（study_report.md・study_participants.csv・study_answers.csv・growth_*.html）" % a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
