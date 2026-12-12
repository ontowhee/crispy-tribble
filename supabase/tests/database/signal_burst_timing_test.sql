-- Signal 3: burst timing. Synthetic fixtures only.
-- signal_burst_timing(p_user_id, p_min_activities, p_window_seconds, p_min_posts, p_min_repos)
begin;
select plan(17);

-- post(user, idx, repo, at)
create function pg_temp.post(p_user bigint, p_idx int, p_repo text, p_at timestamptz) returns void language sql as $$
  insert into public.activities (id, author, author_id, type, repo, text, url, created_at, embedding)
  values ('b' || p_user || '-' || p_idx, 'user' || p_user, p_user, 'comment', p_repo, 'synthetic text ' || p_idx,
          'https://example.test/b' || p_user || '/' || p_idx, p_at, array_fill(0::real, array[384])::extensions.vector(384));
$$;
-- T0 = a fixed reference time
create function pg_temp.t0() returns timestamptz language sql as $$ select timestamptz '2026-01-10 12:00:00+00' $$;

-- bot-like (id 1): 30 posts, 2 seconds apart (58 s total), across 10 repos
select pg_temp.post(1, g, 'o/r' || (g % 10), pg_temp.t0() + g * interval '2 seconds') from generate_series(0, 29) g;
-- human-like (id 2): 150 posts, 10 minutes apart
select pg_temp.post(2, g, 'o/r' || (g % 5), pg_temp.t0() + g * interval '10 minutes') from generate_series(0, 149) g;
-- same-repo burst (id 3): 8 posts in 35 s, all one repo, plus 4 spaced posts to reach the minimum sample
select pg_temp.post(3, g, 'o/same', pg_temp.t0() + g * interval '5 seconds') from generate_series(0, 7) g;
select pg_temp.post(3, 100 + g, 'o/other' || g, pg_temp.t0() + (g + 1) * interval '3 hours') from generate_series(0, 3) g;
-- boundary: 5 posts across 3 repos, first to last exactly 60 s (id 4) and 61 s (id 5)
select pg_temp.post(4, g, 'o/r' || (g % 3), pg_temp.t0() + (array[0, 15, 30, 45, 60])[g + 1] * interval '1 second') from generate_series(0, 4) g;
select pg_temp.post(5, g, 'o/r' || (g % 3), pg_temp.t0() + (array[0, 15, 30, 45, 61])[g + 1] * interval '1 second') from generate_series(0, 4) g;
-- 4 posts across 3 repos in 30 s, plus 6 spaced posts for the minimum sample (id 6)
select pg_temp.post(6, g, 'o/r' || (g % 3), pg_temp.t0() + g * interval '10 seconds') from generate_series(0, 3) g;
select pg_temp.post(6, 100 + g, 'o/far' || g, pg_temp.t0() + (g + 1) * interval '2 hours') from generate_series(0, 5) g;
-- sparse (id 7): 4 posts
select pg_temp.post(7, g, 'o/r' || g, pg_temp.t0() + g * interval '1 second') from generate_series(0, 3) g;
-- two bursts (id 8): 6 posts across 3 repos, then a day later 12 posts across 4 repos
select pg_temp.post(8, g, 'o/a' || (g % 3), pg_temp.t0() + g * interval '5 seconds') from generate_series(0, 5) g;
select pg_temp.post(8, 100 + g, 'o/b' || (g % 4), pg_temp.t0() + interval '1 day' + g * interval '4 seconds') from generate_series(0, 11) g;
-- very large burst (id 9): 80 posts in 40 s across 5 repos
select pg_temp.post(9, g, 'o/r' || (g % 5), pg_temp.t0() + g * interval '0.5 seconds') from generate_series(0, 79) g;
-- scan cap (id 10): 600 posts, one per second across 4 repos
select pg_temp.post(10, g, 'o/r' || (g % 4), pg_temp.t0() + g * interval '1 second') from generate_series(0, 599) g;

-- bot-like ----------------------------------------------------------------------
select is((select sufficient and notable from public.signal_burst_timing(1, 5, 60, 5, 3)), true, 'bot-like: sufficient and notable');
select is((select (value->>'max_burst_posts') || '/' || (value->>'burst_repos') from public.signal_burst_timing(1, 5, 60, 5, 3)), '30/10',
  'bot-like: 30 posts across 10 repos in the burst');
select is((select jsonb_array_length(evidence->'posts') = 30
              and (evidence->'posts'->0->>'created_at')::timestamptz < (evidence->'posts'->29->>'created_at')::timestamptz
              and evidence->'posts'->0 ? 'url' and evidence->'posts'->0 ? 'repo'
           from public.signal_burst_timing(1, 5, 60, 5, 3)), true,
  'bot-like: evidence lists the 30 posts in time order with repo and link');

-- human-like -------------------------------------------------------------------
select is((select sufficient and not notable and (value->>'max_burst_posts') = '1' from public.signal_burst_timing(2, 5, 60, 5, 3)), true,
  'human-like: sufficient, not notable, never more than 1 post per window');

-- same-repo burst ---------------------------------------------------------------
select is((select sufficient and not notable from public.signal_burst_timing(3, 5, 60, 5, 3)), true, 'same-repo burst of 8: not notable (needs 3 repos)');
select is((select (value->>'max_burst_posts') || '/' || (value->>'burst_repos') from public.signal_burst_timing(3, 5, 60, 5, 3)), '8/1',
  'same-repo burst: reports 8 posts in 1 repo');

-- boundaries ---------------------------------------------------------------------
select is((select notable from public.signal_burst_timing(4, 5, 60, 5, 3)), true, '5 posts across 3 repos in exactly 60 s is notable');
select is((select notable from public.signal_burst_timing(5, 5, 60, 5, 3)), false, 'the same 5 posts spread over 61 s are not notable');
select is((select sufficient and not notable and (value->>'max_burst_posts') = '4' from public.signal_burst_timing(6, 5, 60, 5, 3)), true,
  '4 posts across 3 repos in 60 s is not notable (needs 5)');

-- sparse -------------------------------------------------------------------------
select is((select sufficient or notable from public.signal_burst_timing(7, 5, 60, 5, 3)), false, 'sparse: 4 posts is not sufficient and not notable');

-- two bursts, large burst -------------------------------------------------------
select is((select jsonb_array_length(evidence->'posts') || '/' || (value->>'max_burst_posts') from public.signal_burst_timing(8, 5, 60, 5, 3)), '12/12',
  'two bursts: the evidence is the larger one');
select is((select jsonb_array_length(evidence->'posts') || '/' || (value->>'max_burst_posts') from public.signal_burst_timing(9, 5, 60, 5, 3)), '50/80',
  'a very large burst: evidence is capped at 50 posts, the value keeps the true count of 80');

-- scan cap and isolation ----------------------------------------------------------
select is((select sample_n from public.signal_burst_timing(10, 5, 60, 5, 3)), 500, 'scan cap: at most 500 activities read');
select is((select sample_n from public.signal_burst_timing(1, 5, 60, 5, 3)), 30, 'isolation: only this account''s activities are read');

-- no data --------------------------------------------------------------------------
select is((select count(*)::int from public.signal_burst_timing(11, 5, 60, 5, 3)), 1, 'no data: exactly one row');
select is((select sufficient or notable from public.signal_burst_timing(11, 5, 60, 5, 3)), false, 'no data: not sufficient, not notable');

select ok(has_function_privilege('anon', 'public.signal_burst_timing(bigint, int, int, int, int)', 'execute'), 'anon can execute signal_burst_timing');

select * from finish();
rollback;
