import { tally, type Vote } from "@/lib/reports";

export function VoteTally({ votes }: { votes: Vote[] }) {
  const t = tally(votes);
  return (
    <p className="mt-3 text-sm font-medium" aria-label="Votes from other users">
      <span>🚩 {t.bot} bot</span>
      <span className="mx-2 text-muted-foreground">·</span>
      <span>✅ {t.notBot} not bot</span>
      <span className="ml-2 font-normal text-muted-foreground">
        {votes.length === 0 ? "(no votes yet)" : `(${votes.length} vote${votes.length === 1 ? "" : "s"})`}
      </span>
    </p>
  );
}
