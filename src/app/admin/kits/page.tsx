import type { Metadata } from "next";
import { Suspense } from "react";

import { ContentList } from "@/components/admin/content-pages";

export const metadata: Metadata = { title: "Kits" };

export default function KitsAdminPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">…</p>}>
      <ContentList kind="kit" />
    </Suspense>
  );
}
