/**
 * Turns raw GitHub data into Activities: one per piece of public text a user wrote.
 *
 * Sources:
 * - Events API (GET /users/:u/events/public), keeping only:
 *     IssuesEvent (action "opened")                   → type "issue"   text = title + "\n\n" + body
 *     IssueCommentEvent (action "created")            → type "comment" text = body
 *     PullRequestReviewCommentEvent (action "created")→ type "review_comment" text = body
 *   PullRequestEvent is ignored: GitHub no longer includes title/body/html_url in it.
 * - Search API (GET /search/issues?q=author:<u>+type:pr) → type "pr", text = title + "\n\n" + body,
 *   id "pr-<github id>".
 *
 * Text rules: trimmed, truncated to 2000 chars, dropped if under 20 chars.
 * Author is always lowercased.
 */

export type ActivityType = "pr" | "issue" | "comment" | "review_comment";

export type Activity = {
  id: string;
  type: ActivityType;
  author: string;
  repo: string; // owner/repo
  text: string;
  url: string;
  created_at: string;
};

export const MIN_TEXT_LENGTH = 20;
export const MAX_TEXT_LENGTH = 2000;

/* eslint-disable @typescript-eslint/no-explicit-any */
export type RawEvent = {
  id: string;
  type: string;
  actor: { login: string };
  repo: { name: string };
  created_at: string;
  payload: any;
};

export type RawSearchItem = {
  id: number;
  title: string;
  body: string | null;
  html_url: string;
  repository_url: string;
  created_at: string;
  user?: { login: string };
};
/* eslint-enable @typescript-eslint/no-explicit-any */

function cleanText(text: string): string | null {
  const t = text.trim().slice(0, MAX_TEXT_LENGTH);
  return t.length >= MIN_TEXT_LENGTH ? t : null;
}

function titleAndBody(title?: string | null, body?: string | null): string {
  return [title ?? "", body ?? ""].filter((s) => s.trim()).join("\n\n");
}

export function parseEvents(events: RawEvent[]): Activity[] {
  const out: Activity[] = [];
  for (const e of events) {
    const action = e.payload?.action;
    let type: ActivityType | null = null;
    let raw = "";
    let url: string | undefined;

    if (e.type === "IssuesEvent" && action === "opened") {
      const issue = e.payload.issue ?? {};
      type = "issue";
      raw = titleAndBody(issue.title, issue.body);
      url = issue.html_url;
    } else if (e.type === "IssueCommentEvent" && action === "created") {
      type = "comment";
      raw = e.payload.comment?.body ?? "";
      url = e.payload.comment?.html_url;
    } else if (e.type === "PullRequestReviewCommentEvent" && action === "created") {
      type = "review_comment";
      raw = e.payload.comment?.body ?? "";
      url = e.payload.comment?.html_url;
    }

    if (!type || !url) continue;
    const text = cleanText(raw);
    if (!text) continue;

    out.push({
      id: e.id,
      type,
      author: e.actor.login.toLowerCase(),
      repo: e.repo.name,
      text,
      url,
      created_at: e.created_at,
    });
  }
  return out;
}

export function parsePRs(items: RawSearchItem[], author: string): Activity[] {
  const out: Activity[] = [];
  for (const item of items) {
    const text = cleanText(titleAndBody(item.title, item.body));
    if (!text) continue;
    out.push({
      id: `pr-${item.id}`,
      type: "pr",
      author: author.toLowerCase(),
      repo: item.repository_url.replace("https://api.github.com/repos/", ""),
      text,
      url: item.html_url,
      created_at: item.created_at,
    });
  }
  return out;
}

/** Newest first. */
export function sortActivities(activities: Activity[]): Activity[] {
  return [...activities].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
