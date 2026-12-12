-- Signal 1: account age vs. activity volume.
--   p_user_id                  numeric GitHub user id
--   p_min_activities           minimum activities (and a known creation date) before the signal shows a value
--   p_max_age_days             notable only when the account is strictly younger than this many days
--   p_min_notable_activities   ... and has at least this many activities
-- Looks at the account's most recent 500 activities (scan cap: the function is publicly callable).
-- Returns exactly one row: (sample_n, sufficient, value, notable, evidence). notable is never true when not sufficient.
create or replace function public.signal_account_age(
  p_user_id bigint,
  p_min_activities int,
  p_max_age_days int,
  p_min_notable_activities int
)
returns table (sample_n int, sufficient bool, value jsonb, notable bool, evidence jsonb)
language sql
stable
set search_path = public
as $$
  with recent as (
    select url, created_at
    from activities
    where author_id = p_user_id
    order by created_at desc
    limit 500
  ),
  agg as (
    select count(*)::int as n,
           (select r.url from recent r order by r.created_at asc limit 1) as earliest_url,
           min(created_at) as earliest_at,
           (select r.url from recent r order by r.created_at desc limit 1) as latest_url,
           max(created_at) as latest_at
    from recent
  ),
  acct as (
    select (select l.account_created_at
              from lookups l
             where l.github_user_id = p_user_id and l.account_created_at is not null
             order by l.fetched_at desc
             limit 1) as created_at
  ),
  calc as (
    select agg.*, acct.created_at as account_created_at,
           case when acct.created_at is null then null
                else floor(extract(epoch from (now() - acct.created_at)) / 86400)::int end as age_days
    from agg cross join acct
  )
  select
    n,
    (account_created_at is not null and n >= p_min_activities) as sufficient,
    jsonb_build_object('account_age_days', age_days, 'activity_count', n, 'account_created_at', account_created_at),
    (account_created_at is not null and n >= p_min_activities
       and age_days < p_max_age_days and n >= p_min_notable_activities) as notable,
    jsonb_build_object(
      'account_created_at', account_created_at,
      'activity_count', n,
      'earliest', jsonb_build_object('url', earliest_url, 'created_at', earliest_at),
      'latest', jsonb_build_object('url', latest_url, 'created_at', latest_at)
    )
  from calc;
$$;

grant execute on function public.signal_account_age(bigint, int, int, int) to anon, authenticated;
