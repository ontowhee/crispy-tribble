-- Cross-account matching, summarised per other author inside the database.
-- cross_account_matches returns up to 20 rows per activity, which can exceed the API's 1000-row cap
-- for a busy account, so the app calls this function instead: one row per other author.
--   match_count = number of distinct OTHER activities (by id) similar to any of p_author's activities
--   examples    = up to 3 of those activities as [{repo, url}], newest-id first
create or replace function public.cross_account_summary(p_author text, p_threshold float)
returns table (other_author text, match_count int, examples jsonb)
language sql stable
set search_path = public, extensions
as $$
  with m as (
    select distinct other_author, other_id, other_repo, other_url
    from public.cross_account_matches(p_author, p_threshold)
    where other_author <> lower(p_author)
  ),
  ranked as (
    select m.*, row_number() over (partition by other_author order by other_id desc) as rn
    from m
  )
  select other_author,
         count(*)::int as match_count,
         (jsonb_agg(jsonb_build_object('repo', other_repo, 'url', other_url) order by rn)
            filter (where rn <= 3)) as examples
  from ranked
  group by other_author
  order by match_count desc, other_author;
$$;

grant execute on function public.cross_account_summary(text, float) to anon, authenticated;
