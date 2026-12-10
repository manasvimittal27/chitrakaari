"use client";

import { useEffect, useState } from "react";

import { answerLikeness, type StartResult, startLikeness } from "@/app/likeness/t/[token]/actions";
import { messages } from "@/messages/en";

const t = messages.likeness;

export function LikenessTest({ token }: { token: string }) {
  const [state, setState] = useState<StartResult | null>(null);
  const [done, setDone] = useState<"thanks" | "error" | "limited" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void startLikeness(token).then((r) => live && setState(r));
    return () => {
      live = false;
    };
  }, [token]);

  if (!state) return <p className="text-muted-foreground">{t.loading}</p>;
  if (!state.ok)
    return (
      <p role="alert">
        {state.error === "limited"
          ? t.limited
          : state.error === "failed"
            ? t.failed
            : t.unavailable}
      </p>
    );
  if (state.answered) return <p>{t.already}</p>;
  if (done === "thanks") return <p role="status">{t.thanks}</p>;

  async function choose(index: number) {
    setBusy(true);
    const r = await answerLikeness({ token, index });
    setBusy(false);
    setDone(r.ok ? "thanks" : r.error === "limited" ? "limited" : "error");
  }

  return (
    <>
      <h1 className="font-display text-2xl">{t.question(state.prompt)}</h1>
      <p className="text-muted-foreground">{t.hint}</p>
      <div className="grid grid-cols-2 gap-3" data-testid="likeness-choices">
        {state.images.map((src, i) => (
          <button
            key={i}
            type="button"
            disabled={busy}
            onClick={() => void choose(i)}
            aria-label={t.choice(i + 1)}
            className="overflow-hidden rounded-xl border bg-[#FBF7EF] outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG data URL from the server */}
            <img src={src} alt="" className="aspect-[4/5] w-full" />
          </button>
        ))}
      </div>
      {done && (
        <p role="alert" className="text-destructive">
          {done === "limited" ? t.limited : t.failed}
        </p>
      )}
    </>
  );
}
