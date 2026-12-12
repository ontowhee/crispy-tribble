-- Phase 2 identity functions. Identity = numeric GitHub user id; logins are display only.

-- claim_identity: called by the server (service_role only) after every lookup. Gives the id that currently holds
-- p_login the phase 1 rows (null id) written under that login. Rows that already have an id are never reassigned,
-- so a reused login cannot take over another person's history. A legacy vote is skipped when claiming it would
-- duplicate a vote the same voter already cast for that id and repo. Returns the number of rows claimed.
create or replace function public.claim_identity(p_user_id bigint, p_login text)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  n_activities int;
  n_votes int;
begin
  update activities
     set author_id = p_user_id
   where author = lower(p_login) and author_id is null;
  get diagnostics n_activities = row_count;

  update reports r
     set reported_user_id = p_user_id
   where r.reported_username = lower(p_login)
     and r.reported_user_id is null
     and not exists (
       select 1 from reports x
        where x.reporter_id = r.reporter_id and x.reported_user_id = p_user_id and x.repo = r.repo
     );
  get diagnostics n_votes = row_count;

  return n_activities + n_votes;
end;
$$;

revoke execute on function public.claim_identity(bigint, text) from public, anon, authenticated;
grant execute on function public.claim_identity(bigint, text) to service_role;

-- former_logins: every other login this id has appeared under (activities, lookups, votes), lowercase, sorted.
-- Never null: an id with no other logins returns an empty array.
create or replace function public.former_logins(p_user_id bigint, p_current_login text)
returns text[]
language sql
stable
set search_path = public
as $$
  select coalesce(array_agg(l order by l), array[]::text[])
  from (
    select author as l from activities where author_id = p_user_id
    union
    select lower(username) from lookups where github_user_id = p_user_id
    union
    select lower(login) from lookups where github_user_id = p_user_id and login is not null
    union
    select reported_username from reports where reported_user_id = p_user_id
  ) logins
  where l is not null and l <> lower(p_current_login);
$$;

-- account_votes: all votes about an id, whatever login they were cast under, newest first.
create or replace function public.account_votes(p_user_id bigint)
returns setof public.reports
language sql
stable
set search_path = public
as $$
  select * from reports where reported_user_id = p_user_id order by created_at desc;
$$;

-- account_votes_legacy: phase 1 votes under a login that no lookup has claimed yet (null id), newest first.
create or replace function public.account_votes_legacy(p_login text)
returns setof public.reports
language sql
stable
set search_path = public
as $$
  select * from reports
   where reported_user_id is null and reported_username = lower(p_login)
   order by created_at desc;
$$;

grant execute on function public.former_logins(bigint, text) to anon, authenticated;
grant execute on function public.account_votes(bigint) to anon, authenticated;
grant execute on function public.account_votes_legacy(text) to anon, authenticated;
