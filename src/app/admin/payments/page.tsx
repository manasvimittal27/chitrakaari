import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { RefundForm } from "@/components/admin/refund-form";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/lib/likeness/guard";
import { createAdminClient } from "@/lib/supabase/admin";
import { messages } from "@/messages/en";

const t = messages.admin.payments;
export const metadata: Metadata = { title: t.title };

export default function PaymentsAdminPage({ searchParams }: PageProps<"/admin/payments">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Payments searchParams={searchParams} />
    </Suspense>
  );
}

async function Payments({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await requireAdmin())) notFound();
  const raw = (await searchParams).gift;
  const giftId = z.uuid().safeParse(typeof raw === "string" ? raw.trim() : undefined);

  let detail: React.ReactNode = null;
  if (giftId.success) {
    const db = createAdminClient();
    const { data: gift } = await db
      .from("gifts")
      .select(
        "id, status, paid_at, first_opened_at, open_count, payments(provider_order_id, provider_payment_id, status, created_at, refunded_at)",
      )
      .eq("id", giftId.data)
      .maybeSingle();
    detail = !gift ? (
      <p>{t.notFound}</p>
    ) : (
      <section className="flex flex-col gap-3 rounded-xl border p-4">
        <p>
          <strong>{t.gift}:</strong> {gift.id} · {t.status}: {gift.status} · opens:{" "}
          {gift.open_count}
        </p>
        {gift.payments.length === 0 ? <p>{t.none}</p> : null}
        <ul className="flex flex-col gap-1 text-sm">
          {gift.payments.map((p) => (
            <li key={p.provider_order_id}>
              {t.payment}: {p.provider_order_id} / {p.provider_payment_id ?? "–"} · {p.status}
            </li>
          ))}
        </ul>
        {gift.payments.some((p) => p.status === "captured") ? (
          <RefundForm giftId={gift.id} />
        ) : null}
      </section>
    );
  }

  return (
    <>
      <h1 className="font-display text-3xl">{t.title}</h1>
      <p className="text-muted-foreground">{t.policy}</p>
      <form className="flex gap-2" action="/admin/payments">
        <label htmlFor="gift" className="sr-only">
          {t.lookupLabel}
        </label>
        <input
          id="gift"
          name="gift"
          placeholder={t.lookupLabel}
          defaultValue={typeof raw === "string" ? raw : ""}
          className="h-11 flex-1 rounded-lg border border-input bg-card px-3"
        />
        <Button type="submit">{t.lookup}</Button>
      </form>
      {detail}
    </>
  );
}
