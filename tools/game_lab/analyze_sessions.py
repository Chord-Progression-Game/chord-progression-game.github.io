# -*- coding: utf-8 -*-
"""
遊びの記録（ゲームの ?rec=... が残した JSONL）を読んで、初心者・経験者ごとに、どこで迷ったか・何を見たかを、数字と時系列で出す。
使い方:
  python3 tools/game_lab/analyze_sessions.py                      # 既定の保存先（~/Library/Application Support/ChordToy/sessions）の、すべて
  python3 tools/game_lab/analyze_sessions.py 記録.jsonl 別の.jsonl  # ファイルを指す（公開ページから「保存」したものなど）
  python3 tools/game_lab/analyze_sessions.py フォルダ --out report.md
標準の Python だけで動く。読むだけ（記録は変えない）。記録の中身・読み方は docs/play_recording.md
※ ログに残らないもの: 表情・声・視線・「なぜ」。画面収録・つぶやき・観察メモ・遊んだあとの質問で補う。人数が少ないので、割合ではなく、どこで詰まったかを見る。
"""
import argparse
import datetime
import glob
import json
import os
import statistics
import sys

DEFAULT_DIR = os.path.join(os.path.expanduser("~"), "Library", "Application Support", "ChordToy", "sessions")
IDLE_S = 8.0                      # 手が止まったとみなす長さ（秒）
LOOK_S = 6.0                      # 点が動いたあと、理由を見に行ったとみなす時間（秒）
COHORT_JA = {"novice": "初心者", "expert": "経験者", "dev": "開発", "study": "調査"}
LOOK_HINTS = ("why", "trick-row", "trickdetail", "td-", "more")      # 理由の欄・技の一覧の行・詳細を開く、の目印（クリックした部品の名前に含まれる）


def read_lines(path):
    out = []
    with open(path, encoding="utf-8") as f:
        for ln in f:
            ln = ln.strip()
            if not ln:
                continue
            try:
                d = json.loads(ln)
            except ValueError:
                continue
            if isinstance(d, dict) and "e" in d:
                if not isinstance(d.get("t", 0), (int, float)):      # 2026-12-26 より前の記録: 音名・曲名が、時刻の欄に入っている → 名前は tv へ移し、時刻は直前の行にそろえる
                    d["tv"] = d["t"]
                    d["t"] = out[-1].get("t", 0) if out else 0
                out.append(d)
    out.sort(key=lambda d: d.get("t", 0))
    return out


def median(xs):
    xs = [x for x in xs if x is not None]
    return statistics.median(xs) if xs else None


def secs(ms):
    return None if ms is None else round(ms / 1000.0, 1)


def local_time(iso):
    """ 記録の先頭の日時（UTC）を、このパソコンの時刻にして、「2026-12-01 10:52」の形に """
    try:
        d = datetime.datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone()
        return d.strftime("%Y-%m-%d %H:%M")
    except (ValueError, AttributeError):
        return (iso or "")[:16].replace("T", " ")


def fmt_t(ms):
    if ms is None:
        return "—"
    s = int(ms / 1000)
    return "%d:%02d" % (s // 60, s % 60)


def analyze(path):
    lines = read_lines(path)
    if not lines:
        return None
    head = next((d for d in lines if d["e"] == "session"), {})
    r = {"file": os.path.basename(path), "cohort": head.get("cohort", "?"), "pid": head.get("pid", ""), "at": head.get("at", ""), "w": head.get("w"), "h": head.get("h"),
         "touch": head.get("touch"), "figures": head.get("figures"), "ua": head.get("ua", "")}
    r["length"] = lines[-1].get("t", 0)
    # --- 駒の操作 ---
    place_t, board = [], []
    for d in lines:
        if d["e"] == "board" and d.get("src") in ("player", "device"):
            board.append(d)
            if d.get("id") is not None:
                place_t.append(d["t"])
    r["first_place"] = place_t[0] if place_t else None
    play_start = next((d["t"] for d in lines if d["e"] == "st" and d.get("state") == "play"), None)           # 遊ぶ画面（チュートリアル・フリープレイなど）に入った時刻
    r["play_start"] = play_start
    r["place_in_play"] = (r["first_place"] - play_start) if (play_start is not None and r["first_place"] is not None and r["first_place"] >= play_start) else None
    r["places"] = sum(1 for d in board if d.get("id") is not None and d.get("prev") is None)
    r["removes"] = sum(1 for d in board if d.get("id") is None)
    r["replaces"] = sum(1 for d in board if d.get("id") is not None and d.get("prev") is not None)
    # 置いたマスを、すぐ（6秒以内に）置き直した・外した回数 = 迷い・試行錯誤の目安
    redo, last_at = 0, {}
    for d in board:
        slot = d.get("slot")
        if slot in last_at and d["t"] - last_at[slot] <= 6000:
            redo += 1
        last_at[slot] = d["t"]
    r["redo"] = redo
    # --- 技・点 ---
    tricks = [d for d in lines if d["e"] == "trick"]
    scores = [d for d in lines if d["e"] == "score"]
    r["first_trick"] = tricks[0]["t"] if tricks else None
    r["tricks"] = len(tricks)
    r["kinds"] = sorted({d.get("k") for d in tricks if d.get("k")})
    pos = [d for d in scores if (d.get("n") or 0) > 0]
    r["first_points"] = pos[0]["t"] if pos else None
    r["final_score"] = scores[-1].get("n") if scores else None
    r["max_score"] = max([d.get("n") or 0 for d in scores]) if scores else None
    ups = [d for d in scores if (d.get("d") or 0) > 0]
    downs = [d for d in scores if (d.get("d") or 0) < 0]
    r["score_ups"], r["score_downs"] = len(ups), len(downs)
    # 点が大きく動いたあと（6秒以内）に、理由・技の詳細を見に行ったか
    downs_ev = [d for d in lines if d["e"] == "down"]

    def looked(t0):
        return any(t0 < x["t"] <= t0 + LOOK_S * 1000 and any(k in (x.get("el") or "") for k in LOOK_HINTS) for x in downs_ev)
    moved = [d for d in scores if abs(d.get("d") or 0) >= 30]
    r["moved"] = len(moved)
    r["moved_looked"] = sum(1 for d in moved if looked(d["t"]))
    # 点が下がったあと（6秒以内）に、その駒の置き直し・取りはずしをしたか
    redo_after = 0
    for d in downs:
        if any(d["t"] < b["t"] <= d["t"] + LOOK_S * 1000 for b in board):
            redo_after += 1
    r["down_then_fix"] = redo_after
    # --- 手が止まった所（入力のあいだが IDLE_S 秒以上）---
    acts = [d for d in lines if d["e"] in ("down", "key", "drag", "dbl", "ctx")]
    idle = []
    prev = None
    for d in acts:
        if prev is not None and d["t"] - prev["t"] >= IDLE_S * 1000:
            idle.append({"from": prev["t"], "len": d["t"] - prev["t"], "last": (prev.get("el") or prev.get("k") or prev["e"])})
        prev = d
    r["idle"] = sorted(idle, key=lambda x: -x["len"])[:5]
    r["idle_total"] = sum(x["len"] for x in idle)
    # --- 画面・説明・ヒント ---
    st = [d for d in lines if d["e"] == "st"]
    cur = {}
    spent = {}
    last_t = 0
    for d in st + [{"t": r["length"], "e": "st"}]:
        dt = d["t"] - last_t
        key = (cur.get("state"), cur.get("screen"), cur.get("overlay"))
        if dt > 0 and cur:
            spent[key] = spent.get(key, 0) + dt
        cur.update({k: v for k, v in d.items() if k not in ("t", "e")})
        last_t = d["t"]
    r["screens"] = sorted(({"state": k[0], "screen": k[1], "overlay": k[2], "ms": v} for k, v in spent.items() if v >= 3000), key=lambda x: -x["ms"])[:6]
    r["overlays"] = sorted({d.get("overlay") for d in st if d.get("overlay")})
    r["howto"] = any((d.get("overlay") == "howto" or d.get("state") == "howto") for d in st)
    r["hint_on"] = any(d.get("hints") == 1 for d in st)
    r["ghost_clicks"] = sum(1 for d in downs_ev if d.get("ghost"))
    r["hint_btn"] = sum(1 for d in downs_ev if "hint" in (d.get("el") or ""))
    r["first_play"] = next((d["t"] for d in st if d.get("play") == 1 and d["t"] > (r["first_place"] or 0)), None)
    # --- 操作の質 ---
    r["downs"] = len(downs_ev)
    r["dead"] = sum(1 for d in downs_ev if d.get("slot") == -1 and "gl" in (d.get("el") or "")) + sum(1 for d in downs_ev if (d.get("el") or "").split(">")[-1].split("#")[0].split(".")[0].split("[")[0] in ("p", "span", "section"))
    r["errors"] = [d.get("m") for d in lines if d["e"] == "err"][:3]
    perf = [d.get("ms") for d in lines if d["e"] == "perf"]
    r["frame_ms"] = median(perf)
    sv = [d for d in lines if d["e"] == "survey"]
    r["survey"] = sv[-1] if sv else None
    r["ended"] = any(d["e"] == "end_rec" for d in lines)
    r["theory"] = analyze_theory(lines, r["length"])
    return r


QUICK_FLIP_MS = 2000               # 1枚に、これより短くいて、つぎの1枚へ移った = 読まずに通りすぎた（押しまちがい・すばやい行き来）


def analyze_theory(lines, length):
    """「音楽理論の基礎」の画面（th_ の出来事）。1枚ごとの滞在・点やつぎへを押した回数・クイズの1回目の正答。なければ None"""
    th = [d for d in lines if d["e"].startswith("th_")]
    if not any(d["e"] == "th_card" for d in th):
        return None
    ends = ("th_card", "th_home", "th_close", "th_tutorial")
    visits = []                                       # [(カードの id, 滞在 ms)]
    evs = [d for d in th if d["e"] in ends]
    for i, d in enumerate(evs):
        if d["e"] != "th_card":
            continue
        t1 = evs[i + 1]["t"] if i + 1 < len(evs) else length
        visits.append((d.get("id"), max(0, t1 - d["t"])))
    first, total = {}, {}
    for cid, ms in visits:
        first.setdefault(cid, ms)
        total[cid] = total.get(cid, 0) + ms
    open_t = next((d["t"] for d in th if d["e"] == "th_open"), th[0]["t"])
    close_t = next((d["t"] for d in reversed(th) if d["e"] in ("th_close", "th_tutorial")), length)
    # クイズ: 1問ごと（カード・何問目）に、最初の答えが正しかったか
    q_first, q_tries = {}, {}
    for d in th:
        if d["e"] != "th_quiz":
            continue
        key = (d.get("card"), d.get("i"))
        q_first.setdefault(key, 1 if d.get("ok") else 0)
        q_tries[key] = q_tries.get(key, 0) + 1
    dot_downs = [d for d in lines if d["e"] == "down" and "th-dot" in (d.get("el") or "")]
    next_downs = [d for d in lines if d["e"] == "down" and "th-next" in (d.get("el") or "")]
    th_dot = [d for d in th if d["e"] == "th_dot"]
    return {
        "total_ms": max(0, close_t - open_t), "cards": len(first), "visits": len(visits), "first": first, "sum": total,
        "quick": sum(1 for cid, ms in visits if ms < QUICK_FLIP_MS), "backs": max(0, len(visits) - len(first)),
        "dot_taps": max(len(dot_downs), len(th_dot)), "next_taps": len(next_downs), "locked": sum(1 for d in th if d["e"] == "th_locked"),
        "done": sum(1 for d in th if d["e"] == "th_done"),
        "quiz_n": len(q_first), "quiz_first_ok": sum(q_first.values()), "quiz_retries": sum(max(0, n - 1) for n in q_tries.values()),
        "slow": sorted(first.items(), key=lambda kv: -kv[1])[:4],
    }


def paths_from(args):
    out = []
    for a in args or [DEFAULT_DIR]:
        if os.path.isdir(a):
            out += sorted(glob.glob(os.path.join(a, "*.jsonl")))
        elif os.path.isfile(a):
            out.append(a)
    return out


def md_session(r):
    who = "%s %s" % (COHORT_JA.get(r["cohort"], r["cohort"]), r["pid"] or "（呼び名なし）")
    o = ["### %s — %s（%s・%s×%s%s）" % (who, local_time(r["at"]), fmt_t(r["length"]), r["w"], r["h"], "・タッチ" if r["touch"] else "")]
    o.append("- 記録を始めてから、最初の駒を置くまで **%s**（遊ぶ画面に入ってから **%s**）／ 最初の点（0 より上）まで **%s** ／ 最初の技まで **%s** ／ 最初に演奏が動くまで（駒のあと）%s" % (fmt_t(r["first_place"]), fmt_t(r["place_in_play"]), fmt_t(r["first_points"]), fmt_t(r["first_trick"]), fmt_t(r["first_play"])))
    o.append("- 駒: 置く %d・外す %d・置きかえ %d ／ 6秒以内の置き直し・外し直し **%d** 回 ／ クリック・タップ %d（駒のない所・説明の文字を押した %d）" % (r["places"], r["removes"], r["replaces"], r["redo"], r["downs"], r["dead"]))
    o.append("- 技: %d 回（%d 種類: %s）／ 最終 %s 点（最高 %s）／ 点が上がった %d 回・下がった %d 回" % (r["tricks"], len(r["kinds"]), "・".join(r["kinds"]) or "なし", "—" if r["final_score"] is None else r["final_score"], "—" if r["max_score"] is None else r["max_score"], r["score_ups"], r["score_downs"]))
    if r["moved"]:
        o.append("- 点が 30 以上動いた %d 回のうち、6秒以内に、理由・技の詳細を見に行ったのは **%d** 回。点が下がったあとに、置き直した・外したのは %d / %d 回" % (r["moved"], r["moved_looked"], r["down_then_fix"], r["score_downs"]))
    o.append("- ヒント: %s（札を押した %d 回・ヒントのボタン %d 回）／ 使い方の画面: %s ／ 開いた画面: %s" % ("使った" if r["hint_on"] else "使わなかった", r["ghost_clicks"], r["hint_btn"], "開いた" if r["howto"] else "開かなかった", "・".join(r["overlays"]) or "なし"))
    if r["idle"]:
        o.append("- 手が止まった所（%d 秒以上。合計 %s）:" % (IDLE_S, fmt_t(r["idle_total"])))
        for x in r["idle"]:
            o.append("  - %s から %d 秒（直前の操作: %s）" % (fmt_t(x["from"]), x["len"] / 1000, x["last"]))
    if r["screens"]:
        o.append("- 長くいた画面: " + "、".join("%s/%s/%s %d秒" % (x["state"], x["screen"] or "-", x["overlay"] or "-", x["ms"] / 1000) for x in r["screens"]))
    t = r.get("theory")
    if t:
        o.append("- 音楽理論の基礎: 合計 **%s**（%d 枚・のべ %d 回表示・もどった %d 回）／ 下の点を押した **%d** 回・「つぎへ」%d 回・押せない合図 %d 回 ／ %d 秒以内に、つぎの1枚へ移った %d 回 ／ 課題が終わった %d 回 ／ クイズ 1回目の正答 %d / %d（やりなおし %d 回）" % (
            fmt_t(t["total_ms"]), t["cards"], t["visits"], t["backs"], t["dot_taps"], t["next_taps"], t["locked"], QUICK_FLIP_MS // 1000, t["quick"], t["done"], t["quiz_first_ok"], t["quiz_n"], t["quiz_retries"]))
        if t["slow"]:
            o.append("  - 1回目に、長くいたカード: " + "、".join("%s %d秒" % (cid, ms / 1000) for cid, ms in t["slow"]))
    if r["errors"]:
        o.append("- **エラー**: " + " / ".join(str(e) for e in r["errors"]))
    if r["frame_ms"]:
        o.append("- 描くのにかかった時間（中央値）: %s ms" % r["frame_ms"])
    if r["survey"]:
        s = r["survey"]
        o.append("- 質問: 点の理由は分かった **%s** / 5・楽しさ **%s** / 5 ／ 迷ったところ: 「%s」／ 観察メモ: 「%s」" % (s.get("why"), s.get("fun"), s.get("lost") or "", s.get("note") or ""))
    elif not r["ended"]:
        o.append("- （「終わる」を押さずに終わった記録です。質問の答えはありません）")
    return "\n".join(o)


def md_summary(rs):
    by = {}
    for r in rs:
        by.setdefault(r["cohort"], []).append(r)
    rows = ["| 種類 | 人数 | 最初の駒まで（記録の開始から。中央値） | 遊ぶ画面から最初の駒まで（中央値） | 最初の技まで（中央値） | 置き直し（平均） | 理由を見た率 | ヒントを使った | 使い方を開いた | 点の理由が分かった（平均） |", "|---|---|---|---|---|---|---|---|---|---|"]
    for c, xs in sorted(by.items()):
        mv = sum(x["moved"] for x in xs)
        lk = sum(x["moved_looked"] for x in xs)
        why = [x["survey"].get("why") for x in xs if x["survey"] and x["survey"].get("why")]
        rows.append("| %s | %d | %s | %s | %s | %.1f | %s | %d / %d | %d / %d | %s |" % (
            COHORT_JA.get(c, c), len(xs), fmt_t(median([x["first_place"] for x in xs])), fmt_t(median([x["place_in_play"] for x in xs])), fmt_t(median([x["first_trick"] for x in xs])),
            sum(x["redo"] for x in xs) / len(xs), ("%d / %d" % (lk, mv)) if mv else "—", sum(1 for x in xs if x["hint_on"]), len(xs), sum(1 for x in xs if x["howto"]), len(xs),
            ("%.1f" % (sum(why) / len(why))) if why else "—"))
    return "\n".join(rows)


def main():
    ap = argparse.ArgumentParser(description="遊びの記録を分析する")
    ap.add_argument("paths", nargs="*", help="記録（.jsonl）かフォルダ。なければ、既定の保存先")
    ap.add_argument("--out", help="結果（Markdown）を、このファイルにも書く")
    ap.add_argument("--cohort", choices=["novice", "expert", "dev"], help="この種類だけ")
    a = ap.parse_args()
    files = paths_from(a.paths)
    if not files:
        print("記録（.jsonl）が見つかりません。保存先: %s" % DEFAULT_DIR)
        return 1
    rs = [x for x in (analyze(p) for p in files) if x and (not a.cohort or x["cohort"] == a.cohort)]
    if not rs:
        print("読める記録がありません")
        return 1
    out = ["# 遊びの記録の分析（%d 件）" % len(rs), "", "※ ログに残らないもの: 表情・声・視線・「なぜ」。画面収録・つぶやき・観察メモ・質問で補う。人数が少ないので、割合ではなく、どこで詰まったかを見る。", "", "## 種類ごとのまとめ", "", md_summary(rs), "", "## 1人ずつ", ""]
    out += [md_session(r) + "\n" for r in rs]
    text = "\n".join(out)
    print(text)
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            f.write(text + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
