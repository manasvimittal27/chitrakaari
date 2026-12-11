import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentDetail } from "@/components/admin/content-pages";

export const metadata: Metadata = { title: "Personas" };

export default function PersonasEditPage({ params }: PageProps<"/admin/personas/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ContentDetail kind="persona" slug={slug} />;
}
