import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { messages } from "@/messages/en";

const t = messages.admin.audit;
export const metadata: Metadata = { title: t.title };

export default function AuditPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Audit />
    </Suspense>
  );
}

async function Audit() {
  await connection();
  if (!(await requireAdmin())) notFound();
  const { data } = await createAdminClient()
    .from("admin_audit_log")
    .select("id, actor_id, action, target_kind, target, details, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  return (
    <>
      <h1 className="font-display text-3xl">{t.title}</h1>
      {!data?.length && <p className="text-muted-foreground">{t.empty}</p>}
      <ul className="flex flex-col gap-1 font-mono text-xs" data-testid="audit-list">
        {(data ?? []).map((r) => (
          <li key={r.id}>
            {r.created_at.slice(0, 19).replace("T", " ")} · {r.actor_id?.slice(0, 8) ?? "–"} ·{" "}
            {r.action} · {r.target_kind}:{r.target} {JSON.stringify(r.details)}
          </li>
        ))}
      </ul>
    </>
  );
}
