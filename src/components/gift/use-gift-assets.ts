"use client";

import { useCallback, useRef, useState } from "react";

import type { PublicGiftAssets, SignedAsset } from "@/lib/validation/gift";

/**
 * Signed URLs expire after 10 minutes. fetchAsset() refreshes them (POST /api/g/[slug]/assets)
 * when one is about to expire or a download fails, then retries once.
 */
export function useGiftAssets(slug: string, initial: PublicGiftAssets) {
  const [assets, setAssets] = useState(initial);
  const ref = useRef(initial);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/g/${slug}/assets`, { method: "POST", cache: "no-store" });
    if (!res.ok) throw new Error("refresh failed");
    const { assets: next } = (await res.json()) as { assets: PublicGiftAssets };
    ref.current = next;
    setAssets(next);
    return next;
  }, [slug]);

  const fetchAsset = useCallback(
    async (key: keyof PublicGiftAssets): Promise<Blob> => {
      const pick = (a: PublicGiftAssets) => a[key] as SignedAsset | null;
      let current = pick(ref.current);
      if (!current) throw new Error("no asset");
      if (Date.parse(current.expiresAt) - Date.now() < 30_000) current = pick(await refresh());
      let res = current ? await fetch(current.url).catch(() => null) : null;
      if (!res?.ok) {
        const again = pick(await refresh());
        res = again ? await fetch(again.url) : null;
      }
      if (!res?.ok) throw new Error(`fetch ${key} failed`);
      return res.blob();
    },
    [refresh],
  );

  return { assets, refresh, fetchAsset };
}
