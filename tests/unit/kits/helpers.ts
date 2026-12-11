import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { compileKit, type CompileResult } from "@/lib/kits/compile";

export const CONTENT = resolve("src/content/kits");

export function readKitJson(slug: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(CONTENT, slug, "kit.json"), "utf8")) as Record<
    string,
    unknown
  >;
}

/** Compile a kit from the repo folder, optionally replacing kit.json fields or asset files. */
export function compileFromRepo(
  slug: string,
  patch: (k: Record<string, unknown>) => void = () => {},
  files: Record<string, string> = {},
): CompileResult {
  const json = structuredClone(readKitJson(slug));
  patch(json);
  const dir = join(CONTENT, slug);
  return compileKit(
    json,
    {
      read: (rel) => {
        if (Object.hasOwn(files, rel)) return new TextEncoder().encode(files[rel]);
        const p = resolve(dir, rel);
        return p.startsWith(dir) && existsSync(p) ? new Uint8Array(readFileSync(p)) : null;
      },
      hash: (b) => createHash("sha256").update(b).digest("hex"),
      publicBase: `/kits/${slug}`,
    },
    slug,
  );
}

export function errorsOf(r: CompileResult): string[] {
  return r.ok ? [] : r.errors;
}
