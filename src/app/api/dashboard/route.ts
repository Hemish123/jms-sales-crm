import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { pipelineSummary } from "@/lib/services/dashboard";

export async function GET(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const d = Number(new URL(req.url).searchParams.get("days") ?? 30) || 30;
    return pipelineSummary(actor, Math.max(1, Math.min(d, 365)));
  });
}

