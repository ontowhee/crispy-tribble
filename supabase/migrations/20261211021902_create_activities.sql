-- Bot Or Not? schema: activities (embedded GitHub text), lookups (cache), reports (bot / not-bot votes).

create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------------
-- activities: one row per piece of public text a GitHub user wrote
-- ---------------------------------------------------------------------------
create table public.activities (
  id          text primary key,                -- GitHub event id
  author      text not null check (author = lower(author)),
  type        text not null check (type in ('pr', 'issue', 'comment', 'review_comment')),
  repo        text not null,                   -- owner/repo
  text        text not null,
  url         text not null,
  created_at  timestamptz not null,
  embedding   extensions.vector(1536) not null -- OpenAI text-embedding-3-small
);

create index activities_author_idx on public.activities (author);
create index activities_embedding_idx on public.activities
  using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- lookups: when a username was last fetched from GitHub (1-hour cache)
-- ---------------------------------------------------------------------------
create table public.lookups (
  username    text primary key check (username = lower(username)),
  fetched_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- reports: bot / not-bot votes from signed-in maintainers (public)
-- ---------------------------------------------------------------------------
create table public.reports (
  id                 bigint generated always as identity primary key,
  reported_username  text not null check (reported_username = lower(reported_username)),
  repo               text not null check (repo ~ '^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$'),
  reporter_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reporter_username  text not null,
  verdict            text not null check (verdict in ('bot', 'not_bot')),
  note               text check (char_length(note) <= 500),
  created_at         timestamptz not null default now(),
  constraint reports_no_self_vote check (reported_username <> lower(reporter_username)),
  constraint reports_one_vote_per_repo unique (reporter_id, reported_username, repo)
);

create index reports_reported_username_idx on public.reports (reported_username);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.activities enable row level security;
alter table public.lookups    enable row level security;
alter table public.reports    enable row level security;

-- Everyone can read everything (public data and public votes).
create policy "activities are public" on public.activities
  for select to anon, authenticated using (true);
create policy "lookups are public" on public.lookups
  for select to anon, authenticated using (true);
create policy "votes are public" on public.reports
  for select to anon, authenticated using (true);

-- activities / lookups: no insert/update/delete policies.
-- Only the server (secret key, which bypasses RLS) writes them.

-- reports: a signed-in user may only vote as themselves: their own user id
-- AND their own GitHub username from the session. No update or delete.
create policy "signed-in users vote as themselves" on public.reports
  for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and reporter_username = (select auth.jwt() -> 'user_metadata' ->> 'user_name')
  );

grant select on public.activities, public.lookups, public.reports to anon, authenticated;
grant insert (reported_username, repo, reporter_username, verdict, note)
  on public.reports to authenticated;

-- ---------------------------------------------------------------------------
-- Similarity functions (cosine similarity = 1 - cosine distance)
-- ---------------------------------------------------------------------------

-- Pairs of one author's own activities that are near-identical.
create or replace function public.similar_pairs(p_author text, p_threshold float)
returns table (a_id text, b_id text, similarity float)
language sql stable
set search_path = public, extensions
as $$
  select a.id, b.id, 1 - (a.embedding <=> b.embedding)
  from activities a
  join activities b
    on a.author = b.author
   and a.id < b.id
  where a.author = lower(p_author)
    and 1 - (a.embedding <=> b.embedding) >= p_threshold;
$$;

-- Other authors' activities that are near-identical to this author's.
-- Uses the HNSW index: nearest 20 other-author neighbours per activity.
create or replace function public.cross_account_matches(p_author text, p_threshold float)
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
    where x.author <> lower(p_author)
    order by x.embedding <=> a.embedding
    limit 20
  ) o
  where a.author = lower(p_author)
    and o.similarity >= p_threshold;
$$;

grant execute on function public.similar_pairs(text, float) to anon, authenticated;
grant execute on function public.cross_account_matches(text, float) to anon, authenticated;
