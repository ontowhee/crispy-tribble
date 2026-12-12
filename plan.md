# Plan: Phase 2, Bot Signals and Stable Identity

Source of truth: `spec.md` (phase 2). Phase 1 is archived in `docs/archive/phase-1-hackathon/`.
Stack is locked in the spec: Next.js 16.5.1 (read `node_modules/next/dist/docs/` before writing Next code),
Supabase Postgres, signals 1-3 as Postgres functions, signals 4-5 as pure TypeScript, Vitest + pgTAP.
Verification command: `npm run lint && npm test && npx supabase test db`

## Current Status

- Steps done: 15 / 16. Next step: Step 16 (manual sanity check, done by the user).

## Execution Notes

- (Resolved 2026-12-12: the user approved the push; all seven migrations applied to production, then the code was pushed to main.) **Step 15 was blocked on one approval.** The Supabase CLI refuses `db push --remote` from an agent run without `--yes`, and the auto-mode classifier denied that call. Seven migrations (20261212000000 was already requested earlier; 000100 through 000600 follow) are not on the production database yet. Do NOT push the app code to main before the migrations are applied: the new lookup code writes `author_id`, `github_user_id` and calls `claim_identity`, which production does not have yet. Commit c992572 on origin/main only added the first migration file and tests.
- Local Supabase stack: `npx supabase start` (Docker must be running). The pinned `supabase/.temp/rest-version` (git-ignored `v17.1`, left over from linking the remote project) names a PostgREST image that does not exist, so it was moved to `supabase/.temp/rest-version.bak`; the CLI then uses its default. Restore it only if a remote-only command needs it.
- `npm install -D vitest` needed `@types/node@^22` (vitest 5 peer range); Node here is v22, so that matches.
- `npx supabase test db` exits 1 when there are no test files, so `supabase/tests/database/rls_baseline_test.sql` exists as a real baseline test (RLS enabled on the three phase 1 tables) and Step 2 builds on it.
- `npm test` is `vitest run --passWithNoTests` so the verification command works before the first Vitest file exists.
- `npm run lint` was already failing on `tailwind.config.ts` (a `require()` import); fixed with an ES import.

## Planning decisions that the steps rely on

These decompose the spec; none revisit it.

1. **Author id comes from `getUser`.** All three activity sources (events, PR search, GraphQL comments) are
   scoped to one login, so every activity row of a lookup gets `author_id = getUser(login).id`. No
   per-event actor ids are needed, so the "id not found" fallback in the spec only applies to legacy rows.
2. **Legacy rows (phase 1) have `author_id` / `reported_user_id` null.** The first lookup of a login claims
   its null rows for the id that currently holds that login (`claim_identity`). Rows already holding an
   id are never reassigned. Legacy votes cast under a login that nobody looks up again stay visible under
   that login (spec: "unmatched old votes stay visible under their original login").
3. **Thresholds live in one place:** `lib/signals/config.ts`. The SQL signal functions take every
   threshold as a parameter (no hard-coded numbers in SQL), and TypeScript passes them in on each `rpc`.
   pgTAP tests pass explicit values.
4. **Each SQL signal function returns one row:** `(sample_n int, sufficient bool, value jsonb, notable bool,
   evidence jsonb)`, scans at most the latest 500 `activities` rows of the id, uses UTC, and is granted to
   `anon, authenticated`. `sufficient` is computed in SQL from the minimum-sample parameters; the TypeScript
   assembler additionally forces `notable = false` whenever `sufficient` is false.
5. **The assembler is pure:** `assembleSignals(input)` takes the three SQL rows plus the activities array and
   returns the five signals. Fetching (`rpc`) is a separate function, so the assembler is unit-testable
   without a database.
6. Vitest tests import with relative paths and never import files containing `import "server-only"`
   (`lib/github.ts`, `lib/supabase/admin.ts`). Pure logic stays in files that can be imported by tests.
7. Per `AGENTS.md`, migrations are pushed to the remote project only in Step 15, after the user confirms.

## Section 1: Test tooling

**Tools:** none

### Step 1: Add Vitest and pgTAP scaffolding (Task)

**EXEC NOTE (2026-12-12):** Done. Differences from the prompt: no `.gitkeep` (replaced by `rls_baseline_test.sql`), `--passWithNoTests` baked into the `test` script, `@types/node` bumped to ^22, and a pre-existing lint error in tailwind.config.ts fixed. See Execution Notes.

**NOTE:** The repo has no test runner (`package.json` scripts: dev, build, start, lint). Docker is installed;
the Supabase CLI is not on PATH, so use `npx supabase`. Nothing here tests framework behavior.

```text
1. Scope:
   - Artifact(s): package.json, package-lock.json, vitest.config.ts, supabase/tests/database/.gitkeep,
     lib/smoke.test.ts (deleted at the end of this step)
   - Desired end state: `npm test` runs Vitest and exits 0; `npx supabase test db` runs against a local
     Supabase stack and exits 0 with zero test files present; both are wired into the verification command.
2. Tooling:
   - Skills: none
   - MCPs: none
   - External: Docker running, `npx supabase`, npm
3. Do the work:
   - Run `npm install -D vitest supabase`.
   - Create vitest.config.ts: environment "node", include ["lib/**/*.test.ts"], alias "@" -> project root.
   - Add scripts to package.json: "test": "vitest run".
   - Create supabase/tests/database/.gitkeep so `supabase test db` has a directory.
   - Create lib/smoke.test.ts with one trivial assertion, confirm `npm test` finds and runs it, then delete it
     (so no framework-behavior test is committed).
   - Run `npx supabase start` once to confirm the local stack boots (leave it running for later steps).
4. Verify:
   - `npm run lint && npm test -- --passWithNoTests && npx supabase test db` exits 0.
5. Document:
   - README.md: add a "Running tests" section with the verification command and the Docker requirement.
```

## Section 2: Stable identity

**Tools:**
- Skills: security-review (run in Step 14, not here)
- MCPs: none
- External: none

### Step 2: Identity columns migration

**EXEC NOTE (2026-12-12):** Done. Migration 20261212000000_identity_columns.sql; tests in supabase/tests/database/identity_schema_test.sql (15 assertions). Note: reporter_id has no column grant, so a vote with a mismatched reporter_username is rejected by RLS (42501) as intended.

**NOTE:** Existing tables: `activities(author text, ...)`, `lookups(username pk, fetched_at)`,
`reports(reported_username, ..., unique (reporter_id, reported_username, repo))`. `authenticated` has column
level `insert` on `reports (reported_username, repo, reporter_username, verdict, note)` and RLS requires
`reporter_id = auth.uid()` and `reporter_username` = the session's GitHub username.

```text
1. RED: Write pgTAP tests first:
   - Create supabase/tests/database/identity_schema_test.sql (use `begin; select plan(N); ... select * from finish(); rollback;`):
     - activities has nullable bigint column author_id; an index exists on activities(author_id).
     - lookups has nullable columns github_user_id bigint, login text, account_created_at timestamptz.
     - reports has nullable bigint column reported_user_id.
     - Same voter, same reported_user_id, same repo, but two different reported_username values (rename case)
       -> the second insert violates a unique index (throws_ok 23505).
     - Same voter, same repo, reported_user_id NULL both times with different reported_username -> allowed
       (legacy rows are not blocked by the new index).
     - Existing constraint still holds: same voter + same reported_username + same repo is rejected.
     - As role `authenticated` with a valid session identity, an insert that sets reported_user_id succeeds
       (column grant includes it); an insert that tries to set reporter_id to someone else is rejected by RLS.
2. Document the migration:
   - Create supabase/migrations/20261212000000_identity_columns.sql with a header comment: identity is the numeric
     GitHub user id; login columns are display only; legacy rows keep null ids until claimed.
3. GREEN: Write MINIMAL migration:
   - alter table activities add column author_id bigint; create index activities_author_id_idx on activities (author_id).
   - alter table lookups add column github_user_id bigint, add column login text, add column account_created_at timestamptz;
     create index lookups_github_user_id_idx on lookups (github_user_id).
   - alter table reports add column reported_user_id bigint;
     create unique index reports_one_vote_per_id on reports (reporter_id, reported_user_id, repo) where reported_user_id is not null.
   - grant insert (reported_user_id) on public.reports to authenticated.
4. RED: Add a test that anon can still select from all three tables (RLS read policies unchanged) and that anon cannot insert into reports.
5. GREEN: no policy changes should be needed; fix the migration if the test fails.
6. REFACTOR: none expected; check the migration is idempotent-safe (single file, no data changes).
7. Update documentation: supabase/README.md gets a line on the new columns.
8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.
```

### Step 3: Identity SQL functions (claim, former logins, account votes)

**EXEC NOTE (2026-12-12):** Done. Migration 20261212000100_identity_functions.sql; pgTAP in identity_functions_test.sql (23 assertions). Behavior note: a legacy vote skipped because it would duplicate the same voter's vote for the same id and repo stays unclaimed (null id), so a LATER claim of that login by a different id could take it; accepted as a corner of phase 1 legacy data.

**NOTE:** Uses the `renamed` and `reused-login` fixtures from the spec. Fixture ids are small made-up numbers
(42, 99); logins are made-up (`alice`, `alice-dev`); no real accounts.

```text
1. RED: Write pgTAP tests first:
   - Create supabase/tests/database/identity_functions_test.sql. Seed with plain inserts (embedding column needs a
     384-dim vector: use `array_fill(0, array[384])::vector`).
   - claim_identity(p_user_id bigint, p_login text):
     - Legacy activities with author = 'alice' and author_id null get author_id = 42 when claim_identity(42,'alice') runs.
     - Legacy reports with reported_username = 'alice' and reported_user_id null get reported_user_id = 42.
     - Rows for 'alice' that already have author_id 42 or 99 are NOT changed by claim_identity(99,'alice').
       (reused-login: id 99 claiming 'alice' must not take id 42's rows.)
     - Rows of a different login are untouched.
     - Returns the number of rows claimed (activities + reports) as int.
   - former_logins(p_user_id bigint, p_current_login text) returns text[] of distinct lowercase logins, excluding the
     current one, drawn from activities.author, lookups.login/username and reports.reported_username for that id:
     - renamed fixture: id 42 has activities under 'alice' and lookups row 'alice-dev' -> for ('alice-dev') returns {alice};
       for ('alice') returns {alice-dev}.
     - reused-login fixture: id 99 current login 'alice' returns {} (id 42's logins never leak to id 99).
     - No other logins -> returns an empty array, not null.
   - account_votes(p_user_id bigint) returns setof reports ordered by created_at desc:
     - renamed: a vote stored with reported_username 'alice', reported_user_id 42 is returned for 42.
     - reused-login: querying 99 returns none of id 42's votes.
     - Votes with null reported_user_id are never returned (they are looked up by login in the fallback below).
   - account_votes_legacy(p_login text): returns votes where reported_user_id is null and reported_username = lower(p_login).
2. Document the functions:
   - Header comments in the migration stating who may call each (claim_identity: service_role only).
3. GREEN: Write MINIMAL SQL:
   - Create supabase/migrations/20261212000100_identity_functions.sql with the four functions
     (language sql / plpgsql, `set search_path = public`).
   - claim_identity is `security definer`, `revoke execute ... from public, anon, authenticated`, `grant execute ... to service_role`.
   - former_logins, account_votes, account_votes_legacy are `stable`, security invoker, granted to anon, authenticated.
4. RED: Add a test that anon CANNOT execute claim_identity and CAN execute the other three.
5. GREEN: adjust grants until it passes.
6. REFACTOR: none expected beyond naming.
7. Update documentation: supabase/README.md lists the four functions in one line each.
8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.
```

### Step 4: GitHub id plumbing and vote validation (TypeScript)

**EXEC NOTE (2026-12-12):** Done. lib/identity.ts (parseGitHubUser), author_id on Activity and all three parsers, reportedUserId on votes. Pulled forward from Step 5 only what was needed to keep the tree compiling: lookup.ts and the raw route pass user.id to the parsers, submitVote writes reported_user_id, castVote reads github_user_id from the lookups table (null until Step 5 writes it, which gives the identity error message).

**NOTE:** `getUser()` in lib/github.ts returns `{ login, type }` and is `server-only` (not unit-testable). Put pure
logic in lib/activities.ts and lib/reports.ts, which tests can import. `Activity` is defined in lib/activities.ts.

```text
1. RED: Write Vitest tests first:
   - Create lib/activities.test.ts:
     - parseEvents(events, authorId) sets author_id on every returned activity.
     - parsePRs(items, author, authorId) and parseGraphQLComments(nodes, author, authorId) set author_id.
     - Existing behavior preserved: author lowercased, text trimmed/truncated to 2000, items under 20 chars dropped.
     - dedupeActivities keeps one activity when the same id comes from Events and GraphQL, and keeps the author_id.
   - Create lib/reports.test.ts:
     - validateVote requires reportedUserId to be a positive integer; a missing, zero, negative or non-integer id returns
       an error message (MESSAGES.identity).
     - A valid vote returns reportedUserId in the ValidVote.
     - Existing rules still pass: self vote rejected (login compare), bad repo, bad verdict, note over 500 chars.
   - Create lib/identity.test.ts (new pure helper):
     - parseGitHubUser(json) returns { id, login, type, createdAt } and rejects (null) a payload with no numeric id or no created_at.
2. Document: JSDoc on Activity (author_id = numeric id of the account that wrote it) and on parseGitHubUser.
3. GREEN: Write MINIMAL code:
   - Create lib/identity.ts exporting GitHubUserInfo and parseGitHubUser.
   - Update lib/activities.ts: add author_id: number to Activity; thread authorId through the three parsers.
   - Update lib/reports.ts: add reportedUserId to VoteInput/ValidVote, add Vote.reported_user_id, MESSAGES.identity, validation.
   - Update lib/github.ts getUser() to return parseGitHubUser(json) (login, type, id, createdAt); GitHubUser type extended.
4. RED: Add a test that activities from two different accounts with the same activity id but different author_id values are still deduplicated by id only (dedupe stays id-based, as in phase 1).
5. GREEN: confirm behavior; no code change should be needed.
6. REFACTOR: remove any duplicated null handling.
7. Update documentation: header comment in lib/activities.ts mentions author_id.
8. Verify: `npm run lint && npx tsc --noEmit && npm test`.
```

### Step 5: Wire identity into lookup, results, votes and the page (Task)

**EXEC NOTE (2026-12-12):** Done (wiring only). Differences from the prompt: VoteForm needs no hidden id field because castVote reads github_user_id from the lookups row on the server. A lookups row with a null github_user_id (phase 1) counts as a cache miss, so the first lookup after this change refetches and claims. Existing activity rows are updated (author, author_id) to follow the account. Known limit: the similarity RPCs (similar_neighbors, cross_account_summary) still key on the login text, so rows stored under an OLD login that GitHub no longer returns do not take part in clustering; tracked in backlog.

**NOTE:** Wiring only; the logic was tested in Steps 2-4. `runLookup` uses the admin client (bypasses RLS). The
page is `app/u/[username]/page.tsx` (Cache Components: params are read inside Suspense).

```text
1. Scope:
   - Artifact(s): lib/lookup.ts, lib/votes.ts, app/u/[username]/actions.ts, app/u/[username]/page.tsx,
     components/vote-form.tsx, components/votes-list.tsx, components/identity-note.tsx (new),
     app/api/lookup/[username]/route.ts
   - Desired end state: lookups are keyed by id end to end; `/u/alice-dev` and `/u/alice` behave as in the spec scenario.
2. Tooling:
   - Skills: none
   - MCPs: none
   - External: local Supabase stack (`npx supabase start`), `npm run dev`
3. Do the work:
   - lib/lookup.ts runLookup: after getUser, pass user.id to the parsers; upsert activities with
     `onConflict: "id"` and UPDATE (not ignore) author and author_id so a renamed account's existing rows follow the id;
     markFetched writes github_user_id, login, account_created_at; then call rpc `claim_identity(user.id, login)`.
   - lib/lookup.ts LookupStatus: add userId and login to "fetched"/"cached"/"empty" results. On a cache hit, read
     github_user_id and login from the lookups row.
   - lib/lookup.ts getResults: query activities by author_id (not author); call rpc `former_logins`; return
     { userId, login, formerLogins } with the existing fields. The similarity RPCs stay as they are.
   - lib/votes.ts: submitVote inserts reported_user_id; getVotes(supabase, userId, login) combines rpc `account_votes(userId)`
     and `account_votes_legacy(login)` and sorts newest first.
   - actions.ts / vote-form.tsx: pass reportedUserId as a hidden field; the action re-reads it from the lookups row on the
     server (never trusts the browser value) and passes it to submitVote.
   - components/identity-note.tsx: renders "formerly <login>, <login>" links when formerLogins is non-empty.
   - page.tsx: show the note under the @login heading; use the new getVotes signature.
   - route.ts: include userId and formerLogins in the JSON.
4. Verify:
   - `npm run lint && npx tsc --noEmit && npm test && npx supabase test db`
   - Manual (local, with a seeded second login for one id, via a small SQL snippet in the PR notes): /u/<new login> shows
     the former-login note and the votes; /u/<old login> held by a different id shows none of them.
5. Document:
   - README.md: one paragraph on identity by numeric id and the "formerly" note.
```

## Section 3: SQL signals

**Tools:** none

### Step 6: signal_account_age

**EXEC NOTE (2026-12-12):** Done. Migration 20261212000200_signal_account_age.sql; pgTAP in signal_account_age_test.sql (19 assertions). Shared 'latest 500' selection is an inline CTE per function (no shared view).

**NOTE:** Output shape and scan cap per "Planning decisions" 3-4. Signal 1 default notable rule: account younger than
30 days AND at least 50 activities. Minimum sample: creation date known and at least 10 activities.

```text
1. RED: Write pgTAP tests first:
   - Create supabase/tests/database/signal_account_age_test.sql. Fixtures via generate_series inserts; ids and logins made up.
   - bot-like: id 1, lookups.account_created_at = now() - 2 days, 200 activities in the last 24 hours ->
     sufficient = true, notable = true, value->>'account_age_days' = '2', value->>'activity_count' = '200'
     (activity_count counts at most 500), evidence contains created_at, earliest and latest activity timestamps.
   - human-like: id 2, created 3 years ago, 150 activities over 12 months -> sufficient, notable = false.
   - sparse: id 3, created 2 days ago, 4 activities -> sufficient = false, notable = false, sample_n = 4.
   - No lookups row / null account_created_at, 20 activities -> sufficient = false.
   - Boundary: exactly 30 days old with 50 activities -> notable = false (strictly younger than 30 days).
   - Scan cap: id 4 with 600 activities -> value->>'activity_count' = '500'.
   - Other accounts' rows never counted (id 1's call ignores id 2's activities).
2. Document: header comment describing parameters
   (p_user_id, p_min_activities, p_max_age_days, p_min_notable_activities) and the return columns.
3. GREEN: Write MINIMAL SQL:
   - Create supabase/migrations/20261212000200_signal_account_age.sql: function
     signal_account_age(p_user_id bigint, p_min_activities int, p_max_age_days int, p_min_notable_activities int)
     returns table (sample_n int, sufficient bool, value jsonb, notable bool, evidence jsonb), stable,
     `set search_path = public`, scanning `activities where author_id = p_user_id order by created_at desc limit 500`
     joined to lookups on github_user_id.
   - grant execute to anon, authenticated.
4. RED: Add a test that the function returns exactly one row for an id with no data (sufficient = false, sample_n = 0).
5. GREEN: make it pass.
6. REFACTOR: keep the shared "latest 500" selection easy to reuse in Steps 7-8 (a SQL view or inline CTE, whichever is simpler
   to read; no premature abstraction).
7. Update documentation: supabase/README.md signal-functions table gets a row.
8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.
```

### Step 7: signal_activity_heatmap

**EXEC NOTE (2026-12-12):** Done. Migration 20261212000300_signal_activity_heatmap.sql; pgTAP in signal_activity_heatmap_test.sql (19 assertions, run under a non-UTC session timezone to prove UTC). value = {hours_active, days_active, span_days, grid}; weekday 0 = Sunday.

**NOTE:** UTC only. Default minimums: at least 30 activities spanning at least 7 days. Default notable: activity in at
least 20 of the 24 hours of the day.

```text
1. RED: Write pgTAP tests first:
   - Create supabase/tests/database/signal_activity_heatmap_test.sql:
     - bot-like: 240 activities, 10 per hour of day for 24 hours, across 8 days -> sufficient, notable,
       value->>'hours_active' = '24', value->'grid' is a 7x24 integer matrix (weekday index 0-6 in rows), counts sum to 240.
     - human-like: 150 activities all between 09:00 and 17:59 UTC over 12 months -> hours_active = 9, notable = false.
     - Boundary: activity in exactly 19 hours -> notable = false; exactly 20 -> notable = true.
     - Span rule: 40 activities all inside one day -> sufficient = false (span under 7 days), notable = false.
     - Sample rule: 29 activities over 30 days -> sufficient = false; 30 -> sufficient = true.
     - UTC: a post at 23:30 UTC on a Sunday lands in weekday 0 / hour 23 even if the database session timezone is not UTC
       (set timezone to 'America/Los_Angeles' in the test).
     - Scan cap 500 and isolation between ids, as in Step 6.
2. Document: header comment (parameters p_user_id, p_min_activities, p_min_span_days, p_notable_hours).
3. GREEN: Write MINIMAL SQL in supabase/migrations/20261212000300_signal_activity_heatmap.sql:
   - function signal_activity_heatmap(p_user_id, p_min_activities, p_min_span_days, p_notable_hours) with the same return shape;
     evidence = { grid } and value = { hours_active, days_active, span_days, grid }.
   - grant execute to anon, authenticated.
4. RED: Add a test that the grid has 7 rows x 24 columns even when most cells are zero.
5. GREEN: make it pass.
6. REFACTOR: share the "latest 500" selection approach chosen in Step 6.
7. Update documentation: supabase/README.md table row.
8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.
```

### Step 8: signal_burst_timing

**EXEC NOTE (2026-12-12):** Done. Migration 20261212000400_signal_burst_timing.sql; pgTAP in signal_burst_timing_test.sql (17 assertions). Evidence shape is {posts: [{id, repo, url, created_at}]} (max 50); the window is inclusive of both ends.

**NOTE:** Default: at least 5 posts inside any 60-second window across at least 3 distinct repos. Minimum sample: 5 activities.
Evidence is the posts of the biggest qualifying burst (largest post count; ties: earliest).

```text
1. RED: Write pgTAP tests first:
   - Create supabase/tests/database/signal_burst_timing_test.sql:
     - bot-like: 30 posts inside 60 seconds across 10 repos -> sufficient, notable, value->>'max_burst_posts' = '30',
       value->>'burst_repos' = '10', evidence lists the posts (id, repo, url, created_at) in time order.
     - human-like: 150 posts spaced at least 10 minutes apart -> notable = false, max_burst_posts = 1.
     - Same-repo burst: 8 posts inside 60 seconds all in ONE repo -> notable = false (needs at least 3 repos).
     - Boundary: 5 posts across 3 repos inside exactly 60 seconds (first to last) -> notable = true; 61 seconds -> false.
     - Boundary: 4 posts across 3 repos inside 60 seconds -> notable = false.
     - Sparse: 4 posts -> sufficient = false.
     - Two bursts: the evidence is the larger one.
     - Scan cap 500 and isolation between ids.
2. Document: header comment (parameters p_user_id, p_min_activities, p_window_seconds, p_min_posts, p_min_repos).
3. GREEN: Write MINIMAL SQL in supabase/migrations/20261212000400_signal_burst_timing.sql: window-based count of posts in
   [t, t + p_window_seconds] for each post, distinct repos in that window, pick the best qualifying window.
4. RED: Add a test that evidence is capped at 50 posts for a very large burst, with value->>'max_burst_posts' still the true count.
5. GREEN: make it pass.
6. REFACTOR: tidy the window query for readability.
7. Update documentation: supabase/README.md table row.
8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.
```

## Section 4: TypeScript signals and the panel

**Tools:** none

### Step 9: Signal config, types and repetition (tf-idf)

**EXEC NOTE (2026-12-12):** Done. lib/signals/{types,config,repetition}.ts with tests. Algorithm note: plain smoothed tf-idf scored reworded templates too low (a swapped word's high idf outweighs the shared words), so repetition uses sublinear tf (1 + ln count) and a damped idf (1 to ~2); documented in repetition.ts. The 0.7 cosine default is unchanged. The generic-text boilerplate phrase list already lives in config.ts (Step 10 uses it).

**NOTE:** All thresholds are constants in lib/signals/config.ts (Planning decision 3). Repetition default: at least 5 texts of
at least 20 characters; notable when at least 30% of texts have a tf-idf cosine of at least 0.7 to another of the account's texts.

```text
1. RED: Write Vitest tests first:
   - Create lib/signals/repetition.test.ts:
     - 20 template texts with small word changes (one noun swapped) -> value.sharePct >= 90, notable = true, evidence lists matching pairs
       with urls (cap 10 pairs).
     - 150 varied, substantive texts about different topics -> notable = false.
     - 4 texts -> sufficient = false, sampleN = 4, notable = false.
     - Texts under 20 characters are excluded from sampleN.
     - Boundary: exactly 30% of texts matching -> notable = true; just under -> false (use a 10-text fixture: 3 vs 2 matching).
     - Identical texts count as matching (cosine 1.0); two texts with no shared vocabulary do not.
     - Deterministic: calling twice returns deeply equal output and the same pair order.
     - Punctuation, case and numbers do not change tokenization results: "Fix #123!" and "fix 456" tokenize the same way
       (digits dropped) in the tokenizer test.
   - Create lib/signals/config.test.ts: every minimum and threshold is a positive number (guards against a typo).
2. Document: types in lib/signals/types.ts (SignalId, SignalResult: id, label, status "ok" | "insufficient", value, summary, caveat,
   notable, sampleN, minSample, evidence[]), JSDoc on tf-idf choices.
3. GREEN: Write MINIMAL code:
   - Create lib/signals/types.ts, lib/signals/config.ts (all defaults from spec.md's signal table, plus the SQL parameters:
     5 signals x thresholds), lib/signals/repetition.ts (tokenizer, tf-idf over the account's texts, pairwise cosine, share of texts with
     a match, pair evidence). No new dependency.
4. RED: Add a performance test: 500 texts of 2000 characters completes in under 2 seconds (guards against an O(n^2) blowup with
   a large constant; cap compared texts to the latest 500 as in SQL).
5. GREEN: make it pass (cap input to 500 most recent texts).
6. REFACTOR: separate tokenize / vectorize / compare for readability.
7. Update documentation: lib/signals/config.ts header explains each constant and links to spec.md's table.
8. Verify: `npm run lint && npx tsc --noEmit && npm test`.
```

### Step 10: Generic-text signal

**EXEC NOTE (2026-12-12):** Done. lib/signals/generic-text.ts (isGeneric, genericTextSignal) with tests; added minTextLength and maxTexts to the genericText config.

**NOTE:** Default: a text is generic when it matches the boilerplate phrase list, OR has 5 words or fewer and no code reference
(backtick, file path like `a/b.ts`, or `#123`), OR is link-only. Notable when at least 50% of texts are generic. Minimum: 5 texts
(texts under 20 characters are already dropped upstream, so tests build texts of at least 20 characters).

```text
1. RED: Write Vitest tests first:
   - Create lib/signals/generic-text.test.ts:
     - Boilerplate phrases ("Great project, thanks for sharing this with the community!") are generic; the phrase list lives in config.
     - Short text with no code reference is generic ("Looks good to me, thanks a lot"); the same length WITH a backtick or `#123` or a file path is not.
     - A link-only text ("https://example.com/some/long/path/to/a/page") is generic.
     - 10 texts, 6 generic -> sharePct 60, notable = true; 4 generic -> notable = false; exactly 50% -> notable = true.
     - 4 texts -> sufficient = false.
     - Case-insensitive phrase matching; punctuation ignored.
     - Evidence lists the generic texts (id, repo, url, first 120 chars), capped at 20.
     - Human-like fixture of 150 substantive texts -> notable = false.
2. Document: JSDoc on isGeneric describing the three rules; note in the caveat that short replies like "LGTM" are normal for maintainers.
3. GREEN: Write MINIMAL code: lib/signals/generic-text.ts using the phrase list and rules from lib/signals/config.ts.
4. RED: Add a test for a text with more than 5 words, no phrase match, no code reference -> NOT generic (false-positive guard).
5. GREEN: make it pass.
6. REFACTOR: none expected beyond naming.
7. Update documentation: config.ts comment on how to extend the phrase list.
8. Verify: `npm run lint && npx tsc --noEmit && npm test`.
```

### Step 11: Signal assembler (first test: the sparse account)

**EXEC NOTE (2026-12-12):** Done. lib/signals/{index,summaries,fixtures}.ts with tests. The assembler takes SQL rows as SignalRow (sampleN, sufficient, value, notable, evidence, grid?) and returns a plain array of five SignalResult. Wording test uses a whole-word regex (/\b(bots?|spam|fake)\b/) because 'both' contains 'bot'. Step 12 must build the heatmap SignalRow with a non-empty evidence item plus grid, so notable heatmaps have evidence.

**NOTE:** The assembler is pure: it takes the three SQL rows (as parsed objects) and the activities, returns the five SignalResult objects in fixed
order (account age, heatmap, burst, repetition, generic text). Wording rules from the spec: no "bot", "spam" or "fake" in any summary or
caveat; every signal has a caveat; a notable signal always has evidence.

```text
1. RED: Write Vitest tests first:
   - Create lib/signals/fixtures.ts (synthetic builders, no real accounts): botLike(), humanLike(), sparse() returning
     { activities, sql: { accountAge, heatmap, burst } } shaped like the SQL rows (built in TypeScript with the same values the
     pgTAP fixtures produce).
   - Create lib/signals/index.test.ts:
     - FIRST TEST: sparse (4 activities) -> all five signals status "insufficient", notable = false, summaries show "not enough data (4 of N)"
       with the right N per signal from config.
     - botLike -> all five signals "ok" and notable, each with non-empty evidence.
     - humanLike -> all five "ok", none notable.
     - Fixed order of the five signals regardless of input.
     - If a SQL row says sufficient = false but notable = true, the assembler returns notable = false.
     - A notable signal whose evidence is empty is returned as notable = false (spec: no evidence, no marker).
     - Wording invariant: for all three fixtures, no summary or caveat matches /bot|spam|fake/i; every signal has a non-empty caveat.
     - No aggregate: the result has no score, total or verdict field (assert keys).
     - Deterministic: two calls return deeply equal output.
2. Document: JSDoc on assembleSignals with the input/output shapes; summary templates live in lib/signals/summaries.ts.
3. GREEN: Write MINIMAL code:
   - Create lib/signals/summaries.ts (neutral summary strings and per-signal caveats), lib/signals/index.ts (assembleSignals).
4. RED: Add a test for partial failure input: one SQL row missing (null) -> that signal is "insufficient" with "not available", the other
   four unaffected.
5. GREEN: make it pass.
6. REFACTOR: remove duplication between the five signal branches.
7. Update documentation: lib/signals/index.ts header lists the invariants.
8. Verify: `npm run lint && npx tsc --noEmit && npm test`.
```

### Step 12: Fetch the signals on page load

**EXEC NOTE (2026-12-12):** Done. lib/signals/rpc.ts (parseSignalRow, buildRpcArgs, getSignals) with tests; getResults now returns signals; /api/lookup includes them. Verified the real PostgREST row shapes against the local database. One signal failing (rpc error or malformed row) shows 'not available' and never breaks the page.

**NOTE:** Signals are computed on page load (spec): nothing stored. SQL rows come from `rpc`; the TypeScript signals use the account's
activities already loaded by `getResults`.

```text
1. RED: Write Vitest tests first:
   - Create lib/signals/rpc.test.ts:
     - parseSignalRow(raw) maps an rpc result array [{ sample_n, sufficient, value, notable, evidence }] to a typed row; a missing, empty or
       malformed result returns null.
     - buildRpcArgs(config, userId) returns the exact parameter objects for the three functions from lib/signals/config.ts (guards that
       thresholds come only from config, with parameter names matching the SQL).
     - getSignals (with a fake `rpc` function injected) calls the three functions once each with the id and returns assembleSignals output;
       if one rpc errors, that signal is "not available" and the others still render (no page crash).
2. Document: JSDoc on getSignals.
3. GREEN: Write MINIMAL code:
   - Create lib/signals/rpc.ts (parseSignalRow, buildRpcArgs, getSignals(db, userId, activities)); no server-only import so it is testable.
   - Update lib/lookup.ts getResults to return signals: it calls getSignals with the admin client and the loaded activities.
4. RED: Add a test that getSignals does not call rpc when the account has zero activities (all five "insufficient", no database calls).
5. GREEN: make it pass.
6. REFACTOR: none expected.
7. Update documentation: README.md "How signals are computed" paragraph (on page load, nothing stored).
8. Verify: `npm run lint && npx tsc --noEmit && npm test`.
```

### Step 13: Signals panel above the activity list (Task)

**EXEC NOTE (2026-12-12):** Done. components/signals-panel.tsx (server component, no client JS: <details> for evidence, a weekday-by-hour grid for the heatmap, amber outline 'worth checking' marker, https-only links) rendered above the activity list, and under the notice for an account with no activity. Human check done by rendering the synthetic fixtures with react-dom/server in a throwaway test (bot-like: 5 markers + grid + evidence; human-like: 0 markers; sparse: 5 'not enough data'); not committed. A live-browser check needs the GitHub App credentials, which are only in production.

**NOTE:** Layout per spec: the panel sits above the activity list. The existing page order is header, clusters, activity, relationships,
votes, cross accounts; put the signals section directly above "Activity". Reuse shadcn `Card`/`Badge` from components/ui.

```text
1. Scope:
   - Artifact(s): components/signals-panel.tsx (new), app/u/[username]/page.tsx
   - Desired end state: the panel shows five signals with value, plain-English summary, a neutral "notable" marker, the caveat and an
     evidence list or grid (heatmap renders the 7x24 grid), plus the "not enough data (n of N)" state.
2. Tooling:
   - Skills: none
   - MCPs: none
   - External: `npm run dev`, the local Supabase stack
3. Do the work:
   - Create components/signals-panel.tsx taking SignalResult[]; "notable" marker text is "worth checking" (neutral, spec word "notable"
     is internal); no score, no total, no color implying guilt (use an amber outline, not red); each notable signal expands to its evidence.
   - Add a short note under the panel heading: "These are signals, not a verdict. Each links to the evidence."
   - In page.tsx, render <SignalsPanel signals={signals} /> as a new section directly above the Activity section; keep it visible even when the
     account has no activity (all insufficient).
4. Verify:
   - `npm run lint && npx tsc --noEmit && npm test`
   - Human check on localhost with seeded synthetic data (botLike-equivalent SQL seed in the PR notes): all five notable with evidence; a sparse
     account shows five "not enough data" lines; the page order is clusters, signals, activity.
5. Document:
   - README.md: screenshot-free description of the panel; list the five signals and their default thresholds.
```

## Section 5: Release

**Tools:**
- Skills: security-review, code-review, simplify, test-plan
- MCPs: none
- External: Supabase CLI (`npx supabase`), Vercel (deploys from the GitHub repo)

### Step 14: Reviews and docs (Task)

**EXEC NOTE (2026-12-12):** Done. Reviews run: security-review (1 medium finding, fixed: votes bound to the looked-up id by a trigger, login-format check, `former_logins` no longer reads vote text; migration 20261212000500 + vote_integrity_test.sql); code-review (5 findings: fixed the login-keyed similarity mix-up with id-based functions, migration 20261212000600 + similarity_by_id_test.sql, the write ordering in runLookup, and the `and/or` path false match; skipped as not new or already bounded: `reporter_id` in the new RPCs (already public through the table's read grant) and the O(n^2) repetition cost (capped at 500 texts, measured under 2 s)); simplify (shared `recentTexts` helper, shared test word generator, parallel follow-the-account updates).

Outcome -> proving test (spec.md Validation):
- Signals panel with checkable signals -> `bot-like` / `human-like`: lib/signals/index.test.ts ("a bot-like account shows all five signals as notable, each with evidence", "a human-like account ... none notable"); SQL side in signal_account_age_test.sql, signal_activity_heatmap_test.sql, signal_burst_timing_test.sql (bot-like and human-like cases); text signals in repetition.test.ts and generic-text.test.ts.
- Not enough data -> `sparse`: index.test.ts "FIRST TEST: a sparse account (4 activities)..."; rpc.test.ts "an account with only a few activities..."; each SQL signal's sparse case.
- Stable identity and "formerly" note -> `renamed` / `reused-login`: identity_functions_test.sql (former_logins for renamed and reused-login, claim_identity never reassigning rows with an id) and similarity_by_id_test.sql (a reused login never mixes rows). GAP: the `IdentityNote` component itself has no automated test (rendered by hand only).
- Votes attach to the id -> `renamed` / `reused-login`: identity_functions_test.sql (account_votes under both logins, none crossing ids), identity_schema_test.sql (unique vote per id) and vote_integrity_test.sql (id bound to the looked-up username, no self-votes by id).

**NOTE:** Run the review skills on the whole phase-2 diff. The public SQL functions, grants and the identity migration are the focus of
the security review.

```text
1. Scope:
   - Artifact(s): the whole phase 2 diff; README.md; supabase/README.md; backlog.md
   - Desired end state: no unresolved review findings; docs match behavior; backlog still lists the deferred items.
2. Tooling:
   - Skills: security-review, code-review, simplify, test-plan
   - MCPs: none
   - External: none
3. Do the work:
   - Run security-review focusing on: grants on the new functions (claim_identity must be service_role only), RLS and column grants on
     reports.reported_user_id, whether any signal function can be called to scan more than 500 rows, vote action trusting only the server-side id.
   - Run code-review on the diff; fix real problems.
   - Run simplify; apply cleanups that do not change behavior.
   - Run test-plan against the spec's fixtures and confirm every Outcome -> fixture line in spec.md has a passing test (list file and test name per line
     in the execution notes).
4. Verify:
   - `npm run lint && npm test && npx supabase test db` exits 0.
5. Document:
   - plan.md Current Status: findings fixed or consciously skipped, with one line each.
```

### Step 15: Deploy migrations and app (Task)

**EXEC NOTE (2026-12-12):** Done. `npx supabase db push --remote --yes` applied 20261212000000 to 20261212000600 to production (remote migration list matches local); then pushed 759e041 to main (Vercel deploy). Checked production through `/api/lookup/octocat`: status fetched, numeric id resolved, `signals` (5), `formerLogins` and clusters present; heatmap correctly 'not enough data (12 of 30)'. Not checked in production: the rendered profile page (results stream in after the first HTML), signed-in voting, and a renamed account (none available). pgTAP was not run against production (the tests write fixtures).

**NOTE:** This changes the live Supabase project and production. Ask the user to confirm before running `supabase db push` and before pushing to main (Vercel
deploys on push). Nothing here is done without that confirmation.

```text
1. Scope:
   - Artifact(s): the remote Supabase project (migrations 20261212000000 to 20261212000400), the Vercel deployment
   - Desired end state: production has the new columns and functions and the signals panel; a production lookup shows signals and identity.
2. Tooling:
   - Skills: none
   - MCPs: none
   - External: `npx supabase db push`, git, Vercel
3. Do the work:
   - Show the user `npx supabase db push --dry-run` output and ask for confirmation.
   - After confirmation: `npx supabase db push`.
   - After confirmation: commit and push to main so Vercel deploys.
4. Verify:
   - Human check on production: look up two accounts; the signals panel renders; repeat visits are fast; the former-login note appears for a
     seeded renamed id (or note that no renamed account is available to check in production).
5. Document:
   - plan.md Current Status: deployment date and anything skipped.
```

### Step 16: Manual sanity check on real accounts (Task)

**NOTE:** Spec decision: a manual check at the end of the phase. Nothing from it is committed: no real usernames in the repo, tests, fixtures or docs. It cannot
fail the verification command.

```text
1. Scope:
   - Artifact(s): none committed
   - Desired end state: the user has looked at the signals for a few real bot-like and a few real human accounts and decided whether the default
     thresholds look sensible.
2. Tooling:
   - Skills: none
   - MCPs: none
   - External: the running site
3. Do the work:
   - The user looks up a few accounts they believe are bot-like and a few that are human, in the running app.
   - The user notes, per signal, whether the notable markers match their expectation, without writing account names in the repo.
4. Verify:
   - Human check: the user states whether any threshold feels off.
5. Document:
   - If a threshold should change, edit the constant in lib/signals/config.ts (and rerun the verification command). Record only
     "threshold X changed from A to B" in plan.md Current Status, with no account names.
```

## Implementation Guidelines

- Feature steps are RED, GREEN, REFACTOR; show the user the failing tests before writing implementation (the `execute-plan` RED-gate).
- Test only application logic: signal math, thresholds, minimum-sample rules, identity claiming and vote visibility, wording invariants.
  Do not test Next.js, Supabase or library behavior.
- Fixtures are synthetic: `bot-like`, `human-like`, `sparse`, `renamed`, `reused-login`. No real accounts anywhere in the repo.
- Every step ends wired into the app; nothing is left unused.
- Run the full verification command at the end of every step: `npm run lint && npm test && npx supabase test db`.
- Read `node_modules/next/dist/docs/` before touching Next.js code.
- Phase 1 behavior must not regress: known-bot short-circuit, 10-minute cache, similarity clusters, cross-account matching, vote rules, disabled raw
  debug endpoint in production.

## Success metrics

- The verification command exits 0.
- Every Outcome in `spec.md` maps to a passing test (Step 14 lists them).
- On production, a lookup shows five signals above the activity list, "not enough data" where appropriate, and the former-login note for a renamed id.
- The manual sanity check (Step 16) is done by the user.
