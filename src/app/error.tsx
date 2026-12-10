"use client";

import { Button } from "@/components/ui/button";

export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main
      id="main"
      className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center"
    >
      <h1 className="font-display text-3xl">Something went wrong</h1>
      <p className="text-muted-foreground">Your work is safe. Please try again.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
