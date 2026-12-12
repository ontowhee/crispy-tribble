-- Phase 2: identity is the numeric GitHub user id. Logins can change and can be reused by someone else,
-- so login columns (activities.author, lookups.username, reports.reported_username) are display only.
-- All new columns are nullable: phase 1 rows keep a null id until a lookup of their login claims them
-- (see claim_identity in the next migration).

alter table public.activities add column author_id bigint;
create index activities_author_id_idx on public.activities (author_id);

alter table public.lookups
  add column github_user_id    bigint,
  add column login             text,
  add column account_created_at timestamptz;
create index lookups_github_user_id_idx on public.lookups (github_user_id);

alter table public.reports add column reported_user_id bigint;

-- One vote per voter, per account (by id), per repo. A rename must not let the same voter vote again.
-- Legacy votes (null id) are covered by the existing (reporter_id, reported_username, repo) constraint.
create unique index reports_one_vote_per_id
  on public.reports (reporter_id, reported_user_id, repo)
  where reported_user_id is not null;

grant insert (reported_user_id) on public.reports to authenticated;
