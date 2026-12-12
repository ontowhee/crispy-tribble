# Todo: Phase 2, Bot Signals and Stable Identity

Mirrors `plan.md`. Check items off as steps complete.

## Section 1: Test tooling

- [x] Step 1: Add Vitest and pgTAP scaffolding (Task)
  - [x] 1. Scope:
  - [x] 2. Tooling:
  - [x] 3. Do the work:
  - [x] 4. Verify:
  - [x] 5. Document:

## Section 2: Stable identity

- [x] Step 2: Identity columns migration
  - [x] 1. RED: Write pgTAP tests first:
  - [x] 2. Document the migration:
  - [x] 3. GREEN: Write MINIMAL migration:
  - [x] 4. RED: Add a test that anon can still select from all three tables (RLS read policies unchanged) and that anon cannot insert into reports.
  - [x] 5. GREEN: no policy changes should be needed; fix the migration if the test fails.
  - [x] 6. REFACTOR: none expected; check the migration is idempotent-safe (single file, no data changes).
  - [x] 7. Update documentation: supabase/README.md gets a line on the new columns.
  - [x] 8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.

- [x] Step 3: Identity SQL functions (claim, former logins, account votes)
  - [x] 1. RED: Write pgTAP tests first:
  - [x] 2. Document the functions:
  - [x] 3. GREEN: Write MINIMAL SQL:
  - [x] 4. RED: Add a test that anon CANNOT execute claim_identity and CAN execute the other three.
  - [x] 5. GREEN: adjust grants until it passes.
  - [x] 6. REFACTOR: none expected beyond naming.
  - [x] 7. Update documentation: supabase/README.md lists the four functions in one line each.
  - [x] 8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.

- [x] Step 4: GitHub id plumbing and vote validation (TypeScript)
  - [x] 1. RED: Write Vitest tests first:
  - [x] 2. Document: JSDoc on Activity (author_id = numeric id of the account that wrote it) and on parseGitHubUser.
  - [x] 3. GREEN: Write MINIMAL code:
  - [x] 4. RED: Add a test that activities from two different accounts with the same activity id but different author_id values are still deduplicated by id only (dedupe stays id-based, as in phase 1).
  - [x] 5. GREEN: confirm behavior; no code change should be needed.
  - [x] 6. REFACTOR: remove any duplicated null handling.
  - [x] 7. Update documentation: header comment in lib/activities.ts mentions author_id.
  - [x] 8. Verify: `npm run lint && npx tsc --noEmit && npm test`.

- [ ] Step 5: Wire identity into lookup, results, votes and the page (Task)
  - [ ] 1. Scope:
  - [ ] 2. Tooling:
  - [ ] 3. Do the work:
  - [ ] 4. Verify:
  - [ ] 5. Document:

## Section 3: SQL signals

- [ ] Step 6: signal_account_age
  - [ ] 1. RED: Write pgTAP tests first:
  - [ ] 2. Document: header comment describing parameters
  - [ ] 3. GREEN: Write MINIMAL SQL:
  - [ ] 4. RED: Add a test that the function returns exactly one row for an id with no data (sufficient = false, sample_n = 0).
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: keep the shared "latest 500" selection easy to reuse in Steps 7-8 (a SQL view or inline CTE, whichever is simpler
  - [ ] 7. Update documentation: supabase/README.md signal-functions table gets a row.
  - [ ] 8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.

- [ ] Step 7: signal_activity_heatmap
  - [ ] 1. RED: Write pgTAP tests first:
  - [ ] 2. Document: header comment (parameters p_user_id, p_min_activities, p_min_span_days, p_notable_hours).
  - [ ] 3. GREEN: Write MINIMAL SQL in supabase/migrations/20261212000300_signal_activity_heatmap.sql:
  - [ ] 4. RED: Add a test that the grid has 7 rows x 24 columns even when most cells are zero.
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: share the "latest 500" selection approach chosen in Step 6.
  - [ ] 7. Update documentation: supabase/README.md table row.
  - [ ] 8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.

- [ ] Step 8: signal_burst_timing
  - [ ] 1. RED: Write pgTAP tests first:
  - [ ] 2. Document: header comment (parameters p_user_id, p_min_activities, p_window_seconds, p_min_posts, p_min_repos).
  - [ ] 3. GREEN: Write MINIMAL SQL in supabase/migrations/20261212000400_signal_burst_timing.sql: window-based count of posts in
  - [ ] 4. RED: Add a test that evidence is capped at 50 posts for a very large burst, with value->>'max_burst_posts' still the true count.
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: tidy the window query for readability.
  - [ ] 7. Update documentation: supabase/README.md table row.
  - [ ] 8. Verify: `npx supabase db reset && npx supabase test db`, then the full verification command.

## Section 4: TypeScript signals and the panel

- [ ] Step 9: Signal config, types and repetition (tf-idf)
  - [ ] 1. RED: Write Vitest tests first:
  - [ ] 2. Document: types in lib/signals/types.ts (SignalId, SignalResult: id, label, status "ok" | "insufficient", value, summary, caveat,
  - [ ] 3. GREEN: Write MINIMAL code:
  - [ ] 4. RED: Add a performance test: 500 texts of 2000 characters completes in under 2 seconds (guards against an O(n^2) blowup with
  - [ ] 5. GREEN: make it pass (cap input to 500 most recent texts).
  - [ ] 6. REFACTOR: separate tokenize / vectorize / compare for readability.
  - [ ] 7. Update documentation: lib/signals/config.ts header explains each constant and links to spec.md's table.
  - [ ] 8. Verify: `npm run lint && npx tsc --noEmit && npm test`.

- [ ] Step 10: Generic-text signal
  - [ ] 1. RED: Write Vitest tests first:
  - [ ] 2. Document: JSDoc on isGeneric describing the three rules; note in the caveat that short replies like "LGTM" are normal for maintainers.
  - [ ] 3. GREEN: Write MINIMAL code: lib/signals/generic-text.ts using the phrase list and rules from lib/signals/config.ts.
  - [ ] 4. RED: Add a test for a text with more than 5 words, no phrase match, no code reference -> NOT generic (false-positive guard).
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: none expected beyond naming.
  - [ ] 7. Update documentation: config.ts comment on how to extend the phrase list.
  - [ ] 8. Verify: `npm run lint && npx tsc --noEmit && npm test`.

- [ ] Step 11: Signal assembler (first test: the sparse account)
  - [ ] 1. RED: Write Vitest tests first:
  - [ ] 2. Document: JSDoc on assembleSignals with the input/output shapes; summary templates live in lib/signals/summaries.ts.
  - [ ] 3. GREEN: Write MINIMAL code:
  - [ ] 4. RED: Add a test for partial failure input: one SQL row missing (null) -> that signal is "insufficient" with "not available", the other
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: remove duplication between the five signal branches.
  - [ ] 7. Update documentation: lib/signals/index.ts header lists the invariants.
  - [ ] 8. Verify: `npm run lint && npx tsc --noEmit && npm test`.

- [ ] Step 12: Fetch the signals on page load
  - [ ] 1. RED: Write Vitest tests first:
  - [ ] 2. Document: JSDoc on getSignals.
  - [ ] 3. GREEN: Write MINIMAL code:
  - [ ] 4. RED: Add a test that getSignals does not call rpc when the account has zero activities (all five "insufficient", no database calls).
  - [ ] 5. GREEN: make it pass.
  - [ ] 6. REFACTOR: none expected.
  - [ ] 7. Update documentation: README.md "How signals are computed" paragraph (on page load, nothing stored).
  - [ ] 8. Verify: `npm run lint && npx tsc --noEmit && npm test`.

- [ ] Step 13: Signals panel above the activity list (Task)
  - [ ] 1. Scope:
  - [ ] 2. Tooling:
  - [ ] 3. Do the work:
  - [ ] 4. Verify:
  - [ ] 5. Document:

## Section 5: Release

- [ ] Step 14: Reviews and docs (Task)
  - [ ] 1. Scope:
  - [ ] 2. Tooling:
  - [ ] 3. Do the work:
  - [ ] 4. Verify:
  - [ ] 5. Document:

- [ ] Step 15: Deploy migrations and app (Task)
  - [ ] 1. Scope:
  - [ ] 2. Tooling:
  - [ ] 3. Do the work:
  - [ ] 4. Verify:
  - [ ] 5. Document:

- [ ] Step 16: Manual sanity check on real accounts (Task)
  - [ ] 1. Scope:
  - [ ] 2. Tooling:
  - [ ] 3. Do the work:
  - [ ] 4. Verify:
  - [ ] 5. Document:
