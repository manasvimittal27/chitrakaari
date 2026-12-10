"use client";

import { Dialog } from "radix-ui";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { MAX_SIGNATURE } from "@/lib/canvas/finish";
import { messages } from "@/messages/en";

const t = messages.studio.sign;

/** "Sign your painting": prefilled from the profile, optional. */
export function SignSheet({
  open,
  onOpenChange,
  initialName,
  busy,
  error,
  onSign,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialName: string;
  busy: boolean;
  error: boolean;
  onSign: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [lastInitial, setLastInitial] = useState(initialName);
  if (initialName !== lastInitial) {
    setLastInitial(initialName);
    if (!name) setName(initialName);
  }
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-lg flex-col gap-4 rounded-t-2xl bg-background p-5 pb-8 shadow-xl outline-none"
          data-testid="sign-sheet"
        >
          <Dialog.Title className="font-display text-2xl">{t.title}</Dialog.Title>
          <Dialog.Description className="text-muted-foreground">{t.description}</Dialog.Description>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSign(name);
            }}
          >
            <label className="flex flex-col gap-1">
              <span className="font-medium">{t.label}</span>
              <input
                value={name}
                maxLength={MAX_SIGNATURE}
                onChange={(e) => setName(e.currentTarget.value)}
                placeholder={t.placeholder}
                autoComplete="name"
                className="h-11 rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                data-testid="sign-name"
              />
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {t.failed}
              </p>
            )}
            <p aria-live="polite" className="text-muted-foreground">
              {busy ? t.working : null}
            </p>
            <Button type="submit" disabled={busy} data-testid="sign-confirm">
              {t.confirm}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => onSign("")}>
              {t.skip}
            </Button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
