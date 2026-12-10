import type { Metadata } from "next";

import { Placeholder } from "@/components/site/placeholder";

export const metadata: Metadata = { title: "Create" };

export default function CreatePage() {
  return <Placeholder title="Choose a photo" phase="Phase 1 (photo intake)" />;
}
