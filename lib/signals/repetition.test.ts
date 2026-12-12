import { describe, expect, it } from "vitest";
import { repetitionSignal, tokenize } from "./repetition";

type A = { id: string; repo: string; url: string; text: string; created_at: string };

// Letters-only made-up words, so tokenization (which drops digits) keeps them distinct: w(0), w(1), ...
const w = (k: number) =>
  "word" + [k % 26, Math.floor(k / 26) % 26, Math.floor(k / 676) % 26].map((n) => String.fromCharCode(97 + n)).join("");

const act = (i: number, text: string): A => ({
  id: `a${i}`,
  repo: `o/r${i % 4}`,
  url: `https://example.test/${i}`,
  text,
  created_at: new Date(Date.UTC(2026, 0, 1) + i * 3_600_000).toISOString(),
});

// A text built from 8 words nobody else uses: shares no vocabulary with any other distinct text.
const distinct = (i: number) => act(i, Array.from({ length: 8 }, (_, j) => w(i * 10 + j)).join(" "));

const nouns = ["parser", "router", "cache", "loader", "worker", "client", "server", "plugin", "driver", "widget",
  "module", "bundle", "script", "stream", "buffer", "socket", "kernel", "schema", "tokens", "thread"];
// One swapped noun per text, the way template spam usually varies.
const template = (i: number) =>
  act(i, `Thanks for the great contribution to the ${nouns[i % nouns.length]} project, we will review this soon`);

describe("tokenize", () => {
  it("lowercases and drops punctuation and numbers, so '#123' and '456' do not matter", () => {
    expect(tokenize("Fix #123!")).toEqual(tokenize("fix 456"));
    expect(tokenize("Fix #123!")).toEqual(["fix"]);
  });
});

describe("repetitionSignal", () => {
  it("flags 20 templated texts with small word changes, with matching pairs as evidence", () => {
    const r = repetitionSignal(Array.from({ length: 20 }, (_, i) => template(i)));
    expect(r.sufficient).toBe(true);
    expect(r.notable).toBe(true);
    expect(r.value.sharePct).toBeGreaterThanOrEqual(90);
    expect(r.evidence.length).toBeGreaterThan(0);
    expect(r.evidence.length).toBeLessThanOrEqual(10);
    expect(r.evidence[0].url).toMatch(/^https:\/\/example\.test\//);
  });

  it("does not flag 150 varied texts", () => {
    const r = repetitionSignal(Array.from({ length: 150 }, (_, i) => distinct(i)));
    expect(r.sufficient).toBe(true);
    expect(r.notable).toBe(false);
    expect(r.value.sharePct).toBe(0);
  });

  it("reports 'not enough data' below 5 texts", () => {
    const r = repetitionSignal([template(0), template(1), template(2), template(3)]);
    expect(r.sufficient).toBe(false);
    expect(r.sampleN).toBe(4);
    expect(r.notable).toBe(false);
  });

  it("ignores texts under 20 characters in the sample", () => {
    const r = repetitionSignal([...Array.from({ length: 4 }, (_, i) => template(i)), act(9, "too short"), act(10, "tiny text")]);
    expect(r.sampleN).toBe(4);
    expect(r.sufficient).toBe(false);
  });

  it("is notable at exactly 30% of texts matching and not below (10 texts: 3 vs 2 matching)", () => {
    const three = repetitionSignal([template(0), template(1), template(2), ...Array.from({ length: 7 }, (_, i) => distinct(100 + i))]);
    expect(three.value.sharePct).toBe(30);
    expect(three.notable).toBe(true);
    const two = repetitionSignal([template(0), template(1), ...Array.from({ length: 8 }, (_, i) => distinct(200 + i))]);
    expect(two.value.sharePct).toBe(20);
    expect(two.notable).toBe(false);
  });

  it("treats identical texts as matching and texts with no shared words as not matching", () => {
    const same = act(0, "this exact sentence is posted again and again everywhere");
    const r = repetitionSignal([same, { ...same, id: "dup", url: "https://example.test/dup" }, ...Array.from({ length: 4 }, (_, i) => distinct(300 + i))]);
    expect(r.value.matchedTexts).toBe(2);
  });

  it("is deterministic: same input, same output and pair order", () => {
    const input = Array.from({ length: 20 }, (_, i) => template(i));
    expect(repetitionSignal(input)).toEqual(repetitionSignal([...input]));
  });

  it("handles 500 texts of 2000 characters in under 2 seconds", () => {
    const long = (i: number) => act(i, Array.from({ length: 300 }, (_, j) => w((i * 7 + j * 13) % 4000)).join(" ").slice(0, 2000));
    const input = Array.from({ length: 500 }, (_, i) => long(i));
    const t0 = performance.now();
    const r = repetitionSignal(input);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(r.sampleN).toBe(500);
  });
});
