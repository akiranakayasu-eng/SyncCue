// Mapping パネル（SyncCue 段 3 の最初の一歩）: Stage 上の面（四角＋メッシュの格子）を描き、四隅を動かす。座標計算は stage-core（wasm）。
// Mapping panel (first step of SyncCue stage 3): draws a surface (quad + mesh grid) on the Stage and moves its corners. Math is stage-core (wasm).
// 位置が動かない規則: 図は幅から決まる固定の縦横比、数値は等幅数字・固定幅、ボタンは幅固定。
// No-layout-shift rule: the drawing has a fixed aspect ratio from the width, numbers are fixed-width tabular, buttons have fixed width.
import type { PanelDef } from "../vendor/nodebase/packages/core/src";
import type { MappingEngine, Surface } from "./mapping-engine";

const NS = "http://www.w3.org/2000/svg";
const fresh = (): Surface => ({ corners: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.15 }, { x: 0.85, y: 0.8 }, { x: 0.15, y: 0.75 }], mesh_cols: 3, mesh_rows: 2, mesh: Array.from({ length: 12 }, () => ({ x: 0, y: 0 })) });
const CORNER = ["左上 / TL", "右上 / TR", "右下 / BR", "左下 / BL"];

export function makeMappingPanel(getEngine: () => Promise<MappingEngine>): PanelDef {
  return {
    id: "synccue.mapping", title: "Mapping", icon: "◰", minSize: { w: 320, h: 260 }, maxInstances: 1, slot: "own",
    mount(container) {
      const root = container as unknown as HTMLElement; const d = root.ownerDocument;
      const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, css = "", text = "") => { const e = d.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
      const wrap = mk("div", "display:flex;flex-direction:column;min-height:100%;font-size:var(--nb-font-body);color:var(--nb-fg)");
      wrap.setAttribute("data-testid", "map-panel");
      const bar = mk("div", "display:flex;align-items:center;gap:var(--nb-space-2);padding:var(--nb-space-2);flex:none;border-bottom:var(--nb-border-w) solid var(--nb-line)");
      const sel = mk("span", "width:12ch;flex:none", "—"); sel.setAttribute("data-testid", "map-sel");
      const pos = mk("span", "width:16ch;flex:none;font-variant-numeric:tabular-nums;text-align:right", "—"); pos.setAttribute("data-testid", "map-pos");
      const chk = mk("span", "width:12ch;flex:none;font-variant-numeric:tabular-nums;text-align:right;color:var(--nb-muted)", "—"); chk.setAttribute("data-testid", "map-check");
      const reset = mk("button", "width:9ch;height:var(--nb-ctl-h);flex:none", "戻す / Reset"); reset.setAttribute("data-testid", "map-reset");
      bar.append(sel, pos, chk, reset);
      const box = mk("div", "flex:none;width:100%;aspect-ratio:16/9;position:relative;background:var(--nb-bg-sunken,#0002)");
      const svg = d.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 1600 900"); svg.setAttribute("data-testid", "map-svg");
      svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;user-select:none";
      box.appendChild(svg); wrap.append(bar, box); root.appendChild(wrap);
      const W = 1600, H = 900;
      const stageRect = d.createElementNS(NS, "rect"); for (const [k, v] of Object.entries({ x: 1, y: 1, width: W - 2, height: H - 2, fill: "none", stroke: "currentColor", "stroke-opacity": ".35" })) stageRect.setAttribute(k, String(v)); svg.appendChild(stageRect);
      const grid = d.createElementNS(NS, "path"); grid.setAttribute("fill", "none"); grid.setAttribute("stroke", "var(--nb-accent)"); grid.setAttribute("stroke-width", "3"); svg.appendChild(grid);
      const handles = [0, 1, 2, 3].map((i) => { const c = d.createElementNS(NS, "circle"); c.setAttribute("r", "14"); c.setAttribute("fill", "var(--nb-accent)"); c.setAttribute("stroke", "var(--nb-on-accent)"); c.setAttribute("stroke-width", "3"); c.style.cursor = "grab"; c.setAttribute("data-testid", `map-corner-${i}`); svg.appendChild(c); return c; });

      // 内側のメッシュ節（角と辺は四隅で決まる）/ interior mesh nodes (edges follow the corners)
      const nodeIdx: [number, number][] = []; { const c = fresh(); for (let j = 1; j < c.mesh_rows; j++) for (let i = 1; i < c.mesh_cols; i++) nodeIdx.push([i, j]); }
      const nodeH = nodeIdx.map(([i, j], k) => { const c = d.createElementNS(NS, "rect"); c.setAttribute("width", "20"); c.setAttribute("height", "20"); c.setAttribute("fill", "var(--nb-bg)"); c.setAttribute("stroke", "var(--nb-accent)"); c.setAttribute("stroke-width", "4"); c.style.cursor = "grab"; c.setAttribute("data-testid", `map-node-${i}-${j}`); svg.appendChild(c); void k; return c; });
      let engine: MappingEngine | undefined; let dead = false; let surface = fresh(); let picked = 0;
      const f = (n: number) => n.toFixed(3).padStart(6, " ");
      const redraw = () => {
        if (!engine) return;
        // grid lines: (cols+1) vertical and (rows+1) horizontal polylines through the mesh, sampled finely
        const N = 24, segs: string[] = [];
        const line = (uv: [number, number][]) => { const p = engine!.stagePoints(surface, uv); segs.push("M" + p.map(([x, y]) => `${(x * W).toFixed(1)} ${(y * H).toFixed(1)}`).join("L")); };
        for (let i = 0; i <= surface.mesh_cols; i++) line(Array.from({ length: N + 1 }, (_, k) => [i / surface.mesh_cols, k / N] as [number, number]));
        for (let j = 0; j <= surface.mesh_rows; j++) line(Array.from({ length: N + 1 }, (_, k) => [k / N, j / surface.mesh_rows] as [number, number]));
        grid.setAttribute("d", segs.join(" "));
        const cs = engine.stagePoints(surface, [[0, 0], [1, 0], [1, 1], [0, 1]]);
        handles.forEach((h, i) => { h.setAttribute("cx", String(cs[i][0] * W)); h.setAttribute("cy", String(cs[i][1] * H)); h.setAttribute("stroke-width", i === picked ? "6" : "3"); });
        nodeIdx.forEach(([i, j], k) => { const q = engine!.stagePoints(surface, [[i / surface.mesh_cols, j / surface.mesh_rows]])[0]; nodeH[k].setAttribute("x", String(q[0] * W - 10)); nodeH[k].setAttribute("y", String(q[1] * H - 10)); nodeH[k].setAttribute("stroke-width", picked === 4 + k ? "7" : "4"); });
        sel.textContent = picked < 4 ? CORNER[picked] : `節 / Node ${nodeIdx[picked - 4][0]},${nodeIdx[picked - 4][1]}`; const pp = picked < 4 ? cs[picked] : engine.stagePoints(surface, [[nodeIdx[picked - 4][0] / surface.mesh_cols, nodeIdx[picked - 4][1] / surface.mesh_rows]])[0]; pos.textContent = `${f(pp[0])} ${f(pp[1])}`;
        // round-trip check: the middle of the surface found again from its place on the Stage
        const mid = engine.stagePoints(surface, [[0.5, 0.5]])[0]; const back = engine.surfacePointAt(surface, mid);
        chk.textContent = back ? `ずれ ${Math.hypot(back[0] - 0.5, back[1] - 0.5).toExponential(0).padStart(5, " ")}` : "—";
      };
      let drag = -1;
      const toStage = (e: PointerEvent): [number, number] => { const r = svg.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
      handles.forEach((h, i) => h.addEventListener("pointerdown", (e) => { drag = i; picked = i; h.setPointerCapture(e.pointerId); redraw(); }));
      nodeH.forEach((h, k) => h.addEventListener("pointerdown", (e) => { drag = 4 + k; picked = 4 + k; h.setPointerCapture(e.pointerId); redraw(); }));
      svg.addEventListener("pointermove", (e) => {
        if (drag < 0 || !engine) return; const [x, y] = toStage(e);
        if (drag < 4) surface.corners[drag] = { x, y };
        else { // 節の位置 = 双一次の位置 + ずれ。ずれを 0 にした位置を基準に、目的の位置との差を入れる
          const [i, j] = nodeIdx[drag - 4], n = j * (surface.mesh_cols + 1) + i; const uv: [number, number] = [i / surface.mesh_cols, j / surface.mesh_rows];
          const base = engine.stagePoints({ ...surface, mesh: surface.mesh.map((m, q) => (q === n ? { x: 0, y: 0 } : m)) }, [uv])[0];
          surface.mesh[n] = { x: x - base[0], y: y - base[1] };
        }
        redraw();
      });
      const up = () => { drag = -1; }; svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", up);
      reset.addEventListener("click", () => { surface = fresh(); redraw(); });
      void getEngine().then((e) => { if (dead) return; engine = e; redraw(); });
      return () => { dead = true; };
    },
  };
}
