/**
 * Signal 5: generic-text patterns. Pure and deterministic: no I/O.
 *
 * A text is generic when ANY of these holds (thresholds and the phrase list live in config.ts):
 *   1. it contains a boilerplate phrase ("great project", "thanks for sharing", ...), as whole words, ignoring case and punctuation;
 *   2. it has at most maxWords words and no code reference (a backtick, a #123 reference, a file name or a path);
 *   3. it is only link(s).
 * Short replies like "LGTM" are normal for maintainers, which is why this is a prompt to look, never a conclusion.
 */
import { SIGNAL_CONFIG } from "./config";
import type { EvidenceItem, SignalRow, TextActivity } from "./types";

const C = SIGNAL_CONFIG.genericText;

const LINK_ONLY = /^(?:https?:\/\/\S+\s*)+$/i;
const CODE_REFERENCE =
  /`|#\d+|\b[\w.-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|c|cpp|h|md|json|yml|yaml|toml|rb|php|sh)\b|(?:^|\s)\.{0,2}\/[\w.-]+|\b[\w.-]+\/[\w.-]+\/[\w./-]+/i;

/** Lowercase, punctuation to spaces, single-spaced, padded so phrases match whole words. */
function normalize(text: string): string {
  return ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

export function isGeneric(text: string): boolean {
  const trimmed = text.trim();
  if (LINK_ONLY.test(trimmed)) return true;
  const norm = normalize(trimmed);
  if (C.phrases.some((p) => norm.includes(` ${p} `))) return true;
  const words = norm.trim().split(" ").filter(Boolean).length;
  return words <= C.maxWords && !CODE_REFERENCE.test(trimmed);
}

export function genericTextSignal(activities: TextActivity[]): SignalRow {
  const texts = activities
    .filter((a) => a.text.trim().length >= C.minTextLength)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
    .slice(0, C.maxTexts);
  const sampleN = texts.length;
  const sufficient = sampleN >= C.minTexts;
  if (!sufficient) {
    return { sampleN, sufficient, value: { sharePct: 0, genericTexts: 0, totalTexts: sampleN }, notable: false, evidence: [] };
  }

  const flagged = texts.filter((t) => isGeneric(t.text));
  const sharePct = Math.round((flagged.length / sampleN) * 100);
  const evidence: EvidenceItem[] = flagged
    .slice(0, C.maxEvidence)
    .map((t) => ({ label: t.text.length > 120 ? `${t.text.slice(0, 119)}…` : t.text, url: t.url }));

  return {
    sampleN,
    sufficient,
    value: { sharePct, genericTexts: flagged.length, totalTexts: sampleN },
    notable: sharePct >= C.notableSharePct && evidence.length > 0,
    evidence,
  };
}
