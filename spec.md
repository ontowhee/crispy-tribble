# Hopefully Human Changelog, Phase 2: Bot Signals and Stable Identity

## Starting Context
The user asked that their Step 0 answers not be recorded, so there is no verbatim quote. What is
safe to say:
- Phase 1 (archived in `docs/archive/phase-1-hackathon/`) has not been used by real maintainers
  yet, so nothing in this phase is validated against feedback. Signal thresholds are untested
  defaults.
- Two use cases were identified for the data: (1) bot detection, (2) a hiring manager assessing a
  candidate's communication, collaboration and technical skill. Bot detection comes first. The hiring
  assessment is a later unit (see `backlog.md`).
- The user's prior detection experience is basic: frequency counts, tf-idf and similar patterns.
- Discovery notes: `research.md` (frozen). Phase 1 decisions (stack, similarity threshold, constraints
  that still apply): `docs/archive/phase-1-hackathon/spec.md`.

## Goal
Let a maintainer see why an account looks automated, through five individually checkable signals
shown above the activity list, and make account identity robust to GitHub username changes by keying
on the numeric GitHub user id.

## Audience
Open-source maintainers judging whether a contributor is a bot. Public website: lookups need no
account, voting requires GitHub sign-in (unchanged from phase 1).

## Outcomes
- As a maintainer, I want to see a **signals panel above the activity list** listing five signals for
  the looked-up account, each with its value, a plain-English explanation, a neutral "notable" marker
  when it crosses a threshold, and the evidence behind it, so that I can check for myself why an
  account looks automated.
- As a maintainer, I want a signal with too little data to say **"not enough data (n of N)"**
  instead of a value, so that a sparse account never looks clean or suspicious by accident.
- As a maintainer, I want an account to be recognised by its **numeric GitHub user id**, with a
  visible "formerly <login>" note when the login changed, so that renames neither split an
  account's history nor merge two different people who held the same login.
- As a maintainer, I want **bot / not-bot votes to attach to the account's id**, so that votes
  survive a rename and never land on a different person who later claims the old login.

## Out of Scope
- Explicitly not doing (rejected for this product's current direction):
  - Reciprocity signal. Silence from maintainers is not evidence about the account (it may just be
    politeness).
  - Merge-rate signal. It needs an extra GitHub search call per lookup, which this phase avoids.
- Deferred increments: see `backlog.md`. Deferred in this unit: an overall bot score or verdict;
  LLM or agentic analysis; a trained ML classifier and the feature-row export it would need;
  code-diff analysis of PRs; the hiring assessment; webhooks and live PR monitoring; editing or
  deleting votes and moderation; per-visitor lookup rate limiting.
- Top item worth designing around: the trained classifier. The five signals are its future
  features, so each signal returns a structured value (not just display text).
- Never (carried over from phase 1): writing anything to GitHub; private repos or private
  activity; only public data.

## Tech Stack (locked)
- Chosen: unchanged from phase 1. Next.js 16.5.1 (App Router, TypeScript, `proxy.ts`), Supabase
  Postgres + pgvector, Supabase Auth (GitHub provider), `gte-small` embeddings through the `embed`
  Edge Function, GitHub App installation token, Tailwind + shadcn/ui, Vercel.
  - Signals 1-3 (account age vs. volume, activity heatmap, burst timing): Postgres functions in a
    new migration, called with `rpc`, granted to `anon, authenticated` like the existing similarity
    functions.
  - Signals 4-5 (tf-idf repetition, generic-text patterns): hand-written pure TypeScript functions in
    `lib/signals/`, no new runtime dependency.
  - Tests: Vitest for TypeScript, pgTAP (`supabase test db`) for the SQL functions. These are new
    dev tooling, not runtime stack.
- Runner-up and why it lost:
  - All five signals in SQL: tf-idf and text patterns are awkward to write, test and tune in SQL.
  - Rewrite in Python: about 2-4 days to reach parity (the web layer, login and deploy would be
    rebuilt) with no new capability. Python is reconsidered only for the trained-classifier unit,
    as a separate training script.
  - A text-analysis library (`natural`, `wink-nlp`): heavy and opaque for ~30 lines of tf-idf.
- Decided here, not revisited in the plan.

## Components / Boundaries
- **Identity (GitHub user id).**
  - `getUser()` returns `{ id, login, type, created_at }` (the same `/users/{username}` call phase 1
    already makes).
  - `activities` gains `author_id bigint`. `lookups` gains `github_user_id bigint`, `login text` and
    `account_created_at timestamptz`. `reports` gains `reported_user_id bigint`.
  - Existing rows are backfilled the next time that login is looked up (match login to the id from
    `getUser`). `author` and `reported_username` stay as the display login.
  - Reads for a profile filter by id, not login. The login in the URL resolves to an id through
    `getUser` / `lookups`.
  - Rename note: if the id's stored login differs from the login first seen on its rows or votes,
    the page shows "formerly <old login>".
- **SQL signal functions** (new migration; inputs → output → responsibility):
  - `signal_account_age(p_user_id)`, `signal_activity_heatmap(p_user_id)`,
    `signal_burst_timing(p_user_id)`: author id → one row of
    `{ value jsonb, sample_n int, notable bool, evidence jsonb }` → pure computation over that
    account's most recent 500 `activities` rows (scan cap) plus `lookups.account_created_at`.
    All activity-based time logic uses UTC.
- **TypeScript signal functions** (`lib/signals/repetition.ts`, `lib/signals/generic-text.ts`):
  an array of the account's activities → `{ value, sample_n, notable, evidence }`. They are
  deterministic and have no I/O.
- **Signal assembler** (`lib/signals/index.ts`): calls the SQL functions and the TypeScript
  functions, applies minimum sample sizes (returns `status: "insufficient"` below the minimum),
  attaches the plain-English summary and per-signal caveat, and returns the five-signal list in a
  fixed order. Signals are computed on page load; nothing is stored except the identity columns
  above.
- **Signals panel UI** (`components/signals-panel.tsx`): renders the assembler output above the
  activity list. Shows value, explanation, notable marker, caveat and evidence links per signal,
  plus the "formerly <login>" note.
- **Votes (`lib/votes.ts`, `lib/reports.ts`, vote form and list):** new votes store
  `reported_user_id`; a profile's votes are read by id. Existing votes that cannot be matched to an id
  stay visible under their original login.

### Signal definitions (defaults; all thresholds are constants in one place)
| # | Signal | Minimum sample | Notable when | Evidence shown |
|---|---|---|---|---|
| 1 | Account age vs. activity volume | creation date known and ≥ 10 activities | account younger than 30 days and ≥ 50 activities | creation date, activity count, the earliest and latest activity |
| 2 | Activity heatmap (UTC hour × weekday counts) | ≥ 30 activities spanning ≥ 7 days | activity in ≥ 20 of 24 hours of day | the 24×7 count grid |
| 3 | Burst timing | ≥ 5 activities | ≥ 5 posts inside any 60-second window across ≥ 3 repos | the burst's posts with timestamps and links |
| 4 | Repetition (tf-idf) | ≥ 5 texts of ≥ 20 characters | ≥ 30% of the account's texts have a tf-idf cosine ≥ 0.7 to another of its texts | the matching pairs with links |
| 5 | Generic-text patterns | ≥ 5 texts | ≥ 50% of texts are generic: matches a boilerplate phrase list, or ≤ 5 words with no code reference (backtick, file path, `#123`), or link-only | the generic texts with links |

Signal 4 complements the phase 1 embedding clusters (0.96 cosine). It catches shared vocabulary and
phrasing in reworded text. It does not replace the clusters.

## Behavior and Edge Cases
- **No aggregate.** There is no combined score, count of notable signals, or verdict. Each signal
  stands alone.
- **Neutral wording.** No signal text uses "bot", "spam" or "fake". Examples: "posts in 22 of 24 hours
  of the day", "5 posts within 60 seconds across 4 repos".
- **Caveats are mandatory** on every signal, for example heatmap: "UTC times; people in several
  time zones or who travel can look active at all hours"; generic text: "short replies like 'LGTM'
  are normal for maintainers". A notable marker is a prompt to look at the evidence, not a
  conclusion.
- **Insufficient data** is never notable and shows "not enough data (n of N)".
- **Evidence is mandatory:** a notable signal always shows the specific posts, buckets or dates
  behind it, each linking to GitHub where applicable. A signal with no evidence to show is not
  notable.
- **Determinism:** the same input rows give the same output, in the same order.
- **Identity invariants:**
  - Two different numeric ids are never merged under one login, even if one released the login and
    the other claimed it.
  - A row whose id cannot be determined (assumption: some GraphQL comment nodes may need
    `databaseId` added to the query) falls back to login matching and is never silently attributed
    to a different id.
  - A rename shows "formerly <login>".
- **Scan cap:** each SQL signal reads at most the account's most recent 500 activities, to bound the
  cost of publicly callable functions.
- **Public functions:** the new SQL functions are readable by anyone (public data only). They return
  only data already public in `activities` and `lookups`.
- **Known limits (stated in the UI copy):** GitHub's public events cover roughly the last 90 days, so
  many accounts have little data. Signals can be gamed by someone who knows the thresholds.
- Phase 1 behavior is unchanged: known-bot short-circuit, the 10-minute cache, similarity clusters,
  cross-account matching, votes, and the disabled raw debug endpoint in production.

## Validation
- Verification command: `npm run lint && npm test && npx supabase test db`
  (`npm test` = Vitest on the TypeScript signals and the assembler; `supabase test db` = pgTAP on the
  SQL functions against a local Supabase database; needs Docker.)
- What "works" means: each signal returns the expected value, notable flag, evidence and
  insufficient-data state on a known synthetic input, and identity and votes behave correctly across a
  rename and a login reuse.
- The first test should check: an account with 4 activities returns `insufficient` for all five
  signals (the assembler, fast and pure).
- Golden fixtures (**synthetic only**, no real accounts, defined in test code or SQL seed files):
  - `bot-like`: account created 2 days ago; 200 activities over 24 hours; activity in all 24 hours;
    30 posts inside 60 seconds across 10 repos; 20 near-template texts with small word changes; 60%
    one-line boilerplate. Expected: all five signals present and notable, each with evidence.
  - `human-like`: account created 3 years ago; 150 activities spread over 12 months, mostly
    daytime hours, varied substantive texts. Expected: no signal notable.
  - `sparse`: 4 activities. Expected: all five signals `insufficient (4 of N)`.
  - `renamed`: the same id appears with two logins. Expected: one account, "formerly <old>" shown, votes
    cast under the old login still counted.
  - `reused-login`: two different ids, the same login at different times. Expected: two separate
    accounts, with no shared votes or history.
- Manual sanity check (last step of the phase, after the command passes): look up a few real
  accounts that look bot-like and a few that look human on the running site, and note whether the
  signals look sensible and which thresholds feel off. Nothing from this check is committed: no real
  usernames go into the repo, tests, fixtures or docs. Any threshold change it prompts is a review
  checkpoint and is made as a constants change. It is not an automated test and cannot fail the
  verification command.
- Outcome → proving fixture:
  - Signals panel with checkable signals → `bot-like` (all five notable, evidence present) and
    `human-like` (none notable).
  - Not enough data → `sparse` (all five `insufficient`, none notable).
  - Stable identity and rename note → `renamed` (one account, "formerly" note) and `reused-login`
    (two separate accounts).
  - Votes attach to the id → `renamed` (an old-login vote counts on the same account) and
    `reused-login` (no vote crosses between ids).

## Available tooling
Tools to consult while building/planning this project.
**MCPs:**
- none
**Skills:**
- security-review
- code-review
- simplify
- test-plan
- execute-plan
**Notes:** `security-review` for the new public SQL functions, the RLS and grant changes, and the id
migration; `code-review` on each step's diff; `simplify` after the signals land; `test-plan` to
derive pgTAP and Vitest scenarios from the fixtures above; `execute-plan` to run the plan. No MCP
validators apply. Read `node_modules/next/dist/docs/` before writing Next.js code (AGENTS.md).

## Decisions (resolved, not open)
- Decision: phase 2 covers bot detection only; the hiring assessment is a later unit (`backlog.md`).
- Decision: five signals (account age vs. volume, heatmap, burst timing, tf-idf repetition,
  generic text). Reciprocity and merge rate are out, because reciprocity measures politeness and
  merge rate needs an extra GitHub call per lookup.
- Decision: no score or verdict, no LLM or agentic analysis, no trained classifier, no code-diff
  analysis, no webhooks, no vote editing or moderation. All in the backlog.
- Decision: trained classifier deferred because there are no labels yet and it conflicts with the
  "each signal checkable" outcome. Phase 2 does not include the feature-row export either.
- Decision: signals are computed on page load from stored activities; nothing is persisted except
  identity columns (`author_id`, `github_user_id`, `login`, `account_created_at`,
  `reported_user_id`).
- Decision: stack hybrid. Signals 1-3 in Postgres functions, signals 4-5 in pure TypeScript.
- Decision: identity is the numeric GitHub user id; the login is display only. Votes attach to the id.
  The rename note is shown; unmatched old votes stay under their original login.
- Decision: minimum sample sizes and notable thresholds are the table above. (review at next
  review)
- Decision: each signal shows a neutral "notable" marker when it crosses its threshold; there is no
  aggregation across signals. Wording is neutral, with a mandatory caveat per signal.
- Decision: signals panel sits above the activity list.
- Decision: heatmap and all time logic use UTC. (review at next review)
- Decision: SQL signal functions scan at most the latest 500 activities of the account.
- Decision: the phase ends with a manual sanity check on a few real accounts (nothing committed, no
  names recorded), to judge whether the default thresholds fit real bots and humans.
- Decision: tests use synthetic fixtures only; the verification command is
  `npm run lint && npm test && npx supabase test db`.
- Assumption (default chosen): the numeric id is available in the GitHub events, search and user
  payloads. If GraphQL comment nodes lack it, request `databaseId` in the query. If an id still cannot
  be found for a row, fall back to login matching (see Behavior).
- All questions are resolved above; nothing waits for plan time.
