/**
 * Cross-account matches: other accounts in OUR database that posted text similar to this account's.
 * The SQL function cross_account_summary does the heavy lifting (one row per other author);
 * this pure function validates the rows, drops the looked-up account defensively, and sorts them.
 */
export type CrossExample = { repo: string; url: string };
export type CrossAccount = { author: string; matchCount: number; examples: CrossExample[] };

type SummaryRow = { other_author: string; match_count: number; examples: CrossExample[] | null };

export function toCrossAccounts(rows: SummaryRow[], self: string): CrossAccount[] {
  return rows
    .filter((r) => r.other_author !== self.toLowerCase() && r.match_count > 0)
    .map((r) => ({
      author: r.other_author,
      matchCount: r.match_count,
      examples: (r.examples ?? []).slice(0, 3),
    }))
    .sort((a, b) => b.matchCount - a.matchCount || a.author.localeCompare(b.author));
}
