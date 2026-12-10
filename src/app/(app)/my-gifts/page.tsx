import type { Metadata } from "next";

import { Placeholder } from "@/components/site/placeholder";

export const metadata: Metadata = { title: "My gifts" };

export default function MyGiftsPage() {
  return <Placeholder title="My gifts" phase="a later phase" />;
}
