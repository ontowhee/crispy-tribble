import type { RelationshipRow } from "@/lib/relationships";

export function RelationshipsList({ rows }: { rows: RelationshipRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No repositories found.</p>;
  return (
    <ul className="divide-y rounded-lg border text-sm">
      {rows.map((r) => (
        <li key={r.repo} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
          <a href={`https://github.com/${r.repo}`} target="_blank" rel="noreferrer" className="font-medium underline">
            {r.repo}
          </a>
          <span className="text-muted-foreground">
            {r.activityCount} {r.activityCount === 1 ? "activity" : "activities"}
          </span>
          <span className="ml-auto flex gap-3">
            {r.botVotes > 0 && <span title="Bot votes">🚩 {r.botVotes}</span>}
            {r.notBotVotes > 0 && <span title="Not-bot votes">✅ {r.notBotVotes}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
