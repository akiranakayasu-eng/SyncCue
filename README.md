# SyncCue

[日本語](#日本語) | [English](#english)

## 日本語

SyncCue は、リアルタイム演出向けの映像・照明のキュー再生アプリ（開発中）。現場で演出プランを変えながら、複数台の SyncPlayer を表示ノードとして動かす。展示向けのループ再生は [SyncPlayer](https://github.com/akiranakayasu-eng/SyncPlayer) が担当し、SyncCue はキュー・時間軸・マッピング・外部制御を担当する。

- 状態: 仕様 v0（[docs/spec-v0.ja.md](docs/spec-v0.ja.md)）。足場（nodebase を版固定で取り込む）と、cue-core の wasm 窓口（crates/cue-wasm、試験は `npm run test:wasm`）まで。Mapping パネルの最初の一歩（crates/mapping-wasm と src/mapping-panel.ts: Stage 上の面の四角＋メッシュ格子を描き、四隅を動かす。計算は SyncPlayer の stage-core）がある。
- 作る順: (1) キュー再生と OSC、(2) 時間軸、(3) マッピング画面と Syphon/NDI 入力、(4) 自動合わせと LED ピクセル。
- 構成: 画面は ui-core・nodebase のプラグイン。中身は共有の核（同期・ショー形式・キュー・OSC・時間軸・マッピング）を版固定で取り込む。アプリ固有の設定は別の欄に保持する。
- 商用ソフト（Mitti、MadMapper、Vezér など）のコード・画像・文言は使わない。OSC の呼び名などは公開された資料に基づく。
- ライセンス: 未定（公開前に決める）。

## English

SyncCue is a cue-based playback app for live, real-time visual and lighting shows (in development). It lets an operator change the show plan on site and drives several SyncPlayer machines as display nodes. Looping exhibition playback stays in [SyncPlayer](https://github.com/akiranakayasu-eng/SyncPlayer); SyncCue handles cues, the timeline, mapping and external control.

- Status: spec v0 ([docs/spec-v0.ja.md](docs/spec-v0.ja.md), Japanese; an English version will follow), the app scaffold (nodebase pinned as a submodule) and a wasm facade over cue-core (crates/cue-wasm, tested with `npm run test:wasm`). First step of the Mapping panel (crates/mapping-wasm and src/mapping-panel.ts: draws a surface as a quad + mesh grid on the Stage and moves its corners; the math is SyncPlayer's stage-core).
- Build order: (1) cue playback and OSC, (2) timeline, (3) mapping screen and Syphon/NDI input, (4) auto-calibration and LED pixel mapping.
- Structure: the UI is a plugin for ui-core and nodebase. The inside uses shared cores (sync, show format, cue, OSC, timeline, mapping), pinned by version. App-specific settings are kept in a separate field.
- No code, images or wording of commercial software (Mitti, MadMapper, Vezér, etc.) is used. OSC names and the like follow published documentation.
- License: to be decided before the first release.
