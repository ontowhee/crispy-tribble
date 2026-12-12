-- Signal 2: activity heatmap (UTC weekday x hour). Synthetic fixtures only.
-- signal_activity_heatmap(p_user_id, p_min_activities, p_min_span_days, p_notable_hours)
begin;
select plan(19);

-- Run everything with a non-UTC session timezone to prove the function always uses UTC.
set local timezone to 'America/Los_Angeles';

create function pg_temp.seed_at(p_user bigint, p_idx int, p_at timestamptz) returns void language sql as $$
  insert into public.activities (id, author, author_id, type, repo, text, url, created_at, embedding)
  values ('h' || p_user || '-' || p_idx, 'user' || p_user, p_user, 'comment', 'o/r', 'synthetic text ' || p_idx,
          'https://example.test/h' || p_user || '/' || p_idx, p_at, array_fill(0::real, array[384])::extensions.vector(384));
$$;

-- bot-like (id 1): 240 posts, 10 in every hour of the day, spread over 10 days
select pg_temp.seed_at(1, g, (timestamp '2026-01-01 00:05' + (g / 24) * interval '1 day' + (g % 24) * interval '1 hour') at time zone 'UTC')
from generate_series(0, 239) g;

-- human-like (id 2): 150 posts between 09:00 and 17:59 UTC over ~12 months
select pg_temp.seed_at(2, g, (timestamp '2025-01-01 09:10' + g * interval '2 days' + (g % 9) * interval '1 hour') at time zone 'UTC')
from generate_series(0, 149) g;

-- exactly 19 active hours (0-18), 38 posts over 10 days (id 3) and exactly 20 active hours (0-19), 40 posts (id 4)
select pg_temp.seed_at(3, g, (timestamp '2026-02-01 00:10' + (g / 19) * interval '10 days' + (g % 19) * interval '1 hour') at time zone 'UTC')
from generate_series(0, 37) g;
select pg_temp.seed_at(4, g, (timestamp '2026-02-01 00:10' + (g / 20) * interval '10 days' + (g % 20) * interval '1 hour') at time zone 'UTC')
from generate_series(0, 39) g;

-- span rule (id 5): 40 posts, all on one day
select pg_temp.seed_at(5, g, (timestamp '2026-03-01 00:10' + g * interval '30 minutes') at time zone 'UTC')
from generate_series(0, 39) g;

-- sample rule: 29 posts (id 6) and 30 posts (id 7) spread over 30 days
select pg_temp.seed_at(6, g, (timestamp '2026-03-01 12:00' + g * interval '1 day') at time zone 'UTC') from generate_series(0, 28) g;
select pg_temp.seed_at(7, g, (timestamp '2026-03-01 12:00' + g * interval '1 day') at time zone 'UTC') from generate_series(0, 29) g;

-- UTC check (id 8): one post at 23:30 UTC on a Sunday (2026-01-04); in Los Angeles that is still Sunday 15:30
select pg_temp.seed_at(8, 0, timestamptz '2026-01-04 23:30:00+00');

-- scan cap (id 10): 600 posts
select pg_temp.seed_at(10, g, (timestamp '2026-01-01' + g * interval '1 hour') at time zone 'UTC') from generate_series(0, 599) g;

-- sparse (id 9): a single post, only to check the grid shape
select pg_temp.seed_at(9, 0, timestamptz '2026-01-05 10:00:00+00');

-- bot-like ----------------------------------------------------------------------
select is((select sufficient from public.signal_activity_heatmap(1, 30, 7, 20)), true, 'bot-like: sufficient');
select is((select notable from public.signal_activity_heatmap(1, 30, 7, 20)), true, 'bot-like: notable');
select is((select value->>'hours_active' from public.signal_activity_heatmap(1, 30, 7, 20)), '24', 'bot-like: active in all 24 hours');
select is((select jsonb_array_length(value->'grid') = 7 and (select bool_and(jsonb_array_length(r) = 24) from jsonb_array_elements(value->'grid') r)
           from public.signal_activity_heatmap(1, 30, 7, 20)), true, 'bot-like: grid is 7 weekdays x 24 hours');
select is((select sum((c)::int)::int from public.signal_activity_heatmap(1, 30, 7, 20) s,
           jsonb_array_elements(s.value->'grid') r, jsonb_array_elements_text(r) c), 240, 'bot-like: grid counts sum to 240');

-- human-like --------------------------------------------------------------------
select is((select value->>'hours_active' from public.signal_activity_heatmap(2, 30, 7, 20)), '9', 'human-like: active in 9 hours');
select is((select notable from public.signal_activity_heatmap(2, 30, 7, 20)), false, 'human-like: not notable');

-- boundary ------------------------------------------------------------------------
select is((select sufficient and not notable from public.signal_activity_heatmap(3, 30, 7, 20)), true, '19 active hours (with enough data) is not notable');
select is((select sufficient and notable from public.signal_activity_heatmap(4, 30, 7, 20)), true, '20 active hours is notable');

-- minimum sample ------------------------------------------------------------------
select is((select sufficient or notable from public.signal_activity_heatmap(5, 30, 7, 20)), false, 'all posts on one day: span under 7 days, not sufficient');
select is((select sufficient from public.signal_activity_heatmap(6, 30, 7, 20)), false, '29 activities is not enough');
select is((select sufficient from public.signal_activity_heatmap(7, 30, 7, 20)), true, '30 activities over 30 days is enough');

-- UTC -----------------------------------------------------------------------------
select is((select (value->'grid'->0->>23)::int from public.signal_activity_heatmap(8, 1, 0, 20)), 1,
  'a post at 23:30 UTC on a Sunday lands in weekday 0, hour 23 even in a non-UTC session');

-- scan cap and isolation ------------------------------------------------------------
select is((select sum((c)::int)::int from public.signal_activity_heatmap(10, 30, 7, 20) s,
           jsonb_array_elements(s.value->'grid') r, jsonb_array_elements_text(r) c), 500, 'scan cap: at most 500 activities counted');
select is((select sample_n from public.signal_activity_heatmap(1, 30, 7, 20)), 240, 'isolation: only this account''s activities are counted');

-- no data and shape -------------------------------------------------------------------
select is((select count(*)::int from public.signal_activity_heatmap(11, 30, 7, 20)), 1, 'no data: exactly one row');
select is((select sufficient or notable from public.signal_activity_heatmap(11, 30, 7, 20)), false, 'no data: not sufficient, not notable');
select is((select jsonb_array_length(value->'grid') = 7 and (select bool_and(jsonb_array_length(r) = 24) from jsonb_array_elements(value->'grid') r)
           from public.signal_activity_heatmap(9, 30, 7, 20)), true, 'sparse: the grid is still 7 x 24 with zeros');

select ok(has_function_privilege('anon', 'public.signal_activity_heatmap(bigint, int, int, int)', 'execute'), 'anon can execute signal_activity_heatmap');

select * from finish();
rollback;
