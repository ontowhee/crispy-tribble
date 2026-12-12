import "server-only";
import {
  type Activity,
  dedupeActivities,
  parseEvents,
  parseGraphQLComments,
  parsePRs,
  sortActivities,
} from "./activities";
import { isKnownBot } from "./bots";
import { type CrossAccount, toCrossAccounts } from "./cross";
import { type Cluster, type SimilarPair, SIMILARITY_THRESHOLD, buildClusters } from "./cluster";
import { embedTexts } from "./embed";
import { GitHubError, getPublicEvents, getUser, getUserIssueComments, searchUserPRs } from "./github";
import { createAdminClient } from "./supabase/admin";
import { normalizeUsername } from "./username";

/**
 * runLookup refreshes what we have stored for a GitHub user.
 *
 * Rules:
 * - Cache: if lookups.fetched_at is under CACHE_MINUTES old, do nothing (no GitHub, no OpenAI).
 * - Embed only new: activities already stored (by id) are never re-embedded.
 * - Embed before write: OpenAI runs before anything is written. All new activities are
 *   inserted in ONE statement (atomic), then the lookups row. If anything fails before
 *   that, nothing is written for this lookup.
 * - Not found, bots and invalid usernames write nothing.
 */

export const CACHE_MINUTES = 10;

export type LookupStatus =
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "bot"; login: string }
  | { status: "cached"; username: string }
  | { status: "empty"; username: string }
  | { status: "fetched"; username: string; total: number; embedded: number };

export class LookupError extends Error {}

export async function runLookup(rawUsername: string): Promise<LookupStatus> {
  const username = normalizeUsername(rawUsername);
  if (!username) return { status: "invalid" };
  if (isKnownBot(username)) return { status: "bot", login: username };

  const db = createAdminClient();

  // a) cache
  const { data: lookup } = await db
    .from("lookups")
    .select("fetched_at")
    .eq("username", username)
    .maybeSingle();
  if (lookup && Date.now() - new Date(lookup.fetched_at).getTime() < CACHE_MINUTES * 60_000) {
    console.log(`[lookup] ${username}: cache hit`);
    return { status: "cached", username };
  }

  try {
    // b) user
    const user = await getUser(username);
    if (!user) return { status: "not_found" };
    if (isKnownBot(user.login, user.type)) return { status: "bot", login: user.login };

    // c) fetch + parse
    const [events, prs, comments] = await Promise.all([
      getPublicEvents(username),
      searchUserPRs(username),
      getUserIssueComments(username),
    ]);
    const activities = sortActivities(
      dedupeActivities([
        ...parseEvents(events, user.id),
        ...parsePRs(prs, username, user.id),
        ...parseGraphQLComments(comments, username, user.id),
      ]),
    );

    if (activities.length === 0) {
      await markFetched(username);
      return { status: "empty", username };
    }

    // d) embed only what we don't have yet
    const { data: existing, error: existingErr } = await db
      .from("activities")
      .select("id")
      .in("id", activities.map((a) => a.id));
    if (existingErr) throw new LookupError(`Database error: ${existingErr.message}`);
    const have = new Set((existing ?? []).map((r) => r.id as string));
    const fresh = activities.filter((a) => !have.has(a.id));
    console.log(`[lookup] ${username}: embedding ${fresh.length} new of ${activities.length}`);

    const vectors = await embedTexts(fresh.map((a) => a.text));

    // e) write (single insert = atomic), then mark the lookup
    if (fresh.length > 0) {
      const rows = fresh.map((a, i) => ({ ...a, embedding: JSON.stringify(vectors[i]) }));
      const { error } = await db
        .from("activities")
        .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new LookupError(`Database error: ${error.message}`);
    }
    await markFetched(username);

    return { status: "fetched", username, total: activities.length, embedded: fresh.length };
  } catch (err) {
    if (err instanceof GitHubError || err instanceof LookupError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[lookup] ${username}: failed`, message);
    throw new LookupError(`Lookup failed: ${message}`);
  }
}

async function markFetched(username: string) {
  const db = createAdminClient();
  const { error } = await db
    .from("lookups")
    .upsert({ username, fetched_at: new Date().toISOString() }, { onConflict: "username" });
  if (error) throw new LookupError(`Database error: ${error.message}`);
}

// ---------------------------------------------------------------------------
// Reading results (after runLookup has refreshed the data)
// ---------------------------------------------------------------------------

export type ResultActivity = Activity & { clusterId: string | null };

export type LookupResults = {
  clusters: Cluster[];
  activities: ResultActivity[]; // newest first, full text
  crossAccounts: CrossAccount[]; // other accounts with similar text (only accounts already in our database can match)
  accountsChecked: number; // other accounts in our database
};

export async function getResults(rawUsername: string): Promise<LookupResults> {
  const username = normalizeUsername(rawUsername);
  if (!username) return { clusters: [], activities: [], crossAccounts: [], accountsChecked: 0 };
  const db = createAdminClient();

  const [acts, pairs, cross, looked] = await Promise.all([
    db
      .from("activities")
      .select("id, type, author, repo, text, url, created_at")
      .eq("author", username)
      .order("created_at", { ascending: false }),
    // One row per activity (not per pair) so the 1000-row API cap can never truncate clusters.
    db.rpc("similar_neighbors", { p_author: username, p_threshold: SIMILARITY_THRESHOLD }),
    // One row per OTHER author (summarised in SQL), so the 1000-row API cap can't truncate it.
    // Only accounts already looked up (stored in our database) can match.
    db.rpc("cross_account_summary", { p_author: username, p_threshold: SIMILARITY_THRESHOLD }),
    db.from("lookups").select("username", { count: "exact", head: true }).neq("username", username),
  ]);
  if (acts.error) throw new LookupError(`Database error: ${acts.error.message}`);
  if (pairs.error) throw new LookupError(`Database error: ${pairs.error.message}`);
  if (cross.error) throw new LookupError(`Database error: ${cross.error.message}`);

  const activities = (acts.data ?? []) as Activity[];
  const neighborRows = (pairs.data ?? []) as { id: string; neighbors: string[] }[];
  const edges: SimilarPair[] = neighborRows.flatMap((r) =>
    r.neighbors.map((b) => ({ a_id: r.id, b_id: b, similarity: SIMILARITY_THRESHOLD })),
  );
  const { clusters, clusterOf } = buildClusters(activities, edges);
  return {
    clusters,
    activities: activities.map((a) => ({ ...a, clusterId: clusterOf.get(a.id) ?? null })),
    crossAccounts: toCrossAccounts((cross.data ?? []) as Parameters<typeof toCrossAccounts>[0], username),
    accountsChecked: looked.count ?? 0,
  };
}
