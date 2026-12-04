import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { sendProposal } from "@/lib/services/proposals";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    return sendProposal(actor, id);
  });
}

