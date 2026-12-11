/**
 * Likeness test photos on the admin's device only (IndexedDB). They are never uploaded; "End
 * study" deletes them here after the server side is cleaned up.
 */
import { keyedDb } from "../idb";
import type { IntakeAnalysis } from "../rekha/intake/protocol";

export interface LocalSubject {
  subjectId: string;
  studyId: string;
  analysis: IntakeAnalysis;
  addedAt: number;
}

const db = keyedDb("chitrakaari-likeness", 1, [{ name: "subjects", keyPath: "subjectId" }]);

export const saveLocalSubject = (s: LocalSubject) => db.put("subjects", s);

export async function localSubjects(studyId: string): Promise<LocalSubject[]> {
  return (await db.getAll<LocalSubject>("subjects")).filter((s) => s.studyId === studyId);
}

export async function wipeLocalStudy(studyId: string): Promise<number> {
  const all = await localSubjects(studyId);
  for (const s of all) await db.delete("subjects", s.subjectId);
  return all.length;
}

/** Every consented likeness subject on this device (admin previews of kits and personas). */
export const allLocalSubjects = () => db.getAll<LocalSubject>("subjects");
