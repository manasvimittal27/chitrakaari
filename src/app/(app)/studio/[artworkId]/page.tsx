import type { Metadata } from "next";
import { Suspense } from "react";

import { ArtworkIdLabel } from "@/components/site/param-id";
import { Placeholder } from "@/components/site/placeholder";

export const metadata: Metadata = { title: "Studio" };

export default function StudioPage({ params }: PageProps<"/studio/[artworkId]">) {
  return (
    <Placeholder title="Studio" phase="Phase 3 (painting canvas)">
      <Suspense fallback={null}>
        <ArtworkIdLabel params={params} />
      </Suspense>
    </Placeholder>
  );
}
