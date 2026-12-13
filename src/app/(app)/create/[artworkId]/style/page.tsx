import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { type StyleCardData, StylePicker } from "@/components/style/style-picker";
import { publishedContent } from "@/lib/kits/server";
import { offeredKits, onlyStyle } from "@/lib/rekha/kits";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

const t = messages.create.style;

export const metadata: Metadata = { title: t.heading };

/** Style picker: one card per published, offered kit; skipped when only one style is offered. */
export default function StylePage({ params }: PageProps<"/create/[artworkId]/style">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-8">
      <h1 className="font-display text-3xl">{t.heading}</h1>
      <p className="text-muted-foreground">{t.intro}</p>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-xl bg-muted" />}>
        <StyleCards params={params} />
      </Suspense>
    </section>
  );
}

const card = (k: StyleKit): StyleCardData => ({
  slug: k.slug,
  name: k.name,
  label: k.label,
  region: k.region,
  story: k.story,
  sampleUrl: k.sampleUrl,
  swatches: k.palette.map((p) => ({ name: p.name, hex: p.hex })),
  credit: k.credits.consentRecorded
    ? { artist: k.credits.artistName, place: k.credits.artistLocation }
    : null,
});

async function StyleCards({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  // One offered style: there is nothing to pick.
  const only = onlyStyle();
  if (only) redirect(`/outline/${parsed.data.artworkId}?style=${only}`);
  await connection(); // published kits are read per request
  const { kits } = await publishedContent();
  return <StylePicker artworkId={parsed.data.artworkId} styles={offeredKits(kits).map(card)} />;
}
