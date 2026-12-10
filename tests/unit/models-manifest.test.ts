import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import manifest from "@/lib/rekha/intake/models.manifest.json";

describe("model manifest", () => {
  it("is versioned in step with the service worker's model cache", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain(`const MODELS_VERSION = "${manifest.version}";`);
    expect(manifest.basePath).toBe(`/models/${manifest.version}`);
  });

  it("pins every file by size and sha256 and loads nothing from a CDN at runtime", () => {
    for (const f of manifest.files) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.bytes).toBeGreaterThan(0);
      expect(f.path).not.toMatch(/^https?:/);
    }
    expect(new Set(manifest.files.map((f) => f.role))).toEqual(
      new Set(["wasm-loader", "wasm", "face-landmarker", "segmenter"]),
    );
  });

  it("keeps the first-visit download under 30 MB raw", () => {
    expect(manifest.files.reduce((n, f) => n + f.bytes, 0)).toBeLessThan(30_000_000);
  });
});
