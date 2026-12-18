// Plain-Node test of the UDP side: beacon arrives on a test port, a ping gets a pong, a cue command arrives 5 times with one seq and an `at` on the master clock.
import { build } from "esbuild"; import { readFileSync } from "node:fs"; import dgram from "node:dgram"; import assert from "node:assert/strict";
await build({ entryPoints: ["src/master-net.ts"], bundle: true, platform: "node", format: "esm", outfile: "/tmp/master-net.mjs", logLevel: "silent" });
const { startMasterNet } = await import("/tmp/master-net.mjs");
const wasm = readFileSync("crates/master-wasm/target/wasm32-unknown-unknown/release/master_wasm.wasm");
const rx = dgram.createSocket("udp4"); await new Promise((r) => rx.bind(0, "127.0.0.1", r)); const beaconPort = rx.address().port;
const got = []; rx.on("message", (m) => got.push(JSON.parse(m.toString())));
const m = await startMasterNet({ wasm, mid: "t1", name: "SyncCue", ver: "0.1.0", broadcast: ["127.0.0.1"], beaconPort, clockPort: 47811, pollMs: 20 });
// ping
const ping = dgram.createSocket("udp4"); const pong = new Promise((r) => ping.once("message", (b) => r(JSON.parse(b.toString())))); await new Promise((r) => ping.bind(0, "127.0.0.1", r));
ping.send(JSON.stringify({ k: "p", id: 7, t1: 1.5 }), 47811, "127.0.0.1"); const q = await pong; assert.equal(q.k, "q"); assert.equal(q.id, 7); assert.equal(q.t1, 1.5); assert.ok(q.t3 >= q.t2);
const sent = m.send({ c: "start", cue: "c1", clip: "a.mov" }, 1.0); assert.equal(sent.seq, 1); assert.equal(sent.short_lead, false);
await new Promise((r) => setTimeout(r, 900));
const cq = got.filter((x) => x.k === "cq"), b = got.filter((x) => x.k === "b");
assert.equal(cq.length, 5, "5 copies"); assert.ok(cq.every((x) => x.seq === 1 && x.mid === "t1" && x.cmd.c === "start" && x.cmd.at > 0.5));
assert.ok(b.length >= 3 && b.length <= 6, `beacons ${b.length}`); assert.equal(b[0].s.playing, false); assert.equal(b.at(-1).cs, 1);
m.stop(); rx.close(); ping.close(); console.log(`master-net test: ok (${b.length} beacons, ${cq.length} cq copies)`);
// route rules (the isolation): unicast only unless broadcast is explicitly allowed; the box address is dropped; nothing configured = refused
const { masterRoute } = await import("/tmp/master-net.mjs");
assert.ok("error" in masterRoute([], {}));
assert.deepEqual(masterRoute(["192.0.2.5", "10.7.157.223"], {}), { to: ["192.0.2.5"], broadcast: [] });
assert.deepEqual(masterRoute([], { SYNCCUE_TO: "192.0.2.6, 192.0.2.7" }), { to: ["192.0.2.6", "192.0.2.7"], broadcast: [] });
assert.ok("error" in masterRoute(["10.7.157.223"], {}));
assert.deepEqual(masterRoute([], { SYNCCUE_ALLOW_BROADCAST: "1" }).broadcast, ["255.255.255.255", "127.0.0.1"]);
console.log("master route rules: ok");
