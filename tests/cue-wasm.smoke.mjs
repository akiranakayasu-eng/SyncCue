// Smoke test: load cue_wasm.wasm, play a 2-cue playlist, send /mitti/play as an OSC packet. Run: npm run test:wasm
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const { instance } = await WebAssembly.instantiate(readFileSync("crates/cue-wasm/target/wasm32-unknown-unknown/release/cue_wasm.wasm"), {});
const x = instance.exports, enc = new TextEncoder(), dec = new TextDecoder();
const put = (bytes) => { const p = x.cue_alloc(bytes.length); new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes); return [p, bytes.length]; };
const take = (p) => { const n = new DataView(x.memory.buffer).getUint32(p, true); const b = new Uint8Array(x.memory.buffer, p + 4, n).slice(); x.cue_free(p, 4 + n); return b; };
const json = (p) => JSON.parse(dec.decode(take(p)));
const cmd = (h, s, t) => { const [p, n] = put(enc.encode(s)); const r = json(x.engine_command(h, p, n, t)); x.cue_free(p, n); return r; };

const playlist = { version: 1, fps: 25, loop_playlist: false, cues: [
  { id: "a", name: "A", clip: "a.mov", clip_duration_ms: 4000 },
  { id: "b", name: "B", clip: "b.mov", clip_duration_ms: 4000 } ] };
const [pp, pn] = put(enc.encode(JSON.stringify(playlist)));
const h = x.engine_new(pp, pn); assert.ok(h >= 1, "engine_new");
let r = cmd(h, '"Play"', 1000);
assert.equal(r.ok, true); assert.ok(r.events.some((e) => e.StartCue?.cue === "a"), JSON.stringify(r));
const st = json(x.engine_status(h)).status; assert.equal(st.state, "Playing"); assert.equal(st.current_name, "A");
r = cmd(h, '"Next"', 2000); assert.ok(r.events.some((e) => e.StartCue?.cue === "b" || e.CrossfadeStart), JSON.stringify(r));
assert.equal(cmd(h, '"Bogus"', 0).ok, false);
// OSC: "/mitti/togglePlay" with no args, built by hand (address padded to 4 bytes, then type tag ",").
const addr = enc.encode("/mitti/togglePlay\0\0\0"), tag = enc.encode(",\0\0\0"); const pkt = new Uint8Array(addr.length + 4); pkt.set(addr); pkt.set(tag, addr.length);
const [op, on] = put(pkt); const o = json(x.osc_apply(h, op, on, 3000)); assert.equal(o.ok, true, JSON.stringify(o)); assert.ok(o.events.some((e) => e === "Paused"), JSON.stringify(o));
const ad = json(x.osc_addresses()); assert.ok(ad.addresses.some((a) => a.address === "/mitti/play"), "address list");
const sb = take(x.osc_status(h)); assert.ok(sb.length > 4, "status packets");
x.engine_free(h);
console.log("cue-wasm smoke: ok");
