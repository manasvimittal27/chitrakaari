import type { StyleKit } from "../style/kit";
import { classicKit } from "./classic.kit";

export const KITS: Record<string, StyleKit> = { classic: classicKit };
export const DEFAULT_KIT_SLUG = "classic";

export function getKit(slug: string): StyleKit | null {
  return Object.hasOwn(KITS, slug) ? KITS[slug]! : null;
}
