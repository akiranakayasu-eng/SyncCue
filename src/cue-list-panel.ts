// Cue List パネル（SyncCue 段 1）: 一覧と再生の操作。位置が動かない規則: 数値は等幅数字・固定幅、ボタンは幅固定、行は高さ固定。
// Cue List panel (SyncCue stage 1): the list and transport. No-layout-shift rule: fixed-width tabular numbers, fixed button widths, fixed row height.
import type { PanelDef } from "../vendor/nodebase/packages/core/src";
import type { CueEngine, Playlist } from "./cue-engine";

type El = { ownerDocument: Document; appendChild(n: Node): void };
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.${String(Math.floor((ms % 1000) / 100))}`; };

/** engine は非同期で用意できる（wasm の読み込み）。 / The engine may arrive later (wasm load). */
export function makeCueListPanel(getEngine: () => Promise<CueEngine>, playlist: Playlist, clock: () => number = () => performance.now()): PanelDef {
  return {
    id: "synccue.cuelist", title: "Cue List", icon: "≣", minSize: { w: 320, h: 200 }, maxInstances: 1, slot: "own",
    mount(container) {
      const root = container as unknown as El & HTMLElement; const d = root.ownerDocument;
      const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, css = "", text = "") => { const e = d.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
      const wrap = mk("div", "display:flex;flex-direction:column;min-height:100%;font-size:var(--nb-font-body);color:var(--nb-fg)");
      wrap.setAttribute("data-testid", "cue-panel");
      const head = mk("div", "display:flex;align-items:center;gap:var(--nb-space-2);padding:var(--nb-space-2);border-bottom:var(--nb-border-w) solid var(--nb-line);flex:none");
      const state = mk("span", "width:10ch;flex:none;color:var(--nb-muted)", "—");
      const now = mk("span", "flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", "—");
      const left = mk("span", "width:8ch;flex:none;text-align:right;font-variant-numeric:tabular-nums", "00:00.0");
      head.append(state, now, left);
      const bar = mk("div", "display:flex;flex-wrap:wrap;gap:var(--nb-space-1);padding:var(--nb-space-2);flex:none");
      const btn = (label: string, cmd: string) => { const b = mk("button", "width:9ch;height:var(--nb-ctl-h);flex:none", label); b.setAttribute("data-testid", `cue-${cmd}`); b.addEventListener("click", () => run(cmd)); return b; };
      bar.append(btn("再生 / Play", "Play"), btn("一時停止 / Pause", "Pause"), btn("前 / Prev", "Previous"), btn("次 / Next", "Next"), btn("停止 / Stop", "Stop"), btn("パニック / Panic", "Panic"));
      const list = mk("div", "flex:1 0 auto");
      const rows = playlist.cues.map((c, i) => {
        const r = mk("div", "display:flex;align-items:center;gap:var(--nb-space-2);height:var(--nb-ctl-h);padding:0 var(--nb-space-2);box-sizing:border-box;border-bottom:var(--nb-border-w) solid var(--nb-line);cursor:pointer");
        r.append(mk("span", "width:3ch;flex:none;text-align:right;opacity:.7;font-variant-numeric:tabular-nums", String(i + 1)), mk("span", "flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", c.name || c.id), mk("span", "width:8ch;flex:none;text-align:right;font-variant-numeric:tabular-nums;opacity:.7", hms(c.clip_duration_ms)));
        r.setAttribute("data-testid", `cue-row-${c.id}`); r.addEventListener("click", () => run({ GotoCue: c.name || c.id })); list.appendChild(r); return r;
      });
      wrap.append(head, bar, list); root.appendChild(wrap);

      let engine: CueEngine | undefined; let dead = false; let timer = 0;
      const run = (cmd: string | Record<string, unknown>) => { if (engine) engine.command(cmd, clock()); refresh(); };
      const refresh = () => {
        if (!engine) return; const st = engine.status();
        state.textContent = st.state; now.textContent = st.current_name ?? "—"; left.textContent = hms(st.time_left_ms);
        rows.forEach((r, i) => { r.style.background = playlist.cues[i].name === st.current_name || playlist.cues[i].id === st.current_cue_id ? "var(--nb-accent)" : ""; r.style.color = r.style.background ? "var(--nb-on-accent)" : ""; });
      };
      let unsub: (() => void) | undefined; const lastPeers = new Map<string, { address: string; port: number; at: number }>();
      const io = (globalThis as unknown as { nodebaseIO?: { send(id: string, p: unknown): void; on?(id: string, cb: (p: unknown) => void): () => void } }).nodebaseIO;
      const reply = (to: { address: string; port: number }) => { for (const data of engine!.oscStatus()) io!.send("synccue.osc-out", { address: to.address, port: to.port, data }); };
      void getEngine().then((e) => { if (dead) { e.dispose(); return; } engine = e; refresh();
        unsub = io?.on?.("synccue.osc-in", (p) => { const m = p as { data: Uint8Array; address: string; port: number }; engine!.osc(m.data, clock()); lastPeers.set(`${m.address}:${m.port}`, { address: m.address, port: m.port, at: clock() }); refresh(); reply(m); }); timer = window.setInterval(() => { engine!.tick(clock()); refresh(); }, 100); });
      const replyTimer = window.setInterval(() => { if (!engine || !io) return; for (const [k, v] of lastPeers) { if (clock() - v.at > 60000) lastPeers.delete(k); else reply(v); } }, 1000);
      return () => { dead = true; if (timer) clearInterval(timer); clearInterval(replyTimer); unsub?.(); engine?.dispose(); };
    },
  };
}
