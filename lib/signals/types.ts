/**
 * Shared shapes for the five phase 2 signals. Signals describe an account; they never combine into a score or verdict.
 */
export type SignalId = "account_age" | "activity_heatmap" | "burst_timing" | "repetition" | "generic_text";

/** One piece of evidence a maintainer can check: a label and, where applicable, a link to the post on GitHub. */
export type EvidenceItem = {
  label: string;
  url?: string;
  /** A second link for pair evidence (the other text that matched). */
  otherUrl?: string;
};

/**
 * What a signal computation returns, whether it ran in SQL or TypeScript.
 * `sufficient` is false below the minimum sample; a signal that is not sufficient is never notable.
 */
export type SignalRow = {
  sampleN: number;
  sufficient: boolean;
  value: Record<string, unknown>;
  notable: boolean;
  evidence: EvidenceItem[];
  /** Weekday x hour counts (UTC), only for the heatmap. */
  grid?: number[][];
};

/** The text fields the TypeScript signals read from a stored activity. */
export type TextActivity = { id: string; repo: string; url: string; text: string; created_at: string };

/** What the page shows for one signal. */
export type SignalResult = {
  id: SignalId;
  label: string;
  status: "ok" | "insufficient";
  value: Record<string, unknown> | null;
  /** Plain-English, neutral sentence ("posts in 22 of 24 hours of the day"). */
  summary: string;
  /** Why this alone proves nothing; mandatory on every signal. */
  caveat: string;
  /** Crossed its threshold. A prompt to look at the evidence, never a conclusion. */
  notable: boolean;
  sampleN: number;
  minSample: number;
  evidence: EvidenceItem[];
  grid?: number[][];
};
