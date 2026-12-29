# -*- coding: utf-8 -*-
"""
調査モードの知識テストの問題を、ゲームの部品（game/js/game/study/itembank.js）にする。

  python3 tools/game_lab/gen_study_items.py            # docs/study_drafts/knowledge_items_v2.json から作る
  python3 tools/game_lab/gen_study_items.py --check    # 作らずに、いまの itembank.js が、もとの JSON と同じかだけ確かめる

・もとの JSON は、docs/study_drafts/gen_items.py（作者のパソコンにだけある。GitHub に上げない）が作る。問題の作りかた・答えの漏れの検査は、そちら
・解説（why）は、ゲームに入れる（テストのあとの結果の画面で、答え合わせに使う。事前・途中・事後の、どの後にも見せる。事前と事後は別の問題）
・答えの位置は、もとの JSON では、いつも 0 番目（options[0] が正解）。ゲームの画面が、人ごとに、選択肢の順番を入れかえる（game/js/game/study/items.js の presentItem）
"""
import argparse
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, "docs", "study_drafts", "knowledge_items_v2.json")
DST = os.path.join(ROOT, "game", "js", "game", "study", "itembank.js")

HEAD = """// 調査モードの知識テストの問題（事前・事後・途中）。tools/game_lab/gen_study_items.py が、作者の手もとの問題集から作る。直接は直さない。
//   ・form: A / B = 事前・事後の問題（同じ単元・同じレベルで、答えの値も問題文も別。順番は人ごとに入れかえる）/ C = 学習の途中の、確認クイズ
//   ・lv: 難しさの階段のレベル（1〜6。levels に、名前）。ladder = 出題の順番（やさしい → むずかしい。2問ずつ 6レベル）。つづけて 4問、正解できなかったら、そこで終わり（items.js の STOP_MISSES）
//   ・answer: 正解の選択肢の番号。もとの並びでは、いつも 0。画面に出すときは、人ごとに、順番を入れかえる（items.js の presentItem）
//   ・ch: 学ぶ章（c1〜c4 = 音楽理論の基礎の第1〜4章 / t01・tut = チュートリアル）。learned: 答えるのに要る内容を、学習のどこで習うか（c4-9 など = 理論の基礎の1枚 / t05 など = ステージ）。ここにない内容は、出さない（2026-12-29。study.test.js が確かめる）
//   ・why: 答えの理由（結果の画面の答え合わせ）/ mid: 途中の確認クイズ（4テーマ）
//   ・問題・答えは、公開のコードに入る。友人・ゼミの範囲で使う前提（広げるときは、採点をサーバー側に移す）
"""


def build(src_path):
    with open(src_path, encoding="utf-8") as f:
        d = json.load(f)
    items = []
    for it in d["items"]:
        items.append({
            "id": "%s-%s" % (it["tpl"], it["form"]), "tpl": it["tpl"], "form": it["form"], "ch": it["ch"], "lv": it["lv"],
            "topic": it["topic"], "stem": it["stem"], "options": it["options"], "answer": it["answer"], "why": it["why"],
        })
    used = set(d["ladder"]) | set(d["mid"])
    items = [i for i in items if i["tpl"] in used]                      # 使わないテーマ（旧案の予備）は、ゲームに入れない
    body = {
        "dontKnow": d["dontKnow"],
        "ladder": d["ladder"], "mid": d["mid"], "levels": d["levels"], "learned": {t: d["learned"][t] for t in d["ladder"]},
        "items": items,
    }
    digest = hashlib.sha1(json.dumps(body, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()[:8]
    return body, "k4-" + digest                                         # k4 = 2026-12-29 の夜（選択肢を見くらべるだけで消去できる問題を直した）/ k3 = 2026-12-29（学習の範囲の外の2問をやめた）


def render(body, version):
    out = [HEAD, "export const ITEM_BANK = {\n"]
    out.append("  version: %s,\n" % json.dumps(version))
    out.append("  dontKnow: %s,\n" % json.dumps(body["dontKnow"], ensure_ascii=False))
    out.append("  ladder: %s,\n" % json.dumps(body["ladder"]))
    out.append("  mid: %s,\n" % json.dumps(body["mid"]))
    out.append("  learned: %s,\n" % json.dumps(body["learned"]))
    out.append("  levels: [\n")
    for lv in body["levels"]:
        out.append("    %s,\n" % json.dumps(lv, ensure_ascii=False))
    out.append("  ],\n  items: [\n")
    for it in body["items"]:
        out.append("    %s,\n" % json.dumps(it, ensure_ascii=False))
    out.append("  ],\n};\n")
    return "".join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=SRC)
    ap.add_argument("--dst", default=DST)
    ap.add_argument("--check", action="store_true", help="作らずに、いまのファイルが、もとの JSON と同じかだけ確かめる")
    a = ap.parse_args()
    if not os.path.exists(a.src):
        print("もとの問題集がありません（作者のパソコンにだけあります）:", a.src)
        return 2
    body, version = build(a.src)
    text = render(body, version)
    if a.check:
        cur = open(a.dst, encoding="utf-8").read() if os.path.exists(a.dst) else ""
        same = cur == text
        print("同じです" if same else "ちがいます（作り直してください）", version)
        return 0 if same else 1
    os.makedirs(os.path.dirname(a.dst), exist_ok=True)
    with open(a.dst, "w", encoding="utf-8") as f:
        f.write(text)
    print("書きました:", a.dst, "（%d問・%s）" % (len(body["items"]), version))
    return 0


if __name__ == "__main__":
    sys.exit(main())
