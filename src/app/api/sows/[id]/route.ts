import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { getSow } from "@/lib/services/billing";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const sow = await getSow(actor, id);
    return { sow };
  });
}

