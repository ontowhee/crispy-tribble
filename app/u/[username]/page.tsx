import { Suspense } from "react";
import { ActivityList } from "@/components/activity-list";
import { ClusterCard } from "@/components/cluster-card";
import { IdentityNote } from "@/components/identity-note";
import { GitHubSignInButton } from "@/components/github-sign-in-button";
import { CrossAccounts } from "@/components/cross-accounts";
import { RelationshipsList } from "@/components/relationships-list";
import { SignalsPanel } from "@/components/signals-panel";
import { SiteHeader } from "@/components/site-header";
import { VoteForm } from "@/components/vote-form";
import { VotesList } from "@/components/votes-list";
import { VoteTally } from "@/components/vote-tally";
import { GitHubError } from "@/lib/github";
import { LookupError, getResults, runLookup } from "@/lib/lookup";
import { createClient } from "@/lib/supabase/server";
import { buildRelationships } from "@/lib/relationships";
import { getVotes } from "@/lib/votes";

export default function UserPage({ params }: PageProps<"/u/[username]">) {
  return (
    <main className="min-h-screen">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-5 py-8">
        {/* params are runtime data with Cache Components, so they're read inside Suspense. */}
        <Suspense fallback={<Analysing />}>
          <Results params={params} />
        </Suspense>
      </div>
    </main>
  );
}

function Analysing() {
  return (
    <div className="rounded-lg border p-8 text-center">
      <p className="text-lg font-medium animate-pulse">Analysing public GitHub activity…</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Fetching from GitHub and embedding with Supabase gte-small. A first lookup can take up to a
        minute; repeat visits are instant.
      </p>
    </div>
  );
}

function Notice({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border p-8 text-center">
      <p className="text-lg font-medium">{title}</p>
      {children && <p className="mt-2 text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

async function Results({ params }: { params: PageProps<"/u/[username]">["params"] }) {
  const { username: raw } = await params;
  let shown = raw;
  try {
    shown = decodeURIComponent(raw);
  } catch {}

  let status;
  try {
    status = await runLookup(raw);
  } catch (err) {
    const message =
      err instanceof GitHubError || err instanceof LookupError ? err.message : "Something went wrong.";
    return <Notice title="Couldn't analyse this account right now">{message}</Notice>;
  }

  if (status.status === "invalid") {
    return <Notice title={`"${shown}" isn't a valid GitHub username`} />;
  }
  if (status.status === "not_found") {
    return <Notice title={`User not found: ${shown}`}>No GitHub account has that username.</Notice>;
  }
  if (status.status === "bot") {
    return (
      <Notice title={`${status.login} is a GitHub App bot`}>
        GitHub itself marks this account as a bot, so there is nothing to analyse.
      </Notice>
    );
  }

  const username = status.username;
  const { clusters, activities, crossAccounts, accountsChecked, formerLogins, signals } = await getResults(raw, status.userId);
  const supabase = await createClient();
  const [votes, userResult] = await Promise.all([getVotes(supabase, status.userId, username), supabase.auth.getUser()]);
  const voterName = userResult.data.user?.user_metadata?.user_name as string | undefined;
  const isSelf = voterName?.toLowerCase() === username;
  const relationships = buildRelationships(activities, votes);
  const repoCount = new Set(activities.map((a) => a.repo)).size;
  const clustered = activities.filter((a) => a.clusterId).length;

  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-3xl font-bold">
          <a href={`https://github.com/${username}`} target="_blank" rel="noreferrer" className="hover:underline">
            @{username}
          </a>
        </h1>
        <IdentityNote formerLogins={formerLogins} />
        <p className="mt-2 text-muted-foreground">
          {activities.length} recent public {activities.length === 1 ? "activity" : "activities"} across{" "}
          {repoCount} repo{repoCount === 1 ? "" : "s"}
          {clusters.length > 0 &&
            ` · ${clustered} of them in ${clusters.length} copy-paste cluster${clusters.length === 1 ? "" : "s"}`}
        </p>
        <VoteTally votes={votes} />
        <p className="mt-1 text-xs text-muted-foreground">
          These are signals, not a verdict. Repeated text can be a template a human reuses on purpose.
        </p>
      </section>

      {activities.length === 0 ? (
        <>
          <Notice title="No public activity found">
            This account has no recent public PRs, issues or comments with text.
          </Notice>
          <SignalsPanel signals={signals} />
        </>
      ) : (
        <>
          <section>
            <h2 className="mb-3 text-xl font-semibold">Copy-paste clusters</h2>
            {clusters.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No repeated text found 🎉 None of these {activities.length} activities are near-identical to each other.
              </p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {clusters.map((c) => (
                  <ClusterCard key={c.id} cluster={c} />
                ))}
              </div>
            )}
          </section>

          <SignalsPanel signals={signals} />

          <section>
            <h2 className="mb-3 text-xl font-semibold">Activity ({activities.length})</h2>
            <ActivityList activities={activities} clusters={clusters} />
          </section>
        </>
      )}

      <section>
        <h2 className="mb-3 text-xl font-semibold">Repos this account was active in ({relationships.length})</h2>
        <RelationshipsList rows={relationships} />
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Votes ({votes.length})</h2>
        <div className="space-y-4">
          <VotesList votes={votes} currentLogin={username} />
          {isSelf ? (
            <p className="text-sm text-muted-foreground">This is you, so you can&apos;t vote on yourself.</p>
          ) : voterName ? (
            <VoteForm username={username} voterName={voterName} />
          ) : (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm">
              <span>Sign in with GitHub to vote on this account.</span>
              <GitHubSignInButton />
            </div>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-xl font-semibold">Other accounts posting similar text ({crossAccounts.length})</h2>
        <CrossAccounts accounts={crossAccounts} checked={accountsChecked} />
      </section>
    </div>
  );
}
