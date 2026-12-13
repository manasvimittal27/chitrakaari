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
import { compilePersona, type PersonaSummary } from "../src/lib/kits/persona.ts";

const root = resolve(import.meta.dirname, "..");
const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? resolve(process.argv[i + 1]!) : def;
};
const contentDir = arg("--content", join(root, "src/content/kits"));
const outFile = arg("--out", join(root, "src/lib/rekha/kits/generated/registry.json"));
const publicDir = arg("--public", join(root, "public/kits"));
const personaDir = arg("--personas", join(root, "src/content/personas"));
const personaPublic = arg("--personas-public", join(root, "public/personas"));
const personaOut = join(dirname(outFile), "personas");

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

const dirs = (d: string) =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true })
        .filter((x) => x.isDirectory())
        .map((x) => x.name)
        .sort()
    : [];
const reader = (dir: string) => (rel: string) => {
  const p = resolve(dir, rel);
  if (!p.startsWith(dir + "/") || !existsSync(p)) return null;
  return new Uint8Array(readFileSync(p));
};
const readJson = (file: string, what: string): unknown => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    failures.push(`${what} is not valid JSON (${(e as Error).message})`);
    return undefined;
  }
};

const sourcesJson = (json: unknown, assets: { rel: string; file: string }[]) =>
  JSON.stringify({
    json,
    files: Object.fromEntries(assets.filter((a) => a.rel).map((a) => [a.rel, a.file])),
  });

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
  // source file -> served file, so an admin edit can start from the repo version's assets
  writeFileSync(join(publicDir, slug, "sources.json"), sourcesJson(json, res.assets));
}

if (failures.length) {
  console.error(`\n✗ ${failures.length} kit problem(s):\n`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\nSee docs/kit-authoring.md.\n");
  process.exit(1);
}

// ---- personas -------------------------------------------------------------------------------
const personas: PersonaSummary[] = [];
const kitSlugs = new Set(kits.map((k) => k.slug));
rmSync(personaPublic, { recursive: true, force: true });
rmSync(personaOut, { recursive: true, force: true });
for (const slug of dirs(personaDir)) {
  const dir = join(personaDir, slug);
  const file = join(dir, "persona.json");
  if (!existsSync(file)) {
    failures.push(`persona ${slug}: persona.json is missing`);
    continue;
  }
  const json = readJson(file, `persona ${slug}: persona.json`);
  if (json === undefined) continue;
  const res = compilePersona(
    json,
    { read: reader(dir), hash: sha, publicBase: `/personas/${slug}` },
    slug,
  );
  if (!res.ok) {
    failures.push(...res.errors.map((e) => `persona ${slug}: ${e}`));
    continue;
  }
  for (const v of Object.keys(res.summary.templates)) {
    if (v !== "default" && !kitSlugs.has(v))
      failures.push(`persona ${slug}: templates.${v} names no kit`);
  }
  for (const k of res.summary.excludeKits) {
    if (!kitSlugs.has(k)) failures.push(`persona ${slug}: excludeKits "${k}" names no kit`);
  }
  for (const k of res.summary.kits) {
    if (!kitSlugs.has(k)) failures.push(`persona ${slug}: kits "${k}" names no kit`);
  }
  personas.push(res.summary);
  for (const d of [join(personaPublic, slug), join(personaOut, slug)])
    mkdirSync(d, { recursive: true });
  for (const [variant, tpl] of Object.entries(res.templates)) {
    const name = res.summary.templates[variant]!;
    const bytes = JSON.stringify(tpl);
    writeFileSync(join(personaPublic, slug, name), bytes);
    writeFileSync(join(personaOut, slug, name), bytes);
  }
  for (const a of res.assets) writeFileSync(join(personaPublic, slug, a.file), a.bytes);
  writeFileSync(join(personaPublic, slug, "sources.json"), sourcesJson(json, res.assets));
}
if (failures.length) {
  console.error(`\n✗ ${failures.length} persona problem(s):\n`);
  for (const f of failures) console.error(`  - ${f}`);
  console.error("\nSee docs/kit-authoring.md (Personas).\n");
  process.exit(1);
}

mkdirSync(dirname(outFile), { recursive: true });
const body = JSON.stringify({ kits, personas });
const prev = existsSync(outFile) ? readFileSync(outFile, "utf8") : "";
if (prev !== body) writeFileSync(outFile, body);
console.log(
  `✓ ${kits.length} kit(s): ${kits.map((k) => `${k.slug}${k.hidden ? " (hidden)" : ""}@${k.version}`).join(", ")}` +
    ` — ${Math.round(body.length / 1024)} KB`,
);
console.log(`✓ ${personas.length} persona(s): ${personas.map((p) => p.slug).join(", ")}`);
