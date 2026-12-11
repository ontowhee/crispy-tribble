import Link from "next/link";
import type { CrossAccount } from "@/lib/cross";

export function CrossAccounts({ accounts, checked }: { accounts: CrossAccount[]; checked: number }) {
  if (accounts.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No other accounts in our database posted similar text ({checked} account{checked === 1 ? "" : "s"} checked).
        Only accounts that have been looked up here can match.
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {accounts.map((a) => (
        <li key={a.author} className="rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3">
            <Link href={`/u/${a.author}`} className="font-medium underline">
              @{a.author}
            </Link>
            <span className="text-muted-foreground">
              {a.matchCount} similar {a.matchCount === 1 ? "post" : "posts"}
            </span>
          </div>
          <ul className="mt-2 space-y-1 text-muted-foreground">
            {a.examples.map((e) => (
              <li key={e.url}>
                <a href={e.url} target="_blank" rel="noreferrer" className="underline">
                  {e.repo}
                </a>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
