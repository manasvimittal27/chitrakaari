/** Calm placeholder while saved progress loads. Pulses only when motion is allowed. */
export function StepSkeleton({ label }: { label?: string }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="h-8 w-2/3 rounded-lg bg-muted motion-safe:animate-pulse" />
      <div className="aspect-[4/5] w-full rounded-2xl bg-muted motion-safe:animate-pulse" />
      <div className="h-11 w-full rounded-full bg-muted motion-safe:animate-pulse" />
      {label ? <p className="text-center text-muted-foreground">{label}</p> : null}
    </div>
  );
}
