/** GitHub App bots (dependabot[bot], renovate[bot], ...) are short-circuited: never fetched or embedded. */
export function isKnownBot(login: string, type?: string | null): boolean {
  return login.toLowerCase().endsWith("[bot]") || type === "Bot";
}
