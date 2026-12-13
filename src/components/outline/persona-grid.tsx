"use client";

import { Check } from "lucide-react";

import type { PersonaSummary } from "@/lib/kits/persona";
import { previewUrl } from "@/lib/rekha/kits";
import { cn } from "@/lib/utils";
import { messages } from "@/messages/en";

const t = messages.outline;

/** "Portrait only" plus the personas offered for this relationship and style, as a radio group. */
export function PersonaGrid({
  personas,
  kitSlug,
  value,
  disabled,
  onChange,
  templatesOnly = false,
}: {
  /** A kit drawn only into its own templates (Kamalini): no "Portrait only", called Template. */
  templatesOnly?: boolean;
  personas: PersonaSummary[];
  kitSlug: string;
  value: string | null;
  disabled: boolean;
  onChange: (slug: string | null) => void;
}) {
  const options: { slug: string | null; name: string; img: string | null; desc?: string }[] = [
    ...(templatesOnly ? [] : [{ slug: null, name: t.portraitOnly, img: null }]),
    ...personas.map((p) => ({
      slug: p.slug,
      name: p.name,
      img: previewUrl(p, kitSlug),
      desc: p.description,
    })),
  ];
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="font-medium">{templatesOnly ? t.template : t.scene}</legend>
      <p className="text-sm text-muted-foreground">
        {templatesOnly ? t.templateHint : t.sceneHint}
      </p>
      <div
        role="radiogroup"
        aria-label={templatesOnly ? t.template : t.scene}
        className={cn("grid gap-2", templatesOnly ? "grid-cols-2" : "grid-cols-3")}
        data-testid="persona-grid"
      >
        {options.map((o) => {
          const checked = value === o.slug;
          return (
            <button
              key={o.slug ?? "portrait"}
              type="button"
              role="radio"
              aria-checked={checked}
              title={o.desc}
              onClick={() => !checked && onChange(o.slug)}
              data-testid={`persona-${o.slug ?? "portrait"}`}
              className={cn(
                "relative flex min-h-11 flex-col items-center gap-1 rounded-lg border bg-card p-1.5 text-center text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 disabled:opacity-60",
                checked && "border-primary ring-2 ring-primary",
              )}
            >
              <span className="flex aspect-[4/5] w-full items-center justify-center overflow-hidden rounded bg-[#FBF7EF]">
                {o.img ? (
                  // eslint-disable-next-line @next/next/no-img-element -- content-hashed static SVG
                  <img src={o.img} alt="" className="size-full" loading="lazy" />
                ) : (
                  <span aria-hidden className="h-3/5 w-2/5 rounded-[50%] border-2 border-current" />
                )}
              </span>
              <span className="leading-tight">{o.name}</span>
              {checked && (
                <Check
                  aria-hidden
                  className="absolute top-1 right-1 size-4 rounded-full bg-primary p-0.5 text-primary-foreground"
                />
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
