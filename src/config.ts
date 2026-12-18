// SyncCue（アプリ側）: どのプラグインを組み込むか。基盤・シェルはここを知らない（vendor/nodebase は版固定のサブモジュール）。
// SyncCue (app side): which plugins to embed. The base and the shell do not know this file (vendor/nodebase is a pinned submodule).
// 使い方 / Build: see package.json "build:shell".
import { createElement, Fragment } from "react";
import { createHistory, type Graph, type Plugin } from "../vendor/nodebase/packages/core/src";
import { stdPlugin } from "../vendor/nodebase/packages/std/src";
import { bodyPanel, bodyPlugin, bodyFeaturesPlugin, linkPlugin } from "../vendor/nodebase/packages/ui/src";
import { createLightingPlugin, registerFixtureMode, sampleRgbMode } from "../vendor/nodebase/packages/lighting/src";
import { oscOutPlugin } from "./osc-out-node";
import { createCueEngine, type Playlist } from "./cue-engine";
import { makeCueListPanel } from "./cue-list-panel";
import { createMappingEngine } from "./mapping-engine";
import { makeMappingPanel } from "./mapping-panel";
import { createGenEngine } from "./gen-engine";
import { makePatternsPanel } from "./patterns-panel";
import genWasmUrl from "../crates/gen-wasm/target/wasm32-unknown-unknown/release/gen_wasm.wasm?url";
import mapWasmUrl from "../crates/mapping-wasm/target/wasm32-unknown-unknown/release/mapping_wasm.wasm?url";
import wasmUrl from "../crates/cue-wasm/target/wasm32-unknown-unknown/release/cue_wasm.wasm?url";
import { makeLayout, standardFourPanel, loadUiCore, ResetLayoutButton, VersionLabel, createOneUndo } from "../vendor/nodebase/packages/app-kit/src";

/** SyncCue の保存欄 / SyncCue's own entry in the saved file (app.synccue, versioned by the app). */
export const APP_ID = "synccue";

// 段 1 で cue-core・osc-core（wasm）を使うプラグインをここに足す。今は土台の標準部品だけ。
// Stage 1 adds the plugin that uses cue-core and osc-core (wasm). For now only the base's standard parts.
/** 仮の見本。保存と読み込みは次の段。 / A sample playlist; saving and loading come in the next step. */
const samplePlaylist: Playlist = { version: 1, fps: 25, loop_playlist: false, cues: [
  { id: "c1", name: "Opening", clip: "opening.mov", clip_duration_ms: 12000 },
  { id: "c2", name: "Scene A", clip: "scene-a.mov", clip_duration_ms: 20000 },
  { id: "c3", name: "Finale", clip: "finale.mov", clip_duration_ms: 15000 } ] };
const cuePlugin: Plugin = {
  id: "app.synccue.cues", version: "0.1.0", name: "SyncCue cues", description: "Cue List panel on cue-core (wasm).",
  register(host) { host.registerPanel(makeCueListPanel((pl) => createCueEngine(fetch(wasmUrl), pl), samplePlaylist)); },
};
const mappingPlugin: Plugin = {
  id: "app.synccue.mapping", version: "0.1.0", name: "SyncCue mapping", description: "Mapping panel on stage-core (wasm).",
  register(host) { host.registerPanel(makeMappingPanel(() => createMappingEngine(fetch(mapWasmUrl)))); },
};
const patternsPlugin: Plugin = {
  id: "app.synccue.patterns", version: "0.1.0", name: "SyncCue patterns", description: "Patterns panel on gen-core (wasm).",
  register(host) { host.registerPanel(makePatternsPanel(() => createGenEngine(fetch(genWasmUrl)))); },
};
// 深度・骨格の入力（基盤の汎用部品。ダンス連動の入口）/ Depth & skeleton input (generic base parts; entry of the dance link).
const bodyInputPlugin: Plugin = {
  id: "app.synccue.body", version: "0.1.0", name: "SyncCue body input", description: "Body input panel (base part).",
  register(host) { host.registerPanel(bodyPanel()); },
};
export const plugins: Plugin[] = [stdPlugin, bodyPlugin, cuePlugin, mappingPlugin, patternsPlugin, bodyInputPlugin];
export const jobIds: string[] = [];
export const spawnWorker = (): Worker => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

export function extend(graph: Graph): void {
  graph.nodes.length = 0; graph.edges.length = 0; graph.groups.length = 0; // 中立なデモのノードは消す / drop the neutral demo nodes
}

export async function makeHost(graph: Graph) {
  const core = await loadUiCore();
  const one = createOneUndo(core);
  return {
    layout: makeLayout(graph, core, { appId: APP_ID, standard: standardFourPanel }),
    toolbarExtra: createElement(Fragment, null, createElement(VersionLabel), createElement(ResetLayoutButton)),
    historyFor: (g: Graph, owner: string) => { const h = createHistory(g, { max: Infinity, onStep: one.onStep(owner) }); one.detach(owner); one.attach(owner, h); return h; },
    undoRedo: (redo: boolean) => { if (redo) one.redo(); else one.undo(); },
  };
}
