import type { Metadata } from "next";
import { Suspense } from "react";

import { ArtworkIdLabel } from "@/components/site/param-id";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.create.style.heading };

/** Style picker placeholder: Phase 2 replaces this with the Rekha styles. */
export default function StylePage({ params }: PageProps<"/create/[artworkId]/style">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3 px-4 py-10">
      <h1 className="font-display text-3xl">{messages.create.style.heading}</h1>
      <p className="text-muted-foreground">{messages.create.style.placeholder}</p>
      <Suspense fallback={null}>
        <ArtworkIdLabel params={params} />
      </Suspense>
    </section>
  );
}
