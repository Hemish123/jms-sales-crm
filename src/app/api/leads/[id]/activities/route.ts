import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { logActivity, scheduleFollowUp } from "@/lib/services/leads";

const Body = z.object({
  type: z.enum(["note", "call", "meeting", "email", "whatsapp"]).default("note"),
  summary: z.string().min(1),
  occurredAt: z.string().datetime({ offset: true }).or(z.string().datetime()).optional(),
  followUpAt: z.string().datetime({ offset: true }).or(z.string().datetime()).optional(),
  followUpNote: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const activity = await logActivity(
      actor,
      id,
      body.type,
      body.summary,
      body.occurredAt ? new Date(body.occurredAt) : undefined,
    );
    if (body.followUpAt) {
      await scheduleFollowUp(actor, id, new Date(body.followUpAt), body.followUpNote);
    }
    return { activity };
  }, 201);
}

