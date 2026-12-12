/**
 * Groups a user's activities into copy-paste clusters.
 *
 * A cluster = a connected group (union-find) of >= 2 of the user's activities, linked by
 * pairs with cosine similarity >= SIMILARITY_THRESHOLD. The sample is the earliest item's text.
 * Clusters are sorted largest first (ties: more repos first).
 */
import type { Activity } from "./activities";

/** gte-small: unrelated text ~0.82, related PRs up to ~0.95, reworded spam ~0.97. See docs/archive/phase-1-hackathon/spec.md Decisions. */
export const SIMILARITY_THRESHOLD = 0.96;

export type SimilarPair = { a_id: string; b_id: string; similarity: number };

export type ClusterItem = Pick<Activity, "id" | "type" | "repo" | "url" | "created_at">;

export type Cluster = {
  id: string;
  sample: string;
  count: number;
  repoCount: number;
  items: ClusterItem[];
};

export function buildClusters(
  activities: Activity[],
  pairs: SimilarPair[],
): { clusters: Cluster[]; clusterOf: Map<string, string> } {
  const parent = new Map(activities.map((a) => [a.id, a.id]));
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root)!;
    while (parent.get(x) !== root) {
      const next = parent.get(x)!;
      parent.set(x, root);
      x = next;
    }
    return root;
  };

  for (const p of pairs) {
    if (!parent.has(p.a_id) || !parent.has(p.b_id)) continue;
    const ra = find(p.a_id);
    const rb = find(p.b_id);
    if (ra !== rb) parent.set(ra, rb);
  }

  const groups = new Map<string, Activity[]>();
  for (const a of activities) {
    const root = find(a.id);
    groups.set(root, [...(groups.get(root) ?? []), a]);
  }

  const clusters: Cluster[] = [];
  const clusterOf = new Map<string, string>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const byDate = [...members].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const id = `c-${byDate[0].id}`;
    for (const m of members) clusterOf.set(m.id, id);
    clusters.push({
      id,
      sample: byDate[0].text,
      count: members.length,
      repoCount: new Set(members.map((m) => m.repo)).size,
      items: [...byDate]
        .reverse()
        .map(({ id, type, repo, url, created_at }) => ({ id, type, repo, url, created_at })),
    });
  }

  clusters.sort((a, b) => b.count - a.count || b.repoCount - a.repoCount);
  return { clusters, clusterOf };
}
