import manifest from "./models.manifest.json";

export const MODELS_VERSION = manifest.version;
export const MODELS_BASE = manifest.basePath;

type Role = "wasm-loader" | "wasm" | "face-landmarker" | "segmenter";

function urlFor(role: Role): string {
  const entry = manifest.files.find((f) => f.role === role);
  if (!entry) throw new Error(`model manifest has no ${role}`);
  return `${MODELS_BASE}/${entry.path}`;
}

export const MODEL_URLS = {
  wasmDir: `${MODELS_BASE}/wasm`,
  faceLandmarker: urlFor("face-landmarker"),
  segmenter: urlFor("segmenter"),
} as const;

/** Every model URL, for the service worker and prefetching. */
export const ALL_MODEL_URLS = manifest.files.map((f) => `${MODELS_BASE}/${f.path}`);
export const MODELS_TOTAL_BYTES = manifest.files.reduce((n, f) => n + f.bytes, 0);
