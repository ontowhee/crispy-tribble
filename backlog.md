# Backlog

Deferred increments, in priority order. Remove items when a unit delivers them.

1. Verify that a reporter maintains the `owner/repo` they name (GitHub collaborator-permission check).
2. Use the signed-in user's read-only GitHub token for lookups (per-user rate limits).
3. Automated tests (Vitest): event parsing, clustering, bot short-circuit, report validation.
4. Visual network graph of bot accounts ↔ repos ↔ reporters.
5. Heuristic signals: account age vs. activity, merge rate, 24×7 activity ("does it sleep?") heatmap.
6. Edit or delete your own votes (e.g. change bot ↔ not bot); moderation and appeals.
7. Emoji reactions as an activity signal.
8. Code-diff analysis of PRs.
9. Live PR monitoring via webhooks: extend the "Hopefully Human Changelog reader" GitHub App (Step 10b) with webhooks / installs on repos.
10. An overall "bot likelihood" verdict or score.
11. Older inline PR review comments and review summaries (PullRequestReview bodies) as activities.
12. Rate-limit lookups per visitor (IP) or require sign-in beyond N lookups. Today the only protection is the 10-minute cache per username; a script can still look up many distinct real usernames and spend the GitHub App quota and embedding capacity.
