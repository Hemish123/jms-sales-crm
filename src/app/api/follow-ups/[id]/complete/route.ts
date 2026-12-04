import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { completeFollowUp } from "@/lib/services/leads";

const Body = z.object({ outcome: z.string().optional() }).default({});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body).catch(() => ({ outcome: undefined }));
    await completeFollowUp(actor, id, body.outcome);
    return { ok: true };
  });
}
