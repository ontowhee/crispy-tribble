/**
 * Synthetic signal fixtures for tests: made-up accounts, never real ones. Each returns the account's activities (for the
 * TypeScript signals) and SQL-shaped rows for the three SQL signals, with the values the pgTAP fixtures produce.
 */
import type { SqlSignalRows } from "./index";
import type { SignalRow, TextActivity } from "./types";

export type Fixture = { activities: TextActivity[]; sql: SqlSignalRows };

const stamp = (i: number) => new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString();
const act = (i: number, text: string): TextActivity => ({
  id: `f${i}`,
  repo: `o/r${i % 5}`,
  url: `https://example.test/f/${i}`,
  text,
  created_at: stamp(i),
});

/** Letters-only made-up word k, so texts built from different k share no vocabulary (tokenization drops digits). */
export const w = (k: number) =>
  "word" + [k % 26, Math.floor(k / 26) % 26, Math.floor(k / 676) % 26].map((n) => String.fromCharCode(97 + n)).join("");
const distinctText = (i: number) => Array.from({ length: 12 }, (_, j) => w(i * 20 + j)).join(" ");

const nouns = ["parser", "router", "cache", "loader", "worker", "client", "server", "plugin", "driver", "widget", "module", "bundle"];
const grid = (cells: (d: number, h: number) => number) =>
  Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => cells(d, h)));

/** Account created 2 days ago; round-the-clock activity; a 30-post burst; templated and boilerplate text. */
export function botLike(): Fixture {
  const activities = [
    ...Array.from({ length: 24 }, (_, i) =>
      act(i, `Thanks for the great contribution to the ${nouns[i % nouns.length]} project, we will review this soon`),
    ),
    ...Array.from({ length: 36 }, (_, i) => act(100 + i, `Great project, thanks for sharing this with everyone! (${i})`)),
  ];
  return {
    activities,
    sql: {
      accountAge: {
        sampleN: 200,
        sufficient: true,
        value: { account_age_days: 2, activity_count: 200 },
        notable: true,
        evidence: [{ label: "Account created 2 days ago; 200 recent activities" }],
      },
      heatmap: {
        sampleN: 240,
        sufficient: true,
        value: { hours_active: 24, days_active: 7, span_days: 9.9 },
        notable: true,
        evidence: [{ label: "Activity counts by weekday and hour (UTC)" }],
        grid: grid(() => 1),
      },
      burst: {
        sampleN: 30,
        sufficient: true,
        value: { max_burst_posts: 30, burst_repos: 10, window_seconds: 60 },
        notable: true,
        evidence: [{ label: "o/r0 at 12:00:00", url: "https://example.test/b/0" }],
      },
    },
  };
}

/** Account created 3 years ago; daytime activity over a year; varied, substantive text. */
export function humanLike(): Fixture {
  return {
    activities: Array.from({ length: 150 }, (_, i) => act(i, distinctText(i))),
    sql: {
      accountAge: {
        sampleN: 150,
        sufficient: true,
        value: { account_age_days: 1095, activity_count: 150 },
        notable: false,
        evidence: [{ label: "Account created 1095 days ago; 150 recent activities" }],
      },
      heatmap: {
        sampleN: 150,
        sufficient: true,
        value: { hours_active: 9, days_active: 7, span_days: 298 },
        notable: false,
        evidence: [{ label: "Activity counts by weekday and hour (UTC)" }],
        grid: grid((_, h) => (h >= 9 && h < 18 ? 1 : 0)),
      },
      burst: {
        sampleN: 150,
        sufficient: true,
        value: { max_burst_posts: 1, burst_repos: 1, window_seconds: 60 },
        notable: false,
        evidence: [],
      },
    },
  };
}

/** Four activities, so every signal is below its minimum sample. */
export function sparse(): Fixture {
  const row = (sampleN: number): SignalRow => ({ sampleN, sufficient: false, value: {}, notable: false, evidence: [] });
  return {
    activities: Array.from({ length: 4 }, (_, i) => act(i, distinctText(i))),
    sql: { accountAge: row(4), heatmap: row(4), burst: row(4) },
  };
}
