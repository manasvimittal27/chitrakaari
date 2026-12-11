"use client";

import { BookOpen } from "lucide-react";
import Link from "next/link";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { messages } from "@/messages/en";

const t = messages.create.style;

/** What a style card needs (the server passes this, so the picker does not bundle the kits). */
export interface StyleCardData {
  slug: string;
  name: string;
  label: string;
  region: string;
  story: string;
  sampleUrl: string;
  swatches: { name: string; hex: string }[];
  credit: { artist: string; place: string } | null;
}

/** Style cards: sample painting, name, region and a Story sheet. Choosing opens the outline. */
export function StylePicker({ artworkId, styles }: { artworkId: string; styles: StyleCardData[] }) {
  const [story, setStory] = useState<StyleCardData | null>(null);
  return (
    <>
      <ul className="flex flex-col gap-4" data-testid="style-cards">
        {styles.map((s) => (
          <StyleCard key={s.slug} style={s} artworkId={artworkId} onStory={() => setStory(s)} />
        ))}
      </ul>
      <Dialog.Root open={!!story} onOpenChange={(o) => !o && setStory(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
          <Dialog.Content
            className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-t-2xl bg-background p-5 pb-8 shadow-xl outline-none"
            data-testid="story-sheet"
          >
            {story && (
              <>
                <Dialog.Title className="font-display text-2xl">
                  {t.storyTitle(story.name)}
                </Dialog.Title>
                <p className="text-sm text-muted-foreground">{story.region}</p>
                <Dialog.Description className="leading-relaxed">{story.story}</Dialog.Description>
                <div className="flex flex-col gap-2">
                  <span className="text-sm font-medium">{t.palette}</span>
                  <ul className="flex flex-wrap gap-3">
                    {story.swatches.map((c) => (
                      <li key={c.hex} className="flex items-center gap-2 text-sm">
                        <span
                          aria-hidden
                          className="size-6 rounded-full border"
                          style={{ background: c.hex }}
                        />
                        {c.name}
                      </li>
                    ))}
                  </ul>
                </div>
                {story.credit && (
                  <p className="text-sm text-muted-foreground">
                    {t.credit(story.credit.artist, story.credit.place)}
                  </p>
                )}
                <Button asChild className="min-h-11">
                  <Link
                    href={`/outline/${artworkId}?style=${story.slug}`}
                    onClick={() => trackEvent("style_selected", { style: story.slug })}
                  >
                    {t.choose(story.name)}
                  </Link>
                </Button>
                <Dialog.Close asChild>
                  <Button variant="ghost" className="min-h-11">
                    {t.close}
                  </Button>
                </Dialog.Close>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function StyleCard({
  style,
  artworkId,
  onStory,
}: {
  style: StyleCardData;
  artworkId: string;
  onStory: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  // style_viewed once, when most of the card has been on screen
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackEvent("style_viewed", { style: style.slug });
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [style.slug]);

  return (
    <li
      ref={ref}
      className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm"
      data-testid={`style-${style.slug}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- content-hashed static sample */}
      <img
        src={style.sampleUrl}
        alt={t.sampleAlt(style.label)}
        width={800}
        height={1000}
        loading="lazy"
        decoding="async"
        className="aspect-[4/3] w-full object-cover"
      />
      <div className="flex flex-col gap-1 p-4">
        <h2 className="font-display text-2xl">{style.label}</h2>
        <p className="text-sm text-muted-foreground">{style.region}</p>
        <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
          <Button variant="outline" className="min-h-11" onClick={onStory}>
            <BookOpen aria-hidden className="size-4" />
            {t.story}
          </Button>
          <Button asChild className="min-h-11">
            <Link
              href={`/outline/${artworkId}?style=${style.slug}`}
              onClick={() => trackEvent("style_selected", { style: style.slug })}
              data-testid={`choose-${style.slug}`}
            >
              {t.choose(style.name)}
            </Link>
          </Button>
        </div>
      </div>
    </li>
  );
}
