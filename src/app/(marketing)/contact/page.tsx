import { Mail } from "lucide-react";
import type { Metadata } from "next";

import { LegalPage, TodoLegal } from "@/components/site/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Contact us" };

export default function ContactPage() {
  return (
    <LegalPage title="Contact us" updated="TODO-LEGAL">
      <section className="flex items-center gap-3">
        <Mail className="size-6 text-primary" aria-hidden="true" />
        <a
          className="text-lg font-medium underline underline-offset-4"
          href={`mailto:${SITE.contactEmail}`}
        >
          {SITE.contactEmail}
        </a>
      </section>
      <p>We usually reply within two working days.</p>
      <TodoLegal>
        Registered business address, phone number and grievance officer name (required by Razorpay).
      </TodoLegal>
    </LegalPage>
  );
}
