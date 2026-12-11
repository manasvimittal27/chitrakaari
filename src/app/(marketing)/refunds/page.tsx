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
        <p>
          If your gift link does not open for the person you sent it to, we refund the full ₹
          {SITE.pricePerPortraitInr} to your original payment method. Write to us with your gift id
          (shown on the payment page and in My gifts) and we will check the link and start the
          refund. Razorpay usually returns the money within 5–7 working days.
        </p>
        <p>
          If you were charged twice for the same gift, the extra payment is refunded automatically.
        </p>
        <TodoLegal>Final legal wording and any other eligibility cases.</TodoLegal>
      </section>
      <section>
        <h2>Withdrawing a gift</h2>
        <p>
          You can withdraw a gift you sent from My gifts. The link then shows “This gift was
          withdrawn”. Withdrawing a gift that opened normally does not refund the payment.
        </p>
      </section>
      <section>
        <h2>Contact</h2>
        <p>
          Email{" "}
          <a className="underline" href={`mailto:${SITE.contactEmail}`}>
            {SITE.contactEmail}
          </a>{" "}
          with your gift id or gift link.
        </p>
      </section>
    </LegalPage>
  );
}
