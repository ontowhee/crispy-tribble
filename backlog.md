# Backlog

Deferred increments, in priority order. Remove items when a unit delivers them.

1. Verify that a reporter maintains the `owner/repo` they name (GitHub collaborator-permission check).
2. Use the signed-in user's read-only GitHub token for lookups (per-user rate limits).
3. Rate-limit lookups per visitor (IP) or require sign-in beyond N lookups. Today the only protection is the 10-minute cache per username; a script can still look up many distinct real usernames and spend the GitHub App quota and embedding capacity. The phase 2 SQL signal functions are public and only bounded by a 500-row scan cap.
4. Trained ML classifier for bot likelihood. Needs labels (from votes or hand-labelled accounts) and a feature-row export: store each lookup's signal values and join them to votes. Train in a separate Python script and export coefficients; score them in TypeScript. Phase 2's five signals are the starting features.
5. Hiring assessment (second use case): communication, collaboration and technical skill from public activity. Prefer a cited evidence summary over a score (hiring screening is regulated in some places). An LLM with a fixed rubric is the likely tool.
6. LLM or agentic "explain this cluster / PR" on demand (signed-in only, labeled as AI-generated, treat input text as untrusted).
7. Code-diff analysis of PRs.
8. An overall "bot likelihood" verdict or score (if built: a transparent weighted sum of the visible signals).
9. Live PR monitoring via webhooks: extend the "Hopefully Human Changelog reader" GitHub App (Step 10b) with webhooks / installs on repos.
10. Visual network graph of bot accounts ↔ repos ↔ reporters.
11. Edit or delete your own votes (e.g. change bot ↔ not bot); moderation and appeals.
12. Reciprocity signal (does anyone reply to this account?). Rejected for phase 2: silence from maintainers is not evidence about the account.
13. Merge rate / closed-unmerged rate signal (extra GitHub search call per lookup).
14. Automated tests for phase 1 code (Vitest): event parsing, clustering, bot short-circuit, report validation. Phase 2 introduces Vitest and pgTAP, but only for the signals and identity.
15. Emoji reactions as an activity signal.
16. Older inline PR review comments and review summaries (PullRequestReview bodies) as activities.
17. Make the similarity functions (`similar_neighbors`, `cross_account_summary`) match by numeric id instead of login text, so rows stored under an old login still cluster after a rename.
