import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { TuningLab } from "@/components/lab/tuning-lab";
import { labEnabled } from "@/lib/lab/gate";

export const metadata: Metadata = {
  title: "Tuning lab",
  robots: { index: false, follow: false },
};

/** Dev-only: a 404 unless `next dev` or LAB_ENABLED=1 (checked at request time). */
async function Gate() {
  await connection();
  if (!labEnabled()) notFound();
  return <TuningLab />;
}

export default function LabPage() {
  return (
    <main className="mx-auto max-w-screen-2xl p-4">
      <h1 className="mb-1 text-2xl font-semibold">Tuning lab</h1>
      <p className="mb-4 text-sm text-muted-foreground">
        Photos from /fixtures, processed on this machine only. Move the sliders, then copy the
        settings into kit.json and persona.json.
      </p>
      <Suspense fallback={<p>Loading…</p>}>
        <Gate />
      </Suspense>
    </main>
  );
}
