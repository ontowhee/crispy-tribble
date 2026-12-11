import type { Cluster } from "@/lib/cluster";
import { TYPE_LABEL, shortDate } from "./activity-labels";

export function ClusterCard({ cluster }: { cluster: Cluster }) {
  return (
    <div id={cluster.id} className="rounded-lg border border-amber-500/50 bg-amber-500/5 p-4 scroll-mt-4">
      <p className="mb-2 text-sm font-semibold">
        🔁 Posted {cluster.count}× across {cluster.repoCount} repo{cluster.repoCount === 1 ? "" : "s"}
      </p>
      {/* Plain text: React escapes it, so markup in comments is never rendered as HTML. */}
      <p className="mb-3 line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">
        {cluster.sample}
      </p>
      <ul className="space-y-1 text-xs">
        {cluster.items.map((item) => (
          <li key={item.id} className="flex flex-wrap gap-x-2">
            <span className="text-muted-foreground">{shortDate(item.created_at)}</span>
            <span>{TYPE_LABEL[item.type]}</span>
            <a href={item.url} target="_blank" rel="noreferrer" className="underline">
              {item.repo}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
