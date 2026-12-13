import { Brush, Gift, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { getKit } from "@/lib/rekha/kits";
import { SITE } from "@/lib/site";

const kamalini = getKit("kamalini");

const STEPS = [
  {
    icon: ShieldCheck,
    title: "Pick a photo",
    body: "Choose a photo of yourself or someone you love. It stays on your phone and is never uploaded.",
  },
  {
    icon: Brush,
    title: "Paint it yourself",
    body: "Rekha draws your face into a Kamalini painting. You fill it with colour, calmly, at your own pace.",
  },
  {
    icon: Gift,
    title: "Keep it, or gift it",
    body: `Download it to keep. Sending it as a gift on WhatsApp for ₹${SITE.pricePerPortraitInr} is coming soon.`,
  },
] as const;

export default function LandingPage() {
  return (
    <>
      <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-8 px-4 pt-6 pb-12 text-center md:flex-row md:text-left">
        <div className="flex flex-1 flex-col items-center gap-5 md:items-start">
          <p className="font-display text-xl text-primary" lang="hi">
            अपनी तस्वीर, अपने रंगों में
          </p>
          <h1 className="font-display text-4xl leading-tight text-balance text-foreground sm:text-5xl">
            See yourself as art.
            <span className="block text-primary">Paint it, keep it, gift it.</span>
          </h1>
          <p className="max-w-md text-lg text-muted-foreground">
            Your face, drawn into a Kamalini painting on your phone. You paint the colours.
          </p>
          <div className="flex w-full max-w-xs flex-col gap-3">
            <Button asChild size="lg" data-testid="paint-yourself">
              <Link href="/create?who=self">Paint yourself</Link>
            </Button>
            <Button asChild size="lg" variant="outline" data-testid="paint-loved">
              <Link href="/create?who=loved">Paint someone you love</Link>
            </Button>
            <p className="text-sm text-muted-foreground">
              Free to paint. Your photo never leaves your phone.
            </p>
          </div>
        </div>
        {kamalini?.sampleUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- content-hashed static kit sample
          <img
            src={kamalini.sampleUrl}
            alt="A Kamalini painting: a woman with flowers in her long hair, by a lotus pond"
            width={800}
            height={1000}
            className="w-60 max-w-full rounded-2xl shadow-md sm:w-72 md:w-80"
            fetchPriority="high"
          />
        ) : null}
      </section>

      <section aria-labelledby="how" className="bg-secondary/40 py-12">
        <div className="mx-auto w-full max-w-5xl px-4">
          <h2 id="how" className="font-display text-2xl text-foreground">
            How it works
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title}>
                <Card className="h-full">
                  <Icon className="size-7 text-primary" aria-hidden="true" />
                  <CardTitle>
                    <span className="sr-only">Step {i + 1}: </span>
                    {title}
                  </CardTitle>
                  <CardDescription className="text-base">{body}</CardDescription>
                </Card>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
