import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { cancelInvoice } from "@/lib/services/billing";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    await cancelInvoice(actor, id);
    return { ok: true };
  });
}

