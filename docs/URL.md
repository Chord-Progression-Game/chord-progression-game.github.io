# URL 一覧（役割のある URL をまとめたもの）

最終更新: 2026-12-09。コードと資料から拾って書いた（実際に開いて確かめたものは、「確認」の列に日付を書いた）。

## 先に読む
- `127.0.0.1` の URL は、**自分の Mac の中だけ**で開く（ブリッジやサーバーが動いているときだけ。動いていなければ「接続が拒否されました」）。スマホ・ほかのパソコンからは開けない。
- **記録用の合言葉は、この文書に書かない**（公開リポジトリのため）。合言葉は `~/Library/Application Support/ChordToy/rec.json` にあり、`python3 tools/game_lab/rec_cloud.py setup` が、被験者に渡すリンクを、そのまま出す。
- このリポジトリは公開。ここに書いてよいのは「公開してよい URL」だけ（Firebase の URL は公開してよい。鍵は、別の場所）。

## 1. 早見表（まず、これ）

| 役割 | URL | 動かすもの | 確認 |
|---|---|---|---|
| **ゲーム（公開ページ）** | https://chord-progression-game.github.io/ | GitHub Pages（`main` に push すると自動で更新） | 2026-12-09 に 200 |
| **ゲーム（自分の Mac。いつでも開ける）** | http://127.0.0.1:8765/game/ | 常駐ブリッジ。内容を新しくするには `sh tools/chordtoy_agent.sh update` | 2026-12-09 に 200 |
| **リズム・コード編集の画面** | http://127.0.0.1:8765/ | 同じ常駐ブリッジ | 2026-12-09 に 200 |
| ゲーム（開発用サーバー。最新のファイルを、そのまま配る） | http://127.0.0.1:8800/ | `sh tools/game.sh`（動かしている間だけ） | — |
| ゲーム（同じ Wi-Fi のスマホ用） | http://192.168.x.x:8800/（`x` は、起動時に表示される） | `sh tools/game.sh lan` | — |
| 振動の確認ページ（iPhone・Android 用） | https://chord-progression-game.github.io/haptics-test.html | 公開ページ（`game/haptics-test.html`） | 2026-12-09 に 200 |

### 入口のちがい
| | 公開ページ | 自分の Mac（8765 の `/game/`） | 開発用サーバー（8800） |
|---|---|---|---|
| 実機の盤（ESP32）とつながる | ✕（https のため、ブリッジに届かない） | ○ | ○（ブリッジの `/api/` を中継） |
| リズム・コード編集の内容が届く | クラウド経由（4章・6章） | リアルタイム | リアルタイム |
| GarageBand への MIDI | （ブリッジなし） | ゲームを開いている間は止まる（二重に鳴らないため） | 〃 |
| 向いている使い方 | 展示・被験者・スマホ | 自分の作業・実機を使うとき | ファイルを直しながらの確認 |

## 2. リズム・コード編集の画面（http://127.0.0.1:8765/）
- 開くと、BPM・キー・ドラム・バッキングを、クリックでその場で変えられる（実機がつながっているとき）。
- **「公開ページのゲームにも送る」**: 公開ページ用のリンクを作れる。形は `https://chord-progression-game.github.io/#lib=j1.<base64url の JSON>`（`#` のあとは、サーバーには送られない）。URL は、画面で変えられる。
- 動作確認用（開発用）: アドレスの末尾に `#selftest` / `#selftest-control` / `#selftest-live` / `#selftest-game` を付けて開くと、自動でクリックして確かめる。
- ブリッジは、Host が `127.0.0.1` か `localhost` のとき以外は、403 にする（他のサイトからの悪用を防ぐため）。

## 3. 遊びの記録（開発用。被験者に渡す URL）
ふだんの遊びでは、何も記録しない。**URL に `?rec=…` を付けたときだけ**動く。

| 形 | 意味 |
|---|---|
| `…/?rec=1` | 始める前に、「初心者」か「経験者」を選ぶ画面が出る |
| `…/?rec=novice&pid=B01` | 選ぶ画面なしで、初心者として始まる（`pid` = 呼び名。英数字・`_`・`-` で 12文字まで） |
| `…/?rec=expert&pid=E01` | 経験者として始まる |
| `…/?rec=dev` | 開発用の記録 |
| **`…/?rec=1&k=<合言葉>`** | **合言葉つき**。遊んだ記録が、2秒ごとに、自動でクラウド（Firebase）へ送られる |
| `…/?rec=novice&pid=B01&k=<合言葉>` | 〃（初心者・呼び名つき） |

- `…` は、公開ページなら `https://chord-progression-game.github.io`。自分の Mac なら `http://127.0.0.1:8765/game`、開発用サーバーなら `http://127.0.0.1:8800`。
- **合言葉つきのリンクは、公開の場（SNS・公開のページ）に貼らない**。研究が終わったら、`python3 tools/game_lab/rec_cloud.py setup --new --apply` で合言葉を替えると、古いリンクからは送れなくなる。
- 合言葉なし（公開ページ・スマホ）のときは、ブラウザのメモリに持ち、画面の隅の「保存」で `.jsonl` に書き出す。自分の Mac（8765）から開いたときは、ブリッジが `~/Library/Application Support/ChordToy/sessions/` に書く。
- 常駐ブリッジが、クラウドの記録を **1分ごとに自動で受け取って** `sessions/` に書き、`report.md`（分析）も作り直す。手で取るときは `python3 tools/game_lab/rec_cloud.py fetch [--analyze]`。
- くわしくは [play_recording.md](play_recording.md)・[cloud_setup.md](cloud_setup.md)。

## 4. クラウド（Firebase Realtime Database）
| 役割 | URL・場所 |
|---|---|
| データベースの URL（公開してよい。`game/cloud.json` にも書いてある） | https://chord-progression-game-default-rtdb.asia-southeast1.firebasedatabase.app |
| リズム・コード編集の内容（公開ページが読む） | `<上の URL>/chordlines/library` |
| 遊びの記録（被験者の端末が書く。合言葉ごと） | `<上の URL>/chordlines/rec/<合言葉>/<記録の番号>/<かたまり>` |
| ルールの書きこみ（`rec_cloud.py setup --apply` が使う） | `<上の URL>/.settings/rules.json`（認証つき） |
| Firebase の管理画面（作るとき・ルールを見るとき） | https://console.firebase.google.com/ |

- **鍵（サービスアカウントの JSON）は、`~/Library/Application Support/ChordToy/cloud.json`（権限 600）だけ**。リポジトリ・画面・ログには出さない。`game/cloud.json` には、公開してよい URL だけがある。
- 設定の手順は [cloud_setup.md](cloud_setup.md)。

## 5. ゲームの URL パラメータ（動作確認・テスト用）
URL の末尾に付ける。どれも、付けなければ、ふつうの動き。

| パラメータ | 意味 |
|---|---|
| `?slides=0` | チュートリアルの説明のスライドを、自動で開かない |
| `?tour=0` | 機能の案内（はじめての吹き出し）を、自動で出さない |
| `?hints=0` / `?hints=1` | ヒントの、はじめの状態を決める |
| `?figures=0` | 駒の上の人型をやめて、これまでの形にする |
| `?q=high` / `?q=mid` / `?q=low` | 3D の細かさを固定する（スマホは、ふつう自動で下がる） |
| `?haptics=0` | iPhone の振動用スイッチを置かない |
| `?haptics=ios-touch` | iPhone でなくても、振動用スイッチを置く（テスト用） |
| `?haptics=ios` | iPhone の触覚の実験（効かない見込み。[haptics.md](haptics.md)） |
| `?hxop=0.004` | 振動用スイッチの透明度（0〜1） |
| `?cloud=off` | 公開ライブラリ（クラウド）を読まない |
| `?cloud=http://127.0.0.1:<ポート>` / `&cloudpath=…` | クラウドの代わりに、手元の（にせの）サーバーを読む。`127.0.0.1` の http だけ |
| `?rec=…` / `&pid=…` / `&k=…` | 遊びの記録（3章） |

## 6. 公開ページへ、リンクで内容を送る
- `https://chord-progression-game.github.io/#lib=j1.<コード>`: リズム・コード編集の画面が作る。ゲームが開くと、「取り込みますか」の確認が出る（同じ名前は上書き）。クラウドに自動で送る設定があるときは、リンクは要らない。

## 7. 常駐ブリッジの API（http://127.0.0.1:8765/api/…）
画面・ゲームが使う道すじ。**自分の Mac の中だけ**。POST は `Content-Type: application/json` のみ受ける。

| 道すじ | 方法 | 役割 |
|---|---|---|
| `/api/state` | GET | 実機・再生の状態（JSON）。ブラウザで開くと、中身が見える |
| `/api/status` | GET | ESP32 の `STATUS` の文字 |
| `/api/events` | GET（つなぎっぱなし） | 駒・再生位置・ライブラリの変化の通知（SSE）。`?client=game` はゲーム（つながっている間、MIDI を止める） |
| `/api/library` | GET / POST | ゲームに送る、ドラム・バッキング・進行のライブラリ（`put` / `delete`） |
| `/api/cloud` | GET / POST | 公開ページへ送る設定の状態（秘密の鍵は出さない）・`connect` / `push` / `clear` |
| `/api/telemetry` | GET / POST | 遊びの記録を受けられるか・保存先 / 記録を送る |
| `/api/control` | POST | START・STOP・BPM・キー・ドラム・バッキングなどの操作 |
| `/api/live` | POST | 編集画面での、クリックごとの反映 |
| `/api/save` | POST | パターンの保存（ESP32 に送るコマンドに変換） |
| `/api/refresh` | POST | 画面の状態の読み直し |
| `/api/bridge` | POST | ESP32 のシリアルポートへの、つなぐ（`connect`）・解除（`release`） |

- 開発用サーバー（8800）は、`/api/` を、そのまま 8765 に中継する。LAN 向け（`lan`）のときは、中継は、自分の Mac のブラウザ（127.0.0.1）にだけ。

## 8. GitHub
| 役割 | URL |
|---|---|
| リポジトリ（公開） | https://github.com/Chord-Progression-Game/chord-progression-game.github.io |
| 公開の実行の一覧（Pages に公開） | https://github.com/Chord-Progression-Game/chord-progression-game.github.io/actions |
| 公開の設定（Source を「GitHub Actions」にする） | https://github.com/Chord-Progression-Game/chord-progression-game.github.io/settings/pages |
| 公開の実行の結果（API。`gh` がない Mac で使う） | https://api.github.com/repos/Chord-Progression-Game/chord-progression-game.github.io/actions/runs |

- 公開されるのは `game/` だけ（`game/test/`・`game/dev.html` は、公開しない。公開ページの `/dev.html` が 404 になることを、2026-12-09 に確認）。`.github/workflows/pages.yml` が、`main` への push で、`game/` が変わったときだけ、公開し直す。
- 古い URL（`Chord-Progression-Game/Chord-Progression-Game`）は、転送される。

## 9. 開発用・テスト用のページ（公開されない。`game/` の中にあるので、8800 でも、8765 の `/game/` でも開ける）
| URL（`…` = `http://127.0.0.1:8800`。8765 なら `http://127.0.0.1:8765/game`） | 役割 |
|---|---|
| `…/dev.html` | 3D の盤だけの確認ページ。`?board=ⅣM7 Ⅴ7 Ⅲm7 Ⅵm7 Ⅱm7 Ⅴ7 ⅠM7 -`（盤の駒）・`&step=2`（再生位置）・`&burst=1`（演出） |
| `…/test/index.html?suite=logic`（`audio` / `game` / `score` / `haptics` / `slides` / `theory`） | 部品のテスト（`python3 tools/host_tests/test_game_js.py` が使う） |
| `…/test/figures.html?view=front` | 駒の人型の、13のポーズの見本。`view=front`（正面）/ `game`（ゲームのカメラ）・`&tilt=0`・`&cols=5`・`&only=hips,pray`（`python3 tools/game_lab/figure_sheet.py` が撮る） |

- テストが立てる `http://127.0.0.1:<ランダムなポート>/…` は、その場かぎり。

## 10. 出典・参考の URL（役割は、読むだけ）
- 曲の例・進行の出典: [songs_sources.md](songs_sources.md)（Wikipedia・Utaten など）
- 音源のクレジット（Salamander Grand Piano ほか）: `game/audio/CREDITS.md`
- 理論の出典・調べた資料: [theory_audit.md](theory_audit.md)・[progression_catalog.md](progression_catalog.md)

## 変えたとき
- ポートや道すじを変えたら、この表を直す（ポートは `tools/midi_bridge.py`・`tools/rhythm_server.py`・`tools/game_server.py`）。
- 新しい URL パラメータを足したら、5章に1行足す。
