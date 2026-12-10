/**
 * A future fallback outline provider (for faces Rekha cannot draw well). Interface only: there is
 * deliberately no implementation, and any use must be gated by REKHA_FALLBACK_ENABLED (default off).
 */
import type { RekhaInput, RekhaPreview } from "./engine";

export interface OutlineFallbackProvider {
  id: string;
  render(input: RekhaInput): Promise<RekhaPreview>;
}

const providers: OutlineFallbackProvider[] = [];

export function fallbackEnabled(flag: string | undefined): boolean {
  return flag === "true";
}

/** Always null in Phase 2: the flag is off by default and no provider is registered. */
export function getFallbackProvider(flag: string | undefined): OutlineFallbackProvider | null {
  if (!fallbackEnabled(flag)) return null;
  return providers[0] ?? null;
}
