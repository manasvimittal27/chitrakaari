import { describe, expect, it } from "vitest";

import type { IntakeAnalysis } from "@/lib/rekha/intake/protocol";
import { fromStored, newIntake, toStored } from "@/lib/rekha/intake/store";

describe("intake store serialisation", () => {
  it("stores the photo as bytes and restores an identical Blob", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const rec = newIntake("00000000-0000-4000-8000-000000000000");
    rec.analysis = { image: new Blob([bytes], { type: "image/jpeg" }) } as IntakeAnalysis;

    const stored = await toStored(rec);
    expect(stored.analysis?.image).not.toBeInstanceOf(Blob);

    const back = fromStored(stored);
    expect(back.analysis?.image).toBeInstanceOf(Blob);
    expect(back.analysis?.image.type).toBe("image/jpeg");
    expect(new Uint8Array(await back.analysis!.image.arrayBuffer())).toEqual(bytes);
  });

  it("still loads records saved with a Blob", () => {
    const rec = newIntake("00000000-0000-4000-8000-000000000001");
    const image = new Blob([new Uint8Array([1])], { type: "image/jpeg" });
    rec.analysis = { image } as IntakeAnalysis;
    expect(fromStored(rec).analysis?.image).toBe(image);
  });

  it("passes records without a photo through", async () => {
    const rec = newIntake("00000000-0000-4000-8000-000000000002");
    expect(fromStored(await toStored(rec))).toEqual(rec);
  });
});
