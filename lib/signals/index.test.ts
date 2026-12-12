import { describe, expect, it } from "vitest";
import { SIGNAL_CONFIG } from "./config";
import { botLike, humanLike, sparse } from "./fixtures";
import { assembleSignals } from "./index";

const ORDER = ["account_age", "activity_heatmap", "burst_timing", "repetition", "generic_text"];
// "bot" as a whole word, "spam" or "fake": neutral wording only.
const FORBIDDEN = /\b(bots?|spam|fake)\b/i;

describe("assembleSignals", () => {
  it("FIRST TEST: a sparse account (4 activities) shows 'not enough data' for all five signals, none notable", () => {
    const signals = assembleSignals(sparse());
    expect(signals.map((s) => s.status)).toEqual(Array(5).fill("insufficient"));
    expect(signals.every((s) => !s.notable)).toBe(true);
    const minSamples = [
      SIGNAL_CONFIG.accountAge.minActivities,
      SIGNAL_CONFIG.heatmap.minActivities,
      SIGNAL_CONFIG.burst.minActivities,
      SIGNAL_CONFIG.repetition.minTexts,
      SIGNAL_CONFIG.genericText.minTexts,
    ];
    signals.forEach((s, i) => {
      expect(s.minSample).toBe(minSamples[i]);
      expect(s.summary).toBe(`not enough data (4 of ${minSamples[i]})`);
    });
  });

  it("a bot-like account shows all five signals as notable, each with evidence", () => {
    const signals = assembleSignals(botLike());
    expect(signals.map((s) => s.status)).toEqual(Array(5).fill("ok"));
    expect(signals.map((s) => s.notable)).toEqual(Array(5).fill(true));
    for (const s of signals) expect(s.evidence.length, s.id).toBeGreaterThan(0);
  });

  it("a human-like account shows all five signals as ok and none notable", () => {
    const signals = assembleSignals(humanLike());
    expect(signals.map((s) => s.status)).toEqual(Array(5).fill("ok"));
    expect(signals.map((s) => s.notable)).toEqual(Array(5).fill(false));
  });

  it("always returns the five signals in the same fixed order", () => {
    for (const f of [sparse(), botLike(), humanLike()]) {
      expect(assembleSignals(f).map((s) => s.id)).toEqual(ORDER);
    }
  });

  it("never reports a signal as notable when its row is not sufficient", () => {
    const f = botLike();
    f.sql.heatmap = { ...f.sql.heatmap!, sufficient: false, notable: true };
    const heatmap = assembleSignals(f)[1];
    expect(heatmap.status).toBe("insufficient");
    expect(heatmap.notable).toBe(false);
  });

  it("never reports a notable signal that has no evidence to show", () => {
    const f = botLike();
    f.sql.burst = { ...f.sql.burst!, evidence: [] };
    const burst = assembleSignals(f)[2];
    expect(burst.status).toBe("ok");
    expect(burst.notable).toBe(false);
  });

  it("uses neutral wording and gives every signal a caveat, in every state", () => {
    for (const f of [sparse(), botLike(), humanLike()]) {
      for (const s of assembleSignals(f)) {
        expect(s.summary, s.id).not.toMatch(FORBIDDEN);
        expect(s.caveat, s.id).not.toMatch(FORBIDDEN);
        expect(s.label, s.id).not.toMatch(FORBIDDEN);
        expect(s.caveat.length, s.id).toBeGreaterThan(20);
      }
    }
  });

  it("has no aggregate: a plain list of signals, with no score, total or verdict on any of them", () => {
    const signals = assembleSignals(botLike());
    expect(Array.isArray(signals)).toBe(true);
    for (const s of signals) {
      for (const key of Object.keys(s)) expect(key).not.toMatch(/score|total|verdict|likelihood/i);
    }
  });

  it("is deterministic", () => {
    expect(assembleSignals(botLike())).toEqual(assembleSignals(botLike()));
  });

  it("a missing SQL row makes only that signal 'not available'; the other four are unaffected", () => {
    const f = botLike();
    f.sql.accountAge = null;
    const signals = assembleSignals(f);
    expect(signals[0].status).toBe("insufficient");
    expect(signals[0].summary).toBe("not available");
    expect(signals[0].notable).toBe(false);
    expect(signals.slice(1).map((s) => s.notable)).toEqual([true, true, true, true]);
  });
});
