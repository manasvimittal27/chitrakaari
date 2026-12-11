import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentDetail } from "@/components/admin/content-pages";

export const metadata: Metadata = { title: "Kits" };

export default function KitsEditPage({ params }: PageProps<"/admin/kits/[slug]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ContentDetail kind="kit" slug={slug} />;
}
