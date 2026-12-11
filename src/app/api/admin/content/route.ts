import { connection } from "next/server";
import { z } from "zod";

import { saveDraft } from "@/lib/kits/admin";
import { requireAdmin } from "@/lib/likeness/guard";

/**
 * Save a kit or persona draft (multipart: kind, slug, json, files[]). A route handler rather
 * than a Server Action because asset uploads exceed the 16 KB Server Action cap. Admins only.
 */
const Fields = z.object({
  kind: z.enum(["kit", "persona"]),
  slug: z.string().regex(/^[a-z0-9-]{2,40}$/),
  json: z.string().min(2).max(60_000),
});
const MAX_FILES = 40;

export async function POST(req: Request) {
  await connection();
  const admin = await requireAdmin();
  if (!admin) return Response.json({ ok: false, errors: ["forbidden"] }, { status: 403 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 8 * 1024 * 1024)
    return Response.json({ ok: false, errors: ["too large"] }, { status: 413 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ ok: false, errors: ["bad form"] }, { status: 400 });
  }
  const fields = Fields.safeParse({
    kind: form.get("kind"),
    slug: form.get("slug"),
    json: form.get("json"),
  });
  if (!fields.success)
    return Response.json({ ok: false, errors: ["invalid fields"] }, { status: 400 });
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length > MAX_FILES)
    return Response.json({ ok: false, errors: ["too many files"] }, { status: 400 });
  const res = await saveDraft(
    admin.id,
    fields.data.kind,
    fields.data.slug,
    fields.data.json,
    files,
  );
  return Response.json(res, { status: res.ok ? 200 : 422 });
}
