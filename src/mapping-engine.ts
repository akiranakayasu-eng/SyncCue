// stage-core の wasm 窓口（crates/mapping-wasm）の薄い JS 側。計算は全部 Rust 側。
// Thin JS side of the stage-core wasm facade (crates/mapping-wasm). All math is in Rust.
export interface P { x: number; y: number }
export interface Surface { corners: [P, P, P, P]; mesh_cols: number; mesh_rows: number; mesh: P[] }
export interface Screen { corners: [P, P, P, P]; blend: [number, number, number, number]; gamma: number }
export interface MappingEngine {
  /** Surface points (u, v) -> Stage points (x, y). */
  stagePoints(surface: Surface, uv: [number, number][]): [number, number][];
  /** The surface point under a Stage point; null for a degenerate quad. May lie outside 0..1. */
  surfacePointAt(surface: Surface, q: [number, number]): [number, number] | null;
  /** A Stage point in a projector's frame; null for a degenerate quad. */
  stageToFrame(screen: Screen, q: [number, number]): [number, number] | null;
}
interface Exports { memory: WebAssembly.Memory; map_alloc(n: number): number; map_free(p: number, n: number): void;
  map_stage_points(p: number, n: number): number; map_surface_point_at(p: number, n: number): number; map_stage_to_frame(p: number, n: number): number }

export async function createMappingEngine(wasm: BufferSource | Response | Promise<Response>): Promise<MappingEngine> {
  const src = wasm instanceof Response || wasm instanceof Promise ? await WebAssembly.instantiateStreaming(wasm as Response | Promise<Response>, {}) : await WebAssembly.instantiate(wasm as BufferSource, {});
  const x = src.instance.exports as unknown as Exports;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const call = <T,>(f: (p: number, n: number) => number, v: unknown): T => {
    const b = enc.encode(JSON.stringify(v)); const p = x.map_alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b);
    const r = f(p, b.length); x.map_free(p, b.length);
    const n = new DataView(x.memory.buffer).getUint32(r, true); const s = dec.decode(new Uint8Array(x.memory.buffer, r + 4, n)); x.map_free(r, 4 + n);
    const o = JSON.parse(s) as { ok: boolean; error?: string } & T; if (!o.ok) throw new Error(o.error ?? "mapping engine error"); return o;
  };
  return {
    stagePoints: (surface, uv) => call<{ points: [number, number][] }>(x.map_stage_points, { surface, uv }).points,
    surfacePointAt: (surface, q) => call<{ uv: [number, number] | null }>(x.map_surface_point_at, { surface, q }).uv,
    stageToFrame: (screen, q) => call<{ frame: [number, number] | null }>(x.map_stage_to_frame, { screen, q }).frame,
  };
}
