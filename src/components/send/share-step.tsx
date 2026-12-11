"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";

import { markGiftShared } from "@/app/(app)/send/actions";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { buildShareText, buildWhatsAppUrl } from "@/lib/gifts/whatsapp";
import type { StyleCredit } from "@/lib/kits/label";
import { messages } from "@/messages/en";

import { FieldError, inputClass, Notice } from "./field";

const t = messages.send.share;

/**
 * The sender shares from THEIR OWN WhatsApp (wa.me). The optional number never leaves this
 * component: it is not sent to the server, stored, or tracked.
 */
export function ShareStep({
  giftId,
  giftUrl,
  recipientName,
  senderName,
  style,
}: {
  giftId: string;
  giftUrl: string;
  recipientName: string;
  senderName: string;
  style: StyleCredit;
}) {
  const numberId = useId();
  const hintId = useId();
  const [number, setNumber] = useState("");
  const [numberError, setNumberError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState(false);
  const marked = useRef(false);
  const text = buildShareText({ recipientName, senderName, url: giftUrl, style });

  function shared(channel: "whatsapp" | "whatsapp_number" | "web_share" | "copy") {
    trackEvent("gift_shared", { channel });
    setSent(true);
    if (!marked.current) {
      marked.current = true;
      void markGiftShared(giftId);
    }
  }

  function whatsapp() {
    const link = buildWhatsAppUrl(text, number);
    if (!link.ok) {
      setNumberError(true);
      return;
    }
    setNumberError(false);
    shared(number.trim() ? "whatsapp_number" : "whatsapp");
    window.location.href = link.url;
  }

  async function webShare() {
    try {
      await navigator.share({ title: messages.gift.titleFor(senderName), text, url: giftUrl });
      shared("web_share");
    } catch {
      // Cancelled by the person: not a share.
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(giftUrl);
      setCopied(true);
      shared("copy");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard blocked; the link is visible below to copy by hand.
    }
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="share-heading">
      <h2 id="share-heading" className="font-display text-2xl">
        {t.heading}
      </h2>
      <p className="text-lg">{t.lead(recipientName)}</p>

      <div className="flex flex-col gap-2">
        <label htmlFor={numberId} className="font-medium">
          {t.numberLabel}
        </label>
        <input
          id={numberId}
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            setNumberError(false);
          }}
          placeholder={t.numberPlaceholder}
          aria-describedby={hintId}
          aria-invalid={numberError}
          className={inputClass}
          data-testid="wa-number"
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          {t.numberHint}
        </p>
        {numberError ? <FieldError id={`${numberId}-e`}>{t.numberError}</FieldError> : null}
      </div>

      <Button size="lg" className="w-full" onClick={whatsapp} data-testid="send-whatsapp">
        {t.whatsapp}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {typeof navigator !== "undefined" && "share" in navigator ? (
          <Button variant="outline" onClick={() => void webShare()}>
            {t.share}
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => void copy()} data-testid="copy-link">
          {copied ? t.copied : t.copy}
        </Button>
      </div>
      <p className="text-sm break-all text-muted-foreground" data-testid="gift-url">
        {giftUrl}
      </p>
      {sent ? <Notice>{t.sent}</Notice> : null}
      <Button asChild variant="link">
        <Link href="/my-gifts">{t.myGifts}</Link>
      </Button>
    </section>
  );
}
