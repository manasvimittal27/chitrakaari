export declare const SECRET_NAMES: readonly string[];
export type Needle = { label: string; value: string };
export declare function buildNeedles(env?: Record<string, string | undefined>): Needle[];
export declare function scanDirectory(
  dir: string,
  needles: Needle[],
): Promise<{ file: string; label: string }[]>;
