import { describe, expect, it, vi } from "vitest";

import {
  cleanupStaleDrafts,
  objectPathsFor,
  retentionCutoff,
  type Bucket,
  type CleanupStore,
  type StaleArtwork,
} from "@/lib/cleanup/drafts";

const NOW = new Date("2026-12-10T00:00:00Z");
const U = "11111111-1111-1111-1111-111111111111";

function artwork(id: string, overrides: Partial<StaleArtwork> = {}): StaleArtwork {
  return {
    id,
    user_id: U,
    outline_path: `${U}/${id}/outline.svg`,
    regions_path: `${U}/${id}/regions.json`,
    stroke_log_path: `${U}/${id}/strokes.json`,
    preview_path: null,
    final_path: null,
    ...overrides,
  };
}

/** In-memory fake that behaves like the DB functions: deleted rows disappear. */
function fakeStore(rows: StaleArtwork[], opts: { failRemoveFor?: string } = {}) {
  const live = new Map(rows.map((r) => [r.id, r]));
  const calls: string[] = [];
  const store: CleanupStore = {
    findStale: vi.fn(async (_cutoff: Date, limit: number) => [...live.values()].slice(0, limit)),
    listArtworkFolder: vi.fn(async (bucket: Bucket, userId: string, artworkId: string) =>
      bucket === "artworks"
        ? [`${userId}/${artworkId}/strokes.json`, `${userId}/${artworkId}/extra.png`]
        : [],
    ),
    removeObjects: vi.fn(async (bucket: Bucket, paths: string[]) => {
      calls.push(`remove:${bucket}`);
      if (opts.failRemoveFor && paths.some((p) => p.includes(opts.failRemoveFor!))) {
        throw new Error("storage unavailable");
      }
    }),
    deleteArtworks: vi.fn(async (ids: string[]) => {
      calls.push("delete");
      return ids.filter((id) => live.delete(id));
    }),
  };
  return { store, calls, live };
}

describe("retentionCutoff", () => {
  it("is 30 days before now", () => {
    expect(retentionCutoff(NOW).toISOString()).toBe("2026-11-10T00:00:00.000Z");
  });
});

describe("objectPathsFor", () => {
  it("maps columns to buckets and drops paths outside the owner's prefix", () => {
    const paths = objectPathsFor(artwork("a1", { final_path: "someone-else/a1/final.png" }));
    expect(paths.outlines).toEqual([`${U}/a1/outline.svg`, `${U}/a1/regions.json`]);
    expect(paths.artworks).toEqual([`${U}/a1/strokes.json`]);
  });
});

describe("cleanupStaleDrafts", () => {
  it("removes storage objects before deleting rows", async () => {
    const { store, calls } = fakeStore([artwork("a1")]);
    const result = await cleanupStaleDrafts(store, { now: NOW });

    expect(calls).toEqual(["remove:outlines", "remove:artworks", "delete"]);
    expect(store.removeObjects).toHaveBeenCalledWith("artworks", [
      `${U}/a1/strokes.json`,
      `${U}/a1/extra.png`,
    ]);
    expect(result).toMatchObject({ scanned: 1, deleted: 1, objectsRemoved: 4, failed: [] });
    expect(store.deleteArtworks).toHaveBeenCalledWith(["a1"], retentionCutoff(NOW));
  });

  it("is idempotent: a second run does nothing", async () => {
    const { store } = fakeStore([artwork("a1"), artwork("a2")]);
    await cleanupStaleDrafts(store, { now: NOW });
    const second = await cleanupStaleDrafts(store, { now: NOW });
    expect(second).toMatchObject({ scanned: 0, deleted: 0, objectsRemoved: 0 });
  });

  it("keeps the row when its storage removal fails, so the next run retries", async () => {
    const { store, live } = fakeStore([artwork("a1"), artwork("a2")], { failRemoveFor: "/a2/" });
    const result = await cleanupStaleDrafts(store, { now: NOW });

    expect(result.deleted).toBe(1);
    expect(result.failed).toEqual([{ artworkId: "a2", reason: "storage unavailable" }]);
    expect([...live.keys()]).toEqual(["a2"]);
  });

  it("respects the batch size", async () => {
    const { store } = fakeStore([artwork("a1"), artwork("a2"), artwork("a3")]);
    const result = await cleanupStaleDrafts(store, { now: NOW, batchSize: 2 });
    expect(result.scanned).toBe(2);
  });

  it("does not call delete when nothing is stale", async () => {
    const { store } = fakeStore([]);
    await cleanupStaleDrafts(store, { now: NOW });
    expect(store.deleteArtworks).not.toHaveBeenCalled();
  });
});
