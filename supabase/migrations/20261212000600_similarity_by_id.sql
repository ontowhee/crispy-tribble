-- Similarity by numeric GitHub user id. The phase 1 functions (similar_neighbors, cross_account_matches, cross_account_summary)
-- key on the login text, so after a login is reused by a different account they mix two people's rows. These variants
-- follow the id. The phase 1 functions stay in place (unused by the app) so nothing else breaks.

create or replace function public.similar_neighbors_by_id(p_user_id bigint, p_threshold float)
returns table (id text, neighbors text[])
language sql stable
set search_path = public, extensions
as $$
  select a.id, array_agg(b.id)
  from activities a
  join activities b
    on a.author_id = b.author_id
   and a.id < b.id
  where a.author_id = p_user_id
    and 1 - (a.embedding <=> b.embedding) >= p_threshold
  group by a.id;
$$;

-- Other accounts' activities (a different id) that are near-identical to this account's: nearest 20 per activity (HNSW index).
create or replace function public.cross_account_matches_by_id(p_user_id bigint, p_threshold float)
returns table (
  activity_id text, other_author text, other_id text,
  other_repo text, other_url text, similarity float
)
language sql stable
set search_path = public, extensions
as $$
  select a.id, o.author, o.id, o.repo, o.url, o.similarity
  from activities a
  cross join lateral (
    select x.author, x.id, x.repo, x.url,
           1 - (x.embedding <=> a.embedding) as similarity
    from activities x
    where x.author_id is distinct from p_user_id
    order by x.embedding <=> a.embedding
    limit 20
  ) o
  where a.author_id = p_user_id
    and o.similarity >= p_threshold;
$$;

-- One row per other author: how many distinct other activities match, with up to 3 examples.
create or replace function public.cross_account_summary_by_id(p_user_id bigint, p_threshold float)
returns table (other_author text, match_count int, examples jsonb)
language sql stable
set search_path = public, extensions
as $$
  with m as (
    select distinct other_author, other_id, other_repo, other_url
    from public.cross_account_matches_by_id(p_user_id, p_threshold)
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

grant execute on function public.similar_neighbors_by_id(bigint, float) to anon, authenticated;
grant execute on function public.cross_account_matches_by_id(bigint, float) to anon, authenticated;
grant execute on function public.cross_account_summary_by_id(bigint, float) to anon, authenticated;
