import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { scheduleFollowUp } from "@/lib/services/leads";

const Body = z.object({
  dueAt: z.string().datetime({ offset: true }).or(z.string().datetime()),
  note: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const followUp = await scheduleFollowUp(actor, id, new Date(body.dueAt), body.note);
    return { followUp };
  }, 201);
}

