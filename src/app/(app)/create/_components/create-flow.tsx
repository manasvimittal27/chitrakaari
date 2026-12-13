"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { trackEvent } from "@/lib/analytics/events";
import { rememberReply } from "@/lib/gifts/reply-store";
import { onlyStyle } from "@/lib/kits/offered";
import {
  clearCurrentIntake,
  type CreateStep,
  deleteIntake,
  type IntakeRecord,
  loadCurrentIntake,
  newIntake,
  saveIntake,
  sweepExpiredIntakes,
} from "@/lib/rekha/intake/store";
import { replyParamsSchema } from "@/lib/validation/gift";
import { messages } from "@/messages/en";

import { ConsentStep } from "./consent-step";
import { FrameStep } from "./frame-step";
import { PhotoStep } from "./photo-step";
import { StepSkeleton } from "./step-skeleton";
import { SubjectStep } from "./subject-step";

const t = messages.create;
const STEPS: CreateStep[] = ["subject", "photo", "frame", "consent"];

/**
 * crypto.randomUUID only exists on secure origins (https, localhost); getRandomValues works
 * everywhere, so phones testing over plain http on a local network still get a valid v4 UUID.
 */
function uuid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * The /create flow. All state lives on the device (IndexedDB) so a reload resumes where the
 * person left off; the server only sees the final metadata-only draft.
 */
export function CreateFlow() {
  const router = useRouter();
  // "Paint them back" from a gift page: /create?reply=<slug>&for=<name>.
  const searchParams = useSearchParams();
  const reply = useMemo(
    () =>
      replyParamsSchema.parse({
        reply: searchParams.get("reply") ?? undefined,
        for: searchParams.get("for") ?? undefined,
      }),
    [searchParams],
  );
  // From the landing buttons: /create?who=self|loved ("for" is taken by "Paint them back").
  const whoParam = searchParams.get("who");
  const who = whoParam === "self" || whoParam === "loved" ? whoParam : null;
  useEffect(() => {
    if (reply.reply) rememberReply(reply.reply);
  }, [reply.reply]);
  const [record, setRecord] = useState<IntakeRecord | null>(null);
  const recordRef = useRef<IntakeRecord | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let current: IntakeRecord | null = null;
      try {
        await sweepExpiredIntakes();
        current = await loadCurrentIntake();
      } catch {
        // Private mode or storage disabled: carry on in memory only.
      }
      if (current?.submitted) {
        // Finished earlier: start a fresh portrait rather than reopening a sent draft.
        current = null;
      }
      const next = current ?? newIntake(uuid());
      if (!current) trackEvent("create_started", {});
      if (!cancelled) {
        recordRef.current = next;
        setRecord(next);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const update = useCallback((patch: Partial<IntakeRecord>) => {
    const base = recordRef.current;
    if (!base) return;
    const next = { ...base, ...patch, updatedAt: Date.now() };
    recordRef.current = next;
    setRecord(next);
    saveIntake(next).catch(() => {
      // Storage full or unavailable: the flow still works for this session.
    });
  }, []);

  const goTo = useCallback((step: CreateStep) => update({ step }), [update]);

  const startOver = useCallback(async () => {
    const old = recordRef.current;
    if (old) await deleteIntake(old.artworkId).catch(() => {});
    await clearCurrentIntake().catch(() => {});
    const fresh = newIntake(uuid());
    recordRef.current = fresh;
    setRecord(fresh);
    trackEvent("create_started", {});
  }, []);

  if (!record) return <StepSkeleton />;

  const index = Math.max(0, STEPS.indexOf(record.step));
  const name = record.subject?.name ?? "";

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <p aria-live="polite">{t.stepOf(index + 1, STEPS.length)}</p>
        {index > 0 ? (
          <button
            type="button"
            onClick={() => void startOver()}
            className="-mr-3 min-h-11 rounded-full px-3 underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {t.startOver}
          </button>
        ) : null}
      </div>

      {record.step === "subject" ? (
        <SubjectStep
          initial={record.subject}
          suggestedName={reply.for ?? null}
          who={who}
          onDone={(subject) => update({ subject, step: "photo" })}
        />
      ) : null}

      {record.step === "photo" ? (
        <PhotoStep
          onBack={() => goTo("subject")}
          onAnalysed={(analysis) =>
            update({ analysis, crop: analysis.suggestedCrop, step: "frame" })
          }
        />
      ) : null}

      {record.step === "frame" && record.analysis ? (
        <FrameStep
          analysis={record.analysis}
          crop={record.crop ?? record.analysis.suggestedCrop}
          name={name}
          onBack={() => update({ step: "photo", analysis: null, crop: null })}
          onChange={(crop) => update({ crop })}
          onDone={() => goTo("consent")}
        />
      ) : null}

      {(record.step === "consent" || record.step === "submitted") && record.analysis ? (
        <ConsentStep
          record={record}
          onBack={() => goTo("frame")}
          onConsentChange={(consent) => update({ consent })}
          onSubmitted={(artworkId) => {
            update({ submitted: true, step: "submitted" });
            const only = onlyStyle();
            router.push(
              only ? `/outline/${artworkId}?style=${only}` : `/create/${artworkId}/style`,
            );
          }}
        />
      ) : null}

      {/* A step whose data was lost (e.g. storage cleared mid-flow) falls back to the photo step. */}
      {(record.step === "frame" || record.step === "consent") && !record.analysis ? (
        <PhotoStep
          onBack={() => goTo("subject")}
          onAnalysed={(analysis) =>
            update({ analysis, crop: analysis.suggestedCrop, step: "frame" })
          }
        />
      ) : null}
    </div>
  );
}
