"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { warmUpIntake } from "@/lib/rekha/intake/client";
import type { Relationship } from "@/lib/rekha/intake/store";
import { cn } from "@/lib/utils";
import { RELATIONSHIPS, subjectNameSchema } from "@/lib/validation/intake";
import { messages } from "@/messages/en";

const t = messages.create.subject;

export function SubjectStep({
  initial,
  suggestedName = null,
  who = null,
  onDone,
}: {
  /** From the landing buttons: painting yourself (no relationship to ask) or someone you love. */
  who?: "self" | "loved" | null;
  initial: { name: string; relationship: Relationship } | null;
  /** "Paint them back": the name of the person who sent the gift. */
  suggestedName?: string | null;
  onDone: (subject: { name: string; relationship: Relationship }) => void;
}) {
  const nameId = useId();
  const hintId = useId();
  const errorId = useId();
  const [name, setName] = useState(initial?.name ?? suggestedName?.slice(0, 40) ?? "");
  const [relationship, setRelationship] = useState<Relationship | null>(
    initial?.relationship ?? (who === "self" ? "myself" : null),
  );
  const self = relationship === "myself" && who === "self";
  const choices = who === "loved" ? RELATIONSHIPS.filter((r) => r !== "myself") : RELATIONSHIPS;
  const [showErrors, setShowErrors] = useState(false);

  // Start downloading the models while the person types, so the photo step feels instant.
  useEffect(() => {
    const id = setTimeout(warmUpIntake, 600);
    return () => clearTimeout(id);
  }, []);

  const nameOk = subjectNameSchema.safeParse(name).success;
  const valid = nameOk && relationship !== null;

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) {
          setShowErrors(true);
          return;
        }
        onDone({ name: name.trim(), relationship: relationship! });
      }}
    >
      <h1 className="font-display text-3xl leading-tight">{self ? t.selfHeading : t.heading}</h1>

      <div className="flex flex-col gap-2">
        <label htmlFor={nameId} className="font-medium">
          {self ? t.selfNameLabel : t.nameLabel}
        </label>
        <input
          id={nameId}
          name="subjectName"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          maxLength={40}
          placeholder={t.namePlaceholder}
          aria-invalid={showErrors && !nameOk}
          aria-describedby={showErrors && !nameOk ? `${hintId} ${errorId}` : hintId}
          className="h-12 rounded-xl border border-input bg-card px-4 text-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive"
        />
        <p id={hintId} className="text-sm text-muted-foreground">
          {self ? t.selfNameHint : t.nameHint}
        </p>
        {showErrors && !nameOk ? (
          <p id={errorId} className="text-sm text-destructive">
            {t.nameError}
          </p>
        ) : null}
      </div>

      <fieldset className={cn("flex flex-col gap-3", self && "hidden")}>
        <legend className="mb-1 font-medium">{t.relationshipLabel}</legend>
        <div className="grid grid-cols-2 gap-2">
          {choices.map((r) => (
            <label
              key={r}
              className={cn(
                "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border px-3 text-center transition-colors has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50",
                relationship === r
                  ? "border-primary bg-secondary text-secondary-foreground"
                  : "border-border bg-card hover:bg-muted",
              )}
            >
              <input
                type="radio"
                name="relationship"
                value={r}
                checked={relationship === r}
                onChange={() => setRelationship(r)}
                className="sr-only"
              />
              {t.relationships[r]}
            </label>
          ))}
        </div>
        {showErrors && relationship === null ? (
          <p className="text-sm text-destructive">{t.relationshipError}</p>
        ) : null}
      </fieldset>

      <Button type="submit" size="lg" className="mt-2 w-full">
        {messages.create.continue}
      </Button>
    </form>
  );
}
