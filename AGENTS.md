# AGENTS.md (SyncCue)

## Boundary rules (absolute)
1. ui-core and nodebase are embedded as packages. App differences are plugins. Never copy or patch the base inside this repo; fix the base package itself, bump its version, and pin it here.
2. The shared cores (sync, show-format, cue, osc, timeline, mapping, calib) are pinned by version. No SyncCue-specific logic goes into a core.
3. SyncCue's own settings live in a separate field `app.synccue` of the saved file; the base round-trips it without reading it.
4. Do not copy code, images or wording from commercial software. Use published documentation only.
5. Public docs are bilingual (Japanese and English).
6. UI: nothing around a control may move when it is pressed or its value changes (see ui-core rules).

## Status
Spec v0 only: docs/spec-v0.ja.md. Work item ledger: claude-shared-docs workspace/ledger/product-structure.md.

## Mapping (added 2026-12-18)
`crates/mapping-wasm` is a JSON facade over SyncPlayer's `stage-core`, pinned to an exact commit (never copy the math here: fix stage-core, bump the rev). `src/mapping-panel.ts` is the Mapping panel plugin. Tests: `npm run test:wasm` (cue and mapping smoke), `node tests/mapping.e2e.cjs` (Chromium, needs the shell built and served; opens the panel from the Canvas area because the Library area is too narrow for the drawing).

## How nodebase is embedded (decided 2026-12-18)
`vendor/nodebase` is a git submodule pinned to an exact commit (now 1959eb2). It is never edited here: fix nodebase itself, bump the pin, and run this repo's tests before adopting (nodebase docs/pinning-guide.md). `src/config.ts` is the app's plugin list and layout; the shell is built with `NODEBASE_APP` pointing to it. Verified 2026-12-18: `npm install --ignore-scripts`, `npx tsc --noEmit` and `npm run build:shell` (vite build) pass; the Electron window itself has not been launched.
