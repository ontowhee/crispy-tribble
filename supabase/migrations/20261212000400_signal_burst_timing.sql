-- Signal 3: burst timing.
--   p_min_activities   minimum activities before the signal shows a value
--   p_window_seconds   length of the window (first post to last post, inclusive)
--   p_min_posts        notable when some window holds at least this many posts ...
--   p_min_repos        ... across at least this many distinct repos
-- value = { max_burst_posts, burst_repos, window_seconds, burst_started_at } for the best window: a qualifying window
-- if one exists, else the busiest; larger post count first, earliest first on ties. evidence = { posts: [...] }, the posts
-- of that window in time order (at most 50). Looks at the account's most recent 500 activities (scan cap).
create or replace function public.signal_burst_timing(
  p_user_id bigint,
  p_min_activities int,
  p_window_seconds int,
  p_min_posts int,
  p_min_repos int
)
returns table (sample_n int, sufficient bool, value jsonb, notable bool, evidence jsonb)
language sql
stable
set search_path = public
as $$
  with recent as (
    select id, repo, url, created_at
    from activities
    where author_id = p_user_id
    order by created_at desc
    limit 500
  ),
  wins as (
    select a.created_at as started_at,
           count(*)::int as posts,
           count(distinct b.repo)::int as repos
    from recent a
    join recent b
      on b.created_at >= a.created_at
     and b.created_at <= a.created_at + make_interval(secs => p_window_seconds)
    group by a.created_at
  ),
  best as (
    select started_at, posts, repos, (posts >= p_min_posts and repos >= p_min_repos) as qualifies
    from wins
    order by (posts >= p_min_posts and repos >= p_min_repos) desc, posts desc, started_at asc
    limit 1
  ),
  burst_posts as (
    select r.id, r.repo, r.url, r.created_at
    from recent r, best
    where r.created_at >= best.started_at
      and r.created_at <= best.started_at + make_interval(secs => p_window_seconds)
    order by r.created_at, r.id
    limit 50
  ),
  stats as (select count(*)::int as n from recent)
  select
    stats.n,
    (stats.n >= p_min_activities),
    jsonb_build_object(
      'max_burst_posts', coalesce(best.posts, 0),
      'burst_repos', coalesce(best.repos, 0),
      'window_seconds', p_window_seconds,
      'burst_started_at', best.started_at
    ),
    (stats.n >= p_min_activities and coalesce(best.qualifies, false)),
    jsonb_build_object(
      'posts',
      coalesce((select jsonb_agg(jsonb_build_object('id', id, 'repo', repo, 'url', url, 'created_at', created_at)
                                 order by created_at, id) from burst_posts), '[]'::jsonb)
    )
  from stats left join best on true;
$$;

grant execute on function public.signal_burst_timing(bigint, int, int, int, int) to anon, authenticated;
