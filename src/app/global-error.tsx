"use client";

import { useEffect } from "react";

/** Last-resort error boundary (replaces the root layout). Reports to Sentry when enabled. */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_SENTRY_DSN) return;
    void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error)).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24, textAlign: "center" }}>
        <h1>Something went wrong</h1>
        <p>Your work is safe. Please try again.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 20px" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
