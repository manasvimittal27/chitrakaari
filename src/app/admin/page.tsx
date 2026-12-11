import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/likeness/guard";
import { messages } from "@/messages/en";

const t = messages.admin.home;
export const metadata: Metadata = { title: t.title };

export default function AdminHome() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  await connection();
  if (!(await requireAdmin())) notFound();
  const links: [string, string][] = [
    ["/admin/kits", t.kits],
    ["/admin/personas", t.personas],
    ["/admin/likeness", t.likeness],
    ["/admin/payments", t.payments],
    ["/admin/audit", t.audit],
  ];
  return (
    <>
      <h1 className="font-display text-3xl">{t.title}</h1>
      <ul className="flex flex-col gap-2">
        {links.map(([href, label]) => (
          <li key={href}>
            <Link href={href} className="inline-flex min-h-11 items-center underline">
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
