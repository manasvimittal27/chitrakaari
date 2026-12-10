import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { NewStudyForm } from "@/components/admin/new-study-form";
import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { messages } from "@/messages/en";

const t = messages.admin.likeness;
export const metadata: Metadata = { title: t.title };

export default function LikenessAdminPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Studies />
    </Suspense>
  );
}

async function Studies() {
  // Non-admins get a plain 404, so the page does not reveal that it exists.
  if (!(await requireAdmin())) notFound();
  const { data: studies } = await createAdminClient()
    .from("likeness_studies")
    .select("id, name, status, created_at")
    .order("created_at", { ascending: false });
  return (
    <>
      <h1 className="font-display text-3xl">{t.title}</h1>
      <p className="text-muted-foreground">{t.intro}</p>
      <NewStudyForm />
      <ul className="flex flex-col gap-2" data-testid="study-list">
        {(studies ?? []).map((s) => (
          <li key={s.id}>
            <Link
              href={`/admin/likeness/${s.id}`}
              className="flex min-h-11 items-center justify-between rounded-lg border px-4 py-2 hover:bg-accent"
            >
              <span>{s.name}</span>
              <span className="text-sm text-muted-foreground">
                {s.status === "open" ? t.open : t.closed}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
