import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { FinishView } from "@/components/finish/finish-view";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.finish.title, robots: { index: false } };

/** The finished painting. Everything on this page comes from the phone's IndexedDB. */
export default function FinishPage({ params }: PageProps<"/finish/[artworkId]">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <h1 className="font-display text-3xl">{messages.finish.title}</h1>
      <Suspense
        fallback={<div className="aspect-[4/5] w-full animate-pulse rounded-2xl bg-muted" />}
      >
        <FinishFor params={params} />
      </Suspense>
    </section>
  );
}

async function FinishFor({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  return <FinishView artworkId={parsed.data.artworkId} />;
}
