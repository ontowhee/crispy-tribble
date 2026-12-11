// Embeds text with Supabase's built-in gte-small model (384 dimensions).
// POST { texts: string[] } with header x-embed-secret → { embeddings: number[][] }
// Called only by the Bot Or Not? server (shared secret), never by browsers.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const session = new Supabase.ai.Session("gte-small");

// gte-small reads at most 512 tokens; ~1000 characters keeps us safely under that.
const MAX_CHARS = 1000;
const MAX_TEXTS = 8; // CPU-time limit per call: keep batches small

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const secret = Deno.env.get("EMBED_SECRET");
  if (!secret || req.headers.get("x-embed-secret") !== secret) {
    return new Response("Unauthorized", { status: 401 });
  }

  let texts: unknown;
  try {
    ({ texts } = await req.json());
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!Array.isArray(texts) || texts.length > MAX_TEXTS || !texts.every((t) => typeof t === "string")) {
    return new Response(`Body must be { texts: string[] } with at most ${MAX_TEXTS} items`, { status: 400 });
  }

  const embeddings: number[][] = [];
  for (const text of texts as string[]) {
    const vector = await session.run(text.slice(0, MAX_CHARS), { mean_pool: true, normalize: true });
    embeddings.push(Array.from(vector as number[]));
  }

  return Response.json({ embeddings });
});
