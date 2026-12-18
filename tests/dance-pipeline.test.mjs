// Plain-Node test of the dance path: recorded body frames -> feature.speed -> link.map -> OSC out node -> adapter payload (what main would send as UDP).
import { build } from "esbuild"; import assert from "node:assert/strict";
await build({ stdin: { contents: `export * from "./vendor/nodebase/packages/core/src"; export { stdPlugin } from "./vendor/nodebase/packages/std/src"; export { bodyPlugin, bodyFeaturesPlugin, linkPlugin, pushBodyFrame, stopBody } from "./vendor/nodebase/packages/ui/src"; export { oscOutPlugin } from "./src/osc-out-node";`, resolveDir: process.cwd(), loader: "ts" }, bundle: true, platform: "node", format: "esm", outfile: "/tmp/dance-pipeline.mjs", logLevel: "silent", loader: { ".tsx": "tsx" }, jsx: "automatic" });
const M = await import("/tmp/dance-pipeline.mjs");
const reg = new M.Registry(); reg.useAll([M.stdPlugin, M.bodyPlugin, M.bodyFeaturesPlugin, M.linkPlugin, M.oscOutPlugin]);
const graph = { nodes: [
  { id: "sp", type: "feature.speed", pos: [0, 0], params: { joint: -1, max: 2 } },
  { id: "mp", type: "link.map", pos: [0, 0], params: { inLo: 0, inHi: 2, outLo: 0, outHi: 100 } },
  { id: "out", type: "synccue.osc.out", pos: [0, 0], params: { address: "/dance/energy", host: "127.0.0.1", port: 9000 } } ],
  edges: [{ from: ["sp", "speed"], to: ["mp", "in"] }, { from: ["mp", "out"], to: ["out", "value"] }], groups: [] };
const eng = M.createEngine(graph, reg, { dt: 1 / 30, seed: 1 }); const sent = []; const io = reg.ios.get("synccue.osc-out");
const decode = (b) => { const s = Buffer.from(b); const z = s.indexOf(0); const addr = s.toString("utf8", 0, z); const off = (z + 4) & ~3; assert.equal(s.toString("utf8", off, off + 2), ",f"); return [addr, s.readFloatBE(off + 4)]; };
let clock = 0; const frame = (x) => ({ present: true, centroid: [x, 0, 2], velocity: [0, 0, 0], bodies: [] });
for (let i = 0; i < 60; i++) { clock += 33; M.pushBodyFrame(frame(i * 0.05), clock); eng.tick(); io.onTick({ time: i / 30, output: (n, p) => eng.output(n, p), send: (p) => sent.push(p) }); }
assert.ok(sent.length >= 2, `sent ${sent.length}`); const [addr, v] = decode(sent.at(-1).data); assert.equal(addr, "/dance/energy"); assert.equal(sent.at(-1).address, "127.0.0.1"); assert.equal(sent.at(-1).port, 9000);
assert.ok(v > 30 && v <= 100, `value ${v}`); // 0.05 m per 33 ms = about 1.5 m/s -> about 75 on the 0..100 scale
console.log(`dance pipeline test: ok (${sent.length} OSC packets, last ${addr} ${v.toFixed(1)})`);
