"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import type { FromReplayWorker, ToReplayWorker } from "@/lib/canvas/worker/replay-protocol";
import { labelSlug } from "@/lib/kits/label";
import type { LivePublicGift } from "@/lib/validation/gift";
import { messages } from "@/messages/en";

import { ReportDialog } from "./report-dialog";
import { useGiftAssets } from "./use-gift-assets";

const t = messages.gift;
type Stage = "sealed" | "replay" | "message" | "final";

/**
 * The recipient's reveal: (1) sealed envelope → (2) time-lapse of the real stroke log, 12–18 s,
 * in a worker with the studio's renderer → (3) the message (+ voice note) → (4) the painting,
 * "Made with love in N minutes", credit → (5) Download, Share, Paint them back, Report.
 * The stroke log and region map download behind the envelope, so the replay starts on tap.
 */
export function GiftReveal({ gift }: { gift: LivePublicGift }) {
  const { assets, fetchAsset } = useGiftAssets(gift.slug, gift.assets);
  const [stage, setStage] = useState<Stage>("sealed");
  const [progress, setProgress] = useState(0);
  const [replayFailed, setReplayFailed] = useState(false);
  const canvasHost = useRef<HTMLDivElement | null>(null);
  const worker = useRef<Worker | null>(null);
  const preload = useRef<Promise<{ log: ArrayBuffer; regions: Blob }> | null>(null);
  const opened = useRef(false);

  // Start downloading what the replay needs while the envelope is still sealed.
  useEffect(() => {
    preload.current = Promise.all([fetchAsset("strokeLog"), fetchAsset("regions")]).then(
      async ([log, regions]) => ({ log: await log.arrayBuffer(), regions }),
    );
    preload.current.catch(() => setReplayFailed(true));
    return () => worker.current?.terminate();
  }, [fetchAsset]);

  const finishReplay = useCallback((skipped: boolean) => {
    trackEvent("reveal_completed", { skipped: skipped ? 1 : 0 });
    setStage("message");
  }, []);

  const startReplay = useCallback(async () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || replayFailed || typeof Worker === "undefined") return finishReplay(true);
    let data: { log: ArrayBuffer; regions: Blob };
    try {
      data = await preload.current!;
    } catch {
      return finishReplay(true);
    }

    const host = canvasHost.current;
    if (!host) return finishReplay(true);
    const canvas = document.createElement("canvas");
    canvas.width = gift.canvas.width;
    canvas.height = gift.canvas.height;
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);

    const w = new Worker(new URL("../../lib/canvas/worker/replay.worker.ts", import.meta.url), {
      name: "gift-replay",
    });
    worker.current = w;
    const canTransfer = typeof canvas.transferControlToOffscreen === "function";
    const offscreen = canTransfer ? canvas.transferControlToOffscreen() : null;
    const g2d = offscreen ? null : canvas.getContext("2d");
    // A slow phone: if the first frame takes too long, skip to the finished painting.
    const slow = setTimeout(() => w.postMessage({ type: "skip" } satisfies ToReplayWorker), 6000);

    w.onmessage = (e: MessageEvent<FromReplayWorker>) => {
      const m = e.data;
      if (m.type === "loaded") {
        clearTimeout(slow);
        w.postMessage({ type: "play" } satisfies ToReplayWorker);
      } else if (m.type === "progress") setProgress(m.total ? m.index / m.total : 0);
      else if (m.type === "pixels" && g2d) {
        g2d.putImageData(
          new ImageData(m.data as Uint8ClampedArray<ArrayBuffer>, m.rect[2], m.rect[3]),
          m.rect[0],
          m.rect[1],
        );
      } else if (m.type === "done") {
        setProgress(1);
        setTimeout(() => finishReplay(m.skipped), m.skipped ? 0 : 900);
      } else if (m.type === "error") {
        clearTimeout(slow);
        finishReplay(true);
      }
    };
    w.onerror = () => finishReplay(true);
    const msg: ToReplayWorker = {
      type: "load",
      strokeLogGz: data.log,
      regionsPng: data.regions,
      canvas: offscreen,
    };
    w.postMessage(msg, offscreen ? [data.log, offscreen] : [data.log]);
  }, [finishReplay, gift.canvas.height, gift.canvas.width, replayFailed]);

  function open() {
    if (!opened.current) {
      opened.current = true;
      void fetch(`/api/g/${gift.slug}/open`, { method: "POST", keepalive: true }).catch(() => {});
      trackEvent("gift_opened", {});
    }
    setStage("replay");
    // Let the replay frame mount first.
    requestAnimationFrame(() => void startReplay());
  }

  async function download() {
    try {
      const blob = await fetchAsset("final");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chitrakaari-${labelSlug(gift.recipientName) || "gift"}-${labelSlug(gift.style.label)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      trackEvent("gift_downloaded", {});
    } catch {
      // Signed URL refresh failed: the painting is still on screen to long-press/save.
    }
  }

  async function share() {
    try {
      await navigator.share({
        title: t.titleFor(gift.senderName),
        text: t.styleLine(gift.style.label, gift.style.credit),
        url: window.location.href,
      });
    } catch {
      // cancelled
    }
  }

  return (
    <div className="flex w-full flex-col items-center gap-6">
      {stage === "sealed" ? (
        <button
          type="button"
          onClick={open}
          className="group relative flex aspect-[4/3] w-full max-w-sm flex-col items-center justify-center gap-2 overflow-hidden rounded-3xl border-4 border-primary bg-secondary p-6 text-secondary-foreground shadow-lg transition-transform focus-visible:ring-[4px] focus-visible:ring-ring/60 focus-visible:outline-none active:scale-[0.98]"
          data-testid="envelope"
        >
          <span
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1/2 origin-top bg-[linear-gradient(to_bottom_right,transparent_49.5%,var(--primary)_50%,transparent_50.5%),linear-gradient(to_bottom_left,transparent_49.5%,var(--primary)_50%,transparent_50.5%)] opacity-60"
          />
          <span
            aria-hidden="true"
            className="z-10 flex size-16 items-center justify-center rounded-full bg-primary font-display text-3xl text-primary-foreground shadow-md"
          >
            चि
          </span>
          <span className="z-10 font-display text-2xl">{t.envelopeFor(gift.recipientName)}</span>
          <span className="z-10 text-muted-foreground">{t.envelopeFrom(gift.senderName)}</span>
          <span className="z-10 mt-3 rounded-full bg-primary px-5 py-2 text-primary-foreground">
            {t.open}
          </span>
        </button>
      ) : null}

      {stage === "replay" ? (
        <section className="flex w-full flex-col items-center gap-3" aria-label={t.replaying}>
          <div
            ref={canvasHost}
            className="relative aspect-[4/5] w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-[#fffdf8] shadow-md"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
            <img
              src={assets.lineArt.url}
              alt=""
              className="pointer-events-none absolute inset-0 h-full w-full"
            />
          </div>
          <div
            className="h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-muted"
            aria-hidden="true"
          >
            <div
              className="h-full bg-primary transition-[width] duration-300"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
          <Button
            variant="ghost"
            onClick={() => {
              if (worker.current)
                worker.current.postMessage({ type: "skip" } satisfies ToReplayWorker);
              else finishReplay(true);
            }}
          >
            {t.skip}
          </Button>
        </section>
      ) : null}

      {stage === "message" || stage === "final" ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL */}
          <img
            src={assets.final.url}
            alt={t.titleFor(gift.senderName)}
            width={gift.canvas.width}
            height={gift.canvas.height}
            className="aspect-[4/5] w-full max-w-sm rounded-2xl border border-border bg-[#fffdf8] shadow-md motion-safe:animate-in motion-safe:fade-in"
            data-testid="final-painting"
          />
          {gift.message ? (
            <blockquote
              className="w-full max-w-sm rounded-2xl bg-card p-5 text-lg leading-relaxed whitespace-pre-line shadow-sm"
              data-testid="gift-message-text"
            >
              {gift.message}
              <footer className="mt-3 text-base text-muted-foreground">– {gift.senderName}</footer>
            </blockquote>
          ) : null}
          {assets.voiceNote ? (
            <figure className="flex w-full max-w-sm flex-col gap-2">
              <figcaption className="text-sm text-muted-foreground">
                {t.voiceNote(gift.senderName)}
              </figcaption>
              <audio controls preload="none" src={assets.voiceNote.url} className="w-full" />
            </figure>
          ) : null}
          <div className="flex flex-col items-center gap-1 text-center">
            <p className="font-display text-xl">{t.madeIn(gift.paintMinutes)}</p>
            <p className="text-sm text-muted-foreground">{t.credit(gift.senderName)}</p>
            <p className="text-sm text-muted-foreground" data-testid="style-credit">
              {t.styleLine(gift.style.label, gift.style.credit)}
            </p>
          </div>
          <div className="grid w-full max-w-sm grid-cols-2 gap-2">
            <Button variant="outline" onClick={() => void download()}>
              {t.download}
            </Button>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <Button variant="outline" onClick={() => void share()}>
                {t.share}
              </Button>
            ) : null}
          </div>
          <Button asChild size="lg" className="w-full max-w-sm" data-testid="paint-back">
            <Link href={gift.replyHref} onClick={() => trackEvent("paint_back_clicked", {})}>
              {t.paintBack(gift.senderName)}
            </Link>
          </Button>
          <ReportDialog slug={gift.slug} />
        </>
      ) : null}
    </div>
  );
}
