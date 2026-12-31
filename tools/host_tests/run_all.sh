#!/bin/sh
# パソコンの上で動く自動テストを、すべて実行する（ESP32 もボードも不要）。
#   使い方（プロジェクトのフォルダで）:  sh tools/host_tests/run_all.sh
#   ※ ブリッジのテストには、先に  sh tools/setup_bridge.sh  が必要
set -e
cd "$(dirname "$0")/../.."
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
CXX="g++ -std=gnu++11 -Wall -Wextra -Isrc"

echo "== コード定義・キー =="
$CXX tools/host_tests/test_chords.cpp src/chords.cpp -o "$OUT/t1"
"$OUT/t1"
echo "== ボイスリーディング（前のコードに近い高さ）=="
$CXX tools/host_tests/test_voicing.cpp src/voicing.cpp src/chords.cpp -o "$OUT/t2"
"$OUT/t2"
echo "== リズムのパターン（ドラム・バッキング）=="
$CXX tools/host_tests/test_rhythm.cpp src/rhythm.cpp -o "$OUT/t3"
"$OUT/t3"
echo "== グルーヴ（時間の管理・パターンの再生・BPM／キーの即時変更）=="
$CXX tools/host_tests/test_groove.cpp src/groove.cpp src/rhythm.cpp src/voicing.cpp src/chords.cpp -o "$OUT/t4"
"$OUT/t4"
echo "== コマンドの読み取り =="
$CXX tools/host_tests/test_cmd_parse.cpp src/cmd_parse.cpp -o "$OUT/t5"
"$OUT/t5"
echo "== リズム編集画面（サーバー・コマンド変換・プリセットの一致）=="
python3 tools/host_tests/test_rhythm_ui.py "$OUT/ui_commands.txt"
echo "== 位置とリーダーの対応（配置・覚えさせる）=="
$CXX tools/host_tests/test_layout.cpp src/layout.cpp -o "$OUT/tl"
"$OUT/tl"
echo "== 駒の持ち主を決める部品（隣のリーダーが読む「影」・動かす・ランダム）=="
$CXX tools/host_tests/test_array_tracker.cpp src/array_tracker.cpp -o "$OUT/tt"
"$OUT/tt"
SIM_SRC="tools/host_tests/test_firmware_sim.cpp tools/host_tests/sim/sim_hw.cpp src/commands.cpp src/player.cpp src/groove.cpp src/rhythm.cpp src/rhythm_print.cpp src/rhythm_store.cpp src/settings_store.cpp src/voicing.cpp src/chords.cpp src/cmd_parse.cpp src/board.cpp src/layout.cpp src/ui_util.cpp src/bridge_link.cpp"
echo "== ファームウェアの上位部分・4台構成（コマンド・再生・リズムの保存を、偽のボードで動かす）=="
$CXX -DNUM_READERS_CONFIG=4 -Itools/host_tests/sim $SIM_SRC -o "$OUT/t5s4"
SIM_COMMAND_FILE="$OUT/ui_commands.txt" SIM_STATE_FILE="$OUT/state_samples.txt" "$OUT/t5s4"
echo "== ファームウェアの上位部分・8台構成（8つの位置・MAP・覚えさせる）=="
$CXX -DNUM_READERS_CONFIG=8 -Itools/host_tests/sim $SIM_SRC -o "$OUT/t5s8"
"$OUT/t5s8"
echo "== STATE の行の形式（ファーム ⇔ ブリッジ）=="
python3 tools/host_tests/test_state_format.py "$OUT/state_samples.txt"
echo "== 操作・編集画面を、本物のブラウザで動かす =="
python3 tools/host_tests/test_ui_browser.py
python3 tools/host_tests/test_ui_realtime.py
echo "== 盤面（位置の状態）4台・8台 =="
$CXX -DNUM_READERS_CONFIG=4 tools/host_tests/test_board.cpp src/board.cpp src/layout.cpp -o "$OUT/t6a"
"$OUT/t6a"
$CXX -DNUM_READERS_CONFIG=8 tools/host_tests/test_board.cpp src/board.cpp src/layout.cpp -o "$OUT/t6b"
"$OUT/t6b"
echo "== ゲーム（game/）の部品: コードの表の一致・和音の高さ・トリックの判定・ヒント・音・進行（本物のブラウザ）=="
python3 tools/host_tests/test_game_js.py
echo "== ゲームの画面を、本物のブラウザで、マウスの操作どおりに動かす =="
python3 tools/host_tests/test_game_ui.py
echo "== メロディの画面（ピアノロール・自動でメロディをつける・コードとメロディのプリセット）を、本物のブラウザで、マウスの操作どおりに動かす =="
python3 tools/host_tests/test_melody_studio_ui.py
echo "== 自作コード・コードの編集・ダブルクリックで置く・技の詳細（曲の例）を、本物のブラウザで、マウスの操作どおりに動かす =="
python3 tools/host_tests/test_chordbook_ui.py
echo "== スマホ（iPhone の大きさ・タッチ。縦持ち・横持ち）で、ゲームが動くか（Chrome のスマホ表示）=="
python3 tools/host_tests/test_mobile_ui.py
echo "== 第7弾: クリアの結果・スマホ縦持ちの配置・チャレンジステージ・分割したマス（マウス・指の操作）=="
python3 tools/host_tests/test_round7_ui.py
echo "== 第8弾: スタンプ・画面の記録・分割の駒・ガイドと盤の位置・指の範囲選択（スマホの縦・横）=="
python3 tools/host_tests/test_round8_ui.py
echo "== 第10弾: 使い方の画面（動く図）。タイトル・遊ぶ画面・MENU から開く・矢印キー・Esc・スマホの縦・横 =="
python3 tools/host_tests/test_round10_ui.py
echo "== 第11弾: 音量のメニュー（ドラム・バッキングを別々に）・もとの駒をもとにしたコードは「自作」の段（マウス・指の操作）=="
python3 tools/host_tests/test_round11_ui.py
echo "== 第12弾: シークバー（演奏の位置・巻き戻し・早送り）。本物のマウス・指。PC・スマホの縦・横 =="
python3 tools/host_tests/test_round12_ui.py
echo "== 第13弾: 止めているときのシークバー（指）・メロディの画面のダブルタップで消す・パッシング・ディミニッシュ（ご指定の例）=="
python3 tools/host_tests/test_round13_ui.py
echo "== 第14弾: 駒の上の3Dの人型（姿勢の割り当て・偽終止で考える人・分割・下のカードの絵・?figures=0）=="
python3 tools/host_tests/test_figures_ui.py
echo "== 第15弾: 点が動いた理由の見せ方（駒の上の札・得点の横の増減・右の欄の足し算・演奏が通る技の光）。PC・スマホ縦 =="
python3 tools/host_tests/test_round15_ui.py
echo "== 第15弾: 入口の作り直し（先に聴かせて、あとで名前をつける。▶ お手本を聴く・目標の文・理論の助け ON/OFF）。PC・スマホ縦 =="
python3 tools/host_tests/test_round16_ui.py
echo "== 第15弾 4回目: 振動（スマホの手ごたえ）。Android = 震える・パソコン・iPhone = 震えない・音量のメニューの ON / OFF・保存・iPhone の実験（?haptics=ios）=="
python3 tools/host_tests/test_round17_ui.py
echo "== 第16弾: チュートリアルの説明（絵つきのスライド・「ガイド」・黄色）・コードの名前の読み方・点の札のタップで消す・スマホの大きさ・ヒントの札の姿勢・人型の肩と頭（PC・スマホ縦・横）=="
python3 tools/host_tests/test_round18_ui.py
echo "== 第17弾の画面（iPhone の振動のスイッチ・ヒント既定 ON・スライドのポップアップ・用語の説明・弱進行）=="
python3 tools/host_tests/test_round19_ui.py
echo "== 第22弾: 被験者の記録から見つけた不具合（iPhone のトレイのスワイプ・スマホで盤が霧に沈む・黒鍵の位置・札のゴーストクリック・スライドの駒の絵・人型の意味のページ）=="
python3 tools/host_tests/test_round22_ui.py
echo "== 第23弾: 音楽理論の基礎（7つの章・鍵盤・クイズ・組み立て・コード・コード進行）・機能の案内（はじめての吹き出し）・振動の確認ページの K（PC・スマホ縦・横）=="
python3 tools/host_tests/test_round23_ui.py
python3 tools/host_tests/test_round24_ui.py
echo "== 第26弾: 音楽理論の基礎（音程の名前・音程の表・階段・A メジャー・画面の揺れ・中央そろえ・ドラッグで並べる・つぎへの停止・コードの働き・演奏の速さ）=="
python3 tools/host_tests/test_round26_ui.py
echo "== 第27弾: 増・減は 減5度（増4度）だけくわしく・コードの働きの役割の言葉・下の点も、課題が終わるまで止める =="
python3 tools/host_tests/test_round27_ui.py
echo "== 第28弾: 増5度・オクターブ・Tab キー・音の再開・下の点の当たり・小さい文字の下限（PC・スマホ縦・横）=="
python3 tools/host_tests/test_round28_ui.py
echo "== 第29弾: 先走りの説明をしない・異名同音・主音・キー・発展の1枚（dim・aug）・横画面で見切れない（高さ 270〜330px）・安全領域・低い横画面の遊ぶ画面・CSS の vh =="
python3 tools/host_tests/test_round29_ui.py
echo "== 第14弾: 遊びの記録（開発用 ?rec=...）。ブリッジの受け口・本物の Chrome での記録・質問・保存・分析 =="
python3 tools/host_tests/test_telemetry.py
python3 tools/host_tests/test_recorder_ui.py
echo "== 遊びの記録を、被験者の端末から Firebase へ自動で送る・Mac で受け取る（にせの Firebase）=="
python3 tools/host_tests/test_recorder_cloud.py
echo "== 第30弾: 記録の画面（「終わる」の案内・小さい画面でも始められる・半透明でさわれない印の枠・QR コードの道具 = A4 縦・横の PNG と PDF）=="
python3 tools/host_tests/test_round30_ui.py
echo "== 第32弾: ソフトウェアプロトタイプの完成（機能の案内 10 → 6 + 便利な機能・タイトルの「ここから」・t00 の条件つき短縮・同時接続）=="
python3 tools/host_tests/test_round32_ui.py
echo "== 第33弾: 音楽理論の基礎（鍵盤を上に留める・点を「つぎへ」から離す・本文を1文ずつ。PC・スマホの縦・横・向きの変更）=="
python3 tools/host_tests/test_round33_ui.py
echo "== 第34弾: 調査モード（?study=pilot / main）の分析の道具（参加者ごとのまとめ・成長カード・CSV。Chrome なし）=="
python3 tools/host_tests/test_analyze_study.py
echo "== 第34弾: 調査モード（?study=pilot / main）。同意・背景・テスト・実技・理論（調査用）・チュートリアル・結果・記録・再開・スマホ =="
python3 tools/host_tests/test_round34_ui.py
echo "== 技の詳細に、曲の YouTube の動画を埋め込む（2026-12-22。ご提案）=="
python3 tools/host_tests/test_round35_ui.py
echo "== 第37弾: 用語の青い下線（行の終わりの禁則・キーボード）・数の範囲の折り返し・結果の比べる行・文の直し =="
python3 tools/host_tests/test_round36_ui.py
echo "== 第39弾（2026-12-23 の 5回目）: 調査モードの「操作の練習」（事前テストの前。置く・動かす・外す。PC のマウス・スマホの指・再開・記録）=="
python3 tools/host_tests/test_round39_ui.py
echo "== 第43弾（2026-12-28）: 1人目の前の総点検で直したこと（盤が隠れない・札が重ならない・「次へ」の位置・折り返し・終わりの画面・指の押し・英語や絵文字の見出しがない）=="
python3 tools/host_tests/test_round43_ui.py
echo "== 第44弾（2026-12-29）: 改行（iPhone の Safari と同じ文節の改行）・青い下線は最初の1回・駒の列をなぞる・技の札が候補の札に重ならない・調査の画面・記録用の印・QR コード =="
python3 tools/host_tests/test_round44_ui.py
echo "== 第45弾（2026-12-29 午後）: 調査の「いま何の時間か」（扉・札・白い紙と黒い画面・進み具合）・1枚の QR コードで番号は自動・事後のメロディが王道進行になる・理論の基礎に足した2枚 =="
python3 tools/host_tests/test_round45_ui.py
echo "== 第46弾（2026-12-29 夜）: 段階の切り替わり（扉が画面をおおってから後ろを替える・1コマずつ）・アンケートの扉・自由な時間は残り3分から終われる・メロディの課題の2つの数・理論の基礎の上の欄 =="
python3 tools/host_tests/test_round46_ui.py
echo "== 第47弾（2026-12-30）: 1人目の観察で分かったこと: 画面の使い方の1枚・押せる見本・音だけの鍵盤・メロディの帯で巻き戻し・課題の時間の上限 =="
python3 tools/host_tests/test_round47_ui.py
echo "== 第48弾（2026-12-30）: ふだんの遊びの総点検: 作りかけの盤がなくならない・長押しのメニュー・コードの読み方・結果の画面・メロディの帯・点の理由の札・条件をこわさないヒント・調査は固定した版へ =="
python3 tools/host_tests/test_round48_ui.py
echo "== 第50弾（2026-12-31）: 2人目の観察で分かったこと: まだ終わっていないことを出す・調査で通さない2枚・静かな場所で音を出して・操作の練習の残り =="
python3 tools/host_tests/test_round50_ui.py
echo "== Safari と同じエンジン（WebKit）で全画面を見る: 言葉の途中で折れない・横にずれない・文字が切れない（iPhone の縦 2通り・横・Mac。Chrome では見つからない崩れ）=="
python3 tools/host_tests/test_safari_ui.py
echo "== 公開ページ（https。ブリッジなし）: リズム・コード編集の内容の取り込み =="
python3 tools/host_tests/test_pages_ui.py
echo "== 全端末への共有（にせの Firebase）: ブリッジが書く側・ゲームが読む側 =="
python3 tools/host_tests/test_cloud_sync.py
python3 tools/host_tests/test_cloud_game.py
echo "== 編集画面が作った「公開ページ用のリンク」を、ゲーム側の読み取りで読み直す（通しの確認）=="
python3 tools/host_tests/test_editor_pages.py
echo "== でたらめ操作（開いた画面・結果・盤と3Dの一致が、こわれないか。PC・スマホ縦・横・タブレット）=="
python3 tools/host_tests/test_fuzz_ui.py 200
echo "== ゲームを配るサーバーと、実機の盤とのつなぎ（疑似ESP32 + 本物のブリッジ + ブラウザ）=="
python3 tools/host_tests/test_game_server.py
echo "== MIDI メッセージ・ブリッジ用の行 =="
$CXX tools/host_tests/test_midi_protocol.cpp src/midi_protocol.cpp -o "$OUT/t7"
"$OUT/t7"
if [ -x tools/.venv/bin/python ]; then
  echo "== PC側ブリッジ（疑似ESP32 → 仮想MIDIポート）=="
  tools/.venv/bin/python tools/host_tests/test_bridge.py
else
  echo "（PC側ブリッジのテストは、tools/.venv がないのでスキップ。sh tools/setup_bridge.sh で用意できます）"
fi
echo "すべて合格しました。"
