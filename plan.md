# Plan: Hopefully Human Changelog

Source: `spec.md` (the spec wins on any disagreement). Solo, **90 minutes** total.

## Current Status
Steps done: 13 / 14 + Step 9 skipped (Step 10 sign-in confirmed on production by the user; only the user's demo rehearsal and backup video remain; Step 10's manual sign-in test on production still to be confirmed by the user)

## Execution Notes
- The Supabase CLI is v3.6.0: use `--remote=<ref>` (`--project-ref` is deprecated). Project ref: wutkrdclhuxmmypurkck.
- All 5 env vars are verified working (GitHub core limit 5000/hr; OpenAI, Supabase publishable and secret keys return 200).
- Never print secret values when checking .env.local; show lengths or prefixes only.
- GitHub OAuth app "Bot Or Not?" is live; Supabase requests scope `user:email` by default (read-only: email address only, no repo access). Don't add scopes in signInWithOAuth.
- Vercel production URL: https://crispy-tribble-one.vercel.app (auto-deploys `main`). Its public Supabase env vars work there (the starter shows Sign in). The server-only vars get exercised for the first time when Step 6 is deployed.
- Migrations: push with `npx supabase db push --remote --yes` (without --remote it targets a local Docker stack; agent runs need --yes after user approval).
- The reports insert RLS also requires reporter_username = auth.jwt()->'user_metadata'->>'user_name', and the DB rejects self-votes (constraint reports_no_self_vote). Step 11 must send reporter_username exactly as user_metadata.user_name.
- Verified: anon can read all 3 tables and call both RPCs; anon inserts into reports/activities → 401.
- The Site URL / redirect allow-list can't be checked from the CLI; it gets verified by the real sign-in in Step 10.

- 2026-12-11: comments also come from GraphQL issueComments(last:100); activity ids are GitHub object ids
  (pr-/issue-/comment-/review-comment-<id>), deduped across sources. Old event-id rows were deleted and the lookups cache
  cleared. gaearon now 186 activities (88 comments) and 15 clusters. GITHUB_TOKEN should be a classic token with NO scopes:
  fine-grained tokens are blocked by some orgs in GraphQL (django blocked 34 of ontowhee's 48 comments).

## Section Status
- [x] Section 0: Setup (target: T+15)
- [x] Section 1: Database (target: T+22)
- [ ] Section 2 (Steps 5–8 done, Step 9 left): Activity list + copy-paste detector, Outcome 1 (target: T+50) ← **minimum demoable product**
- [ ] Section 3: GitHub sign-in + bot / not-bot votes, Outcome 3 (target: T+68)
- [ ] Section 4: Relationships list, Outcome 4 (target: T+73)
- [ ] Section 5: Cross-account matching, Outcome 2 (target: T+80)
- [ ] Section 6: Ship & rehearse (T+80 → T+90, **never skipped**)

**Cut lines.** At **T+60**, if Section 2 isn't done, finish it and skip to Section 6. At **T+75**,
stop whatever is in progress and go to Section 6. Section 6 always runs. Build order follows the
spec priority 1 → 3 → 4 → 2 (cross-account matching last).

## Implementation Guidelines
- **No automated tests in this unit** (spec decision). Each Feature step uses a **manual RED**:
  write down the exact expected observation (URL + what should appear), confirm it currently
  fails (404, missing section, wrong output), then implement until it passes.
- Test *your* logic only: event parsing, the 20-char filter, the cache rule, clustering,
  bot short-circuit, vote validation and RLS. Do not verify Next.js, Supabase or OpenAI
  behavior itself.
- **Verification command:** `npm run build` at the end of every step. It must exit 0.
- **Next.js 16:** before writing route handlers, server actions or dynamic pages, read the
  matching guide in `node_modules/next/dist/docs/` (per AGENTS.md). Middleware is `proxy.ts`
  in this version. In dynamic routes, `params` is a Promise and must be awaited.
- **Secrets:** `SUPABASE_SECRET_KEY`, `OPENAI_API_KEY` and `GITHUB_TOKEN` are only read in
  server-only modules. Add `import "server-only"` to `lib/github.ts`, `lib/embed.ts`,
  `lib/supabase/admin.ts` and `lib/lookup.ts`.
- **GitHub:** GET requests only. Never call a GitHub endpoint that writes.
- **Commit after every step** (`git add -A && git commit -m "<step title>"`). Vercel
  auto-deploys on push from Section 0 onward.

---

## Section 0: Setup

**Tools:**
- Skills: none
- MCPs: none
- External: browser (GitHub, OpenAI, Supabase and Vercel dashboards), Supabase CLI, git

### Step 1: Secrets and `.env.local` (Task)

**NOTE:** Human step, about 5 min. `.env*.local` is already gitignored.

```text
1. Scope:
   - Artifact(s): /Users/amb/code/supabase-builder-day-2026/.env.local, .env.example
   - Desired end state: all 5 env vars set locally; OpenAI hard spending limit set.
2. Tooling:
   - External: browser
3. Do the work:
   - Supabase dashboard → Project Settings → API Keys: copy the URL, the publishable key and a secret key.
   - GitHub → Settings → Developer settings → Fine-grained tokens → new token:
     Repository access "Public repositories (read-only)", no extra permissions, 7-day expiry.
   - OpenAI dashboard: create an API key; Settings → Limits: set a hard monthly budget of $5.
   - Create .env.local with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
     SUPABASE_SECRET_KEY, OPENAI_API_KEY, GITHUB_TOKEN.
   - Add the three server-only names (empty values) to .env.example.
4. Verify:
   - `npm run dev`, open http://localhost:3000. The starter page loads without the
     "missing env vars" warning.
   - `git status` does NOT list .env.local.
5. Document:
   - .env.example lists all 5 variable names.
```

### Step 2: GitHub OAuth app + Supabase GitHub provider (Task)

**NOTE:** About 5 min. This is the step most likely to break later, so do it first while
you're fresh.

```text
1. Scope:
   - Artifact(s): GitHub OAuth App; Supabase Auth → Providers → GitHub; Supabase Auth → URL Configuration
   - Desired end state: Supabase can sign users in with GitHub (wired into the app in Step 10).
2. Tooling:
   - External: browser
3. Do the work:
   - GitHub → Settings → Developer settings → OAuth Apps → New:
     Homepage URL http://localhost:3000;
     Authorization callback URL https://<project-ref>.supabase.co/auth/v1/callback
     (the project ref is in supabase/.temp/project-ref).
   - Copy the Client ID and generate a Client Secret; paste both into Supabase → Auth → Providers → GitHub → enable.
   - Supabase → Auth → URL Configuration: Site URL http://localhost:3000;
     add the redirect URL http://localhost:3000/** (the Vercel URL is added in Step 3).
4. Verify:
   - Supabase dashboard shows the GitHub provider as Enabled.
5. Document:
   - none
```

### Step 3: First Vercel deploy (Task)

**NOTE:** About 5 min. Deploy the untouched starter now, so deployment problems show up at
T+15, not T+85.

```text
1. Scope:
   - Artifact(s): Vercel project linked to the GitHub repo (origin gh:ontowhee/crispy-tribble.git)
   - Desired end state: the starter is live on a *.vercel.app URL with all 5 env vars set.
2. Tooling:
   - External: browser, git
3. Do the work:
   - `git add -A && git commit -m "Add spec, plan, research, backlog" && git push`
   - vercel.com → Add New → Project → import the repo (Framework: Next.js, defaults).
   - Settings → Environment Variables: add all 5 from .env.local (Production + Preview). Redeploy.
   - Supabase → Auth → URL Configuration: add the redirect URL https://<your-app>.vercel.app/**
   - GitHub OAuth App: no change needed (its callback is the Supabase URL).
4. Verify:
   - The Vercel URL loads the starter page.
5. Document:
   - Write the Vercel URL at the top of todo.md.
```

---

## Section 1: Database

**Tools:**
- Skills: none
- MCPs: none
- External: Supabase CLI (`npx supabase db push`), Supabase dashboard Table Editor

### Step 4: Schema, RLS and similarity functions (Task)

**NOTE:** Fill the existing empty migration. This step implements the spec's
`match_activities` as two set-based SQL functions (one call each, instead of one RPC per
activity). The behavior is the same, with the same 0.92 threshold. Rows in `reports` are the
bot / not-bot **votes**.

```text
1. Scope:
   - Artifact(s): supabase/migrations/20261211021902_create_activities.sql
   - Desired end state: tables activities, lookups and reports with RLS, plus functions
     similar_pairs and cross_account_matches, applied to the linked project.
2. Tooling:
   - External: Supabase CLI
3. Do the work (all in the migration file):
   - `create extension if not exists vector with schema extensions;`
   - activities: id text primary key (GitHub event id), author text not null, type text not null
     check (type in ('pr','issue','comment','review_comment')), repo text not null, text text not null,
     url text not null, created_at timestamptz not null, embedding extensions.vector(1536) not null;
     index on (author); HNSW index on embedding using vector_cosine_ops.
   - lookups: username text primary key, fetched_at timestamptz not null default now().
   - reports: id bigint generated always as identity primary key, reported_username text not null,
     repo text not null check (repo ~ '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$'),
     reporter_id uuid not null references auth.users(id) default auth.uid(),
     reporter_username text not null, verdict text not null check (verdict in ('bot','not_bot')),
     note text check (char_length(note) <= 500),
     created_at timestamptz not null default now(),
     check (reported_username = lower(reported_username)),
     unique (reporter_id, reported_username, repo).
   - RLS enabled on all three. activities, lookups: select policy for anon + authenticated
     (using true); no insert/update/delete policies (writes go through the secret key).
     reports: select for anon + authenticated; insert for authenticated
     with check (reporter_id = (select auth.uid())); no update/delete.
   - function similar_pairs(p_author text, p_threshold float) returns table(a_id text, b_id text,
     similarity float): self-join activities where both rows have author = p_author and a.id < b.id
     and 1 - (a.embedding <=> b.embedding) >= p_threshold. language sql stable.
   - function cross_account_matches(p_author text, p_threshold float) returns table(activity_id text,
     other_author text, other_id text, other_repo text, other_url text, similarity float): join this
     author's activities with activities where author <> p_author at >= p_threshold.
     language sql stable.
   - `npx supabase db push`
4. Verify:
   - Supabase Table Editor shows the 3 tables with RLS enabled; Database → Functions lists both functions.
   - `npm run build` exits 0.
5. Document:
   - none
```

---

## Section 2: Activity list + copy-paste detector (Outcome 1)

**Tools:**
- Skills: run
- MCPs: none
- External: browser

### Step 5: GitHub fetcher + event parser, exposed as JSON

**NOTE:** Covers the spec's first check (do the fetched activities match github.com?).
Fix the starter proxy first: `lib/supabase/proxy.ts` redirects every signed-out visitor away
from any path except `/`, `/login*` and `/auth*`, which would block public lookups.

```text
1. RED (manual): write down the expectation, then confirm it fails (404):
   - GET http://localhost:3000/api/lookup/<your-username>/raw returns JSON
     { user: { login, type }, activities: [...] } whose count, repos and links match
     https://github.com/<your-username>?tab=overview (public activity, last 90 days).
   - GET /api/lookup/this-user-does-not-exist-zz9/raw → 404 { error: "User not found" }.
   - Signed out, /u/anything does not redirect to /auth/login.
2. Document:
   - Add a header comment to lib/activities.ts listing the 4 kept event types, the text rules
     (title + "\n\n" + body, trim, truncate to 2000, drop < 20 chars) and lowercase author.
3. GREEN:
   - lib/supabase/proxy.ts: remove the redirect block entirely (sign-in is only needed for
     voting, which is enforced in the vote action + RLS). Keep getClaims().
   - lib/github.ts (server-only): getUser(username) → {login, type} | null (404 → null);
     getPublicEvents(username) → raw events from /users/:u/events/public?per_page=100&page=1..3
     (stop early when a page returns fewer than 100). Headers: Authorization Bearer GITHUB_TOKEN,
     Accept application/vnd.github+json, X-GitHub-Api-Version 2022-11-28. Throw a typed error on
     non-2xx (include 403/429 rate-limit text).
   - lib/activities.ts (pure): parseEvents(events) → Activity[] per the doc comment.
     PullRequestEvent action "opened" → type pr (payload.pull_request title/body, html_url);
     IssuesEvent "opened" → issue; IssueCommentEvent "created" → comment (payload.comment.body, html_url);
     PullRequestReviewCommentEvent "created" → review_comment. If a body is missing, use the title
     alone; skip if no text remains.
   - lib/bots.ts (pure): isKnownBot(login, type) → login ends with "[bot]" or type === "Bot".
   - app/api/lookup/[username]/raw/route.ts: GET → validate the username format
     (/^[a-z\d](?:[a-z\d-]{0,38})$/i, plus optional "[bot]"), lowercase it, getUser, 404 if null,
     return { user, isBot, activities } (skip the events fetch when isBot).
4. RED (manual): integration
   - /api/lookup/dependabot[bot]/raw → isBot true, no activities fetched.
   - A temporarily wrong GITHUB_TOKEN → JSON error with a clear message, not a crash.
5. GREEN: fix until all checks pass.
6. REFACTOR: share the username validation in lib/username.ts (reused by votes in Step 11).
7. Update documentation: none beyond the header comment.
8. Verify: compare the JSON with github.com for your own account; `npm run build` exits 0. Commit + push.
```

**EXEC NOTE (2026-12-10):** PullRequestEvent payloads no longer carry title/body/html_url. Per the user's decision, PRs come from
one Search API call (`search/issues?q=author:<u>+type:pr`, newest 100), id `pr-<id>`, repo from repository_url. lib/github.ts gets
searchUserPRs(); lib/activities.ts gets parsePRs(). Comments/issues still come from events. Fixture: sindresorhus = 38 comment/issue
activities across 14 repos (from raw events at the time of the check), plus PRs from search. ontowhee has only 1 public event (a fork),
so it is not a useful fixture.

**EXEC NOTE (2026-12-10, Step 5 done):** GitHub's events pages can be short (page 2 returned 99 while page 3 had 100), so
getPublicEvents stops only on an EMPTY page. Verified: sindresorhus → 38 comment/issue activities across 14 repos (exact match with raw
GitHub), plus 98 PRs from search = 136 activities, 18 repos. Fixture counts drift as the account is live; re-derive from GitHub when
re-checking. Not exercised: the wrong-GITHUB_TOKEN error path (would require editing the user's .env.local while their dev server runs).
The user's own `next dev` is running on :3000; use it (hot reload), don't start another.

### Step 6: Embed + store with the 10-minute cache

```text
1. RED (manual): expectations
   - First GET /api/lookup/<user> → activities rows appear in the Supabase Table Editor with
     embeddings, plus a lookups row with fetched_at ≈ now.
   - Second GET within 10 minutes → responds noticeably faster; no new OpenAI call (log line
     "cache hit" in the dev server terminal).
   - After deleting the lookups row and fetching again → activities already stored are NOT
     re-embedded (log "embedding N new of M").
2. Document:
   - Header comment in lib/lookup.ts: cache rule, embed-only-new rule, embed-before-write rule.
3. GREEN:
   - `npm install server-only` (EXEC: OpenAI replaced by the Supabase `embed` Edge Function, see note above Step 7)
   - lib/supabase/admin.ts (server-only): createAdminClient() using createClient from
     @supabase/supabase-js with NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY,
     auth: { persistSession: false }.
   - lib/embed.ts (server-only): embedTexts(texts) → number[][] with one
     openai.embeddings.create({ model: "text-embedding-3-small", input: texts }) call
     (return [] for empty input).
   - lib/lookup.ts (server-only): runLookup(username):
     a) lowercase; if a lookups row is < 10 min old → return { cached: true }.
     b) getUser → not found / bot short-circuit (store nothing).
     c) getPublicEvents → parseEvents; if no activities → upsert lookups, return { empty: true }.
     d) select the ids already in activities; embed only the new ones.
     e) only after embedding succeeds: upsert new activities (embedding passed as JSON.stringify(vector)),
        then upsert lookups(username, fetched_at = now()). If anything throws before e), nothing is written.
   - app/api/lookup/[username]/route.ts: GET → runLookup, return a status JSON.
4. RED (manual): integration
   - Unset OPENAI_API_KEY → error message; no new activities rows and no lookups row written.
5. GREEN: fix until passing.
6. REFACTOR: none needed beyond naming.
7. Update documentation: none.
8. Verify: Table Editor check + `npm run build`. Commit + push.
```

**EXEC NOTE (2026-12-10, Step 6 done):** Embeddings switched from OpenAI (no credits, $0 budget) to Supabase gte-small in the
`embed` Edge Function (384 dims; migration 20261211041509). Deploy with `npx supabase functions deploy embed --use-api --no-verify-jwt --yes`
(no Docker). Auth: header `x-embed-secret` = EMBED_SECRET (in .env.local and `supabase secrets`). Limits found: batches of ≥12 texts → 546
(CPU); 2+ parallel calls → 546 (memory), so lib/embed.ts runs batches of 4 sequentially with one retry (~0.75 s per batch; gaearon's 109
activities took ~38 s including compile). Verified: 109 rows, 384 dims; cache hit 0.14 s; after expiry 'embedding 0 new of 109'; not-found,
bot and invalid write nothing; two real embedding failures (OpenAI 429, function 503) wrote zero rows.
**Step 7 threshold:** gte-small scores unrelated texts ~0.82 and reworded spam ~0.97. Calibrate SIMILARITY_THRESHOLD on gaearon's stored
data before trusting 0.92 (expect 0.95+). Use `npm run lint` (now ignores .next/); one pre-existing starter error in tailwind.config.ts.

### Step 7: Clustering

```text
1. RED (manual): expectations
   - GET /api/lookup/<demo-or-own-user> returns clusters: [{ id, sample, count, repoCount,
     items: [{ id, repo, url, type, created_at }] }], sorted by count desc, plus
     activities: all of the user's stored activities (id, type, repo, text, url, created_at,
     clusterId | null), newest first.
   - Activities with no ≥0.92 partner are not in any cluster (clusterId null).
   - Quick sanity: temporarily lowering the threshold to 0.5 yields bigger clusters (then restore 0.92).
2. Document:
   - Header comment in lib/cluster.ts: a cluster = a connected group (union-find) of ≥2 of the
     user's activities linked by pairs at ≥0.92; sample = the earliest item's text.
3. GREEN:
   - lib/cluster.ts (pure): buildClusters(activities, pairs) → Cluster[] via union-find; drop
     groups < 2; repoCount = distinct repos; also return a map activityId → clusterId.
   - lib/lookup.ts: add getResults(username): read the user's activities (all columns except
     embedding, ordered by created_at desc) + rpc("similar_pairs", { p_author, p_threshold: 0.92 })
     → buildClusters. Export SIMILARITY_THRESHOLD = 0.92 from one place.
   - The route returns { status, clusters, activities }.
4. RED (manual): integration — an account with 0 activities → clusters [] and activities [], no crash.
5. GREEN: fix.
6. REFACTOR: keep the route thin; logic stays in lib/.
7. Update documentation: none.
8. Verify: `npm run build`. Commit + push.
```

**EXEC NOTE (2026-12-10, Step 7 done):** SIMILARITY_THRESHOLD = 0.96 (lib/cluster.ts), calibrated on gaearon. The Supabase API caps
responses at 1000 rows, which silently truncated similar_pairs (one row per pair). Clustering now uses `similar_neighbors` (migration
20261211043254; one row per activity with a neighbors array). Verified: gaearon → 7 clusters [5,4,2,2,2,2,2], 19 of 109 tagged, biggest =
"Closing as a duplicate of #…"; ontowhee → 30 PRs, 0 clusters (human control). /api/lookup/[u] returns {status, clusters, activities}.
**Step 13 must also avoid the 1000-row cap:** cross_account_matches returns up to 20 rows per activity; aggregate per other author in SQL.

### Step 8: Search page + results page (activity list + cluster cards)

**NOTE:** The activity list is the consolidated place to read a user's original content without
navigating GitHub. It is the core of the page, not an extra.

```text
1. RED (manual): expectations
   - http://localhost:3000 shows a title, a one-line pitch and a username search box (no starter tutorial).
   - Submitting "Octocat" navigates to /u/octocat.
   - /u/<user> shows, in order:
     a) a summary line ("N public activities across M repos in the last 90 days");
     b) cluster cards (sample text clamped to 4 lines, "posted N× across M repos", item links);
     c) "Activity": EVERY fetched activity, newest first, each showing a type badge
        (PR / issue / comment / review comment), the repo, the date, a "view on GitHub" link and the
        FULL original text (whitespace preserved; text longer than ~8 lines is collapsed in
        <details> "Show full text"). Activities that belong to a cluster carry a "repeated ×N" badge.
   - States: "User not found" / "This is a GitHub App bot" /
     "No public activity in the last 90 days" / "No repeated text found" (shown in place of the
     cluster cards, with the activity list still shown) / error message.
   - Text is rendered as plain text (never as HTML), so a malicious comment can't inject markup.
2. Document: none.
3. GREEN:
   - Read node_modules/next/dist/docs on dynamic routes + server components first.
   - app/page.tsx: replace the starter content; keep the nav with AuthButton and ThemeSwitcher;
     new components/search-form.tsx (client) → router.push(`/u/${username.trim().toLowerCase()}`).
   - app/u/[username]/page.tsx (server component): await params; runLookup then getResults;
     render the states above.
   - components/cluster-card.tsx using components/ui/card + badge.
   - components/activity-list.tsx + components/activity-item.tsx (server components; plain-text
     rendering with `whitespace-pre-wrap`).
   - Delete components/hero.tsx, components/tutorial/, components/deploy-button.tsx,
     components/next-logo.tsx and their imports. Update app/layout.tsx metadata: title "Bot Or Not?", description "See a GitHub user's public activity in one place, spot copy-pasted bot spam, and vote bot / not bot." Use "Bot Or Not?" as the nav header text.
4. RED (manual): integration — the error state renders when GITHUB_TOKEN is wrong (then restore it);
   a comment containing `<b>hi</b>` shows the literal tags.
5. GREEN: fix.
6. REFACTOR: shared layout header if the nav is duplicated.
7. Update documentation: README.md → a 5-line "what this is / env vars / run locally" section at the top.
8. Verify: `npm run build`. Commit + push. Check the same page on the Vercel URL.
```

**EXEC NOTE (2026-12-10, Step 8 done):** /u/[username] streams inside <Suspense> (Cache Components: params are runtime data).
Starter demo pages (app/protected, tutorial, hero, deploy-button, logos, env-var-warning) deleted early. All text renders through React
(no dangerouslySetInnerHTML). Verified locally: gaearon 7 cards + 19 'repeated ×' badges; ontowhee 'No repeated text'; not-found, bot and
invalid states. The threshold check in this step is already done (0.96, Step 7).

### Step 9: Demo accounts + threshold check (Task)

**NOTE:** Golden fixtures for the demo. Hard cap of 5 minutes. If no spam account turns up, the
demo still works: show normal accounts' activity lists and cast bot / not-bot votes.

```text
1. Scope:
   - Artifact(s): pre-loaded rows in activities/lookups; notes at the top of todo.md
   - Desired end state: 2–3 public accounts with templated, repeated comments/PRs are looked up
     and show ≥1 cluster card; your own account is the "human" control.
2. Tooling:
   - Skills: claude-in-chrome (optional, to browse candidates)
   - External: github.com search
3. Do the work:
   - Search GitHub issues for common spam templates, e.g. "Can I work on this issue" or
     "please assign this to me", sorted by recent; pick authors whose recent activity repeats it across repos.
   - Look each one up on the deployed site to pre-load it.
   - If clusters are too strict or loose, adjust SIMILARITY_THRESHOLD (stay within 0.88–0.95)
     and note the value in spec.md Decisions.
4. Verify:
   - Each demo account shows ≥1 card; your own account shows few or none.
5. Document:
   - The demo usernames in todo.md (do not put them on screen as "bots"; present them as "signals").
```

---

## Section 3: GitHub sign-in + bot / not-bot votes (Outcome 3)

**Tools:**
- Skills: run, claude-in-chrome
- MCPs: none
- External: browser

### Step 10: Sign in with GitHub (replaces email/password)

**NOTE:** Read node_modules/next/dist/docs on route handlers first. The provider was
configured in Step 2.

```text
1. RED (manual): expectations
   - Signed out, the header shows "Sign in with GitHub"; clicking it goes to GitHub and returns
     to the same /u/<user> page, now signed in.
   - The header then shows "@<your-github-username>" + Sign out.
   - Works on localhost AND the Vercel URL.
2. Document: none.
3. GREEN:
   - components/github-sign-in-button.tsx (client): supabase.auth.signInWithOAuth({ provider: "github",
     options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(location.pathname)}` } })
     — no scopes option (default, read-only public profile).
   - app/auth/callback/route.ts: GET → exchangeCodeForSession(code) with the server client; redirect to
     `next` only if it starts with "/" (prevents open redirects), else "/"; on error → /auth/error.
   - components/auth-button.tsx: show user_metadata.user_name (from getUser, or claims user_metadata)
     + LogoutButton; otherwise GitHubSignInButton.
   - Delete app/auth/{login,sign-up,sign-up-success,forgot-password,update-password,confirm},
     components/{login-form,sign-up-form,forgot-password-form,update-password-form}.tsx and app/protected/.
     Keep app/auth/error. Grep for leftover links to /auth/login, /auth/sign-up and /protected, and remove them.
4. RED (manual): integration — tampering with ?next=https://evil.example redirects to "/".
5. GREEN: fix.
6. REFACTOR: none.
7. Update documentation: none.
8. Verify: sign in on localhost; `npm run build`; commit + push; sign in on the Vercel URL.
```

### Step 10b: Read GitHub with a GitHub App instead of a personal token (Task)

**NOTE:** Replaces the personal `GITHUB_TOKEN` (fine-grained tokens are blocked by orgs such as django). Sign-in keeps
using the existing OAuth App; this app is only for the server's read-only API calls. Test GraphQL `user.issueComments`
with the installation token FIRST: it is the one call apps may be restricted on.

```text
1. Scope:
   - Artifact(s): GitHub App "Hopefully Human Changelog reader" (user creates it); lib/github.ts; .env.local; .env.example; Vercel env
   - Desired end state: every GitHub request uses a short-lived installation token; GITHUB_TOKEN is removed.
2. Tooling:
   - External: browser (GitHub, Vercel), npm
3. Do the work:
   - USER: github.com → Settings → Developer settings → GitHub Apps → New GitHub App:
     name "Hopefully Human Changelog reader", homepage https://crispy-tribble-one.vercel.app, Webhook "Active" UNCHECKED,
     Permissions: none beyond the default read-only Metadata, "Only on this account" → Create.
     Note the App ID; Generate a private key (.pem download); Install App → on your own account → note the
     installation id from the URL (…/settings/installations/<id>).
   - Spike: mint an installation token and call the 4 endpoints (users, events, search, GraphQL issueComments for
     ontowhee incl. django comments). Stop and report if GraphQL is refused.
   - `npm install @octokit/auth-app`; lib/github.ts: getToken() via createAppAuth({ appId, privateKey,
     installationId }) → auth({ type: "installation" }) (cached until expiry); ghGet and the GraphQL call use it.
   - Env: GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY (PEM base64-encoded on one line,
     decoded in code). Remove GITHUB_TOKEN from .env.local, .env.example and Vercel.
4. Verify:
   - /api/lookup/ontowhee/raw shows ~48 comments incl. django/django ones; sindresorhus counts unchanged.
   - No personal token left: `grep -rn GITHUB_TOKEN app lib` is empty. `npm run build` exits 0.
   - Live: a fresh lookup on https://crispy-tribble-one.vercel.app works after the Vercel env update + redeploy.
5. Document:
   - spec.md Decisions (supersedes the classic-token decision); README "Run locally" env list.
```

**EXEC NOTE (2026-12-11, Step 10b built locally):** GitHub App "Hopefully Human Changelog reader" works for users, events, search and
GraphQL issueComments (ontowhee: 48/48 comments readable incl. 34 on django, 0 errors; limits 5000/5000/30 per min). JWT issuer = App ID
(@octokit/auth-app `appId`); Client ID unused. Env: GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY (base64 PEM).
The .pem lives in the repo root (gitignored via *.pem); move it out of the repo. Do NOT push before Vercel has the 3 vars, or live
lookups break.

### Step 11: Vote form (bot / not bot), tally + votes list

```text
1. RED (manual): expectations
   - Signed out: /u/<user> shows the tally "🚩 N bot · ✅ M not bot", the votes list and
     "Sign in with GitHub to vote", with no form.
   - Signed in: a form with a verdict choice (Bot / Not a bot), "owner/repo", optional note (≤500),
     and the visible notice "Votes are public and show your GitHub username."
   - Voting "not bot" for repo A creates a row shown as "✅ @you · owner/repo-a · <date> · note";
     the tally becomes ✅ 1. Voting "bot" for repo B → tally 🚩 1 · ✅ 1.
   - Voting again for repo A (either verdict) → "You already voted on this account for this repo."
   - Bad repo format → "Use the owner/repo format."
   - On /u/<your-own-username> → "You can't vote on yourself."
2. Document:
   - Header comment in lib/reports.ts listing the validation rules and the one-vote-per-repo rule.
3. GREEN:
   - lib/reports.ts (pure): validateVote({ reportedUsername, repo, verdict, note, reporterUsername }) →
     { ok } | { error }, using lib/username.ts and the owner/repo regex from the migration; verdict must
     be "bot" | "not_bot"; lowercase reportedUsername; reject self-votes (case-insensitive).
     tally(votes) → { bot, notBot }.
   - app/u/[username]/actions.ts (server action, read the Next docs first): get the user from the server
     Supabase client (supabase.auth.getUser()); if none → error. reporter_username comes from
     user.user_metadata.user_name ONLY; reporter_id is never sent (column default auth.uid()).
     Insert into reports with the *user-session* client (NOT the admin client) so RLS applies; map
     unique violation code 23505 → "You already voted on this account for this repo."; revalidatePath.
   - components/vote-form.tsx (client, useActionState); components/vote-tally.tsx;
     components/votes-list.tsx (server).
   - Read the votes for the username on app/u/[username]/page.tsx; show the tally near the top.
4. RED (manual): integration — RLS: confirm an insert with a different reporter_id as an
   authenticated user is rejected (Supabase SQL editor), or verify via security-review in Step 14.
5. GREEN: fix.
6. REFACTOR: none.
7. Update documentation: none.
8. Verify: `npm run build`. Commit + push.
```

---

## Section 4: Relationships list (Outcome 4)

**Tools:**
- Skills: run
- MCPs: none
- External: browser

**EXEC NOTE (2026-12-11, Step 11 done):** Votes go through the user-session client (never admin). lib/reports.ts (validation + tally),
lib/votes.ts (submitVote/getVotes; 23505 -> duplicate, 23514 -> self), app/u/[username]/actions.ts (server action; reporter identity
comes only from the server session, form-sent reporter fields are ignored). Verified with a throwaway Supabase user (created and deleted
by the scripts): 16 DB checks (RLS rejects faked reporter_username / reporter_id, self-vote, bad repo/verdict, update, delete) and 16 UI
checks against the running page; reports table left empty. Test-script gotchas: React inserts <!-- --> between text nodes, and server
action hidden inputs include value-less `$ACTION_REF_1` and HTML-escaped values. Not tested: a real browser click-through while signed in.

### Step 12: Repos the user was active in, with vote counts

```text
1. RED (manual): expectations
   - /u/<user> shows "Repos this account was active in": one row per repo with an activity count,
     sorted by count desc, linking to https://github.com/<owner/repo>; repos with votes show
     "🚩 N" and/or "✅ M".
   - Repos that voted on the user but have no stored activity still appear (with 0 activities).
2. Document: none.
3. GREEN:
   - lib/relationships.ts (pure): buildRelationships(activities, votes) → rows { repo, activityCount, botVotes, notBotVotes }.
   - components/relationships-list.tsx; render it on app/u/[username]/page.tsx.
4. RED (manual): integration — after the votes from Step 11, repo A shows ✅ 1 and repo B shows 🚩 1.
5. GREEN: fix.
6. REFACTOR: none.
7. Update documentation: none.
8. Verify: `npm run build`. Commit + push.
```

---

**EXEC NOTE (2026-12-11, Step 12 done):** lib/relationships.ts groups repos case-insensitively; vote-only repos show with 0 activities. Verified with a throwaway voter (✅/🚩 counts, vote-only row, GitHub links, sort order); reports table left empty.

## Section 5: Cross-account matching (Outcome 2)

**Tools:**
- Skills: run
- MCPs: none
- External: browser

### Step 13: "Other accounts posting similar text"

```text
1. RED (manual): expectations
   - With two related demo accounts pre-loaded, /u/<account-a> shows a section
     "Other accounts posting similar text" listing <account-b> with the match count and up to 3 links,
     with each account linking to /u/<account-b>.
   - With no matches: "No other accounts in our database posted similar text (N accounts checked)".
   - Page order: summary + tally, clusters, activity, relationships, votes, then this section.
2. Document:
   - Comment in lib/lookup.ts: only accounts already in the database can match.
3. GREEN:
   - lib/cross.ts (pure): groupByAuthor(rows) → [{ author, matchCount, examples: up to 3 {repo,url} }]
     sorted by matchCount desc; matchCount counts distinct other_id values.
   - lib/lookup.ts getResults: add rpc("cross_account_matches", { p_author, p_threshold }) →
     groupByAuthor; also return the total number of distinct authors in lookups.
   - components/cross-accounts.tsx, rendered on app/u/[username]/page.tsx as the last section.
4. RED (manual): integration — the looked-up user never appears in their own cross-account list.
5. GREEN: fix.
6. REFACTOR: none.
7. Update documentation: none.
8. Verify: `npm run build`. Commit + push.
```

---

**EXEC NOTE (2026-12-11, Step 13 done):** Deviation: per-author grouping is done in SQL (migration 20261211120000_cross_account_summary.sql, function cross_account_summary, one row per other author, up to 3 examples) instead of a pure groupByAuthor, because cross_account_matches returns up to 20 rows per activity and would hit the 1000-row API cap. lib/cross.ts is a small pure mapper (drops self, sorts). Only accounts already in our database can match. Verified with two synthetic accounts sharing one vector (A/B list each other with counts, links, never themselves, page order correct); all synthetic rows deleted. Test gotcha: reusing a real account's vector makes that account match too.

## Section 6: Ship & rehearse

**Tools:**
- Skills: security-review, claude-in-chrome
- MCPs: none
- External: Vercel dashboard

### Step 14: Security review, deploy, manual checks, rehearse (Task)

```text
1. Scope:
   - Artifact(s): whole repo; the Vercel production deployment
   - Desired end state: production passes the spec's Validation checks; demo rehearsed twice.
2. Tooling:
   - Skills: security-review, claude-in-chrome
   - External: Vercel dashboard
3. Do the work:
   - Run security-review: no server secret imported into a client component, no NEXT_PUBLIC_ on secrets,
     RLS on all 3 tables, the reports insert uses the session client, no GitHub write calls.
   - `npm run build`, commit, push; wait for the Vercel deploy to be Ready.
   - Run the spec.md Validation checks on the Vercel URL (claude-in-chrome can drive them):
     data matches github.com → activity list shows full text → demo cluster cards → cross-account → sign-in + votes + duplicate +
     self-vote → relationships vote counts → "User not found" → dependabot[bot] → cached second lookup.
   - Rehearse the 60-second demo twice; record a backup screen capture.
4. Verify:
   - Every Validation check passes on the Vercel URL.
5. Document:
   - Tick todo.md; move any unfinished outcomes to the top of backlog.md.
```

---

## Deployment
- Vercel auto-deploys `main` on every push (set up in Step 3). Env vars live in Vercel → Settings →
  Environment Variables; after changing them, redeploy.
- Supabase schema changes go only through `supabase/migrations/` + `npx supabase db push`.
- After the Vercel URL changes, add it to Supabase Auth → URL Configuration redirect URLs.

## Success metrics
- The Vercel URL passes all checks in spec.md → Validation.
- The demo shows at least one cluster card for a pre-loaded account within 3 seconds (cache hit).
- No secret appears in the browser bundle; the GitHub token cannot write.
