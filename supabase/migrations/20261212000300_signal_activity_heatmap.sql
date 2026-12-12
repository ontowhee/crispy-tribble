-- Signal 2: activity heatmap (UTC weekday x hour of day).
--   p_min_activities   minimum activities before the signal shows a value
--   p_min_span_days    ... and the first-to-last activity must span at least this many days
--   p_notable_hours    notable when the account was active in at least this many of the 24 hours of the day
-- value = { hours_active, days_active, span_days, grid } where grid is 7 rows (weekday 0 = Sunday .. 6) x 24 columns
-- (hour 0-23, UTC) of activity counts. Looks at the account's most recent 500 activities (scan cap).
create or replace function public.signal_activity_heatmap(
  p_user_id bigint,
  p_min_activities int,
  p_min_span_days int,
  p_notable_hours int
)
returns table (sample_n int, sufficient bool, value jsonb, notable bool, evidence jsonb)
language sql
stable
set search_path = public
as $$
  with recent as (
    select created_at
    from activities
    where author_id = p_user_id
    order by created_at desc
    limit 500
  ),
  buckets as (
    select extract(dow from created_at at time zone 'UTC')::int as d,
           extract(hour from created_at at time zone 'UTC')::int as h,
           count(*)::int as c
    from recent
    group by 1, 2
  ),
  grid as (
    select jsonb_agg(day_counts.row_counts order by day_counts.dow) as grid
    from (
      select days.dow, jsonb_agg(coalesce(b.c, 0) order by hours.hr) as row_counts
      from generate_series(0, 6) as days(dow)
      cross join generate_series(0, 23) as hours(hr)
      left join buckets b on b.d = days.dow and b.h = hours.hr
      group by days.dow
    ) day_counts
  ),
  stats as (
    select count(*)::int as n,
           coalesce(extract(epoch from (max(created_at) - min(created_at))) / 86400.0, 0) as span_days,
           (select count(distinct h) from buckets)::int as hours_active,
           (select count(distinct d) from buckets)::int as days_active
    from recent
  ),
  calc as (
    select stats.*, grid.grid, (n >= p_min_activities and span_days >= p_min_span_days) as sufficient
    from stats cross join grid
  )
  select
    n,
    sufficient,
    jsonb_build_object('hours_active', hours_active, 'days_active', days_active,
                       'span_days', round(span_days::numeric, 1), 'grid', grid),
    (sufficient and hours_active >= p_notable_hours),
    jsonb_build_object('grid', grid)
  from calc;
$$;

grant execute on function public.signal_activity_heatmap(bigint, int, int, int) to anon, authenticated;
