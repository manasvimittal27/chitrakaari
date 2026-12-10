import type { ReactNode } from "react";

/** Temporary page body for routes whose features arrive in later phases. */
export function Placeholder({
  title,
  phase,
  children,
}: {
  title: string;
  phase: string;
  children?: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-3 px-4 py-10">
      <h1 className="font-display text-3xl">{title}</h1>
      <p className="text-muted-foreground">Coming in {phase}.</p>
      {children}
    </section>
  );
}
