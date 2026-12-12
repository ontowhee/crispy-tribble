/**
 * Identity is the numeric GitHub user id. Logins can change and can be claimed by someone else after a rename,
 * so they are display only. This file is pure (no I/O) so it can be unit tested.
 */
export type GitHubUserInfo = {
  /** Numeric GitHub user id: stable across renames. */
  id: number;
  /** Login as GitHub reports it right now (display only). */
  login: string;
  type: string;
  /** ISO timestamp of when the account was created. */
  createdAt: string;
};

/** Reads the fields we need from a GitHub `/users/{login}` response; null if any of them is missing or malformed. */
export function parseGitHubUser(json: unknown): GitHubUserInfo | null {
  if (typeof json !== "object" || json === null) return null;
  const j = json as Record<string, unknown>;
  const { id, login, type, created_at: createdAt } = j;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) return null;
  if (typeof login !== "string" || login === "") return null;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt))) return null;
  return { id, login, type: typeof type === "string" ? type : "User", createdAt };
}
