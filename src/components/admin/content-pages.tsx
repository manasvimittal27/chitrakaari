import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { currentJson } from "@/lib/kits/admin";
import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { messages } from "@/messages/en";

import {
  ActiveToggle,
  DraftEditor,
  NewSlugForm,
  PublishButton,
  VersionPreview,
} from "./content-client";

const t = messages.admin.content;
type Kind = "kit" | "persona";

interface VersionRow {
  version: string;
  source: string;
  status: string;
  created_at: string;
}

export async function ContentList({ kind }: { kind: Kind }) {
  await connection();
  if (!(await requireAdmin())) notFound();
  const db = createAdminClient();
  const rows =
    kind === "kit"
      ? (
          await db
            .from("art_styles")
            .select("slug, name, is_active, kit_versions(version, status)")
            .order("sort_order")
        ).data?.map((r) => ({
          slug: r.slug,
          name: r.name,
          active: r.is_active,
          versions: r.kit_versions,
        }))
      : (
          await db
            .from("personas")
            .select("slug, name, is_active, persona_versions(version, status)")
            .order("sort_order")
        ).data?.map((r) => ({
          slug: r.slug,
          name: r.name,
          active: r.is_active,
          versions: r.persona_versions,
        }));
  return (
    <>
      <h1 className="font-display text-3xl">{kind === "kit" ? t.kitsTitle : t.personasTitle}</h1>
      <p className="text-sm text-muted-foreground">{t.intro}</p>
      <ul className="flex flex-col divide-y rounded-xl border" data-testid="content-list">
        {(rows ?? []).map((r) => (
          <li key={r.slug} className="flex flex-wrap items-center gap-3 p-3">
            <div className="flex min-w-40 flex-1 flex-col">
              <span className="font-medium">{r.name}</span>
              <span className="text-xs text-muted-foreground">
                {r.slug} · {r.active ? t.active : t.inactive} · {t.live}:{" "}
                {r.versions.find((v) => v.status === "published")?.version ?? t.none}
              </span>
            </div>
            <ActiveToggle kind={kind} slug={r.slug} active={r.active} />
            <Link
              className="inline-flex min-h-11 items-center px-3 underline"
              href={`/admin/${kind}s/${r.slug}`}
            >
              {t.edit}
            </Link>
          </li>
        ))}
      </ul>
      <NewSlugForm kind={kind} />
    </>
  );
}

export async function ContentDetail({ kind, slug }: { kind: Kind; slug: string }) {
  await connection();
  if (!(await requireAdmin())) notFound();
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) notFound();
  const db = createAdminClient();
  const versions: VersionRow[] =
    (kind === "kit"
      ? (
          await db
            .from("kit_versions")
            .select("version, source, status, created_at, art_styles!inner(slug)")
            .eq("art_styles.slug", slug)
            .order("created_at", { ascending: false })
        ).data
      : (
          await db
            .from("persona_versions")
            .select("version, source, status, created_at, personas!inner(slug)")
            .eq("personas.slug", slug)
            .order("created_at", { ascending: false })
        ).data) ?? [];
  const json = await currentJson(kind, slug);
  return (
    <>
      <p>
        <Link href={`/admin/${kind}s`} className="underline">
          {kind === "kit" ? t.kitsTitle : t.personasTitle}
        </Link>
      </p>
      <h1 className="font-display text-3xl">{slug}</h1>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">{t.versions}</h2>
        {versions.length === 0 && <p className="text-muted-foreground">{t.none}</p>}
        <ul className="flex flex-col gap-4" data-testid="version-list">
          {versions.map((v) => (
            <li key={v.version} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono">{v.version}</span>
                <span className="text-sm text-muted-foreground">
                  {v.source} · {v.status} ·{" "}
                  {new Date(v.created_at).toISOString().slice(0, 16).replace("T", " ")}
                </span>
                {v.status !== "published" && (
                  <PublishButton kind={kind} slug={slug} version={v.version} />
                )}
              </div>
              <VersionPreview kind={kind} slug={slug} version={v.version} />
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-medium">{t.save}</h2>
        <DraftEditor
          kind={kind}
          slug={slug}
          initial={json ? JSON.stringify(json, null, 2) : "{}"}
        />
      </section>
    </>
  );
}
