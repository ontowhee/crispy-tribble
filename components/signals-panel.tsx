import type { EvidenceItem, SignalResult } from "@/lib/signals/types";
import { Badge } from "@/components/ui/badge";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Only link to GitHub-style https URLs, whatever the data says. */
const safeUrl = (url?: string) => (url && /^https:\/\//i.test(url) ? url : undefined);

function Evidence({ item }: { item: EvidenceItem }) {
  const url = safeUrl(item.url);
  const other = safeUrl(item.otherUrl);
  return (
    <li className="break-words">
      {/* Plain text: React escapes it, so markup in comments is never rendered as HTML. */}
      <span>{item.label}</span>
      {url && (
        <>
          {" "}
          <a href={url} target="_blank" rel="noreferrer" className="underline">
            view
          </a>
        </>
      )}
      {other && (
        <>
          {" · "}
          <a href={other} target="_blank" rel="noreferrer" className="underline">
            other
          </a>
        </>
      )}
    </li>
  );
}

function Grid({ grid }: { grid: number[][] }) {
  const max = Math.max(1, ...grid.flat());
  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-0.5 text-[10px]" aria-label="Activity counts by weekday and hour of day (UTC)">
        <thead>
          <tr>
            <th />
            {Array.from({ length: 24 }, (_, h) => (
              <th key={h} className="w-4 font-normal text-muted-foreground">
                {h % 6 === 0 ? h : ""}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.map((row, d) => (
            <tr key={d}>
              <th className="pr-1 text-right font-normal text-muted-foreground">{WEEKDAYS[d]}</th>
              {row.map((count, h) => (
                <td
                  key={h}
                  title={`${WEEKDAYS[d]} ${String(h).padStart(2, "0")}:00 UTC: ${count}`}
                  className="h-4 w-4 rounded-sm border"
                  style={{ backgroundColor: count ? `rgb(120 120 120 / ${0.15 + (0.85 * count) / max})` : undefined }}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SignalCard({ signal }: { signal: SignalResult }) {
  const insufficient = signal.status === "insufficient";
  return (
    <li
      className={`rounded-lg border p-4 ${signal.notable ? "border-amber-500/50 bg-amber-500/5" : ""}`}
      data-signal={signal.id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{signal.label}</h3>
        {signal.notable && <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">worth checking</Badge>}
      </div>
      <p className={`mt-1 text-sm ${insufficient ? "text-muted-foreground" : ""}`}>{signal.summary}</p>
      <p className="mt-1 text-xs text-muted-foreground">{signal.caveat}</p>
      {!insufficient && signal.evidence.length > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer font-medium">Evidence ({signal.evidence.length})</summary>
          <div className="mt-2 space-y-2">
            {signal.grid && <Grid grid={signal.grid} />}
            {(!signal.grid || signal.evidence.length > 1) && (
              <ul className="list-disc space-y-1 pl-4">
                {signal.evidence.map((item, i) => (
                  <Evidence key={i} item={item} />
                ))}
              </ul>
            )}
          </div>
        </details>
      )}
    </li>
  );
}

export function SignalsPanel({ signals }: { signals: SignalResult[] }) {
  return (
    <section aria-labelledby="signals-heading">
      <h2 id="signals-heading" className="mb-1 text-xl font-semibold">
        Signals
      </h2>
      <p className="mb-3 text-xs text-muted-foreground">
        These are signals, not a verdict. A marker only means the number crossed a threshold; open the evidence and judge for
        yourself. Each signal needs a minimum amount of public activity, and GitHub only shares roughly the last 90 days of events.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {signals.map((s) => (
          <SignalCard key={s.id} signal={s} />
        ))}
      </ul>
    </section>
  );
}
