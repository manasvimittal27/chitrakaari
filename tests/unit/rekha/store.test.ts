import { describe, expect, it } from "vitest";

import { fromRecord, toRecord, type StoredOutline } from "@/lib/rekha/store";

const outline = (linePng: Blob): StoredOutline => ({
  artworkId: "a",
  svg: "<svg/>",
  linePng,
  regionsRle: new Uint8Array([1, 2]),
  regionsJson: { version: 1 } as unknown as StoredOutline["regionsJson"],
  options: {} as StoredOutline["options"],
  engineVersion: "v",
  acceptedAt: 1,
  uploaded: false,
});

describe("rekha outline store records", () => {
  it("stores the line PNG as bytes, never as a Blob (WebKit IndexedDB)", async () => {
    const rec = await toRecord(
      outline(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })),
    );
    expect(rec.linePng).not.toBeInstanceOf(Blob);
    expect(rec.linePng).toMatchObject({ type: "image/png" });
    const back = fromRecord(rec);
    expect(back.linePng).toBeInstanceOf(Blob);
    expect(back.linePng.type).toBe("image/png");
    expect([...new Uint8Array(await back.linePng.arrayBuffer())]).toEqual([137, 80, 78, 71]);
  });

  it("still loads records written with a Blob by older builds", () => {
    const blob = new Blob(["x"], { type: "image/png" });
    expect(fromRecord(outline(blob)).linePng).toBe(blob);
  });
});
