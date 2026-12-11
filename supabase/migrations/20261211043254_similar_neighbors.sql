-- similar_pairs returns one row per pair, which the API caps at 1000 rows: a spam account
-- with 300 near-identical texts has ~45,000 pairs, so clusters were silently truncated.
-- similar_neighbors returns ONE ROW PER ACTIVITY (at most a few hundred) with an array of
-- its later near-identical activities, which is enough for union-find clustering.

create or replace function public.similar_neighbors(p_author text, p_threshold float)
returns table (id text, neighbors text[])
language sql stable
set search_path = public, extensions
as $$
  select a.id, array_agg(b.id)
  from activities a
  join activities b
    on a.author = b.author
   and a.id < b.id
  where a.author = lower(p_author)
    and 1 - (a.embedding <=> b.embedding) >= p_threshold
  group by a.id;
$$;

grant execute on function public.similar_neighbors(text, float) to anon, authenticated;
