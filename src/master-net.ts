// SyncCue main process: the UDP side of a protocol-1 master (beacon 47800, clock pong 47801, cq repeats). The logic is the shared core's MasterOut (master-wasm); this file only moves bytes and keeps the clock.
// No Electron import, so it runs (and is tested) in plain Node. A closed show network is assumed (no encryption), like the rest of the protocol.
import dgram from "node:dgram";
import { createMaster, type CueCmdJson, type Sent } from "./master-out";

export const BEACON_PORT = 47800, CLOCK_PORT = 47801;
export interface MasterNetOptions { wasm: BufferSource; mid: string; name?: string; ver?: string; /** extra unicast beacon addresses (the protocol's --to) */ to?: string[]; /** beacon route: default broadcast + loopback */ broadcast?: string[]; beaconPort?: number; clockPort?: number; pollMs?: number }

export async function startMasterNet(o: MasterNetOptions) {
  const t0 = process.hrtime.bigint(); const now = (): number => Number(process.hrtime.bigint() - t0) / 1e9; // the master's host clock (seconds): pongs and `at` use this one
  const master = await createMaster(o.wasm, { mid: o.mid, since: Date.now() / 1000, name: o.name, ver: o.ver });
  const beaconPort = o.beaconPort ?? BEACON_PORT, clockPort = o.clockPort ?? CLOCK_PORT;
  const route = [...new Set([...(o.broadcast ?? ["255.255.255.255", "127.0.0.1"]), ...(o.to ?? [])])];
  const out = dgram.createSocket("udp4"); const clock = dgram.createSocket({ type: "udp4", reuseAddr: true });
  out.on("error", (e) => console.error("synccue: beacon socket:", e.message)); clock.on("error", (e) => console.error("synccue: clock socket:", e.message));
  await new Promise<void>((r) => out.bind(0, () => { out.setBroadcast(true); r(); }));
  await new Promise<void>((r) => clock.bind(clockPort, r));
  clock.on("message", (msg, rinfo) => { const t2 = now(); const reply = master.pong(new Uint8Array(msg), t2, now()); if (reply) clock.send(reply, rinfo.port, rinfo.address); });
  const timer = setInterval(() => { for (const m of master.poll(now())) for (const a of route) out.send(m, beaconPort, a, () => {}); }, o.pollMs ?? 50);
  return {
    /** Queue a cue command. `inS` = start this many seconds from now (>= 0.5 keeps every copy in time); sets `at` on the master clock. */
    send(cmd: CueCmdJson, inS?: number): Sent | undefined { const c = inS === undefined ? cmd : { ...cmd, at: now() + inS }; return master.send(c, now()); },
    now,
    stop() { clearInterval(timer); master.dispose(); out.close(); clock.close(); },
  };
}

/** Never sent to, whatever is configured (Akira's standing rule: the box at this address is never a target). */
export const NEVER_SEND_TO = ["10.7.157.223"];
/** The beacon route of a test or show run. Unicast only unless SYNCCUE_ALLOW_BROADCAST=1: a launched SyncCue never reaches machines it was not told about (Pro, other nodes). */
export function masterRoute(to: string[], env: Record<string, string | undefined>): { to: string[]; broadcast: string[] } | { error: string } {
  const list = [...new Set([...to, ...(env.SYNCCUE_TO ?? "").split(",").map((x) => x.trim()).filter(Boolean)])].filter((a) => !NEVER_SEND_TO.includes(a));
  const allowB = env.SYNCCUE_ALLOW_BROADCAST === "1";
  if (!list.length && !allowB) return { error: "No target: set SYNCCUE_TO=ip,ip (unicast) or SYNCCUE_ALLOW_BROADCAST=1 / 送り先が未設定です" };
  return { to: list, broadcast: allowB ? ["255.255.255.255", "127.0.0.1"] : [] };
}
