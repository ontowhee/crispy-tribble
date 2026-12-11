-- Switch embeddings from OpenAI text-embedding-3-small (1536 dims) to Supabase's
-- built-in gte-small (384 dims), computed in the `embed` Edge Function.
-- activities is empty at this point, so the type change loses nothing.

drop index if exists public.activities_embedding_idx;

alter table public.activities
  alter column embedding type extensions.vector(384);

create index activities_embedding_idx on public.activities
  using hnsw (embedding extensions.vector_cosine_ops);
