import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentList } from "@/components/admin/content-pages";

export const metadata: Metadata = { title: "Personas" };

export default function PersonasAdminPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <ContentList kind="persona" />
    </Suspense>
  );
}
