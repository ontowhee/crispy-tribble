-- Vote integrity. Signed-in voters can call the REST API directly, so the rules the server action follows must also hold
-- in the database. Before this, reports.reported_user_id (client-settable) was not bound to reported_username, which allowed
-- (1) self-votes under another login, and (2) arbitrary text to appear on any account's page through the "formerly" list.

-- 1. reported_username must look like a GitHub login (same shape as lib/username.ts). NOT VALID skips old rows; new and
--    updated rows are always checked.
alter table public.reports
  add constraint reports_reported_username_format
  check (reported_username ~ '^[a-z0-9][a-z0-9-]{0,38}(\[bot\])?$') not valid;

-- 2. For votes from signed-in users (auth.uid() is not null): the id must be the one the server recorded in lookups for that
--    username, and must not be the voter's own id. Server-side writes and phase 1 legacy rows (no auth user) are untouched.
--    Identity errors raise P0001; a self-vote raises 23514 (the code lib/votes.ts maps to "You can't vote on yourself").
create or replace function public.reports_enforce_identity()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  voter_provider_id text;
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.reported_user_id is null then
    raise exception 'A vote needs the numeric GitHub id of the account.';
  end if;

  if not exists (
    select 1 from lookups l
     where l.username = new.reported_username and l.github_user_id = new.reported_user_id
  ) then
    raise exception 'That account id does not match the account that was looked up.';
  end if;

  voter_provider_id := auth.jwt() -> 'user_metadata' ->> 'provider_id';
  if (voter_provider_id is not null and voter_provider_id = new.reported_user_id::text)
     or exists (
       select 1 from lookups l
        where l.github_user_id = new.reported_user_id
          and lower(l.username) = lower(new.reporter_username)
     ) then
    raise exception 'You cannot vote on yourself.' using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger reports_enforce_identity
  before insert on public.reports
  for each row execute function public.reports_enforce_identity();

-- 3. The "formerly" list is built only from server-written tables. Votes are client-writable text, so they are not a source.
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
  ) logins
  where l is not null and l <> lower(p_current_login);
$$;
