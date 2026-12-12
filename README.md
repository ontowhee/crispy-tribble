# Hopefully Human Changelog

*Someone's open-source work and communication, in one place.*

Look up a GitHub user to read their recent public PRs, issues and comments together, with the original text, and
see whether any of it is copy-pasted bot spam. Built for maintainers triaging contributors and for hiring managers
reviewing a candidate's open-source work. Shows **signals, not verdicts**.

Live: https://crispy-tribble-one.vercel.app

## How it works

```
GitHub (Events + Search + GraphQL, via a GitHub App)
   → Next.js server: parse into "activities" (PRs, issues, comments), dedupe by GitHub id
   → Supabase Edge Function `embed` (built-in gte-small model, 384 dims)
   → Postgres + pgvector (`activities`, `lookups`, `reports`)
   → clustering: near-identical texts (cosine similarity ≥ 0.96) become "copy-paste clusters"
```

- Lookups are public. Results are cached in Postgres for 10 minutes; only *new* activities are ever embedded.
- The app is **read-only toward GitHub**: public data only, a GitHub App with no permissions beyond default
  read-only Metadata, and no writes.
- Sign in with GitHub (Supabase Auth) is for voting. Votes are public, and Row Level Security guarantees a user can
  only vote as themselves.

## Status

| Feature | State |
|---|---|
| Activity list (full original text) + copy-paste cluster cards | ✅ built |
| Sign in with GitHub | ✅ built |
| GitHub App for API reads (replaces a personal token) | ✅ built; deploy needs the 3 `GITHUB_APP_*` env vars on Vercel |
| Bot / not-bot votes (public, one per account per repo, RLS-enforced) | ✅ built |
| Relationships list (repos with vote counts) | ✅ built |
| Cross-account matching (same text from different accounts) | ✅ built (only accounts already looked up here can match) |

Planning docs: phase 1 (hackathon) is archived in [`docs/archive/phase-1-hackathon/`](docs/archive/phase-1-hackathon/): [`spec.md`](docs/archive/phase-1-hackathon/spec.md) (decisions), [`plan.md`](docs/archive/phase-1-hackathon/plan.md) (steps + execution notes), [`todo.md`](docs/archive/phase-1-hackathon/todo.md).
Living docs: [`backlog.md`](backlog.md), [`research.md`](research.md) (prior art).

## Stack

Next.js 16 (App Router, Cache Components) · Supabase (Postgres, pgvector, Edge Functions, Auth, RLS) · Tailwind + shadcn/ui ·
Vercel. Started from the official Next.js + Supabase starter kit.

## Setup from scratch

You need: Node 22+, a Supabase project, a GitHub account, a Vercel account.

### 1. Supabase project and database
```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote --yes        # applies supabase/migrations/* (pgvector, tables, RLS, functions)
```
Copy the project URL, publishable key and a secret key from Project Settings → API Keys.

### 2. Embedding Edge Function
Embeddings are free: Supabase's built-in `gte-small` model runs in `supabase/functions/embed`.
```bash
EMBED_SECRET=$(openssl rand -hex 32)       # also put this in .env.local
npx supabase secrets set EMBED_SECRET=$EMBED_SECRET --yes
npx supabase functions deploy embed --use-api --no-verify-jwt --yes   # --use-api: no Docker needed
```
The function rejects calls without the `x-embed-secret` header. Limits found by testing: at most 4 texts per call
and one call at a time (larger or parallel calls fail with 546/503), which `lib/embed.ts` respects.

### 3. GitHub App (server-side API reads)
GitHub → Settings → Developer settings → GitHub Apps → New:
- Name e.g. `Hopefully Human Changelog reader`, homepage = your site, **Webhook: unchecked**, no permissions beyond
  the default read-only Metadata, "Only on this account".
- Note the **App ID**, **Generate a private key** (downloads a `.pem`), then **Install App** on your account and note
  the **installation ID** (the number in `…/settings/installations/<id>`).
- Put in `.env.local`: `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, and
  `GITHUB_APP_PRIVATE_KEY=$(base64 -i key.pem | tr -d '\n')`. Keep the `.pem` out of the repo (`*.pem` is gitignored).

Why an App and not a personal token: some organizations (e.g. `django`) block fine-grained personal tokens from the API
even for public data; a GitHub App isn't affected, isn't tied to a person, and gets the same rate limits.

### 4. Sign in with GitHub (Supabase Auth)
- GitHub → Developer settings → **OAuth Apps** → New: homepage = your site, callback URL
  `https://<project-ref>.supabase.co/auth/v1/callback`.
- Supabase → Authentication → Providers → GitHub: enable, paste the client ID and secret.
- Supabase → Authentication → URL Configuration: Site URL = your production URL; add redirect URLs
  `http://localhost:3000/**` and `https://<your-vercel-domain>/**`.

Sign-in requests no extra scopes. It works on localhost and the production domain only (the redirect allow-list).

### 5. Environment variables
| Variable | Used for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase client (safe in the browser) |
| `SUPABASE_SECRET_KEY` | server-only writes to `activities` / `lookups` |
| `EMBED_SECRET` | authorises calls to the `embed` Edge Function |
| `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY` | GitHub App auth (key = base64 PEM) |

Never give a secret the `NEXT_PUBLIC_` prefix. See `.env.example`.

### 6. Run locally
```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm run lint
```
A first lookup of a busy account takes 20–60 s (embedding); repeat visits within 10 minutes are instant.

### 7. Deploy to Vercel
Import the GitHub repo at vercel.com/new (Next.js is detected), add every variable above under Settings →
Environment Variables (Production), and deploy. Every push to `main` redeploys. Env var changes only apply to **new**
deployments, so redeploy after editing them. When pasting a secret, make sure there is no trailing space or newline.
Share the **production** domain (the one without a hash in it); per-deployment and branch URLs sit behind Vercel's login.

## Identity

An account is identified by its **numeric GitHub user id**, not its login: logins can change, and a released login can
be claimed by someone else. The login stays for display and URLs. Activities, lookups and votes carry the id
(`author_id`, `github_user_id`, `reported_user_id`). If the same id has appeared under other logins, the profile shows
"formerly @old". Votes follow the id, so they survive a rename and never land on a different person who later takes the
old login. Rows and votes from before this change have no id until a lookup of their login claims them.

## How signals are computed

The five signals (account age vs. activity, activity by hour, burst timing, repeated wording, generic text) are computed
**on page load** from the activities already stored for an account; nothing is saved except the numeric id and the account
creation date. The first three are Postgres functions (`signal_*`, see `supabase/README.md`), the last two are pure
TypeScript (`lib/signals/`). Every threshold and minimum sample size is a constant in `lib/signals/config.ts`; the SQL
functions take them as parameters. A signal with too little data says "not enough data (n of N)". There is no overall
score or verdict: each signal is a prompt to look at its evidence. The signals panel sits above the activity list; a signal
that crosses its threshold gets a neutral "worth checking" marker, and every signal shows its evidence (links to the posts,
or the weekday-by-hour grid for the heatmap) and a caveat. Default thresholds:

| Signal | Needs at least | Marked when |
|---|---|---|
| Account age vs. activity | 10 activities | account younger than 30 days with 50+ activities |
| Activity by hour (UTC) | 30 activities over 7+ days | active in 20+ of 24 hours |
| Burst timing | 5 activities | 5+ posts within 60 seconds across 3+ repos |
| Repeated wording (tf-idf) | 5 texts | 30%+ of texts closely resemble another |
| Generic text | 5 texts | 50%+ of texts are short or stock phrases |

## Running tests

One command checks everything:

```bash
npm run lint && npm test && npx supabase test db
```

- `npm test` runs Vitest on the TypeScript logic (`lib/**/*.test.ts`).
- `npx supabase test db` runs the pgTAP tests in `supabase/tests/database/` against the **local** Supabase stack,
  so Docker must be running and the stack started with `npx supabase start`.
- Test data is synthetic only (made-up accounts); no real GitHub accounts are used in tests.

## Things we learned (so you don't have to)

- **GitHub trimmed PR events:** `PullRequestEvent` payloads no longer include title, body or link, so PRs come from the
  Search API (newest 100). Comments come from the Events API (only the last 90 days / 300 events) **plus** GraphQL
  `issueComments` (newest 100, no time limit). Ids are GitHub object ids so the sources dedupe.
- **Events pages can be short** (99 items with more on the next page): stop only on an empty page.
- **gte-small similarity is compressed:** unrelated texts score ~0.82, related-but-different PRs up to ~0.95, reworded
  spam ~0.97. The threshold is 0.96 (0.92 chained unrelated PRs into one giant cluster).
- **Supabase's API caps responses at 1,000 rows**, which silently truncated pairwise results; clustering uses
  `similar_neighbors` (one row per activity).
- **Migrations:** the CLI defaults to a local Docker stack; use `--remote`. Agent/CI runs need `--yes`.
- **Next.js 16:** `middleware` is now `proxy.ts`; dynamic `params` are Promises and, with Cache Components, must be read
  inside `<Suspense>`.

## Credits

Based on the [Next.js and Supabase Starter Kit](https://github.com/vercel/next.js/tree/canary/examples/with-supabase).
Built at Supabase Builder Day 2026.
