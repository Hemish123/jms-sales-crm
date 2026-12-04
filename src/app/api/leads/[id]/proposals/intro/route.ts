import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { draftIntroProposal } from "@/lib/services/proposals";

export const maxDuration = 60;

const Body = z.object({
  docIds: z.array(z.string().uuid()).default([]),
  instructions: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const proposal = await draftIntroProposal(actor, id, body);
    return { proposal };
  }, 201);
}

