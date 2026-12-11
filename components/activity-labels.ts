import type { ActivityType } from "@/lib/activities";

export const TYPE_LABEL: Record<ActivityType, string> = {
  pr: "PR",
  issue: "Issue",
  comment: "Comment",
  review_comment: "Review comment",
};

export function shortDate(iso: string): string {
  return iso.slice(0, 10);
}
