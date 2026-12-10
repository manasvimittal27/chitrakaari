import type { ReactNode } from "react";

/**
 * Shell for legal pages. Every section body is a TODO-LEGAL placeholder until a lawyer
 * reviews it. Payment gateways (Razorpay) review these pages before activating payments.
 */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <article className="mx-auto w-full max-w-2xl px-4 py-8">
      <h1 className="font-display text-3xl text-foreground">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Last updated: {updated}</p>
      <div className="mt-6 flex flex-col gap-6 leading-relaxed [&_h2]:text-lg [&_h2]:font-semibold [&_p]:text-foreground/90">
        {children}
      </div>
    </article>
  );
}

export function TodoLegal({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-primary/50 bg-secondary/50 p-3 text-sm">
      <strong className="font-semibold text-primary">TODO-LEGAL:</strong> {children}
    </p>
  );
}
