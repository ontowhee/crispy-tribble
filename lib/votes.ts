/**
 * Database side of voting. Takes a Supabase client that is signed in AS THE VOTER (the session client),
 * never the admin client, so Row Level Security applies: the database itself only accepts a vote whose
 * reporter_id is the caller's user id and whose reporter_username is the caller's GitHub username.
 * Relative imports and no server-only on purpose: this file is exercised directly from scripts.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { MESSAGES, type Vote, type VoteInput, validateVote } from "./reports";

export async function submitVote(
  supabase: SupabaseClient,
  input: VoteInput,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const checked = validateVote(input);
  if (!checked.ok) return checked;
  const v = checked.vote;

  // reporter_id is deliberately NOT sent: the column defaults to auth.uid() and RLS requires it.
  const { error } = await supabase.from("reports").insert({
    reported_username: v.reportedUsername,
    reported_user_id: v.reportedUserId,
    repo: v.repo,
    verdict: v.verdict,
    note: v.note,
    reporter_username: v.reporterUsername,
  });

  if (!error) return { ok: true };
  if (error.code === "23505") return { ok: false, error: MESSAGES.duplicate };
  if (error.code === "23514") return { ok: false, error: MESSAGES.self }; // reports_no_self_vote, or the id-based self-vote trigger
  if (error.code === "P0001") return { ok: false, error: MESSAGES.identity }; // id does not match the looked-up account
  return { ok: false, error: MESSAGES.failed }; // includes RLS rejections (42501)
}

/**
 * All votes about an account, newest first. Votes are public. They attach to the numeric GitHub id, so they survive a
 * rename; phase 1 votes nobody has claimed yet (no id) are found by login.
 */
export async function getVotes(supabase: SupabaseClient, userId: number, login: string): Promise<Vote[]> {
  const [byId, legacy] = await Promise.all([
    supabase.rpc("account_votes", { p_user_id: userId }),
    supabase.rpc("account_votes_legacy", { p_login: login }),
  ]);
  if (byId.error) throw new Error(`Database error: ${byId.error.message}`);
  if (legacy.error) throw new Error(`Database error: ${legacy.error.message}`);
  const rows = [...((byId.data ?? []) as Vote[]), ...((legacy.data ?? []) as Vote[])];
  return rows
    .map((v) => ({
      id: v.id,
      reported_username: v.reported_username,
      reported_user_id: v.reported_user_id ?? null,
      repo: v.repo,
      reporter_username: v.reporter_username,
      verdict: v.verdict,
      note: v.note,
      created_at: v.created_at,
    }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}
