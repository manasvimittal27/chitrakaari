#!/usr/bin/env node
/**
 * Fails the build if a secret leaks into client JavaScript.
 *
 * Scans every file Next.js ships to the browser (.next/static) for:
 *  - the NAMES of secret env vars (a leaked `process.env.X` reference or config dump), and
 *  - the VALUES of those vars when they are set in the current environment.
 *
 * Usage: node scripts/check-client-secrets.mjs [dir=.next/static]
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Keep in sync with SECRET_ENV_NAMES in src/lib/env/schema.ts (a unit test enforces it). */
export const SECRET_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "RAZORPAY_KEY_SECRET",
  "RAZORPAY_WEBHOOK_SECRET",
  "CRON_SECRET",
  "SENTRY_AUTH_TOKEN",
];

const SCANNED_EXT = new Set([".js", ".mjs", ".cjs", ".json", ".html", ".css", ".map", ".txt"]);

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (SCANNED_EXT.has(path.extname(entry.name))) yield full;
  }
}

/** Builds the list of needles: names always, values only when set and long enough to be meaningful. */
export function buildNeedles(env = process.env) {
  const needles = SECRET_NAMES.map((name) => ({ label: name, value: name }));
  for (const name of SECRET_NAMES) {
    const value = env[name];
    if (value && value.length >= 12) needles.push({ label: `value of ${name}`, value });
  }
  return needles;
}

export async function scanDirectory(dir, needles) {
  const findings = [];
  for await (const file of walk(dir)) {
    const content = await readFile(file, "utf8");
    for (const { label, value } of needles) {
      if (content.includes(value))
        findings.push({ file: path.relative(process.cwd(), file), label });
    }
  }
  return findings;
}

async function main() {
  const dir = process.argv[2] ?? ".next/static";
  try {
    await readdir(dir);
  } catch {
    console.error(`check-client-secrets: "${dir}" not found. Run \`pnpm build\` first.`);
    process.exit(2);
  }
  const findings = await scanDirectory(dir, buildNeedles());
  if (findings.length > 0) {
    console.error("✖ Secrets found in client bundle:");
    for (const f of findings) console.error(`  - ${f.label} in ${f.file}`);
    process.exit(1);
  }
  console.log(`✓ No secret names or values found in ${dir}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await main();
}
