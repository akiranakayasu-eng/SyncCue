// gen-core の wasm 窓口（crates/gen-wasm）の薄い JS 側。計算は全部 Rust 側。
// Thin JS side of the gen-core wasm facade (crates/gen-wasm). All math is in Rust.
export type PatternKind = 0 | 1 | 2 | 3 | 4;
export interface GenEngine { /** RGBA8, w*h*4 bytes; null if the parameters are refused. */ render(kind: PatternKind, a: number, b: number, w: number, h: number): Uint8ClampedArray | null }
interface Exports { memory: WebAssembly.Memory; gen_render(k: number, a: number, b: number, w: number, h: number): number; gen_free(p: number, n: number): void }
export async function createGenEngine(wasm: BufferSource | Response | Promise<Response>): Promise<GenEngine> {
  const src = wasm instanceof Response || wasm instanceof Promise ? await WebAssembly.instantiateStreaming(wasm as Response | Promise<Response>, {}) : await WebAssembly.instantiate(wasm as BufferSource, {});
  const x = src.instance.exports as unknown as Exports;
  return { render(kind, a, b, w, h) {
    const r = x.gen_render(kind, a, b, w, h); const n = new DataView(x.memory.buffer).getUint32(r, true);
    const out = n === 0 ? null : new Uint8ClampedArray(x.memory.buffer.slice(r + 4, r + 4 + n)); x.gen_free(r, 4 + n); return out;
  } };
}
