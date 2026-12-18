// SyncCue as a protocol-1 master: a thin wrapper over master-wasm (syncplayer-proto's MasterOut). No protocol logic here; UDP and the clock belong to the caller (Electron main).
export interface MasterWasm { memory: WebAssembly.Memory; m_alloc(n: number): number; m_free(p: number, n: number): void; m_new(a: number, b: number, since: number, c: number, d: number, e: number, f: number): number; m_free_handle(h: number): void; m_poll(h: number, now: number): number; m_send(h: number, p: number, n: number, now: number): number; m_pong(p: number, n: number, t2: number, t3: number): number; m_kind(p: number, n: number): number }
export interface Sent { seq: number; short_lead: boolean }
export interface CueCmdJson { c: string; at?: number; cue?: string; clip?: string; in?: number; out?: number; sp?: number; [k: string]: unknown }
const enc = new TextEncoder(), dec = new TextDecoder();

export async function createMaster(wasm: Promise<Response> | BufferSource, o: { mid: string; since: number; name?: string; ver?: string }) {
  const src = wasm instanceof Promise ? await WebAssembly.instantiateStreaming(wasm, {}) : await WebAssembly.instantiate(wasm, {});
  const x = src.instance.exports as unknown as MasterWasm;
  const put = (b: Uint8Array): [number, number] => { if (!b.length) return [0, 0]; const p = x.m_alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
  const take = (r: number): Uint8Array => { const n = new DataView(x.memory.buffer).getUint32(r, true); const out = new Uint8Array(x.memory.buffer.slice(r + 4, r + 4 + n)); x.m_free(r, 4 + n); return out; };
  const withBytes = <T>(b: Uint8Array, f: (p: number, n: number) => T): T => { const [p, n] = put(b); try { return f(p, n); } finally { if (n) x.m_free(p, n); } };
  const [a, an] = put(enc.encode(o.mid)), [b, bn] = put(enc.encode(o.name ?? "")), [c, cn] = put(enc.encode(o.ver ?? ""));
  const h = x.m_new(a, an, o.since, b, bn, c, cn); for (const [p, n] of [[a, an], [b, bn], [c, cn]]) if (n) x.m_free(p, n);
  return {
    /** Messages to send now (encoded), in order: the beacon when due, then one copy of each command due. Call about every 50 ms. */
    poll(now: number): Uint8Array[] { const all = take(x.m_poll(h, now)); const out: Uint8Array[] = []; const dv = new DataView(all.buffer, all.byteOffset, all.byteLength); for (let i = 0; i < all.length;) { const n = dv.getUint32(i, true); out.push(all.slice(i + 4, i + 4 + n)); i += 4 + n; } return out; },
    /** Queue a cue command (JSON of cue-msg's CueCmd); returns its seq, or undefined if it is not a valid command. */
    send(cmd: CueCmdJson, now: number): Sent | undefined { const r = withBytes(enc.encode(JSON.stringify(cmd)), (p, n) => take(x.m_send(h, p, n, now))); return r.length ? (JSON.parse(dec.decode(r)) as Sent) : undefined; },
    /** The reply to an encoded clock ping, or undefined when it is not a ping. t2 = receive time, t3 = send time (master clock). */
    pong(ping: Uint8Array, t2: number, t3: number): Uint8Array | undefined { const r = withBytes(ping, (p, n) => take(x.m_pong(p, n, t2, t3))); return r.length ? r : undefined; },
    /** The kind letter of an encoded message ("p" ping, "h" hello, ...), or "" if it cannot be read. */
    kind(d: Uint8Array): string { return dec.decode(withBytes(d, (p, n) => take(x.m_kind(p, n)))); },
    dispose() { x.m_free_handle(h); },
  };
}
