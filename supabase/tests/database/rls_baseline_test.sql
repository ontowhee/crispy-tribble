-- Baseline invariant carried over from phase 1: every public table has Row Level Security enabled.
-- (activities and lookups are written only by the server's secret key; reports only by signed-in voters.)
begin;
select plan(3);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.activities'::regclass),
  'activities has RLS enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.lookups'::regclass),
  'lookups has RLS enabled'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.reports'::regclass),
  'reports has RLS enabled'
);

select * from finish();
rollback;
