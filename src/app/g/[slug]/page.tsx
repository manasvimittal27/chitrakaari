import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";

import { GiftReveal } from "@/components/gift/gift-reveal";
import { Button } from "@/components/ui/button";
import { clientEnv } from "@/lib/env/client";
import { giftRateLimited } from "@/lib/gifts/guard";
import { getPublicGift, isLive, loadGiftRecord } from "@/lib/gifts/public";
import { createAdminClient } from "@/lib/supabase/admin";
import { giftParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

const t = messages.gift;

/** One service-role read per request, shared by metadata and the page. Internal fields stay here. */
const teaser = cache(async (slug: string) => {
  const record = await loadGiftRecord(createAdminClient(), slug);
  if (!record) return null;
  return { live: isLive(record), senderName: record.senderName };
});

export async function generateMetadata({ params }: PageProps<"/g/[slug]">): Promise<Metadata> {
  const robots = { index: false, follow: false, nocache: true };
  const parsed = giftParamsSchema.safeParse(await params);
  const gift = parsed.success ? await teaser(parsed.data.slug) : null;
  if (!parsed.success || !gift?.live) return { title: "Chitrakaari", robots };

  const site = clientEnv.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const title = t.titleFor(gift.senderName);
  const image = { url: `${site}/api/og/${parsed.data.slug}`, width: 1200, height: 630, alt: title };
  return {
    title: { absolute: title },
    description: t.description,
    robots,
    openGraph: {
      type: "website",
      siteName: "Chitrakaari",
      title,
      description: t.description,
      url: `${site}/g/${parsed.data.slug}`,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description: t.description,
      images: [image.url],
    },
  };
}

export default function GiftPage({ params }: PageProps<"/g/[slug]">) {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-md flex-1 flex-col items-center gap-6 px-4 py-8 text-center"
    >
      <p className="font-display text-xl text-primary" lang="hi">
        आपके लिए एक तोहफ़ा
      </p>
      <Suspense
        fallback={
          <div className="aspect-[4/3] w-full max-w-sm animate-pulse rounded-3xl bg-secondary" />
        }
      >
        <Gift params={params} />
      </Suspense>
    </main>
  );
}

async function Gift({ params }: { params: Promise<{ slug: string }> }) {
  await connection(); // per-request: session, signed URLs
  const parsed = giftParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const admin = createAdminClient();
  if (await giftRateLimited(admin, "giftPage")) {
    return <p className="text-muted-foreground">{messages.likeness.limited}</p>;
  }
  const gift = await getPublicGift(admin, parsed.data.slug).catch(() => null);
  if (!gift) notFound();

  if (gift.state === "withdrawn") {
    return (
      <section className="flex flex-col items-center gap-4">
        <h1 className="font-display text-3xl">{t.withdrawnTitle}</h1>
        <p className="text-muted-foreground">{t.withdrawnBody}</p>
        <Button asChild variant="outline">
          <Link href="/">{t.makeYourOwn}</Link>
        </Button>
      </section>
    );
  }

  return (
    <>
      <h1 className="font-display text-3xl">{t.titleFor(gift.senderName)}</h1>
      <GiftReveal gift={gift} />
    </>
  );
}
