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

/**
 * The colour drawer: the kit palette with names, recent colours, a custom HSL mixer, then the
 * kit's stamps and line patterns. Brushes and sizes live in "More".
 */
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
            <div className="grid grid-cols-4 gap-x-2 gap-y-3">
              {kit.palette.map((p) => {
                const c = parseInt(p.hex.slice(1), 16);
                return (
                  <div key={p.hex} className="flex flex-col items-center gap-1 text-center">
                    <Swatch
                      color={c}
                      name={p.name}
                      selected={c === settings.color}
                      onPick={() => onChange({ color: c })}
                    />
                    <span className="text-xs leading-tight" aria-hidden>
                      {p.name}
                    </span>
                  </div>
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

          {kit.enabledTools.includes("stamp") && kit.motifs.length > 0 && (
            <section aria-labelledby="sp-motifs" className="flex flex-col gap-2">
              <h3 id="sp-motifs" className="font-medium">
                {t.motifs}
              </h3>
              <p className="-mt-1 text-sm text-muted-foreground">{t.motifHint}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="sp-motifs">
                {kit.motifs.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.motifId === m.id}
                    aria-label={m.name}
                    data-testid={`motif-${m.id}`}
                    onClick={() =>
                      onChange({ motifId: m.id, stampSize: m.defaultSize, tool: "stamp" })
                    }
                    className={cn(
                      "flex size-14 items-center justify-center rounded-xl border bg-white p-1 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                      settings.motifId === m.id
                        ? "border-foreground ring-2 ring-foreground"
                        : "border-border",
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- static kit asset */}
                    <img src={m.url} alt="" className="size-full object-contain" />
                  </button>
                ))}
              </div>
              <LabelledSlider
                label={t.stampSize}
                value={settings.stampSize}
                min={24}
                max={1024}
                step={4}
                valueText={`${settings.stampSize}`}
                onChange={(stampSize) => onChange({ stampSize })}
                testId="stamp-size"
              />
              <LabelledSlider
                label={t.stampTurn}
                value={settings.stampRot}
                min={-180}
                max={180}
                step={5}
                valueText={`${settings.stampRot}°`}
                onChange={(stampRot) => onChange({ stampRot })}
                testId="stamp-turn"
              />
            </section>
          )}

          {kit.enabledTools.includes("hatch") && (kit.hatches?.length ?? 0) > 0 && (
            <section aria-labelledby="sp-hatches" className="flex flex-col gap-2">
              <h3 id="sp-hatches" className="font-medium">
                {t.hatches}
              </h3>
              <p className="-mt-1 text-sm text-muted-foreground">{t.hatchHint}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="sp-hatches">
                {kit.hatches!.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.hatchId === h.id}
                    data-testid={`hatch-${h.id}`}
                    onClick={() => onChange({ hatchId: h.id, tool: "hatch" })}
                    className={cn(
                      "min-h-11 rounded-full border px-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                      settings.hatchId === h.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border",
                    )}
                  >
                    {h.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          {kit.enabledTools.includes("pattern") && kit.patterns.length > 0 && (
            <section aria-labelledby="sp-patterns" className="flex flex-col gap-2">
              <h3 id="sp-patterns" className="font-medium">
                {t.patterns}
              </h3>
              <p className="-mt-1 text-sm text-muted-foreground">{t.patternHint}</p>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="sp-patterns">
                {kit.patterns.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={settings.patternId === p.id}
                    data-testid={`pattern-${p.id}`}
                    onClick={() => onChange({ patternId: p.id, tool: "pattern" })}
                    className={cn(
                      "min-h-11 rounded-full border px-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
                      settings.patternId === p.id
                        ? "border-foreground bg-foreground text-background"
                        : "border-border",
                    )}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </section>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
