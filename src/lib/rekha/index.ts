/**
 * Rekha: our on-device outline engine (Phase 2).
 * Contract: input is an image bitmap that never leaves the device; output is an outline
 * SVG plus a regions map. Only telemetry (outline_runs) is sent to the server.
 */
export const REKHA_ENGINE = "rekha" as const;
export const REKHA_VERSION = "0.0.0" as const;
