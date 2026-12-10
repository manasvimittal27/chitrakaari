import type { Metadata } from "next";
import { Suspense } from "react";

import { ArtworkIdLabel } from "@/components/site/param-id";
import { Placeholder } from "@/components/site/placeholder";

export const metadata: Metadata = { title: "Send gift" };

export default function SendPage({ params }: PageProps<"/send/[artworkId]">) {
  return (
    <Placeholder title="Send as a gift" phase="Phase 4 (payments and sharing)">
      <Suspense fallback={null}>
        <ArtworkIdLabel params={params} />
      </Suspense>
    </Placeholder>
  );
}
