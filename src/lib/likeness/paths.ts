/** Likeness outlines live in the admin's own folder of the outlines bucket. */
export const likenessFolder = (adminUid: string, studyId: string) =>
  `${adminUid}/likeness/${studyId}`;

export const likenessRenderPath = (
  adminUid: string,
  studyId: string,
  subjectId: string,
  factor: number,
) => `${likenessFolder(adminUid, studyId)}/${subjectId}/${factor.toFixed(2)}.svg`;
