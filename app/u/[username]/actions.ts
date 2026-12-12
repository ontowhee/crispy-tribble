"use server";

import { revalidatePath } from "next/cache";
import { MESSAGES } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { submitVote } from "@/lib/votes";

export type VoteState = { ok?: boolean; error?: string };

export async function castVote(_prev: VoteState, formData: FormData): Promise<VoteState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const reporter = data.user?.user_metadata?.user_name as string | undefined;
  if (!data.user || !reporter) return { error: MESSAGES.signedOut };

  // The reporter's identity comes ONLY from the server-side session; anything the browser sends
  // about who is voting is ignored. The database enforces the same rule (RLS).
  const reportedUsername = String(formData.get("reportedUsername") ?? "");
  // Votes attach to the numeric GitHub id. It is read from the server's own lookups table (written when the page
  // looked the account up), never from the browser.
  const { data: lookup } = await supabase
    .from("lookups")
    .select("github_user_id")
    .eq("username", reportedUsername.trim().toLowerCase())
    .maybeSingle();
  const result = await submitVote(supabase, {
    reportedUsername,
    reportedUserId: Number(lookup?.github_user_id),
    repo: String(formData.get("repo") ?? ""),
    verdict: String(formData.get("verdict") ?? ""),
    note: String(formData.get("note") ?? ""),
    reporterUsername: reporter,
  });
  if (!result.ok) return { error: result.error };

  revalidatePath(`/u/${reportedUsername.toLowerCase()}`);
  return { ok: true };
}
