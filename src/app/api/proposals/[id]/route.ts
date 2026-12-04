import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { getProposal, updateProposalDraft } from "@/lib/services/proposals";

const PatchBody = z.object({
  toEmail: z.string().optional(),
  cc: z.string().optional(),
  subject: z.string().optional(),
  body: z.string().optional(),
  attachmentDocIds: z.array(z.string().uuid()).optional(),
});

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const proposal = await getProposal(actor, id);
    return { proposal };
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, PatchBody);
    const proposal = await updateProposalDraft(actor, id, body);
    return { proposal };
  });
}

