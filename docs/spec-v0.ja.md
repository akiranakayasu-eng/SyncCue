---
title: SyncCue 仕様 v0（リアルタイム演出向けアプリ）
from: tool-develop
status: open
updated: 2026-12-16
source: 製品構成の比較 https://claude.ai/artifact/X669gtcgDDN3tD4KEhxXEw、SyncPlayer docs/protocol.md・ControlPort.swift、cue-core 口の仕様 v0
---

# SyncCue 仕様 v0

結論: SyncCue は編集と操作をする Producer。画面は ui-core/nodebase のプラグイン、中身は共有の核（sync-core・show-format・cue-core・osc-core、あとで timeline-core・mapping-core・calib-core）を版固定で取り込む。SyncPlayer は表示ノード。

## 1. 重要な発見: 今の SyncPlayer は「クリップを決めた時刻に開始」を受けられない
- 同期の中身は全体で 1 本の「スケジュール」（anchorMedia・anchorHost・playing、docs/protocol.md「Where the picture is」）。どの映像も同じ時間軸の上でループする。クリップごとの予約開始・停止は無い。
- 制御口（HTTP 9310、鍵つき）は /play /pause /seek /layer /open など。各機械で今すぐ実行する命令で、時刻の予約はできず、台間のずれは数十 ms になりうる。
- したがって cue-core の `StartCue{cue, at_ms}` を表示ノードにそのまま渡す道は、今は無い。

## 2. 案（おすすめは B）
| | 中身 | 長所 | 短所 |
|---|---|---|---|
| A 制御口で送る | 各ノードの HTTP 制御口に /layer 等を撃つ | SyncPlayer を変えない | 時刻の予約がなく、同時開始がずれる。展示ノードに鍵つき HTTP を常時開ける |
| B（おすすめ）知らせに「キュー命令」を足す | master のビーコンと同じ UDP 経路に、時刻つきの命令 `k:"cq"`（※ "q" は既にポンで使用済み。clip・in/out・速さ・不透明度・at、停止・フェード）を足す。ノードは自分の時計に直して予約再生 | 既存の時計合わせと予約再生を使い、同時開始が 0.2 ms 級で揃う。知らない `k` は古い版が無視する（protocol 1 のまま） | SyncPlayer 側の変更が要る（Codex の Issue。ノードは小さく保つ） |
| C 時間軸に焼く | SyncCue が全キューを SyncPlayer のショー（1 本の時間軸）に並べて master として流す | SyncPlayer を変えない | 現場で演出を変えられない（展示向けに戻る）。キュー方式にならない |

B の方針: 命令の語彙は cue-core の Event と 1 対 1（StartCue・StopCue・Crossfade・Pause・Resume・Panic・Opacity）。SyncCue が master 役（ビーコンと時計の相手）になり、SyncPlayer ノードは follower のまま Event を実行する。素材は既存の素材配布（TCP 47802）をそのまま使う。

## 3. SyncCue の構成
- 画面（nodebase プラグイン、パネル種類は各 1 つ）: Cue List（Mitti 風）、Inspector（キューごとの設定）、Nodes（接続中のノードと状態）、Preview。
- 保存: `.syncshow`（show-format、ノードの席と画面）＋ `.syncplaylist`（cue-core の Playlist）。SyncCue 固有の設定は `app.synccue` の別欄（絶対ルール 8c）。
- 外から: osc-core（Mitti 互換の命令名と状態の返信）。UDP ポートは SyncPlayer の制御口（9310）と 47800 台に衝突しない番号を決める（案 51010。Mitti の 51000 とも別）。
- 時計: sync-core の共有時刻 1 つ。cue-core は時計を読まない（`now_ms` を渡す）。

## 4. 作る順（Akira さん決定 12/16）と第 1 段の完了条件
1. キュー再生: Cue List、cue-core 接続、OSC、SyncPlayer ノード 1〜2 台で StartCue/Stop/Crossfade/Panic が動く。完了条件: 2 台で同じキューが同時に始まる（ずれ最大 5 ms 以下をカメラなしのログで測り、見た目は Akira さんの実機確認リストへ）。
2. 時間軸（timeline-core、nodebase の画面プラグイン）。
3. マッピング画面と Syphon/NDI 入力（mapping-core）。
4. 自動合わせ・LED ピクセル（calib-core、SyncMapper の構想）。

## 5. 最初にやること
1. B の `k:"cq"` の仕様は SyncPlayer PR #529 でマージ済み（docs/protocol.md「Cue commands」、cross/proto/src/cue_msg.rs、docs/design/cue-vectors.json）。at はマスターの時計の秒、各命令を同じ seq で 0.1 秒おきに 5 回送る（0.5 秒以上先の時刻で送る）、ノードは 30 秒より先・2 秒より遅れた命令を断る、待ち 256・seq 128 個。未決: あとから入ったノードへの状態の一括送信、キューを SyncPlayer のどの層に描くか。決まったら実装の Codex Issue。
2. SyncCue リポジトリの雛形（和英併記の README、AGENTS.md に境界ルール、核は版固定）。リポジトリができしだい。
3. 核の独立リポジトリへの切り出し計画（Rust 核スレッドの宿題）に、cue-core・osc-core を含める。

## 6. 未確認
- 命令の細部は PR #529 で決定済み。残りはノード後入りの状態送信と描く層。
- MIDI/MTC の置き場（cue-core か別の time-in か）。
- 名前の商標（同名検索 1 回で該当なし。公開前に調べる）。

## 7. 未決 2 点の決定（2026-12-18、戻しやすい選択として SyncCue スレッドが決定）
1. 後入りノードへの状態の一括送信: **SyncCue（master）側で送る**。Nodes パネルがノードの新規出現（h メッセージ）を見たら、いま生きているキューごとに、再生位置を進めた `start`（in = 今の位置、at = 今 + 0.5 秒）を cq で 1 回送る。ノードに状態を持たせない。理由: ノードを小さく保てる。やり直しはマスター側の変更だけで済む。
2. キューを描く層: **Cue 専用の層（名前 `cue:<Cue ID>`）を、席ごとの Screen の既存レイヤー構造の上に動的に作って描く**。位置・四隅・メッシュ・ブレンドは Screen/Layer の既存の設定をそのまま使う（展示向けと同じ映像経路）。キューが終わったら層を消す。理由: 新しい描画経路を作らない。
3. 実装の形（案）: アプリは nodebase の app-kit 上の Electron（照明ノードアプリと同じ）。cue-core・osc-core は wasm で取り込み、UDP は Electron の main 側。ui-core・nodebase は版固定。

## 8. cq の送出側（SyncCue が master になる）（2026-12-18）
SyncPlayer 側の受信・実行は設計済み（SyncPlayer docs/design/cue-runtime.md、PR #537）。SyncCue は protocol 1 の master として振る舞う必要がある。
- master がやること: (1) ビーコン（UDP 47800、0.2 秒おき、ブロードキャスト＋`--to` 相当の宛先。`mid`・`since`・`cs`。ショーの時間軸 `s` は持たない）、(2) 時計の ping への応答（UDP 47801）、(3) 命令の送出（各 `cq` を同じ `seq` で 0.1 秒おきに 5 回。0.5 秒以上先の `at`）、(4) 後入りノードへの状態の出し直し（§7-1）、(5) 素材配布の TCP 47802（段 1 は SyncPlayer 側の既存の素材を使うので後回し）。
- 置き場所: プロトコルの組み立て・解釈（ビーコンの形、ping 応答、cq の再送スケジューラ）は共有の核（SyncPlayer cross/proto）の master 側として足し、wasm で SyncCue から呼ぶ。UDP の送受信は Electron main（main-io）。SyncCue にプロトコルの複製は作らない。
- 依頼: Rust 核スレッドに cross/proto の master 側を依頼（2026-12-18）。
