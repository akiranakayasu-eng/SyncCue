// Cue List パネル（SyncCue 段 1）: 一覧と再生の操作。位置が動かない規則: 数値は等幅数字・固定幅、ボタンは幅固定、行は高さ固定。
// Cue List panel (SyncCue stage 1): the list and transport. No-layout-shift rule: fixed-width tabular numbers, fixed button widths, fixed row height.
import { cqFor, snapOf } from "./cq-mapper";
import type { PanelDef } from "../vendor/nodebase/packages/core/src";
import type { CueEngine, Playlist } from "./cue-engine";

type El = { ownerDocument: Document; appendChild(n: Node): void };
const hms = (ms: number) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.${String(Math.floor((ms % 1000) / 100))}`; };

/** engine は非同期で用意できる（wasm の読み込み）。 / The engine may arrive later (wasm load). */
export function makeCueListPanel(makeEngine: (pl: Playlist) => Promise<CueEngine>, initial: Playlist, clock: () => number = () => performance.now()): PanelDef {
  let playlist = initial; // 開いたファイルで入れ替わる / replaced by an opened file
  /** 今の mount の「開く・保存」の入口（インスタンスは 1 つ）。 / Open and save of the current mount (one instance). */
  const handles: { open?: () => void; save?: () => void } = {};
  return {
    actions: () => [
      { id: "open", icon: "⤓", ja: "プレイリストを開く", en: "Open playlist", run: () => handles.open?.() },
      { id: "save", icon: "⤒", ja: "プレイリストを保存", en: "Save playlist", run: () => handles.save?.() },
    ],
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
      const fbtn = (label: string, id: string, f: () => void) => { const b = mk("button", "width:12ch;height:var(--nb-ctl-h);flex:none", label); b.setAttribute("data-testid", id); b.addEventListener("click", f); return b; };
      bar.append(fbtn("開く / Open", "playlist-open", () => handles.open?.()), fbtn("保存 / Save", "playlist-save", () => handles.save?.()));
      let sending = false; const sendBtn = fbtn("送る / Send", "cue-send", () => { sending = !sending; sendBtn.style.fontWeight = sending ? "700" : ""; sendBtn.setAttribute("aria-pressed", String(sending)); prevSnap = engine ? snapOf(engine.status()) : undefined; io?.send(sending ? "synccue.master-start" : "synccue.master-stop", sending ? { to: [] } : {}); }); sendBtn.title = "SyncPlayer のノードへキュー命令を送る / Send cue commands to SyncPlayer nodes"; sendBtn.setAttribute("aria-pressed", "false");
      bar.append(sendBtn);
      let prevSnap: ReturnType<typeof snapOf> | undefined;
      let noticeUntil = 0; let noticeText = "";
      const notice = (t: string) => { noticeText = t; noticeUntil = clock() + 5000; now.textContent = t; };
      const list = mk("div", "flex:1 0 auto");
      let rows: HTMLElement[] = [];
      const buildRows = () => { list.textContent = ""; rows = playlist.cues.map((c, i) => {
        const r = mk("div", "display:flex;align-items:center;gap:var(--nb-space-2);height:var(--nb-ctl-h);padding:0 var(--nb-space-2);box-sizing:border-box;border-bottom:var(--nb-border-w) solid var(--nb-line);cursor:pointer");
        r.append(mk("span", "width:3ch;flex:none;text-align:right;opacity:.7;font-variant-numeric:tabular-nums", String(i + 1)), mk("span", "flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", c.name || c.id), mk("span", "width:8ch;flex:none;text-align:right;font-variant-numeric:tabular-nums;opacity:.7", hms(c.clip_duration_ms)));
        r.setAttribute("data-testid", `cue-row-${c.id}`); r.addEventListener("click", () => run({ GotoCue: c.name || c.id })); list.appendChild(r); return r;
      }); };
      buildRows();
      wrap.append(head, bar, list); root.appendChild(wrap);

      let engine: CueEngine | undefined; let dead = false; let timer = 0;
      const run = (cmd: string | Record<string, unknown>) => { if (engine) engine.command(cmd, clock()); refresh(); };
      const refresh = () => {
        if (!engine) return; const st = engine.status();
        if (sending) { const snap = snapOf(st); for (const cq of cqFor(prevSnap, snap, playlist)) io?.send("synccue.cq-send", { cmd: cq, inS: cq.c === "start" ? 0.5 : 0 }); prevSnap = snap; }
        state.textContent = st.state; now.textContent = clock() < noticeUntil ? noticeText : (st.current_name ?? "—"); left.textContent = hms(st.time_left_ms);
        rows.forEach((r, i) => { r.style.background = playlist.cues[i].name === st.current_name || playlist.cues[i].id === st.current_cue_id ? "var(--nb-accent)" : ""; r.style.color = r.style.background ? "var(--nb-on-accent)" : ""; });
      };
      let unsub: (() => void) | undefined; const lastPeers = new Map<string, { address: string; port: number; at: number }>();
      const io = (globalThis as unknown as { nodebaseIO?: { send(id: string, p: unknown): void; on?(id: string, cb: (p: unknown) => void): () => void } }).nodebaseIO;
      const reply = (to: { address: string; port: number }) => { for (const data of engine!.oscStatus()) io!.send("synccue.osc-out", { address: to.address, port: to.port, data }); };
      const start = (pl: Playlist) => makeEngine(pl).then((e) => { if (dead) { e.dispose(); return; } engine?.dispose(); engine = e; playlist = pl; buildRows(); refresh(); });
      void start(playlist).then(() => { timer = window.setInterval(() => { engine?.tick(clock()); refresh(); }, 100); });
      unsub = io?.on?.("synccue.osc-in", (p) => { if (!engine) return; const m = p as { data: Uint8Array; address: string; port: number }; engine.osc(m.data, clock()); lastPeers.set(`${m.address}:${m.port}`, { address: m.address, port: m.port, at: clock() }); refresh(); reply(m); });
      const unsubLoaded = io?.on?.("synccue.playlist-loaded", (p) => { const m = p as { name?: string; text?: string }; try { void start(JSON.parse(String(m.text)) as Playlist).catch((e: Error) => notice(e.message)); } catch { notice("Not a playlist file / プレイリストではありません"); } });
      handles.open = () => io?.send("synccue.playlist-open", {});
      handles.save = () => io?.send("synccue.playlist-save", { text: JSON.stringify(playlist, null, 2) });
      const replyTimer = window.setInterval(() => { if (!engine || !io) return; for (const [k, v] of lastPeers) { if (clock() - v.at > 60000) lastPeers.delete(k); else reply(v); } }, 1000);
      return () => { dead = true; if (timer) clearInterval(timer); clearInterval(replyTimer); unsub?.(); unsubLoaded?.(); handles.open = handles.save = undefined; engine?.dispose(); };
    },
  };
}
