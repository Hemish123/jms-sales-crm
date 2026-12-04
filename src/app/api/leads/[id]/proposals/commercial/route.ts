import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { draftCommercialProposal } from "@/lib/services/proposals";

export const maxDuration = 120;

const Body = z.object({
  amount: z.number().positive(),
  lines: z.array(z.object({ description: z.string().min(1), amount: z.number().nonnegative() })).optional(),
  mode: z.enum(["template", "ai"]).default("template"),
  templateDocId: z.string().uuid().optional(),
  validityDays: z.number().int().positive().optional(),
  notes: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const proposal = await draftCommercialProposal(actor, id, body);
    return { proposal };
  }, 201);
}

