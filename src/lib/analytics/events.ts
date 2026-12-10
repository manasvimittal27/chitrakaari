/**
 * Typed product analytics. Every event and property is listed here so nothing personal can slip
 * in: no images, no landmarks, no names, no free text. Values are enums or numbers.
 */
import type { DeviceClass } from "@/lib/rekha/intake/device";
import type { Delegate } from "@/lib/rekha/intake/protocol";

import { track } from "./posthog";

export type PhotoRejectReason =
  | "no_face"
  | "too_many_faces"
  | "face_too_small"
  | "head_turned"
  | "too_blurry"
  | "too_dark"
  | "unsafe"
  | "unreadable"
  | "too_large"
  | "failed";

export interface AnalyticsEvents {
  create_started: Record<string, never>;
  photo_selected: { source: "camera" | "gallery" };
  photo_rejected: { reason: PhotoRejectReason };
  intake_completed: { ms: number; device_class: DeviceClass; delegate: Delegate };
  intake_slow: { device_class: DeviceClass };
  consent_given: Record<string, never>;
}

export function trackEvent<E extends keyof AnalyticsEvents>(event: E, props: AnalyticsEvents[E]) {
  track(event, props as Record<string, string | number>);
}
