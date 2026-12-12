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
  if (error.code === "23514") return { ok: false, error: MESSAGES.self }; // reports_no_self_vote
  return { ok: false, error: MESSAGES.failed }; // includes RLS rejections (42501)
}

/** All votes about an account, newest first. Votes are public. */
export async function getVotes(supabase: SupabaseClient, reportedUsername: string): Promise<Vote[]> {
  const { data, error } = await supabase
    .from("reports")
    .select("id, reported_username, reported_user_id, repo, reporter_username, verdict, note, created_at")
    .eq("reported_username", reportedUsername.toLowerCase())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Database error: ${error.message}`);
  return (data ?? []) as Vote[];
}
