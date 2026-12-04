import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { listFollowUps } from "@/lib/services/leads";

const RANGES = ["overdue", "today", "upcoming", "all_open"] as const;
type Range = (typeof RANGES)[number];

export async function GET(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const r = new URL(req.url).searchParams.get("range") as Range | null;
    const range: Range = r && RANGES.includes(r) ? r : "all_open";
    const followUps = await listFollowUps(actor, range);
    return { followUps };
  });
}

