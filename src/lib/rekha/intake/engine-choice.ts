/**
 * Which MediaPipe delegate to start with, decided on the main thread from the user agent.
 * Every browser on iOS is WebKit, and desktop Safari is too. MediaPipe's GPU (WebGL2) path inside a
 * WebKit worker can stall without throwing, which left iPhones stuck on the photo step, so WebKit
 * goes straight to the CPU (XNNPACK) path, which is fast on Apple chips.
 */
export function isWebKit(userAgent: string): boolean {
  if (!/AppleWebKit\//.test(userAgent)) return false;
  // Chromium-based browsers also say AppleWebKit; on iOS they say CriOS/EdgiOS and are WebKit.
  return !/(Chrome|Chromium|Edg|OPR|SamsungBrowser)\//.test(userAgent);
}

export function prefersCpu(userAgent: string | undefined): boolean {
  return !!userAgent && isWebKit(userAgent);
}

/**
 * The worker reports a progress message at each stage. If nothing arrives for this long, the run
 * is treated as stalled: the worker is terminated and restarted on CPU once.
 */
export const INTAKE_STALL_MS = 25_000;
