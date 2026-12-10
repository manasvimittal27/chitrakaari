import { describe, expect, it } from "vitest";

import {
  EnvValidationError,
  SECRET_ENV_NAMES,
  clientEnvSchema,
  parseEnv,
  serverEnvSchema,
} from "@/lib/env/schema";

const valid = {
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_test_key_123456",
  SUPABASE_SERVICE_ROLE_KEY: "service_role_test_key_1234567890",
  CRON_SECRET: "x".repeat(32),
};

describe("env schema", () => {
  it("accepts a minimal valid server env and applies defaults", () => {
    const env = parseEnv(serverEnvSchema, valid, "test");
    expect(env.REKHA_FALLBACK_ENABLED).toBe(false);
    expect(env.RAZORPAY_KEY_ID).toBeUndefined();
  });

  it("treats empty strings as unset", () => {
    const env = parseEnv(serverEnvSchema, { ...valid, SENTRY_DSN: "", RAZORPAY_KEY_ID: "" }, "t");
    expect(env.SENTRY_DSN).toBeUndefined();
    expect(env.RAZORPAY_KEY_ID).toBeUndefined();
  });

  it("parses the Rekha fallback flag", () => {
    expect(
      parseEnv(serverEnvSchema, { ...valid, REKHA_FALLBACK_ENABLED: "true" }, "t")
        .REKHA_FALLBACK_ENABLED,
    ).toBe(true);
    expect(() =>
      parseEnv(serverEnvSchema, { ...valid, REKHA_FALLBACK_ENABLED: "yes" }, "t"),
    ).toThrow(EnvValidationError);
  });

  it("fails fast with every missing variable named", () => {
    try {
      parseEnv(serverEnvSchema, {}, "server");
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EnvValidationError);
      const msg = (e as Error).message;
      for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "CRON_SECRET"]) {
        expect(msg).toContain(k);
      }
    }
  });

  it("rejects a short CRON_SECRET", () => {
    expect(() => parseEnv(serverEnvSchema, { ...valid, CRON_SECRET: "short" }, "t")).toThrow(
      /CRON_SECRET/,
    );
  });

  it("never lets a secret into the client schema", () => {
    const clientKeys = Object.keys(clientEnvSchema.shape);
    for (const secret of SECRET_ENV_NAMES) expect(clientKeys).not.toContain(secret);
    for (const k of clientKeys) expect(k.startsWith("NEXT_PUBLIC_")).toBe(true);
  });
});
