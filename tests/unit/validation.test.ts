import { describe, expect, it } from "vitest";

import { safeRedirectPath, shareSlugSchema } from "@/lib/validation/common";

describe("safeRedirectPath", () => {
  it.each([
    ["/my-gifts", "/my-gifts"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    [null, "/"],
  ])("%s -> %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });
});

describe("shareSlugSchema", () => {
  it("accepts url-safe slugs and rejects short or unsafe ones", () => {
    expect(shareSlugSchema.safeParse("Ab3_x-91kLm2").success).toBe(true);
    expect(shareSlugSchema.safeParse("short").success).toBe(false);
    expect(shareSlugSchema.safeParse("has space in it").success).toBe(false);
  });
});
