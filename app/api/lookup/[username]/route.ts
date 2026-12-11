import { GitHubError } from "@/lib/github";
import { LookupError, runLookup } from "@/lib/lookup";

export async function GET(_req: Request, ctx: RouteContext<"/api/lookup/[username]">) {
  const { username } = await ctx.params;
  try {
    const result = await runLookup(username);
    const status = result.status === "invalid" ? 400 : result.status === "not_found" ? 404 : 200;
    return Response.json(result, { status });
  } catch (err) {
    if (err instanceof GitHubError || err instanceof LookupError) {
      return Response.json({ status: "error", error: err.message }, { status: 502 });
    }
    throw err;
  }
}
