"use client";

import { Dialog } from "radix-ui";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { messages } from "@/messages/en";

const t = messages.gift;
type Reason = keyof typeof t.reportReasons;

export function ReportDialog({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Reason>("not_for_me");
  const [state, setState] = useState<"idle" | "sending" | "done" | "failed">("idle");

  async function send() {
    setState("sending");
    const res = await fetch(`/api/g/${slug}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    }).catch(() => null);
    setState(res?.ok ? "done" : "failed");
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          {t.report}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-3xl bg-background p-6 pb-8 shadow-xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[24rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
          <Dialog.Title className="font-display text-2xl">{t.reportTitle}</Dialog.Title>
          <Dialog.Description className="sr-only">{t.reportTitle}</Dialog.Description>
          {state === "done" ? (
            <p role="status">{t.reportThanks}</p>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">{t.reportTitle}</legend>
              {(Object.keys(t.reportReasons) as Reason[]).map((r) => (
                <label key={r} className="flex min-h-11 items-center gap-3 rounded-xl border px-3">
                  <input
                    type="radio"
                    name="reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                  />
                  {t.reportReasons[r]}
                </label>
              ))}
            </fieldset>
          )}
          {state === "failed" ? <p className="text-sm text-destructive">{t.reportFailed}</p> : null}
          {state !== "done" ? (
            <Button onClick={() => void send()} disabled={state === "sending"}>
              {t.reportSend}
            </Button>
          ) : null}
          <Dialog.Close asChild>
            <Button variant="outline">{t.cancel}</Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
