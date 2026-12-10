import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { SECRET_ENV_NAMES } from "@/lib/env/schema";

import { SECRET_NAMES, buildNeedles, scanDirectory } from "../../scripts/check-client-secrets.mjs";

async function fixture(files: Record<string, string>) {
  const dir = await mkdtemp(path.join(tmpdir(), "secrets-"));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await writeFile(path.join(dir, name), content);
  }
  return dir;
}

describe("client secret scan", () => {
  it("covers exactly the secret env names declared in the env schema", () => {
    expect([...SECRET_NAMES].sort()).toEqual([...SECRET_ENV_NAMES].sort());
  });

  it("passes a clean bundle", async () => {
    const dir = await fixture({ "chunks/app.js": 'console.log("NEXT_PUBLIC_SUPABASE_URL")' });
    expect(await scanDirectory(dir, buildNeedles({}))).toEqual([]);
  });

  it("flags a leaked secret name", async () => {
    const dir = await fixture({
      "chunks/bad.js": "const k = process.env.SUPABASE_SERVICE_ROLE_KEY;",
    });
    const findings = await scanDirectory(dir, buildNeedles({}));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.label).toBe("SUPABASE_SERVICE_ROLE_KEY");
  });

  it("flags a leaked secret value when the env var is set", async () => {
    const secret = "super-secret-value-123456";
    const dir = await fixture({ "chunks/inlined.js": `fetch("/x",{headers:{a:"${secret}"}})` });
    const findings = await scanDirectory(dir, buildNeedles({ CRON_SECRET: secret }));
    expect(findings.map((f) => f.label)).toEqual(["value of CRON_SECRET"]);
  });
});
