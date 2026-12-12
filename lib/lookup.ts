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
import {
  GitHubError,
  type GitHubUser,
  getPublicEvents,
  getUser,
  getUserIssueComments,
  searchUserPRs,
} from "./github";
import { createAdminClient } from "./supabase/admin";
import { getSignals, type RpcClient } from "./signals/rpc";
import type { SignalResult } from "./signals/types";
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
 * - Identity is the numeric GitHub user id. Every activity row gets author_id; rows already stored (same GitHub
 *   object id) follow the account to its current login, and claim_identity gives phase 1 rows (null id) written
 *   under this login to the id that holds it now. A lookups row without an id (phase 1) is treated as a cache miss.
 */

export const CACHE_MINUTES = 10;

export type LookupStatus =
  | { status: "invalid" }
  | { status: "not_found" }
  | { status: "bot"; login: string }
  | { status: "cached"; username: string; userId: number; login: string }
  | { status: "empty"; username: string; userId: number; login: string }
  | { status: "fetched"; username: string; userId: number; login: string; total: number; embedded: number };

export class LookupError extends Error {}

export async function runLookup(rawUsername: string): Promise<LookupStatus> {
  const username = normalizeUsername(rawUsername);
  if (!username) return { status: "invalid" };
  if (isKnownBot(username)) return { status: "bot", login: username };

  const db = createAdminClient();

  // a) cache
  const { data: lookup } = await db
    .from("lookups")
    .select("fetched_at, github_user_id, login")
    .eq("username", username)
    .maybeSingle();
  if (
    lookup?.github_user_id != null &&
    Date.now() - new Date(lookup.fetched_at).getTime() < CACHE_MINUTES * 60_000
  ) {
    console.log(`[lookup] ${username}: cache hit`);
    return {
      status: "cached",
      username,
      userId: Number(lookup.github_user_id),
      login: lookup.login ?? username,
    };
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
      await markFetched(username, user);
      return { status: "empty", username, userId: user.id, login: user.login };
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

    // Rows we already hold (same GitHub object id) follow the account: its current login and id.
    const haveIds = [...have];
    const chunks: string[][] = [];
    for (let i = 0; i < haveIds.length; i += 200) chunks.push(haveIds.slice(i, i + 200));
    const followed = await Promise.all(
      chunks.map((ids) => db.from("activities").update({ author: username, author_id: user.id }).in("id", ids)),
    );
    const followErr = followed.find((r) => r.error)?.error;
    if (followErr) throw new LookupError(`Database error: ${followErr.message}`);
    await markFetched(username, user);

    return {
      status: "fetched",
      username,
      userId: user.id,
      login: user.login,
      total: activities.length,
      embedded: fresh.length,
    };
  } catch (err) {
    if (err instanceof GitHubError || err instanceof LookupError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[lookup] ${username}: failed`, message);
    throw new LookupError(`Lookup failed: ${message}`);
  }
}

async function markFetched(username: string, user: GitHubUser) {
  const db = createAdminClient();
  const { error } = await db.from("lookups").upsert(
    {
      username,
      fetched_at: new Date().toISOString(),
      github_user_id: user.id,
      login: user.login,
      account_created_at: user.createdAt,
    },
    { onConflict: "username" },
  );
  if (error) throw new LookupError(`Database error: ${error.message}`);
  // Give phase 1 rows (no id yet) written under this login to the id that holds it now.
  const { error: claimErr } = await db.rpc("claim_identity", { p_user_id: user.id, p_login: username });
  if (claimErr) throw new LookupError(`Database error: ${claimErr.message}`);
}

// ---------------------------------------------------------------------------
// Reading results (after runLookup has refreshed the data)
// ---------------------------------------------------------------------------

export type ResultActivity = Activity & { clusterId: string | null };

export type LookupResults = {
  /** The five signals, computed on page load from the stored activities; nothing is stored. */
  signals: SignalResult[];
  /** Other logins this account (same numeric id) has appeared under, for the "formerly" note. */
  formerLogins: string[];
  clusters: Cluster[];
  activities: ResultActivity[]; // newest first, full text
  crossAccounts: CrossAccount[]; // other accounts with similar text (only accounts already in our database can match)
  accountsChecked: number; // other accounts in our database
};

export async function getResults(rawUsername: string, userId: number): Promise<LookupResults> {
  const username = normalizeUsername(rawUsername);
  if (!username) return { signals: [], formerLogins: [], clusters: [], activities: [], crossAccounts: [], accountsChecked: 0 };
  const db = createAdminClient();

  const [acts, pairs, cross, looked, former] = await Promise.all([
    db
      .from("activities")
      .select("id, type, author, author_id, repo, text, url, created_at")
      .eq("author_id", userId)
      .order("created_at", { ascending: false }),
    // One row per activity (not per pair) so the 1000-row API cap can never truncate clusters.
    db.rpc("similar_neighbors_by_id", { p_user_id: userId, p_threshold: SIMILARITY_THRESHOLD }),
    // One row per OTHER author (summarised in SQL), so the 1000-row API cap can't truncate it.
    // Only accounts already looked up (stored in our database) can match.
    db.rpc("cross_account_summary_by_id", { p_user_id: userId, p_threshold: SIMILARITY_THRESHOLD }),
    db.from("lookups").select("username", { count: "exact", head: true }).neq("username", username),
    db.rpc("former_logins", { p_user_id: userId, p_current_login: username }),
  ]);
  if (former.error) throw new LookupError(`Database error: ${former.error.message}`);
  if (acts.error) throw new LookupError(`Database error: ${acts.error.message}`);
  if (pairs.error) throw new LookupError(`Database error: ${pairs.error.message}`);
  if (cross.error) throw new LookupError(`Database error: ${cross.error.message}`);

  const activities = (acts.data ?? []) as Activity[];
  const neighborRows = (pairs.data ?? []) as { id: string; neighbors: string[] }[];
  const edges: SimilarPair[] = neighborRows.flatMap((r) =>
    r.neighbors.map((b) => ({ a_id: r.id, b_id: b, similarity: SIMILARITY_THRESHOLD })),
  );
  const { clusters, clusterOf } = buildClusters(activities, edges);
  const signals = await getSignals(db as unknown as RpcClient, userId, activities);
  return {
    signals,
    formerLogins: (former.data ?? []) as string[],
    clusters,
    activities: activities.map((a) => ({ ...a, clusterId: clusterOf.get(a.id) ?? null })),
    crossAccounts: toCrossAccounts((cross.data ?? []) as Parameters<typeof toCrossAccounts>[0], username),
    accountsChecked: looked.count ?? 0,
  };
}
