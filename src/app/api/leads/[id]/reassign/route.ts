import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { reassignLead } from "@/lib/services/leads";

const Body = z.object({ ownerId: z.string().uuid() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const { ownerId } = await parseJson(req, Body);
    await reassignLead(actor, id, ownerId);
    return { ok: true };
  });
}

