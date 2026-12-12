-- Phase 2 identity functions: claim_identity, former_logins, account_votes, account_votes_legacy.
-- Fixtures are synthetic: id 42 = "alice" who renamed to "alice-dev"; id 99 = a different person who later took the
-- login "alice" (reused-login). No real accounts.
begin;
select plan(23);

insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a1@example.test');

create function pg_temp.act(p_id text, p_author text, p_author_id bigint) returns void language sql as $$
  insert into public.activities (id, author, author_id, type, repo, text, url, created_at, embedding)
  values (p_id, p_author, p_author_id, 'comment', 'o/r', 'synthetic text for ' || p_id, 'https://example.test/' || p_id,
          now(), array_fill(0::real, array[384])::extensions.vector(384));
$$;

-- legacy activities (no id yet), already-claimed ones for 42 and 99, and another login
select pg_temp.act('a1', 'alice', null);
select pg_temp.act('a2', 'alice', null);
select pg_temp.act('a3', 'alice', 42);
select pg_temp.act('a4', 'alice', 99);
select pg_temp.act('a5', 'bob', null);
select pg_temp.act('a6', 'alice-dev', 42);

insert into public.lookups (username, github_user_id, login) values ('alice-dev', 42, 'alice-dev'), ('alice', 99, 'alice');

-- votes: v1 legacy for alice, v3 new vote under the new login, v4 for id 99, v5 other login
insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict, created_at) values
  ('alice',     null, 'o/one', '00000000-0000-0000-0000-0000000000a1', 'voter', 'bot',     now() - interval '4 days'),
  ('alice-dev', 42,   'o/dup', '00000000-0000-0000-0000-0000000000a1', 'voter', 'bot',     now() - interval '1 day'),
  ('alice',     99,   'o/two', '00000000-0000-0000-0000-0000000000a1', 'voter', 'not_bot', now() - interval '2 days'),
  ('bob',       null, 'o/one', '00000000-0000-0000-0000-0000000000a1', 'voter', 'bot',     now() - interval '5 days');

-- account_votes_legacy (before any claim) ----------------------------------------
select is((select array_agg(repo) from public.account_votes_legacy('ALICE')), array['o/one'],
  'account_votes_legacy returns unclaimed votes for a login (case-insensitive)');
select is((select array_agg(repo) from public.account_votes_legacy('bob')), array['o/one'],
  'account_votes_legacy finds other logins'' unclaimed votes');

-- claim_identity -----------------------------------------------------------------
select is(public.claim_identity(42, 'Alice'), 3,
  'claim_identity returns the number of rows claimed (2 activities + 1 vote)');
select is((select count(*)::int from public.activities where author = 'alice' and author_id = 42), 3,
  'legacy activities of the login now belong to id 42 (plus the one already claimed)');
select is((select reported_user_id from public.reports where reported_username = 'alice' and repo = 'o/one'), 42::bigint,
  'a legacy vote is claimed');
select is((select count(*)::int from public.account_votes_legacy('alice')), 0,
  'after claiming, no unclaimed votes remain for the login');
select is((select count(*)::int from public.activities where author = 'bob' and author_id is null)
        + (select count(*)::int from public.reports where reported_username = 'bob' and reported_user_id is null), 2,
  'rows of other logins are untouched');
select is(public.claim_identity(99, 'alice'), 0,
  'reused login: id 99 claiming "alice" takes nothing that already has an id');
select is((select array_agg(id || ':' || author_id order by id) from public.activities where author = 'alice' and author_id is not null),
  array['a1:42', 'a2:42', 'a3:42', 'a4:99'],
  'reused login: id 42 and id 99 keep their own rows');

-- former_logins -------------------------------------------------------------------
select is(public.former_logins(42, 'alice-dev'), array['alice'], 'renamed: id 42 as alice-dev was formerly alice');
select is(public.former_logins(42, 'alice'), array['alice-dev'], 'renamed: id 42 viewed as alice lists alice-dev');
select is(public.former_logins(99, 'alice'), array[]::text[], 'reused login: id 99 never inherits id 42''s logins');
select is(public.former_logins(7, 'zed'), array[]::text[], 'an unknown id returns an empty array, not null');

-- account_votes -------------------------------------------------------------------
select is((select array_agg(repo || ':' || reported_username order by created_at desc) from public.account_votes(42)),
  array['o/dup:alice-dev', 'o/one:alice'],
  'renamed: id 42 sees its votes under both logins, newest first');
select is((select array_agg(repo || ':' || reported_username) from public.account_votes(99)),
  array['o/two:alice'],
  'reused login: id 99 sees none of id 42''s votes');
select is((select count(*)::int from public.account_votes(42) where reported_user_id is null), 0,
  'account_votes never returns votes without an id');

-- privileges ----------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.claim_identity(bigint, text)', 'execute'), 'anon cannot execute claim_identity');
select ok(not has_function_privilege('authenticated', 'public.claim_identity(bigint, text)', 'execute'), 'authenticated cannot execute claim_identity');
select ok(has_function_privilege('service_role', 'public.claim_identity(bigint, text)', 'execute'), 'service_role can execute claim_identity');
select ok(has_function_privilege('anon', 'public.former_logins(bigint, text)', 'execute'), 'anon can execute former_logins');
select ok(has_function_privilege('anon', 'public.account_votes(bigint)', 'execute')
      and has_function_privilege('anon', 'public.account_votes_legacy(text)', 'execute'),
  'anon can execute account_votes and account_votes_legacy');

-- a legacy vote that would duplicate the same voter's vote for the same id and repo is left alone, no error -------
insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict) values
  ('carol',     null, 'o/same', '00000000-0000-0000-0000-0000000000a1', 'voter', 'bot'),
  ('carol-new', 7,    'o/same', '00000000-0000-0000-0000-0000000000a1', 'voter', 'bot');
select is(public.claim_identity(7, 'carol'), 0, 'a conflicting legacy vote is skipped without error');
select is((select reported_user_id from public.reports where reported_username = 'carol'), null,
  'the skipped legacy vote stays unclaimed');

select * from finish();
rollback;
