/**
 * Rekha: our on-device outline engine.
 * Contract: input is landmarks + mask from Phase 1 intake (and optionally the grayscale crop for
 * the detail layer); all of it stays on the device. Output: outline SVG, line layer, region map.
 * Only telemetry (outline_runs) and the outline files themselves are uploaded.
 */
export { REKHA_ENGINE, REKHA_VERSION } from "./version";
export { clampOptions, finalise, prepare, render, renderOutline } from "./engine";
export type {
  GrayCrop,
  Prepared,
  RekhaFinal,
  RekhaInput,
  RekhaOptions,
  RekhaPreview,
} from "./engine";
export type { RegionInfo, RegionMap } from "./raster/regions";
