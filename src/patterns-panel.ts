// Patterns パネル: gen-core の試験映像（格子・色帯・灰色段・市松・枠）を見る。位置合わせの確認用。
// Patterns panel: shows gen-core test patterns. No-layout-shift rule: fixed 16:9 canvas box, fixed-width select.
import type { PanelDef } from "../vendor/nodebase/packages/core/src";
import type { GenEngine, PatternKind } from "./gen-engine";

const KINDS: { label: string; kind: PatternKind; a: number; b: number }[] = [
  { label: "格子 / Grid", kind: 0, a: 80, b: 3 }, { label: "色帯 / Color bars", kind: 1, a: 0, b: 0 }, { label: "灰色段 / Gray ramp", kind: 2, a: 11, b: 0 },
  { label: "市松 / Checker", kind: 3, a: 60, b: 0 }, { label: "枠 / Outline", kind: 4, a: 12, b: 0 },
];
const W = 640, H = 360;

export function makePatternsPanel(getEngine: () => Promise<GenEngine>): PanelDef {
  return {
    id: "synccue.patterns", title: "Patterns", icon: "▦", minSize: { w: 320, h: 260 }, maxInstances: 1, slot: "own",
    mount(container) {
      const root = container as unknown as HTMLElement; const d = root.ownerDocument;
      const wrap = d.createElement("div"); wrap.style.cssText = "display:flex;flex-direction:column;min-height:100%;font-size:var(--nb-font-body);color:var(--nb-fg)"; wrap.setAttribute("data-testid", "pat-panel");
      const bar = d.createElement("div"); bar.style.cssText = "display:flex;align-items:center;gap:var(--nb-space-2);padding:var(--nb-space-2);flex:none;border-bottom:var(--nb-border-w) solid var(--nb-line)";
      const sel = d.createElement("select"); sel.style.cssText = "width:22ch;height:var(--nb-ctl-h);flex:none"; sel.setAttribute("data-testid", "pat-select");
      KINDS.forEach((k, i) => { const o = d.createElement("option"); o.value = String(i); o.textContent = k.label; sel.appendChild(o); });
      bar.appendChild(sel);
      const box = d.createElement("div"); box.style.cssText = "flex:none;width:100%;aspect-ratio:16/9;position:relative";
      const cv = d.createElement("canvas"); cv.width = W; cv.height = H; cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%"; cv.setAttribute("data-testid", "pat-canvas");
      box.appendChild(cv); wrap.append(bar, box); root.appendChild(wrap);
      let engine: GenEngine | undefined; let dead = false;
      const draw = () => {
        if (!engine) return; const k = KINDS[Number(sel.value)]; const px = engine.render(k.kind, k.a, k.b, W, H); if (!px) return;
        cv.getContext("2d")!.putImageData(new ImageData(px, W, H), 0, 0); cv.setAttribute("data-kind", String(k.kind));
      };
      sel.addEventListener("change", draw);
      void getEngine().then((e) => { if (dead) return; engine = e; draw(); });
      return () => { dead = true; };
    },
  };
}
