import "server-only";

import { serverEnv } from "@/lib/env/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

import { compileKit } from "./compile";
import { compilePersona } from "./persona";
import {
  audit,
  invalidatePublished,
  sha,
  type StoredAssets,
  type StoredPersonaTemplates,
} from "./server";

/**
 * Admin edits: a new kit or persona version, compiled and validated by exactly the code that
 * validates repo content at build time. Uploaded files replace files of the same name; every
 * other file is inherited from the latest version (or the repo copy shipped with the app).
 */
export const MAX_UPLOAD = 400 * 1024;
const UPLOAD_TYPES = new Set(["image/svg+xml", "image/webp", "application/json"]);

export type DraftResult = { ok: true; version: string } | { ok: false; errors: string[] };
type Kind = "kit" | "persona";

const siteUrl = () =>
  (serverEnv.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** Every "assets/..." path a kit.json / persona.json refers to. */
export function referencedFiles(json: unknown): string[] {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string" && v.startsWith("assets/")) out.add(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(json);
  return [...out];
}

async function readRef(ref: string): Promise<Uint8Array | null> {
  if (ref.startsWith("repo:")) {
    const res = await fetch(`${siteUrl()}${ref.slice(5)}`).catch(() => null);
    return res?.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  }
  if (ref.startsWith("storage:")) {
    const { data } = await createAdminClient().storage.from("kits").download(ref.slice(8));
    return data ? new Uint8Array(await data.arrayBuffer()) : null;
  }
  return null;
}

/** Source files of the latest version, or of the repo copy (public/<kind>s/<slug>/sources.json). */
async function inheritedSources(kind: Kind, slug: string): Promise<Record<string, string>> {
  const admin = createAdminClient();
  const { data } =
    kind === "kit"
      ? await admin
          .from("kit_versions")
          .select("assets, art_styles!inner(slug)")
          .eq("art_styles.slug", slug)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : await admin
          .from("persona_versions")
          .select("assets, personas!inner(slug)")
          .eq("personas.slug", slug)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
  const stored = data?.assets as unknown as StoredAssets | undefined;
  if (stored?.source && Object.keys(stored.source).length) return stored.source;
  const res = await fetch(`${siteUrl()}/${kind}s/${slug}/sources.json`).catch(() => null);
  if (!res?.ok) return {};
  const body = (await res.json()) as { files: Record<string, string> };
  return Object.fromEntries(
    Object.entries(body.files).map(([rel, file]) => [rel, `repo:/${kind}s/${slug}/${file}`]),
  );
}

/** The JSON the editor starts from: latest version, else the repo file. */
export async function currentJson(kind: Kind, slug: string): Promise<unknown | null> {
  const admin = createAdminClient();
  const { data } =
    kind === "kit"
      ? await admin
          .from("kit_versions")
          .select("kit_json, art_styles!inner(slug)")
          .eq("art_styles.slug", slug)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : await admin
          .from("persona_versions")
          .select("persona_json, personas!inner(slug)")
          .eq("personas.slug", slug)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
  if (data) return "kit_json" in data ? data.kit_json : data.persona_json;
  const res = await fetch(`${siteUrl()}/${kind}s/${slug}/sources.json`).catch(() => null);
  return res?.ok ? ((await res.json()) as { json: unknown }).json : null;
}

export async function saveDraft(
  actorId: string,
  kind: Kind,
  slug: string,
  jsonText: string,
  uploads: File[],
): Promise<DraftResult> {
  let json: unknown;
  try {
    json = JSON.parse(jsonText);
  } catch (e) {
    return { ok: false, errors: [`not valid JSON: ${(e as Error).message}`] };
  }
  const errors: string[] = [];
  const uploaded = new Map<string, Uint8Array>();
  for (const f of uploads) {
    if (!f.size) continue;
    if (f.size > MAX_UPLOAD) errors.push(`${f.name}: larger than 400 KB`);
    else if (!UPLOAD_TYPES.has(f.type)) errors.push(`${f.name}: only SVG, WebP or JSON files`);
    else if (!/^[a-z0-9][a-z0-9._-]{0,80}$/.test(f.name))
      errors.push(`${f.name}: use a lowercase file name`);
    else uploaded.set(`assets/${f.name}`, new Uint8Array(await f.arrayBuffer()));
  }
  if (errors.length) return { ok: false, errors };

  const inherited = await inheritedSources(kind, slug);
  const bytes = new Map<string, Uint8Array>();
  const source: Record<string, string> = {};
  for (const rel of referencedFiles(json)) {
    const up = uploaded.get(rel);
    if (up) {
      bytes.set(rel, up);
      continue;
    }
    const ref = inherited[rel];
    const b = ref ? await readRef(ref) : null;
    if (b) {
      bytes.set(rel, b);
      source[rel] = ref!;
    }
  }
  // Version: the JSON and every file it uses.
  const version = sha(
    jsonText +
      [...bytes.entries()]
        .sort()
        .map(([r, b]) => `${r}:${sha(b)}`)
        .join(","),
  ).slice(0, 8);
  const base = `/api/kit-files/${kind}/${slug}/${version}`;
  const src = { read: (rel: string) => bytes.get(rel) ?? null, hash: sha, publicBase: base };

  const res = kind === "kit" ? compileKit(json, src, slug) : compilePersona(json, src, slug);
  if (!res.ok) return res;

  const admin = createAdminClient();
  // new files go to the admin's own folder in the private kits bucket
  for (const [rel, b] of uploaded) {
    if (!bytes.has(rel)) continue;
    const path = `${actorId}/${kind}s/${slug}/${version}/${rel.slice(7)}`;
    const type = rel.endsWith(".svg")
      ? "image/svg+xml"
      : rel.endsWith(".webp")
        ? "image/webp"
        : "application/json";
    const { error } = await admin.storage
      .from("kits")
      .upload(path, b, { upsert: true, contentType: type });
    if (error) return { ok: false, errors: [`upload ${rel} failed`] };
    source[rel] = `storage:${path}`;
  }
  const served: Record<string, string> = {};
  for (const a of res.assets) {
    if (a.rel && source[a.rel]) served[a.file] = source[a.rel]!;
  }
  // persona previews are generated, not uploaded: keep them inline-addressable via storage
  if (kind === "persona") {
    for (const a of res.assets.filter((x) => !x.rel)) {
      const path = `${actorId}/personas/${slug}/${version}/${a.file}`;
      const { error } = await admin.storage
        .from("kits")
        .upload(path, a.bytes, { upsert: true, contentType: "image/svg+xml" });
      if (error) return { ok: false, errors: ["preview upload failed"] };
      served[a.file] = `storage:${path}`;
    }
  }
  const assets = { source, served } as unknown as NonNullable<Json>;

  if (kind === "kit" && "kit" in res) {
    const kit = { ...res.kit, version };
    const k = json as { name: string; region: string; story: string; palette: unknown };
    const { data: style, error: e1 } = await admin
      .from("art_styles")
      .upsert(
        { slug, name: k.name, region: k.region, description: k.story },
        { onConflict: "slug", ignoreDuplicates: true },
      )
      .select("id")
      .maybeSingle();
    const styleId =
      style?.id ?? (await admin.from("art_styles").select("id").eq("slug", slug).single()).data?.id;
    if (e1 || !styleId) return { ok: false, errors: ["could not save the style"] };
    const { error } = await admin.from("kit_versions").upsert(
      {
        style_id: styleId,
        version,
        source: "admin",
        kit_json: json as NonNullable<Json>,
        compiled: kit as unknown as NonNullable<Json>,
        assets,
        created_by: actorId,
      },
      { onConflict: "style_id,version", ignoreDuplicates: true },
    );
    if (error) return { ok: false, errors: ["could not save the version"] };
  } else if (kind === "persona" && "summary" in res) {
    const p = json as { name: string; category: "couple" | "family" | "fun" };
    const slot = res.templates.default!.slot;
    const { data: existing } = await admin
      .from("personas")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    let personaId = existing?.id;
    if (!personaId) {
      const { data, error } = await admin
        .from("personas")
        .insert({
          slug,
          name: p.name,
          category: p.category,
          template_path: `version:${version}`,
          face_slot: slot as unknown as NonNullable<Json>,
          is_active: false,
        })
        .select("id")
        .single();
      if (error) return { ok: false, errors: ["could not save the persona"] };
      personaId = data.id;
    }
    const stored: StoredPersonaTemplates = {
      summary: {
        ...res.summary,
        // templates are served from the database by variant name
        base: `/api/kit-files/persona-template/${slug}/${version}`,
        templates: Object.fromEntries(Object.keys(res.templates).map((v) => [v, v])),
      },
      compiled: res.templates,
    };
    const { error } = await admin.from("persona_versions").upsert(
      {
        persona_id: personaId,
        version,
        source: "admin",
        persona_json: json as NonNullable<Json>,
        templates: stored as unknown as NonNullable<Json>,
        assets,
        created_by: actorId,
      },
      { onConflict: "persona_id,version", ignoreDuplicates: true },
    );
    if (error) return { ok: false, errors: ["could not save the version"] };
  }
  await audit(actorId, `${kind}.save_draft`, kind, slug, {
    version,
    uploaded: [...uploaded.keys()],
  });
  return { ok: true, version };
}

/** Publish a version (the previous published one is archived) and sync the listing row. */
export async function publish(actorId: string, kind: Kind, slug: string, version: string) {
  const admin = createAdminClient();
  if (kind === "kit") {
    const { data: style } = await admin.from("art_styles").select("id").eq("slug", slug).single();
    if (!style) return false;
    const { data: row } = await admin
      .from("kit_versions")
      .select("id, kit_json")
      .eq("style_id", style.id)
      .eq("version", version)
      .single();
    if (!row) return false;
    await admin
      .from("kit_versions")
      .update({ status: "archived" })
      .eq("style_id", style.id)
      .eq("status", "published");
    const { error } = await admin
      .from("kit_versions")
      .update({ status: "published", published_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) return false;
    const k = row.kit_json as { name?: string; region?: string; story?: string; palette?: Json };
    await admin
      .from("art_styles")
      .update({
        name: k.name,
        region: k.region,
        description: k.story,
        palette: (k.palette ?? []) as NonNullable<Json>,
      })
      .eq("id", style.id);
  } else {
    const { data: persona } = await admin.from("personas").select("id").eq("slug", slug).single();
    if (!persona) return false;
    const { data: row } = await admin
      .from("persona_versions")
      .select("id, persona_json, templates")
      .eq("persona_id", persona.id)
      .eq("version", version)
      .single();
    if (!row) return false;
    await admin
      .from("persona_versions")
      .update({ status: "archived" })
      .eq("persona_id", persona.id)
      .eq("status", "published");
    const { error } = await admin
      .from("persona_versions")
      .update({ status: "published", published_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) return false;
    const p = row.persona_json as {
      name: string;
      description: string;
      category: "couple" | "family" | "fun";
      relationships: string[];
      hair: string;
      excludeKits: string[];
    };
    const t = row.templates as unknown as StoredPersonaTemplates;
    await admin
      .from("personas")
      .update({
        name: p.name,
        description: p.description,
        category: p.category,
        relationships: p.relationships,
        hair: p.hair,
        exclude_style_slugs: p.excludeKits ?? [],
        template_path: `version:${version}`,
        face_slot: t.compiled.default!.slot as unknown as NonNullable<Json>,
      })
      .eq("id", persona.id);
  }
  invalidatePublished();
  await audit(actorId, `${kind}.publish`, kind, slug, { version });
  return true;
}

export async function setActive(actorId: string, kind: Kind, slug: string, active: boolean) {
  const admin = createAdminClient();
  const { error } =
    kind === "kit"
      ? await admin.from("art_styles").update({ is_active: active }).eq("slug", slug)
      : await admin.from("personas").update({ is_active: active }).eq("slug", slug);
  if (error) return false;
  invalidatePublished();
  await audit(actorId, active ? `${kind}.activate` : `${kind}.deactivate`, kind, slug);
  return true;
}
