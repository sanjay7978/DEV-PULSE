import Link from "next/link";
import type { ActivityItem } from "@/lib/hiring";
import { STAGE_LABELS, STAGES, type Stage } from "@/lib/pipeline";
import { timeAgo } from "@/lib/time";

const text = (value: unknown) => (typeof value === "string" ? value : "");
const stageLabel = (value: unknown) => ((STAGES as readonly unknown[]).includes(value) ? STAGE_LABELS[value as Stage] : "another stage");

/** One line per event. Names come from the event's own data, so deleted jobs still read sensibly. */
function describe(item: ActivityItem): string {
  const name = text(item.data.name) || "a candidate";
  switch (item.type) {
    case "job_created":
      return `created the job ${text(item.data.title)}`;
    case "job_updated":
      return `updated the job ${text(item.data.title)}`;
    case "candidate_added":
      return item.data.source === "shortlist" ? `added ${name} from a shortlist` : `added ${name}`;
    case "candidate_updated":
      return `updated ${name}'s details`;
    case "application_added":
      return `added ${name} to ${text(item.data.job)}`;
    case "application_removed":
      return `removed ${name} from ${text(item.data.job)}`;
    case "stage_changed":
      return `moved ${name} from ${stageLabel(item.data.from)} to ${stageLabel(item.data.to)}${item.data.reason ? ` (${text(item.data.reason)})` : ""}`;
    case "note_added":
      return `left a note on ${name}`;
    default:
      return "made a change";
  }
}

export function ActivityFeed({ slug, items, emptyText = "Nothing has happened here yet." }: { slug: string; items: ActivityItem[]; emptyText?: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  const now = new Date();
  return (
    <ol className="space-y-3" aria-label="Recent activity">
      {items.map((item) => (
        <li key={item.id} className="text-sm" data-testid="activity-item">
          <p>
            <span className="font-medium">{item.actor ?? "Someone"}</span> {describe(item)}
            {item.candidateId && item.type !== "candidate_updated" && (
              <>
                {" "}
                <Link href={`/w/${slug}/candidates/${item.candidateId}`} className="text-muted-foreground underline underline-offset-2 hover:text-foreground">
                  view
                </Link>
              </>
            )}
          </p>
          <time dateTime={item.createdAt.toISOString()} className="text-xs text-subtle-foreground" title={item.createdAt.toLocaleString("en-US")}>
            {timeAgo(item.createdAt, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}
