/**
 * Client instrumentation. Both SDKs are dynamically imported and only when their
 * env flag is set, so they add zero bytes to the initial bundle otherwise.
 */
import { initPostHog } from "@/lib/analytics/posthog";

const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

function whenIdle(fn: () => void) {
  if (typeof window === "undefined") return;
  const start = () =>
    "requestIdleCallback" in window
      ? window.requestIdleCallback(fn, { timeout: 4000 })
      : setTimeout(fn, 2000);
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

if (sentryDsn) {
  whenIdle(() => {
    void import("@sentry/nextjs")
      .then((Sentry) =>
        Sentry.init({
          dsn: sentryDsn,
          environment: process.env.NODE_ENV,
          tracesSampleRate: 0.1,
          dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [] },
        }),
      )
      .catch(() => {});
  });
}

if (posthogKey) {
  whenIdle(() => {
    void initPostHog({
      NEXT_PUBLIC_POSTHOG_KEY: posthogKey,
      NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
    }).catch(() => {});
  });
}
