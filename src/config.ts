// SyncCue（アプリ側）: どのプラグインを組み込むか。基盤・シェルはここを知らない（vendor/nodebase は版固定のサブモジュール）。
// SyncCue (app side): which plugins to embed. The base and the shell do not know this file (vendor/nodebase is a pinned submodule).
// 使い方 / Build: see package.json "build:shell".
import { createElement, Fragment } from "react";
import { createHistory, type Graph, type Plugin } from "../vendor/nodebase/packages/core/src";
import { stdPlugin } from "../vendor/nodebase/packages/std/src";
import { makeLayout, standardFourPanel, loadUiCore, ResetLayoutButton, VersionLabel, createOneUndo } from "../vendor/nodebase/packages/app-kit/src";

/** SyncCue の保存欄 / SyncCue's own entry in the saved file (app.synccue, versioned by the app). */
export const APP_ID = "synccue";

// 段 1 で cue-core・osc-core（wasm）を使うプラグインをここに足す。今は土台の標準部品だけ。
// Stage 1 adds the plugin that uses cue-core and osc-core (wasm). For now only the base's standard parts.
export const plugins: Plugin[] = [stdPlugin];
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
