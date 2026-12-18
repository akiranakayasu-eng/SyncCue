// SyncCue の main 側: UDP の OSC 入口（Mitti 互換の命令を受け、状態を返す）。基盤・シェルはここを知らない。
// SyncCue main process: the UDP OSC entry (receives Mitti-compatible commands, replies with status). The base and the shell do not know this file.
// 受けたパケットは renderer（cue-core の wasm がある所）へ渡し、返信パケットを renderer から受けて送る。
// Packets go to the renderer (where the cue-core wasm lives); the reply packets come back and are sent from here.
// 閉じたネットワーク向け（暗号なし・認証なし、Mitti と同じ扱い）。 / Meant for a closed show network (no encryption, no authentication, like Mitti).
import dgram from "node:dgram";
import fs from "node:fs/promises";
import path from "node:path";
import { dialog } from "electron";
import { startMasterNet, masterRoute } from "./master-net";
import { type Sender } from "../vendor/nodebase/packages/output/src";
import { createNodeSender } from "../vendor/nodebase/packages/output/src/node";

/** 既定のポート。SyncPlayer の制御口（9310）・同期（47800 台）・Mitti（51000）と衝突しない。 / Default port: clear of SyncPlayer's control port (9310), sync (47800s) and Mitti (51000). */
export const OSC_PORT = 51010;
let sock: dgram.Socket | undefined;

const playlistFilters = [{ name: "SyncCue playlist", extensions: ["syncplaylist", "json"] }];
// SyncCue を SyncPlayer のノードに対する master にする（明示的に入れたときだけ。展示中の master を奪わないため）。
// Become a protocol-1 master for SyncPlayer nodes only when asked, so a running exhibition master is never taken over by launching SyncCue.
let master: Awaited<ReturnType<typeof startMasterNet>> | undefined;
async function masterStart(to: string[]): Promise<void> {
  if (master) return;
  const route = masterRoute(to, process.env); if ("error" in route) throw new Error(route.error);
  const wasmPath = process.env.SYNCCUE_MASTER_WASM ?? path.join(__dirname, "master_wasm.wasm");
  master = await startMasterNet({ wasm: await fs.readFile(wasmPath), mid: `synccue-${process.pid}`, name: "SyncCue", ver: "0.1.0", to: route.to, broadcast: route.broadcast });
}
// 照明の sACN 送出（基盤の lighting が renderer から渡す universe を送る）。 / sACN output: sends the universes the base lighting plugin hands over.
let sacn: Sender | undefined;
let pushToRenderer: ((id: string, payload: unknown) => void) | undefined;

export const ioHandlers: Record<string, (payload: unknown) => void> = {
  "lighting.sacn"(payload) {
    const p = payload as { universe?: unknown; slots?: unknown };
    if (!Number.isInteger(p?.universe) || !(p.slots instanceof Uint8Array)) return; // 形が違うものは捨てる / ignore malformed
    sacn ??= createNodeSender({ sourceName: "SyncCue" }); sacn.sendSacn(p.universe as number, p.slots);
  },
  "synccue.master-start"(payload) { const to = (payload as { to?: unknown })?.to; void masterStart(Array.isArray(to) ? to.filter((x): x is string => typeof x === "string") : []).catch((e: Error) => pushToRenderer?.("synccue.master-error", { message: e.message })); },
  "synccue.master-stop"() { master?.stop(); master = undefined; },
  "synccue.cq-send"(payload) { const p = payload as { cmd?: unknown; inS?: unknown }; if (!master || !p?.cmd || typeof p.cmd !== "object") return; const s = master.send(p.cmd as never, typeof p.inS === "number" ? p.inS : undefined); pushToRenderer?.("synccue.cq-sent", s ?? null); },
  // プレイリストの開く・保存（.syncplaylist は cue-core の Playlist の JSON）。 / Open and save a playlist (.syncplaylist is cue-core's Playlist as JSON).
  "synccue.playlist-open"() {
    void dialog.showOpenDialog({ properties: ["openFile"], filters: playlistFilters }).then(async (r) => {
      const f = r.filePaths[0]; if (r.canceled || !f) return;
      pushToRenderer?.("synccue.playlist-loaded", { name: path.basename(f), text: await fs.readFile(f, "utf8") });
    });
  },
  "synccue.playlist-save"(payload) {
    const text = (payload as { text?: unknown })?.text; if (typeof text !== "string") return;
    void dialog.showSaveDialog({ defaultPath: "show.syncplaylist", filters: playlistFilters }).then(async (r) => { if (!r.canceled && r.filePath) await fs.writeFile(r.filePath, text, "utf8"); });
  },
  "synccue.osc-out"(payload) {
    const p = payload as { address?: unknown; port?: unknown; data?: unknown };
    if (typeof p?.address !== "string" || !Number.isInteger(p.port) || !(p.data instanceof Uint8Array) || p.data.length > 1400) return; // 形が違うものは捨てる / ignore malformed
    sock?.send(p.data, p.port as number, p.address);
  },
};

export function startMain(ctx: { push(id: string, payload: unknown): void }): void {
  pushToRenderer = ctx.push;
  sock = dgram.createSocket("udp4");
  sock.on("message", (msg, rinfo) => ctx.push("synccue.osc-in", { data: new Uint8Array(msg), address: rinfo.address, port: rinfo.port }));
  sock.on("error", (e) => { console.error("synccue: OSC socket:", e.message); });
  sock.bind(OSC_PORT);
}
