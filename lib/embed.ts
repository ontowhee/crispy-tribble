import "server-only";

// Embeddings come from the Supabase Edge Function `embed` (built-in gte-small, 384 dims).
export const EMBEDDING_MODEL = "gte-small";
export const EMBEDDING_DIMS = 384;

// Edge Functions have a CPU-time limit per call: 12 long texts fail (546), 8 is borderline, 4 is safe.
const BATCH_SIZE = 4; // texts per function call
// Parallel calls share a worker and hit its memory limit (546), so go one at a time:
// ~0.75 s per batch, i.e. ~20 s for a first lookup of ~110 activities.
const CONCURRENCY = 1;

async function embedBatch(texts: string[]): Promise<number[][]> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/embed`, {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      "x-embed-secret": process.env.EMBED_SECRET!,
    },
    body: JSON.stringify({ texts }),
  });
  if (!res.ok) {
    throw new Error(`Embedding service failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  const { embeddings } = (await res.json()) as { embeddings: number[][] };
  if (embeddings.length !== texts.length) throw new Error("Embedding service returned the wrong count");
  return embeddings;
}

/** Returns vectors in the same order as `texts`. Throws if any batch fails. */
export async function embedTexts(texts: string[]): Promise<number[][]> {
  const batches: string[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) batches.push(texts.slice(i, i + BATCH_SIZE));

  const results: number[][][] = new Array(batches.length);
  let next = 0;
  async function worker() {
    while (next < batches.length) {
      const i = next++;
      try {
        results[i] = await embedBatch(batches[i]);
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
        results[i] = await embedBatch(batches[i]); // one retry; a second failure aborts the lookup
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, batches.length) }, worker));
  return results.flat();
}
