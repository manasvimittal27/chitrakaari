/** Server-side image-safety check for finished paintings, behind an interface so the classifier can change. */
export interface SafetyScores {
  [label: string]: number;
}

export interface SafetyResult {
  verdict: "allow" | "block";
  scores: SafetyScores;
  checker: string;
  modelVersion: string;
}

export interface SafetyChecker {
  check(image: Buffer): Promise<SafetyResult>;
}

/** Block when explicit classes together reach the threshold. Pure, unit-tested. */
export function decideVerdict(scores: SafetyScores, threshold: number): "allow" | "block" {
  const explicit = (scores.Porn ?? 0) + (scores.Hentai ?? 0);
  return explicit >= threshold ? "block" : "allow";
}
