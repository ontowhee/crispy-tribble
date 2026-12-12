import { describe, expect, it } from "vitest";
import { MESSAGES, validateVote } from "./reports";

const base = {
  reportedUsername: "Alice",
  reportedUserId: 42,
  repo: "owner/repo",
  verdict: "bot",
  note: "looks templated",
  reporterUsername: "bob",
};

describe("validateVote", () => {
  it("accepts a valid vote and carries the reported id", () => {
    const r = validateVote(base);
    expect(r).toEqual({
      ok: true,
      vote: {
        reportedUsername: "alice",
        reportedUserId: 42,
        repo: "owner/repo",
        verdict: "bot",
        note: "looks templated",
        reporterUsername: "bob",
      },
    });
  });

  it.each([undefined, null, 0, -5, 1.5, "42", Number.NaN])("rejects a missing or invalid reported id (%s)", (id) => {
    expect(validateVote({ ...base, reportedUserId: id as unknown as number })).toEqual({
      ok: false,
      error: MESSAGES.identity,
    });
  });

  it("still rejects a vote on yourself, in any letter case", () => {
    expect(validateVote({ ...base, reportedUsername: "BOB" })).toEqual({ ok: false, error: MESSAGES.self });
  });

  it("still rejects a bad repo, a bad verdict and an over-long note", () => {
    expect(validateVote({ ...base, repo: "not-a-repo" })).toEqual({ ok: false, error: MESSAGES.repo });
    expect(validateVote({ ...base, verdict: "maybe" })).toEqual({ ok: false, error: MESSAGES.verdict });
    expect(validateVote({ ...base, note: "x".repeat(501) })).toEqual({ ok: false, error: MESSAGES.note });
  });
});
