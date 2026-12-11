"use client";

import { Dialog } from "radix-ui";
import Link from "next/link";
import { useState, useTransition } from "react";

import { revokeGift } from "@/app/(app)/send/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const t = messages.myGifts;

export interface MyGift {
  id: string;
  artworkId: string;
  status: keyof typeof t.status;
  recipientName: string;
  openCount: number;
  url: string | null;
  createdAt: string;
}

const chip: Record<MyGift["status"], string> = {
  draft: "bg-muted text-muted-foreground",
  awaiting_payment: "bg-muted text-muted-foreground",
  paid: "bg-secondary text-secondary-foreground",
  sent: "bg-[#e3efe0] text-[#24461f]",
  opened: "bg-[#dfe8f7] text-[#1f3a93]",
  revoked: "bg-destructive/10 text-destructive",
};

export function MyGiftRow({ gift }: { gift: MyGift }) {
  const [status, setStatus] = useState(gift.status);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const live = status === "paid" || status === "sent" || status === "opened";

  return (
    <li
      className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4"
      data-testid="my-gift"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-medium">{t.forName(gift.recipientName)}</p>
        <span
          className={cn("rounded-full px-3 py-1 text-sm font-medium", chip[status])}
          data-testid="gift-status"
        >
          {t.status[status]}
        </span>
      </div>
      {status === "opened" ? (
        <p className="text-sm text-muted-foreground">{t.opens(gift.openCount)}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {status === "draft" || status === "awaiting_payment" ? (
          <Button asChild size="sm">
            <Link href={`/send/${gift.artworkId}`}>{t.continue}</Link>
          </Button>
        ) : null}
        {live ? (
          <>
            <Button asChild size="sm" variant="outline">
              <a href={`/send/${gift.artworkId}`}>{t.send}</a>
            </Button>
            {gift.url ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void navigator.clipboard.writeText(gift.url!).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  })
                }
              >
                {copied ? t.copied : t.copy}
              </Button>
            ) : null}
            <Dialog.Root open={open} onOpenChange={setOpen}>
              <Dialog.Trigger asChild>
                <Button size="sm" variant="ghost" className="text-destructive" data-testid="revoke">
                  {t.revoke}
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
                <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-3xl bg-background p-6 pb-8 shadow-xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-[24rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl">
                  <Dialog.Title className="font-display text-2xl">{t.revokeTitle}</Dialog.Title>
                  <Dialog.Description className="text-muted-foreground">
                    {t.revokeBody}
                  </Dialog.Description>
                  {error ? <p className="text-sm text-destructive">{t.failed}</p> : null}
                  <Button
                    variant="default"
                    className="bg-destructive text-white hover:bg-destructive/90"
                    disabled={pending}
                    data-testid="revoke-confirm"
                    onClick={() =>
                      startTransition(async () => {
                        const res = await revokeGift(gift.id);
                        if (res.ok) {
                          setStatus("revoked");
                          setOpen(false);
                        } else setError(true);
                      })
                    }
                  >
                    {t.revokeConfirm}
                  </Button>
                  <Dialog.Close asChild>
                    <Button variant="outline">{t.cancel}</Button>
                  </Dialog.Close>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        ) : null}
      </div>
    </li>
  );
}
