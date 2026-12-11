/**
 * Where to send someone after sign-in. Only same-site paths are allowed ("/u/octocat"),
 * never absolute or protocol-relative URLs ("https://evil.example", "//evil.example",
 * "/\\evil.example"), which would make the callback an open redirect.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}
