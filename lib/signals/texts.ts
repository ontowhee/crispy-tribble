import type { TextActivity } from "./types";

/**
 * The account's texts a text signal looks at: at least `minLength` characters, newest first (ties by id, so the result is
 * deterministic), capped at `max`.
 */
export function recentTexts(activities: TextActivity[], minLength: number, max: number): TextActivity[] {
  return activities
    .filter((a) => a.text.trim().length >= minLength)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))
    .slice(0, max);
}
