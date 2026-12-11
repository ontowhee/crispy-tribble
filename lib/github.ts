import "server-only";
import type { RawEvent, RawGraphQLComment, RawSearchItem } from "./activities";

// Read-only GitHub client. Only GET requests: this app never writes to GitHub.

const API = "https://api.github.com";

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function ghGet(path: string): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  if (res.ok || res.status === 404) return res;

  if (
    res.status === 429 ||
    (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")
  ) {
    throw new GitHubError("GitHub rate limit reached. Try again in a few minutes.", res.status);
  }
  if (res.status === 401) {
    throw new GitHubError("GitHub rejected the server's token (check GITHUB_TOKEN).", 401);
  }
  throw new GitHubError(`GitHub request failed (${res.status}).`, res.status);
}

export type GitHubUser = { login: string; type: string };

/** null when the user does not exist. */
export async function getUser(username: string): Promise<GitHubUser | null> {
  const res = await ghGet(`/users/${encodeURIComponent(username)}`);
  if (res.status === 404) return null;
  const json = await res.json();
  return { login: json.login, type: json.type };
}

/** Up to 300 most recent public events (3 pages of 100). */
export async function getPublicEvents(username: string): Promise<RawEvent[]> {
  const events: RawEvent[] = [];
  for (let page = 1; page <= 3; page++) {
    const res = await ghGet(
      `/users/${encodeURIComponent(username)}/events/public?per_page=100&page=${page}`,
    );
    if (res.status === 404) break;
    const batch = (await res.json()) as RawEvent[];
    // Stop only on an empty page: GitHub sometimes returns short pages (e.g. 99)
    // even when later pages still have events.
    if (batch.length === 0) break;
    events.push(...batch);
  }
  return events;
}

/** The user's 100 most recent PRs (any repo), with title and body. */
export async function searchUserPRs(username: string): Promise<RawSearchItem[]> {
  const q = new URLSearchParams({
    q: `author:${username} type:pr`,
    sort: "created",
    order: "desc",
    per_page: "100",
  });
  const res = await ghGet(`/search/issues?${q}`);
  if (res.status === 404) return [];
  const json = await res.json();
  return (json.items ?? []) as RawSearchItem[];
}

/**
 * The user's 100 most recent issue + PR conversation comments, with text (GraphQL; read-only query).
 * Orgs that block this token return per-node errors: those nodes come back null and are skipped.
 */
export async function getUserIssueComments(username: string): Promise<RawGraphQLComment[]> {
  const res = await fetch(`${API}/graphql`, {
    method: "POST", // GraphQL always uses POST; this is a read-only query, never a mutation
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: `query($login: String!) {
        user(login: $login) {
          issueComments(last: 100) {
            nodes { databaseId createdAt url body repository { nameWithOwner } }
          }
        }
      }`,
      variables: { login: username },
    }),
  });
  if (res.status === 401) {
    throw new GitHubError("GitHub rejected the server's token (check GITHUB_TOKEN).", 401);
  }
  if (!res.ok) throw new GitHubError(`GitHub GraphQL request failed (${res.status}).`, res.status);
  const json = await res.json();
  const nodes = (json.data?.user?.issueComments?.nodes ?? []) as (RawGraphQLComment | null)[];
  return nodes.filter((n): n is RawGraphQLComment => n !== null);
}
