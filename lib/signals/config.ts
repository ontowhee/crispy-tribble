/**
 * Every signal threshold and minimum sample size in one place (spec.md, "Signal definitions"). The SQL signal functions
 * take these as parameters, so there are no hard-coded numbers in SQL; the app passes them on every call.
 * These are untested defaults: nobody has used the app yet. Retune here after the manual sanity check.
 */
export const SIGNAL_CONFIG = {
  /** Signal 1. Notable: account younger than maxAgeDays and at least minNotableActivities activities. */
  accountAge: { minActivities: 10, maxAgeDays: 30, minNotableActivities: 50 },
  /** Signal 2 (UTC). Notable: active in at least notableHours of the 24 hours of the day. */
  heatmap: { minActivities: 30, minSpanDays: 7, notableHours: 20 },
  /** Signal 3. Notable: at least minPosts posts inside windowSeconds across at least minRepos repos. */
  burst: { minActivities: 5, windowSeconds: 60, minPosts: 5, minRepos: 3 },
  /**
   * Signal 4. A text "matches" when its tf-idf cosine to another of the account's texts is at least `similarity`.
   * Notable: at least notableSharePct percent of the texts match. Only the latest maxTexts texts are compared.
   */
  repetition: {
    minTexts: 5,
    minTextLength: 20,
    similarity: 0.7,
    notableSharePct: 30,
    maxTexts: 500,
    maxEvidencePairs: 10,
  },
  /**
   * Signal 5. A text is generic when it contains a boilerplate phrase, or has at most maxWords words and no code
   * reference, or is only a link. Notable: at least notableSharePct percent of the texts are generic.
   * To extend the phrase list, add lowercase phrases without punctuation.
   */
  genericText: {
    minTexts: 5,
    minTextLength: 20,
    notableSharePct: 50,
    maxWords: 5,
    maxTexts: 500,
    maxEvidence: 20,
    phrases: [
      "great project",
      "awesome project",
      "interesting project",
      "thanks for sharing",
      "thank you for sharing",
      "thanks for the contribution",
      "thanks for your work",
      "nice work",
      "great work",
      "great job",
      "good job",
      "well done",
      "keep up the good work",
      "this is great",
      "very helpful",
      "looks good to me",
      "lgtm",
    ],
  },
} as const;
