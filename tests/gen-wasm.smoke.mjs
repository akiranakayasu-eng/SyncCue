// Smoke test: load gen_wasm.wasm; check each pattern's size and a few pixels, and that bad parameters are refused.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { instance } = await WebAssembly.instantiate(readFileSync("crates/gen-wasm/target/wasm32-unknown-unknown/release/gen_wasm.wasm"), {});
const x = instance.exports;
const call = (...a) => { const r = x.gen_render(...a); const n = new DataView(x.memory.buffer).getUint32(r, true); const o = new Uint8Array(x.memory.buffer.slice(r + 4, r + 4 + n)); x.gen_free(r, 4 + n); return o; };
const px = (b, w, X, Y) => Array.from(b.slice((Y * w + X) * 4, (Y * w + X) * 4 + 4));
let b = call(0, 16, 2, 64, 48); assert.equal(b.length, 64 * 48 * 4); assert.deepEqual(px(b, 64, 0, 5), [255, 255, 255, 255]); assert.deepEqual(px(b, 64, 8, 8), [0, 0, 0, 255]);
b = call(1, 0, 0, 70, 4); assert.deepEqual(px(b, 70, 10, 0), [191, 191, 0, 255]);
b = call(2, 5, 0, 100, 2); assert.deepEqual(px(b, 100, 99, 0), [255, 255, 255, 255]);
b = call(3, 4, 0, 16, 16); assert.deepEqual(px(b, 16, 4, 0), [0, 0, 0, 255]);
b = call(4, 3, 0, 40, 30); assert.deepEqual(px(b, 40, 20, 15), [0, 0, 0, 255]);
assert.equal(call(0, 4, 4, 10, 10).length, 0, "line >= cell refused"); assert.equal(call(9, 0, 0, 10, 10).length, 0, "unknown kind refused"); assert.equal(call(1, 0, 0, 0, 10).length, 0, "zero size refused");
console.log("gen-wasm smoke: ok");
