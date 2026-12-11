import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { MyGiftRow, type MyGift } from "@/components/gifts/my-gift-row";
import { Button } from "@/components/ui/button";
import { clientEnv } from "@/lib/env/client";
import { createClient } from "@/lib/supabase/server";
import { messages } from "@/messages/en";

const t = messages.myGifts;
export const metadata: Metadata = { title: t.title, robots: { index: false } };

export default function MyGiftsPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6">
      <h1 className="font-display text-3xl">{t.title}</h1>
      <Suspense fallback={<p className="text-muted-foreground">…</p>}>
        <Gifts />
      </Suspense>
    </main>
  );
}

async function Gifts() {
  await connection(); // per-request: reads the session
  const supabase = await createClient();
  // RLS: only the signed-in sender's gifts.
  const { data } = await supabase
    .from("gifts")
    .select("id, artwork_id, status, recipient_name, open_count, share_slug, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const site = clientEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const gifts: MyGift[] = (data ?? []).map((g) => ({
    id: g.id,
    artworkId: g.artwork_id,
    status: g.status,
    recipientName: g.recipient_name,
    openCount: g.open_count,
    url:
      g.share_slug && ["paid", "sent", "opened"].includes(g.status)
        ? `${site}/g/${g.share_slug}`
        : null,
    createdAt: g.created_at,
  }));

  if (gifts.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground">{t.empty}</p>
        <Button asChild size="lg">
          <Link href="/create">{t.start}</Link>
        </Button>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {gifts.map((g) => (
        <MyGiftRow key={g.id} gift={g} />
      ))}
    </ul>
  );
}
