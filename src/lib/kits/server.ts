import "server-only";

import { createHash } from "node:crypto";

import { KITS, PERSONAS, styleCreditForSlug } from "@/lib/rekha/kits";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { createAdminClient, type AdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

import { styleCredit, type StyleCredit } from "./label";
import type { PersonaSummary, PersonaTemplate } from "./persona";

/**
 * Published kits and personas for the running app: the versions in the database (repo content
 * synced by `pnpm kits:sync`, admin edits) over the kits bundled into the app. The bundle is the
 * fallback whenever the database is unreachable, so drawing never depends on it.
 */
export const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

/** Shape of persona_versions.templates. */
export interface StoredPersonaTemplates {
  summary: PersonaSummary;
  compiled: Record<string, PersonaTemplate>;
}
/** Shape of kit_versions.assets / persona_versions.assets. */
export interface StoredAssets {
  /** source file (e.g. "assets/eye-left.svg") -> "repo:/kits/x/abc-eye-left.svg" | "storage:<path>" */
  source: Record<string, string>;
  /** served file name (under the version's public base) -> same kind of reference */
  served: Record<string, string>;
}

export interface Published {
  kits: StyleKit[];
  personas: PersonaSummary[];
}

const TTL_MS = 60_000;
let cache: { at: number; value: Published } | null = null;

export function invalidatePublished() {
  cache = null;
}

const bundled = (): Published => ({ kits: Object.values(KITS), personas: [...PERSONAS] });

export async function publishedContent(): Promise<Published> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  let value: Published;
  try {
    value = await loadPublished(createAdminClient());
  } catch {
    value = bundled();
  }
  cache = { at: Date.now(), value };
  return value;
}

async function loadPublished(admin: AdminClient): Promise<Published> {
  const [styles, kitRows, personas, personaRows] = await Promise.all([
    admin.from("art_styles").select("slug, is_active, sort_order"),
    admin.from("kit_versions").select("compiled, art_styles!inner(slug)").eq("status", "published"),
    admin.from("personas").select("slug, is_active, sort_order"),
    admin
      .from("persona_versions")
      .select("templates, personas!inner(slug)")
      .eq("status", "published"),
  ]);
  if (styles.error || kitRows.error || personas.error || personaRows.error)
    throw new Error("kit tables unavailable");

  const kits = new Map(Object.entries(KITS).map(([k, v]) => [k, v]));
  for (const row of kitRows.data)
    kits.set(row.art_styles.slug, row.compiled as unknown as StyleKit);
  const styleMeta = new Map(styles.data.map((s) => [s.slug, s]));
  const kitList = [...kits.values()]
    .map((k) => {
      const meta = styleMeta.get(k.slug);
      return meta && !meta.is_active ? { ...k, hidden: true } : k;
    })
    .sort(
      (a, b) =>
        (styleMeta.get(a.slug)?.sort_order ?? 99) - (styleMeta.get(b.slug)?.sort_order ?? 99),
    );

  const ps = new Map(PERSONAS.map((p) => [p.slug, p]));
  for (const row of personaRows.data) {
    const t = row.templates as unknown as StoredPersonaTemplates;
    ps.set(row.personas.slug, t.summary);
  }
  const pMeta = new Map(personas.data.map((p) => [p.slug, p]));
  const personaList = [...ps.values()].map((p) => {
    const meta = pMeta.get(p.slug);
    return meta && !meta.is_active ? { ...p, hidden: true } : p;
  });
  return { kits: kitList, personas: personaList };
}

export async function publishedKit(slug: string): Promise<StyleKit | null> {
  return (await publishedContent()).kits.find((k) => k.slug === slug) ?? null;
}

/** A non-draft kit version (old artworks keep opening after a newer version is published). */
export async function kitAtVersion(slug: string, version: string): Promise<StyleKit | null> {
  const b = KITS[slug];
  if (b && b.version === version) return b;
  const { data } = await createAdminClient()
    .from("kit_versions")
    .select("compiled, art_styles!inner(slug)")
    .eq("art_styles.slug", slug)
    .eq("version", version)
    .neq("status", "draft")
    .maybeSingle();
  return (data?.compiled as unknown as StyleKit) ?? null;
}

export async function personaTemplateAt(
  slug: string,
  version: string,
  variant: string,
  { includeDrafts = false } = {},
): Promise<PersonaTemplate | null> {
  const { data } = await createAdminClient()
    .from("persona_versions")
    .select("templates, status, personas!inner(slug)")
    .eq("personas.slug", slug)
    .eq("version", version)
    .maybeSingle();
  if (!data || (!includeDrafts && data.status === "draft")) return null;
  const t = data.templates as unknown as StoredPersonaTemplates | undefined;
  return (t && Object.hasOwn(t.compiled, variant) && t.compiled[variant]) || null;
}

/** Bytes of a served file of an admin-made version (sample, motif thumbnail, preview). */
export async function servedFile(
  kind: "kit" | "persona",
  slug: string,
  version: string,
  file: string,
  { includeDrafts = false } = {},
): Promise<{ ref: string } | null> {
  const admin = createAdminClient();
  const q =
    kind === "kit"
      ? admin
          .from("kit_versions")
          .select("assets, status, art_styles!inner(slug)")
          .eq("art_styles.slug", slug)
          .eq("version", version)
          .maybeSingle()
      : admin
          .from("persona_versions")
          .select("assets, status, personas!inner(slug)")
          .eq("personas.slug", slug)
          .eq("version", version)
          .maybeSingle();
  const { data } = await q;
  if (!data || (!includeDrafts && data.status === "draft")) return null;
  const assets = data.assets as unknown as StoredAssets;
  const ref = Object.hasOwn(assets.served ?? {}, file) ? assets.served[file] : null;
  return ref ? { ref } : null;
}

// ---- audit -------------------------------------------------------------------------------------

export type AuditKind = "kit" | "persona" | "likeness" | "payment";

/** Every admin action writes one row (append-only table, service role). Never throws. */
export async function audit(
  actorId: string,
  action: string,
  kind: AuditKind,
  target: string,
  details: Record<string, Json> = {},
) {
  const { error } = await createAdminClient()
    .from("admin_audit_log")
    .insert({
      actor_id: actorId,
      action,
      target_kind: kind,
      target: target.slice(0, 120),
      details,
    });
  if (error)
    console.warn(JSON.stringify({ event: "admin.audit_failed", action, message: error.message }));
}

/** Label and artist credit from the published kit (credits change when consent is recorded). */
export async function publishedStyleCredit(slug: string | null | undefined): Promise<StyleCredit> {
  const kit = slug ? await publishedKit(slug) : null;
  return kit ? styleCredit(kit) : styleCreditForSlug(slug);
}
