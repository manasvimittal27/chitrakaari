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
  outline_rendered: { ms: number; device_class: DeviceClass };
  outline_slider_used: { slider: "caricature" | "detail" };
  style_viewed: { style: string };
  style_selected: { style: string };
  persona_selected: { style: string; persona: string };
  outline_accepted: { style: string; persona: string; caricature: number; detail: number };
  outline_restarted: Record<string, never>;
  studio_opened: { restored: boolean };
  first_stroke: { tool: StudioTool };
  tool_used: { tool: StudioTool };
  stamp_used: { style: string; motif: string };
  pattern_used: { style: string; pattern: string };
  painting_completed: { paint_seconds: number; stroke_count: number };
  // Kamalini slice
  outline_eyes_changed: { eyes: "photo" | "closed" };
  replay_watched: Record<string, never>;
  painting_downloaded: Record<string, never>;
  // Phase 4. No names, messages, phone numbers or slugs.
  gift_composed: { message_length: number };
  account_linked: { method: "google" | "email" };
  payment_checkout_opened: Record<string, never>;
  payment_dismissed: Record<string, never>;
  payment_confirming: Record<string, never>;
  gift_shared: { channel: "whatsapp" | "whatsapp_number" | "web_share" | "copy" };
  gift_opened: Record<string, never>;
  reveal_completed: { skipped: number };
  gift_downloaded: Record<string, never>;
  paint_back_clicked: Record<string, never>;
}

export type StudioTool = "fill" | "brush" | "eraser" | "eyedropper" | "stamp" | "pattern" | "hatch";

export function trackEvent<E extends keyof AnalyticsEvents>(event: E, props: AnalyticsEvents[E]) {
  track(event, props as Record<string, string | number>);
}
