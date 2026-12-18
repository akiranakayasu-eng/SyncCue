// cue-core の wasm 窓口（crates/cue-wasm）の薄い JS 側。時計は呼び出し側が渡す（ここでは読まない）。
// Thin JS side of the cue-core wasm facade. The caller passes the clock; nothing here reads it.
export interface CueSpec { id: string; name: string; clip: string; clip_duration_ms: number; [k: string]: unknown }
export interface Playlist { version: 1; fps: number; loop_playlist: boolean; cues: CueSpec[] }
export type EngineEvent = string | Record<string, unknown>;
export interface EngineStatus { current_name: string | null; current_cue_id: string | null; time_left_ms: number; position_ms: number; state: "Stopped" | "Playing" | "Paused" | "WaitingAtStart" | "WaitingAtEnd"; next_name: string | null }
export interface CueEngine {
  /** A command in cue-core's JSON form: "Play", "Next", { GotoCue: "A" } ... Returns the events. */
  command(cmd: string | Record<string, unknown>, nowMs: number): EngineEvent[];
  tick(nowMs: number): EngineEvent[];
  status(): EngineStatus;
  /** One received OSC packet (bytes). */
  osc(packet: Uint8Array, nowMs: number): { events: EngineEvent[]; ignored: string[] };
  /** The status as OSC reply packets (Mitti-compatible names). */
  oscStatus(): Uint8Array[];
  addresses(): { address: string; direction: string; args: string; doc: string; origin: string }[];
  dispose(): void;
}
interface Exports { memory: WebAssembly.Memory; cue_alloc(n: number): number; cue_free(p: number, n: number): void; engine_new(p: number, n: number): number; engine_free(h: number): void;
  engine_command(h: number, p: number, n: number, now: number): number; engine_tick(h: number, now: number): number; engine_status(h: number): number;
  osc_apply(h: number, p: number, n: number, now: number): number; osc_addresses(): number; osc_status(h: number): number }

export async function createCueEngine(wasm: BufferSource | Response | Promise<Response>, playlist: Playlist): Promise<CueEngine> {
  const src = wasm instanceof Response || wasm instanceof Promise ? await WebAssembly.instantiateStreaming(wasm as Response | Promise<Response>, {}) : await WebAssembly.instantiate(wasm as BufferSource, {});
  const x = src.instance.exports as unknown as Exports;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const put = (b: Uint8Array): [number, number] => { const p = x.cue_alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
  const take = (p: number): unknown => { const n = new DataView(x.memory.buffer).getUint32(p, true); const s = dec.decode(new Uint8Array(x.memory.buffer, p + 4, n)); x.cue_free(p, 4 + n); return JSON.parse(s); };
  const takeBytes = (p: number): Uint8Array => { const n = new DataView(x.memory.buffer).getUint32(p, true); const b = new Uint8Array(x.memory.buffer, p + 4, n).slice(); x.cue_free(p, 4 + n); return b; };
  const withBuf = <T,>(b: Uint8Array, f: (p: number, n: number) => T): T => { const [p, n] = put(b); try { return f(p, n); } finally { x.cue_free(p, n); } };
  const ok = <T extends { ok: boolean; error?: string }>(r: unknown): T => { const v = r as T; if (!v.ok) throw new Error(v.error ?? "cue engine error"); return v; };
  const h = withBuf(enc.encode(JSON.stringify(playlist)), (p, n) => x.engine_new(p, n));
  if (h < 1) throw new Error("invalid playlist");
  return {
    command: (cmd, now) => ok<{ ok: boolean; events: EngineEvent[] }>(withBuf(enc.encode(JSON.stringify(cmd)), (p, n) => take(x.engine_command(h, p, n, now)))).events,
    tick: (now) => ok<{ ok: boolean; events: EngineEvent[] }>(take(x.engine_tick(h, now))).events,
    status: () => ok<{ ok: boolean; status: EngineStatus }>(take(x.engine_status(h))).status,
    osc: (pkt, now) => { const r = ok<{ ok: boolean; events: EngineEvent[]; ignored: string[] }>(withBuf(pkt, (p, n) => take(x.osc_apply(h, p, n, now)))); return { events: r.events, ignored: r.ignored }; },
    oscStatus: () => { const b = takeBytes(x.osc_status(h)); const dv = new DataView(b.buffer); const out: Uint8Array[] = []; for (let i = 0; i + 4 <= b.length;) { const n = dv.getUint32(i, true); out.push(b.slice(i + 4, i + 4 + n)); i += 4 + n; } return out; },
    addresses: () => ok<{ ok: boolean; addresses: ReturnType<CueEngine["addresses"]> }>(take(x.osc_addresses())).addresses,
    dispose: () => x.engine_free(h),
  };
}
