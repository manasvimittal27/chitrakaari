"use client";

import { useState, useTransition } from "react";

import { refundGift } from "@/app/admin/payments/actions";
import { Button } from "@/components/ui/button";
import { messages } from "@/messages/en";

const t = messages.admin.payments;

export function RefundForm({ giftId }: { giftId: string }) {
  const [reason, setReason] = useState("Gift link failed to open");
  const [result, setResult] = useState<"requested" | "failed" | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(t.refundConfirm)) return;
        startTransition(async () => {
          const res = await refundGift({ giftId, reason });
          setResult(res.ok ? "requested" : "failed");
        });
      }}
    >
      <label className="font-medium" htmlFor="refund-reason">
        {t.reasonLabel}
      </label>
      <input
        id="refund-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={200}
        className="h-11 rounded-lg border border-input bg-card px-3"
      />
      <Button type="submit" disabled={pending || result === "requested"} className="self-start">
        {t.refund}
      </Button>
      {result ? <p role="status">{result === "requested" ? t.requested : t.failed}</p> : null}
    </form>
  );
}
