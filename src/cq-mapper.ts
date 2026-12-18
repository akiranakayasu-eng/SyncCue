// What the cue engine's state changes mean for SyncPlayer nodes: the cue command (cq) to send, or none. Pure, so it is tested without a window.
import type { EngineStatus } from "./cue-engine";
import type { CueCmdJson } from "./master-out";
import type { Playlist } from "./cue-engine";

/** `key` = the current cue as cue-core reports it: its id, or its name when the id is not given (the status carries the name). */
type Snap = { state: EngineStatus["state"]; key: string | null; position_ms: number };
export const snapOf = (s: EngineStatus): Snap => ({ state: s.state, key: s.current_cue_id ?? s.current_name, position_ms: s.position_ms });

/** Compare the previous and the new status (taken every ~100 ms and after each command). */
export function cqFor(prev: Snap | undefined, next: Snap, playlist: Playlist): CueCmdJson[] {
  const playing = (s: Snap) => s.state === "Playing";
  const cueOf = (k: string | null) => playlist.cues.find((c) => c.id === k || c.name === k);
  const idOf = (k: string | null) => cueOf(k)?.id ?? k ?? undefined;
  if (playing(next) && next.key) {
    if (prev && prev.state === "Paused" && prev.key === next.key) return [{ c: "resume", cue: idOf(next.key) }];
    if (!prev || !playing(prev) || prev.key !== next.key) {
      const c: CueCmdJson = { c: "start", cue: idOf(next.key), clip: cueOf(next.key)?.clip };
      if (next.position_ms > 50) c.in = next.position_ms / 1000;
      // another cue was playing: it ends first, so two cues do not run on top of each other
      return prev && playing(prev) && prev.key !== next.key ? [{ c: "stop", cue: idOf(prev.key) }, c] : [c];
    }
  }
  if (prev && playing(prev) && next.state === "Paused") return [{ c: "pause", cue: idOf(prev.key) }];
  if (prev && (playing(prev) || prev.state === "Paused") && (next.state === "Stopped" || (next.state === "WaitingAtStart" && next.key !== prev.key))) return [{ c: "stop", cue: idOf(prev.key) }];
  return [];
}
