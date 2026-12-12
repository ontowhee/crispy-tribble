/**
 * Bot / not-bot votes (rows in the `reports` table).
 *
 * Rules (mirrored by constraints and RLS in the database, which are the real enforcement):
 * - verdict is "bot" or "not_bot"
 * - the voted-on account must be a valid GitHub username (lowercased before storing) and carry its numeric GitHub id
 * - repo must look like "owner/repo"
 * - note is optional, at most 500 characters
 * - you can't vote on yourself (any letter case, either verdict)
 * - one vote per voter, per account, per repo (a second vote is rejected; editing is in the backlog)
 */
import { normalizeUsername } from "./username";

export type Verdict = "bot" | "not_bot";

export type VoteInput = {
  reportedUsername: string;
  /** Numeric GitHub id of the voted-on account: votes attach to the id, the login is display only. */
  reportedUserId: number;
  repo: string;
  verdict: string;
  note?: string | null;
  reporterUsername: string;
};

export type ValidVote = {
  reportedUsername: string; // lowercased
  reportedUserId: number;
  repo: string;
  verdict: Verdict;
  note: string | null;
  reporterUsername: string;
};

export type Vote = {
  id: number;
  reported_username: string;
  reported_user_id: number | null; // null on phase 1 votes nobody has claimed yet
  repo: string;
  reporter_username: string;
  verdict: Verdict;
  note: string | null;
  created_at: string;
};

export const MAX_NOTE_LENGTH = 500;
const REPO_RE = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export const MESSAGES = {
  signedOut: "Sign in with GitHub to vote.",
  repo: "Use the owner/repo format.",
  verdict: "Choose Bot or Not a bot.",
  note: `Keep the note under ${MAX_NOTE_LENGTH} characters.`,
  username: "That isn't a valid GitHub username.",
  identity: "Couldn't identify that GitHub account. Reload the page and try again.",
  self: "You can't vote on yourself.",
  duplicate: "You already voted on this account for this repo.",
  failed: "Couldn't save your vote. Please try again.",
} as const;

export function validateVote(input: VoteInput): { ok: true; vote: ValidVote } | { ok: false; error: string } {
  const reported = normalizeUsername(input.reportedUsername);
  if (!reported) return { ok: false, error: MESSAGES.username };
  if (!Number.isInteger(input.reportedUserId) || input.reportedUserId <= 0) return { ok: false, error: MESSAGES.identity };
  if (reported === input.reporterUsername.trim().toLowerCase()) return { ok: false, error: MESSAGES.self };
  if (input.verdict !== "bot" && input.verdict !== "not_bot") return { ok: false, error: MESSAGES.verdict };
  const repo = input.repo.trim();
  if (!REPO_RE.test(repo)) return { ok: false, error: MESSAGES.repo };
  const note = (input.note ?? "").trim();
  if (note.length > MAX_NOTE_LENGTH) return { ok: false, error: MESSAGES.note };
  return {
    ok: true,
    vote: {
      reportedUsername: reported,
      reportedUserId: input.reportedUserId,
      repo,
      verdict: input.verdict,
      note: note || null,
      reporterUsername: input.reporterUsername,
    },
  };
}

export function tally(votes: Pick<Vote, "verdict">[]): { bot: number; notBot: number } {
  let bot = 0;
  let notBot = 0;
  for (const v of votes) {
    if (v.verdict === "bot") bot++;
    else notBot++;
  }
  return { bot, notBot };
}
