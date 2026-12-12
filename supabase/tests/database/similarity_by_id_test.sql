-- Similarity by numeric id: clusters and cross-account matches must follow the account (id), not the login text, so a reused
-- login never mixes two people's rows. Fixtures: id 1 and id 2 both hold the login 'foo' (at different times); id 3 is 'zed'.
begin;
select plan(9);

create function pg_temp.act(p_id text, p_author text, p_author_id bigint, p_vec extensions.vector) returns void language sql as $$
  insert into public.activities (id, author, author_id, type, repo, text, url, created_at, embedding)
  values (p_id, p_author, p_author_id, 'comment', 'o/r', 'synthetic ' || p_id, 'https://example.test/' || p_id, now(), p_vec);
$$;
-- A and B are orthogonal unit vectors (cosine 0); two rows with vector A have cosine 1.
create function pg_temp.vec_a() returns extensions.vector language sql as $$ select (array[1::real] || array_fill(0::real, array[383]))::extensions.vector(384) $$;
create function pg_temp.vec_b() returns extensions.vector language sql as $$ select (array[0::real, 1::real] || array_fill(0::real, array[382]))::extensions.vector(384) $$;

select pg_temp.act('f1', 'foo', 1, pg_temp.vec_a());
select pg_temp.act('f2', 'foo', 1, pg_temp.vec_a());
select pg_temp.act('g1', 'foo', 2, pg_temp.vec_a());
select pg_temp.act('g2', 'foo', 2, pg_temp.vec_a());
select pg_temp.act('g3', 'foo', 2, pg_temp.vec_b());
select pg_temp.act('z1', 'zed', 3, pg_temp.vec_a());

-- similar_neighbors_by_id -------------------------------------------------------------
select is((select array_agg(id || ':' || array_to_string(neighbors, ',') order by id) from public.similar_neighbors_by_id(2, 0.96)),
  array['g1:g2'], 'id 2 clusters only with its own rows, never with the earlier holder of the same login');
select is((select array_agg(id || ':' || array_to_string(neighbors, ',') order by id) from public.similar_neighbors_by_id(1, 0.96)),
  array['f1:f2'], 'id 1 clusters only with its own rows');
select is((select count(*)::int from public.similar_neighbors_by_id(99, 0.96)), 0, 'an unknown id has no clusters');

-- cross_account_summary_by_id ------------------------------------------------------------
select is((select match_count from public.cross_account_summary_by_id(2, 0.96) where other_author = 'zed'), 1,
  'id 2 sees account zed as a match');
select is((select match_count from public.cross_account_summary_by_id(2, 0.96) where other_author = 'foo'), 2,
  'id 2 sees the earlier holder of the login as another account (f1, f2), and never counts its own rows as another account');
select is((select match_count from public.cross_account_summary_by_id(3, 0.96) where other_author = 'foo'), 4,
  'id 3 matches both holders'' rows that are near-identical (f1, f2, g1, g2), not the orthogonal g3');
select is((select count(*)::int from public.cross_account_summary_by_id(99, 0.96)), 0, 'an unknown id has no cross-account matches');

-- privileges --------------------------------------------------------------------------------
select ok(has_function_privilege('anon', 'public.similar_neighbors_by_id(bigint, double precision)', 'execute'), 'anon can execute similar_neighbors_by_id');
select ok(has_function_privilege('anon', 'public.cross_account_summary_by_id(bigint, double precision)', 'execute'), 'anon can execute cross_account_summary_by_id');

select * from finish();
rollback;
