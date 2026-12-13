/**
 * The tuning lab (/lab) is a developer tool: it reads photos from the gitignored /fixtures folder
 * of the machine it runs on. It exists only in `next dev`, or when LAB_ENABLED=1 is set on purpose
 * (for example to tune on a phone against a local production build). Everywhere else it is a 404.
 */
export function labEnabled(env: { NODE_ENV?: string; LAB_ENABLED?: string } = process.env) {
  return env.NODE_ENV === "development" || env.LAB_ENABLED === "1";
}

const FIXTURE_NAME = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,80}\.(jpe?g|png|webp|heic|heif)$/i;

/** A plain file name in /fixtures (no folders, no dot segments, image extensions only). */
export function isFixtureName(name: string): boolean {
  return FIXTURE_NAME.test(name) && !name.includes("..");
}

const TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

export function fixtureType(name: string): string {
  return TYPES[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";
}
