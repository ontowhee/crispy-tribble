/**
 * Signal 4: repetition by tf-idf. Complements the phase 1 embedding clusters (cosine 0.96), which catch near-identical
 * text; this catches shared vocabulary and phrasing in reworded text. Pure and deterministic: no I/O.
 *
 * The account's texts (at least minTextLength characters, latest maxTexts) become tf-idf vectors (digits and punctuation
 * ignored). A text "matches" when its cosine to some other text is at least the similarity threshold.
 *
 * Weights: sublinear tf (1 + ln count) and a damped idf, 1 + ln((n+1)/(df+1)) / ln(n+1), which runs from 1 (a word in every
 * text) to about 2 (a word in one text). Plain smoothed idf lets the few words that differ between two templated texts
 * (a swapped project name, say) outweigh the many words they share, so reworded template spam would score a low cosine.
 */
import { SIGNAL_CONFIG } from "./config";
import type { EvidenceItem, SignalRow, TextActivity } from "./types";

const C = SIGNAL_CONFIG.repetition;

/** Lowercase letter runs only, so "Fix #123!" and "fix 456" both become ["fix"]. */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/\p{L}+/gu) ?? [];
}

type Vec = { weights: Map<string, number>; norm: number };

function vectorize(docs: string[][]): Vec[] {
  const df = new Map<string, number>();
  for (const tokens of docs) for (const t of new Set(tokens)) df.set(t, (df.get(t) ?? 0) + 1);
  const n = docs.length;
  return docs.map((tokens) => {
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    const weights = new Map<string, number>();
    let sumSq = 0;
    for (const [t, count] of tf) {
      const idf = 1 + Math.log((n + 1) / ((df.get(t) ?? 0) + 1)) / Math.log(n + 1);
      const w = (1 + Math.log(count)) * idf;
      weights.set(t, w);
      sumSq += w * w;
    }
    return { weights, norm: Math.sqrt(sumSq) };
  });
}

function cosine(a: Vec, b: Vec): number {
  if (a.norm === 0 || b.norm === 0) return 0;
  const [small, large] = a.weights.size <= b.weights.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, w] of small.weights) {
    const o = large.weights.get(t);
    if (o !== undefined) dot += w * o;
  }
  return dot / (a.norm * b.norm);
}

const snippet = (text: string) => (text.length > 80 ? `${text.slice(0, 80)}…` : text);

export function repetitionSignal(activities: TextActivity[]): SignalRow {
  const texts = activities
    .filter((a) => a.text.trim().length >= C.minTextLength)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
    .slice(0, C.maxTexts);
  const sampleN = texts.length;
  const sufficient = sampleN >= C.minTexts;
  const empty: SignalRow = {
    sampleN,
    sufficient,
    value: { sharePct: 0, matchedTexts: 0, totalTexts: sampleN },
    notable: false,
    evidence: [],
  };
  if (!sufficient) return empty;

  const vectors = vectorize(texts.map((t) => tokenize(t.text)));
  const matched = new Set<number>();
  const pairs: { i: number; j: number; sim: number }[] = [];
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const sim = cosine(vectors[i], vectors[j]);
      if (sim >= C.similarity) {
        matched.add(i);
        matched.add(j);
        pairs.push({ i, j, sim });
      }
    }
  }

  const sharePct = Math.round((matched.size / sampleN) * 100);
  pairs.sort((a, b) => b.sim - a.sim || texts[a.i].id.localeCompare(texts[b.i].id) || texts[a.j].id.localeCompare(texts[b.j].id));
  const evidence: EvidenceItem[] = pairs.slice(0, C.maxEvidencePairs).map((p) => ({
    label: `"${snippet(texts[p.i].text)}" ≈ "${snippet(texts[p.j].text)}" (similarity ${p.sim.toFixed(2)})`,
    url: texts[p.i].url,
    otherUrl: texts[p.j].url,
  }));

  return {
    sampleN,
    sufficient,
    value: { sharePct, matchedTexts: matched.size, totalTexts: sampleN },
    notable: sharePct >= C.notableSharePct && evidence.length > 0,
    evidence,
  };
}
