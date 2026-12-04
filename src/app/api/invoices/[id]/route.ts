import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { getInvoice } from "@/lib/services/billing";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const invoice = await getInvoice(actor, id);
    return { invoice };
  });
}

