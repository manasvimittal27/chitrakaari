import type { Metadata } from "next";
import { Suspense } from "react";

import { messages } from "@/messages/en";

import { CreateFlow } from "./_components/create-flow";
import { StepSkeleton } from "./_components/step-skeleton";

export const metadata: Metadata = { title: messages.create.title };

export default function CreatePage() {
  return (
    <section className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-6 pb-10">
      <Suspense fallback={<StepSkeleton />}>
        <CreateFlow />
      </Suspense>
    </section>
  );
}
