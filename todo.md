# Todo: Hopefully Human Changelog

Vercel URL: https://crispy-tribble-one.vercel.app
Demo accounts: _(fill in at Step 9)_
Cut lines: at T+60 with Section 2 not done → finish it, then skip to Section 6. At T+75 → go to Section 6.
Build order: Outcome 1 → 3 → 4 → 2 (cross-account matching last).

## Section 0: Setup (→ T+15)
- [x] Step 1: Secrets and `.env.local` (Task)
  - [x] Copy the Supabase URL, publishable key and secret key
  - [x] Create a GitHub fine-grained token (public repos, read-only)
  - [x] Create an OpenAI key (hard spending limit: confirm in the OpenAI dashboard)
  - [x] Write .env.local; add names to .env.example
  - [x] Verify: `npm run dev` with no env warning; .env.local not in `git status`
- [x] Step 2: GitHub OAuth app + Supabase GitHub provider (Task)
  - [x] Create a GitHub OAuth App with the callback https://<ref>.supabase.co/auth/v1/callback
  - [x] Enable the GitHub provider in Supabase with the client ID and secret
  - [x] Set the Site URL and the localhost redirect URL
  - [x] Verify: provider shows Enabled
- [x] Step 3: First Vercel deploy (Task)
  - [x] Commit + push
  - [x] Import the repo in Vercel; add 5 env vars; redeploy
  - [x] Add the Vercel URL to the Supabase redirect URLs
  - [x] Verify: Vercel URL loads; write it at the top of this file

## Section 1: Database (→ T+22)
- [x] Step 4: Schema, RLS and similarity functions (Task)
  - [x] Enable vector; create activities, lookups and reports (with verdict bot / not_bot)
  - [x] RLS policies (public select; reports insert only where reporter_id = auth.uid())
  - [x] Functions similar_pairs and cross_account_matches
  - [x] `npx supabase db push`
  - [x] Verify: tables + functions visible; `npm run build`

## Section 2: Activity list + copy-paste detector, Outcome 1 (→ T+50)
- [x] Step 5: GitHub fetcher + event parser, exposed as JSON
  - [x] Manual RED written down and confirmed failing
  - [x] Remove the signed-out redirect in lib/supabase/proxy.ts
  - [x] lib/github.ts, lib/activities.ts, lib/bots.ts, lib/username.ts
  - [x] app/api/lookup/[username]/raw/route.ts
  - [x] Verify: JSON matches github.com; not-found + bot cases; `npm run build`; commit
- [x] Step 6: Embed + store with the 10-minute cache
  - [x] `npm install server-only` (OpenAI replaced by the Supabase gte-small `embed` Edge Function)
  - [x] lib/supabase/admin.ts, lib/embed.ts, lib/lookup.ts (runLookup), supabase/functions/embed
  - [x] app/api/lookup/[username]/route.ts
  - [x] Verify: rows stored; cache hit within 10 min; only new items embedded; no partial writes on error; commit
  - [ ] **YOU:** add `EMBED_SECRET` (copy from .env.local) to Vercel env vars; OPENAI_API_KEY can be deleted
- [x] Step 7: Clustering
  - [x] lib/cluster.ts (union-find, ≥2 items, activityId → clusterId)
  - [x] getResults: all activities newest first + similar_neighbors RPC; SIMILARITY_THRESHOLD = 0.96
  - [x] Verify: clusters + activities JSON sane; empty account OK; `npm run build`; commit
- [x] Step 8: Search page + results page (activity list + cluster cards)
  - [x] app/page.tsx + components/search-form.tsx
  - [x] app/u/[username]/page.tsx with all states
  - [x] components/cluster-card.tsx
  - [x] components/activity-list.tsx + activity-item.tsx (every activity, full plain text, collapsible, "repeated ×N")
  - [x] Remove starter hero/tutorial/deploy components; update layout metadata
  - [x] README quick section
  - [x] Verify: all states render; `<b>hi</b>` shows literally; `npm run build`; commit; check on Vercel
- [ ] SKIPPED for now (user chose Step 10 first; threshold part done in Step 7): Step 9: Demo accounts + threshold check (Task, max 5 min)
  - [ ] Find 2–3 spam-pattern accounts (optional; normal accounts also demo fine); pre-load on Vercel
  - [ ] Adjust the threshold if needed (0.88–0.95); note it in spec.md
  - [ ] Write the demo usernames at the top of this file

## Section 3: GitHub sign-in + bot / not-bot votes, Outcome 3 (→ T+68)
- [x] Step 10: Sign in with GitHub (replaces email/password)
  - [x] components/github-sign-in-button.tsx (no extra scopes)
  - [x] app/auth/callback/route.ts (safe `next` redirect)
  - [x] Update components/auth-button.tsx to show @username
  - [x] Delete the email/password pages, forms and app/protected; remove dead links
  - [x] Verify: sign-in works on localhost + Vercel; open-redirect blocked; commit
- [x] Step 10b: Read GitHub with a GitHub App instead of a personal token (Task)
  - [x] **YOU:** create GitHub App "Hopefully Human Changelog reader" (no webhook, no extra permissions), private key, install on your account
  - [x] Spike: installation token works for users, events, search AND GraphQL issueComments (incl. django)
  - [x] lib/github.ts uses @octokit/auth-app installation tokens; env GITHUB_APP_ID / _INSTALLATION_ID / _PRIVATE_KEY
  - [x] Remove GITHUB_TOKEN locally and from .env.example
  - [x] **YOU:** add GITHUB_APP_ID / _INSTALLATION_ID / _PRIVATE_KEY to Vercel, delete GITHUB_TOKEN there, revoke the old personal token on GitHub; then push + redeploy
  - [x] Verify locally: ontowhee 48 comments incl. django; [x] build; [x] live lookup works; [x] commit (3f765d4)
- [x] Step 11: Vote form (bot / not bot), tally + votes list
  - [x] lib/reports.ts (validateVote, tally)
  - [x] app/u/[username]/actions.ts (session client, RLS, 23505 → "already voted" message)
  - [x] components/vote-form.tsx with the public-vote notice; vote-tally.tsx; votes-list.tsx
  - [x] Verify: not-bot vote, bot vote, tally, duplicate, bad format, self-vote, signed-out; `npm run build`; commit

## Section 4: Relationships list, Outcome 4 (→ T+73)
- [x] Step 12: Repos the user was active in, with vote counts
  - [x] lib/relationships.ts (buildRelationships with bot / not-bot counts)
  - [x] components/relationships-list.tsx on the results page
  - [x] Verify: repo A ✅ 1, repo B 🚩 1; `npm run build`; commit

## Section 5: Cross-account matching, Outcome 2 (→ T+80)
- [x] Step 13: "Other accounts posting similar text"
  - [x] lib/cross.ts (groupByAuthor)
  - [x] cross_account_matches RPC in getResults
  - [x] components/cross-accounts.tsx as the last section of the results page
  - [x] Verify: related demo account appears; self is never listed; `npm run build`; commit

## Section 6: Ship & rehearse (T+80 → T+90, never skipped)
- [x] Step 14: Security review, deploy, manual checks, rehearse (Task)
  - [x] Run security-review; fix findings (raw debug endpoint disabled in production; rate limiting -> backlog 12)
  - [x] `npm run build`, push, Vercel Ready (66b17da)
  - [x] Run spec.md Validation checks on the Vercel URL (all except the real GitHub sign-in click-through: YOU)
  - [x] YOU: real sign-in click-through on production confirmed (signed in from /u/gaearon, returned to the same page, @ontowhee in header)
  - [x] Rehearsal and backup video dropped: builder day is over, this is now a regular project
  - [ ] Move unfinished outcomes to the top of backlog.md
