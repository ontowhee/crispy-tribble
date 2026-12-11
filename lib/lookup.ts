import "server-only";
import { parseEvents, parsePRs, sortActivities } from "./activities";
import { isKnownBot } from "./bots";
import { embedTexts } from "./embed";
import { GitHubError, getPublicEvents, getUser, searchUserPRs } from "./github";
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
    const [events, prs] = await Promise.all([getPublicEvents(username), searchUserPRs(username)]);
    const activities = sortActivities([...parseEvents(events), ...parsePRs(prs, username)]);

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
