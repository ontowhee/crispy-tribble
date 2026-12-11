// GitHub username rules: letters, digits and single hyphens, no leading hyphen,
// at most 39 characters. App bots additionally end in "[bot]".
const USERNAME_RE = /^[a-z\d](?:[a-z\d-]{0,38})(?:\[bot\])?$/i;

/** Lowercased username if valid, otherwise null. Accepts URL-encoded input. */
export function normalizeUsername(raw: string): string | null {
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    return null;
  }
  value = value.trim().replace(/^@/, "");
  return USERNAME_RE.test(value) ? value.toLowerCase() : null;
}
