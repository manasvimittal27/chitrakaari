import "server-only";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { isFixtureName } from "./gate";

const DIR = path.join(process.cwd(), "fixtures");

/** Photo file names in /fixtures, sorted. A missing folder is an empty list. */
export async function listFixtures(): Promise<string[]> {
  const names = await readdir(DIR).catch(() => [] as string[]);
  return names.filter(isFixtureName).sort();
}

export async function readFixture(name: string): Promise<Buffer | null> {
  if (!isFixtureName(name)) return null;
  const all = await listFixtures();
  if (!all.includes(name)) return null;
  return readFile(path.join(DIR, name)).catch(() => null);
}
