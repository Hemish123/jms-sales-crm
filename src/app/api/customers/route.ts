import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { listCustomers } from "@/lib/services/leads";

export async function GET(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const q = new URL(req.url).searchParams.get("q") ?? undefined;
    const customers = await listCustomers(actor, q);
    return { customers };
  });
}

