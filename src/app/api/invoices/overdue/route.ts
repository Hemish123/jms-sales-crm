import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { listOverdueInvoices } from "@/lib/services/billing";

export async function GET() {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const invoices = await listOverdueInvoices(actor);
    return { invoices };
  });
}

