import type { Metadata } from "next";

import { LegalPage, TodoLegal } from "@/components/site/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="TODO-LEGAL">
      <section>
        <h2>Your photo never leaves your phone</h2>
        <p>
          The photo you choose is processed only on your device. We never upload or store it. We
          keep only basic metadata (such as image size) and the outline and painting you create.
        </p>
      </section>
      <section>
        <h2>What we collect</h2>
        <TodoLegal>
          Data inventory: account identifiers, artwork files, gift messages and voice notes, payment
          references, analytics events, consent records.
        </TodoLegal>
      </section>
      <section>
        <h2>How we use it and who we share it with</h2>
        <TodoLegal>
          Purposes, processors (Supabase, Vercel, Razorpay, PostHog, Sentry), data location (India).
        </TodoLegal>
      </section>
      <section>
        <h2>Retention and your rights</h2>
        <TodoLegal>
          Retention periods (unsent drafts are deleted after 30 days), DPDP Act 2023 rights, how to
          request deletion.
        </TodoLegal>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Grievances and requests:{" "}
          <a className="underline" href={`mailto:${SITE.contactEmail}`}>
            {SITE.contactEmail}
          </a>
        </p>
      </section>
    </LegalPage>
  );
}
