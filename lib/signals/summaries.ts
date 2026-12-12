/**
 * Plain-English, neutral wording for the five signals. Rules (spec.md): never say "bot", "spam" or "fake"; every signal has a
 * caveat saying why it alone proves nothing; a notable marker is a prompt to look at the evidence, not a conclusion.
 */
import { SIGNAL_CONFIG } from "./config";
import type { SignalId, SignalRow } from "./types";

export const SIGNAL_ORDER: SignalId[] = ["account_age", "activity_heatmap", "burst_timing", "repetition", "generic_text"];

export const LABELS: Record<SignalId, string> = {
  account_age: "Account age vs. activity",
  activity_heatmap: "Activity by hour of day",
  burst_timing: "Burst timing",
  repetition: "Repeated wording",
  generic_text: "Generic text",
};

export const CAVEATS: Record<SignalId, string> = {
  account_age:
    "A new account can belong to a real person who has just started contributing, and many people post a lot in their first weeks.",
  activity_heatmap:
    "Times are in UTC. People who work across time zones, travel, or keep irregular hours can look active at all hours.",
  burst_timing:
    "A person can post several comments within a minute when working through a review or a backlog of issues.",
  repetition:
    "Maintainers and contributors often reuse templates on purpose, for example for review comments or issue replies.",
  generic_text:
    "Short replies such as 'LGTM' or 'thanks' are normal for maintainers and say little about who wrote them.",
};

/** The minimum sample each signal needs before it shows a value. */
export const MIN_SAMPLE: Record<SignalId, number> = {
  account_age: SIGNAL_CONFIG.accountAge.minActivities,
  activity_heatmap: SIGNAL_CONFIG.heatmap.minActivities,
  burst_timing: SIGNAL_CONFIG.burst.minActivities,
  repetition: SIGNAL_CONFIG.repetition.minTexts,
  generic_text: SIGNAL_CONFIG.genericText.minTexts,
};

const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function summarize(id: SignalId, row: SignalRow): string {
  const v = row.value;
  switch (id) {
    case "account_age":
      return `Account created ${plural(n(v.account_age_days), "day", "days")} ago, with ${plural(n(v.activity_count), "recent activity", "recent activities")}`;
    case "activity_heatmap":
      return `Active in ${n(v.hours_active)} of 24 hours of the day (UTC), on ${n(v.days_active)} of 7 weekdays`;
    case "burst_timing":
      return `Up to ${plural(n(v.max_burst_posts), "post", "posts")} within ${n(v.window_seconds)} seconds, across ${plural(n(v.burst_repos), "repo", "repos")}`;
    case "repetition":
      return `${n(v.sharePct)}% of texts (${n(v.matchedTexts)} of ${n(v.totalTexts)}) closely resemble another of this account's texts`;
    case "generic_text":
      return `${n(v.sharePct)}% of texts (${n(v.genericTexts)} of ${n(v.totalTexts)}) are short or stock phrases`;
  }
}
