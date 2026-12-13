"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { publish, setActive } from "@/lib/kits/admin";
import type { PersonaTemplate } from "@/lib/kits/persona";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/likeness/guard";
import type { StyleKit } from "@/lib/rekha/style/kit";
import type { StoredPersonaTemplates } from "@/lib/kits/server";

const Target = z
  .object({
    kind: z.enum(["kit", "persona"]),
    slug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  })
  .strict();
const Versioned = Target.extend({ version: z.string().regex(/^[0-9a-f]{8}$/) }).strict();

export async function publishVersion(input: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  const p = Versioned.safeParse(input);
  if (!admin || !p.success) return { ok: false };
  const ok = await publish(admin.id, p.data.kind, p.data.slug, p.data.version);
  revalidatePath(`/admin/${p.data.kind}s/${p.data.slug}`);
  return { ok };
}

export async function setContentActive(input: unknown): Promise<{ ok: boolean }> {
  const admin = await requireAdmin();
  const p = Target.extend({ active: z.boolean() }).strict().safeParse(input);
  if (!admin || !p.success) return { ok: false };
  const ok = await setActive(admin.id, p.data.kind, p.data.slug, p.data.active);
  revalidatePath(`/admin/${p.data.kind}s`);
  return { ok };
}

/** A version's compiled kit, or a persona version's templates, for the on-device preview. */
export async function loadVersionForPreview(input: unknown): Promise<
  | { kind: "kit"; kit: StyleKit }
  | {
      kind: "persona";
      hair: "full" | "under-headwear" | "none" | "template";
      templates: Record<string, PersonaTemplate>;
    }
  | null
> {
  const admin = await requireAdmin();
  const p = Versioned.safeParse(input);
  if (!admin || !p.success) return null;
  const db = createAdminClient();
  if (p.data.kind === "kit") {
    const { data } = await db
      .from("kit_versions")
      .select("compiled, art_styles!inner(slug)")
      .eq("art_styles.slug", p.data.slug)
      .eq("version", p.data.version)
      .maybeSingle();
    return data ? { kind: "kit", kit: data.compiled as unknown as StyleKit } : null;
  }
  const { data } = await db
    .from("persona_versions")
    .select("templates, personas!inner(slug)")
    .eq("personas.slug", p.data.slug)
    .eq("version", p.data.version)
    .maybeSingle();
  const t = data?.templates as unknown as StoredPersonaTemplates | undefined;
  return t ? { kind: "persona", hair: t.summary.hair, templates: t.compiled } : null;
}
