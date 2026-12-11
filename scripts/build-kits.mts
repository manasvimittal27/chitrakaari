/**
 * pnpm kits: validate and compile every style kit in src/content/kits/<slug>/.
 *
 *   - kit.json is checked against KitFileSchema (src/lib/kits/schema.ts) and every SVG against the
 *     artisan rules (src/lib/kits/svg/parse.ts). Any problem prints and exits 1, so the build fails.
 *   - Compiled kits go to src/lib/rekha/kits/generated/registry.json (imported by Rekha, the studio
 *     and the gift replay; gitignored, rebuilt by dev, build, typecheck and test).
 *   - Assets are copied content-hashed to public/kits/<slug>/ (immutable, cached by the service
 *     worker) for the picker, studio and admin.
 *
 * Usage: node scripts/build-kits.mts [--content <dir>] [--out <registry.json>] [--public <dir>]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { compileKit } from "../src/lib/kits/compile.ts";
import type { StyleKit } from "../src/lib/kits/compiled.ts";

const root = resolve(import.meta.dirname, "..");
const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? resolve(process.argv[i + 1]!) : def;
};
const contentDir = arg("--content", join(root, "src/content/kits"));
const outFile = arg("--out", join(root, "src/lib/rekha/kits/generated/registry.json"));
const publicDir = arg("--public", join(root, "public/kits"));

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

const slugs = readdirSync(contentDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();

const kits: StyleKit[] = [];
const failures: string[] = [];
rmSync(publicDir, { recursive: true, force: true });
for (const slug of slugs) {
  const dir = join(contentDir, slug);
  const kitPath = join(dir, "kit.json");
  if (!existsSync(kitPath)) {
    failures.push(`${slug}: kit.json is missing`);
    continue;
  }
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(kitPath, "utf8"));
  } catch (e) {
    failures.push(`${slug}: kit.json is not valid JSON (${(e as Error).message})`);
    continue;
  }
  const res = compileKit(
    json,
    {
      read: (rel) => {
        const p = resolve(dir, rel);
        if (!p.startsWith(dir + "/") || !existsSync(p)) return null;
        return new Uint8Array(readFileSync(p));
      },
      hash: sha,
      publicBase: `/kits/${slug}`,
    },
    slug,
  );
  if (!res.ok) {
    failures.push(...res.errors.map((e) => `${slug}: ${e}`));
    continue;
  }
  kits.push(res.kit);
  mkdirSync(join(publicDir, slug), { recursive: true });
  for (const a of res.assets) writeFileSync(join(publicDir, slug, a.file), a.bytes);
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} kit problem(s):\n`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\nSee docs/kit-authoring.md.\n");
  process.exit(1);
}

mkdirSync(dirname(outFile), { recursive: true });
const body = JSON.stringify({ kits });
const prev = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
if (prev !== body) writeFileSync(outFile, body);
console.log(
  `✓ ${kits.length} kit(s): ${kits.map((k) => `${k.slug}${k.hidden ? " (hidden)" : ""}@${k.version}`).join(", ")}` +
    ` — ${Math.round(body.length / 1024)} KB`,
);
