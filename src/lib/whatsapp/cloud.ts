import "server-only";

import { serverEnv } from "@/lib/env/server";
import type { AdminClient } from "@/lib/supabase/admin";

/**
 * WhatsApp Cloud API: SENDER notifications only (receipt, "your gift was opened"), utility
 * templates, and only for senders with a `whatsapp_optin` consent. The business NEVER messages a
 * recipient. Stub: off by default (WHATSAPP_CLOUD_ENABLED=false). We do not collect a sender phone
 * number yet, so even when enabled this only logs until a later phase adds an opt-in number.
 */
export type SenderNotification = "payment_receipt" | "gift_opened";

export interface WhatsAppCloudSender {
  notifySender(input: { userId: string; kind: SenderNotification }): Promise<"sent" | "skipped">;
}

export function createWhatsAppCloudSender(admin: AdminClient): WhatsAppCloudSender {
  return {
    async notifySender({ userId, kind }) {
      if (!serverEnv.WHATSAPP_CLOUD_ENABLED) return "skipped";
      const { data } = await admin
        .from("consents")
        .select("id")
        .eq("user_id", userId)
        .eq("kind", "whatsapp_optin")
        .is("revoked_at", null)
        .limit(1)
        .maybeSingle();
      if (!data) return "skipped";
      // TODO(phase 6): template send via graph.facebook.com once a sender phone + template exist.
      console.info(JSON.stringify({ event: "whatsapp_cloud.stub", kind }));
      return "skipped";
    },
  };
}
