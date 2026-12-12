-- Vote integrity: a signed-in voter (who can call the REST API directly) cannot set reported_user_id freely.
-- The id must match the server-written lookups row for that username, must not be the voter's own id, and
-- reported_username must look like a GitHub login. Synthetic ids and logins only.
begin;
select plan(12);

insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b1@example.test');

-- server-written lookups: victim 'alice' = id 42; the voter 'mallory' = id 2000 (also known as 'mallory-alias');
-- another account 'carol' = id 3000
insert into public.lookups (username, github_user_id, login) values
  ('alice', 42, 'alice'), ('mallory', 2000, 'mallory'), ('mallory-alias', 2000, 'mallory-alias'), ('carol', 3000, 'carol');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","user_metadata":{"user_name":"mallory","provider_id":"2000"}}', true);

-- legitimate vote -------------------------------------------------------------------
select lives_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', 42, 'o/ok', 'mallory', 'bot') $$,
  'a vote whose id matches the lookups row for that username is accepted');

-- the id must be bound to the username --------------------------------------------------
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('ceo-of-company', 42, 'o/inject', 'mallory', 'bot') $$,
  'P0001', null, 'a username that is not the one looked up for that id is rejected (text injection onto another account)');
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', 999, 'o/wrongid', 'mallory', 'bot') $$,
  'P0001', null, 'an id that does not match the looked-up id for that username is rejected');
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('never-looked-up', 7, 'o/unknown', 'mallory', 'bot') $$,
  'P0001', null, 'an account nobody has looked up is rejected');
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', null, 'o/nullid', 'mallory', 'bot') $$,
  'P0001', null, 'a vote without an id is rejected for signed-in voters');

-- no self votes, by id ---------------------------------------------------------------------
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('mallory-alias', 2000, 'o/self1', 'mallory', 'not_bot') $$,
  '23514', null, 'voting on your own id under another login is rejected (the voter''s id comes from the session)');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","user_metadata":{"user_name":"mallory"}}', true);
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('mallory-alias', 2000, 'o/self2', 'mallory', 'not_bot') $$,
  '23514', null, 'even without a provider id in the session, an id that belongs to the voter''s own login is rejected');

select lives_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('carol', 3000, 'o/other', 'mallory', 'bot') $$,
  'voting on a different account still works');

reset role;
select set_config('request.jwt.claims', '', true);  -- back to a server-side (no auth user) session

-- login format ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
     values ('not a/valid login', null, 'o/fmt', '00000000-0000-0000-0000-0000000000b1', 'mallory', 'bot') $$,
  '23514', null, 'reported_username must look like a GitHub login');
select lives_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
     values ('some-app[bot]', null, 'o/fmt2', '00000000-0000-0000-0000-0000000000b1', 'mallory', 'bot') $$,
  'a login with the [bot] suffix is still a valid login');

-- the "formerly" list ignores client-writable vote text ---------------------------------------
insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
values ('injected-name', 42, 'o/inj', '00000000-0000-0000-0000-0000000000b1', 'mallory', 'bot');
select is(public.former_logins(42, 'alice'), array[]::text[], 'former_logins ignores logins that only appear in votes');
select is(public.former_logins(2000, 'mallory'), array['mallory-alias'], 'former_logins still reports logins the server has seen for the id');

select * from finish();
rollback;
