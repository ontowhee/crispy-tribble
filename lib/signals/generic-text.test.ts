import { describe, expect, it } from "vitest";
import { genericTextSignal, isGeneric } from "./generic-text";

type A = { id: string; repo: string; url: string; text: string; created_at: string };

const act = (i: number, text: string): A => ({
  id: `g${i}`,
  repo: `o/r${i % 3}`,
  url: `https://example.test/g/${i}`,
  text,
  created_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(),
});

const generic = (i: number) => act(i, `Great project, thanks for sharing this with everyone number ${i}!`);
const substantive = (i: number) =>
  act(i, `The retry loop in worker ${i} swallows the timeout error before the caller can see it, so the queue stalls silently.`);

describe("isGeneric", () => {
  it("matches boilerplate phrases, ignoring case and punctuation", () => {
    expect(isGeneric("Great project, thanks for sharing this with the community!")).toBe(true);
    expect(isGeneric("GREAT   PROJECT!!! keep going folks, truly")).toBe(true);
    expect(isGeneric("LGTM, ship it whenever you are ready to merge")).toBe(true);
  });

  it("treats a short text with no code reference as generic", () => {
    expect(isGeneric("Okay sounds fine to me")).toBe(true);
  });

  it("does not treat the same short text as generic when it has a code reference", () => {
    expect(isGeneric("See `config.ts` for that")).toBe(false);
    expect(isGeneric("Fixed in #123 already ok")).toBe(false);
    expect(isGeneric("Moved to src/lib/cache.ts today")).toBe(false);
  });

  it("does not mistake 'and/or' or 'yes/no' for a path: a short text with them is still generic", () => {
    expect(isGeneric("thanks yes/no great people")).toBe(true);
    expect(isGeneric("sounds good and/or fine")).toBe(true);
    expect(isGeneric("Moved to lib/cache today")).toBe(true);
    expect(isGeneric("Moved to src/lib/cache today")).toBe(false);
  });

  it("treats a link-only text as generic", () => {
    expect(isGeneric("https://example.com/some/long/path/to/a/page")).toBe(true);
    expect(isGeneric("https://example.com/a https://example.com/b")).toBe(true);
  });

  it("does not treat a longer text with no phrase, code reference or link-only shape as generic", () => {
    expect(isGeneric("The retry loop swallows the timeout error before the caller can see it")).toBe(false);
  });

  it("does not match a phrase inside a longer word", () => {
    expect(isGeneric("The greatproject folder holds the build scripts for the entire monorepo layout")).toBe(false);
  });
});

describe("genericTextSignal", () => {
  it("is notable at 60% generic and lists the generic texts as evidence", () => {
    const r = genericTextSignal([...Array.from({ length: 6 }, (_, i) => generic(i)), ...Array.from({ length: 4 }, (_, i) => substantive(10 + i))]);
    expect(r.sufficient).toBe(true);
    expect(r.value.sharePct).toBe(60);
    expect(r.notable).toBe(true);
    expect(r.evidence).toHaveLength(6);
    expect(r.evidence[0].url).toMatch(/^https:\/\/example\.test\/g\//);
    expect(r.evidence[0].label.length).toBeLessThanOrEqual(120);
  });

  it("is not notable at 40% and is notable at exactly 50%", () => {
    const forty = genericTextSignal([...Array.from({ length: 4 }, (_, i) => generic(i)), ...Array.from({ length: 6 }, (_, i) => substantive(10 + i))]);
    expect(forty.value.sharePct).toBe(40);
    expect(forty.notable).toBe(false);
    const fifty = genericTextSignal([...Array.from({ length: 5 }, (_, i) => generic(i)), ...Array.from({ length: 5 }, (_, i) => substantive(10 + i))]);
    expect(fifty.value.sharePct).toBe(50);
    expect(fifty.notable).toBe(true);
  });

  it("reports 'not enough data' below 5 texts", () => {
    const r = genericTextSignal(Array.from({ length: 4 }, (_, i) => generic(i)));
    expect(r.sufficient).toBe(false);
    expect(r.sampleN).toBe(4);
    expect(r.notable).toBe(false);
    expect(r.evidence).toEqual([]);
  });

  it("does not flag 150 substantive texts", () => {
    const r = genericTextSignal(Array.from({ length: 150 }, (_, i) => substantive(i)));
    expect(r.sufficient).toBe(true);
    expect(r.notable).toBe(false);
    expect(r.value.sharePct).toBe(0);
  });

  it("caps evidence at 20 texts but keeps the true counts", () => {
    const r = genericTextSignal(Array.from({ length: 40 }, (_, i) => generic(i)));
    expect(r.evidence).toHaveLength(20);
    expect(r.value.genericTexts).toBe(40);
  });
});
