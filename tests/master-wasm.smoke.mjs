// Smoke test: master-wasm against SyncPlayer's shared vectors (docs/design/master-out-vectors.json, copied to tests/fixtures/).
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const V = JSON.parse(readFileSync("tests/fixtures/master-out-vectors.json", "utf8"));
const wasm = readFileSync("crates/master-wasm/target/wasm32-unknown-unknown/release/master_wasm.wasm");
const { instance } = await WebAssembly.instantiate(wasm, {}); const x = instance.exports;
const enc = new TextEncoder(), dec = new TextDecoder();
const put = (b) => { if (!b.length) return [0, 0]; const p = x.m_alloc(b.length); new Uint8Array(x.memory.buffer, p, b.length).set(b); return [p, b.length]; };
const take = (r) => { const n = new DataView(x.memory.buffer).getUint32(r, true); const o = new Uint8Array(x.memory.buffer.slice(r + 4, r + 4 + n)); x.m_free(r, 4 + n); return o; };
const mk = (mid, since, name, ver) => { const [a, an] = put(enc.encode(mid)), [b, bn] = put(enc.encode(name ?? "")), [c, cn] = put(enc.encode(ver ?? "")); return x.m_new(a, an, since, b, bn, c, cn); };
const poll = (h, now) => { const all = take(x.m_poll(h, now)); const out = []; const dv = new DataView(all.buffer); for (let i = 0; i < all.length;) { const n = dv.getUint32(i, true); out.push(JSON.parse(dec.decode(all.slice(i + 4, i + 4 + n)))); i += 4 + n; } return out; };
const near = (a, b) => assert.ok(Math.abs(a - b) <= V.tolerance, `${a} vs ${b}`);
// beacons: the first poll of a fresh master is its beacon
for (const t of V.beacon) { const h = mk(t.mid, t.since, t.name, t.ver); const [m] = poll(h, 0); assert.equal(m.k, "b", t.title); assert.equal(m.mid, t.expect.mid); near(m.since, t.expect.since); assert.equal(m.name, t.expect.name); assert.equal(m.ver, t.expect.ver); assert.equal(m.s.playing, false); assert.equal(m.cs, undefined); }
// pongs
for (const t of V.pong) { const [p, n] = put(enc.encode(JSON.stringify(t.ping))); const r = take(x.m_pong(p, n, t.t2, t.t3)); if (t.expect === null) { assert.equal(r.length, 0, t.name); continue; } const m = JSON.parse(dec.decode(r)); assert.equal(m.k, "q", t.name); assert.equal(m.id, t.expect.id); near(m.t1, t.expect.t1); near(m.t2, t.expect.t2); near(m.t3, t.expect.t3); }
// runs
let steps = 0;
for (const r of V.run) { const h = mk(r.mid, r.since, r.name2, r.ver);
  for (const s of r.steps) { steps++;
    if (s.op === "send") { const [p, n] = put(enc.encode(JSON.stringify(s.cmd))); const o = JSON.parse(dec.decode(take(x.m_send(h, p, n, s.now)))); assert.equal(o.seq, s.expect.seq, r.name); assert.equal(o.short_lead, s.expect.short_lead, r.name); }
    else { const got = poll(h, s.now); assert.equal(got.length, s.expect.length, `${r.name} @${s.now}`); got.forEach((m, i) => { const e = s.expect[i]; assert.equal(m.k, e.k); if (e.seq !== undefined) assert.equal(m.seq, e.seq); if (e.cs !== undefined) assert.equal(m.cs, e.cs); }); } } }
console.log(`master-wasm smoke: ok (${V.beacon.length} beacons, ${V.pong.length} pongs, ${steps} steps)`);
