"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createStudy } from "@/app/admin/likeness/actions";
import { Button } from "@/components/ui/button";
import { messages } from "@/messages/en";

const t = messages.admin.likeness;

export function NewStudyForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const r = await createStudy({ name });
        setBusy(false);
        setError(!r.ok);
        if (r.ok) router.push(`/admin/likeness/${r.id}`);
      }}
    >
      <label className="flex flex-1 flex-col gap-1">
        <span className="font-medium">{t.studyName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          maxLength={80}
          required
          className="h-11 rounded-lg border border-input px-3"
        />
      </label>
      <Button type="submit" disabled={busy}>
        {t.create}
      </Button>
      {error && (
        <p role="alert" className="w-full text-destructive">
          {t.failed}
        </p>
      )}
    </form>
  );
}
