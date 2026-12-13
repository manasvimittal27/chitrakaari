"use client";

import { Download, Gift, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { downloadName } from "@/lib/canvas/finish";
import { type FinishedPainting, loadFinished } from "@/lib/canvas/finished";
import { gzipString } from "@/lib/canvas/log/gzip";
import { loadLocalLog, type StoredLog } from "@/lib/canvas/store";
import { clientEnv } from "@/lib/env/client";
import { styleCredit } from "@/lib/kits/label";
import { currentDeviceClass } from "@/lib/rekha/intake/device";
import { defaultKit, getKit } from "@/lib/rekha/kits";
import { loadOutline, type StoredOutline } from "@/lib/rekha/store";
import { messages } from "@/messages/en";

import { ReplayPlayer } from "./replay-player";

const t = messages.finish;

interface Loaded {
  finished: FinishedPainting;
  outline: StoredOutline;
  log: StoredLog;
  logGz: ArrayBuffer;
}

/**
 * The finished painting, all from this phone: preview, "Watch it come alive", Download PNG and
 * the gift button ("coming soon" unless NEXT_PUBLIC_GIFTING_ENABLED).
 */
export function FinishView({ artworkId }: { artworkId: string }) {
  const [state, setState] = useState<"loading" | "missing" | "ready">("loading");
  const [data, setData] = useState<Loaded | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [finished, outline, log] = await Promise.all([
        loadFinished(artworkId).catch(() => undefined),
        loadOutline(artworkId).catch(() => undefined),
        loadLocalLog(artworkId).catch(() => undefined),
      ]);
      if (cancelled) return;
      if (!finished || !outline || !log) return setState("missing");
      const gz = await gzipString(log.json);
      if (cancelled) return;
      const logGz = gz.buffer.slice(gz.byteOffset, gz.byteOffset + gz.byteLength) as ArrayBuffer;
      setData({ finished, outline, log, logGz });
      setState("ready");
    })().catch(() => !cancelled && setState("missing"));
    return () => {
      cancelled = true;
    };
  }, [artworkId]);

  const finalUrl = useMemo(
    () => (data ? URL.createObjectURL(data.finished.finalPng) : null),
    [data],
  );
  const lineUrl = useMemo(() => (data ? URL.createObjectURL(data.outline.linePng) : null), [data]);
  useEffect(
    () => () => {
      if (finalUrl) URL.revokeObjectURL(finalUrl);
      if (lineUrl) URL.revokeObjectURL(lineUrl);
    },
    [finalUrl, lineUrl],
  );

  if (state === "missing") {
    return (
      <div className="flex flex-col gap-4" role="alert">
        <p>{t.missing}</p>
        <Button asChild className="min-h-11">
          <Link href="/create">{t.paintAnother}</Link>
        </Button>
      </div>
    );
  }
  if (!data || !finalUrl || !lineUrl) {
    return <div className="aspect-[4/5] w-full animate-pulse rounded-2xl bg-muted" />;
  }

  const kit = getKit(data.finished.kitSlug) ?? defaultKit();
  const label = styleCredit(kit).label;
  const fileName = downloadName(kit.name, data.finished.signature);

  async function send() {
    if (!data) return;
    setSending(true);
    setSendError(null);
    try {
      const [{ prepareSend, PrepareSendFailure }, { createClient }] = await Promise.all([
        import("@/lib/send/prepare"),
        import("@/lib/supabase/client"),
      ]);
      try {
        await prepareSend(createClient(), { ...data, deviceClass: currentDeviceClass() });
      } catch (err) {
        const reason = err instanceof PrepareSendFailure ? err.reason : "failed";
        setSendError(t.sendErrors[reason]);
        setSending(false);
        return;
      }
      // Full navigation on purpose: /send carries its own Content-Security-Policy (Razorpay
      // Checkout), and a CSP only takes effect when the document itself loads.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/send/${artworkId}`);
    } catch {
      setSendError(t.sendErrors.failed);
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm font-medium text-muted-foreground" data-testid="finish-style">
        {label}
      </p>
      {replaying ? (
        <ReplayPlayer
          strokeLogGz={data.logGz}
          regionsPng={data.finished.regionsPng}
          lineUrl={lineUrl}
          paper={kit.paper.base}
          onDone={() => setReplaying(false)}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- on-device blob URL
        <img
          src={finalUrl}
          alt={t.alt}
          width={2048}
          height={2560}
          className="aspect-[4/5] w-full rounded-2xl border shadow-md motion-safe:animate-in motion-safe:fade-in"
          data-testid="final-painting"
        />
      )}
      <div className="flex flex-col gap-3">
        <Button
          variant="outline"
          className="min-h-11"
          disabled={replaying || data.finished.strokeCount === 0}
          onClick={() => {
            trackEvent("replay_watched", {});
            setReplaying(true);
          }}
          data-testid="watch-replay"
        >
          <Play aria-hidden /> {t.watch}
        </Button>
        <Button asChild className="min-h-11">
          <a
            href={finalUrl}
            download={fileName}
            onClick={() => trackEvent("painting_downloaded", {})}
            data-testid="download"
          >
            <Download aria-hidden /> {t.download}
          </a>
        </Button>
        {clientEnv.NEXT_PUBLIC_GIFTING_ENABLED ? (
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={sending}
            onClick={() => void send()}
            data-testid="send-gift"
          >
            <Gift aria-hidden /> {sending ? t.preparing : t.gift}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className="min-h-11"
            aria-disabled="true"
            onClick={() => setSendError(t.comingSoonNote)}
            data-testid="send-gift"
          >
            <Gift aria-hidden /> {t.gift}
            <span className="rounded-full bg-background px-2 py-0.5 text-xs">{t.comingSoon}</span>
          </Button>
        )}
        {sendError && (
          <p className="text-sm text-muted-foreground" role="status">
            {sendError}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{t.privacy}</p>
      </div>
      <div className="flex flex-col gap-2">
        <Button asChild variant="ghost" className="min-h-11">
          <Link href={`/studio/${artworkId}`}>{t.keepPainting}</Link>
        </Button>
        <Button asChild variant="ghost" className="min-h-11">
          <Link href="/create">{t.paintAnother}</Link>
        </Button>
      </div>
    </div>
  );
}
