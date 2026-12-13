/**
 * The styles shown to people in this release, in order. Other listed kits stay built, tested and
 * reachable by admins; they come back by adding their slug here (their kit.json, and so their
 * version, is untouched). With one style the picker is skipped.
 *
 * Kept free of the kit registry so the create flow can read it without bundling every kit.
 */
export const OFFERED_STYLES: readonly string[] = Object.freeze(["kamalini"]);

/** Whether a kit slug is offered in this release. */
export function isOffered(slug: string): boolean {
  return OFFERED_STYLES.includes(slug);
}

/** Offered kits from a list (published or bundled), in OFFERED_STYLES order. */
export function offeredKits<K extends { slug: string; hidden?: boolean }>(from: readonly K[]): K[] {
  return OFFERED_STYLES.flatMap((s) => from.filter((k) => k.slug === s && !k.hidden));
}

/** The only offered style, when there is exactly one (the picker is skipped). */
export function onlyStyle(): string | null {
  return OFFERED_STYLES.length === 1 ? OFFERED_STYLES[0]! : null;
}
