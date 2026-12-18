// SyncCue: the OSC output node. A number (from a link or feature node) goes to an OSC address on a host and port, as one float32 argument.
// Sound and music engines (Max, Ableton, ...) listen for it. Sends when the value changes by more than 1/10000, and at least once a second so a listener that starts late catches up.
import type { IODef, NodeTypeDef, Plugin } from "../vendor/nodebase/packages/core/src";

const pad4 = (n: number) => (n + 4) & ~3;
/** One OSC message with a single float32 argument (OSC 1.0): padded address, ",f", big-endian float. */
export function oscFloat(address: string, value: number): Uint8Array {
  const a = new TextEncoder().encode(address); const out = new Uint8Array(pad4(a.length) + 4 + 4);
  out.set(a, 0); out[pad4(a.length)] = 0x2c; out[pad4(a.length) + 1] = 0x66; // ",f"
  new DataView(out.buffer).setFloat32(pad4(a.length) + 4, value, false); return out;
}

interface Sink { address: string; host: string; port: number; value: number }
const sinks = new Map<string, Sink>(); let counter = 0; // 消したノードの値が残る（照明の universe と同じ既知の制約）/ a deleted node leaves its last value behind (same known limit as the lighting universe node)

export const oscOutNode: NodeTypeDef = {
  type: "synccue.osc.out",
  params: [{ name: "address", default: "/synccue/value" }, { name: "host", default: "127.0.0.1" }, { name: "port", default: 9000, min: 1, max: 65535 }],
  inputs: () => [{ name: "value", type: "bundle", default: Float32Array.of(0) }],
  outputs: () => [],
  evaluate(ctx) {
    const v = ctx.inputs.value; const x = v instanceof Float32Array && v.length ? v[0] : 0;
    const key = (ctx.state.key ??= `osc${++counter}`) as string;
    const address = String(ctx.params.address ?? ""), host = String(ctx.params.host ?? ""), port = Math.floor(Number(ctx.params.port));
    if (!address.startsWith("/") || !host || !(port >= 1 && port <= 65535) || !Number.isFinite(x)) { sinks.delete(key); return; }
    sinks.set(key, { address, host, port, value: x });
  },
};

/** Hands the changed values to the main process (the existing `synccue.osc-out` handler does the UDP). */
export function createOscOutAdapter(): IODef {
  const last = new Map<string, { v: number; t: number }>();
  return {
    id: "synccue.osc-out",
    onTick(ctx) {
      for (const [id, s] of sinks) {
        const p = last.get(id);
        if (p && Math.abs(p.v - s.value) <= 1e-4 && ctx.time - p.t < 1) continue;
        last.set(id, { v: s.value, t: ctx.time }); ctx.send({ address: s.host, port: s.port, data: oscFloat(s.address, s.value) });
      }
    },
  };
}
export const oscOutPlugin: Plugin = {
  id: "app.synccue.osc-out", version: "0.1.0", name: "SyncCue OSC out", description: "OSC output node (one float to an address).",
  register(host) { host.registerNodeType(oscOutNode); host.registerIO(createOscOutAdapter()); },
};
