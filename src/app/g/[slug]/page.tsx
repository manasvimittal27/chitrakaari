import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { giftParamsSchema } from "@/lib/validation/common";

// Gift pages are private links: keep them out of search engines.
export const metadata: Metadata = {
  title: "A gift for you",
  robots: { index: false, follow: false },
};

/**
 * Public gift page placeholder. In Phase 5 this reads the gift through a server-only
 * query using the service role and returns only safe fields; gifts are never readable
 * by the anon role through RLS.
 */
export default function GiftPage({ params }: PageProps<"/g/[slug]">) {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-12 text-center"
    >
      <p className="font-display text-2xl text-primary" lang="hi">
        आपके लिए एक तोहफ़ा
      </p>
      <h1 className="font-display text-3xl">Someone painted something for you</h1>
      <Suspense fallback={null}>
        <SlugCheck params={params} />
      </Suspense>
      <p className="text-muted-foreground">Gift opening arrives in a later phase.</p>
    </main>
  );
}

async function SlugCheck({ params }: { params: Promise<{ slug: string }> }) {
  if (!giftParamsSchema.safeParse(await params).success) notFound();
  return null;
}
