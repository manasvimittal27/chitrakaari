import { notFound } from "next/navigation";

import { artworkParamsSchema } from "@/lib/validation/common";

/** Validates the route param (Zod at the boundary) and renders it. 404s on anything but a UUID. */
export async function ArtworkIdLabel({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  return <p className="font-mono text-xs text-muted-foreground">Artwork {parsed.data.artworkId}</p>;
}
