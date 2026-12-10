import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OutlineReview } from "@/components/outline/outline-review";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.outline.title, robots: { index: false } };

export default function OutlinePage({ params }: PageProps<"/outline/[artworkId]">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <h1 className="font-display text-3xl">{messages.outline.title}</h1>
      <Suspense
        fallback={<div className="aspect-[4/5] w-full animate-pulse rounded-xl bg-muted" />}
      >
        <OutlineFor params={params} />
      </Suspense>
    </section>
  );
}

async function OutlineFor({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  return <OutlineReview artworkId={parsed.data.artworkId} />;
}
