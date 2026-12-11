/**
 * Relationships: for one account, every repo it was active in (from stored activities) and/or was voted on for,
 * with bot / not-bot vote counts. Pure function, no I/O.
 */
export type RelationshipRow = {
  repo: string;
  activityCount: number;
  botVotes: number;
  notBotVotes: number;
};

export function buildRelationships(
  activities: { repo: string }[],
  votes: { repo: string; verdict: "bot" | "not_bot" }[],
): RelationshipRow[] {
  const rows = new Map<string, RelationshipRow>();
  // GitHub repo names are case-insensitive: group case-insensitively, display the first spelling seen.
  const row = (repo: string) => {
    const key = repo.toLowerCase();
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { repo, activityCount: 0, botVotes: 0, notBotVotes: 0 }));
    return r;
  };
  for (const a of activities) row(a.repo).activityCount++;
  for (const v of votes) {
    if (v.verdict === "bot") row(v.repo).botVotes++;
    else row(v.repo).notBotVotes++;
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.activityCount - a.activityCount ||
      b.botVotes + b.notBotVotes - (a.botVotes + a.notBotVotes) ||
      a.repo.localeCompare(b.repo),
  );
}
