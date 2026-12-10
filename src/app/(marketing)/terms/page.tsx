import type { Metadata } from "next";

import { LegalPage, TodoLegal } from "@/components/site/legal-page";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="TODO-LEGAL">
      <section>
        <h2>1. Who we are</h2>
        <TodoLegal>
          Legal entity name, registered address, GSTIN (if applicable) and grievance officer.
        </TodoLegal>
      </section>
      <section>
        <h2>2. The service</h2>
        <p>
          {SITE.name} lets you create a folk-art portrait from a photo on your own device, paint it,
          and send it as a digital gift for a fixed price of ₹{SITE.pricePerPortraitInr} per
          portrait.
        </p>
        <TodoLegal>
          Full description of the service, eligibility (18+), and account terms.
        </TodoLegal>
      </section>
      <section>
        <h2>3. Your content and photos</h2>
        <TodoLegal>
          User warrants they have permission to use the photo; licence granted to host the finished
          artwork and gift; prohibited content.
        </TodoLegal>
      </section>
      <section>
        <h2>4. Payments</h2>
        <TodoLegal>Pricing, taxes, payment processor (Razorpay), failed payments.</TodoLegal>
      </section>
      <section>
        <h2>5. Liability, termination and governing law</h2>
        <TodoLegal>
          Limitation of liability, termination, governing law and jurisdiction (India).
        </TodoLegal>
      </section>
    </LegalPage>
  );
}
