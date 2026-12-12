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
