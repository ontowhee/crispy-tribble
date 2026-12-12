import "server-only";
import { createAppAuth } from "@octokit/auth-app";
import type { RawEvent, RawGraphQLComment, RawSearchItem } from "./activities";
import { parseGitHubUser, type GitHubUserInfo } from "./identity";

// Read-only GitHub client. This app never writes to GitHub: every call is a GET, except the single
// GraphQL read query (GraphQL always uses POST). Auth is a GitHub App installation token (not a personal
// token): the app has no permissions beyond default read-only Metadata, and it is not subject to orgs'
// personal-access-token policies (e.g. django).

const API = "https://api.github.com";

// One auth instance per server process: @octokit/auth-app caches the 1-hour installation token and
// refreshes it shortly before it expires.
let appAuth: ReturnType<typeof createAppAuth> | undefined;

async function getToken(): Promise<string> {
  const { GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY } = process.env;
  if (!GITHUB_APP_ID || !GITHUB_APP_INSTALLATION_ID || !GITHUB_APP_PRIVATE_KEY) {
    throw new GitHubError(
      "GitHub App credentials are missing (GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY).",
      500,
    );
  }
  appAuth ??= createAppAuth({
    appId: GITHUB_APP_ID,
    installationId: GITHUB_APP_INSTALLATION_ID,
    // base64 of the .pem so it fits in one env var
    privateKey: Buffer.from(GITHUB_APP_PRIVATE_KEY, "base64").toString("utf8"),
  });
  try {
    const { token } = await appAuth({ type: "installation" });
    return token;
  } catch {
    throw new GitHubError("Couldn't authenticate as the GitHub App (check its credentials).", 401);
  }
}

export class GitHubError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function ghGet(path: string): Promise<Response> {
  const token = await getToken();
  const res = await fetch(`${API}${path}`, {
    method: "GET",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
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
    throw new GitHubError("GitHub rejected the app's token (check the GitHub App credentials).", 401);
  }
  throw new GitHubError(`GitHub request failed (${res.status}).`, res.status);
}

export type GitHubUser = GitHubUserInfo;

/** null when the user does not exist. */
export async function getUser(username: string): Promise<GitHubUser | null> {
  const res = await ghGet(`/users/${encodeURIComponent(username)}`);
  if (res.status === 404) return null;
  const user = parseGitHubUser(await res.json());
  if (!user) throw new GitHubError("GitHub returned an unexpected response for that user.", 502);
  return user;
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
  const token = await getToken();
  const res = await fetch(`${API}/graphql`, {
    method: "POST", // GraphQL always uses POST; this is a read-only query, never a mutation
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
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
    throw new GitHubError("GitHub rejected the app's token (check the GitHub App credentials).", 401);
  }
  if (!res.ok) throw new GitHubError(`GitHub GraphQL request failed (${res.status}).`, res.status);
  const json = await res.json();
  const nodes = (json.data?.user?.issueComments?.nodes ?? []) as (RawGraphQLComment | null)[];
  return nodes.filter((n): n is RawGraphQLComment => n !== null);
}
