import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { OutlineReview } from "@/components/outline/outline-review";
import { publishedContent } from "@/lib/kits/server";
import { isOffered, onlyStyle } from "@/lib/rekha/kits";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.outline.title, robots: { index: false } };

export default function OutlinePage({ params, searchParams }: PageProps<"/outline/[artworkId]">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <h1 className="font-display text-3xl">{messages.outline.title}</h1>
      <Suspense
        fallback={<div className="aspect-[4/5] w-full animate-pulse rounded-xl bg-muted" />}
      >
        <OutlineFor params={params} searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function OutlineFor({
  params,
  searchParams,
}: {
  params: Promise<{ artworkId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  await connection(); // published kits are read per request
  const asked = (await searchParams).style;
  const published = await publishedContent();
  // An offered (or the house) style; anything else is the only offered style, else the house
  // style as before Phase 3.
  const style =
    typeof asked === "string" && (isOffered(asked) || asked === "classic") ? asked : onlyStyle();
  const kit =
    published.kits.find(
      (k) => k.slug === style && ((!k.hidden && isOffered(k.slug)) || k.slug === "classic"),
    ) ?? null;
  return (
    <OutlineReview artworkId={parsed.data.artworkId} kit={kit} personas={published.personas} />
  );
}
