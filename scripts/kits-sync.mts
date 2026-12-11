/**
 * pnpm kits:sync: publish the repo's kits and personas (as compiled by `pnpm kits`) into the
 * database as 'repo' versions. Run after deploying, with the target project's service role:
 *
 *   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm kits:sync
 *
 * - New styles/personas are created (active unless the repo marks them hidden).
 * - is_active is never changed for existing rows: that is the admin's switch.
 * - A new repo version is published only if the currently published version also came from the
 *   repo; if an admin published their own edit, the repo version is stored as a draft instead.
 * - Test content (slugs starting "zz-") is never synced.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

import type { StyleKit } from "../src/lib/kits/compiled.ts";
import type { PersonaSummary, PersonaTemplate } from "../src/lib/kits/persona.ts";

const root = resolve(import.meta.dirname, "..");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });
const registry = JSON.parse(
  readFileSync(join(root, "src/lib/rekha/kits/generated/registry.json"), "utf8"),
) as { kits: StyleKit[]; personas: PersonaSummary[] };
const sources = (kind: "kits" | "personas", slug: string) =>
  JSON.parse(readFileSync(join(root, "public", kind, slug, "sources.json"), "utf8")) as {
    json: Record<string, unknown>;
    files: Record<string, string>;
  };

const fail = (what: string, e: { message: string } | null) => {
  if (e) {
    console.error(`✗ ${what}: ${e.message}`);
    process.exit(1);
  }
};
const now = () => new Date().toISOString();

async function publishVersion(
  table: "kit_versions" | "persona_versions",
  fk: "style_id" | "persona_id",
  id: string,
  row: Record<string, unknown>,
): Promise<string> {
  const version = row.version as string;
  const { data: existing } = await db
    .from(table)
    .select("id")
    .eq(fk, id)
    .eq("version", version)
    .maybeSingle();
  if (existing) return "unchanged";
  const { data: live } = await db
    .from(table)
    .select("id, source")
    .eq(fk, id)
    .eq("status", "published")
    .maybeSingle();
  if (live && live.source !== "repo") {
    fail(table, (await db.from(table).insert({ ...row, [fk]: id, status: "draft" })).error);
    return "draft (an admin version is live)";
  }
  if (live)
    fail(table, (await db.from(table).update({ status: "archived" }).eq("id", live.id)).error);
  fail(
    table,
    (await db.from(table).insert({ ...row, [fk]: id, status: "published", published_at: now() }))
      .error,
  );
  return "published";
}

let order = 0;
for (const kit of registry.kits) {
  if (kit.slug.startsWith("zz-")) continue;
  const src = sources("kits", kit.slug);
  const { data: style } = await db
    .from("art_styles")
    .select("id")
    .eq("slug", kit.slug)
    .maybeSingle();
  let styleId = style?.id as string | undefined;
  const listing = {
    name: kit.name,
    region: kit.region,
    description: kit.story,
    palette: kit.palette.map((p) => ({ name: p.name, hex: p.hex })),
    tools: kit.enabledTools,
    sort_order: order++,
  };
  if (!styleId) {
    const { data, error } = await db
      .from("art_styles")
      .insert({ slug: kit.slug, ...listing, is_active: !kit.hidden })
      .select("id")
      .single();
    fail(`art_styles ${kit.slug}`, error);
    styleId = data!.id as string;
  } else {
    fail(
      `art_styles ${kit.slug}`,
      (await db.from("art_styles").update(listing).eq("id", styleId)).error,
    );
  }
  const ref = (file: string) => `repo:/kits/${kit.slug}/${file}`;
  const state = await publishVersion("kit_versions", "style_id", styleId, {
    version: kit.version,
    source: "repo",
    kit_json: src.json,
    compiled: kit,
    assets: {
      source: Object.fromEntries(Object.entries(src.files).map(([r, f]) => [r, ref(f)])),
      served: {},
    },
  });
  console.log(`  kit ${kit.slug}@${kit.version}: ${state}`);
}

for (const p of registry.personas) {
  if (p.slug.startsWith("zz-")) continue;
  const src = sources("personas", p.slug);
  const compiled: Record<string, PersonaTemplate> = {};
  for (const [variant, file] of Object.entries(p.templates)) {
    compiled[variant] = JSON.parse(
      readFileSync(join(root, "public/personas", p.slug, file), "utf8"),
    ) as PersonaTemplate;
  }
  const json = src.json as { description?: string };
  const listing = {
    name: p.name,
    category: p.category,
    description: json.description ?? "",
    relationships: p.relationships,
    hair: p.hair,
    exclude_style_slugs: p.excludeKits,
    template_path: `repo:/personas/${p.slug}`,
    face_slot: compiled.default!.slot,
  };
  const { data: row } = await db.from("personas").select("id").eq("slug", p.slug).maybeSingle();
  let id = row?.id as string | undefined;
  if (!id) {
    const { data, error } = await db
      .from("personas")
      .insert({ slug: p.slug, ...listing, is_active: !p.hidden })
      .select("id")
      .single();
    fail(`personas ${p.slug}`, error);
    id = data!.id as string;
  } else {
    fail(`personas ${p.slug}`, (await db.from("personas").update(listing).eq("id", id)).error);
  }
  const version = createVersion(JSON.stringify(p));
  const ref = (file: string) => `repo:/personas/${p.slug}/${file}`;
  const state = await publishVersion("persona_versions", "persona_id", id, {
    version,
    source: "repo",
    persona_json: src.json,
    templates: { summary: p, compiled },
    assets: {
      source: Object.fromEntries(Object.entries(src.files).map(([r, f]) => [r, ref(f)])),
      served: {},
    },
  });
  console.log(`  persona ${p.slug}@${version}: ${state}`);
}
console.log("✓ kits:sync done");

function createVersion(s: string): string {
  // FNV-1a 32-bit, hex (persona summaries embed content-hashed file names already)
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
