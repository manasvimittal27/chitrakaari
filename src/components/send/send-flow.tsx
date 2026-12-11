"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { clearReply } from "@/lib/gifts/reply-store";
import type { StyleCredit } from "@/lib/kits/label";
import { messages } from "@/messages/en";

import { AccountStep } from "./account-step";
import { ComposeForm, type DraftValues } from "./compose-form";
import { Notice } from "./field";
import { PayStep } from "./pay-step";
import { ShareStep } from "./share-step";
import { VoiceNote } from "./voice-note";

export interface SendFlowProps {
  artworkId: string;
  previewUrl: string | null;
  subjectName: string;
  /** "Madhubani-inspired" and the artist credit, for the share text. */
  style: StyleCredit;
  gift: {
    id: string;
    status: string;
    senderName: string;
    recipientName: string;
    message: string;
    shareSlug: string | null;
    voiceNotePath: string | null;
  } | null;
  defaultSenderName: string;
  isAnonymous: boolean;
  priceLabel: string;
  siteUrl: string;
  voiceEnabled: boolean;
  testMode: boolean;
}

const LIVE = new Set(["paid", "sent", "opened"]);
type Step = "compose" | "account" | "pay" | "share" | "withdrawn";

export function SendFlow(props: SendFlowProps) {
  const router = useRouter();
  const [giftId, setGiftId] = useState(props.gift?.id ?? null);
  const [values, setValues] = useState<DraftValues>({
    recipientName: props.gift?.recipientName ?? props.subjectName,
    senderName: props.gift?.senderName ?? props.defaultSenderName,
    message: props.gift?.message ?? "",
  });
  const [shareSlug, setShareSlug] = useState(props.gift?.shareSlug ?? null);
  const [step, setStep] = useState<Step>(() => {
    if (!props.gift) return "compose";
    if (props.gift.status === "revoked") return "withdrawn";
    if (LIVE.has(props.gift.status)) return "share";
    return props.isAnonymous ? "account" : "pay";
  });

  return (
    <div className="flex flex-col gap-6">
      {props.previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived URL
        <img
          src={props.previewUrl}
          alt={messages.send.previewAlt(props.subjectName)}
          width={1080}
          height={1350}
          className="mx-auto aspect-[4/5] w-full max-w-xs rounded-2xl border border-border bg-card object-cover shadow-sm"
        />
      ) : null}

      {step === "compose" ? (
        <ComposeForm
          artworkId={props.artworkId}
          initial={values}
          onSaved={({ giftId: id, status, values: v }) => {
            setGiftId(id);
            setValues(v);
            if (LIVE.has(status)) setStep("share");
            else setStep(props.isAnonymous ? "account" : "pay");
          }}
        />
      ) : null}

      {step === "account" ? (
        <AccountStep
          returnTo={`/send/${props.artworkId}`}
          onLinked={() => {
            setStep("pay");
            router.refresh();
          }}
        />
      ) : null}

      {step === "pay" && giftId ? (
        <>
          {props.voiceEnabled ? (
            <VoiceNote giftId={giftId} initialPath={props.gift?.voiceNotePath ?? null} />
          ) : null}
          <PayStep
            giftId={giftId}
            recipientName={values.recipientName}
            priceLabel={props.priceLabel}
            testMode={props.testMode}
            initiallyAwaiting={props.gift?.status === "awaiting_payment"}
            onEdit={() => setStep("compose")}
            onNeedsAccount={() => setStep("account")}
            onPaid={(slug) => {
              clearReply();
              setShareSlug(slug);
              setStep("share");
            }}
          />
        </>
      ) : null}

      {step === "share" && giftId && shareSlug ? (
        <ShareStep
          giftId={giftId}
          giftUrl={`${props.siteUrl.replace(/\/$/, "")}/g/${shareSlug}`}
          recipientName={values.recipientName}
          senderName={values.senderName}
          style={props.style}
        />
      ) : null}

      {step === "withdrawn" ? (
        <>
          <Notice>{messages.myGifts.status.revoked}</Notice>
          <Button asChild variant="outline">
            <Link href="/my-gifts">{messages.send.share.myGifts}</Link>
          </Button>
        </>
      ) : null}
    </div>
  );
}
