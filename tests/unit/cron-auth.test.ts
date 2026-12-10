import { describe, expect, it } from "vitest";

import { isAuthorizedCronRequest } from "@/lib/cron/auth";

const SECRET = "s".repeat(64);

describe("isAuthorizedCronRequest", () => {
  it("accepts the exact bearer token", () => {
    expect(isAuthorizedCronRequest(`Bearer ${SECRET}`, SECRET)).toBe(true);
  });

  it.each([null, "", SECRET, `Bearer ${SECRET}x`, `bearer ${SECRET}`, "Bearer wrong"])(
    "rejects %s",
    (header) => {
      expect(isAuthorizedCronRequest(header, SECRET)).toBe(false);
    },
  );

  it("rejects everything when no secret is configured", () => {
    expect(isAuthorizedCronRequest("Bearer ", "")).toBe(false);
  });
});
