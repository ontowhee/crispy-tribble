/**
 * Fetches the three SQL signals (Postgres functions called with `rpc`) and assembles all five. Signals are computed on page
 * load; nothing is stored. No `server-only` import so it can be unit tested with a fake client.
 */
import { SIGNAL_CONFIG } from "./config";
import { assembleSignals, type SqlSignalRows } from "./index";
import type { EvidenceItem, SignalResult, SignalRow, TextActivity } from "./types";

/** The only part of the Supabase client this file needs. */
export type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export type SqlKind = "accountAge" | "heatmap" | "burst";

export function buildRpcArgs(userId: number) {
  const { accountAge: a, heatmap: h, burst: b } = SIGNAL_CONFIG;
  return {
    accountAge: {
      p_user_id: userId,
      p_min_activities: a.minActivities,
      p_max_age_days: a.maxAgeDays,
      p_min_notable_activities: a.minNotableActivities,
    },
    heatmap: {
      p_user_id: userId,
      p_min_activities: h.minActivities,
      p_min_span_days: h.minSpanDays,
      p_notable_hours: h.notableHours,
    },
    burst: {
      p_user_id: userId,
      p_min_activities: b.minActivities,
      p_window_seconds: b.windowSeconds,
      p_min_posts: b.minPosts,
      p_min_repos: b.minRepos,
    },
  };
}

const FUNCTIONS: Record<SqlKind, string> = {
  accountAge: "signal_account_age",
  heatmap: "signal_activity_heatmap",
  burst: "signal_burst_timing",
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const day = (iso: unknown) => (typeof iso === "string" ? iso.slice(0, 10) : "unknown date");
const time = (iso: unknown) => (typeof iso === "string" ? iso.replace("T", " ").replace(/(\.\d+)?(Z|\+00:00)$/, " UTC") : "");

function isGrid(g: unknown): g is number[][] {
  return (
    Array.isArray(g) &&
    g.length === 7 &&
    g.every((r) => Array.isArray(r) && r.length === 24 && r.every((c) => typeof c === "number"))
  );
}

function accountAgeEvidence(e: Record<string, unknown>): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  if (typeof e.account_created_at === "string") items.push({ label: `Account created ${day(e.account_created_at)}` });
  if (typeof e.activity_count === "number") items.push({ label: `${e.activity_count} recent activities counted` });
  for (const [name, key] of [["Earliest", "earliest"], ["Latest", "latest"]] as const) {
    const x = e[key];
    if (isObject(x) && typeof x.url === "string") items.push({ label: `${name} activity, ${day(x.created_at)}`, url: x.url });
  }
  return items;
}

function burstEvidence(e: Record<string, unknown>): EvidenceItem[] {
  const posts = Array.isArray(e.posts) ? e.posts : [];
  return posts.filter(isObject).map((p) => ({
    label: `${String(p.repo)} at ${time(p.created_at)}`,
    ...(typeof p.url === "string" ? { url: p.url } : {}),
  }));
}

/** One result row of a signal function (PostgREST returns an array) -> SignalRow; null if missing or malformed. */
export function parseSignalRow(kind: SqlKind, raw: unknown): SignalRow | null {
  const row = Array.isArray(raw) ? raw[0] : undefined;
  if (!isObject(row)) return null;
  const { sample_n: sampleN, sufficient, notable, value, evidence } = row;
  if (typeof sampleN !== "number" || typeof sufficient !== "boolean" || typeof notable !== "boolean") return null;
  if (!isObject(value) || !isObject(evidence)) return null;

  if (kind === "heatmap") {
    const { grid: valueGrid, ...rest } = value;
    const grid = isGrid(evidence.grid) ? evidence.grid : isGrid(valueGrid) ? valueGrid : undefined;
    return {
      sampleN,
      sufficient,
      notable,
      value: rest,
      evidence: grid ? [{ label: "Activity counts by weekday and hour of day (UTC), shown in the grid" }] : [],
      ...(grid ? { grid } : {}),
    };
  }
  return {
    sampleN,
    sufficient,
    notable,
    value,
    evidence: kind === "accountAge" ? accountAgeEvidence(evidence) : burstEvidence(evidence),
  };
}

const NO_DATA: SignalRow = { sampleN: 0, sufficient: false, value: {}, notable: false, evidence: [] };

export async function getSignals(db: RpcClient, userId: number, activities: TextActivity[]): Promise<SignalResult[]> {
  if (activities.length === 0) {
    return assembleSignals({ sql: { accountAge: NO_DATA, heatmap: NO_DATA, burst: NO_DATA }, activities });
  }
  const args = buildRpcArgs(userId);
  const kinds: SqlKind[] = ["accountAge", "heatmap", "burst"];
  const rows = await Promise.all(
    kinds.map(async (kind) => {
      try {
        const { data, error } = await db.rpc(FUNCTIONS[kind], args[kind]);
        return error ? null : parseSignalRow(kind, data);
      } catch {
        return null; // one signal failing must never take the page down
      }
    }),
  );
  const sql: SqlSignalRows = { accountAge: rows[0], heatmap: rows[1], burst: rows[2] };
  return assembleSignals({ sql, activities });
}
