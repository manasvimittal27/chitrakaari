import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

const t = messages.create.style;

export const metadata: Metadata = { title: t.heading };

/** Style picker. Phase 2 has one style (Classic line); Phase 3 adds the folk-art kits here. */
export default function StylePage({ params }: PageProps<"/create/[artworkId]/style">) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-8">
      <h1 className="font-display text-3xl">{t.heading}</h1>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-xl bg-muted" />}>
        <StyleCards params={params} />
      </Suspense>
      <p className="text-sm text-muted-foreground">{t.intro}</p>
    </section>
  );
}

async function StyleCards({ params }: { params: Promise<{ artworkId: string }> }) {
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  return (
    <Link
      href={`/outline/${parsed.data.artworkId}`}
      className="group flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="font-display text-2xl">{t.classic.name}</span>
      <span className="text-sm text-muted-foreground">{t.classic.description}</span>
      <span className="mt-1 inline-flex min-h-11 items-center gap-2 font-medium text-primary">
        {t.classic.choose}
        <ArrowRight
          aria-hidden
          className="size-4 transition-transform group-hover:translate-x-0.5"
        />
      </span>
    </Link>
  );
}
