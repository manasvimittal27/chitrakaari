/** Storage layout for a painting: artworks/{uid}/{artworkId}/… (RLS checks the uid folder). */
export const ARTWORK_FILES = {
  strokes: "strokes.json.gz",
  final: "final.png",
  preview: "preview.jpg",
} as const;

export const artworkPath = (uid: string, artworkId: string, file: string) =>
  `${uid}/${artworkId}/${file}`;
