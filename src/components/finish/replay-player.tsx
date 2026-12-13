"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { FromReplayWorker, ToReplayWorker } from "@/lib/canvas/worker/replay-protocol";
import { messages } from "@/messages/en";

const t = messages.finish;

/**
 * "Watch it come alive": the stroke log replayed in the gift time-lapse worker (the studio's own
 * renderer, 12 to 18 s), on the kit paper with the line art on top. Skipped with reduced motion.
 */
export function ReplayPlayer({
  strokeLogGz,
  regionsPng,
  lineUrl,
  paper,
  onDone,
}: {
  strokeLogGz: ArrayBuffer;
  regionsPng: Blob;
  lineUrl: string;
  paper: string;
  onDone: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const worker = useRef<Worker | null>(null);
  const [progress, setProgress] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = host.current;
    if (reduce || !el || typeof Worker === "undefined") {
      done.current();
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 2048;
    canvas.height = 2560;
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    el.prepend(canvas);
    const w = new Worker(new URL("../../lib/canvas/worker/replay.worker.ts", import.meta.url), {
      name: "finish-replay",
    });
    worker.current = w;
    const offscreen =
      typeof canvas.transferControlToOffscreen === "function"
        ? canvas.transferControlToOffscreen()
        : null;
    const g2d = offscreen ? null : canvas.getContext("2d");
    let finished = false;
    const finish = (delay: number) => {
      if (finished) return;
      finished = true;
      setTimeout(() => done.current(), delay);
    };
    w.onmessage = (e: MessageEvent<FromReplayWorker>) => {
      const m = e.data;
      if (m.type === "loaded") w.postMessage({ type: "play" } satisfies ToReplayWorker);
      else if (m.type === "progress") setProgress(m.total ? m.index / m.total : 0);
      else if (m.type === "pixels" && g2d)
        g2d.putImageData(
          new ImageData(m.data as Uint8ClampedArray<ArrayBuffer>, m.rect[2], m.rect[3]),
          m.rect[0],
          m.rect[1],
        );
      else if (m.type === "done") {
        setProgress(1);
        finish(m.skipped ? 0 : 900);
      } else if (m.type === "error") finish(0);
    };
    w.onerror = () => finish(0);
    const log = strokeLogGz.slice(0);
    const msg: ToReplayWorker = { type: "load", strokeLogGz: log, regionsPng, canvas: offscreen };
    w.postMessage(msg, offscreen ? [log, offscreen] : [log]);
    return () => {
      w.terminate();
      canvas.remove();
    };
  }, [strokeLogGz, regionsPng]);

  return (
    <section className="flex w-full flex-col items-center gap-3" aria-label={t.replaying}>
      <div
        ref={host}
        className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border shadow-md"
        style={{ background: paper }}
        data-testid="replay"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- on-device blob URL */}
        <img src={lineUrl} alt="" className="pointer-events-none absolute inset-0 size-full" />
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className="h-full bg-primary transition-[width] duration-300"
          style={{ width: `${Math.round(progress * 100)}%` }}
        />
      </div>
      <Button
        variant="ghost"
        className="min-h-11"
        onClick={() => {
          if (worker.current) worker.current.postMessage({ type: "skip" } satisfies ToReplayWorker);
          else onDone();
        }}
      >
        {t.skip}
      </Button>
    </section>
  );
}
