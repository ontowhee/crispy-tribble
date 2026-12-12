import { describe, expect, it, vi } from "vitest";
import { SIGNAL_CONFIG } from "./config";
import { botLike, sparse } from "./fixtures";
import { buildRpcArgs, getSignals, parseSignalRow, type RpcClient } from "./rpc";

const ok = (rows: unknown) => ({ data: rows, error: null });

const ageRow = {
  sample_n: 200,
  sufficient: true,
  value: { account_age_days: 2, activity_count: 200, account_created_at: "2026-01-08T00:00:00Z" },
  notable: true,
  evidence: {
    account_created_at: "2026-01-08T00:00:00Z",
    activity_count: 200,
    earliest: { url: "https://example.test/first", created_at: "2026-01-09T00:00:00Z" },
    latest: { url: "https://example.test/last", created_at: "2026-01-10T00:00:00Z" },
  },
};
const heatmapRow = {
  sample_n: 240,
  sufficient: true,
  value: { hours_active: 24, days_active: 7, span_days: 9.9, grid: Array.from({ length: 7 }, () => Array(24).fill(1)) },
  notable: true,
  evidence: { grid: Array.from({ length: 7 }, () => Array(24).fill(1)) },
};
const burstRow = {
  sample_n: 30,
  sufficient: true,
  value: { max_burst_posts: 30, burst_repos: 10, window_seconds: 60, burst_started_at: "2026-01-10T12:00:00Z" },
  notable: true,
  evidence: {
    posts: [
      { id: "b1-0", repo: "o/r0", url: "https://example.test/b/0", created_at: "2026-01-10T12:00:00Z" },
      { id: "b1-1", repo: "o/r1", url: "https://example.test/b/1", created_at: "2026-01-10T12:00:02Z" },
    ],
  },
};

describe("parseSignalRow", () => {
  it("maps the account age row and builds linked evidence", () => {
    const row = parseSignalRow("accountAge", [ageRow])!;
    expect(row.sampleN).toBe(200);
    expect(row.sufficient).toBe(true);
    expect(row.notable).toBe(true);
    expect(row.value.account_age_days).toBe(2);
    expect(row.evidence.map((e) => e.url).filter(Boolean)).toEqual(["https://example.test/first", "https://example.test/last"]);
  });

  it("maps the heatmap row: the grid is kept out of value and evidence is never empty", () => {
    const row = parseSignalRow("heatmap", [heatmapRow])!;
    expect(row.grid).toHaveLength(7);
    expect(row.grid![0]).toHaveLength(24);
    expect(row.value).not.toHaveProperty("grid");
    expect(row.value.hours_active).toBe(24);
    expect(row.evidence.length).toBeGreaterThan(0);
  });

  it("maps burst posts to evidence items with links", () => {
    const row = parseSignalRow("burst", [burstRow])!;
    expect(row.evidence).toHaveLength(2);
    expect(row.evidence[0].url).toBe("https://example.test/b/0");
    expect(row.evidence[0].label).toContain("o/r0");
  });

  it.each([undefined, null, [], {}, [{}], [{ sample_n: "x" }], "nope", [{ ...ageRow, sufficient: "yes" }]])(
    "returns null for a missing or malformed result (%j)",
    (raw) => {
      expect(parseSignalRow("accountAge", raw)).toBeNull();
    },
  );
});

describe("buildRpcArgs", () => {
  it("takes every threshold from config, with the parameter names the SQL functions declare", () => {
    expect(buildRpcArgs(42)).toEqual({
      accountAge: {
        p_user_id: 42,
        p_min_activities: SIGNAL_CONFIG.accountAge.minActivities,
        p_max_age_days: SIGNAL_CONFIG.accountAge.maxAgeDays,
        p_min_notable_activities: SIGNAL_CONFIG.accountAge.minNotableActivities,
      },
      heatmap: {
        p_user_id: 42,
        p_min_activities: SIGNAL_CONFIG.heatmap.minActivities,
        p_min_span_days: SIGNAL_CONFIG.heatmap.minSpanDays,
        p_notable_hours: SIGNAL_CONFIG.heatmap.notableHours,
      },
      burst: {
        p_user_id: 42,
        p_min_activities: SIGNAL_CONFIG.burst.minActivities,
        p_window_seconds: SIGNAL_CONFIG.burst.windowSeconds,
        p_min_posts: SIGNAL_CONFIG.burst.minPosts,
        p_min_repos: SIGNAL_CONFIG.burst.minRepos,
      },
    });
  });
});

describe("getSignals", () => {
  const fakeDb = (impl: (fn: string) => { data: unknown; error: { message: string } | null }): RpcClient & { rpc: ReturnType<typeof vi.fn> } => ({
    rpc: vi.fn(async (fn: string) => impl(fn)),
  });

  it("calls the three SQL functions once each with the account id and assembles five signals", async () => {
    const db = fakeDb((fn) =>
      ok({ signal_account_age: [ageRow], signal_activity_heatmap: [heatmapRow], signal_burst_timing: [burstRow] }[fn]),
    );
    const signals = await getSignals(db, 42, botLike().activities);
    expect(db.rpc.mock.calls.map((c) => c[0]).sort()).toEqual(["signal_account_age", "signal_activity_heatmap", "signal_burst_timing"]);
    expect(db.rpc.mock.calls.every((c) => c[1].p_user_id === 42)).toBe(true);
    expect(signals.map((s) => s.id)).toEqual(["account_age", "activity_heatmap", "burst_timing", "repetition", "generic_text"]);
    expect(signals.map((s) => s.notable)).toEqual([true, true, true, true, true]);
  });

  it("when one function errors, that signal is 'not available' and the other four still render", async () => {
    const db = fakeDb((fn) =>
      fn === "signal_burst_timing"
        ? { data: null, error: { message: "boom" } }
        : ok({ signal_account_age: [ageRow], signal_activity_heatmap: [heatmapRow] }[fn]),
    );
    const signals = await getSignals(db, 42, botLike().activities);
    expect(signals[2].summary).toBe("not available");
    expect(signals[2].notable).toBe(false);
    expect(signals[0].notable).toBe(true);
    expect(signals[3].notable).toBe(true);
  });

  it("makes no database calls for an account with no activities: all five are 'not enough data (0 of N)'", async () => {
    const db = fakeDb(() => ok([]));
    const signals = await getSignals(db, 42, []);
    expect(db.rpc).not.toHaveBeenCalled();
    expect(signals.every((s) => s.status === "insufficient" && s.sampleN === 0 && s.summary.startsWith("not enough data (0 of "))).toBe(true);
  });

  it("an account with only a few activities still gets all five signals (sparse)", async () => {
    const empty = { sample_n: 4, sufficient: false, value: {}, notable: false, evidence: {} };
    const db = fakeDb(() => ok([empty]));
    const signals = await getSignals(db, 42, sparse().activities);
    expect(signals.every((s) => s.status === "insufficient" && !s.notable)).toBe(true);
  });
});
