import { describe, expect, it } from "vitest";
import {
  dedupeActivities,
  parseEvents,
  parseGraphQLComments,
  parsePRs,
  type Activity,
  type RawEvent,
  type RawGraphQLComment,
  type RawSearchItem,
} from "./activities";

const longText = "This is a synthetic comment that is comfortably longer than twenty characters.";

const event = (over: Partial<RawEvent> = {}): RawEvent => ({
  id: "1",
  type: "IssueCommentEvent",
  actor: { login: "Alice" },
  repo: { name: "owner/repo" },
  created_at: "2026-01-01T00:00:00Z",
  payload: { action: "created", comment: { id: 11, body: longText, html_url: "https://example.test/c/11" } },
  ...over,
});

const pr: RawSearchItem = {
  id: 7,
  title: "Fix the thing",
  body: longText,
  html_url: "https://example.test/pr/7",
  repository_url: "https://api.github.com/repos/owner/repo",
  created_at: "2026-01-02T00:00:00Z",
};

const gql: RawGraphQLComment = {
  databaseId: 11,
  createdAt: "2026-01-03T00:00:00Z",
  url: "https://example.test/c/11",
  body: longText,
  repository: { nameWithOwner: "owner/repo" },
};

describe("author id", () => {
  it("parseEvents sets author_id on every activity", () => {
    const out = parseEvents([event(), event({ payload: { action: "created", comment: { id: 12, body: longText, html_url: "https://example.test/c/12" } } })], 42);
    expect(out).toHaveLength(2);
    expect(out.every((a) => a.author_id === 42)).toBe(true);
  });

  it("parsePRs and parseGraphQLComments set author_id", () => {
    expect(parsePRs([pr], "Alice", 42)[0].author_id).toBe(42);
    expect(parseGraphQLComments([gql], "Alice", 42)[0].author_id).toBe(42);
  });
});

describe("phase 1 parsing is unchanged", () => {
  it("lowercases the author", () => {
    expect(parseEvents([event()], 42)[0].author).toBe("alice");
    expect(parsePRs([pr], "Alice", 42)[0].author).toBe("alice");
  });

  it("trims and truncates text to 2000 characters and drops texts under 20 characters", () => {
    const long = "x".repeat(2500);
    const out = parseGraphQLComments([{ ...gql, body: `  ${long}  ` }, { ...gql, databaseId: 12, body: "too short" }], "alice", 42);
    expect(out).toHaveLength(1);
    expect(out[0].text).toHaveLength(2000);
  });
});

describe("dedupeActivities", () => {
  it("keeps one activity when Events and GraphQL return the same comment, and keeps its author_id", () => {
    const fromEvents = parseEvents([event()], 42);
    const fromGraphQL = parseGraphQLComments([gql], "alice", 42);
    const out = dedupeActivities([...fromEvents, ...fromGraphQL]);
    expect(out).toHaveLength(1);
    expect(out[0].author_id).toBe(42);
  });

  it("stays id-based: the same activity id with different author_id values is still one activity", () => {
    const a: Activity = { ...parseGraphQLComments([gql], "alice", 42)[0] };
    const b: Activity = { ...a, author_id: 99 };
    expect(dedupeActivities([a, b])).toHaveLength(1);
  });
});
