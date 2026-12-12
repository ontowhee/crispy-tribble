import {
  dedupeActivities,
  parseEvents,
  parseGraphQLComments,
  parsePRs,
  sortActivities,
} from "@/lib/activities";
import { isKnownBot } from "@/lib/bots";
import { GitHubError, getPublicEvents, getUser, getUserIssueComments, searchUserPRs } from "@/lib/github";
import { normalizeUsername } from "@/lib/username";

// Debug view: what we fetched from GitHub for a user, before embedding/storage.
// Development only: it is uncached, so in production anyone could burn the GitHub App's rate limit.
export async function GET(_req: Request, ctx: RouteContext<"/api/lookup/[username]/raw">) {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  const { username: raw } = await ctx.params;
  const username = normalizeUsername(raw);
  if (!username) {
    return Response.json({ error: "Invalid GitHub username" }, { status: 400 });
  }

  if (isKnownBot(username)) {
    return Response.json({ user: { login: username, type: "Bot" }, isBot: true, activities: [] });
  }

  try {
    const user = await getUser(username);
    if (!user) return Response.json({ error: "User not found" }, { status: 404 });
    if (isKnownBot(user.login, user.type)) {
      return Response.json({ user, isBot: true, activities: [] });
    }

    const [events, prs, comments] = await Promise.all([
      getPublicEvents(username),
      searchUserPRs(username),
      getUserIssueComments(username),
    ]);
    const activities = sortActivities(
      dedupeActivities([
        ...parseEvents(events, user.id),
        ...parsePRs(prs, username, user.id),
        ...parseGraphQLComments(comments, username, user.id),
      ]),
    );

    const byType: Record<string, number> = {};
    for (const a of activities) byType[a.type] = (byType[a.type] ?? 0) + 1;
    const repos = new Set(activities.map((a) => a.repo)).size;

    return Response.json({
      user,
      isBot: false,
      summary: { total: activities.length, byType, repos, eventsFetched: events.length },
      activities,
    });
  } catch (err) {
    if (err instanceof GitHubError) {
      return Response.json({ error: err.message }, { status: 502 });
    }
    throw err;
  }
}
