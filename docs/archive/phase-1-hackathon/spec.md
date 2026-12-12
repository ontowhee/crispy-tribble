# Hopefully Human Changelog (Supabase Builder Day 2026)

## Starting Context
> "building from scratch. Never used supabase before. Never used nextjs. Never used github api. Never deployed to vercel."

- Hard constraints: solo, **90 minutes total** at Supabase Builder Day 2026 (2026-12-10).
- The repo already contains the official Next.js + Supabase starter kit (Next.js 16.5.1,
  `@supabase/ssr`, Tailwind, shadcn/ui, email/password auth pages). A Supabase project is
  already linked through the Supabase CLI, and there is an empty migration
  `supabase/migrations/20261211021902_create_activities.sql`. Git remote:
  `gh:ontowhee/crispy-tribble.git`.
- Discovery research and prior art: see `research.md`.

## Goal
A web app where open-source maintainers and hiring managers look up a GitHub username and
see that user's recent public writing (PRs, issues, comments) grouped into clusters of near-identical text
using pgvector, plus a recent activity list. It also shows other accounts posting the same
text and "bot" / "not bot" votes from signed-in maintainers, so maintainers can spot
copy-paste bot spam and bot farms, and see which accounts others have already assessed.

## Audience
Open-source maintainers who want to judge whether a contributor is a bot, and hiring managers who want
to review a candidate's open-source work and communication. Public website;
lookups need no account, and voting requires GitHub sign-in.

## Outcomes
1. As a maintainer, I want to enter a GitHub username and see **all their recent public
   activity with the original text in one place**, plus **cluster cards** of their
   near-identical texts ("posted 14× across 11 repos"), so that I can review their
   contributions without clicking through GitHub and spot template spam.
2. As a maintainer, I want to see **other accounts** that posted near-identical text, so
   that I can spot bot farms.
3. As a maintainer, I want to **sign in with GitHub** and **vote** on an account as **bot** or
   **not bot** for an `owner/repo`, and see the vote counts, so that other maintainers can see
   it has already been assessed.
4. As a maintainer, I want to see the **relationships list** for a looked-up user: the repos
   they have been active in, with 🚩 bot / ✅ not-bot vote counts per repo, plus the list of votes.

Build priority (cut from the bottom if time runs out): 1 → 3 → 4 → 2.
(supersedes: 1 → 2 → 3 → 4; cross-account matching moved last because it depends most on
spam examples.)

## Out of Scope
- **Never:** writing anything to GitHub (no comments, labels, closing PRs). The GitHub token
  is read-only.
- **Never:** private repos or private activity. Public data only.
- Deferred increments: see `backlog.md`. The top item worth designing around is verifying
  that a reporter maintains the repo; keep `reports.repo` as plain `owner/repo` text so a
  later check can be added.

## Tech Stack (locked)
- **Chosen:**
  - Next.js 16.5.1 (App Router, TypeScript) from the existing starter. `proxy.ts` replaces
    middleware in this version; read `node_modules/next/dist/docs/` before writing Next code
    (per AGENTS.md).
  - Supabase: Postgres + **pgvector** (`vector(384)`), Supabase Auth with the **GitHub**
    provider, migrations through the Supabase CLI, `@supabase/ssr` and `@supabase/supabase-js`.
  - Embeddings: **Supabase built-in `gte-small`** (384 dims) in the Supabase Edge Function
    `embed` (`supabase/functions/embed`), called from the Next.js server with a shared secret
    (`EMBED_SECRET`). Batches of 4 texts, one call at a time (Edge Function worker limits).
    Input truncated to 1,000 chars for embedding; the full text is still stored and shown.
  - GitHub REST API via plain `fetch` with a server-side `GITHUB_TOKEN` (fine-grained,
    public repositories, read-only).
  - UI: Tailwind + the shadcn/ui components already in the starter.
  - Hosting: **Vercel**, imported from the GitHub repo.
- **Runner-up and why it lost:** OpenAI `text-embedding-3-small` from a Next.js route. It was
  originally chosen, but the account has no credits and the budget is $0, so it was replaced
  (2026-12-10). See Decisions.
- Decided here, not revisited in the plan.

### Environment variables
| Name | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | public key, protected by RLS |
| `SUPABASE_SECRET_KEY` | server only | writes `activities` and `lookups` |
| `EMBED_SECRET` | server only + Supabase function secret | authorises calls to the `embed` Edge Function |
| `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY` | server only | GitHub App installation token for GitHub API reads (key = base64 PEM) |

Server-only secrets never get the `NEXT_PUBLIC_` prefix. They live in `.env.local`
(gitignored) locally and in Vercel Project → Settings → Environment Variables.

## Components / Boundaries
- **GitHub fetcher** (server): username → `{ user: { login, type } | null, events: RawEvent[] }`.
  Calls `GET /users/:u` (404 → not found; `type === "Bot"` → bot) and
  `GET /users/:u/events/public?per_page=100&page=1..3`. Read-only GETs only.
- **Event → activity parser** (pure function): `RawEvent[]` → `Activity[]`. Keeps
  `PullRequestEvent` (opened), `IssuesEvent` (opened), `IssueCommentEvent` (created) and
  `PullRequestReviewCommentEvent` (created). Text = title + "\n\n" + body for PRs and issues,
  or the comment body for comments. Trimmed and truncated to 2,000 chars. Drops text under
  20 chars. Fields: event id, type, author (lowercased), repo (`owner/repo`), text, url, created_at.
- **Embedder** (server): `string[]` → `number[][]` via the `embed` Edge Function (gte-small), in batches of 4. Only called for
  activities whose event id is not already stored.
- **Lookup service** (server route or server action): orchestrates the cache check, fetch,
  parse, embed and upsert, then returns the clusters, cross-account matches and
  relationships for a username.
- **Database** (Supabase migration):
  - `activities`: `id` (GitHub event id, text, primary key), `author`, `type`, `repo`, `text`,
    `url`, `created_at`, `embedding vector(384)`. RLS: public `select`; writes only through
    the secret key.
  - `lookups`: `username` (pk, lowercased), `fetched_at`. RLS: public `select`; writes only
    through the secret key.
  - `reports`: `id`, `reported_username` (lowercased), `repo`, `reporter_id` (uuid, references
    `auth.users`), `reporter_username`, `verdict` (`'bot'` | `'not_bot'`, not null), `note`
    (≤ 500 chars, nullable), `created_at`; unique
    (`reporter_id`, `reported_username`, `repo`). RLS: public `select`; `insert` only for
    `authenticated` where `reporter_id = auth.uid()`; no update or delete.
  - SQL function `match_activities(query_embedding, threshold, exclude_author | only_author)`
    returning matching activities with similarity, called through RPC.
- **Clusterer** (server logic): a user's activities + pairwise matches at ≥ SIMILARITY_THRESHOLD (0.96) → clusters.
  A cluster is a connected group of ≥ 2 of the user's activities linked by ≥ SIMILARITY_THRESHOLD (0.96) similarity.
  Each cluster shows: sample text, count, number of distinct repos, and links.
- **Cross-account matcher**: for each cluster, a representative embedding is matched against
  other authors' activities at ≥ SIMILARITY_THRESHOLD (0.96), and results are grouped by author with match counts.
- **Auth**: "Sign in with GitHub" (Supabase GitHub provider, no extra scopes) in the header,
  plus sign-out. Reporter username comes from `user.user_metadata.user_name`. The starter's
  email/password pages are removed.
- **UI pages**: `/` has a search box and sign-in button. `/u/[username]` shows a summary, the
  vote tally ("🚩 N bot · ✅ M not bot"), cluster cards, the **activity list** (every fetched
  activity, newest first: type, repo, date, GitHub link and the **full original text**, rendered
  as plain text, with long text collapsible, and a "repeated ×N" badge on clustered items), the
  relationships list, the votes list, the vote form (when signed in), and the "Other accounts
  posting similar text" section.

## Behavior and Edge Cases
- "Near-identical" means **cosine similarity ≥ 0.96** (gte-small; see Decisions).
- Text under **20 characters** is never embedded or clustered.
- Usernames are **lowercased** everywhere they are stored or compared.
- **Cache:** if `lookups.fetched_at` is under **10 minutes** old, serve from the database with no
  GitHub or embedding calls. Otherwise refetch and upsert activities by event id
  (idempotent, so no duplicates).
- **Known bots:** a login ending in `[bot]` or GitHub `type === "Bot"` short-circuits to
  "This is a GitHub App bot." Nothing is fetched beyond the user call, nothing is embedded
  or stored.
- **User not found** (GitHub 404): "User not found." Nothing is stored.
- **No public text activity:** "No public activity in the last 90 days."
- **No clusters:** "No repeated text found" plus the number of activities analysed.
- **GitHub, embedding-service or rate-limit error:** a clear error message. Nothing partial is stored (embed
  before writing, write the activities and the lookup together), and existing cached data is kept.
- **Votes (rows in `reports`):** require sign-in. The verdict is `bot` or `not_bot`. The voted-on
  username must match GitHub's username format and `repo` must match `owner/repo`. Voting on
  yourself (either verdict) is rejected. One vote per reporter, per account, per repo: a second
  vote gives "You already voted on this account for this repo." Changing a vote is not possible
  in this unit (backlog). Tallies count votes across all repos. The form states: "Votes are
  public and show your GitHub username."
- Activity text is always rendered as plain text, never as HTML.
- **Invariants (must never be possible):**
  - The app writing to GitHub.
  - A vote filed under someone else's identity (reporter id and username come from the
    server session, enforced by RLS `reporter_id = auth.uid()`; client-sent reporter fields
    are ignored).
  - Server secrets (`SUPABASE_SECRET_KEY`, `EMBED_SECRET`, `GITHUB_APP_PRIVATE_KEY`) reaching the browser.
  - The same activity being embedded twice.
- **Cost guard:** embeddings are free (Supabase gte-small). The `embed` function rejects calls without
  `EMBED_SECRET` and accepts at most 8 texts per call. The cache and embed-only-new rules limit GitHub usage.

## Validation
- **Verification command:** `npm run build`. No automated tests in this unit (Vitest is in the backlog).
- **"Works" means** that the deployed Vercel URL passes every manual check below in a browser.
- **The first check should be:** look up a user and compare the activities the app fetched
  (count, repos, links) with that user's public activity on github.com; they must match. Then:
  looking up a pre-loaded demo spam account shows at least one cluster card.
- **Golden fixtures:** 2–3 real public accounts with repeated, templated comments or PRs, found
  and pre-loaded before the demo (plus your own account as a "normal human" control).
- **Outcome → proving check:**
  1. Activity list + cluster cards → look up your own account → the recent activity list matches your
     public activity on github.com. Look up a demo spam account (if found) → at least one card
     "posted N× across M repos" with working links; your own account shows "No repeated text found"
     or only small clusters.
  2. Cross-account → with 2 related demo accounts pre-loaded, look up one → the other appears
     under "Other accounts posting similar text".
  3. Sign-in + vote → sign in with GitHub on the Vercel URL → vote "not bot" on a normal account for
     one repo → it appears with your username and the tally shows ✅ 1. Voting "bot" for a different
     repo → tally 🚩 1 · ✅ 1. Voting again for the same repo gives "You already voted on this account
     for this repo." Voting on yourself is rejected. Signed out, the vote form is not shown.
  4. Relationships → after the votes in check 3, the user's repo list shows the ✅/🚩 counts on the
     voted repos.
- **Edge checks:** a nonexistent username → "User not found." `dependabot[bot]` → bot message.
  A second lookup within 10 minutes is served from cache (no new rows, instant).

## Available tooling
**MCPs:**
- none (no Supabase or Vercel MCP connected)

**Skills:**
- `run`: launch the app locally to see changes working.
- `claude-in-chrome`: drive the browser through the manual checks in Validation.
- `security-review`: check for leaked secrets and correct RLS on `reports`, `activities` and `lookups`.
- `plan` / `execute-plan`: produce plan.md/todo.md from this spec and execute step by step.

**Notes:** run `security-review` before deploying to Vercel. Use `claude-in-chrome` for the
Outcome checks on the deployed URL.

## Decisions (resolved, not open)
- Decision: data source is the GitHub **Events API**, not `involves:` search, because it includes
  the user's own comment text in 3 calls. Supersedes: `involves:` search over PRs.
- Decision: table `activities` (PRs, issues, comments, review comments). Supersedes: `pull_requests`.
- Decision: emoji reactions are deferred (no per-user API and no text to embed).
- Decision: results are shown as **cluster cards**. Supersedes: table layout.
- Decision (2026-12-10, supersedes OpenAI embeddings): embeddings use Supabase `gte-small` (384 dims)
  in the `embed` Edge Function, because there is no budget for OpenAI credits. Migration
  `20261211041509_embedding_gte_small.sql` changes the column to `vector(384)`. A first lookup of
  ~110 activities takes ~20 s (sequential batches of 4); later visits hit the cache. The OpenAI
  spending-limit cost guard no longer applies; the function is protected by `EMBED_SECRET`.
- Decision (2026-12-10, review in Step 7): with gte-small, unrelated texts score ~0.82 and
  reworded spam ~0.97, so the 0.92 threshold must be re-tuned against real data in Step 7
  (likely 0.95+).
- Decision (2026-12-10, supersedes 0.92): **SIMILARITY_THRESHOLD = 0.96** for gte-small. Calibrated on gaearon's
  109 activities: at 0.92, related-but-different PRs chain into a 34-item cluster (false positives); at 0.96 the
  largest cluster is a real repeated template ("Closing as a duplicate of #…", 5×); reworded spam scored 0.972.
- Decision (2026-12-10): lookup cache is **10 minutes** (supersedes 1 hour): fresh enough, and still keeps page loads and post-vote refreshes fast and within the search limit of 30/min.
- Decision: one server `GITHUB_TOKEN` for all lookups; lookups need no sign-in. The user-token
  variant is in the backlog.
- Decision: reports are **votes** with a verdict `bot` / `not_bot`, and the page shows counts of
  each. Supersedes: bot-only reports.
- Decision: the results page shows **every fetched activity with its full original text**, a
  consolidated place to read the user's content without navigating GitHub. Supersedes: hiding
  one-off activity behind a count.
- Decision: GitHub sign-in is required to vote; the reporter is recorded but maintainership
  is not verified (backlog).
- Decision: the heuristic signals (account age, merge rate, heatmap) are cut (backlog).
- Decision: no automated tests; `npm run build` + manual checks.
- Decision: fetch up to 300 events (3 pages); 2,000-char text cap; 20-char minimum; 0.96 threshold (was 0.92);
  10-minute cache. (review at next review: tune the threshold against demo accounts)
- Decision: a cluster needs ≥ 2 activities; single-repo clusters are still shown, with the repo
  count displayed. (review at next review)
- Decision (2026-12-11, supersedes "Bot Or Not?"): the product name is **"Hopefully Human Changelog"** (short form "HH Changelog"),
  tagline "Someone's open-source work and communication, in one place." Used for the site title, header and GitHub apps.
- Decision (2026-12-11): hiring managers are a second audience. No behavior change yet. Review checkpoint: bot/not-bot votes and
  copy-paste clusters shown on a candidate's page could unfairly hurt a human, so decide whether votes should be hidden or reworded
  for that use case before promoting it. (review at next review)
- Decision: the starter's email/password auth pages and tutorial components are removed; GitHub
  is the only sign-in. (review at next review)
- Decision: report `repo` is format-checked only, not verified against GitHub. No extra API calls.
- Decision: Vercel deploy by importing the GitHub repo in the Vercel dashboard; the Supabase GitHub
  provider redirect allow list includes `http://localhost:3000/**` and the Vercel URL.
- Decision (2026-12-10, supersedes the Events-API-payload assumption): the Events API no longer
  includes PR title/body/html_url (PullRequestEvent payload = id, number, url, base, head). PRs are
  fetched instead with one Search API call `GET /search/issues?q=author:<user>+type:pr&sort=created&order=desc&per_page=100`
  (title, body, html_url, repository_url). PR activity id = `pr-<github id>`. PullRequestEvents are ignored.
  Comments and issues still come from the Events API.
- Decision (2026-12-11): comments also come from GraphQL `user.issueComments(last: 100)` (issue AND PR conversation
  comments, full text, no 90-day limit), because the Events API only covers the last 90 days / 300 events. Activity ids
  use GitHub's own object ids so both sources dedupe: `comment-<id>`, `review-comment-<id>`, `issue-<id>`, `pr-<id>`.
- Decision (2026-12-11): `GITHUB_TOKEN` is a **classic token with no scopes** (still read-only, public data only), because
  some orgs (e.g. django) block fine-grained tokens from GraphQL. Supersedes the fine-grained token.
- Decision (2026-12-11, supersedes the classic-token decision): server-side GitHub reads use a **GitHub App installation
  token** (app "Hopefully Human Changelog reader", no webhook, default read-only Metadata permission only), not a personal token: not
  tied to a person, not affected by org personal-token policies (django), and GitHub's recommended integration type. Sign-in
  stays on the existing OAuth App. Env: GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY (base64 PEM).
- Decision (2026-12-11): inline review comments older than the Events window and review summaries are not fetched (backlog).
- Decision: the Events API's 300-event cap may cover only days for active users, so the UI says
  "N most recent public activities", not "last 90 days".
- All questions are resolved above; nothing waits for plan time.
