"use client";

import { Check, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { LabelledSlider } from "@/components/outline/labelled-slider";
import { intToHex } from "@/lib/canvas/log/types";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

import { hslToInt, intToHsl } from "./color";
import type { ToolSettings } from "./controller";

const t = messages.studio;

function Swatch({
  color,
  name,
  selected,
  onPick,
}: {
  color: number;
  name: string;
  selected: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-label={name}
      aria-pressed={selected}
      className={cn(
        "relative size-11 rounded-full border border-black/15 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
        selected && "ring-2 ring-foreground ring-offset-2",
      )}
      style={{ backgroundColor: intToHex(color) }}
    >
      {selected && (
        <Check
          className="absolute inset-0 m-auto size-5 text-white mix-blend-difference"
          aria-hidden
        />
      )}
    </button>
  );
}

/** Bottom sheet with the kit palette, recent colours, a custom HSL mixer and brush presets. */
export function SuppliesSheet({
  open,
  onOpenChange,
  kit,
  settings,
  recent,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kit: StyleKit;
  settings: ToolSettings;
  recent: number[];
  onChange: (patch: Partial<ToolSettings>) => void;
}) {
  const hsl = intToHsl(settings.color);
  const setHsl = (p: Partial<typeof hsl>) => onChange({ color: hslToInt({ ...hsl, ...p }) });
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col gap-5 overflow-y-auto rounded-t-2xl bg-background p-5 pb-8 shadow-xl outline-none"
          data-testid="supplies-sheet"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <Dialog.Title className="font-display text-2xl">{t.suppliesTitle}</Dialog.Title>
              <Dialog.Description className="text-muted-foreground">
                {t.suppliesDescription}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="flex size-11 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
              aria-label={t.close}
            >
              <X aria-hidden />
            </Dialog.Close>
          </div>

          <section aria-labelledby="sp-palette" className="flex flex-col gap-2">
            <h3 id="sp-palette" className="font-medium">
              {t.palette}
            </h3>
            <div className="flex flex-wrap gap-2">
              {kit.palette.map((p) => {
                const c = parseInt(p.hex.slice(1), 16);
                return (
                  <Swatch
                    key={p.hex}
                    color={c}
                    name={p.name}
                    selected={c === settings.color}
                    onPick={() => onChange({ color: c })}
                  />
                );
              })}
            </div>
          </section>

          {recent.length > 0 && (
            <section aria-labelledby="sp-recent" className="flex flex-col gap-2">
              <h3 id="sp-recent" className="font-medium">
                {t.recent}
              </h3>
              <div className="flex flex-wrap gap-2">
                {recent.map((c) => (
                  <Swatch
                    key={c}
                    color={c}
                    name={intToHex(c)}
                    selected={c === settings.color}
                    onPick={() => onChange({ color: c })}
                  />
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="sp-custom" className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              <h3 id="sp-custom" className="font-medium">
                {t.custom}
              </h3>
              <span
                className="size-8 rounded-full border border-black/15"
                style={{ backgroundColor: intToHex(settings.color) }}
                aria-hidden
              />
            </div>
            <LabelledSlider
              label={t.hue}
              value={hsl.h}
              min={0}
              max={359}
              step={1}
              valueText={`${hsl.h}°`}
              onChange={(h) => setHsl({ h })}
            />
            <LabelledSlider
              label={t.saturation}
              value={hsl.s}
              min={0}
              max={100}
              step={1}
              valueText={`${hsl.s}%`}
              onChange={(s) => setHsl({ s })}
            />
            <LabelledSlider
              label={t.lightness}
              value={hsl.l}
              min={0}
              max={100}
              step={1}
              valueText={`${hsl.l}%`}
              onChange={(l) => setHsl({ l })}
            />
          </section>

          <section aria-labelledby="sp-brushes" className="flex flex-col gap-2">
            <h3 id="sp-brushes" className="font-medium">
              {t.brushes}
            </h3>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="sp-brushes">
              {kit.brushes.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.brush === b.id}
                  onClick={() =>
                    onChange({
                      brush: b.id,
                      size: b.size,
                      soft: Math.round(b.softness * 100),
                      tool: settings.tool === "eraser" ? "eraser" : "brush",
                    })
                  }
                  className={cn(
                    "min-h-11 rounded-full border px-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                    settings.brush === b.id
                      ? "border-foreground bg-foreground text-background"
                      : "border-border",
                  )}
                >
                  {b.name}
                </button>
              ))}
            </div>
            <LabelledSlider
              label={t.size}
              value={settings.size}
              min={2}
              max={160}
              step={1}
              valueText={`${settings.size}`}
              onChange={(size) => onChange({ size })}
              testId="brush-size"
            />
            <LabelledSlider
              label={t.softness}
              value={settings.soft}
              min={0}
              max={100}
              step={1}
              valueText={`${settings.soft}%`}
              onChange={(soft) => onChange({ soft })}
            />
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={settings.stayInside}
                onChange={(e) => onChange({ stayInside: e.currentTarget.checked })}
                aria-describedby="sp-stay-hint"
                data-testid="stay-inside"
              />
              <span>{t.stayInside}</span>
            </label>
            <p id="sp-stay-hint" className="-mt-2 text-sm text-muted-foreground">
              {t.stayInsideHint}
            </p>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
