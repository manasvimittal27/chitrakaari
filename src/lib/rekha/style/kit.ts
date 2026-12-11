/**
 * Style kits are data (src/content/kits/<slug>/kit.json, compiled by `pnpm kits`). The compiled
 * shape lives in src/lib/kits/compiled.ts; this module re-exports it for the engine and studio.
 */
export type { BrushPreset, KitFeature, LineSpec, StyleKit } from "../../kits/compiled";
export { lineSpec } from "../../kits/compiled";
