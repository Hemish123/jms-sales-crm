import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { listInvoices } from "@/lib/services/billing";

export async function GET(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const outstandingOnly = new URL(req.url).searchParams.get("outstandingOnly") === "true";
    const invoices = await listInvoices(actor, { outstandingOnly });
    return { invoices };
  });
}

