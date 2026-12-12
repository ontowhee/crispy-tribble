-- Phase 2 identity schema: the numeric GitHub user id is the identity; logins are display only.
begin;
select plan(15);

-- columns -------------------------------------------------------------------
select has_column('public', 'activities', 'author_id', 'activities.author_id exists');
select col_type_is('public', 'activities', 'author_id', 'bigint', 'activities.author_id is bigint');
select col_is_null('public', 'activities', 'author_id', 'activities.author_id is nullable (legacy rows)');
select has_index('public', 'activities', 'activities_author_id_idx', 'activities.author_id is indexed');

select has_column('public', 'lookups', 'github_user_id', 'lookups.github_user_id exists');
select has_column('public', 'lookups', 'login', 'lookups.login exists');
select has_column('public', 'lookups', 'account_created_at', 'lookups.account_created_at exists');
select has_column('public', 'reports', 'reported_user_id', 'reports.reported_user_id exists');

-- vote uniqueness follows the id, not the login ---------------------------------
insert into auth.users (id, instance_id, aud, role, email)
values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a1@example.test'),
       ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a2@example.test');

insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
values ('alice', 42, 'o/rename', '00000000-0000-0000-0000-0000000000a1', 'voter1', 'bot');

select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
     values ('alice-dev', 42, 'o/rename', '00000000-0000-0000-0000-0000000000a1', 'voter1', 'bot') $$,
  '23505', null,
  'same voter, same id, same repo is rejected even under a different login (rename)'
);

select lives_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
     values ('legacy-a', null, 'o/legacy', '00000000-0000-0000-0000-0000000000a1', 'voter1', 'bot'),
            ('legacy-b', null, 'o/legacy', '00000000-0000-0000-0000-0000000000a1', 'voter1', 'bot') $$,
  'legacy votes with a null id are not blocked by the id index'
);

select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_id, reporter_username, verdict)
     values ('legacy-a', null, 'o/legacy', '00000000-0000-0000-0000-0000000000a1', 'voter1', 'not_bot') $$,
  '23505', null,
  'the phase 1 rule still holds: one vote per voter, login and repo'
);

-- a signed-in voter can set reported_user_id, but only as themselves -----------
insert into public.lookups (username, github_user_id, login) values ('alice', 42, 'alice');
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated","user_metadata":{"user_name":"voter2"}}', true);

select lives_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', 42, 'o/auth', 'voter2', 'bot') $$,
  'authenticated may insert reported_user_id'
);

select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', 42, 'o/auth2', 'someone-else', 'bot') $$,
  '42501', null,
  'RLS still rejects a vote whose reporter_username is not the signed-in GitHub username'
);

-- public read, no anonymous writes ---------------------------------------------
set local role anon;
select lives_ok(
  $$ select count(*) from public.activities, public.lookups, public.reports $$,
  'anon can still read activities, lookups and reports'
);
select throws_ok(
  $$ insert into public.reports (reported_username, reported_user_id, repo, reporter_username, verdict)
     values ('alice', 42, 'o/anon', 'voter2', 'bot') $$,
  '42501', null,
  'anon cannot insert votes'
);

reset role;
select * from finish();
rollback;
