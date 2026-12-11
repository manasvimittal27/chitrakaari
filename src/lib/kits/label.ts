/**
 * How a style is named wherever a painting leaves the studio (gift page, share text, download,
 * link preview): "<Style>-inspired", plus the artist credit once the artist's consent is on
 * record. Pure, so server and client agree.
 */
import type { StyleKit } from "./compiled";

export interface StyleCredit {
  slug: string;
  /** "Madhubani-inspired" ("Classic line" for the plain house style). */
  label: string;
  /** "Style by Ganga Devi, Madhubani, Bihar", or null until consent is recorded. */
  credit: string | null;
}

/** The house line style is not a folk art form, so it is not "-inspired". */
const HOUSE_STYLE = "classic";

export function styleCredit(
  kit: Pick<StyleKit, "slug" | "name" | "label" | "credits">,
): StyleCredit {
  const c = kit.credits;
  return {
    slug: kit.slug,
    label: kit.slug === HOUSE_STYLE ? kit.name : kit.label,
    credit:
      kit.slug !== HOUSE_STYLE && c.consentRecorded
        ? `Style by ${c.artistName}, ${c.artistLocation}`
        : null,
  };
}

/** For a file name: "madhubani-inspired". */
export function labelSlug(label: string): string {
  return label
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}
