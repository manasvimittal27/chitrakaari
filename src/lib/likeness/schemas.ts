import { z } from "zod";

import { LIKENESS_FACTORS } from "./assign";
import { SHAPE_LENGTH } from "./shape";

const uuid = z.uuid();

export const createStudySchema = z.object({ name: z.string().trim().min(1).max(80) }).strict();

export const addSubjectSchema = z
  .object({
    studyId: uuid,
    label: z.string().regex(/^[A-Za-z0-9_-]{1,16}$/),
    genderBand: z.enum(["female", "male", "other"]),
    ageBand: z.enum(["18-29", "30-44", "45-59", "60+"]),
    consentVersion: z.string().trim().min(1).max(40),
    consentCollectedBy: z.string().trim().min(1).max(80),
    consentMethod: z.enum(["in_person_signed", "in_person_verbal", "written_digital"]),
    consentGivenAt: z.iso.date(),
    statements: z.array(z.literal(true)).length(3),
  })
  .strict();

export const recordRendersSchema = z
  .object({
    studyId: uuid,
    subjectId: uuid,
    engineVersion: z.string().max(32),
    renders: z
      .array(
        z
          .object({
            factor: z.number().refine((f) => LIKENESS_FACTORS.some((x) => Math.abs(x - f) < 1e-9)),
            shape: z.array(z.number().finite().min(-100).max(100)).length(SHAPE_LENGTH),
          })
          .strict(),
      )
      .min(1)
      .max(LIKENESS_FACTORS.length),
  })
  .strict();

export const createLinksSchema = z
  .object({ studyId: uuid, promptLabel: z.string().trim().min(1).max(40) })
  .strict();

export const studyIdSchema = z.object({ studyId: uuid }).strict();

export const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22,64}$/);

export const answerSchema = z
  .object({ token: tokenSchema, index: z.number().int().min(0).max(3) })
  .strict();
