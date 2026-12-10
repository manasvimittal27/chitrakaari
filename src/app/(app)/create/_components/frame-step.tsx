"use client";

import { Minus, Plus, Scan } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { clampCrop, type CropRect } from "@/lib/rekha/intake/image";
import type { IntakeAnalysis } from "@/lib/rekha/intake/protocol";
import { messages } from "@/messages/en";

const t = messages.create.frame;
const ZOOM_STEP = 1.25;

/** Zoom a crop around a point given in crop-relative coordinates (0..1). */
function zoomCrop(crop: CropRect, factor: number, fx = 0.5, fy = 0.5): CropRect {
  const w = crop.w / factor;
  const h = crop.h / factor;
  return { x: crop.x + (crop.w - w) * fx, y: crop.y + (crop.h - h) * fy, w, h };
}

/**
 * 4:5 portrait framing with drag, pinch, wheel and +/- buttons. The crop is kept in normalized
 * image coordinates; only pointer-up commits it to storage.
 */
export function FrameStep({
  analysis,
  crop: savedCrop,
  name,
  onBack,
  onChange,
  onDone,
}: {
  analysis: IntakeAnalysis;
  crop: CropRect;
  name: string;
  onBack: () => void;
  onChange: (crop: CropRect) => void;
  onDone: () => void;
}) {
  const { width: W, height: H } = analysis;
  const viewport = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [crop, setCrop] = useState(() => clampCrop(savedCrop, W, H));
  const cropRef = useRef(crop);
  const url = useMemo(() => URL.createObjectURL(analysis.image), [analysis.image]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const apply = (next: CropRect, commit = false) => {
    const c = clampCrop(next, W, H);
    cropRef.current = c;
    setCrop(c);
    if (commit) onChange(c);
  };

  const viewportSize = () => {
    const r = viewport.current?.getBoundingClientRect();
    return { w: r?.width ?? 1, h: r?.height ?? 1, left: r?.left ?? 0, top: r?.top ?? 0 };
  };

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function onPointerMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const v = viewportSize();
    const c = cropRef.current;
    if (pointers.current.size === 1) {
      const dx = ((e.clientX - prev.x) / v.w) * c.w;
      const dy = ((e.clientY - prev.y) / v.h) * c.h;
      apply({ ...c, x: c.x - dx, y: c.y - dy });
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.entries()];
      const other = a![0] === e.pointerId ? b![1] : a![1];
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 0) {
        const fx = ((e.clientX + other.x) / 2 - v.left) / v.w;
        const fy = ((e.clientY + other.y) / 2 - v.top) / v.h;
        apply(zoomCrop(c, after / before, fx, fy));
      }
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) onChange(cropRef.current);
  }

  function onWheel(e: React.WheelEvent) {
    const v = viewportSize();
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
    apply(
      zoomCrop(cropRef.current, factor, (e.clientX - v.left) / v.w, (e.clientY - v.top) / v.h),
      true,
    );
  }

  // Image placement so that the crop rect fills the 4:5 viewport exactly.
  const imgStyle: React.CSSProperties = {
    width: `${100 / crop.w}%`,
    height: `${100 / crop.h}%`,
    left: `${(-crop.x / crop.w) * 100}%`,
    top: `${(-crop.y / crop.h) * 100}%`,
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl leading-tight">{t.heading}</h1>
        <p className="text-muted-foreground">{t.lead}</p>
      </div>

      <div
        ref={viewport}
        data-testid="crop-viewport"
        className="relative aspect-[4/5] w-full cursor-grab touch-none overflow-hidden rounded-2xl bg-muted select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- local object URL, never uploaded */}
        <img
          src={url}
          alt={t.previewAlt(name)}
          decoding="async"
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={imgStyle}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-[12%_18%_22%] rounded-[50%] border-2 border-dashed border-white/70"
        />
      </div>

      <div className="flex items-center justify-center gap-3">
        <Button
          variant="outline"
          size="icon"
          aria-label={t.zoomOut}
          onClick={() => apply(zoomCrop(cropRef.current, 1 / ZOOM_STEP), true)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={t.zoomIn}
          onClick={() => apply(zoomCrop(cropRef.current, ZOOM_STEP), true)}
        >
          <Plus aria-hidden="true" />
        </Button>
        <Button variant="outline" onClick={() => apply(analysis.suggestedCrop, true)}>
          <Scan aria-hidden="true" />
          {t.reset}
        </Button>
      </div>

      <Button size="lg" className="w-full" onClick={onDone}>
        {messages.create.continue}
      </Button>
      <Button variant="ghost" className="self-start" onClick={onBack}>
        {messages.create.back}
      </Button>
    </div>
  );
}
