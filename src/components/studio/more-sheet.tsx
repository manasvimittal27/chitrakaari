"use client";

import { Check, Pipette, Sparkles, X } from "lucide-react";
import { Dialog } from "radix-ui";

import { LabelledSlider } from "@/components/outline/labelled-slider";
import type { StyleKit } from "@/lib/rekha/style/kit";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

import type { Tool, ToolSettings } from "./controller";
import { mainBrush, washBrush } from "./toolbar";

const t = messages.studio;

const pill = (on: boolean) =>
  cn(
    "flex min-h-11 items-center gap-2 rounded-full border px-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
    on ? "border-foreground bg-foreground text-background" : "border-border",
  );

/**
 * "More": the tools that keep the main bar calm. Pencil and the other brushes, gold shimmer,
 * the eyedropper, size and softness, Stay inside and calm sounds.
 */
export function MoreSheet({
  open,
  onOpenChange,
  kit,
  settings,
  sound,
  onToggleSound,
  onChange,
  onChooseTool,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kit: StyleKit;
  settings: ToolSettings;
  sound: boolean;
  onToggleSound: () => void;
  onChange: (patch: Partial<ToolSettings>) => void;
  onChooseTool: (tool: Tool, brush?: string) => void;
}) {
  // Brushes not already on the main bar (the everyday brush and watercolour are there).
  const onBar = new Set([mainBrush(kit).id, washBrush(kit)?.id]);
  const extra = kit.brushes.filter((b) => !onBar.has(b.id));
  const hasGold = kit.brushes.some((b) => b.material === "gold");
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] w-full max-w-lg flex-col gap-5 overflow-y-auto rounded-t-2xl bg-background p-5 pb-8 shadow-xl outline-none"
          data-testid="more-sheet"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <Dialog.Title className="font-display text-2xl">{t.more.title}</Dialog.Title>
              <Dialog.Description className="text-muted-foreground">
                {t.more.description}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="flex size-11 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring"
              aria-label={t.close}
            >
              <X aria-hidden />
            </Dialog.Close>
          </div>

          {extra.length > 0 && (
            <section aria-labelledby="more-brushes" className="flex flex-col gap-2">
              <h3 id="more-brushes" className="font-medium">
                {t.brushes}
              </h3>
              <div className="flex flex-wrap gap-2">
                {extra.map((b) => {
                  const on = settings.tool === "brush" && settings.brush === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={on}
                      className={pill(on)}
                      onClick={() => onChooseTool("brush", b.id)}
                      data-testid={`brush-${b.id}`}
                    >
                      {b.material === "gold" && <Sparkles aria-hidden className="size-4" />}
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section aria-labelledby="more-tools" className="flex flex-col gap-2">
            <h3 id="more-tools" className="font-medium">
              {t.more.tools}
            </h3>
            <div className="flex flex-wrap gap-2">
              {kit.enabledTools.includes("eyedropper") && (
                <button
                  type="button"
                  aria-pressed={settings.tool === "eyedropper"}
                  className={pill(settings.tool === "eyedropper")}
                  onClick={() => onChooseTool("eyedropper")}
                  data-testid="tool-eyedropper"
                >
                  <Pipette aria-hidden className="size-4" /> {t.tools.eyedropper}
                </button>
              )}
              {hasGold && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.gold}
                  className={pill(settings.gold)}
                  onClick={() => onChange({ gold: !settings.gold })}
                  data-testid="gold-toggle"
                >
                  {settings.gold ? (
                    <Check aria-hidden className="size-4" />
                  ) : (
                    <Sparkles aria-hidden className="size-4" />
                  )}
                  {t.more.gold}
                </button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={sound}
                className={pill(sound)}
                onClick={onToggleSound}
              >
                {t.sound}
              </button>
            </div>
            {hasGold && <p className="text-sm text-muted-foreground">{t.more.goldHint}</p>}
          </section>

          <section aria-labelledby="more-size" className="flex flex-col gap-1">
            <h3 id="more-size" className="font-medium">
              {t.more.size}
            </h3>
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
                aria-describedby="more-stay-hint"
                data-testid="stay-inside"
              />
              <span>{t.stayInside}</span>
            </label>
            <p id="more-stay-hint" className="-mt-2 text-sm text-muted-foreground">
              {t.stayInsideHint}
            </p>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
