"use client";

import type { EyeStyle } from "@/lib/rekha/features/face-extras";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const t = messages.outline;

/** "Eyes: as in photo / dreamy closed" for kits with face extras, as a two-option radio group. */
export function EyesToggle({
  value,
  disabled,
  onChange,
}: {
  value: EyeStyle;
  disabled: boolean;
  onChange: (v: EyeStyle) => void;
}) {
  const options: { v: EyeStyle; label: string }[] = [
    { v: "photo", label: t.eyesPhoto },
    { v: "closed", label: t.eyesClosed },
  ];
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="font-medium" id="eyes-legend">
        {t.eyes}
      </legend>
      <div
        role="radiogroup"
        aria-labelledby="eyes-legend"
        className="grid grid-cols-2 gap-1 rounded-lg border bg-muted p-1"
        data-testid="eyes-toggle"
      >
        {options.map((o) => {
          const checked = value === o.v;
          return (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => !checked && onChange(o.v)}
              data-testid={`eyes-${o.v}`}
              className={cn(
                "min-h-11 rounded-md px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 disabled:opacity-60",
                checked ? "bg-background font-medium shadow-sm" : "text-muted-foreground",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
