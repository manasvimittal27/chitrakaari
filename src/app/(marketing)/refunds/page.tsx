import type { Metadata } from "next";

import { LegalPage, TodoLegal } from "@/components/site/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Refund and Cancellation Policy" };

export default function RefundsPage() {
  return (
    <LegalPage title="Refund and Cancellation Policy" updated="TODO-LEGAL">
      <section>
        <h2>What you pay for</h2>
        <p>
          Each portrait costs ₹{SITE.pricePerPortraitInr} to send as a gift. Painting is free; you
          are only charged when you send.
        </p>
      </section>
      <section>
        <h2>Refunds</h2>
        <TodoLegal>
          Eligibility (e.g. payment captured but gift link not delivered), how to request, timeline
          (e.g. 5–7 working days to the original payment method).
        </TodoLegal>
      </section>
      <section>
        <h2>Cancellations</h2>
        <TodoLegal>Whether a sent gift can be revoked, and whether that affects refunds.</TodoLegal>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Email{" "}
          <a className="underline" href={`mailto:${SITE.contactEmail}`}>
            {SITE.contactEmail}
          </a>{" "}
          with your gift link and payment reference.
        </p>
      </section>
    </LegalPage>
  );
}
