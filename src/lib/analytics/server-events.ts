import "server-only";

import { z } from "zod";

import type { Json } from "@/lib/supabase/database.types";
import type { AdminClient } from "@/lib/supabase/admin";

const eventSchema = z.object({
  name: z.string().regex(/^[a-z0-9_.:-]{1,64}$/),
  userId: z.uuid().nullable().optional(),
  anonId: z.string().max(128).nullable().optional(),
  props: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

export type ServerEvent = z.infer<typeof eventSchema>;

/**
 * Server-side analytics mirror (public.events). Used for business events that must not
 * depend on the browser (e.g. payment captured). Never throws: analytics must not break a request.
 */
export async function recordEvent(admin: AdminClient, event: ServerEvent): Promise<void> {
  const parsed = eventSchema.safeParse(event);
  if (!parsed.success) {
    console.warn(JSON.stringify({ event: "analytics.invalid_event", name: event.name }));
    return;
  }
  const { name, userId, anonId, props } = parsed.data;
  const { error } = await admin.from("events").insert({
    name,
    user_id: userId ?? null,
    anon_id: anonId ?? null,
    props: (props ?? {}) as NonNullable<Json>,
  });
  if (error)
    console.warn(
      JSON.stringify({ event: "analytics.insert_failed", name, message: error.message }),
    );
}
