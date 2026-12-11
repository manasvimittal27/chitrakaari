"use client";

import { useId, useState, useTransition } from "react";

import { saveGiftDraft } from "@/app/(app)/send/actions";
import { Button } from "@/components/ui/button";
import { trackEvent } from "@/lib/analytics/events";
import { pendingReply } from "@/lib/gifts/reply-store";
import { giftDraftSchema } from "@/lib/validation/gift";
import { messages } from "@/messages/en";

import { FieldError, inputClass, Notice } from "./field";

const t = messages.send.compose;
const MAX = 500;

export interface DraftValues {
  recipientName: string;
  senderName: string;
  message: string;
}

export function ComposeForm({
  artworkId,
  initial,
  onSaved,
}: {
  artworkId: string;
  initial: DraftValues;
  onSaved: (gift: { giftId: string; status: string; values: DraftValues }) => void;
}) {
  const ids = { r: useId(), s: useId(), m: useId(), mc: useId(), e: useId() };
  const [values, setValues] = useState(initial);
  const [showErrors, setShowErrors] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();

  const check = giftDraftSchema.safeParse({ artworkId, ...values, replySlug: null });
  const fieldError = (name: keyof DraftValues) =>
    !check.success && check.error.issues.some((i) => i.path[0] === name);
  const set =
    (k: keyof DraftValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [k]: e.target.value }));

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!check.success) {
          setShowErrors(true);
          return;
        }
        setFailed(false);
        startTransition(async () => {
          const res = await saveGiftDraft({ artworkId, ...values, replySlug: pendingReply() });
          if (!res.ok) {
            setFailed(true);
            return;
          }
          trackEvent("gift_composed", { message_length: values.message.trim().length });
          onSaved({ giftId: res.giftId, status: res.status, values });
        });
      }}
    >
      <h2 className="font-display text-2xl">{t.heading}</h2>

      <div className="flex flex-col gap-2">
        <label htmlFor={ids.r} className="font-medium">
          {t.recipientLabel}
        </label>
        <input
          id={ids.r}
          value={values.recipientName}
          onChange={set("recipientName")}
          maxLength={80}
          autoCapitalize="words"
          autoComplete="off"
          placeholder={t.recipientPlaceholder}
          aria-invalid={showErrors && fieldError("recipientName")}
          className={inputClass}
          data-testid="recipient-name"
        />
        {showErrors && fieldError("recipientName") ? (
          <FieldError id={`${ids.r}-e`}>{t.errors.recipient}</FieldError>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={ids.s} className="font-medium">
          {t.senderLabel}
        </label>
        <input
          id={ids.s}
          value={values.senderName}
          onChange={set("senderName")}
          maxLength={80}
          autoCapitalize="words"
          autoComplete="given-name"
          placeholder={t.senderPlaceholder}
          aria-invalid={showErrors && fieldError("senderName")}
          className={inputClass}
          data-testid="sender-name"
        />
        {showErrors && fieldError("senderName") ? (
          <FieldError id={`${ids.s}-e`}>{t.errors.sender}</FieldError>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={ids.m} className="font-medium">
            {t.messageLabel}
          </label>
          <span id={ids.mc} className="text-sm text-muted-foreground" aria-live="polite">
            {t.count(values.message.length, MAX)}
          </span>
        </div>
        <textarea
          id={ids.m}
          value={values.message}
          onChange={set("message")}
          maxLength={MAX}
          rows={5}
          placeholder={t.messagePlaceholder}
          aria-describedby={ids.mc}
          aria-invalid={showErrors && fieldError("message")}
          className="min-h-32 w-full rounded-xl border border-input bg-card px-4 py-3 text-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
          data-testid="gift-message"
        />
        {showErrors && fieldError("message") ? (
          <FieldError id={`${ids.m}-e`}>{t.errors.message}</FieldError>
        ) : null}
        <p className="text-sm text-muted-foreground">{t.suggestionsLabel}</p>
        <div className="flex flex-col gap-2">
          {t.suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setValues((v) => ({ ...v, message: s }))}
              className="min-h-11 rounded-xl border border-border bg-card px-4 py-2 text-left text-base hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {failed ? <Notice tone="error">{t.errors.failed}</Notice> : null}

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending}
        data-testid="compose-continue"
      >
        {pending ? t.saving : t.continue}
      </Button>
    </form>
  );
}
