import { describe, expect, it } from "vitest";
import { SIGNAL_CONFIG } from "./config";

function numbers(obj: unknown, path = ""): [string, number][] {
  if (typeof obj === "number") return [[path, obj]];
  if (obj && typeof obj === "object" && !Array.isArray(obj)) {
    return Object.entries(obj).flatMap(([k, v]) => numbers(v, path ? `${path}.${k}` : k));
  }
  return [];
}

describe("SIGNAL_CONFIG", () => {
  it("every minimum and threshold is a positive number (guards against typos)", () => {
    const all = numbers(SIGNAL_CONFIG);
    expect(all.length).toBeGreaterThan(10);
    for (const [path, n] of all) {
      expect(Number.isFinite(n), path).toBe(true);
      expect(n, path).toBeGreaterThan(0);
    }
  });

  it("percentages are at most 100 and similarity is a cosine in (0, 1]", () => {
    expect(SIGNAL_CONFIG.repetition.notableSharePct).toBeLessThanOrEqual(100);
    expect(SIGNAL_CONFIG.genericText.notableSharePct).toBeLessThanOrEqual(100);
    expect(SIGNAL_CONFIG.repetition.similarity).toBeLessThanOrEqual(1);
  });

  it("the boilerplate phrase list is non-empty, lowercase and has no duplicates", () => {
    const phrases = SIGNAL_CONFIG.genericText.phrases;
    expect(phrases.length).toBeGreaterThan(0);
    expect(new Set(phrases).size).toBe(phrases.length);
    for (const p of phrases) expect(p).toBe(p.toLowerCase());
  });
});
