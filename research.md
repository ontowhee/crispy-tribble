# Research notes (frozen discovery, 2026-12-10)

Discovery notes from the brainstorm before the spec was written. Frozen: where this
file and the phase 1 spec (docs/archive/phase-1-hackathon/spec.md) disagree, the spec wins.

## Prior art: GitHub bot / AI-slop detection

Per-PR spam scoring (GitHub Apps / Actions):
- Filter: GitHub App scoring each PR 0–100% spam likelihood (hackathon project) — https://devpost.com/software/filter-s3bjhv
- Slopper: GitHub Action, author reputation + commit patterns — https://dev.to/malvads/slopper-github-action-fighting-ai-slop-contributions-on-open-source-projects-57pl
- anti-slop (peakoss) — https://awesome.ecosyste.ms/projects/github.com%2Fpeakoss%2Fanti-slop

Per-user trust / bot scores:
- Good Egg: graph-based 0–1 trust score with BOT label, ships an MCP server — https://github.com/2ndsetai/good-egg
- Contributor Score: 0–100 — https://jonathimer.github.io/contributor-score
- aejo: forensic cadence signals (weekday/weekend, timezone) — https://github.com/aejoagent/aejo
- AgentScan: AI agent account detection — https://aiproductivity.ai/news/agentscan-detect-ai-agent-accounts-github/
- RABBIT (Univ. of Mons): academic human-vs-bot classifier — https://orbi.umons.ac.be/bitstream/20.500.12907/50023/1/preprint.pdf

Shared blocklists:
- OSS Protector: shared directory of suspicious accounts — https://awesome.ecosyste.ms/projects/github.com%2Flord007tn%2Foss-protector

GitHub-native:
- "Limit to prior contributors" setting; PR kill-switch discussion — https://www.theregister.com/2026/02/03/github_kill_switch_pull_requests_ai

## Gap this project fills
Heuristic scorers exist. Not found: semantic (embedding-based) copy-paste detection of a
user's written text across repos, cross-account matching that catches bot farms, combined
with shared maintainer reports.

## GitHub API notes
- `involves:` search returns issues/PRs, not the user's own comment text. Getting their
  comments needs one extra call per issue, which is too expensive.
- `GET /users/:u/events/public` returns up to 300 events from the last 90 days (3 pages of
  100), including comment bodies. Chosen source.
- Reactions are not exposed per-user; only per issue/comment.
- Search rate limit is about 30/min with a token; the core API allows 5,000/hr with a token.
