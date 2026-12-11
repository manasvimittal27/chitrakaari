import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { SendFlow } from "@/components/send/send-flow";
import { Button } from "@/components/ui/button";
import { clientEnv } from "@/lib/env/client";
import { publishedStyleCredit } from "@/lib/kits/server";
import { getPaymentsConfig } from "@/lib/payments/config";
import { GIFT_PRICE_PAISE } from "@/lib/payments/price";
import { createClient } from "@/lib/supabase/server";
import { artworkParamsSchema } from "@/lib/validation/common";
import { messages } from "@/messages/en";

export const metadata: Metadata = { title: messages.send.title, robots: { index: false } };

const t = messages.send;

export default function SendPage({ params }: PageProps<"/send/[artworkId]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-6">
      <h1 className="font-display text-3xl">{t.title}</h1>
      <Suspense fallback={<p className="text-muted-foreground">{t.loading}</p>}>
        <SendFor params={params} />
      </Suspense>
    </main>
  );
}

async function SendFor({ params }: { params: Promise<{ artworkId: string }> }) {
  await connection(); // per-request: session, signed URLs
  const parsed = artworkParamsSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { artworkId } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) notFound();

  // RLS: another person's artwork is simply not found.
  const [{ data: artwork }, { data: gift }, { data: profile }] = await Promise.all([
    supabase
      .from("artworks")
      .select("id, status, preview_path, subject_name, art_styles(slug)")
      .eq("id", artworkId)
      .maybeSingle(),
    supabase
      .from("gifts")
      .select("id, status, sender_name, recipient_name, message, share_slug, voice_note_path")
      .eq("artwork_id", artworkId)
      .maybeSingle(),
    supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle(),
  ]);
  if (!artwork) notFound();

  if (artwork.status !== "completed" || !artwork.preview_path) {
    return (
      <div className="flex flex-col gap-4">
        <p>{t.notFinished}</p>
        <Button asChild>
          <Link href={`/studio/${artworkId}`}>{t.backToStudio}</Link>
        </Button>
      </div>
    );
  }

  const { data: signed } = await supabase.storage
    .from("artworks")
    .createSignedUrl(artwork.preview_path, 600);
  const config = getPaymentsConfig();

  return (
    <SendFlow
      artworkId={artworkId}
      previewUrl={signed?.signedUrl ?? null}
      subjectName={artwork.subject_name ?? ""}
      style={await publishedStyleCredit(artwork.art_styles?.slug)}
      gift={
        gift
          ? {
              id: gift.id,
              status: gift.status,
              senderName: gift.sender_name,
              recipientName: gift.recipient_name,
              message: gift.message ?? "",
              shareSlug: gift.share_slug,
              voiceNotePath: gift.voice_note_path,
            }
          : null
      }
      defaultSenderName={profile?.display_name ?? ""}
      isAnonymous={user.is_anonymous === true}
      priceLabel={`₹${GIFT_PRICE_PAISE / 100}`}
      siteUrl={clientEnv.NEXT_PUBLIC_SITE_URL}
      voiceEnabled={clientEnv.NEXT_PUBLIC_VOICE_NOTES_ENABLED}
      testMode={!config || config.keyId.startsWith("rzp_test_")}
    />
  );
}
