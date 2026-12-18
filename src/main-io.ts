// SyncCue の main 側: UDP の OSC 入口（Mitti 互換の命令を受け、状態を返す）。基盤・シェルはここを知らない。
// SyncCue main process: the UDP OSC entry (receives Mitti-compatible commands, replies with status). The base and the shell do not know this file.
// 受けたパケットは renderer（cue-core の wasm がある所）へ渡し、返信パケットを renderer から受けて送る。
// Packets go to the renderer (where the cue-core wasm lives); the reply packets come back and are sent from here.
// 閉じたネットワーク向け（暗号なし・認証なし、Mitti と同じ扱い）。 / Meant for a closed show network (no encryption, no authentication, like Mitti).
import dgram from "node:dgram";
import fs from "node:fs/promises";
import path from "node:path";
import { dialog } from "electron";

/** 既定のポート。SyncPlayer の制御口（9310）・同期（47800 台）・Mitti（51000）と衝突しない。 / Default port: clear of SyncPlayer's control port (9310), sync (47800s) and Mitti (51000). */
export const OSC_PORT = 51010;
let sock: dgram.Socket | undefined;

const playlistFilters = [{ name: "SyncCue playlist", extensions: ["syncplaylist", "json"] }];
let pushToRenderer: ((id: string, payload: unknown) => void) | undefined;

export const ioHandlers: Record<string, (payload: unknown) => void> = {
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
