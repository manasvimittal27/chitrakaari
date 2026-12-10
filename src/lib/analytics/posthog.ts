import type { PostHog } from "posthog-js";

import type { ClientEnv } from "@/lib/env/schema";

let client: PostHog | null = null;

/**
 * Lazily loads PostHog only when NEXT_PUBLIC_POSTHOG_KEY is set, after the page is
 * interactive, so it never weighs on first load. Privacy defaults: no autocapture of
 * inputs, no session recording, respects Do Not Track.
 */
export async function initPostHog(
  env: Pick<ClientEnv, "NEXT_PUBLIC_POSTHOG_KEY" | "NEXT_PUBLIC_POSTHOG_HOST">,
) {
  if (!env.NEXT_PUBLIC_POSTHOG_KEY || client) return client;
  const { default: posthog } = await import("posthog-js");
  posthog.init(env.NEXT_PUBLIC_POSTHOG_KEY, {
    api_host: env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
    person_profiles: "identified_only",
    capture_pageview: "history_change",
    disable_session_recording: true,
    mask_all_text: true,
    respect_dnt: true,
  });
  client = posthog;
  return client;
}

/** Fire-and-forget client event. No-op when analytics is disabled. */
export function track(event: string, props?: Record<string, string | number | boolean | null>) {
  client?.capture(event, props);
}
