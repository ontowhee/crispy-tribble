import type { Cluster } from "@/lib/cluster";
import type { ResultActivity } from "@/lib/lookup";
import { TYPE_LABEL, shortDate } from "./activity-labels";

const PREVIEW_CHARS = 600;
const PREVIEW_LINES = 8;

function preview(text: string): string | null {
  const lines = text.split("\n");
  if (text.length <= PREVIEW_CHARS && lines.length <= PREVIEW_LINES) return null;
  return lines.slice(0, PREVIEW_LINES).join("\n").slice(0, PREVIEW_CHARS) + "…";
}

export function ActivityList({
  activities,
  clusters,
}: {
  activities: ResultActivity[];
  clusters: Cluster[];
}) {
  const sizeOf = new Map(clusters.map((c) => [c.id, c.count]));
  return (
    <ul className="space-y-3">
      {activities.map((a) => {
        const short = preview(a.text);
        return (
          <li key={a.id} className="rounded-lg border p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded bg-muted px-2 py-0.5 font-medium">{TYPE_LABEL[a.type]}</span>
              <span className="font-medium">{a.repo}</span>
              <span className="text-muted-foreground">{shortDate(a.created_at)}</span>
              {a.clusterId && (
                <a
                  href={`#${a.clusterId}`}
                  className="rounded bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300"
                >
                  🔁 repeated ×{sizeOf.get(a.clusterId)}
                </a>
              )}
              <a href={a.url} target="_blank" rel="noreferrer" className="ml-auto underline">
                view on GitHub ↗
              </a>
            </div>
            {/* Original text, rendered as plain text (never HTML). */}
            {short ? (
              <details>
                <summary className="cursor-pointer list-none">
                  <p className="whitespace-pre-wrap break-words text-sm">{short}</p>
                  <span className="text-xs underline">Show full text</span>
                </summary>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.text}</p>
              </details>
            ) : (
              <p className="whitespace-pre-wrap break-words text-sm">{a.text}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
