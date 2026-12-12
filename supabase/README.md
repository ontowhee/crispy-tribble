# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Phase 2 schema notes

- **Identity is the numeric GitHub user id.** `activities.author_id`, `lookups.github_user_id` and
  `reports.reported_user_id` hold it; `author`, `lookups.username`/`login` and `reported_username` are display
  logins. Phase 1 rows keep a null id until a lookup of their login claims them.
- `reports_one_vote_per_id` (unique on `reporter_id, reported_user_id, repo` where the id is not null) stops the
  same voter voting twice on one account across a rename.
- Tests: `supabase/tests/database/*.sql` (pgTAP), run with `npx supabase test db` (local stack, Docker).
- Identity functions (migration `20261212000100`): `claim_identity(id, login)` (service_role only; claims phase 1 rows
  with a null id for the id that holds the login now, never reassigns rows that have an id), `former_logins(id, current)`,
  `account_votes(id)`, `account_votes_legacy(login)`.

## Signal functions (phase 2)

All are `stable`, publicly executable (public data only), read at most the account's latest 500 activities, use UTC, take
every threshold as a parameter (the app passes them from `lib/signals/config.ts`), and return exactly one row
`(sample_n, sufficient, value jsonb, notable, evidence jsonb)`.

| Function | Migration | Notable when (defaults) |
|---|---|---|
| `signal_account_age(id, min_activities, max_age_days, min_notable_activities)` | `20261212000200` | younger than 30 days and at least 50 activities |
| `signal_activity_heatmap(id, min_activities, min_span_days, notable_hours)` | `20261212000300` | active in at least 20 of 24 UTC hours (needs 30+ activities over 7+ days) |
| `signal_burst_timing(id, min_activities, window_seconds, min_posts, min_repos)` | `20261212000400` | at least 5 posts inside 60 seconds across at least 3 repos |
- **Vote integrity** (migration `20261212000500`): signed-in voters can call the REST API directly, so the database
  enforces what the server action does. A trigger on `reports` requires `reported_user_id` to match the server-written
  `lookups` row for `reported_username`, rejects votes on the voter's own id (from the session's `provider_id`, or any id
  recorded under the voter's own login), and a check constraint requires `reported_username` to look like a login.
  `former_logins` reads only server-written tables, never vote text.
- **Similarity by id** (migration `20261212000600`): `similar_neighbors_by_id`, `cross_account_matches_by_id` and
  `cross_account_summary_by_id` follow the numeric id, so a reused login never mixes two people's rows in clusters or
  cross-account matches. The phase 1 login-keyed functions remain but the app no longer calls them.
