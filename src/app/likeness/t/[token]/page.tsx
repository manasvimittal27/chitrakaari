import type { Metadata } from "next";
import { Suspense } from "react";

import { LikenessTest } from "@/components/likeness/likeness-test";
import { messages } from "@/messages/en";

export const metadata: Metadata = {
  title: messages.likeness.title,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Public likeness question. No sign-in, no analytics. */
export default function LikenessTestPage({ params }: PageProps<"/likeness/t/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-6">
      <Suspense fallback={<p className="text-muted-foreground">{messages.likeness.loading}</p>}>
        <Test params={params} />
      </Suspense>
    </main>
  );
}

async function Test({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <LikenessTest token={token} />;
}
