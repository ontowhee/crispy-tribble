import { describe, expect, it } from "vitest";
import { parseGitHubUser } from "./identity";

describe("parseGitHubUser", () => {
  const valid = { id: 42, login: "Alice", type: "User", created_at: "2020-01-01T00:00:00Z" };

  it("returns the numeric id, login, type and creation date", () => {
    expect(parseGitHubUser(valid)).toEqual({
      id: 42,
      login: "Alice",
      type: "User",
      createdAt: "2020-01-01T00:00:00Z",
    });
  });

  it("rejects a payload without a numeric id", () => {
    expect(parseGitHubUser({ ...valid, id: undefined })).toBeNull();
    expect(parseGitHubUser({ ...valid, id: "42" })).toBeNull();
    expect(parseGitHubUser({ ...valid, id: 0 })).toBeNull();
  });

  it("rejects a payload without a creation date or login", () => {
    expect(parseGitHubUser({ ...valid, created_at: undefined })).toBeNull();
    expect(parseGitHubUser({ ...valid, created_at: "not a date" })).toBeNull();
    expect(parseGitHubUser({ ...valid, login: undefined })).toBeNull();
  });

  it("rejects non-objects", () => {
    expect(parseGitHubUser(null)).toBeNull();
    expect(parseGitHubUser("alice")).toBeNull();
  });
});
