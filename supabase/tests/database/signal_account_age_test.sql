-- Signal 1: account age vs. activity volume. Synthetic fixtures only (made-up ids, no real accounts).
-- signal_account_age(p_user_id, p_min_activities, p_max_age_days, p_min_notable_activities)
begin;
select plan(19);

-- seed(user, how many, spacing between activities, newest first starting now)
create function pg_temp.seed(p_user bigint, p_n int, p_step interval) returns void language sql as $$
  insert into public.activities (id, author, author_id, type, repo, text, url, created_at, embedding)
  select 'u' || p_user || '-' || g, 'user' || p_user, p_user, 'comment', 'o/r' || (g % 3),
         'synthetic text number ' || g, 'https://example.test/u' || p_user || '/' || g,
         now() - g * p_step, array_fill(0::real, array[384])::extensions.vector(384)
  from generate_series(1, p_n) g;
$$;
create function pg_temp.acct(p_user bigint, p_age interval) returns void language sql as $$
  insert into public.lookups (username, github_user_id, login, account_created_at)
  values ('user' || p_user, p_user, 'user' || p_user, case when p_age is null then null else now() - p_age end);
$$;

-- bot-like: 2 days old, 200 posts inside 24 hours
select pg_temp.acct(1, interval '2 days');  select pg_temp.seed(1, 200, interval '7 minutes');
-- human-like: 3 years old, 150 posts over ~12 months
select pg_temp.acct(2, interval '3 years'); select pg_temp.seed(2, 150, interval '2 days');
-- sparse: 2 days old, only 4 posts
select pg_temp.acct(3, interval '2 days');  select pg_temp.seed(3, 4, interval '1 hour');
-- creation date unknown
select pg_temp.acct(4, null);               select pg_temp.seed(4, 20, interval '1 hour');
-- boundaries
select pg_temp.acct(5, interval '30 days'); select pg_temp.seed(5, 50, interval '1 hour');   -- exactly 30 days old
select pg_temp.acct(6, interval '29 days'); select pg_temp.seed(6, 50, interval '1 hour');   -- 29 days, exactly 50 posts
select pg_temp.acct(7, interval '5 days');  select pg_temp.seed(7, 49, interval '1 hour');   -- young, 49 posts
-- scan cap
select pg_temp.acct(8, interval '2 days');  select pg_temp.seed(8, 600, interval '1 minute');

-- bot-like ---------------------------------------------------------------------
select is((select sufficient from public.signal_account_age(1, 10, 30, 50)), true, 'bot-like: sufficient data');
select is((select notable from public.signal_account_age(1, 10, 30, 50)), true, 'bot-like: notable');
select is((select value->>'account_age_days' from public.signal_account_age(1, 10, 30, 50)), '2', 'bot-like: account age is 2 days');
select is((select value->>'activity_count' from public.signal_account_age(1, 10, 30, 50)), '200', 'bot-like: 200 activities counted');
select ok((select evidence ? 'account_created_at' and evidence ? 'activity_count'
                  and evidence->'earliest' ? 'url' and evidence->'latest' ? 'url'
           from public.signal_account_age(1, 10, 30, 50)),
  'bot-like: evidence has the creation date, the count, and the earliest and latest activity with links');

-- human-like -------------------------------------------------------------------
select is((select sufficient and not notable from public.signal_account_age(2, 10, 30, 50)), true,
  'human-like: enough data, not notable');

-- sparse -----------------------------------------------------------------------
select is((select sufficient from public.signal_account_age(3, 10, 30, 50)), false, 'sparse: not sufficient');
select is((select notable from public.signal_account_age(3, 10, 30, 50)), false, 'sparse: never notable');
select is((select sample_n from public.signal_account_age(3, 10, 30, 50)), 4, 'sparse: reports 4 activities (n of N)');

-- creation date unknown ---------------------------------------------------------
select is((select sufficient from public.signal_account_age(4, 10, 30, 50)), false, 'null creation date: not sufficient');

-- boundaries --------------------------------------------------------------------
select is((select notable from public.signal_account_age(5, 10, 30, 50)), false, 'exactly 30 days old is not "younger than 30 days"');
select is((select notable from public.signal_account_age(6, 10, 30, 50)), true, '29 days old with exactly 50 activities is notable');
select is((select notable from public.signal_account_age(7, 10, 30, 50)), false, 'young account with 49 activities is not notable');

-- scan cap and isolation --------------------------------------------------------
select is((select value->>'activity_count' from public.signal_account_age(8, 10, 30, 50)), '500', 'scan cap: at most 500 activities counted');
select is((select sample_n from public.signal_account_age(1, 10, 30, 50)), 200, 'isolation: another account''s activities are never counted');

-- no data at all ----------------------------------------------------------------
select is((select count(*)::int from public.signal_account_age(9, 10, 30, 50)), 1, 'no data: still exactly one row');
select is((select sample_n from public.signal_account_age(9, 10, 30, 50)), 0, 'no data: sample_n is 0');
select is((select sufficient or notable from public.signal_account_age(9, 10, 30, 50)), false, 'no data: not sufficient, not notable');

-- privileges ----------------------------------------------------------------------
select ok(has_function_privilege('anon', 'public.signal_account_age(bigint, int, int, int)', 'execute'), 'anon can execute signal_account_age');

select * from finish();
rollback;
