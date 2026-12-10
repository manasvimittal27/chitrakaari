import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { StudioLoader } from "@/components/studio/studio-loader";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.studio.title, robots: { index: false } };

export default function StudioPage({ params }: PageProps<"/studio/[artworkId]">) {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">{messages.studio.loading}</p>}>
      <StudioFor params={params} />
    </Suspense>
  );
}

async function StudioFor({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  return <StudioLoader artworkId={parsed.data.artworkId} />;
}
