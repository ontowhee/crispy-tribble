/**
 * Assembles the five signals for one account. Pure: the three SQL signals arrive as already-fetched rows (see rpc.ts), the
 * two text signals are computed here from the account's activities.
 *
 * Invariants (tested):
 *  - always five signals in a fixed order; a plain list, with no score, total or verdict;
 *  - a signal below its minimum sample, or missing, is "insufficient" and never notable;
 *  - a notable signal always has evidence to show (no evidence, no marker);
 *  - wording is neutral and every signal carries a caveat (summaries.ts).
 */
import { genericTextSignal } from "./generic-text";
import { repetitionSignal } from "./repetition";
import { CAVEATS, LABELS, MIN_SAMPLE, SIGNAL_ORDER, summarize } from "./summaries";
import type { SignalId, SignalResult, SignalRow, TextActivity } from "./types";

export type SqlSignalRows = { accountAge: SignalRow | null; heatmap: SignalRow | null; burst: SignalRow | null };
export type AssembleInput = { sql: SqlSignalRows; activities: TextActivity[] };

function finish(id: SignalId, row: SignalRow | null): SignalResult {
  const base = { id, label: LABELS[id], caveat: CAVEATS[id], minSample: MIN_SAMPLE[id] };
  if (!row) {
    return { ...base, status: "insufficient", value: null, summary: "not available", notable: false, sampleN: 0, evidence: [] };
  }
  if (!row.sufficient) {
    return {
      ...base,
      status: "insufficient",
      value: null,
      summary: `not enough data (${row.sampleN} of ${MIN_SAMPLE[id]})`,
      notable: false,
      sampleN: row.sampleN,
      evidence: [],
    };
  }
  return {
    ...base,
    status: "ok",
    value: row.value,
    summary: summarize(id, row),
    notable: row.notable && row.evidence.length > 0,
    sampleN: row.sampleN,
    evidence: row.evidence,
    ...(row.grid ? { grid: row.grid } : {}),
  };
}

export function assembleSignals({ sql, activities }: AssembleInput): SignalResult[] {
  const rows: Record<SignalId, SignalRow | null> = {
    account_age: sql.accountAge,
    activity_heatmap: sql.heatmap,
    burst_timing: sql.burst,
    repetition: repetitionSignal(activities),
    generic_text: genericTextSignal(activities),
  };
  return SIGNAL_ORDER.map((id) => finish(id, rows[id]));
}
