import type { Vote } from "@/lib/reports";
import { shortDate } from "./activity-labels";

export function VotesList({ votes, currentLogin }: { votes: Vote[]; currentLogin: string }) {
  if (votes.length === 0) {
    return <p className="text-sm text-muted-foreground">No votes yet. Be the first.</p>;
  }
  return (
    <ul className="space-y-2">
      {votes.map((v) => (
        <li key={v.id} className="rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{v.verdict === "bot" ? "🚩 Bot" : "✅ Not a bot"}</span>
            <span className="text-muted-foreground">by</span>
            <a href={`https://github.com/${v.reporter_username}`} target="_blank" rel="noreferrer" className="font-medium underline">
              @{v.reporter_username}
            </a>
            <span className="text-muted-foreground">for</span>
            <a href={`https://github.com/${v.repo}`} target="_blank" rel="noreferrer" className="underline">
              {v.repo}
            </a>
            {v.reported_username !== currentLogin && (
              <span className="text-xs text-muted-foreground">(cast when the account was @{v.reported_username})</span>
            )}
            <span className="ml-auto text-xs text-muted-foreground">{shortDate(v.created_at)}</span>
          </div>
          {/* Plain text: React escapes it. */}
          {v.note && <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{v.note}</p>}
        </li>
      ))}
    </ul>
  );
}
