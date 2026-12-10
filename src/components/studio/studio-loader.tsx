"use client";

import dynamic from "next/dynamic";

import { messages } from "@/messages/en";

/** The studio (worker, gestures, perfect-freehand) is its own lazily loaded bundle. */
const Studio = dynamic(() => import("./studio").then((m) => m.Studio), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center p-6 text-muted-foreground" aria-busy>
      {messages.studio.loading}
    </div>
  ),
});

export function StudioLoader({ artworkId }: { artworkId: string }) {
  return <Studio artworkId={artworkId} />;
}
