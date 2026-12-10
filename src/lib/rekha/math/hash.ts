/** FNV-1a 32-bit over bytes. Used for seeds and cheap fingerprints, never for security. */
export function fnv1a(bytes: ArrayLike<number>, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]! & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function fnv1aString(s: string, seed?: number): number {
  return fnv1a(new TextEncoder().encode(s), seed);
}

/** FNV-1a over the raw bytes of any typed array (regions map, paint surface). */
export function hashTyped(view: ArrayBufferView): string {
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  return fnv1a(bytes).toString(16).padStart(8, "0");
}
