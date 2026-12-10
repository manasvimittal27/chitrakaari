#!/usr/bin/env node
/**
 * Puts the on-device model files under public/models/<version>/, verified against
 * src/lib/rekha/intake/models.manifest.json (sha256 + size). Idempotent: files already present
 * with the right hash are skipped. Model binaries are not committed to git.
 *
 *   npm:<pkg>@<ver>/<path>  copied from node_modules (the version must match the installed one)
 *   repo:<path>             copied from this repository (models we derive ourselves)
 *   https://...             downloaded
 *
 * Usage: node scripts/fetch-models.mjs [--check]   (--check: verify only, never download)
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(
  await readFile(path.join(root, "src/lib/rekha/intake/models.manifest.json"), "utf8"),
);
const outDir = path.join(root, "public", manifest.basePath);
const checkOnly = process.argv.includes("--check");

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function readIfValid(file, expected) {
  try {
    const buf = await readFile(file);
    return buf.length === expected.bytes && sha256(buf) === expected.sha256 ? buf : null;
  } catch {
    return null;
  }
}

async function obtain(entry) {
  if (entry.source.startsWith("repo:")) return readFile(path.join(root, entry.source.slice(5)));
  if (entry.source.startsWith("npm:")) {
    const spec = entry.source.slice(4);
    const match = /^(@?[^@]+)@([^/]+)\/(.+)$/.exec(spec);
    if (!match) throw new Error(`bad npm source: ${entry.source}`);
    const [, pkg, version, rel] = match;
    const pkgDir = path.join(root, "node_modules", pkg);
    const pkgJson = JSON.parse(await readFile(path.join(pkgDir, "package.json"), "utf8"));
    if (pkgJson.version !== version) {
      throw new Error(
        `${pkg} is ${pkgJson.version}, manifest expects ${version}. Update the manifest.`,
      );
    }
    return readFile(path.join(pkgDir, rel));
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(entry.source);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      if (attempt >= 4) throw new Error(`download failed for ${entry.source}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
    }
  }
}

let total = 0;
for (const entry of manifest.files) {
  const dest = path.join(outDir, entry.path);
  total += entry.bytes;
  if (await readIfValid(dest, entry)) continue;
  if (checkOnly) throw new Error(`missing or invalid: ${dest}`);

  const buf = await obtain(entry);
  if (buf.length !== entry.bytes || sha256(buf) !== entry.sha256) {
    throw new Error(`checksum mismatch for ${entry.name} from ${entry.source}`);
  }
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(`${dest}.tmp`, buf);
  await rename(`${dest}.tmp`, dest);
  console.log(`models: ${entry.path} (${(entry.bytes / 1e6).toFixed(1)} MB)`);
}
console.log(
  `models: ${manifest.files.length} files ok in public${manifest.basePath} (${(total / 1e6).toFixed(1)} MB raw)`,
);
