import { Brush, Gift, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { RangoliMotif } from "@/components/site/rangoli-motif";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { SITE } from "@/lib/site";

const STEPS = [
  {
    icon: ShieldCheck,
    title: "Pick a photo",
    body: "Choose a photo of someone you love. It stays on your phone and is never uploaded.",
  },
  {
    icon: Brush,
    title: "Paint it yourself",
    body: "Rekha draws a Madhubani, Warli or Pattachitra outline. You fill it with colour, calmly, at your own pace.",
  },
  {
    icon: Gift,
    title: "Send it as a gift",
    body: `Share it on WhatsApp for ₹${SITE.pricePerPortraitInr}. They open it as a link, with nothing to install.`,
  },
] as const;

export default function LandingPage() {
  return (
    <>
      <section className="mx-auto flex w-full max-w-5xl flex-col items-center gap-8 px-4 pt-6 pb-12 text-center md:flex-row md:text-left">
        <div className="flex flex-1 flex-col items-center gap-5 md:items-start">
          <p className="font-display text-xl text-primary" lang="hi">
            अपनों की तस्वीर, अपने रंगों में
          </p>
          <h1 className="font-display text-4xl leading-tight text-balance text-foreground sm:text-5xl">
            {SITE.tagline}
          </h1>
          <p className="max-w-md text-lg text-muted-foreground">
            Turn a photo into a folk-art portrait you paint with your own hands, then gift it to
            them on WhatsApp.
          </p>
          <div className="flex flex-col items-center gap-2 md:items-start">
            <Button asChild size="lg">
              <Link href="/create">Start painting</Link>
            </Button>
            <p className="text-sm text-muted-foreground">
              Free to paint. ₹{SITE.pricePerPortraitInr} to send.
            </p>
          </div>
        </div>
        {/* Hero placeholder: final artwork lands in a later phase. */}
        <div className="w-60 max-w-full text-indigo sm:w-72 md:w-80">
          <RangoliMotif className="h-auto w-full" />
        </div>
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
